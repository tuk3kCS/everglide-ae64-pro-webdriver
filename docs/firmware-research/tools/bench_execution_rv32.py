"""Count linked RV32 instructions using modeled RAM and stubbed native hardware.
Requires unicorn==2.1.4. Pass the v0.14.5 archive followed by candidate build directories.
"""
import argparse
import hashlib
import json
import struct
import zlib
from pathlib import Path
from unicorn import Uc, UC_ARCH_RISCV, UC_MODE_RISCV32, UC_HOOK_CODE
from unicorn.riscv_const import (
    UC_RISCV_REG_A0, UC_RISCV_REG_A1, UC_RISCV_REG_A2, UC_RISCV_REG_MSTATUS,
    UC_RISCV_REG_PC, UC_RISCV_REG_RA, UC_RISCV_REG_SP,
)

FLASH = 0x80020000
USB = 0xF300C000
STOP = 0x70000000
RECORD = 0x82BB8
PERFORMANCE = 0x865CC
TICK = 0x8D2F4
CASES = (
    ("empty", (), (), 1, False),
    ("keyboard-only", (), (), 0, False),
    ("WASD idle", (255, 255, 29, 31, 30, 15), (), 2, False),
    ("WASD active", (255, 255, 29, 31, 30, 15), (), 2, True),
    ("digital-only active", (), tuple(range(14)), 1, True),
    ("full mapping idle", tuple(range(10)), tuple(range(10, 24)), 2, False),
    ("full mapping + Fn active", tuple(range(10)), tuple(range(10, 24)), 2, True),
)


class Machine:
    def __init__(self, manifest, image, analog, digital, mode, *, xbox=True):
        self.symbols = {name: info["address"] for name, info in manifest["symbols"].items()}
        self.uc = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
        for start, size in ((FLASH, 0xE0000), (0x80000, 0x1A000), (USB, 0x1000), (STOP, 0x1000)):
            self.uc.mem_map(start, size)
        self.uc.mem_write(FLASH, image)
        start = 4096 + 0x1A734
        self.keys = [slot for slot in range(126) if image[start + 2 * slot + 1]]
        if len(self.keys) != 64:
            raise ValueError("Unexpected factory key layout")
        native = (
            "stock_scan", "stock_key_process", "stock_schedule", "stock_usb_initialize",
            "stock_add_interface", "stock_add_endpoint", "stock_read", "stock_write",
            "stock_vendor_reply", "stock_dispatch_original",
        )
        self.stubs = {self.symbols[name] for name in native}
        self.uc.hook_add(UC_HOOK_CODE, self.count)
        self.uc.reg_write(UC_RISCV_REG_MSTATUS, 8)
        for slot in self.keys:
            self.write(RECORD + slot * 72, 1, 2)
            self.write(PERFORMANCE + slot * 10 + 2, 4000, 2)
            self.write(PERFORMANCE + slot * 10 + 8, 1)
        wire = bytearray(self.uc.mem_read(self.symbols["default_profile"], 208))
        wire[5] = mode
        for index, key in enumerate(analog):
            wire[16 + index * 8] = key
        for index, key in enumerate(digital):
            wire[176 + index] = key
        header = b"GPR2" + bytes((2, 0, 1, 0)) + struct.pack("<HHI", 208, 0, 1)
        trailer = header + struct.pack("<I", zlib.crc32(header + wire)) + bytes(12) + wire
        self.uc.mem_write(0x800B3C00, bytes(trailer))
        if not xbox:
            preference = b"GPU1" + bytes((1, 0, 0, 0)) + struct.pack("<I", 1)
            self.uc.mem_write(0x800B3D00, preference + struct.pack("<I", zlib.crc32(preference)))
        self.invoke("board_usb_initialize", 0, USB)
        self.invoke("event", 0, 7)
        self.write(0x80584, 3)
        self.write(TICK, 10, 4)
        self.invoke("board_scan_hook")
        self.invoke("board_scan_hook")

    def write(self, address, value, size=1):
        self.uc.mem_write(address, int(value).to_bytes(size, "little"))

    def sensor(self, key, depth, latch):
        record = RECORD + self.keys[key] * 72
        self.write(record + 0x1A, depth, 2)
        self.write(record + 8, latch)

    def count(self, uc, address, _size, _data):
        if address in self.stubs:
            uc.reg_write(UC_RISCV_REG_A0, 0)
            uc.reg_write(UC_RISCV_REG_PC, uc.reg_read(UC_RISCV_REG_RA))
            return
        self.instructions += 1
        if uc.reg_read(UC_RISCV_REG_MSTATUS) & 8:
            self.run_masked = 0
        else:
            self.run_masked += 1
            self.masked += 1
            self.longest_masked = max(self.longest_masked, self.run_masked)

    def invoke(self, name, a0=0, a1=0, a2=0):
        self.instructions = self.masked = self.run_masked = self.longest_masked = 0
        registers = ((UC_RISCV_REG_SP, 0x99000), (UC_RISCV_REG_RA, STOP),
                     (UC_RISCV_REG_A0, a0), (UC_RISCV_REG_A1, a1), (UC_RISCV_REG_A2, a2))
        for register, value in registers:
            self.uc.reg_write(register, value)
        self.uc.emu_start(self.symbols[name], STOP, count=100000)
        if self.uc.reg_read(UC_RISCV_REG_PC) != STOP:
            raise ValueError(f"{name} did not return within the instruction cap")
        if not self.uc.reg_read(UC_RISCV_REG_MSTATUS) & 8:
            raise ValueError(f"{name} left interrupts masked")
        return {"instructions": self.instructions, "masked": self.masked, "longest_masked": self.longest_masked}


def measure(folder):
    manifest = json.loads((folder / "build-manifest.json").read_bytes())
    image = (folder / manifest["image"]).read_bytes()
    if hashlib.sha256(image).hexdigest() != manifest["image_sha256"]:
        raise ValueError(f"Image manifest mismatch in {folder}")
    results = {}
    for label, analog, digital, mode, activity in CASES:
        m = Machine(manifest, image, analog, digital, mode)
        if activity:
            for index, key in enumerate(analog):
                if key < 64:
                    m.sensor(key, (1100, 2100, 3000, 0)[index % 4], 1)
            for index, key in enumerate(digital):
                m.sensor(key, 3000 if index % 2 else 0, index % 2)
        if label == "full mapping + Fn active":
            m.write(0x8D2D0, 0x20, 4)
            m.write(0x82B9D, 1)
        m.write(TICK, 13, 4)
        results[label] = {
            "scan": m.invoke("board_scan_hook"),
            "keyboard_bookkeeping": m.invoke("board_key_process_hook"),
            "scheduler": m.invoke("board_schedule_hook"),
        }
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folders", type=Path, nargs="+")
    print(json.dumps({str(folder): measure(folder) for folder in parser.parse_args().folders}, indent=2))


if __name__ == "__main__":
    main()
