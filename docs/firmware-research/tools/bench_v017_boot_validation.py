"""Run the captured AE64 Pro recovery commands and boot decision against host-modeled NOR.

This runs pinned RV32 instructions offline. It never opens a HID device and
cannot establish physical erase/program behavior or power-loss recovery.
"""
import argparse
import hashlib
import json
import struct
from pathlib import Path

from unicorn import UC_ARCH_RISCV, UC_HOOK_CODE, UC_MODE_RISCV32, Uc
from unicorn.riscv_const import (UC_RISCV_REG_A0, UC_RISCV_REG_A1, UC_RISCV_REG_A2,
                                UC_RISCV_REG_GP, UC_RISCV_REG_PC, UC_RISCV_REG_RA,
                                UC_RISCV_REG_SP)

FLASH, ACTIVE, BACKUP, BANK = 0x80000000, 0x80020000, 0x80060000, 0x40000
BOOT_CONFIG, GP, SP = 0x8001F000, 0x80B00, 0x8CC00
REQUEST, REPLY, RETURN = GP-0x5D8, GP-0x618, 0x8001E000
CHUNK, VALIDATE, STARTUP = 0x8000509C, 0x80005090, 0x80004E8A
ERASE, PROGRAM, READ, PRINT = 0x800076F4, 0x8000771E, 0x8000774A, 0x800089DE
PINNED_BOOT = "29dc1a39f1ee6c0cacde9a3f9f0d24e36cd147730ae9821ef90199ef5ac90a86"
PINNED_BASELINE = "6f1e2224f4616eb6e314b4ec18950fbf6e7fc37d6095829606268fb1a1f9b1da"


def sha(data):
    return hashlib.sha256(data).hexdigest()


