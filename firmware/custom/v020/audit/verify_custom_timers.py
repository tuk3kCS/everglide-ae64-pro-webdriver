"""Offline RV32 regressions for preemption and long-running startup timers.

Model the hardware tick and explicitly interrupt the linked scheduler with
the linked event handler. The injected callback does not emulate USB DMA.
"""
import hashlib
import json
import sys
from pathlib import Path

from elftools.elf.elffile import ELFFile

HERE = Path(__file__).resolve().parent
D = HERE.parent
sys.path.insert(0, str(D/'supervised'))
from verify_recovery import Boot, SP, STOP, check_usb_persona, reg, state_layout, word

if not __debug__:
    raise RuntimeError('Assertions required')

MASK = 0xffffffff
TICK = 0x8de40


def race(data, syms, fields, pref, before, event):
    t = Boot(data, syms, pref=pref)
    assert t.selector == pref
    m = t.m
    m.mem_map(0xf300c000, 4096)
    check_usb_persona(t, True)
    def get(key):
        return m.mem_read(fields[key], 1)[0]
    def clock(tick):
        m.mem_write(TICK, word(tick & MASK))
    clock(before)
    assert get('usb_startup') == 1
    if event == 6:
        t.run(syms['event'], STOP, 0, 1)
        t.run(syms['event'], STOP, 0, 5)
        assert get('usb_startup') == 2 and get('suspended')
    # Interrupt between the elapsed-time sample and entry into the USB
    # critical section. Preserve scheduler registers and its stack exactly.
    sample = syms['keyboard_sample_queue']
    m.reg_write(reg.UC_RISCV_REG_SP, SP)
    m.reg_write(reg.UC_RISCV_REG_RA, STOP)
    m.emu_start(syms['board_schedule_hook'], sample, count=1000000)
    assert t.read(reg.UC_RISCV_REG_PC) == sample
    assert t.read(reg.UC_RISCV_REG_MSTATUS) & 8
    context = m.context_save()
    now = (before + 1) & MASK
    clock(now)
    m.reg_write(reg.UC_RISCV_REG_MSTATUS, 0)
    m.reg_write(reg.UC_RISCV_REG_RA, STOP)
    m.reg_write(reg.UC_RISCV_REG_A0, 0)
    m.reg_write(reg.UC_RISCV_REG_A1, event)
    m.emu_start(syms['event'], STOP, count=1000000)
    assert t.read(reg.UC_RISCV_REG_PC) == STOP
    assert get('usb_startup') == 2 and not get('suspended')
    assert m.mem_read(fields['usb_startup_at'], 4) == word(now)
    m.context_restore(context)
    m.emu_start(sample, STOP, count=1000000)
    assert t.read(reg.UC_RISCV_REG_PC) == STOP
    assert get('usb_startup') == 2 and get('usb_phase') == 0, (pref, event, now, get('usb_startup'), get('usb_phase'))
    clock(now + 4999)
    t.run(syms['board_schedule_hook'])
    assert get('usb_startup') == 2 and get('usb_phase') == 0
    clock(now + 5000)
    t.run(syms['board_schedule_hook'])
    assert get('usb_startup') == 3 and get('usb_phase') == 3
    assert m.mem_read(fields['usb_phase_at'], 4) == word((now + 5000) & MASK)


def amber(data, syms, safe, start):
    t = Boot(data, syms, depth=(20000, 20000) if safe else (55000, 55000))
    assert t.mode == int(safe)
    m = t.m
    boot = syms['boot']
    # Simulate startup near wrap. The sensor capture and all four metadata
    # bytes plus boot mode must be unaffected by indication expiry.
    m.mem_write(boot + 28, word(start))
    def snapshot():
        return (bytes(m.mem_read(boot, 26)), bytes(m.mem_read(boot + 28, 12)),
                m.mem_read(syms['board_power_on_safe_usb_selected'], 1)[0])
    initial = snapshot()
    cases = [(0,1), (179,1), (180,0), (319,0), (320,1), (499,1), (500,0),
             (639,0), (640,1), (819,1), (820,0), (MASK,0), (0,0), (179,0),
             (320,0), (640,0), (819,0), (820,0)]
    for elapsed, expected in cases:
        t.run(syms['board_power_on_amber'], STOP, (start + elapsed) & MASK)
        assert t.read(reg.UC_RISCV_REG_A0) == int(safe and expected), (safe, start, elapsed, expected)
        assert snapshot() == initial
    return len(cases)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def main():
    elf = D/'AE64-Pro-v0.20.elf'
    data = (D/'AE64-Pro-v0.20.candidate').read_bytes()
    manifest = json.loads((D/'build-manifest.json').read_bytes())
    assert digest(data) == manifest['sha256']
    assert digest(elf.read_bytes()) == manifest['elf_sha256']
    syms = manifest['symbols']
    fields, _ = state_layout(syms, elf)
    with elf.open('rb') as f:
        entry = ELFFile(f).get_section_by_name('.symtab').get_symbol_by_name('boot')[0].entry
        assert (entry.st_value, entry.st_size) == (syms['boot'], 40)
    cases = 0
    for pref in (1, 2):
        for event in (1, 6):
            for before in (100, MASK - 255, MASK):
                race(data, syms, fields, pref, before, event)
                cases += 1
    pulses = sum(amber(data, syms, safe, start)
                 for safe in (False, True) for start in (0, MASK - 255))
    assert (cases, pulses) == (12, 72)
    report = dict(sha256=digest(data), elf_sha256=manifest['elf_sha256'], hardware=False,
                  script_sha256=digest(Path(__file__).read_bytes()),
                  usb_preemptions=cases, events=['reset', 'resume'], personas=['native', 'managed'],
                  grace_ms=5000, amber_samples=pulses, boot_bytes=40, amber_repeated=False,
                  scope='Linked scheduler, USB callback and safe-mode indicator. Synthetic tick and IRQ timing.')
    (HERE/'custom-timer-results.json').write_bytes((json.dumps(report, indent=2)+'\n').encode())
    print('PASS', report['sha256'], cases, 'USB preemptions,', pulses, 'amber samples')


if __name__ == '__main__':
    main()
