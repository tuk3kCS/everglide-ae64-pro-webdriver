"""Offline, exact-image XS117 timing tests. All ticks and ADC values are synthetic."""
# SPDX-License-Identifier: MIT
import hashlib
import json
from pathlib import Path
import struct
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / part) for part in ('input', 'led')]
import verify_input as v
import verify_led as led

MASK = (1 << 32) - 1
MTIME = 0xe6000000
FRAME, MAIN, RIM = 0x8dd88, 0x8dd8c, 0x8dd90


def delay_tests(board):
    # Direct callers request 4/10/50 ms. A halted CPU tick cannot turn
    # any of these waits into an infinite loop, including across MTIME wrap.
    u = board.u
    count = 0
    for request in (4, 10, 50):
        for initial in (23, MASK - 903):
            limit = (request + 1) * 24000
            values = [initial, initial+1, initial+limit-1, initial+limit]
            reads = []
            def advance(cpu, access, addr, size, value, ctx):
                tick = values[len(reads)] & MASK
                board.set(MTIME, tick, 4)
                reads.append(tick)
            board.set(v.CLOCK, MASK-2, 4)
            hook = u.hook_add(v.uc.UC_HOOK_MEM_READ, advance, begin=MTIME, end=MTIME+3)
            try:
                assert board.call(0x15a9e, request) == request
                assert reads == [x & MASK for x in values]
                count += 1
            finally:
                u.hook_del(hook)
    # No time source advances. Run the actual poll budget without stubbing
    # the branch or countdown. Check stack, interrupts and original argument.
    for request in (4, 10, 50):
        for name, value in [('SP', 0x99000), ('MSTATUS', 8), ('RA', v.STOP), ('A0', request)]:
            u.reg_write(getattr(v.reg, 'UC_RISCV_REG_' + name), value)
        budget = (request + 1) << 17
        u.emu_start(v.APP+0x15a9e, v.STOP, count=9*budget+40)
        assert u.reg_read(v.reg.UC_RISCV_REG_PC) == v.STOP
        assert u.reg_read(v.reg.UC_RISCV_REG_SP) == 0x99000
        assert u.reg_read(v.reg.UC_RISCV_REG_A0) == request
        assert u.reg_read(v.reg.UC_RISCV_REG_MSTATUS) & 8
        assert u.reg_read(v.reg.UC_RISCV_REG_T3) == 0
    return dict(ms_frozen=count, both_frozen=3)


def lighting_tests():
    def frame(t, now):
        t.tx.clear()
        t.task((now-100)*24000)
        return [x[1] for x in t.tx]
    def trace(now):
        t = led.Board()
        frame(t, now-1000)  # Consume the first profile reload.
        # Begin with an expired effect and frame, including the case where
        # the next native frame deadline will be exactly zero.
        for addr in (FRAME, MAIN, RIM):
            t.put(addr, now-1)
        for dt, expected in [(0, 2), (1, 0), (9, 0), (10, 2), (11, 0), (35, 2)]:
            assert len(frame(t, now+dt)) == expected, (now, dt, t.tx)
    for start in (100, MASK-9, MASK-14, MASK-18):
        trace(start)
    # Skip the final native frame deadline. The unsigned XS117 branch used
    # to skip every frame after wrapping, even when the effect kept running.
    t = led.Board()
    assert len(frame(t, MASK-15)) == 2 and t.get(FRAME) == MASK-5
    assert len(frame(t, 9)) == 2 and t.get(FRAME) == 19
    for start in (100, MASK-16):
        for remaining in (0, 1, 1000, 1001, MASK):
            t = led.Board()
            due = (start+remaining) & MASK
            for addr in (MAIN, RIM):
                t.put(addr, due)
            frame(t, start)
            for addr in (MAIN, RIM):
                assert (t.get(addr) == due) == (1 <= remaining <= 1000)
    # Long periods without a foreground poll must not strand the strip.
    def play(t, at):
        t.tx.clear()
        for dt in range(0, 24000*42, 2400):
            t.task(at*24000 + dt)
        return [(x[1], x[3]) for x in t.tx]
    streams = []
    for pause in (10, 0x80000050, MASK):
        t = led.Board()
        t.save(led.base.colors())
        play(t, 0)
        streams.append(play(t, 42 + pause))
        assert [sum(k == c for k, _ in streams[-1]) for c in (0, 1)] == [6, 3]
    for ch in (0, 1):
        payloads = [[raw for k, raw in stream if k == ch] for stream in streams]
        assert payloads[0] == payloads[1] == payloads[2]
    return dict(native_starts=4, skipped_frame_recovered=True,
                effect_boundaries=20, split_pauses=3)


