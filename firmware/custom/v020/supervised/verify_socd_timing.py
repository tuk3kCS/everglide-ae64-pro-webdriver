"""Offline SOCDv2 strategy and extra-field replay for XS117 0.1.3.0 and v0.20.
SPDX-License-Identifier: MIT

Only the key dispatcher is under test. The scanner's configuration validator
still compares all 13 bytes, including the two extra bytes. Board.call runs
the real RV32 code with synthetic latches, the stock tick and RAM.
"""
import hashlib
from itertools import permutations, product
import json
from pathlib import Path
import struct
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'input'))
from verify_input import Board, CLOCK, NATIVE, calibrate, cfg, group, key, linked, owner, pos, triple, uc

MEMBERS = (23, 43, 45)
ACTIONS = (26, 4, 7)
EXTRAS = (0, 50)
GAPS = (0, 1, 25, 50, 51, 1000)
WINDOWS = tuple(product(range(8), repeat=3))
MASKS = (0, *(mask for window in WINDOWS for mask in window), 0)
FACTORY = 'f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81'


def digest(data):
    return hashlib.sha256(data).hexdigest()


def install(board, strategy, extra):
    calibrate(board, 1)
    modes = ((0, 0, 0), (1, 2, 2), (2, 1, 2), (3, 3, 3))[strategy]
    orders = ((0, 1, 2), (1, 0, 2), (2, 1, 0) if strategy == 2 else (2, 0, 1))
    for order, mode in zip(orders, modes):
        a, b, c = (MEMBERS[i] for i in order)
        packet = struct.pack('<9B4HB', 6, 2, *pos(a), 10, *pos(b), *pos(c),
                             *(ACTIONS[i] for i in order), extra, mode)
        assert board.request(packet)[4:18] == packet[4:18]
    anchor = group(MEMBERS[0])
    assert board.get(anchor+13) == 1 and board.get(anchor+12) == strategy
    assert board.get(anchor+10, 2) == extra


def resolve(strategy, history, mask):
    # Same-frame presses enter in member order, ahead of the still-held tail.
    down = [i for i in range(3) if mask & (1 << i)]
    order = [i for i in down if i not in history] + [i for i in history if i in down]
    if not order or (strategy == 3 and len(order) != 1):
        winner = 0
    elif strategy in (1, 2) and strategy - 1 in order:
        winner = strategy
    else:
        winner = order[0] + 1
    return order, winner


def replay(board, custom, strategy, extra):
    install(board, strategy, extra)
    reads = []
    hooks = []
    # Include wide loads that start before either watched byte.
    for start in (group(MEMBERS[0])+10, *(cfg(k)+40 for k in MEMBERS)):
        def observe(cpu, access, address, size, value, context, at=start):
            if address + size > at and address < at + 2:
                reads.append((address, size))
        hooks.append(board.u.hook_add(uc.UC_HOOK_MEM_READ, observe, begin=start-7, end=start+1))
    board.u.ctl_flush_tb()
    tick = 0xfffffff0
    previous = 0
    history = []
    trace = hashlib.sha256()
    wraps = 0
    for frame, mask in enumerate(MASKS):
        history, winner = resolve(strategy, history, mask)
        for i, slot in enumerate(MEMBERS):
            was = (previous >> i) & 1
            down = (mask >> i) & 1
            event = (2 if was else 1) if down else (11 if was else 0)
            board.put(key(slot)+8, bytes((down, event)))
            board.set(key(slot), board.get(key(slot)) | 0x80)
        previous = mask
        advanced = tick + GAPS[frame % len(GAPS)]
        tick = advanced & 0xffffffff
        wraps += int(advanced != tick)
        board.set(CLOCK, tick, 4)
        board.call(0x6d9c)
        raw = board.read(group(MEMBERS[0])+15, 5)
        expected = bytes([mask] + history + [3]*(3-len(history)) + [winner])
        case = (custom, strategy, extra, frame, mask)
        assert raw == expected, (case, raw, expected)
        expected_ledger = []
        if winner:
            slot = MEMBERS[winner-1]
            row, col = pos(slot)
            # Factory uses a coordinate product. The custom board uses a
            # unique physical owner. Both must deliver the selected usage.
            identity = owner(slot) if custom else (row + 1)*(col + 1)
            expected_ledger.append((ACTIONS[winner-1], identity))
        assert board.ledger() == expected_ledger, (case, board.ledger(), expected_ledger)
        trace.update(raw)
    for hook in hooks:
        board.u.hook_del(hook)
    board.u.ctl_flush_tb()
    assert not reads and wraps == 1, (reads[:4], wraps)
    return trace.hexdigest()


