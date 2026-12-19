"""Offline, exact-image RV32 tests. No access to the keyboard.

Use verify(data, syms) with the linked image bytes and integer symbol map.
ADC/timer and ROM services are modeled. UID harvesting, power-on sensing,
proof selection, calibration layout and release dispatch run on target code.
"""
import hashlib
import json
import struct
import zlib
from pathlib import Path

import unicorn as uc
from unicorn import riscv_const as reg

if __package__:
    from . import recovery_port as port
else:
    import recovery_port as port

if not __debug__:
    raise RuntimeError('Assertions required')

APP, STOP, FLASH = 0x80020000, 0x70000000, 0x800a1000
ADC, TIMER, RING, PERF = 0xf3080000, 0xe6000000, 0x876d0, 0x870e4
PAIR = (21, 111)
MAGIC, OLD, NEW, PACKED = 0x20250508, 0x20260929, 0x20260625, 0x584b4331
UID = bytes(range(1, 13))
SP = 0x9f000


def word(v):
    return struct.pack('<I', v)


def record(payload):
    return payload + word(zlib.crc32(payload))


def inventory(data, syms):
    firmware = Path(__file__).resolve().parents[3]
    stock = next(firmware.glob('XS117*_v0.1.3.0_*.bin')).read_bytes()
    assert hashlib.sha256(stock).hexdigest() == 'f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81'
    for off, expected, symbol, rd in port.patches():
        x = struct.unpack_from('<I', data, off)[0]
        delta = (x >> 31 << 20) | (x >> 12 & 255) << 12 | (x >> 20 & 1) << 11 | (x >> 21 & 1023) << 1
        assert stock[off:off+4].hex() == expected and x & 4095 == 111 | rd << 7
        assert delta < 1 << 20 and APP + off + delta == syms[symbol]
    for off, expected, symbol in port.pointer_patches():
        assert stock[off-4:off+4] == word(0xf204) + bytes.fromhex(expected)
        assert data[off-4:off+4] == word(0xf204) + word(syms[symbol])
    for a, b in [(0x109fe, 0x10a5c), (0x1073a, 0x10830), (0x1d560, 0x1d69c),
                 (0x106b6, 0x106be), (0x106c2, 0x106c6), (0x8b8e, 0x8b92)]:
        assert data[a:b] == stock[a:b]
    assert data[0x10492:0x1049c].hex() == 'b70710f42947d8cffdbf'
    assert data[0x1ea20:0x1ea28] == word(ADC) + word(ADC + 0x4000)
    assert data[0x1d564:0x1d5a0:8] == bytes([12, 8, 0, 13, 9, 10, 11, 1])


