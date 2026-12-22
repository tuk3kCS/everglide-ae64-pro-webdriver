"""Offline linked ADC pulse and live 03/04 mapping regressions. Run with
python -B remap194.py [--all] for A alone or every physical key.
The oracle checks the native usage/owner ledger, not host USB delivery.
"""
import argparse
import hashlib
import json
import sys
from pathlib import Path

assert __debug__
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--all', action='store_true')
args = parser.parse_args()
root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root / 'input'))
from verify_ordinary import (linked, adc_init, adc_sample, cfg, KEYS, APP, CLOCK,
                             schedule_step, key, owner, bit, uc)

b, image_hash = linked()
manifest = json.loads((root / 'build-manifest.json').read_bytes())
assert image_hash == manifest['sha256']
assert hashlib.sha256((root / 'AE64-Pro-v0.20.elf').read_bytes()).hexdigest() == manifest['elf_sha256']
b.u.mem_map(0, 4096)
b.put(0, b.read(APP + 0x104a, 4096))
positions = KEYS if args.all else (KEYS[29],)
assert KEYS[29] == 64
tests = frames = 0
failures = []


def edit(action):
    b.request(bytes([3, 4, 0, k // 21, k % 21, action & 255, action >> 8]))
    assert b.get(cfg(k), 2) == action


def run(raw, count=1):
    global seq, frames
    for _ in range(count):
        b.set(0xe6000000, seq*3000, 4)  # 24 MHz clock, 8 kHz scans
        adc_sample(b, k, raw)
        b.call(0x124 - APP)
        b.set(CLOCK, 30500 + seq * 7, 4)
        schedule_step(b)
        seq += 1
        frames += 1


def check(phase, action=0, non_keyboard_down=False):
    expected = [(action & 255, owner(k))] if action else []
    if action == 0x1112:
        expected.append((224, owner(k)))
    observed = b.ledger()
    held = b.get(b.fields['held_keys'], 8)
    latch = b.get(key(k) + 8) & 1
    pending = b.get(b.fields['provisional194'], 8) if 'provisional194' in b.fields else 0
    if (sorted(observed) != sorted(expected) or held != (bit(k) if action else 0)
            or pending or latch != bool(action or non_keyboard_down)):
        failures.append(dict(slot=k, physical_owner=owner(k), case=case,
                             old=hex(old), new=hex(new), phase=phase,
                             expected=expected, observed=observed, held=hex(held),
                             provisional=hex(pending), latch=latch))


for k in positions:
    for case, edits in (
        ('one_sample', ((18, 4), (0x1112, 4), (0xe1, 4))),
        ('live', ((18, 4), (18, 0x1112), (0x1112, 4), (4, 0x1112), (18, 0xe1), (4, 18))),
        ('unconfirmed_rebind', ((18, 0), (18, 0xf101))),
    ):
        for old, new in edits:
            adc_init(b, 0)
            seq = 0
            edit(old)
            if case == 'unconfirmed_rebind':
                run(22500)
                # A different action can latch before the scanner accepts
                # the early O. That latch must not stop O's expiry forever.
                edit(new)
                run(18000, 60)
                check('remapped non-keyboard hold', non_keyboard_down=True)
                run(26000, 48)
                check('non-keyboard release')
                tests += 1
                continue
            if case == 'one_sample':
                run(22500)
                run(26000, 96)
                check('settled after pulse')
                edit(new)
            else:
                run(22500, 8)
                check('initial hold', old)
                edit(new)
                run(18000, 6)
                check('deeper hold after live edit', old)
                for raw in range(18000, 26001, 80):
                    run(raw)
                run(26000, 48)
                check('slow release')
            run(16000, 20)
            check('subsequent down', new)
            run(26000, 48)
            check('subsequent release')
            tests += 1

print(json.dumps(dict(sha256=image_hash, elf_sha256=manifest['elf_sha256'],
                      script_sha256=hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
                      hardware=False, emulator='Unicorn ' + uc.__version__, positions=len(positions),
                      tests=tests, frames=frames, failed_checks=len(failures),
                      first_failures=failures[:20]), indent=2))
sys.exit(int(bool(failures)))
