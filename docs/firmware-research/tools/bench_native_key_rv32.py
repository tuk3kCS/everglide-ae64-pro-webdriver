"""Replay native keyboard events on two linked images using Unicorn 2.1.4.

The Hall scanner and hardware-facing USB initialization remain stubs. Each
native processor pass consumes explicit synthetic logical event records.
"""

import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import sys

from unicorn.riscv_const import UC_RISCV_REG_GP

from bench_execution_rv32 import Machine, RECORD


RAM_BASE = 0x80000
PATCH_RAM = (0x8A960, 0x8B960)
RAM_END_BEFORE_STACK = 0x98000
LEDGER = 0x80608
LEDGER_COUNT = 0x8D1FC
ADVANCED = 0x84F28
ADVANCED_ENABLED = 0x82BB4
NATIVE_GP = LEDGER + 0x4F8
SCENARIOS = {
    "idle": [([], ())],
    "W and Shift": [
        ([(16, 0x1A, 1), (41, 0xE1, 1)], (0x1A, 0xE1)),
        ([(16, 0x1A, 11), (41, 0xE1, 11)], ()),
    ],
    "A/D alternating": [
        ([(29, 4, 1)], (4,)),
        ([(29, 4, 11), (31, 7, 1)], (7,)),
        ([(31, 7, 11), (29, 4, 1)], (4,)),
    ],
    "24-key rollover": [
        ([(key, 4 + key, 1) for key in range(14, 38)], tuple(range(18, 42))),
        ([(key, 4 + key, 11) for key in range(14, 38)], ()),
    ],
    "W/Fn1/F1 with Fn released first": [
        ([(16, 0x1A, 1)], (0x1A,)),
        ([(60, 0xF101, 1)], (0x1A,)),
        ([(1, 0x3A, 1, 1)], (0x1A, 0x3A)),
        ([(1, 0x3A, 11, 1)], (0x1A,)),
        ([(60, 0xF101, 11)], (0x1A,)),
        ([(16, 0x1A, 11)], ()),
    ],
    "W/Fn1/F1 with W released first and F1 transparent": [
        ([(16, 0x1A, 1)], (0x1A,)),
        ([(60, 0xF101, 1)], (0x1A,)),
        ([(1, 0x3A, 1), (1, 1, 1, 1)], (0x1A, 0x3A)),
        ([(16, 0x1A, 11)], (0x3A,)),
        ([(1, 0x3A, 11), (1, 1, 11, 1)], ()),
        ([(60, 0xF101, 11)], ()),
    ],
}
A_D_EVENTS = (
    [(29, 4, 1)], [(29, 4, 2), (31, 7, 1)], [(29, 4, 2), (31, 7, 2)],
    [(29, 4, 2), (31, 7, 11)], [(29, 4, 2)], [(29, 4, 11)],
)
SOCD_EXPECTED = (
    ((4,), (7,), (7,), (4,), (4,), ()),
    ((4,), (7,), (7,), (), (), ()),
    ((4,), (4,), (4,), (4,), (4,), ()),
    ((4,), (), (), (4,), (4,), ()),
)


def scenarios():
    for label, frames in SCENARIOS.items():
        yield label, None, frames
    for strategy, expected in enumerate(SOCD_EXPECTED):
        yield f"A/D SOCD strategy {strategy}", strategy, zip(A_D_EVENTS, expected)