class Boot:
    def __init__(self, data, syms, *, stamp=NEW, packed=False, pref=2, depth=(55000,55000), fault='', keymap=None, bottoms=(20000,20000)):
        m = self.m = uc.Uc(uc.UC_ARCH_RISCV, uc.UC_MODE_RISCV32)
        self.syms = syms
        for address, size in [(APP, 0x40000), (0x80000, 0x20000), (STOP, 4096),
                              (ADC, 0x8000), (0x800a0000, 0x20000), (TIMER, 4096), (0x2001f000, 4096)]:
            m.mem_map(address, size)
        m.mem_write(APP, data)
        m.mem_write(0x80300, data[0x1eb88:0x1ee28])
        m.reg_write(reg.UC_RISCV_REG_GP, 0x80b00)
        m.reg_write(reg.UC_RISCV_REG_MSTATUS, 8)
        m.mem_write(STOP, b'\x82\x80'*4)
        m.mem_write(0x2001ff0c, word(0x2001f100))
        m.mem_write(0x2001f10c, word(STOP+4))
        self.ids, self.cycles = [], 0
        self.depth, self.fault = depth, fault
        for pc in (APP+0x15956, APP+0x197ba, APP+0x1969e, STOP+4):
            m.hook_add(uc.UC_HOOK_CODE, self.service, begin=pc, end=pc)
        m.hook_add(uc.UC_HOOK_MEM_READ, self.advance, begin=TIMER, end=TIMER+3)
        # No writes to code, calibration, proof or ROM allowed, even on rejection.
        for start, end in [(APP, APP+0x3ffff), (0x800a0000, 0x800bffff), (0x2001f000, 0x2001ffff)]:
            m.hook_add(uc.UC_HOOK_MEM_WRITE, self.fail_write, begin=start, end=end)
        for bank in range(2):
            start = RING+bank*128
            m.mem_write(ADC+bank*0x4000+0x800, struct.pack('<4I', 0x301, start, 0, 31))
        if fault == 'adc':
            m.mem_write(ADC+0x1110, word(0x200000))
        if fault == 'dma':
            m.mem_write(ADC+0x804, word(RING+4))
        selectors = struct.unpack_from('<126H', data, 0x1d5a0)
        assert [selectors[x] for x in PAIR] == [0x503, 0x701]
        rows = [struct.pack('<HHHHBB', i+1, 3600, 100, (bottoms[PAIR.index(i)] if i in PAIR else 20000) + (fault == 'bottom' and i == PAIR[1]), 1, 0)
                for i in range(126)]
        header = word(0 if fault == 'header' else MAGIC)+word(stamp)
        if packed:
            header += word(PACKED)+word(0x010a0040 if fault != 'count' else 0x010a003f)
        m.mem_write(FLASH, header+b''.join(r for i, r in enumerate(rows) if not packed or selectors[i] != 65535))
        invalid = (stamp not in (NEW,OLD)) or (packed and stamp == OLD) or fault in ('header','count')
        self.run(APP+0xd504, APP+0xd528 if invalid else STOP)
        if invalid:
            return
        for i, r in enumerate(rows):
            assert m.mem_read(PERF+10*i,10) == (r if not packed or selectors[i] != 65535 else bytes(10))
        pressed,released=(65535,65535) if fault=='unconfigured' else (
            (49000,50000) if fault=='threshold_gap' else (27000,50000))
        qos = record(struct.pack('<IHHHBB', 1, pressed, released, 1000, 0xc1, 0))
        m.mem_write(0x800b2000+0x1d10, qos if fault != 'qol' else bytes(16))
        identity={'uid':UID[::-1],'blank_uid':bytes(12),'erased_uid':b'\xff'*12}.get(fault,UID)
        proof = record(struct.pack('<I12s8HBBHI', 0x32524341, identity,
                                   20000,20000,55000,55000,20000,20000,pressed,released,
                                   pref, 2 if fault == 'incomplete' else 3, int(fault=='reserved'),
                                   2 if fault == 'revision' else 1))
        m.mem_write(0x800b2000+0x1bc0, proof if fault != 'crc' else proof[:-4]+bytes(4))
        if keymap is not None:
            assert len(keymap)==8192
            m.mem_write(0x800b2000,keymap)
        self.run(APP+0x106be, syms['ns_init'])
        assert self.ids == [8,9,10,11] and self.read(reg.UC_RISCV_REG_RA) == APP+0x106c2
        assert self.read(reg.UC_RISCV_REG_SP) == SP
        self.selector = m.mem_read(syms['board_power_on_safe_usb_selected'],1)[0]
        self.run(syms['board_power_on_status'], STOP, 0x9f800)
        self.mode, self.reason = m.mem_read(0x9f801, 2)

    def read(self, register):
        return self.m.reg_read(register)

    @staticmethod
    def fail_write(m, access, addr, n, value, context):
        raise AssertionError(f'unexpected startup write {addr:#x}')

    def service(self, m, pc, size, context):
        arg = self.read(reg.UC_RISCV_REG_A0)
        if pc == APP+0x15956:
            length = self.read(reg.UC_RISCV_REG_A1)
            assert 0x800a0000 <= arg <= 0x800c0000-length and length
            m.mem_write(self.read(reg.UC_RISCV_REG_A2), bytes(m.mem_read(arg, length)))
        elif pc == STOP+4:
            self.ids.append(arg)
            uid={'blank_uid':bytes(12),'erased_uid':b'\xff'*12}.get(self.fault,UID)
            m.reg_write(reg.UC_RISCV_REG_A0, int.from_bytes((uid+bytes(4))[(arg-8)*4:(arg-7)*4], 'little'))
        m.reg_write(reg.UC_RISCV_REG_PC, self.read(reg.UC_RISCV_REG_RA))

    def advance(self, m, access, addr, size, value, context):
        self.cycles += 1
        tick=0xffffc000 if self.fault=='timer' else (0xffffc000+self.cycles*8000)&0xffffffff
        m.mem_write(TIMER,word(tick))
        for bank in range(2):
            cycle = ((self.cycles & 1) if self.fault != 'stuck' else 0) << 31
            m.mem_write(ADC+bank*0x4000+0x800, word(cycle | 0x301))
            for pos, sample in [(31,40000)] if bank else [(31,40000),(23,self.depth[0]),(29,self.depth[1])]:
                channel = [[12,8,0,13],[9,10,11,1]][bank][pos%4]
                m.mem_write(RING+128*bank+4*pos, word((cycle ^ 0x80000000) | channel<<20 | (pos%4)<<16 | sample))

    def run(self, pc, stop=STOP, *args):
        m = self.m
        m.reg_write(reg.UC_RISCV_REG_SP, SP)
        m.reg_write(reg.UC_RISCV_REG_RA, STOP)
        for i, arg in enumerate(args):
            m.reg_write(reg.UC_RISCV_REG_A0+i, arg)
        m.emu_start(pc, stop, count=20000000 if self.fault=='timer' else 1000000)
        assert self.read(reg.UC_RISCV_REG_PC) == stop, hex(self.read(reg.UC_RISCV_REG_PC))


