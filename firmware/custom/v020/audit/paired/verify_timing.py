"""Run v0.20 timing regressions on the exact paired non-SOCDv2 application.

The paired image is an in-place delta with no ELF of its own. Verify the
parent ELF, rebuild the delta and load the paired bytes before executing any
tested routine. No physical clock, sensor, USB controller or flash is used.
"""
# SPDX-License-Identifier: MIT
import json
from pathlib import Path
import sys

if not __debug__:
    raise SystemExit("Tests require assertions")

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / d) for d in ('', 'audit', 'input')]
from variant20 import BASE, OUTPUT, PARENT_SHA, VARIANT_SHA, build, sha
import verify_timers as timers
import verify_clock20 as clock
import verify_confirmation as confirmation


def main():
    image = OUTPUT.read_bytes()
    paired = json.loads((ROOT / 'non-socdv2-manifest.json').read_bytes())
    assert image == build()[0] and sha(image) == VARIANT_SHA == paired['sha256']
    assert paired['version'] == '0.20.0.1' and paired['base_sha256'] == PARENT_SHA
    (old, parent), manifest = timers.boards()
    assert manifest['sha256'] == PARENT_SHA and BASE.stat().st_size == len(image)

    def board():
        return clock.v.Board(image, parent.syms, parent.fields)

    # The full differential timer suite configures enabled triples. Only its
    # independent threshold and forced/ordinary tap tests apply to this image.
    inputs = board()
    threshold = timers.threshold_cases((old, inputs))
    branches = timers.pulse_branch(inputs)
    assert branches == 4 and threshold['frames'] == 1854

    h = confirmation.Harness(20)
    h.check_image()
    assert h.manifest['sha256'] == PARENT_SHA
    assert h.b.read(timers.APP, len(image)) == BASE.read_bytes()
    h.b.put(timers.APP, image)
    # Keep the RAM copy of the ADC helper consistent with the paired image.
    h.b.put(0, h.b.read(timers.APP + 0x104a, 4096))
    h.b.u.ctl_flush_tb()
    confirmed = confirmation.confirm(h)
    interrupted = confirmation.interrupted(h)
    confirmation.frozen_clock(h)
    assert (confirmed, interrupted) == (384, 24)
    assert h.b.read(timers.APP, len(image)) == image

    led = clock.led
    assert led.bind(led.DEFAULT) == PARENT_SHA
    led.base.BIN = image
    timed = board()
    result = dict(sha256=VARIANT_SHA, parent_sha256=PARENT_SHA, hardware=False,
                  threshold=threshold, zero_and_midpoint_pulses=branches,
                  confirmations=confirmed, interruptions=interrupted,
                  frozen_clock_cases=2, premature_reports=0,
                  delays=clock.delay_tests(timed), lighting=clock.lighting_tests(),
                  scanner=clock.scanner_tests(timed), waves=clock.wave_tests(timed),
                  shallow_presses=clock.shallow_press_tests(timed), released=clock.override_tests(timed),
                  result='PASS')
    assert OUTPUT.read_bytes() == image and sha(BASE.read_bytes()) == PARENT_SHA
    assert sha(led.DEFAULT.read_bytes()) == manifest['elf_sha256']
    print(json.dumps(result, sort_keys=True))


if __name__ == '__main__':
    main()
