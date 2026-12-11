"""Replay linked Profile Cycle through the native dispatcher and deferred loader.

The stock persistence entry, logging, macro/lighting flash I/O and the USB
vendor queue output are modeled. A test supplies each logical scanner event
and executes the exact linked observer for releases.
"""

import argparse
import json
from pathlib import Path
import struct

from unicorn.riscv_const import (
    UC_RISCV_REG_A0, UC_RISCV_REG_A1, UC_RISCV_REG_A2, UC_RISCV_REG_S3,
)

from bench_execution_rv32 import RECORD
from bench_native_key_rv32 import NativeKeyMachine

ACTIVE_PROFILE = 0x82BA8
DEFERRED_FLAGS = 0x8D2D4
PROFILE_INDICATION = 0x8D2C8
PROFILE_STORAGE_TABLE = 0x8003A58C
NATIVE_ACTION_TABLE = 0x80038970
PROFILE_HANDLERS = (0x80024D70, 0x80024DA8, 0x80024DE0, 0x80024E1A)
CYCLE = 0xF204


class ProfileMachine(NativeKeyMachine):
    def __init__(self, image, xbox):
        self.saved_active_slots = []
        self.notified_slots = []
        self.native_loads = []
        self.native_handlers = []
        super().__init__(image, xbox)
        self.stubs.update((0x8002C04E, 0x8002BC9C, 0x8002BD4C, 0x80033A6E, 0x8003774C))
        self.settle_profile_records()

    def count(self, uc, address, size, data):
        if address == 0x8002C04E:
            self.saved_active_slots.append(self.active)
        if address == 0x80033A6E:
            source = uc.reg_read(UC_RISCV_REG_A0)
            length = uc.reg_read(UC_RISCV_REG_A1)
            target = uc.reg_read(UC_RISCV_REG_A2)
            assert 0x800B2000 <= source < 0x800C0000 and length == 126 * 46
            assert target == 0x84F28
            uc.mem_write(target, bytes(uc.mem_read(source, length)))
        if address == 0x8002E4B2:
            report = bytes(self.uc.mem_read(uc.reg_read(UC_RISCV_REG_A0), 64))
            assert report[:3] == bytes((2, 3, 1))
            self.notified_slots.append(self.active)
        if address == self.symbols.get("board_fn_load_hook"):
            self.native_loads.append(self.active)
        if address in PROFILE_HANDLERS:
            self.native_handlers.append(PROFILE_HANDLERS.index(address))
        super().count(uc, address, size, data)

    @property
    def active(self):
        return self.uc.mem_read(ACTIVE_PROFILE, 1)[0]

    def settle_profile_records(self, alternative=None):
        pointer = NATIVE_ACTION_TABLE + 4 + (CYCLE - 0xF200) * 8
        for index in range(5):
            offset = pointer + 8 * index
            expected = self.symbols["board_profile_cycle"] if index == 0 else PROFILE_HANDLERS[index - 1]
            assert struct.unpack("<I", self.uc.mem_read(offset, 4))[0] == expected
        row_action = self.slot(16) * 46
        second_action = self.slot(40) * 46
        for slot in range(4):
            address = struct.unpack("<I", self.uc.mem_read(PROFILE_STORAGE_TABLE + slot * 12 + 8, 4))[0]
            blob = bytearray(8 + 126 * 46)
            struct.pack_into("<II", blob, 0, 0x20250508, 0x20260929)
            for position in (row_action, second_action):
                for bank in range(2):
                    for layer in range(4):
                        action = 4 if alternative == slot else CYCLE
                        struct.pack_into("<H", blob, 8 + position + bank * 8 + layer * 2, action)
            self.uc.mem_write(address, bytes(blob))

    def release(self, key, action, layer=0):
        self.event(key, action, 11, layer)
        self.uc.reg_write(UC_RISCV_REG_S3, 11)
        self.invoke("board_profile_scan_release", RECORD + self.slot(key) * 72)

    def deferred(self, expected):
        result = self.invoke("board_profile_deferred")
        assert self.active == expected, (self.active, expected)
        assert self.uc.mem_read(DEFERRED_FLAGS, 1)[0] & 0x88 == 0
        return result