def scanner_tests(board):
    # The two periodic flags use strict expiry; equality is still pending.
    # Warm scans run every 5 ms for the first ten seconds, then every second.
    periods = 0
    for now in (0, 1, 9999, 10000, 0x80000000, MASK-15, MASK):
        for remaining in (-1, 0, 1, 1000):
            board.reset()
            board.set(v.CLOCK, now, 4)
            due = (now + remaining) & MASK
            for addr in (0x8dd54, 0x8dd4c):
                board.set(addr, due, 4)
            board.call(0x7d62)
            for addr, step in ((0x8dd54, 5 if now < 10000 else 1000), (0x8dd4c, 1000)):
                assert board.get(addr-4) == int(remaining < 0)
                assert board.get(addr, 4) == ((due + (step if remaining < 0 else 0)) & MASK)
                periods += 1

    # Both RT flags are inclusive of the deadline. Execute the linked branch
    # and stop at its exact native continuation before unrelated logic runs.
    arms = 0
    u = board.u
    record = v.key(44)
    u.reg_write(v.reg.UC_RISCV_REG_S10, record)
    for site in (0x7fb6, 0x7fd0, 0x874c, 0x8810, 0x8962):
        field, source = (68, v.reg.UC_RISCV_REG_A4) if site < 0x8000 else (48, v.reg.UC_RISCV_REG_A3)
        for due in (0, 1, 0x80000000, MASK):
            board.set(record+field, 123, 4)
            u.reg_write(source, due)
            u.ctl_flush_tb()
            u.emu_start(v.APP+site, v.APP+site+4, count=12)
            assert u.reg_read(v.reg.UC_RISCV_REG_PC) == v.APP+site+4
            assert board.get(record+field, 4) == (due or 0x80000000)
            arms += 1
    phases = 0
    for site, pending in ((0x8890, 0x89c2), (0x88be, 0x89f2)):
        for due in (0, 1, 0x80000000, MASK-20, MASK):
            for remaining in (-1, 0, 1, 15, 20, 40):
                u = board.u
                board.set(record+48, due or 0x80000000, 4)
                u.reg_write(v.reg.UC_RISCV_REG_A3, due or 0x80000000)
                u.reg_write(v.reg.UC_RISCV_REG_S0, (due-remaining) & MASK)
                end = v.APP + (pending if remaining >= 0 else site+4)
                u.ctl_flush_tb()  # Stop before the exact continuation, even after a full scan.
                u.emu_start(v.APP+site, end, count=24)
                assert u.reg_read(v.reg.UC_RISCV_REG_PC) == end, (site, due, remaining)
                phases += 1
    # A zero deadline can represent an unused timestamp or a real wrap
    # deadline during the 15/20/40 ms RT windows. Test both meanings.
    gates = 0
    for due in (0, 1, MASK-20, 0x80000000, None):
        for flags in (1, 0x201, 0x401):
            for remaining in (-1, 0, 1, 15, 20, 40, 41):
                record = v.key(44)
                board.set(record, flags, 4)
                encoded = 0 if due is None else (due or 0x80000000)
                board.set(record+48, encoded, 4)
                u.reg_write(v.reg.UC_RISCV_REG_A4, encoded)
                u.reg_write(v.reg.UC_RISCV_REG_S0, ((due or 0)-remaining) & MASK)
                u.reg_write(v.reg.UC_RISCV_REG_S10, record)
                armed = due is not None and 0 < remaining <= 40
                end = v.APP + (0x834c if armed else 0x8586)
                u.ctl_flush_tb()
                u.emu_start(v.APP+0x8348, end, count=15)
                assert u.reg_read(v.reg.UC_RISCV_REG_PC) == end, (due, flags, remaining)
                gates += 1
    u.ctl_flush_tb()
    return dict(periodic_checks=periods, rt_checks=phases, ap_checks=gates, arm_checks=arms)


def shallow_press_tests(candidate):
    # A deep pre-wrap press stores the old high timestamp. At an actuation
    # setting of 100 um, post-wrap samples below 800 um must still activate.
    factory = v.Board(v.NATIVE, {})
    for final in (25600, 25400):
        traces = []
        for board, start in ((factory, 30007), (candidate, MASK-299)):
            v.calibrate(board, 0)
            for offset, value in ((18, 100), (26, 10), (28, 10)):
                board.set(v.cfg(44)+offset, value, 2)
            for addr in (0x8dd54, 0x8dd4c):
                board.set(addr, start-8, 4)
            trace = []
            for step in range(90):
                raw = 16000 if 8 <= step < 18 else final if step >= 45 else 26000
                v.sample(board, 44, raw)
                board.set(v.CLOCK, (start+7*step) & MASK, 4)
                board.call(0x7d62)
                trace.append((board.get(v.key(44)+9), board.get(v.key(44)+26, 2)))
            traces.append(trace)
        assert traces[0] == traces[1], final
        event, travel = traces[1][46]
        assert event == 1 and 100 <= travel < 800
    return 2