def state_layout(syms, elf_path):
    from elftools.elf.elffile import ELFFile
    structs = {}
    with elf_path.open('rb') as fp:
        elf = ELFFile(fp)
        assert elf.get_section_by_name('.symtab').get_symbol_by_name('state')[0].entry.st_value == syms['state']
        for unit in elf.get_dwarf_info().iter_CUs():
            for die in unit.iter_DIEs():
                name = die.attributes.get('DW_AT_name')
                if die.tag != 'DW_TAG_structure_type' or not name or name.value not in (b'board_state', b'profile_cycle'):
                    continue
                fields = {m.attributes['DW_AT_name'].value.decode(): m.attributes['DW_AT_data_member_location'].value
                          for m in die.iter_children() if m.tag == 'DW_TAG_member'}
                if fields:
                    structs[name.value] = fields
    state = {k: v+syms['state'] for k, v in structs[b'board_state'].items()}
    return state, {k: state['cycle']+v for k, v in structs[b'profile_cycle'].items()}


def profile_tests(data, syms, elf_path):
    state, cycle = state_layout(syms, elf_path)
    watchdog_test(data, syms, state)
    addr = 0x836d0 + 72*23
    action = int.from_bytes(data[0x1a8e8:0x1a8ec], 'little')
    for slot in range(4):
        for block in [0, 0x8de20, 0x8dd94, 0x8dd98, 0x8dd9c, 0x8dda0]:
            t = Boot(data, syms)
            m = t.m
            # Stub only the native status notification at the USB boundary.
            m.hook_add(uc.UC_HOOK_CODE, t.service, begin=APP+0x101c2, end=APP+0x101c2)
            for field in ('initialized', 'profile_valid'):
                m.mem_write(state[field], bytes([1]))
            m.mem_write(state['profile'], bytes([slot]))
            m.mem_write(0x836c0, bytes([slot]))
            if block:
                m.mem_write(block, word(1))
            m.mem_write(addr+8, bytes([1,1]))
            t.run(action, STOP, addr)
            assert m.mem_read(cycle['held'], 8) == struct.pack('<Q', 4)
            assert m.mem_read(cycle['pending'], 1)[0] == (not block)
            t.run(APP+0x10610, APP+0xd9f2)
            assert m.mem_read(0x836c0, 1)[0] == (slot if block else (slot+1)%4)
            assert m.mem_read(0x8de20, 4) == word(int(block == 0x8de20) if block else 0x88)
            # Native s5 carries event 11. A non-release must leave ownership intact.
            for register, value in [(reg.UC_RISCV_REG_S10, addr), (reg.UC_RISCV_REG_S1, 1),
                                    (reg.UC_RISCV_REG_S2, 2), (reg.UC_RISCV_REG_S11, 0x836d0)]:
                m.reg_write(register, value)
            t.run(APP+0x8a74, APP+0x8ac6)
            assert m.mem_read(cycle['released'], 8) == bytes(8)
            t.run(APP+0x8b8e, APP+0x8ac6)
            assert m.mem_read(addr+9, 1)[0] == 11
            assert m.mem_read(cycle['released'], 8) == struct.pack('<Q', 4)


