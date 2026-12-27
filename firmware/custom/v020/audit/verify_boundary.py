"""Offline XS117 audit against the locked v0.19.5 and preceding v0.20 builds. No HID or network access.
SPDX-License-Identifier: MIT
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import random
import struct
import subprocess
import sys
import zlib

import unicorn as uc
from unicorn import riscv_const as reg

if not __debug__:
    raise SystemExit("Run with Python assertions enabled.")
HERE = Path(__file__).resolve().parent
FIRMWARE = HERE.parents[2]
sys.path.insert(0, str(FIRMWARE.parent / 'docs/firmware-research/tools'))
import bench_v017_boot_validation as boot
sys.path.insert(0, str(FIRMWARE / 'custom/ae64-xinput/source'))
import audit_stack
from build import elf_read, direct_stack_frames

BASE = 0x80020000
BANK = 0x40000
LOW_SIZE = 0x20000
SECTOR = 4096
BASELINE_COMMIT = '49038f365eb5ad8344ac3bd74bc38d07b3561f77'
BASELINE_IMAGE = '69c82b34ba0f4195fb1bae462c34d5e8a6f56cc0a0846691c2364d154c850748'
BASELINE_MANIFEST = '54bcbf35fb8d52e0832a05ca7759ebbbf99053f30721413ed7cb8b0418caffdc'
BASELINE_GROUPS = '8ed91691daadaef2ff86c6374814db729cd73e77c5ce2464cf3b3cf0a8d4ce66'
# Digest reviewed independently from the candidate's generated manifest.
PIN_020 = 'e9bc385d1447895d4f9c112924dc146c2b0f087a86e6d31c654011dbefb5fda9'
PIN_ELF = 'ead2914a45672c5984e2e73bfbaea761c46c24667d1d411f7e7b62e98e08b029'
# 7bdea4a was byte-identical to v0.19.5 apart from the marker and CRC.
PIN_IDENTITY = '584be43401c1a1ae6615c686a8c876311db9ac28079218fc9a1920a8abcad79a'
PIN_TRANSCRIPT = 'ca4a6b04b3711e98950446dec0affb8d7d1f1ed18f1320bd128250b4dd3d15f4'
PIN_195_LAYOUT = 'bbc665ff3586c046869e75b9d41bded9157107972f9f9d702fe4697cff23ba9c'
PIN_195 = '70addd4388bb5dc1a093643a78d4f27070b42154dbc59daf4eb5acbac39dcdef'
PIN_013 = 'f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81'
PIN_010 = '3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d'
PIN_LOW = '29dc1a39f1ee6c0cacde9a3f9f0d24e36cd147730ae9821ef90199ef5ac90a86'
OLD = b'AE64\x01\x00\x13\x05\x00'
NEW = b'AE64\x01\x00\x14\x00\x00'


def digest(data):
    return hashlib.sha256(data).hexdigest()


def pinned(file, expected):
    data = file.read_bytes()
    assert digest(data) == expected, file.name
    return data


def header(app):
    assert SECTOR < len(app) <= BANK and len(app) % 4 == 0
    magic, board, start, length, crc = struct.unpack_from('<5I', app)
    assert magic == 0xbeaf5aa5 and board == 0x30000a and start == SECTOR
    assert start + length == len(app) and zlib.crc32(app[start:]) == crc


def baseline20():
    """Use an exact historical image even though both builds advertise the same version."""
    def read(name):
        obj = f'{BASELINE_COMMIT}:firmware/custom/v020/{name}'
        try:
            return subprocess.check_output(['git','cat-file','blob',obj], cwd=HERE, stderr=subprocess.PIPE)
        except (FileNotFoundError, subprocess.CalledProcessError):
            return (HERE.parent/'graphify-out'/'49038f3'/name).read_bytes()
    data = read('AE64-Pro-v0.20.candidate')
    raw = read('build-manifest.json').replace(b'\r\n', b'\n')
    assert digest(raw) == BASELINE_MANIFEST
    meta = json.loads(raw)
    assert digest(data) == meta['sha256'] == BASELINE_IMAGE
    assert len(data) == meta['bytes'] == 203844 and meta['static_bytes'] == 5536
    assert data.count(NEW) == 1 and meta['version'] == '0.20.0.0'
    header(data)
    return data, meta


def identity_only(previous):
    """Reconstruct the frozen 7bdea4a reference without reading a Git checkout."""
    header(previous)
    assert digest(previous) == PIN_195
    assert previous.count(OLD) == 1 and previous.index(OLD) == 0x311de
    expected = bytearray(previous.replace(OLD, NEW))
    struct.pack_into('<I', expected, 16, zlib.crc32(expected[SECTOR:]))
    assert digest(expected) == PIN_IDENTITY
    return bytes(expected)


def exact_image(candidate, expected, pin):
    header(candidate)
    assert digest(candidate) == pin and candidate == expected


def negative_controls(candidate, expected, pin):
    # Recalculate the CRC after payload mutations so a valid checksum alone cannot pass.
    exact_image(candidate, expected, pin)
    checks = []
    offsets = (0, 4, 8, 12, 16, 20, SECTOR, 0x104be, 0x1f000, 0x311e4, len(candidate)-1,
               candidate.index(NEW)+6, 0x7e08, 0x1c6bc)
    for offset in dict.fromkeys(offsets):
        changed = bytearray(candidate)
        changed[offset] ^= 1
        if offset >= SECTOR:
            struct.pack_into('<I', changed, 16, zlib.crc32(changed[SECTOR:]))
        try:
            exact_image(changed, expected, pin)
        except AssertionError:
            checks.append(hex(offset))
        else:
            raise AssertionError(offset)
    return checks


def target(offset, instruction, kind):
    """Decode relocation targets independently of the patch generator."""
    word, = struct.unpack_from('<I', instruction)
    if kind == 'pointer':
        return word
    if kind == 'jal':
        assert word & 0xfff in (0x6f, 0xef)
        imm = ((word >> 31) << 20 | (word & 0xff000) |
               (word >> 20 & 1) << 11 | (word >> 21 & 1023) << 1)
        return BASE + offset + (imm - 0x200000 if imm & 0x100000 else imm)
    assert kind in ('adc-tail', 'table')
    second, = struct.unpack_from('<I', instruction, 4)
    low = struct.unpack_from('<i', instruction, 4)[0] >> 20
    if kind == 'adc-tail':
        assert word & 0xfff == 0x317 and second & 0xfffff == 0x30067
        return (offset - 0x104a + (word & 0xfffff000) + low) & 0xfffffffe
    assert word & 0xfff == 0x7b7 and second & 0xfffff == 0x78793
    return (word & 0xfffff000) + low


def check_timer_delta(expected, stock, candidate, new):
    # Independently pin all 54 additional timer, input and scanner edits.
    extra=new['patches'][117:]
    assert digest(json.dumps(extra,separators=(',',':')).encode())=='66a1e38dcaef39e567694afa72b9161b86871e4b47c3f6f682ac5fd7c6e207e9'
    for off,before,after,name in extra:
        i=int(off,16)
        patch=bytes.fromhex(after)
        j=i+len(patch)
        assert expected[i:j]==stock[i:j]==bytes.fromhex(before)
        assert candidate[i:j]==patch
        if name.startswith(('timer_','lamp_','led_fn_gate')):
            assert patch[0]==(0x6f if name=="timer_delay_guard" else 0xef) and target(i,patch,'jal')==new['symbols'][name]
        expected[i:j]=patch


def check_native_delta(stock, prior, candidate, old, new):
    """From 49038f3 to this image, only relocations and reviewed timer and scanner changes are allowed."""
    assert dict(old['abi'],stock_lamp_probe=0x80027b16) == new['abi'] and old['budget'] == new['budget']
    assert old['heap_bytes'] == new['heap_bytes'] and len(old['patches']) == 117 and len(new['patches']) == 171
    assert new['static_bytes'] == old['static_bytes']+32 == 5568
    assert new['symbols']['state'] == old['symbols']['state']
    assert prior[:12] == candidate[:12] and prior[20:SECTOR] == candidate[20:SECTOR]
    previous = bytearray(prior[:0x1f000])
    previous[12:20] = candidate[12:20]
    relocated = 0
    for (off, raw, prior_hex, name), (new_off, new_raw, new_hex, new_name) in zip(old['patches'], new['patches']):
        assert (off, raw, name) == (new_off, new_raw, new_name)
        i = int(off, 16)
        before, after = bytes.fromhex(prior_hex), bytes.fromhex(new_hex)
        end = i + len(before)
        assert previous[i:end] == before and candidate[i:end] == after and stock[i:end].hex() == raw
        previous[i:end] = after
        relocated += before != after
    check_timer_delta(previous,stock,candidate,new)
    assert previous == candidate[:0x1f000]
    # Original lbu a5,13(s6). Both linked images must call through ra and
    # return to the same branch. Its zero path advances the native row cursors.
    assert stock[0x6f28:0x6f2c].hex() == '8347db00'
    for image, meta in ((prior, old), (candidate, new)):
        call = image[0x6f28:0x6f2c]
        assert call[0] == 0xef and target(0x6f28, call, 'jal') == meta['symbols']['input_event_row']
        assert image[0x6f2c:0x6f8e] == stock[0x6f2c:0x6f8e]
        assert image[0x6f92:0x70b6] == stock[0x6f92:0x70b6]
        assert image[0x70be:0x70de] == stock[0x70be:0x70de]
    return dict(commit=BASELINE_COMMIT, sha256=digest(prior),
                flash_delta=len(candidate)-len(prior), static_delta=new['static_bytes']-old['static_bytes'],
                relocated_sites=relocated, event_hook='0x80026f28', continuation='0x80026f2c',
                edge_continuation='0x80026fca')


def check_layout(stock, previous, candidate, old, new):
    """Only address operands may move at existing native hook sites."""
    profile = json.dumps([old[k] for k in ('abi','patches','symbols')],
                         sort_keys=True, separators=(',',':')).encode()
    assert digest(profile) == PIN_195_LAYOUT
    assert new['abi'] == dict(old['abi'],stock_lamp_probe=0x80027b16) and new['base_sha256'] == old['base_sha256'] == PIN_013
    assert new['heap_bytes'] == old['heap_bytes'] == 10240
    assert new['budget'] == old['budget'] == 6144
    assert old['static_bytes'] == 5776 and 0 < new['static_bytes'] <= 5888
    assert len(old['patches']) == 117 and len(new['patches']) == 171
    assert candidate.count(NEW) == 1 and not candidate.count(OLD)
    assert new['approved'] is False and new['verified_on_hardware'] is False
    assert digest(candidate) == PIN_020 == new['sha256']
    lock = json.loads((HERE.parent/'review-lock.json').read_bytes())
    assert lock['sha256'] == PIN_020 and lock['elf_sha256'] == PIN_ELF
    data, sections, symbols = elf_read(HERE.parent/'AE64-Pro-v0.20.elf')
    assert digest(data) == new['elf_sha256'] == PIN_ELF
    assert {k:v['address'] for k,v in symbols.items()} == new['symbols']
    assert all(new['symbols'][k] == addr for k,addr in new['abi'].items())
    expected = bytearray(stock.ljust(len(candidate), b'\xff'))
    moved = []
    for index, (a, b) in enumerate(zip(old['patches'], new['patches'])):
        off, original, replacement, label = b
        assert [off, original, label] == [a[0], a[1], a[3]], label
        i = int(off, 16)
        before, after = bytes.fromhex(a[2]), bytes.fromhex(replacement)
        j = i + len(after)
        assert SECTOR <= i < j <= len(stock) and len(before) == len(after)
        assert expected[i:j].hex() == original and previous[i:j] == before
        if index < 90:
            kind = 'jal'
            assert before[0] == after[0]  # Preserve link register.
        elif index < 97:
            kind = 'pointer'
        elif i in (0x116e,0x1230):
            kind = 'adc-tail'
        elif i == 0x7e08:
            kind, label = 'table', 'sensor_offsets195'
        else:
            kind = None
            assert before == after, label
        if kind:
            was = target(i, before, kind)
            now = target(i, after, kind)
            assert was == old['symbols'][label] and now == new['symbols'][label], label
            if now != was:
                moved.append(dict(offset=off, symbol=label, previous=hex(was), current=hex(now)))
        expected[i:j] = after
    check_timer_delta(expected,stock,candidate,new)
    alloc = [s for s in sections if s['flags'] & 2]
    assert [s['name'] for s in alloc] == ['.text','.rodata','.bss']
    end = 0x1f000
    for section in alloc[:2]:
        start = section['address'] - BASE
        assert end <= start < start + section['bytes'] <= len(candidate)
        end = start + section['bytes']
        pos = section['offset']
        expected[start:end] = data[pos:pos+section['bytes']]
    assert (end+3) & ~3 == len(candidate)
    state = alloc[2]
    assert state['type'] == 8 and 0x8ac7c <= state['address']
    assert state['address'] + state['bytes'] == 0x8ac7c + new['static_bytes']
    struct.pack_into('<II', expected, 12, len(expected)-SECTOR, zlib.crc32(expected[SECTOR:]))
    exact_image(candidate, expected, PIN_020)
    frames = direct_stack_frames(data, sections, symbols)
    stack = audit_stack.linked_stack(data, sections, symbols, frames)
    expanded = stack['callback_expanded']
    assert max(frames.values()) <= 1024 and not expanded['unmatched_expected_sites']
    assert stack['largest_bytes'] <= 2000 and expanded['largest_bytes'] <= 2288
    return expected, dict(moved=moved, flash_delta=len(candidate)-len(previous),
                          static_delta=new['static_bytes']-old['static_bytes'],
                          linked_stack=stack['largest_bytes'], expanded_stack=expanded['largest_bytes'])


def stage(binary, symbols):
    """Run 08 01 from the vendor packet through reset in both native ABIs."""
    legacy = digest(binary) == PIN_010
    a = Application(binary, symbols, legacy=legacy)
    cpu = a.cpu
    cpu.mem_map(BASE+BANK, BANK)
    # Fill the unused tail with a pattern. The update copies the whole bank.
    cpu.mem_write(BASE+len(binary), b'\x5a'*(BANK-len(binary)))
    initial = bytes(cpu.mem_read(BASE, BANK))
    calls = []
    erase, program, read = (0x13a18, 0x13a42, 0x13a6e) if legacy else (0x15900, 0x1592a, 0x15956)

    def service(m, pc, size, data):
        p, n, buf = [m.reg_read(reg.UC_RISCV_REG_A0+i) for i in range(3)]
        op = pc-BASE
        calls.append((op, p, n))
        assert BASE <= p < p+n <= BASE+2*BANK
        if op == erase:
            assert not ((p | n) & (SECTOR-1))
            m.mem_write(p, b'\xff'*n)
        elif op == program:
            assert m.mem_read(p, n) == b'\xff'*n
            m.mem_write(p, bytes(m.mem_read(buf, n)))
        elif op == read:
            assert 0x80000 <= buf < buf+n <= 0xa0000
            m.mem_write(buf, bytes(m.mem_read(p, n)))
        m.reg_write(reg.UC_RISCV_REG_A0, 0)
        m.reg_write(reg.UC_RISCV_REG_PC, m.reg_read(reg.UC_RISCV_REG_RA))

    for addr in (erase, program, read):
        cpu.hook_add(uc.UC_HOOK_CODE, service, begin=BASE+addr, end=BASE+addr)
    # 010 addresses follow native-handler-excerpts/latest-boot-staging-helpers.txt.
    a.stub(BASE+(0x1774c if legacy else 0x1969e))  # platform logger
    cpu.mem_map(0xf4100000, 4096)
    cpu.mem_write(0x90000, b'\x08\x01'+bytes(62))
    enqueue, poll, reset = (0xe4b2, 0xe804, 0xe752) if legacy else (0x101c2, 0x10558, 0x1049a)
    a.call(BASE+enqueue, 0x90000)
    cpu.reg_write(reg.UC_RISCV_REG_SP, 0x98c00)
    cpu.reg_write(reg.UC_RISCV_REG_RA, a.STOP)
    cpu.emu_start(BASE+poll, BASE+reset, count=3500000)
    assert cpu.reg_read(reg.UC_RISCV_REG_PC) == BASE+reset
    assert cpu.mem_read(0xf410001c, 4) == struct.pack('<I',10)
    assert a.reply == [b'\x08\x01'+bytes(62)]
    expected = [(erase, BASE+BANK, BANK)]
    for offset in range(0, BANK, 256):
        expected += [(read, BASE+offset, 256), (program, BASE+BANK+offset, 256)]
    assert calls == expected + [(erase, BASE, SECTOR), (program, BASE, 8)]
    active = bytes(cpu.mem_read(BASE, BANK))
    backup = bytes(cpu.mem_read(BASE+BANK, BANK))
    assert backup == initial and active[SECTOR:] == initial[SECTOR:]
    assert active[:SECTOR] == struct.pack('<II', 0xa9b8c7d6, 0) + b'\xff'*(SECTOR-8)
    return active, backup


def recovery(low, apps, symbols):
    """Exercise the recorded loader's transfer, validation, boot and restore routines."""
    assert len(low) == LOW_SIZE and boot.ACTIVE == BASE and boot.BACKUP == BASE+BANK
    assert boot.FLASH == BASE-LOW_SIZE and boot.BANK == BANK
    report = {}
    staged = {name: stage(image, symbols.get(name))
              for name, image in apps.items()}

    def untouched(machine, before):
        assert machine.cpu.mem_read(boot.FLASH, LOW_SIZE) == low
        assert machine.backup() == before
        for start, size in machine.erased + machine.programmed:
            assert BASE <= start < start+size <= BASE+BANK

    for name in ('0.1.0.0', '0.1.3.0', '0.19.5.0'):
        for src, dst in ((name, '0.20.0.0'), ('0.20.0.0', name)):
            image = apps[dst]
            m = boot.Recovery(low, *staged[src])
            before = m.backup()
            assert m.run(boot.STARTUP) == 0
            assert m.erased == [(BASE, SECTOR)] and m.active(SECTOR) == b'\xff'*SECTOR
            untouched(m, before)
            m.erased.clear()
            count = m.transfer(image)
            assert m.validate() == 1 and m.active(len(image)) == image
            assert m.erased == [(BASE+i, SECTOR) for i in range(0, len(image), SECTOR)]
            assert m.programmed == [(BASE+i, 256) for i in range(0, len(image), 256)]
            trace = m.handoff(SECTOR)
            assert trace['handoff_entered'] and trace['entry_visits'] == 1 and not trace['recovery_entered']
            untouched(m, before)
            report[src+' -> '+dst] = dict(packets=count, sectors=len(m.erased),
                                         programmed_blocks=len(m.programmed),
                                         last_erase_byte=hex(sum(m.erased[-1])-1),
                                         handoff=trace['final_pc'])
    # Reset between complete transfer requests, before final validation. An erased
    # header or a partial payload should trigger restoration of the staged bank.
    interrupted = {}
    for src, dst in (('0.1.3.0', '0.20.0.0'), ('0.20.0.0','0.1.3.0')):
        marker, before = staged[src]
        image = apps[dst]
        total = (len(image)+55)//56
        stops = [1, total//2, total]
        for stop in stops:
            m = boot.Recovery(low, marker, before)
            assert not m.run(boot.STARTUP)
            assert m.transfer(image, stop) == stop
            untouched(m, before)
            restart = boot.Recovery(low, m.active(), m.backup())
            assert restart.run(boot.STARTUP) == 1
            assert restart.active() == before and restart.erased == [(BASE, BANK)]
            untouched(restart, before)
        interrupted[src+' -> '+dst] = stops
    active = apps['0.20.0.0']
    bad = boot.with_bad_crc(active)
    for saved, should_boot in ((apps['0.1.3.0'], True), (bad, False)):
        m = boot.Recovery(low, bad, saved)
        before = m.backup()
        assert m.run(boot.STARTUP) == should_boot
        untouched(m, before)
        if should_boot:
            assert m.active() == before and m.erased == [(BASE, BANK)]
        else:
            assert not m.erased and not m.programmed
    return dict(transfers=report, low_128_kib_unchanged=True,
                backup_unchanged=True, bad_crc_restored_valid_backup=True,
                both_invalid_stayed_in_recovery=True,
                linked_0801_entry=list(staged), linked_backup_blocks=BANK//256,
                interrupted_after_packets_restored=interrupted,
                note="Captured loader in Unicorn. Modeled NOR services and resets. Handoff stops at first instruction.")


class Application:
    """Independent synthetic XS117 RAM. Run both vendor packet rings and real dispatch."""
    STOP = 0x70000000

    def __init__(self, binary, custom_symbols=None, legacy=False):
        self.reply = []
        self.cpu = m = uc.Uc(uc.UC_ARCH_RISCV, uc.UC_MODE_RISCV32)
        m.mem_map(0x80000, 0x20000)
        m.mem_map(BASE, BANK)
        m.mem_write(BASE, binary)
        m.mem_protect(BASE, BANK, uc.UC_PROT_READ | uc.UC_PROT_EXEC)
        m.mem_map(0x800a0000, 0x40000)
        m.mem_write(0x800a0000, b'\xff'*0x40000)
        m.mem_protect(0x800a0000, 0x40000, uc.UC_PROT_READ)
        m.mem_map(0xe6000000, 4096)
        m.mem_map(0xf00d0000, 4096)
        m.mem_map(0xf00c8000, 4096)
        m.mem_map(0xf0078000, 0x5000)
        m.mem_map(self.STOP, 4096)
        m.mem_write(0x80300, binary[0x1eb88:0x1ee28])
        m.reg_write(reg.UC_RISCV_REG_GP, 0x80b00)
        m.reg_write(reg.UC_RISCV_REG_MSTATUS, 8)
        if legacy:
            self.stub(BASE+0x13c30)
            self.stub(BASE+0x13bd2)
            self.call(BASE+0xe476)
            return
        for pc in (0x109fe, 0x15a22, 0x15b1c, 0x15a9e, 0x15b20, 0x15b38, 0x15b48, 0x15b5a, 0x15b72):
            self.stub(BASE+pc)
        self.write(0x8de10, 1)
        self.write(0x8de40, 100)
        for i in range(126):
            if binary[0x1d69c + 2*i+1]:
                self.write(0x836d0 + 72*i, 1, 1)
            self.write(0x870e4+10*i+2, 4000, 2)
        for i in range(2):
            addr = 0x81b38+i*48
            m.mem_write(addr, struct.pack('<I7B', BASE+0x1df88+i*52, 255,
                                          3 if i == 0 else 1, 0, 100, 60, 0, 1))
            m.mem_write(addr+44, b'\x64'*3)
            self.write(addr+16, 0xffda4163)
        if custom_symbols:
            for key in ('stock_add_interface','stock_add_endpoint','stock_usb_initialize'):
                self.stub(custom_symbols[key])
            self.call(custom_symbols['ns_init'])
            self.write(custom_symbols['board_power_on_safe_usb_selected'], 2, 1)
            self.call(custom_symbols['board_usb_initialize'], 0, 0xf4100000, 0)
        self.call(BASE+0x10186)

    def write(self, addr, value, length=4):
        self.cpu.mem_write(addr, value.to_bytes(length, 'little'))

    def stub(self, addr):
        def handle(cpu, pc, size, opaque):
            ptr = cpu.reg_read(reg.UC_RISCV_REG_A0)
            if pc == BASE+0x109fe:
                cpu.mem_write(ptr, b'ABCDEFGHIJKL')
            elif pc in (BASE+0x15b1c, BASE+0x13c30):
                assert cpu.reg_read(reg.UC_RISCV_REG_A1) == 64
                assert ptr == (0x810dc if pc == BASE+0x13c30 else 0x81bf4)
                self.reply.append(bytes(cpu.mem_read(ptr, 64)))
            cpu.reg_write(reg.UC_RISCV_REG_A0, 0)
            cpu.reg_write(reg.UC_RISCV_REG_PC, cpu.reg_read(reg.UC_RISCV_REG_RA))
        self.cpu.hook_add(uc.UC_HOOK_CODE, handle, begin=addr, end=addr)

    def call(self, addr, *args):
        m = self.cpu
        for index, value in enumerate(args):
            m.reg_write(reg.UC_RISCV_REG_A0+index, value)
        m.reg_write(reg.UC_RISCV_REG_SP, 0x98c00)
        m.reg_write(reg.UC_RISCV_REG_RA, self.STOP)
        try:
            m.emu_start(addr, self.STOP, count=3500000)
        except uc.UcError as error:
            raise RuntimeError(hex(addr),hex(m.reg_read(reg.UC_RISCV_REG_PC))) from error
        assert m.reg_read(reg.UC_RISCV_REG_PC) == self.STOP
        assert m.reg_read(reg.UC_RISCV_REG_SP) == 0x98c00

    def request(self, packet):
        assert len(packet) <= 64 and packet[0] not in (8, 9)
        self.cpu.mem_write(0x90000, packet.ljust(64, b'\0'))
        self.call(BASE+0x101c2, 0x90000)
        self.call(BASE+0x10558)
        assert len(self.reply) == 1, packet.hex()
        return self.reply.pop()


def oem_packets():
    yield from [bytes.fromhex(q) for q in (
        '0102','0103','020300','020301','020400','020401','020500','020501','020700',
        '020800','020901','020a00','020b00','020c00','020d01','020e00','021001','0a01010200')]
    for index in range(4):
        yield bytes((2, 3, 3, index))
    for row in range(6):
        yield bytes((3, 5, row))
        for layer in range(4):
            yield bytes((3, 1, layer, row))
            yield bytes((4, 3, layer, row))
            for system in range(2):
                yield bytes((3, 6, (system << 4) | layer, row))
        for col in range(21):
            for layer in range(4):
                yield bytes((3, 3, layer, row, col))
            yield bytes((4, 1, row, col))
            yield bytes((6, 1, row, col, 0))
    for area, count in enumerate((6, 2)):
        for mode in range(2):
            yield bytes((5, 1, area, mode))
        for packet in range(count):
            yield bytes((5, 3, area, packet))
    for macro in range(16):
        yield bytes((7, 1, macro))
        yield bytes((7, 3, macro, 0))
    # Edit RAM only. Exercise regular, unassigned and transparent assignments.
    for layer in range(4):
        for code in (26, 0, 1):
            yield bytes((3, 4, layer, 2, 8, code, 0))
            yield bytes((3, 3, layer, 2, 8))


def oem_writes():
    # Continuous RT and interval RT. Device-specific axis fields are intentionally zero.
    for mode in (1, 2, 0):
        yield bytes((4, 2, 2, 8, mode)) + struct.pack('<7HBB3H', 750, 750, 750,
            100, 120, 80, 80, 0, 0, 0, 4000, 0)
        yield bytes((4, 1, 2, 8))
    actions = (26, 4, 22)
    for strategy, modes in enumerate(((0,0,0), (1,2,2), (2,1,2), (3,3,3))):
        orders = ((0,1,2), (1,0,2), (2,1,0) if strategy == 2 else (2,0,1))
        for (a, b, c), mode in zip(orders, modes):
            yield bytes((6, 2, 2, 8+a, 10, 2, 8+b, 2, 8+c)) + struct.pack(
                '<4HB', actions[a], actions[b], actions[c], 0, mode)
        for col in (8, 9, 10):
            yield bytes((6, 1, 2, col, 0))


def custom_packets(request):
    sequence = 0

    def ext(cmd, data=b'', magic=b'AGP1', op=0):
        nonlocal sequence
        sequence = (sequence+1) & 255
        q = bytes((16, cmd, 1, sequence)) + magic + bytes((op, len(data))) + data
        r = request(q)
        assert r[:8] == q[:8] and r[8] == 0 and r[9] <= 54, (q.hex(), r.hex())
        return r[10:10+r[9]]

    def read_modes(info, size, fetch):
        blob = bytearray()
        for start in range(0, size, 48):
            length = min(48, size-start)
            block = fetch(struct.pack('<HB', start, length))
            assert len(block) == 6+length and int.from_bytes(block[4:6],'little') == start
            blob.extend(block[6:])
        assert zlib.crc32(blob) == int.from_bytes(info[16:20], 'little')

    info = ext(0x20)
    read_modes(info, 208, lambda pos: ext(0x25, info[8:12]+pos))
    for cmd in (0x26,0x28,0x29,0x2e,0x2f,0x36,0x37,0x38,0x39,0x3a,0x3b,0x3c,0x3f):
        ext(cmd)
    for op in (1,0):
        ext(0x3d, struct.pack('<BI',0,0x123456), op=op)
    for index in range(64):
        ext(0x40, bytes((index,)))
    for stage in range(11):
        ext(0x41, bytes((stage,)))
    for layer in range(4):
        sel = bytes((0, layer))
        info = ext(0x30, sel, b'FNR1')
        n = 360 if not layer else 180 if info[8] & 8 else 378
        read_modes(info, n, lambda pos: ext(0x35, sel + info[12:16] + pos, b'FNR1'))
    for op, chunks in ((0, 1), (1, 8), (5, 4)):
        for chunk in range(chunks):
            r = request(bytes((17, op, 0, chunk, 0))+b'NSL2')
            assert r[:2] == bytes((17, op)) and r[6:9] == b'NS\x02'
    for rate in (60, 75, 90, 120):
        payload = bytes((6, 0, 0, 0))+b'NSL2'+bytes((rate,))
        r = request(b'\x11'+payload+struct.pack('<I',zlib.crc32(payload)))
        assert r[9] == rate and request(b'\x11\x05\x00\x00\x00NSL2')[9] == rate


def compare(apps, symbols, baseline):
    stock = Application(apps['0.1.3.0'])
    prior = Application(*baseline)
    old = Application(apps['0.19.5.0'], symbols['0.19.5.0'])
    new = Application(apps['0.20.0.0'], symbols['0.20.0.0'])
    counts = Counter()
    transcript = hashlib.sha256()
    oem = True

    def request(q):
        a, b = old.request(q), new.request(q)
        assert prior.request(q) == b, ('previous v0.20', q.hex())
        if q == b'\x01\x02':
            assert a[48:57] == OLD and b[48:57] == NEW
            assert a[:48]+a[57:] == b[:48]+b[57:]
        else:
            assert a == b, (q.hex(),a.hex(),b.hex())
        if oem:
            original = stock.request(q)
            assert original[:2] == q[:2], q.hex()
            expected = original[:48]+NEW+original[57:] if q == b'\x01\x02' else original
            assert expected == b, (q.hex(), original.hex(), b.hex())
        counts[q[:2].hex()] += 1
        transcript.update(q.ljust(64,b'\0')+b)
        return b

    last_write = None
    for packet in oem_packets():
        reply = request(packet)
        if packet[:2] == b'\x03\x04':
            last_write = packet
        elif last_write is not None:
            assert packet == b'\x03\x03' + last_write[2:5]
            assert reply[5:7] == last_write[-2:]
            last_write = None
    assert last_write is None
    rows = {}
    for packet in oem_writes():
        reply = request(packet)
        if packet[1] == 2:
            n = len(packet)
            assert reply[:n] == packet, packet.hex()
            rows[packet[0],packet[2:4]] = packet[4:]
        else:
            expected = rows[packet[0],packet[2:4]]
            assert reply[4:4+len(expected)] == expected, packet.hex()
    count = sum(counts.values())
    oem = False
    prior = Application(*baseline)
    old = Application(apps['0.19.5.0'], symbols['0.19.5.0'])
    new = Application(apps['0.20.0.0'], symbols['0.20.0.0'])
    custom_packets(request)
    return dict(oem_exchanges=count, custom_exchanges=sum(counts.values())-count,
                previous_v020_identical_replies=sum(counts.values()),
                exchanges_by_command=dict(sorted(counts.items())),
                candidate_transcript_sha256=transcript.hexdigest(),
                allowed_difference="01 02 bytes 48-56 vs OEM, 54-55 vs 0.19.5 only.",
                note="Linked RV32 queues, synthetic RAM and UID, initialization stubs and vendor IN sink. No physical USB or saved profile changes.")


def check_event_entry(old, new):
    """Check the integer and stack inputs consumed by both native continuations."""
    from verify_input import group, key, LATCH, triple
    sp = 0x99000
    registers = (reg.UC_RISCV_REG_X2, reg.UC_RISCV_REG_GP, reg.UC_RISCV_REG_TP,
                 reg.UC_RISCV_REG_S0, reg.UC_RISCV_REG_S1, *range(reg.UC_RISCV_REG_S2,reg.UC_RISCV_REG_S11+1))
    stack_fill = bytes([0xa5])*0x90
    def probe(b, members, mask, active, baseline=False):
        row, col = divmod(members[0], 21)
        g = group(members[0])
        b.set(g+14, int(active))
        b.put(sp, stack_fill)
        b.set(0x8de1c, 0x56000000, 4)
        for j,k in enumerate(members):
            b.set(key(k), 0x83)  # native acknowledgement clears pending bits 7 and 1
            b.set(key(k)+8, mask>>j & 1)
        u = b.u
        for i in range(1,32):
            u.reg_write(reg.UC_RISCV_REG_X0+i, 0xab000000+i)
        for name,val in dict(GP=0x80b00, SP=sp, S1=LATCH, S3=group(21*row), S4=21*72,
                             S5=72, S6=g, S7=col, S8=g, S9=row, S10=0x8e000).items():
            u.reg_write(getattr(reg,'UC_RISCV_REG_'+name), val)
        u.reg_write(reg.UC_RISCV_REG_MSTATUS,8)
        before = [u.reg_read(i) for i in registers]
        # First hit distinguishes a direct transfer from replay of the legacy
        # eligibility loop at +6f30. The latter is our independent reference.
        first = []
        def stop(cpu,pc,*args):
            first.append(pc-BASE)
            cpu.emu_stop()
        sites = (0x6fca,) if active and baseline else (0x6f2c,0x6fca)
        hooks = [u.hook_add(uc.UC_HOOK_CODE,stop,begin=BASE+i,end=BASE+i) for i in sites]
        u.ctl_flush_tb()
        try:
            u.emu_start(BASE+0x6f28,BASE+0x70be,count=5000)
        finally:
            for hook in hooks:
                u.hook_del(hook)
        assert len(first)==1 and before==[u.reg_read(i) for i in registers]
        assert u.reg_read(reg.UC_RISCV_REG_MSTATUS)&8
        flags = b.get(0x8de1c,4), tuple(b.get(key(k)) for k in members)
        a5 = u.reg_read(reg.UC_RISCV_REG_A5)
        if first[0]==0x6fca:
            assert active and a5==mask and u.reg_read(reg.UC_RISCV_REG_A2)==3
            assert b.read(sp+0x64,3)==bytes(k//21 for k in members)
            assert b.read(sp+0x68,3)==bytes(k%21 for k in members)
        else:
            assert a5==(0 if active else 1)
        assert b.read(sp,0x64)==stack_fill[:0x64] and b.read(sp+0x6c,0x24)==stack_fill[0x6c:]
        return first[0],flags

    totals = Counter()
    # First physical anchor, and a later anchor spanning the last two rows.
    for members in ((21,76,119),(98,107,118)):
        for mode in range(4):
            for latched in range(8):
                for b in (old,new):
                    b.reset()
                    triple(b,members,rule=mode)
                    b.tick(members,latched)
                    assert b.get(group(members[0])+15)==latched
                for mask in range(8):
                    _, reference = probe(old,members,mask,True,True)
                    pc, flags = probe(new,members,mask,True)
                    assert pc==(0x6fca if mask!=latched else 0x6f2c), (members,mode,latched,mask,hex(pc))
                    assert flags==reference==(0x56000001,(1,1,1))
                    totals['edges' if mask!=latched else 'stable']+=1
                assert probe(old,members,7,False)==probe(new,members,7,False)==(0x6f2c,(0x56000000,(0x83,)*3))
                totals['inactive']+=1
    return dict(totals)


def history_guard(b):
    """Only legal histories matching the live mask and native winner may skip."""
    from itertools import permutations, product
    from verify_input import key, triple, group
    members = (23,43,45)
    g = group(23)
    checks = skips = 0
    for mode in range(4):
        b.reset()
        triple(b,members,rule=mode)
        for mask in range(8):
            ids = [j for j in range(3) if mask>>j&1]
            orders = {p+(3,)*(3-len(p)) for p in permutations(ids)}
            b.set(g+15,mask)
            for j,k in enumerate(members):
                b.set(key(k)+8,mask>>j&1)
            for history in product((0,1,2,3,255),repeat=3):
                expected = history[0]+1 if ids else 0
                if mode in (1,2) and mode-1 in ids:
                    expected = mode
                if mode==3 and len(ids)>1:
                    expected = 0
                for winner in (0,1,2,3,255):
                    b.put(g+16,bytes((*history,winner)))
                    actual = b.call('v20_group_event',g,1,2)
                    skip = history in orders and winner==expected
                    assert actual == (0 if skip else 8|mask), (mode,mask,history,winner,actual)
                    checks += 1
                    skips += skip
    assert (checks,skips) == (20000,64)
    return dict(histories=checks, skips=skips)


def check_event_replay(baseline, prior):
    """Match the old dispatcher even on frames without a rebuild or new event byte."""
    sys.path.insert(0, str(HERE.parent/'input'))
    from verify_input import Board, KEYS, bit, key, linked, triple
    from verify_socd import state

    # Frozen DWARF offsets, relative to the original board_state. Use the
    # candidate's own DWARF independently for the second board.
    offsets = dict(initialized=2372, key_context=2301, held_keys=1256, held_action=1304,
                   socd_pressed=1264, native_socd=1280, socd_output=1272, triple_output=1296,
                   controller_suppression=1240, keyboard_rearm=1248, fn_origin_keys=1288, fn_origin=2303)
    fields = {name:prior['symbols']['state']+delta for name,delta in offsets.items()}
    old = Board(baseline, {}, fields)
    old.syms = prior['symbols']
    new, sha = linked()
    assert sha == PIN_020 and digest(baseline) == BASELINE_IMAGE
    rng = random.Random(20261222)
    history = hashlib.sha256()
    frames = 0
    for n in (1,3,21):
        for mode in range(4):
            keys = rng.sample(KEYS,3*n)
            for b in (old,new):
                b.reset()
                for i in range(n):
                    triple(b,keys[3*i:3*i+3],(4+3*i,5+3*i,6+3*i),(mode+i)%4)
                b.tick(keys,0)
            latch = blocks = rearms = 0
            for frame in range(320):
                k = rng.choice(keys)
                index = keys.index(k)
                mask = rng.choice([0,2,16,128,130])
                step = frame%10
                if step == 0:
                    latch = rng.getrandbits(len(keys))
                elif step == 1:
                    latch ^= 1<<index
                elif step == 2:
                    blocks ^= bit(k)
                elif step == 3:
                    rearms ^= bit(k)
                elif step == 4:
                    mask = 16
                for b in (old,new):
                    b.set(0x8de1c,0,4)
                    b.set(b.fields['controller_suppression'],blocks,8)
                    b.set(b.fields['keyboard_rearm'],rearms,8)
                    if step in (4,5):
                        b.set(key(k),b.get(key(k)) ^ mask)
                    if step == 0:
                        b.tick(keys,latch)
                    else:
                        if step == 1:
                            b.set(key(k)+8,(latch>>index)&1)
                        b.call('board_key_process_hook')
                before, after = state(old), state(new)
                assert before == after, (n,mode,frame,k,[j for j,(x,y) in enumerate(zip(before,after)) if x!=y])
                history.update(repr(before[0]).encode())
                history.update(before[1])
                frames += 1
    assert frames == 3840 and history.hexdigest() == BASELINE_GROUPS
    entries = check_event_entry(old,new)
    assert entries == dict(edges=448,stable=64,inactive=64)
    return dict(frames=frames, groups=[1,3,21], modes=4, direct_dispatches=frames*9//10,
                continuation_checks=entries,
                history_guard=history_guard(new),
                ledger_and_group_sha256=history.hexdigest(),
                note='Synthetic latch, rearm, suppression and member flags. No hardware timing claims.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--boot', required=True, type=Path,
                        help='Private 128 KiB XS117 recovery capture, hash pinned.')
    args = parser.parse_args()
    low = pinned(args.boot, PIN_LOW)
    reference = FIRMWARE / 'custom/v0195'
    old = json.loads((reference/'build-manifest.json').read_bytes())
    new = json.loads((HERE.parent/'build-manifest.json').read_bytes())
    apps = {
        '0.1.0.0': pinned(next(FIRMWARE.glob('XS117*_v0.1.0.0_*.bin')), PIN_010),
        '0.1.3.0': pinned(next(FIRMWARE.glob('XS117*_v0.1.3.0_*.bin')), PIN_013),
        '0.19.5.0': pinned(reference/'AE64-Pro-v0.19.5.candidate', PIN_195),
        '0.20.0.0': (HERE.parent/'AE64-Pro-v0.20.candidate').read_bytes()
    }
    for img in apps.values():
        header(img)
    previous, candidate = apps['0.19.5.0'], apps['0.20.0.0']
    identity = identity_only(previous)
    assert old['sha256'] == PIN_195 and new['version'] == '0.20.0.0'
    assert new['bytes'] == len(candidate)
    expected, delta = check_layout(apps['0.1.3.0'], previous, candidate, old, new)
    baseline, prior = baseline20()
    prior_delta = check_native_delta(apps['0.1.3.0'], baseline, candidate, prior, new)
    symbols = {'0.19.5.0':old['symbols'], '0.20.0.0':new['symbols']}
    protocol = compare(apps, symbols, (baseline, prior['symbols']))
    assert protocol['oem_exchanges'] == 978 and protocol['custom_exchanges'] == 141
    assert protocol['previous_v020_identical_replies'] == 1119
    assert protocol['candidate_transcript_sha256'] == PIN_TRANSCRIPT
    report = dict(
        hardware=False, sha256=digest(candidate), loader_sha256=PIN_LOW,
        previous_v020=prior_delta,
        event_replay=check_event_replay(baseline, prior),
        verifier_sha256=digest(Path(__file__).read_bytes().replace(b'\r\n',b'\n')),
        binaries={k:digest(img) for k,img in apps.items()},
        size=len(candidate), identity_reference_sha256=digest(identity), layout_delta=delta,
        matching_patches=len(new['patches']), matching_native_symbols=len(new['abi']),
        identity_rejected_mutations=negative_controls(identity, identity, PIN_IDENTITY),
        rejected_mutations=negative_controls(candidate, expected, PIN_020),
        protocol=protocol, recovery=recovery(low, apps, symbols))
    (HERE/'boundary-results.json').write_bytes((json.dumps(report, indent=2)+'\n').encode())
    print('PASS', report['sha256'], report['protocol']['oem_exchanges'], 'OEM exchanges,',
          report['protocol']['custom_exchanges'], 'custom exchanges,',
          len(report['recovery']['transfers']), 'modeled transfers; no device access.')


if __name__ == '__main__':
    main()