def corrupted_histories(factory, candidate):
    """Change one cached order byte with no intervening physical edge.

    A duplicate is meaningful to the native neutral strategy. Compare to
    what stock actually does with the damaged input, not an ideal repair.
    """
    cases = 0
    for length in range(4):
        for order in permutations(range(3), length):
            for strategy in range(4):
                for index in (1, 2):
                    original = order[index] if index < length else 3
                    for value in (0, 1, 2, 3, 4, 255):
                        if value == original:
                            continue
                        case = (strategy, order, index, value)
                        results = []
                        for board, custom in ((factory, False), (candidate, True)):
                            board.reset()
                            triple(board, MEMBERS, ACTIONS, strategy)
                            anchor = group(MEMBERS[0])
                            # Add the least recent key first. Real native
                            # passes construct the complete pre-fault state.
                            board.call(0x6d9c)
                            for i in reversed(order):
                                board.set(key(MEMBERS[i])+8, 1)
                                board.call(0x6d9c)
                            history = bytes(order) + bytes([3])*(3-length)
                            assert board.read(anchor+16, 3) == history, case
                            board.set(anchor+16+index, value)
                            board.call(0x6d9c)
                            owners = []
                            for usage, identity in board.ledger():
                                slot = MEMBERS[ACTIONS.index(usage)]
                                row, col = pos(slot)
                                expected = owner(slot) if custom else (row+1)*(col+1)
                                assert identity == expected, case
                                owners.append((usage, slot))
                            results.append((board.read(anchor+15, 5), owners))
                            for slot in MEMBERS:
                                board.set(key(slot)+8, 0)
                            board.call(0x6d9c)
                            assert not board.ledger(), case
                        assert results[0] == results[1], (case, results)
                        cases += 1
    assert cases == 640
    return cases


def main():
    if not __debug__:
        raise SystemExit('Enable assertions to run this test.')
    manifest = json.loads((ROOT/'build-manifest.json').read_bytes())
    candidate, image_hash = linked()
    assert image_hash == manifest['sha256']
    elf_hash = digest((ROOT/'AE64-Pro-v0.20.elf').read_bytes())
    assert elf_hash == manifest['elf_sha256']
    assert digest(NATIVE) == manifest['base_sha256'] == FACTORY
    factory = Board(NATIVE, {})
    traces = []
    for strategy in range(4):
        variants = {replay(board, custom, strategy, extra)
                    for custom, board in [(False, factory), (True, candidate)] for extra in EXTRAS}
        assert len(variants) == 1
        traces.append(variants.pop())
    per_image = len(MASKS) * len(EXTRAS) * len(traces)
    assert per_image == 12304
    faults = corrupted_histories(factory, candidate)
    print(json.dumps(dict(sha256=image_hash, elf_sha256=elf_hash, factory_sha256=FACTORY,
                          hardware=False, dispatches=2*per_image, factory_dispatches=per_image,
                          candidate_dispatches=per_image, strategies=len(traces), extra_values=EXTRAS,
                          ordered_windows=len(WINDOWS), tick_steps=GAPS, delay_reads=0,
                          history_corruption_cases=faults, strategy_trace_sha256=traces, result='PASS')))


if __name__ == '__main__':
    main()