def mouse_tests(data, syms):
    for pref in (1, 2):
        t = Boot(data, syms, pref=pref)
        m = t.m
        t.run(APP+0x6928)
        assert m.mem_read(0x8dd20, 8) == struct.pack('<4BI', 0, 0, 8, 5, 0x81338)
        for i, (tick, delta) in enumerate([(100,1), (103,3), (109,6), (150,1)]):
            m.mem_write(0x8de40, word(tick))
            m.mem_write(0x8de1c, word(0x200))
            m.mem_write(0x812fc, bytes([16]))
            m.mem_write(0x8131c, bytes((4,2,1,255,1)))
            t.run(APP+0x6c7a)
            assert m.mem_read(0x81338+5*i, 5) == bytes((4,2,delta,256-delta,1))
            assert m.mem_read(0x8dd20, 1)[0] == i+1 and m.mem_read(0x812fc, 1)[0] == 0
    # Exercise the real stock zero-fill against nonzero bytes over the entire
    # reserved region, including the dual USB selector and all custom state.
    t.m.mem_map(0,8192)
    t.m.mem_write(0x8ac7c, bytes([0xa5])*6144)
    t.run(APP+0x172a0)
    assert t.m.mem_read(0x8ac7c,6144) == bytes(6144)


def migration_test(data, syms):
    # Replay an 010-era profile0 layout. Calibration, identity, QOL and proof
    # remain synthetic and no real device memory is required by this fixture.
    t = Boot(data, syms, stamp=OLD)
    m = t.m
    m.mem_map(0,8192)
    t.run(APP+0x172a0)
    for page in (0x800a0000,0x800a2000,0x800a3000,*range(0x800b0000,0x800c0000,4096)):
        m.mem_write(page, word(MAGIC)+word(OLD))
    # Any attempt to call native program or erase fails the test. Include
    # the intervening native profile and Fn loader, starting before ADC init.
    def reject_io(m, pc, size, context):
        raise AssertionError(f'unexpected migration write service: {pc:#x}')
    for pc in (APP+0x15900, APP+0x1592a):
        m.hook_add(uc.UC_HOOK_CODE, reject_io, begin=pc, end=pc)
    t.run(APP+0xd9ce)
    assert m.mem_read(0x8de20, 4) == word(0)
    t.ids.clear()
    t.run(APP+0x106be, syms['ns_init'])
    assert m.mem_read(syms['board_power_on_safe_usb_selected'],1)[0] == 2
    check_usb_persona(t, True)


def watchdog_test(data, syms, state):
    t = Boot(data, syms, pref=1)
    m = t.m
    m.mem_write(0x81bd0, word(100)*2)
    for tick, count in [(200,0),(201,1),(502,1)]:
        m.mem_write(0x8de40, word(tick))
        # Native service jumps from 0xe26e back to its shared epilogue.
        t.run(APP+0xe200,APP+0xe156)
        assert m.mem_read(state['native_keyboard_timeouts'],8) == word(count)*2
        assert m.mem_read(0x8ddc4,2) == bytes([count,count])


