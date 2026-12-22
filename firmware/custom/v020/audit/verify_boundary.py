"""Offline audit for the identity-only XS117 0.20 port. No HID or network access.
SPDX-License-Identifier: MIT
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import struct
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

BASE = 0x80020000
BANK = 0x40000
LOW_SIZE = 0x20000
SECTOR = 4096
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


def identity_only(previous, candidate):
    header(previous)
    header(candidate)
    assert previous.count(OLD) == 1 and previous.index(OLD) == 0x311de
    expected = bytearray(previous.replace(OLD, NEW))
    struct.pack_into('<I', expected, 16, zlib.crc32(expected[SECTOR:]))
    assert expected == candidate, ('unexpected binary difference', digest(expected), digest(candidate))
    return [hex(i) for i, (a, b) in enumerate(zip(previous, candidate)) if a != b]


def negative_controls(reference, candidate):
    # Recalculate the CRC after payload mutations so a valid checksum alone cannot pass.
    checks = []
    for offset in (0, 4, 8, 12, 16, 20, SECTOR, 0x104be, 0x1f000, 0x311e4, len(candidate)-1):
        changed = bytearray(candidate)
        changed[offset] ^= 1
        if offset >= SECTOR:
            struct.pack_into('<I', changed, 16, zlib.crc32(changed[SECTOR:]))
        try:
            identity_only(reference, changed)
        except AssertionError:
            checks.append(hex(offset))
        else:
            raise AssertionError(offset)
    return checks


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
    staged = {name: stage(image, None if name in ('0.1.0.0','0.1.3.0') else symbols)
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


def compare(apps, symbols):
    stock = Application(apps['0.1.3.0'])
    old = Application(apps['0.19.5.0'], symbols)
    new = Application(apps['0.20.0.0'], symbols)
    counts = Counter()
    transcript = hashlib.sha256()
    oem = True

    def request(q):
        a, b = old.request(q), new.request(q)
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
    old = Application(apps['0.19.5.0'], symbols)
    new = Application(apps['0.20.0.0'], symbols)
    custom_packets(request)
    return dict(oem_exchanges=count, custom_exchanges=sum(counts.values())-count,
                exchanges_by_command=dict(sorted(counts.items())),
                candidate_transcript_sha256=transcript.hexdigest(),
                allowed_difference="01 02 bytes 48-56 vs OEM, 54-55 vs 0.19.5 only.",
                note="Linked RV32 queues, synthetic RAM and UID, initialization stubs and vendor IN sink. No physical USB or saved profile changes.")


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
    changed = identity_only(previous, candidate)
    assert old['sha256'] == PIN_195 and new['sha256'] == digest(candidate)
    assert new['version'] == '0.20.0.0' and new['bytes'] == len(candidate)
    for field in ('base_sha256','patches','abi','static_bytes','budget','heap_bytes'):
        assert old[field] == new[field], field
    assert new['base_sha256'] == PIN_013 and len(new['patches']) == 117
    for offset, original, edited, label in new['patches']:
        i = int(offset, 16)
        end = i+len(bytes.fromhex(edited))
        assert SECTOR <= i < end <= len(apps['0.1.3.0']), label
        assert apps['0.1.3.0'][i:end].hex() == original and candidate[i:end].hex() == edited
    for key in ('ns_init','stock_add_interface','stock_add_endpoint','stock_usb_initialize',
                'board_power_on_safe_usb_selected','board_usb_initialize'):
        assert old['symbols'][key] == new['symbols'][key], key
    report = dict(
        hardware=False, sha256=digest(candidate), loader_sha256=PIN_LOW,
        verifier_sha256=digest(Path(__file__).read_bytes().replace(b'\r\n',b'\n')),
        binaries={k:digest(img) for k,img in apps.items()},
        size=len(candidate), changed_bytes=changed,
        matching_patches=len(new['patches']), matching_native_symbols=len(new['abi']),
        rejected_mutations=negative_controls(previous, candidate),
        protocol=compare(apps, old['symbols']), recovery=recovery(low, apps, old['symbols']))
    (HERE/'boundary-results.json').write_bytes((json.dumps(report, indent=2)+'\n').encode())
    print('PASS', report['sha256'], report['protocol']['oem_exchanges'], 'OEM exchanges,',
          report['protocol']['custom_exchanges'], 'custom exchanges,',
          len(report['recovery']['transfers']), 'modeled transfers; no device access.')


if __name__ == '__main__':
    main()