class NativeKeyMachine(Machine):
    def __init__(self, folder, xbox):
        self.trampoline_calls = Counter()
        self.trampolines = {}
        manifest = json.loads((folder / "build-manifest.json").read_bytes())
        image = (folder / manifest["image"]).read_bytes()
        if hashlib.sha256(image).hexdigest() != manifest["image_sha256"]:
            raise ValueError(f"Candidate image differs from its manifest in {folder}")
        self.image_sha = manifest["image_sha256"]
        super().__init__(manifest, image, (), (), 0, xbox=xbox)
        self.stubs.remove(self.symbols["stock_key_process"])
        self.uc.reg_write(UC_RISCV_REG_GP, NATIVE_GP)
        self.trampolines = {
            address: name for name, address in self.symbols.items()
            if name.startswith("board_") and name.endswith("_trampoline")
        }

    def count(self, uc, address, size, data):
        if address in self.trampolines:
            self.trampoline_calls[self.trampolines[address]] += 1
        super().count(uc, address, size, data)

    def settings(self, key):
        row, column = divmod(self.keys[key], 21)
        return ADVANCED + row * 0x3C6 + column * 0x2E

    def set_socd(self, strategy):
        self.write(ADVANCED_ENABLED, 1)
        for key, peer, action, partner_action in ((29, 31, 4, 7), (31, 29, 7, 4)):
            settings = self.settings(key)
            row, column = divmod(self.keys[peer], 21)
            self.write(settings + 0x11, 6)
            self.write(settings + 0x1E, row)
            self.write(settings + 0x1F, column)
            self.write(settings + 0x20, action, 2)
            self.write(settings + 0x22, partner_action, 2)
            self.write(settings + 0x26, strategy)

    def event(self, key, action, event, layer=0):
        self.write(self.settings(key) + layer * 2, action, 2)
        record = RECORD + self.keys[key] * 72
        self.write(record, 0x81, 2)
        self.write(record + 8, int(event in (1, 2)))
        self.write(record + 9, event)

    def process(self, expected_usages):
        self.trampoline_calls.clear()
        counts = self.invoke("board_key_process_hook")
        ledger_count = int.from_bytes(self.uc.mem_read(LEDGER_COUNT, 4), "little")
        if ledger_count > 128:
            raise ValueError(f"Unexpected native ledger count {ledger_count}")
        pairs = self.uc.mem_read(LEDGER, ledger_count * 2) if ledger_count else b""
        if sorted(pairs[::2]) != sorted(expected_usages):
            raise ValueError(f"Actual ledger {list(pairs[::2])} differs from expected {expected_usages}")
        return dict(counts, trampoline_calls=dict(sorted(self.trampoline_calls.items())),
                    keyboard_ledger=[list(pairs[i:i + 2]) for i in range(0, len(pairs), 2)])

    def snapshot(self, include_custom_state):
        ram = bytes(self.uc.mem_read(RAM_BASE, RAM_END_BEFORE_STACK - RAM_BASE))
        if include_custom_state:
            return ram
        first, last = PATCH_RAM
        return ram[:first - RAM_BASE] + ram[last - RAM_BASE:]


def compare(baseline, candidate, include_custom_state):
    results = {}
    for xbox in (False, True):
        persona = "xbox-interface-enabled" if xbox else "keyboard-only"
        results[persona] = {}
        for label, strategy, frames in scenarios():
            old = NativeKeyMachine(baseline, xbox)
            new = NativeKeyMachine(candidate, xbox)
            if strategy is not None:
                old.set_socd(strategy)
                new.set_socd(strategy)
            trials = []
            for events, expected_usages in frames:
                results_by_image = []
                for machine in (old, new):
                    for event in events:
                        machine.event(*event)
                    results_by_image.append(machine.process(expected_usages))
                if old.snapshot(include_custom_state) != new.snapshot(include_custom_state):
                    raise ValueError(f"Compared RAM differs after {persona}: {label} {events}")
                if include_custom_state and old.trampoline_calls != new.trampoline_calls:
                    raise ValueError(f"Trampoline entry counts differ after {persona}: {label} {events}")
                trials.append(dict(before=results_by_image[0], after=results_by_image[1]))
            results[persona][label] = trials
    compared_ranges = [[hex(RAM_BASE), hex(RAM_END_BEFORE_STACK)]] if include_custom_state else [
        [hex(RAM_BASE), hex(PATCH_RAM[0])], [hex(PATCH_RAM[1]), hex(RAM_END_BEFORE_STACK)]
    ]
    return {
        "baseline_image_sha256": old.image_sha,
        "candidate_image_sha256": new.image_sha,
        "compared_ram_ranges": compared_ranges,
        "measurements": "Executed linked instructions after seeded logical events. No physical timing.",
        "cases": results,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("--include-custom-state", action="store_true",
                        help="Compare all modeled RAM below stack and entry counts for an isolated assembly change")
    args = parser.parse_args()
    json.dump(compare(args.baseline, args.candidate, args.include_custom_state), sys.stdout, indent=2)
    print()


if __name__ == "__main__":
    main()
