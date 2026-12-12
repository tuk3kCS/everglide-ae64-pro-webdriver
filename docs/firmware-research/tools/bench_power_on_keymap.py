"""Replay persisted Main key selection on the exact linked Power-on Safe Mode candidate.

Unicorn executes the native global log decoder, profile action loader and linked
selector. The ROM flash-read copy, logging and unrelated startup loaders are
modeled. This does not exercise the Hall detector or physical power-up.
"""

import argparse
import hashlib
import json
from pathlib import Path
import struct

from unicorn import UC_ARCH_RISCV, UC_HOOK_CODE, UC_HOOK_MEM_WRITE, UC_MODE_RISCV32, Uc
from unicorn.riscv_const import (
    UC_RISCV_REG_A0, UC_RISCV_REG_A1, UC_RISCV_REG_A2, UC_RISCV_REG_GP,
    UC_RISCV_REG_MSTATUS, UC_RISCV_REG_PC, UC_RISCV_REG_RA, UC_RISCV_REG_SP,
)

from bench_execution_rv32 import FLASH, STOP
from bench_native_key_rv32 import NATIVE_GP, NativeKeyMachine, STACK_TOP


STARTUP_LOAD = 0x8002E95A
STARTUP_ADC = 0x8002E95E
ACTIVE_PROFILE = 0x82BA8
MAP_RAM = 0x84F28
MAP_BYTES = 126 * 46
GLOBAL_LOG = 0x800A0000
PROFILE_TABLE = 0x8003A58C
SELECTORS = 0x8003B638
STOCK_LAYOUT = 0x8003B734
STOCK_DISPATCH = 0x80025370
STOCK_ACTION_TABLE = 0x80038970
SAFE_ACTION = 0xF20B
SAFE_ACTION_HANDLER = 0x80024FA8
UNASSIGNED = 255
HEADER = struct.pack("<II", 0x20250508, 0x20260929)
EMPTY = b"\xff" * 8192


class KeymapReplay:
    def __init__(self, folder):
        manifest = json.loads((folder / "build-manifest.json").read_bytes())
        image = (folder / manifest["image"]).read_bytes()
        self.sha256 = hashlib.sha256(image).hexdigest()
        assert self.sha256 == manifest["image_sha256"]
        self.symbols = {name: item["address"] for name, item in manifest["symbols"].items()}
        self.uc = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
        for address, length in ((FLASH, 0xE0000), (0x80000, 0x1A000), (STOP, 0x1000)):
            self.uc.mem_map(address, length)
        self.uc.mem_write(FLASH, image)
        self.paths = []
        self.copies = []
        self.pending_stores = []
        self.rom_read = 0x80033A6E
        self.observed = {0x8002C4A4, 0x8002C022, 0x8002BB20, 0x8002BE62, 0x8002BECC,
                         SAFE_ACTION_HANDLER}
        self.unrelated = {0x8002C31E, 0x8002C07A, 0x8002C1CC, 0x8002BC9C, 0x8002BD4C, 0x8003774C}
        self.uc.hook_add(UC_HOOK_CODE, self.on_instruction)
        self.uc.hook_add(UC_HOOK_MEM_WRITE, self.on_flash_store, begin=FLASH, end=FLASH + 0xDFFFF)
        selectors = struct.unpack("<126H", self.uc.mem_read(SELECTORS, 252))
        layout = self.uc.mem_read(STOCK_LAYOUT, 252)
        self.physical = [slot for slot, selector in enumerate(selectors) if selector != 0xFFFF]
        assert self.physical == [slot for slot in range(126) if layout[slot * 2 + 1]]
        assert len(self.physical) == len({selectors[slot] for slot in self.physical}) == 64
        assert (selectors[21], selectors[111]) == (0x503, 0x701)
        for bank, address in enumerate((0x8003BC20, 0x8003B830)):
            main = struct.unpack("<126H", self.uc.mem_read(address, 252))
            assert SAFE_ACTION not in main, bank
            assert (main[21], main[43], main[111]) == (0x29, 0x14, 0x2C)
        self.blob_addresses = tuple(self.read32(PROFILE_TABLE + 12 * profile + 8) for profile in range(4))
        assert self.blob_addresses == (0x800B2000, 0x800B6000, 0x800BA000, 0x800BE000)
        for address in self.blob_addresses:
            self.uc.mem_write(address, EMPTY)

    def read32(self, address):
        return int.from_bytes(self.uc.mem_read(address, 4), "little")

    def on_instruction(self, uc, address, _size, _data):
        if address in self.observed:
            self.paths.append(address)
        if address == self.rom_read:
            source = uc.reg_read(UC_RISCV_REG_A0)
            length = uc.reg_read(UC_RISCV_REG_A1)
            destination = uc.reg_read(UC_RISCV_REG_A2)
            assert source - 8 in self.blob_addresses and length == MAP_BYTES and destination == MAP_RAM
            self.copies.append(source - 8)
            uc.mem_write(destination, bytes(uc.mem_read(source, length)))
        elif address not in self.unrelated:
            return
        uc.reg_write(UC_RISCV_REG_PC, uc.reg_read(UC_RISCV_REG_RA))

    def on_flash_store(self, _uc, _access, address, size, _value, _data):
        self.pending_stores.append((address, size))

    def invoke(self, address, *arguments, stop=STOP):
        self.uc.reg_write(UC_RISCV_REG_GP, NATIVE_GP)
        self.uc.reg_write(UC_RISCV_REG_SP, STACK_TOP)
        self.uc.reg_write(UC_RISCV_REG_RA, STOP)
        self.uc.reg_write(UC_RISCV_REG_MSTATUS, 8)
        for register, argument in zip((UC_RISCV_REG_A0, UC_RISCV_REG_A1), arguments):
            self.uc.reg_write(register, argument)
        self.uc.emu_start(address, stop, count=150_000)
        assert self.uc.reg_read(UC_RISCV_REG_PC) == stop
        assert self.uc.reg_read(UC_RISCV_REG_SP) == STACK_TOP
        assert self.uc.reg_read(UC_RISCV_REG_MSTATUS) & 8
        return self.uc.reg_read(UC_RISCV_REG_A0)

    def load(self, profile, bank):
        self.paths.clear()
        self.copies.clear()
        # Native 16-byte append log records start after the header. The final
        # word pair is erased, marking these profile/bank values as current.
        partition = bytearray(EMPTY[:4096])
        partition[:8] = HEADER
        struct.pack_into("<II", partition, 16, 0, profile)
        struct.pack_into("<II", partition, 32, 2, bank)
        self.uc.mem_write(GLOBAL_LOG, bytes(partition))
        self.uc.mem_write(ACTIVE_PROFILE, b"\xff\xff")
        self.uc.mem_write(MAP_RAM, bytes([0xEF]) * MAP_BYTES)
        self.invoke(STARTUP_LOAD, stop=STARTUP_ADC)
        assert self.uc.mem_read(ACTIVE_PROFILE, 2) == bytes((profile, bank))
        assert self.paths[:4] == [0x8002C4A4, 0x8002C022, 0x8002BB20, 0x8002BB20]
        assert 0x8002BE62 in self.paths

    def set_map(self, profile, assignments, header=HEADER):
        data = bytearray(MAP_BYTES)
        for slot, bank, layer, action in assignments:
            struct.pack_into("<H", data, slot * 46 + bank * 8 + layer * 2, action)
        self.uc.mem_write(self.blob_addresses[profile], header + bytes(data))

    def selected(self):
        return self.invoke(self.symbols["board_power_on_keymap_slot"])

    def dispatch_checks(self):
        rows = list(struct.iter_unpack("<HxxI", self.uc.mem_read(STOCK_ACTION_TABLE, 84 * 8)))
        assert rows.count((SAFE_ACTION, SAFE_ACTION_HANDLER)) == 1
        assert self.uc.mem_read(SAFE_ACTION_HANDLER, 2) == b"\x82\x80"
        for flags in (0, 4, 0x80, 0x84):
            self.uc.mem_write(0x8D2D0, struct.pack("<I", flags))
            before = self.uc.mem_read(0x80000, 0x18000)
            self.paths.clear()
            self.invoke(STOCK_DISPATCH, SAFE_ACTION, 0x82BB8 + 72 * 43)
            assert self.paths == ([] if flags else [SAFE_ACTION_HANDLER])
            assert self.uc.mem_read(0x80000, 0x18000) == before
        return 4


