"""XS117 early ownership at the exact scanner/dispatcher boundary.
SPDX-License-Identifier: MIT

The real RAM ADC handler and RV32 scanner see the same sample sequence.
Force report publication in the gap between scan return and key dispatch.
USB endpoint submission is intercepted. No device or wall clock is used.
"""
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'replay'))
from verify_time import Harness, APP, CODES, KEYS, O, I, TWO_MS, bit, cfg, key, ledger
from compare import owner, reg, uc

GATE = 0x8de1c
GAP = APP+0x8cc0
EXIT = APP+0x8cd8
PC, SP = reg.UC_RISCV_REG_PC, reg.UC_RISCV_REG_SP


def enter(h, k, nkro, age, mode):
    # The first sample publishes early. The third gives the scanner a
    # legitimate filter confirmation. For NKRO cross the timer rollover.
    start = (1 << 32)-24000 if nkro else 1000
    h.begin(mode, nkro)
    for t in (start, start+3000):
        h.adc(t, k, 22000)
        h.scan(t)
        h.assert_pending(k, True)
    h.adc(start+age, k, 22000)
    b = h.b
    u = b.u
    u.reg_write(reg.UC_RISCV_REG_GP, 0x80b00)
    u.reg_write(SP, 0x99000)
    u.reg_write(reg.UC_RISCV_REG_MSTATUS, 8)
    u.reg_write(reg.UC_RISCV_REG_RA, 0x70000000)
    pause = u.hook_add(uc.UC_HOOK_CODE, lambda cpu, *_: cpu.emu_stop(), begin=GAP, end=GAP)
    try:
        u.emu_start(APP+0x8cbc, EXIT, count=1000000)
    finally:
        u.hook_del(pause)
    assert u.reg_read(PC) == GAP and u.reg_read(reg.UC_RISCV_REG_MSTATUS) & 8
    assert b.get(key(k)+8) & 1 and b.get(key(k)+9) == 1
    assert b.get(key(k)) & 0x82 and b.get(GATE, 4) & 0x101
    assert not b.get(b.fields['held_keys'], 8)
    return start


def publish(h):
    b = h.b
    b.call('board_endgame_publish_now')
    b.call(0xe138)
    packets = h.trace.writes.copy()
    for ep, packet in packets:
        b.call('board_keyboard_complete', 0, ep, len(packet))
    h.trace.writes.clear()
    return packets


def resume(b):
    b.u.emu_start(GAP, EXIT, count=1000000)
    assert b.u.reg_read(PC) == EXIT and b.u.reg_read(SP) == 0x99000
    assert b.u.reg_read(reg.UC_RISCV_REG_MSTATUS) & 8


def confirm(h):
    count = 0
    b = h.b
    for nkro in (False, True):
        for index, k in enumerate(KEYS):
            for age in (TWO_MS-1, TWO_MS, TWO_MS+1):
                start = enter(h, k, nkro, age, index % 3)
                # Preserve CPU state only, allowing all RAM and endpoint
                # effects of the intervening publication to survive.
                saved = b.u.context_save()
                between = publish(h)
                b.u.context_restore(saved)
                assert h.pending(k) and b.ledger() == [ledger(k, CODES[k])], (k, age, between)
                remaining = b.get(b.fields['grace194'] + owner(k)-1)
                assert (remaining == 0) == (age >= TWO_MS)
                resume(b)
                after = publish(h)
                assert not between and not after, (k, age, between, after)
                assert not h.pending(k) and b.get(b.fields['held_keys'], 8) == bit(k)
                assert b.ledger() == [ledger(k, CODES[k])]
                released = start+age+3000
                h.adc(released, k, 26000)
                h.scan(released)
                assert h.edges == [(start, k, True), (released, k, False)], (k, h.edges)
                assert not b.ledger() and not b.get(b.fields['held_keys'], 8)
                count += 1
    return count


def interrupted(h):
    # Exercise a live action replacement and the failure of normal dispatch
    # after expiration became due. Neither can leave an unbounded early key.
    count = 0
    b = h.b
    for nkro in (False, True):
        for mode in range(3):
            for action in (0, 0xf101, CODES[I], None):
                enter(h, O, nkro, TWO_MS, mode)
                if action is None:
                    b.set(GATE, b.get(GATE, 4) & ~0x101, 4)
                else:
                    b.set(cfg(O), action, 2)
                resume(b)
                if action is None:
                    h.assert_pending(O, True)
                    b.call('adc_press194', CODES[O], 0, cfg(O))
                    # No elapsed ticks, no native dispatcher. The scanner
                    # alone must still retire the overdue tentative action.
                    b.call('board_scan_hook')
                assert not h.pending(O)
                assert b.ledger() == ([ledger(O, action)] if action == CODES[I] else [])
                count += 1
    return count


def frozen_clock(h):
    # Force a dispatch on every pass. Its cleanup must never decrement
    # the stalled-clock fallback a second time.
    for nkro in (False, True):
        h.begin(1, nkro)
        h.adc(0, O, 22500)
        h.scan(0)
        h.adc(0, O, 26000)
        for n in range(2, 129):
            h.b.set(GATE, h.b.get(GATE, 4) | 1, 4)
            h.scan(0)
            h.assert_pending(O, n < 128)
        assert h.edges == [(0, O, True), (0, O, False)]


def main():
    if not __debug__:
        raise SystemExit('Enable assertions to run this test.')
    h = Harness(20)
    confirmed, interrupted_cases = confirm(h), interrupted(h)
    frozen_clock(h)
    h.check_image()
    assert (confirmed, interrupted_cases) == (384, 24)
    print(json.dumps(dict(sha256=h.manifest['sha256'], elf_sha256=h.manifest['elf_sha256'],
                          hardware=False, confirmations=confirmed, interruptions=interrupted_cases,
                          frozen_clock_cases=2, premature_reports=0, result='PASS')))


if __name__ == '__main__':
    main()
