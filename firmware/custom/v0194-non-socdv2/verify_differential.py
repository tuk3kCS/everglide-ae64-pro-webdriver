"""Differential RV32 replay for the non-SOCDv2 variant. No device I/O.

Use python -B verify_differential.py. The published v0.19.4 image supplies
the ordinary-key oracle for stored mode-10 assignments. The calibrated tests
run the linked ADC helper before scan and dispatch, including its fast path.
"""
import json
import random
import struct

from verify import b as variant, ref, v, ordinary, candidate, sha, OUTPUT

BOARDS = ref, variant
SLOTS = ((23, 43, 45), (51, 89, 50), (34, 76, 119))
FN_SLOT = 115


def compare(context):
    # Deliberately exclude configuration and SOCDv2 scratch RAM. These differ
    # by design between parked type-10 records and the ordinary oracle.
    def state(board):
        return (board.ledger(), board.read(v.LATCH, 126 * 72), board.get(v.FN),
                *(board.get(board.fields[field], 8) for field in
                  ('held_keys', 'native_socd', 'socd_output', 'provisional194')))

    for field, (before, after) in enumerate(zip(*map(state, BOARDS))):
        assert before == after, (context, field, str(before)[:72], str(after)[:72])


def reset(board, slots, layer):
    board.reset()
    for slot, code in zip(slots, (4, 7, 8)):
        board.put(v.cfg(slot), struct.pack('<4H', code, code + 10, code + 20, code + 30))
    board.set(v.cfg(FN_SLOT), 0xf100 + layer, 2)


def set_advanced(board, slots, mode, strategy):
    def send(k, body):
        response = board.request(bytes([6, 2, *v.pos(k), mode]) + body)
        assert response[4] == mode, (mode, response[4])

    a, b = slots[:2]
    if mode == 6:
        v.pair(board, (a, b), (26, 9), strategy)
    elif mode == 7:
        send(a, struct.pack('<2B3H', *v.pos(b), 9, 26, 10))
        send(b, struct.pack('<2B3H', *v.pos(a), 26, 9, 10))
    else:
        send(a, {
            1: struct.pack('<4H4B2H', 9, 10, 11, 12, 12, 22, 31, 9, 0, 4000),
            2: struct.pack('<6H', 9, 10, 11, 800, 1600, 2400),
            3: struct.pack('<3H', 9, 10, 120),
            4: struct.pack('<2H', 9, 100),
            5: struct.pack('<3H', 9, 10, 0),
        }[mode])


def dispatch(dormant):
    rng = random.Random(18 if dormant else 19)
    frames = 0
    for mode in ((10,) if dormant else range(1, 8)):
        for layer in (1, 2, 3):
            for strategy in (range(4) if mode in (6, 10) else (0,)):
                for slots in SLOTS:
                    for board in BOARDS:
                        reset(board, slots, layer)
                    if dormant:
                        v.triple(ref, slots, (16, 17, 18), rule=strategy)
                        for k in slots:
                            variant.put(v.cfg(k), ref.read(v.cfg(k), 46))
                        reset(ref, slots, layer)
                    else:
                        for board in BOARDS:
                            set_advanced(board, slots, mode, strategy)
                    masks = ([0, 1, 3, 2, 0, 2, 3, 1, 0, 1] + [1] * 16 +
                             [9, 9, 8, 8, 0, 0] + [rng.randrange(16) for _ in range(40)] + [0] * 5)
                    for i, mask in enumerate(masks):
                        for board in BOARDS:
                            board.set(v.CLOCK, 30500 + i * 17, 4)
                            for index, k in enumerate(slots):
                                distance = (i * 738 + k * 862) % 3500 if mask & (1 << index) else 0
                                board.set(v.key(k) + 26, distance, 2)
                            board.tick(slots + (FN_SLOT,), mask)
                        compare((mode, strategy, slots, layer, i, mask))
                        frames += 1
                    if dormant:
                        assert not variant.ledger()
    return frames


def mixed_adc():
    # Reuse the linked helper in RAM and the real 06/02 setter for 2-key
    # arbitration. Park a legacy group on other keys and include an Fn key.
    for board in BOARDS:
        board.u.mem_map(0, 4096)
        board.put(0, board.read(v.APP + 0x104a, 4096))
    rng = random.Random(194)
    frames = 0
    slots = (51, 89, 50)
    inputs = (*slots, 43, 45, FN_SLOT, 84)
    for mode in range(3):
        for strategy in range(4):
            for board in BOARDS:
                ordinary.adc_init(board, mode)
                v.pair(board, (43, 45), (9, 10), strategy)
                board.set(v.cfg(FN_SLOT), 0xf101 + strategy % 3, 2)
            for j, k in enumerate(slots):
                variant.set(v.cfg(k) + 17, 10)
                variant.put(v.cfg(k) + 30, struct.pack(
                    '<4B4HB', *v.pos(slots[j-1]), *v.pos(slots[(j+1) % 3]), 9, 18, 24, 25, strategy))
            active = set()
            for i in range(720):
                selected = rng.choice(inputs)
                if i % 7 == 0:
                    active.symmetric_difference_update({selected})
                if i >= 675:
                    active.clear()
                for k in inputs:
                    raw = rng.choice((16000, 18000, 22000)) if k in active else 26000
                    for board in BOARDS:
                        ordinary.adc_sample(board, k, raw)
                for board in BOARDS:
                    board.call(0x124 - v.APP)
                    board.set(v.CLOCK, 30500 + i * 7, 4)
                    v.schedule_step(board)
                compare((mode, strategy, i, active))
                frames += 1
    return frames


if __name__ == '__main__':
    results = dict(sha256=sha(candidate), hardware=False, advanced_frames=dispatch(False),
                   dormant_frames=dispatch(True), mixed_adc_frames=mixed_adc())
    assert sha(OUTPUT.read_bytes()) == results['sha256']
    print(json.dumps(results))