def verify(folder):
    replay = KeymapReplay(folder)
    cases = 0
    for profile in range(4):
        for bank in range(2):
            for index, slot in enumerate(replay.physical):
                other_slot = replay.physical[(index + 1) % 64]
                replay.set_map(profile, ((slot, bank, 0, SAFE_ACTION),
                                          (other_slot, 1 - bank, 0, SAFE_ACTION),
                                          (other_slot, bank, 1, SAFE_ACTION),
                                          (0, bank, 0, SAFE_ACTION)))
                replay.load(profile, bank)
                assert set(replay.copies) == {replay.blob_addresses[profile]}
                assert replay.selected() == slot
                cases += 1

    invalid = (
        (((43, 0, 0, SAFE_ACTION), (44, 0, 0, SAFE_ACTION)), HEADER),
        (((43, 1, 0, SAFE_ACTION), (44, 0, 2, SAFE_ACTION)), HEADER),
        (((43, 0, 0, 0x14), (44, 0, 0, 0x1A)), HEADER),
        (((43, 0, 0, SAFE_ACTION),), b"\xff" * 8),
        (((43, 0, 0, SAFE_ACTION),), b"\xff" * 4 + HEADER[4:]),
        (((43, 0, 0, SAFE_ACTION),), HEADER[:4] + b"\xff" * 4),
    )
    for assignments, header in invalid:
        replay.set_map(0, assignments, header)
        replay.load(0, 0)
        assert (0x8002BECC in replay.paths) == (header != HEADER)
        assert replay.selected() == UNASSIGNED
    for profile, bank in ((4, 0), (255, 0), (0, 2), (0, 255)):
        replay.uc.mem_write(ACTIVE_PROFILE, bytes((profile, bank)))
        assert replay.selected() == UNASSIGNED
    dispatch = replay.dispatch_checks()
    assert replay.pending_stores == []

    ordinary = 0
    for xbox in (False, True):
        keyboard = NativeKeyMachine(folder, xbox)
        for key in range(64):
            for event in (1, 2, 11):
                keyboard.event(key, SAFE_ACTION, event)
                keyboard.process(())
                ordinary += 1

    return {
        "image_sha256": replay.sha256,
        "physical_positions": len(replay.physical),
        "persisted_profile_bank_position_cases": cases,
        "rejected_selection_cases": len(invalid) + 4,
        "stock_dispatch_flag_cases": dispatch,
        "normal_runtime_no_keyboard_usage_cases": ordinary,
        "modeled_flash_stores": len(replay.pending_stores),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    print(json.dumps(verify(parser.parse_args().folder), indent=2))


if __name__ == "__main__":
    main()
