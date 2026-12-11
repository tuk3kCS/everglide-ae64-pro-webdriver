"""Replay native keyboard events on two linked images using Unicorn 2.1.4.

The Hall scanner and hardware-facing USB initialization remain stubs. Each
native processor pass consumes explicit synthetic logical event records.
"""

import argparse
from collections import Counter
from functools import partial
import hashlib
import json
from pathlib import Path
import sys

from unicorn import UC_HOOK_MEM_READ, UC_HOOK_MEM_WRITE, UC_MEM_READ
from unicorn.riscv_const import UC_RISCV_REG_A0, UC_RISCV_REG_GP, UC_RISCV_REG_SP

from bench_execution_rv32 import Machine, RECORD, TICK


RAM_BASE = 0x80000
PATCH_RAM = (0x8A960, 0x8B960)
RAM_END_BEFORE_STACK = 0x98000
LEDGER = 0x80608
LEDGER_COUNT = 0x8D1FC
ADVANCED = 0x84F28
ADVANCED_ENABLED = 0x82BB4
NATIVE_GP = LEDGER + 0x4F8
MACRO_SLOT = 0x8291C
STACK_TOP = 0x99000
NATIVE_VISITS = {0x8002660C: "pending_scan", 0x800266A8: "ordinary", 0x8002673A: "timed"}
REBUILT_ADDRESS_MULS = {0x8002660C: 0x03E50733, 0x800266AC: 0x02EC87B3}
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
    "pending nonphysical slot with bit 1 only": [
        ([((3, 12), 0x1B, 1)], (0x1B,)),
        ([((3, 12), 0x1B, 2)], (0x1B,)),
        ([((3, 12), 0x1B, 11)], ()),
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
        yield f"A/D SOCD strategy {strategy}", partial(NativeKeyMachine.set_socd, strategy=strategy), zip(A_D_EVENTS, expected)
    yield "native hold macro dispatch", NativeKeyMachine.set_hold_macro, [
        ([(0, 0xF500, 1)], ()),
        ([(0, 0xF500, 2)], ()),
        ([(0, 0xF500, 11)], ()),
    ]
    for name, tick, deadline, lifecycle, expires in (
        ("due now", 10, 10, 0, True),
        ("future deadline", 10, 11, 0, False),
        ("maximum tick", 0xFFFFFFFF, 0xFFFFFFFF, 0, True),
        ("after wrap", 0, 0xFFFFFFFF, 0, False),
        ("lifecycle already active", 10, 1, 1, False),
        ("no deadline", 10, 0, 0, False),
    ):
        setup = partial(NativeKeyMachine.set_timed, tick=tick, deadline=deadline, lifecycle=lifecycle)
        frames = [([(16, 0x1A, 1)], (4, 0x1A) if expires else (0x1A,))]
        if expires:
            frames.append(([(60, 4, 11)], (0x1A,)))
        yield f"type 3 released-record timer: {name}", setup, frames


class NativeKeyMachine(Machine):
    def __init__(self, folder, xbox):
        self.trampoline_calls = Counter()
        self.trampolines = {}
        self.context_records = []
        self.native_visits = Counter()
        self.ram_ops = Counter()
        self.stack_ops = Counter()
        self.address_muls = 0
        self.lowest_sp = STACK_TOP
        self.measure_key_process = False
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
        self.address_mul_sites = {
            address for address, word in REBUILT_ADDRESS_MULS.items()
            if int.from_bytes(self.uc.mem_read(address, 4), "little") == word
        }
        self.uc.hook_add(UC_HOOK_MEM_READ | UC_HOOK_MEM_WRITE, self.ram_access,
                         begin=RAM_BASE, end=STACK_TOP - 1)

    def count(self, uc, address, size, data):
        if address in self.trampolines:
            self.trampoline_calls[self.trampolines[address]] += 1
        if self.measure_key_process:
            if address == self.symbols["board_key_context"]:
                self.context_records.append(uc.reg_read(UC_RISCV_REG_A0))
            if address in NATIVE_VISITS:
                self.native_visits[NATIVE_VISITS[address]] += 1
            if address in self.address_mul_sites:
                self.address_muls += 1
            self.lowest_sp = min(self.lowest_sp, uc.reg_read(UC_RISCV_REG_SP))
        super().count(uc, address, size, data)

    def ram_access(self, _uc, access, address, size, _value, _data):
        if self.measure_key_process:
            kind = "read" if access == UC_MEM_READ else "write"
            self.ram_ops[kind + "_operations"] += 1
            self.ram_ops[kind + "_bytes"] += size
            if address >= RAM_END_BEFORE_STACK:
                self.stack_ops[kind + "_operations"] += 1
                self.stack_ops[kind + "_bytes"] += size

    def slot(self, key):
        return key[0] * 21 + key[1] if isinstance(key, tuple) else self.keys[key]

    def settings(self, key):
        row, column = divmod(self.slot(key), 21)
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

    def set_hold_macro(self):
        self.write(MACRO_SLOT + 4, 2, 2)
        self.write(MACRO_SLOT + 6, 4)
        self.write(MACRO_SLOT + 7, 0xAB)

    def set_timed(self, tick, deadline, lifecycle):
        key = 60
        record = RECORD + self.slot(key) * 72
        self.write(ADVANCED_ENABLED, 1)
        self.write(self.settings(key) + 0x11, 3)
        self.write(self.settings(key) + 0x20, 4, 2)
        self.write(record + 0x38, deadline, 4)
        self.write(record + 0x3C, lifecycle)
        self.write(TICK, tick, 4)

    def event(self, key, action, event, layer=0):
        self.write(self.settings(key) + layer * 2, action, 2)
        record = RECORD + self.slot(key) * 72
        self.write(record, 2 if isinstance(key, tuple) else 0x81, 2)
        self.write(record + 8, int(event in (1, 2)))
        self.write(record + 9, event)

    def process(self, expected_usages):
        self.trampoline_calls.clear()
        self.context_records.clear()
        self.native_visits.clear()
        self.ram_ops.clear()
        self.stack_ops.clear()
        self.address_muls = 0
        self.lowest_sp = STACK_TOP
        self.measure_key_process = True
        try:
            counts = self.invoke("board_key_process_hook")
        finally:
            self.measure_key_process = False
        ledger_count = int.from_bytes(self.uc.mem_read(LEDGER_COUNT, 4), "little")
        if ledger_count > 128:
            raise ValueError(f"Unexpected native ledger count {ledger_count}")
        pairs = self.uc.mem_read(LEDGER, ledger_count * 2) if ledger_count else b""
        if sorted(pairs[::2]) != sorted(expected_usages):
            raise ValueError(f"Actual ledger {list(pairs[::2])} differs from expected {expected_usages}")
        return dict(counts, trampoline_calls=dict(sorted(self.trampoline_calls.items())),
                    context_c_helper_records=[hex(address) for address in self.context_records],
                    traversal_visits=dict(sorted(self.native_visits.items())),
                    replaced_address_site_multiplications=self.address_muls,
                    ram_accesses=dict(self.ram_ops), stack_accesses=dict(self.stack_ops),
                    maximum_stack_bytes=STACK_TOP - self.lowest_sp,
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
        for label, setup, frames in scenarios():
            old = NativeKeyMachine(baseline, xbox)
            new = NativeKeyMachine(candidate, xbox)
            if setup is not None:
                setup(old)
                setup(new)
            trials = []
            for events, expected_usages in frames:
                results_by_image = []
                for machine in (old, new):
                    for event in events:
                        machine.event(*event)
                    results_by_image.append(machine.process(expected_usages))
                if old.snapshot(include_custom_state) != new.snapshot(include_custom_state):
                    raise ValueError(f"Compared RAM differs after {persona}: {label} {events}")
                if old.context_records != new.context_records or old.native_visits != new.native_visits:
                    raise ValueError(f"Context C arguments or native traversal visits differ after {persona}: {label} {events}")
                if (include_custom_state and set(old.trampolines.values()) == set(new.trampolines.values())
                        and old.trampoline_calls != new.trampoline_calls):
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