def check_usb_persona(t, controller):
    """Run native HID setup through the real custom initializer, stop before PHY I/O."""
    m, syms = t.m, t.syms
    t.run(APP+0x1177a, APP+0x1347e, 0, 0xf300c000)
    assert t.read(reg.UC_RISCV_REG_A2) == syms['event']
    assert m.mem_read(syms['board_power_on_safe_usb_selected'],1)[0] == t.selector
    # All four callback slots must exist even when the public interface is
    # hidden. Only the latter is exposed to host enumeration.
    assert m.mem_read(0x91a74,1)[0] == 4
    for offset, callback in ((0x280, 'in_complete'), (0x340, 'out_complete')):
        assert m.mem_read(0x91800+offset+5*12, 4) == word(syms[callback])
    for offset, kind in ((0x1ceec,1), (0x1cef0,2), (0x1cef8,7)):
        t.run(int.from_bytes(m.mem_read(APP+offset,4), 'little'))
        desc = m.mem_read(t.read(reg.UC_RISCV_REG_A0), 18)
        assert desc[1] == kind
        if kind == 1:
            assert desc[8:14] == bytes.fromhex('a61c0a30')+bytes([13 if controller else 14,1])
        else:
            assert desc[2:5] == bytes([131,0,4] if controller else [91,0,3])
    m.mem_write(0x9f000, bytes.fromhex('c020000004002800')+bytes(8))
    t.run(APP+0x125f2, STOP, 0, 0x9f000, 0x9f008, 0x9f00c)
    assert t.read(reg.UC_RISCV_REG_A0) == 1
    p, n = struct.unpack('<II', m.mem_read(0x9f008, 8))
    assert n == (40 if controller else 16)
    assert (b'XUSB10' in m.mem_read(p,n)) == controller


def verify(data, syms):
    inventory(data, syms)
    for stamp, packed in [(OLD, False), (NEW, False), (NEW, True)]:
        for depth, pref, result in [
                ((55000,55000),2,(2,0,0)), ((55000,55000),1,(1,0,0)),
                ((20000,20000),2,(1,1,2)), ((20000,55000),2,(1,1,3)),
                ((55000,20000),2,(1,1,3)), ((37000,37000),2,(1,1,3))]:
            test = Boot(data, syms, stamp=stamp, packed=packed, depth=depth, pref=pref)
            actual = (test.selector, test.mode, test.reason)
            assert actual == result, (stamp, packed, depth, pref, actual)
            check_usb_persona(test, result[1] == 0)
        for fault in ('adc','dma','stuck','uid','bottom','crc','revision','qol','incomplete'):
            test = Boot(data, syms, stamp=stamp, packed=packed, fault=fault)
            assert test.selector == 1 and test.mode == 1, (stamp, packed, fault)
            check_usb_persona(test, False)
    for stamp, packed, fault in [(0,False,''),(OLD,True,''),(OLD,False,'header'),(NEW,True,'count')]:
        Boot(data, syms, stamp=stamp, packed=packed, fault=fault)
    mouse_tests(data, syms)
    migration_test(data, syms)
    profile_tests(data, syms, Path(__file__).resolve().parents[1]/'AE64-Pro-v0.19.3.elf')
    print('Recovery: 45 boot and USB descriptor scenarios, four loader rejections, 24 cycle/guard cases, '
          'eight queued mouse reports, native BSS clear, legacy startup, both native watchdogs passed',
          hashlib.sha256(data).hexdigest())


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[1]
    manifest = json.loads((root/'build-manifest.json').read_bytes())
    candidate = (root/'AE64-Pro-v0.19.3.candidate').read_bytes()
    assert hashlib.sha256(candidate).hexdigest() == manifest['sha256']
    assert hashlib.sha256((root/'AE64-Pro-v0.19.3.elf').read_bytes()).hexdigest() == manifest['elf_sha256']
    verify(candidate, manifest['symbols'])