class Recovery:
    def __init__(self, boot, active, backup):
        self.cpu = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
        self.cpu.mem_map(0x80000, 0x10000)
        self.cpu.mem_map(FLASH, 0xA0000)
        self.cpu.mem_write(FLASH, boot)
        self.cpu.mem_write(ACTIVE, active.ljust(BANK, b"\xff"))
        self.cpu.mem_write(BACKUP, backup.ljust(BANK, b"\xff"))
        self.cpu.reg_write(UC_RISCV_REG_GP, GP)
        self.erased, self.programmed = [], []
        for address in (ERASE, PROGRAM, READ, PRINT):
            self.cpu.hook_add(UC_HOOK_CODE, self.service, begin=address, end=address)

    def service(self, cpu, instruction, _size, _):
        address, count, buffer = (cpu.reg_read(reg) for reg in
                                  (UC_RISCV_REG_A0, UC_RISCV_REG_A1, UC_RISCV_REG_A2))
        if instruction in (ERASE, PROGRAM):
            assert ACTIVE <= address < address + count <= BACKUP, (hex(address), count)
            if instruction == ERASE:
                assert (address | count) & 4095 == 0
                cpu.mem_write(address, b"\xff" * count)
                self.erased.append((address, count))
            else:
                assert address & 255 == 0 and count == 256
                current = cpu.mem_read(address, count)
                data = cpu.mem_read(buffer, count)
                assert all((a & b) == b for a, b in zip(current, data))
                cpu.mem_write(address, bytes(data))
                self.programmed.append((address, count))
        elif instruction == READ:
            assert BACKUP <= address < address + count <= BACKUP + BANK
            cpu.mem_write(buffer, bytes(cpu.mem_read(address, count)))
        cpu.reg_write(UC_RISCV_REG_A0, 0)
        cpu.reg_write(UC_RISCV_REG_PC, cpu.reg_read(UC_RISCV_REG_RA))

    def run(self, address):
        self.cpu.reg_write(UC_RISCV_REG_SP, SP)
        self.cpu.reg_write(UC_RISCV_REG_RA, RETURN)
        self.cpu.emu_start(address, RETURN, count=60000000)
        assert self.cpu.reg_read(UC_RISCV_REG_PC) == RETURN, hex(address)
        return self.cpu.reg_read(UC_RISCV_REG_A0)

    def chunk(self, offset, data):
        frame = struct.pack("<BBIH", 8, 2, offset, len(data)) + data
        self.cpu.mem_write(REQUEST, frame.ljust(64, b"\0"))
        self.run(CHUNK)
        return struct.unpack("<IH", self.cpu.mem_read(REPLY+2, 6))

    def transfer(self, image, limit=None):
        offsets = list(range(0, len(image), 56))
        for offset in offsets[:limit]:
            data = image[offset:offset+56]
            assert self.chunk(offset, data) == (offset, len(data)), offset
        return len(offsets[:limit])

    def validate(self):
        self.run(VALIDATE)
        return self.cpu.mem_read(REPLY+2, 1)[0]

    def active(self, count=BANK):
        return bytes(self.cpu.mem_read(ACTIVE, count))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    for name in ("boot", "baseline", "candidate", "report"):
        cli.add_argument(name, type=Path)
    args = cli.parse_args()
    boot, baseline, candidate = (p.read_bytes() for p in (args.boot, args.baseline, args.candidate))
    assert sha(boot) == PINNED_BOOT and sha(baseline) == PINNED_BASELINE
    assert 20 < len(candidate) <= BANK

    machine = Recovery(boot, baseline, baseline)
    assert machine.run(STARTUP) == 1
    machine.cpu.mem_write(ACTIVE, struct.pack("<I", 0xA9B8C7D6))
    assert not machine.run(STARTUP) and machine.active(4096) == b"\xff" * 4096
    assert not machine.programmed
    machine.erased.clear()
    assert machine.chunk(56, b"x" * 56)[0] == 0xffffffff
    assert machine.chunk(0, b"x" * 57)[1] == 255
    count = machine.transfer(candidate)
    assert machine.validate() == 1 and machine.run(STARTUP) == 1
    assert machine.active(len(candidate)) == candidate
    programs = (len(candidate)+255)//256
    assert machine.programmed == [(ACTIVE+256*i, 256) for i in range(programs)]
    assert machine.erased == [(ACTIVE+4096*i, 4096) for i in range((len(candidate)+4095)//4096)]
    assert machine.active(programs*256)[len(candidate):] == b"\0" * (programs*256-len(candidate))
    assert bytes(machine.cpu.mem_read(BACKUP, len(baseline))) == baseline

    cut_points = sorted({1, 4, 5, 73, 74, len(baseline)//56, count-1})
    outcomes = []
    for limit in cut_points:
        machine = Recovery(boot, baseline, baseline)
        machine.transfer(candidate, limit)
        prior_programs = len(machine.programmed)
        assert machine.run(STARTUP) == 1
        assert machine.active(len(baseline)) == baseline
        expected_restore = 0 if limit <= 4 else BANK//256
        assert len(machine.programmed) - prior_programs == expected_restore
        outcomes.append({"accepted_reports": limit, "restored_blocks": expected_restore})

    machine = Recovery(boot, baseline, baseline)
    corrupt = candidate[:-1] + bytes([candidate[-1] ^ 1])
    machine.transfer(corrupt)
    assert machine.validate() == 0 and machine.run(STARTUP) == 1
    assert machine.active(len(baseline)) == baseline
    machine = Recovery(boot, b"", b"")
    assert not machine.run(STARTUP) and not machine.programmed

    evidence = {"boot_sha256": sha(boot), "baseline_sha256": sha(baseline),
                "candidate_sha256": sha(candidate), "candidate_bytes": len(candidate),
                "accepted_chunks": count, "programmed_blocks": programs, "erased_sectors": (len(candidate)+4095)//4096,
                "interrupted_transfers": outcomes, "crc_corruption_rejected": True,
                "invalid_banks_wait_in_recovery": True, "update_marker_waits_in_recovery": True,
                "scope": "Exact bootloader command and startup RV32 logic with simulated NOR service boundaries. "
                         "No device was opened. The modeled flash operations are atomic."}
    args.report.write_text(json.dumps(evidence, indent=2)+"\n", encoding="utf-8")
    print(f"PASS: {count} exact bootloader chunk acknowledgments, {programs} programmed blocks, "
          f"{len(outcomes)} interruption points, CRC rejection and backup restoration.")


if __name__ == "__main__":
    main()
