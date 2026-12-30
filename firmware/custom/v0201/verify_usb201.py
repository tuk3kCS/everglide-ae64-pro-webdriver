"""Apply the v020 USB, recovery and DMA checks to each actual v0201 image.
SPDX-License-Identifier: MIT
"""
import json
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

import build201 as b
sys.path.insert(0, str(b.P))
from supervised import verify_recovery as recovery, verify_waits as waits, verify_platform
import verify_peripherals
import verify_usb
from audit import verify_custom_timers as timers
from audit import verify_standalone as lamp

ELF = b.P / 'AE64-Pro-v0.20.elf'
ELF_SHA = 'ead2914a45672c5984e2e73bfbaea761c46c24667d1d411f7e7b62e98e08b029'


class Inputs:
    """Route legacy fixture filenames to actual candidate and parent DWARF separately."""
    parents = b.P.parents

    def __init__(self, temp, manifest):
        self.files = {
            'build-manifest.json': Path(temp) / 'inputs.json',
            waits.NAME + '.candidate': b.D / manifest['name'],
            waits.NAME + '.elf': ELF,
        }
        extra = dict(base=json.loads((b.P / b.MANIFESTS[0]).read_bytes())['base'], elf_sha256=ELF_SHA)
        self.files['build-manifest.json'].write_text(json.dumps(dict(manifest, **extra)), encoding='utf8')

    def __truediv__(self, name):
        return self.files[name]


def check(m):
    data = (b.D / m['name']).read_bytes()
    assert b.sha(data) == m['sha256'] and b.sha(ELF.read_bytes()) == ELF_SHA
    syms = m['symbols']
    state, _ = recovery.state_layout(syms, ELF)
    assert {key: state[key] for key in ('usb_base', 'usb_phase', 'usb_reset_pending',
                                        'initialized', 'suspended', 'reply')} == dict(
        usb_base=0x8b4f8, usb_phase=0x8b515, usb_reset_pending=0x8b565,
        initialized=0x8b604, suspended=0x8b605, reply=0x8b41a)
    with tempfile.TemporaryDirectory() as temp:
        inputs = Inputs(temp, m)
        with patch.object(verify_usb, 'D', inputs), patch.object(waits, 'D', inputs):
            verify_usb.check()
            result = waits.check()
            result['parent_layout_elf_sha256'] = result.pop('elf_sha256')
    print('Waits passed', m['version'], flush=True)
    recovery.verify(data, syms)
    xinput = verify_platform.xinput(data, syms, state)
    for pref in (1, 2):
        verify_peripherals.schedule(data, syms, state, pref)
        for event in (1, 6):
            for before in (100, timers.MASK - 255, timers.MASK):
                timers.race(data, syms, state, pref, before, event)
    assert lamp.led.bind(lamp.led.DEFAULT) == b.PINS[0]
    lamp.led.base.BIN = data
    return dict(waits=result, dma=['builder', 'write', 'completion', 'linked_preemption'],
                xinput=xinput, boot_persona_cases=45, loader_rejections=4, schedule_modes=2,
                scheduler_races=12, standalone=lamp.run())


def run():
    return {m['version']: check(m) for m in
            (json.loads((b.D / name).read_bytes()) for name in b.MANIFESTS)}


if __name__ == '__main__':
    print(json.dumps(run(), indent=2))
