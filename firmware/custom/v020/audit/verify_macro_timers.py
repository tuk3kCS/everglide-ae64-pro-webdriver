"""Compare linked XS117 macro and long-press timers with unwrapped stock traces.
SPDX-License-Identifier: MIT

Run only the on-image RAM dispatchers in Unicorn. The long-press predicate
is tested directly. Its caller and the factory reset routine are never invoked.
"""
import hashlib
import json
from pathlib import Path
import struct
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'input'))
from verify_input import Board, CLOCK, NATIVE, key, linked, uc

MASK = 0xffffffff
HALF = 0x80000000
BASE = 100000
# Deliberately hit each side of both the true rollover and the encoding alias.
TARGETS = (0, 1, MASK, HALF-1, HALF, HALF+1, BASE)
LENGTHS = (0, 1, 25, 0x7fff)
CHANNELS = (*range(16), None)


def deadline(at):
    return (at & MASK) or HALF


def macro(board, channel, start, delay):
    # Native 16-channel service and the alternate single-channel service
    # use different record, instruction and deadline arrays.
    if channel is None:
        entry, record, actions, timer = 0x6b26, 0x8050c, 0x80444, 0x8dd18
    else:
        entry, actions = 0x69ea, 0x82534
        record, timer = 0x83434 + 16*channel, 0x805b0 + 4*channel
    board.reset()
    board.set(record+2, 2, 2)
    board.set(record+12, 1)
    board.put(actions, struct.pack('<4H', 4, 0x8000 | delay, 4, delay))
    trace = []

    def step(t, index, active, down, pending):
        board.set(CLOCK, (start+t) & MASK, 4)
        board.call(entry)
        value = board.get(timer, 4)
        expected = deadline(start+pending) if pending is not None else 0
        case = (channel, hex(start & MASK), delay, t)
        assert value == expected, (case, hex(value), hex(expected))
        assert board.get(record+10, 2) == index, case
        assert board.get(record+12) == active, case
        assert board.ledger() == ([(4, 240)] if down else []), case
        # Match the full native cursor and ledger even on channel 15.
        trace.append((board.read(record, 16), board.ledger(), bool(value)))

    # Each dispatcher consumes at most one transition per visit. Zero-delay
    # steps need a second visit at the very same tick, never an empty timer.
    for index in range(2):
        issued = index*(delay+1)
        due = issued+delay
        step(issued, index, 1, not index, due)
        if delay:
            step(due-1, index, 1, not index, due)
        step(due, index+1, 1, not index, None)
    step(2*(delay+1), 0, 0, False, None)
    step(2*(delay+1)+1, 0, 0, False, None)
    return trace


def long_press(board, start):
    record = key(44)
    board.reset()
    trace = []
    for dt, event, fires, active in ((0, 1, 0, True), (1, 2, 0, True),
                                     (2999, 2, 0, True), (3000, 2, 1, False),
                                     (3001, 0, 0, False)):
        board.set(record+8, int(active or fires))
        board.set(record+9, event)
        board.set(CLOCK, (start+dt) & MASK, 4)
        result = board.call(0x4f92, record)
        timer = board.get(record+52, 4)
        case = (hex(start & MASK), dt)
        assert result == fires and timer == (deadline(start+3000) if active else 0), case
        flags = board.get(record, 4)
        assert flags == (3 if active else 1), case
        trace.append((result, flags, bool(timer)))
    return trace


def cancellation(board):
    """No delayed reset after release, even on a forced dispatcher revisit."""
    record = key(44)
    cases = 0
    for target in TARGETS:
        for dt, event in ((15, 11), (2999, 11), (3000, 11), (3001, 11), (15, 0)):
            board.reset()
            for offset, ev in ((0, 1), (dt, event), (3002, 0)):
                board.set(record+8, int(ev == 1))
                board.set(record+9, ev)
                board.set(CLOCK, (target-3000+offset) & MASK, 4)
                assert not board.call(0x4f92, record), (target, dt, event, offset)
                assert board.get(record+52, 4) == (deadline(target) if ev == 1 else 0)
                assert board.get(record, 4) == (3 if ev == 1 else 1)
            cases += 1
    assert cases == 35
    return cases


def elapsed(board):
    """Test both the direct elapsed helper and the caller reading the clock."""
    cases = 0
    for now in TARGETS:
        for interval in (0, 1, 25, 500, HALF-1, HALF, HALF+1, MASK):
            start = (now-interval) & MASK
            board.set(CLOCK, now, 4)
            assert board.call(0x15a84, start, now) == interval, (start, now)
            assert board.call(0x15a92, start) == interval, (start, now)
            cases += 2
    assert cases == 112
    return cases


def busy_wait(board):
    """Bound the polling loop by supplying a clock value on every load."""
    values = []
    reads = []

    def on_tick(u, access, address, size, value, data):
        assert address == CLOCK and size == 4
        assert len(reads) < len(values), ('stuck wait', values)
        board.set(CLOCK, values[len(reads)], 4)
        reads.append(board.get(CLOCK, 4))

    cases = 0
    hook = board.u.hook_add(uc.UC_HOOK_MEM_READ, on_tick, begin=CLOCK, end=CLOCK+3)
    try:
        for target in TARGETS:
            for delay in (0, 1, 25, 65535, HALF-1):
                for overshoot in (0, 3):
                    start = (target-delay) & MASK
                    values[:] = [start]
                    if delay:
                        values.extend([start, (target-1) & MASK])
                    values.append((target+overshoot) & MASK)
                    reads.clear()
                    board.call(0x15a9e, delay)
                    assert reads == values, (target, delay, values, reads)
                    cases += 1
    finally:
        board.u.hook_del(hook)
    assert cases == 70
    return cases


def main():
    if not __debug__:
        raise SystemExit('Enable assertions to run this test.')
    factory = Board(NATIVE, {})
    candidate, sha = linked()
    assert json.loads((ROOT/'build-manifest.json').read_bytes())['sha256'] == sha
    cases = holds = calls = 0
    for channel in CHANNELS:
        for delay in LENGTHS:
            reference = macro(factory, channel, BASE, delay)
            calls += len(reference)
            # Place first the press deadline and then the release deadline
            # on the boundary. Both writes execute in the original dispatcher.
            for target in TARGETS:
                for offset in (delay, 2*delay+1):
                    result = macro(candidate, channel, target-offset, delay)
                    assert result == reference, (channel, delay, target, offset)
                    cases += 1
                    calls += len(result)
    baseline = long_press(factory, BASE)
    calls += len(baseline)
    for target in TARGETS:
        result = long_press(candidate, target-3000)
        assert result == baseline, target
        holds += 1
        calls += len(result)
    assert (cases, holds, calls) == (952, 7, 7690)
    print(json.dumps(dict(sha256=sha, factory_sha256=hashlib.sha256(NATIVE).hexdigest(),
                          hardware=False, macro_cases=cases, long_press_cases=holds,
                          dispatches=calls, long_press_cancel_cases=cancellation(candidate),
                          elapsed_cases=elapsed(candidate), wait_cases=busy_wait(candidate),
                          result='PASS')))


if __name__ == '__main__':
    main()