def override_tests(candidate):
    # The 10 um path can bypass the usual +68 timestamp refresh. Exercise
    # an actual OEM write/readback and release several frames before wrap.
    traces = []
    config = struct.pack('<5B7H', 4, 2, *v.pos(44), 1, 10, 10, 10, 180, 220, 10, 10)
    for board, start in ((v.Board(v.NATIVE, {}), 30007), (candidate, MASK-299)):
        v.calibrate(board, 1)
        assert board.request(config)[:19] == config
        assert board.request(bytes((4, 1, *v.pos(44))))[4:19] == config[4:]
        for addr in (0x8dd54, 0x8dd4c):
            board.set(addr, start-8, 4)
        trace = []
        for step in range(90):
            v.sample(board, 44, 16000 if 8 <= step < 18 else 26000)
            board.set(v.CLOCK, (start+7*step) & MASK, 4)
            board.call(0x7d62)
            trace.append((board.get(v.key(44)+8, 2), board.get(v.key(44)+26, 2)))
        traces.append(trace)
    assert traces[0] == traces[1]
    assert traces[1][43] == (0x80, 0)
    # The true future writers set phase 1 before the override can be used.
    # An inactive initial zero must not fire for the last second of uptime.
    cases = 0
    u = candidate.u
    for deadline in (0, 1, MASK-10, 0x80000000, None):
        for phase in (0, 1):
            for remaining in (-1, 0, 1, 1000, 1001):
                candidate.set(v.key(44)+61, phase)
                u.reg_write(v.reg.UC_RISCV_REG_S10, v.key(44))
                encoded = 0 if deadline is None else (deadline or 0x80000000)
                candidate.set(v.key(44)+68, encoded, 4)
                u.reg_write(v.reg.UC_RISCV_REG_A3, encoded)
                u.reg_write(v.reg.UC_RISCV_REG_A4, 0x80)
                u.reg_write(v.reg.UC_RISCV_REG_S0, ((deadline or 0)-remaining) & MASK)
                u.ctl_flush_tb()
                u.emu_start(v.APP+0x83fc, v.APP+0x8404, count=24)
                assert u.reg_read(v.reg.UC_RISCV_REG_PC) == v.APP+0x8404
                active = 0 < remaining <= 1000 and deadline is not None
                assert u.reg_read(v.reg.UC_RISCV_REG_A4) == 0x80 | int(active)
                cases += 1
    u.ctl_flush_tb()
    return dict(released_key_frames=len(traces[1]), override_checks=cases)


def wave_tests(candidate):
    # Reproduce a shallow fixed AP after a settling period and the 20 ms
    # Rapid Trigger window on release from deep travel. Compare native key
    # states to the same trace away from rollover, excluding absolute ticks.
    factory = v.Board(v.NATIVE, {})
    frames = 0
    for mode in (0, 1, 2):
        starts = (30007, MASK-(72 if mode else 299))
        for b, start in zip((factory, candidate), starts):
            v.calibrate(b, mode)
            if mode == 0:
                for k in v.KEYS:
                    for offset, value in ((18, 100), (26, 10), (28, 10)):
                        b.set(v.cfg(k)+offset, value, 2)
            for addr in (0x8dd54, 0x8dd4c):
                b.set(addr, start-8, 4)
        for j in range(130):
            states = []
            for b, start in zip((factory, candidate), starts):
                for i, k in enumerate(v.KEYS):
                    if mode:
                        value = 26000 if j < 8 else 16000 if j < 10 else 16000+i*38 if j < 24 else 26000
                    else:
                        value = 22500 if 8 <= j < 18 else 26000
                    v.sample(b, k, value if j < 45 else 26000-i*30)
                b.set(v.CLOCK, (start+7*j) & MASK, 4)
                b.call(0x7d62)
                states.append([(b.get(v.key(k)+1), b.get(v.key(k)+8, 2), b.get(v.key(k)+61)) for k in v.KEYS])
            assert states[0] == states[1], (mode, j)
            frames += 1
    return dict(frames=frames, owners=len(v.KEYS), modes=3)


def main():
    if not __debug__:
        raise SystemExit('Assertions required')
    manifest = json.loads((ROOT/'build-manifest.json').read_bytes())
    board, digest = v.linked()
    assert led.bind(led.DEFAULT) == digest == manifest['sha256']
    assert hashlib.sha256(led.DEFAULT.read_bytes()).hexdigest() == manifest['elf_sha256']
    result = dict(sha256=digest, elf_sha256=manifest['elf_sha256'], hardware=False,
                  delays=delay_tests(board), lighting=lighting_tests(),
                  scanner=scanner_tests(board), waves=wave_tests(board),
                  shallow_presses=shallow_press_tests(board), released=override_tests(board), result='PASS')
    print(json.dumps(result, sort_keys=True))


if __name__ == '__main__':
    main()