def rotation_checks(image, xbox):
    machine = ProfileMachine(image, xbox)
    expected = []
    cycle_instructions = []
    for i in range(12):
        machine.event(16, CYCLE, 1)
        machine.process(())
        assert machine.active == i % 4, "selection escaped the deferred task boundary"
        expected.append((i + 1) % 4)
        result = machine.deferred(expected[-1])
        cycle_instructions.append(result["instructions"])
        for event in (1, 2, 0, 1):
            machine.event(16, CYCLE, event)
            machine.process(())
            machine.deferred(expected[-1])
        machine.release(16, CYCLE)
        machine.process(())
        machine.deferred(expected[-1])
    assert machine.native_handlers == machine.saved_active_slots == machine.notified_slots == machine.native_loads == expected, (
        machine.native_handlers, machine.saved_active_slots, machine.notified_slots, machine.native_loads, expected
    )
    indications = struct.unpack("<I", machine.uc.mem_read(PROFILE_INDICATION, 4))[0]
    assert indications & 0x78 == 0x78
    return {"visited_slots": expected, "user_cycle_instruction_counts": cycle_instructions}


def two_keys_and_destination(image, xbox):
    machine = ProfileMachine(image, xbox)
    machine.settle_profile_records(alternative=1)
    machine.event(16, CYCLE, 1)
    machine.event(40, CYCLE, 1)
    machine.process(())
    machine.deferred(1)
    assert machine.uc.mem_read(machine.settings(16), 2) == b"\x04\x00"
    machine.event(16, 4, 1)
    machine.process(())
    machine.deferred(2)
    assert machine.native_loads == [1, 2]

    machine.release(40, CYCLE)
    machine.process(())
    machine.release(16, CYCLE)
    machine.process(())
    machine.event(16, 4, 1)
    machine.process((4,))
    return {"two_pending_requests": machine.native_loads, "after_release_usages": [4]}


def fn_and_preset(image, xbox):
    matrix = []
    for layer in range(1, 4):
        machine = ProfileMachine(image, xbox)
        machine.event(16, CYCLE, 0)
        machine.event(60, 0xF100 + layer, 1)
        machine.process(())
        for lower_layer in range(1, layer):
            machine.write(machine.settings(16) + lower_layer * 2, 1, 2)
        machine.event(16, 1, 1, layer)
        machine.process(())
        machine.deferred(1)
        assert machine.native_loads == [1]
        matrix.append(layer)
    machine = ProfileMachine(image, xbox)
    for slot in (3, 2, 0, 1):
        machine.event(16, 0xF205 + slot, 1)
        machine.process(())
        assert machine.active == slot, "the native preset lost its original immediate selection"
        machine.deferred(slot)
    assert machine.native_handlers == machine.native_loads == [3, 2, 0, 1]
    return {"transparent_layers": matrix, "presets": machine.native_loads}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("build", type=Path)
    parser.add_argument("--report", type=Path, required=True)
    options = parser.parse_args()
    manifest = json.loads((options.build / "build-manifest.json").read_bytes())
    evidence = {"candidate_sha256": manifest["image_sha256"], "offline_only": True}
    for label, xbox in (("keyboard", False), ("xinput-visible", True)):
        evidence[label] = {
            "rotations": rotation_checks(options.build, xbox),
            "two_keys": two_keys_and_destination(options.build, xbox),
            "layers_and_native_presets": fn_and_preset(options.build, xbox),
        }
    options.report.write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf-8")
    print("PASS: linked Profile Cycle, native deferred loading, held-source isolation, Fn and native direct presets in both USB personas.")


if __name__ == "__main__":
    main()
