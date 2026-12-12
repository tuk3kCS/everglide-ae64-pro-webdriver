"""Run the captured AE64 Pro recovery commands and boot decision against host-modeled NOR.

This runs pinned RV32 instructions offline. It never opens a HID device and
cannot establish physical erase/program behavior or power-loss recovery.
"""
import argparse
import hashlib
import json
import struct
import zlib
from pathlib import Path

from unicorn import UC_ARCH_RISCV, UC_HOOK_CODE, UC_HOOK_MEM_READ, UC_HOOK_MEM_WRITE, UC_MODE_RISCV32, Uc
from unicorn.riscv_const import (UC_RISCV_REG_A0, UC_RISCV_REG_A1, UC_RISCV_REG_A2,
                                UC_RISCV_REG_GP, UC_RISCV_REG_PC, UC_RISCV_REG_RA,
                                UC_RISCV_REG_SP)

FLASH, ACTIVE, BACKUP, BANK = 0x80000000, 0x80020000, 0x80060000, 0x40000
BOOT_CONFIG, GP, SP = 0x8001F000, 0x80B00, 0x8CC00
REQUEST, REPLY, RETURN = GP-0x5D8, GP-0x618, 0x8001E000
CHUNK, VALIDATE, STARTUP = 0x8000509C, 0x80005090, 0x80004E8A
ERASE, PROGRAM, READ, PRINT = 0x800076F4, 0x8000771E, 0x8000774A, 0x800089DE
STARTUP_CALLER, APPLICATION_HANDOFF, RECOVERY_BRANCH = 0x8000504C, 0x80004E42, 0x8000505E
HANDOFF_CACHE_SERVICES = (0x80007850, 0x80007816, 0x80007838)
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


    def backup(self):
        return bytes(self.cpu.mem_read(BACKUP, BANK))

    def handoff(self, payload_offset, entry_visits=1):
        """Run the captured dispatcher through app entry with cache services stubbed."""
        entry = ACTIVE + payload_offset
        trace = {"handoff_entered": False, "recovery_entered": False, "entry_visits": 0}

        def observe(cpu, pc, _size, _data):
            if pc == APPLICATION_HANDOFF:
                trace["handoff_entered"] = True
            elif pc == RECOVERY_BRANCH:
                trace["recovery_entered"] = True
                cpu.emu_stop()
            elif pc == entry:
                trace["entry_visits"] += 1
                if trace["entry_visits"] == entry_visits:
                    cpu.emu_stop()

        for service in HANDOFF_CACHE_SERVICES:
            self.cpu.hook_add(UC_HOOK_CODE, self.service, begin=service, end=service)
        for pc in (APPLICATION_HANDOFF, RECOVERY_BRANCH, entry):
            self.cpu.hook_add(UC_HOOK_CODE, observe, begin=pc, end=pc)
        self.cpu.reg_write(UC_RISCV_REG_SP, SP)
        self.cpu.reg_write(UC_RISCV_REG_RA, RETURN)
        self.cpu.emu_start(STARTUP_CALLER, RETURN, count=60000000)
        assert trace["recovery_entered"] or trace["entry_visits"] == entry_visits, trace
        trace["final_pc"] = f"0x{self.cpu.reg_read(UC_RISCV_REG_PC):08x}"
        return trace


def with_bad_crc(image):
    return image[:-1] + bytes([image[-1] ^ 1])


def bank_scenarios(boot, baseline, candidate, payload_offset, payload_length):
    cases = (
        ("active_valid_backup_valid", candidate, baseline, candidate, True, False),
        ("active_invalid_backup_valid", with_bad_crc(candidate), baseline, baseline, True, True),
        ("active_valid_backup_invalid", candidate, with_bad_crc(baseline), candidate, True, False),
        ("active_invalid_backup_invalid", with_bad_crc(candidate), with_bad_crc(baseline), None, False, False),
    )
    results = {}
    for name, active, backup, expected, starts, restores in cases:
        machine = Recovery(boot, active, backup)
        backup_before = machine.backup()
        assert machine.run(STARTUP) == starts, name
        assert machine.backup() == backup_before, name
        assert machine.erased == ([(ACTIVE, BANK)] if restores else []), name
        expected_blocks = [(ACTIVE + offset, 256) for offset in range(0, BANK, 256)] if restores else []
        assert machine.programmed == expected_blocks, name
        if expected is not None:
            assert machine.active(len(expected)) == expected, name
        else:
            assert machine.active(len(active)) == active, name
            branch = machine.handoff(payload_offset)
            assert branch["recovery_entered"] and not branch["handoff_entered"], branch
        results[name] = {
            "decision": "boot_restored_backup" if restores else "boot_active" if starts else "recovery",
            "restored_blocks": len(machine.programmed),
            "backup_sha256_before_and_after": sha(backup_before),
        }
        if not starts:
            results[name]["recovery_branch"] = branch

    # Verify the exact candidate's handoff boundary before introducing a
    # test-only image that models a valid application which cannot communicate.
    machine = Recovery(boot, candidate, baseline)
    trace = machine.handoff(payload_offset)
    assert trace["handoff_entered"] and not trace["recovery_entered"], trace
    assert not machine.erased and not machine.programmed
    results["exact_candidate_handoff"] = trace

    unresponsive = bytearray(candidate)
    struct.pack_into("<I", unresponsive, payload_offset, 0x0000006F)  # jal x0,0
    struct.pack_into("<I", unresponsive, 16, zlib.crc32(unresponsive[payload_offset:payload_offset + payload_length]))
    reset_trials = []
    for _ in range(2):
        machine = Recovery(boot, bytes(unresponsive), baseline)
        trace = machine.handoff(payload_offset, entry_visits=128)
        assert trace["handoff_entered"] and not trace["recovery_entered"], trace
        assert not machine.erased and not machine.programmed
        assert machine.backup() == baseline.ljust(BANK, b"\xff")
        reset_trials.append(trace)
    results["valid_crc_unresponsive_application"] = {
        "synthetic_fixture_sha256": sha(unresponsive),
        "source_candidate_sha256": sha(candidate),
        "fixture_change": "First application instruction replaced by a self-loop and stored CRC recomputed.",
        "reset_trials": reset_trials,
        "scope": "Demonstrates dispatch without a bootloader liveness check at handoff. Does not model application USB or hardware watchdogs.",
    }
    return results


def native_usb_waits(boot, baseline, candidate):
    """Bound emulator execution of the application's preserved native USB waits."""
    usb = 0xF300C000
    prime, flush, status = usb + 0x1B0, usb + 0x1B4, usb + 0x1B8
    ep2_in = 1 << 18
    reset, close = 0x80034D1C, 0x80034EA8
    budget = 1024
    cases = (
        ("reset_quiet", reset, 0, 0, True, True, {RETURN}),
        ("reset_prime_stuck", reset, ep2_in, 0, True, False, {0x80034D52, 0x80034D56}),
        ("reset_flush_stuck", reset, 0, 0, False, False, {0x80034D5E, 0x80034D62}),
        ("close_quiet", close, 0, 0, True, True, {RETURN}),
        ("close_flush_stuck", close, 0, 0, False, False, {0x80034EC6, 0x80034ECA, 0x80034ECC}),
        ("close_stat_stuck", close, 0, ep2_in, True, False, set(range(0x80034EBC, 0x80034ED6, 2))),
    )
    results = {}
    for name, routine, primer, state, clear_flush, returns, last_pcs in cases:
        machine = Recovery(boot, candidate, baseline)
        cpu = machine.cpu
        cpu.mem_map(usb, 4096)
        cpu.mem_write(prime, struct.pack("<I", primer))
        cpu.mem_write(status, struct.pack("<I", state))
        flushed = []

        def acknowledge_flush(engine, _access, address, _size, _value, _data):
            pending = struct.unpack("<I", engine.mem_read(address, 4))[0]
            remaining = 0 if clear_flush else pending & ep2_in
            engine.mem_write(address, struct.pack("<I", remaining))

        def track_flush(_engine, _access, _address, _size, value, _data):
            flushed.append(value)

        cpu.hook_add(UC_HOOK_MEM_READ, acknowledge_flush, begin=flush, end=flush)
        cpu.hook_add(UC_HOOK_MEM_WRITE, track_flush, begin=flush, end=flush)
        for reg, value in ((UC_RISCV_REG_SP, SP), (UC_RISCV_REG_RA, RETURN),
                           (UC_RISCV_REG_A0, usb), (UC_RISCV_REG_A1, 0x82)):
            cpu.reg_write(reg, value)
        cpu.emu_start(routine, RETURN, count=budget)
        pc = cpu.reg_read(UC_RISCV_REG_PC)
        assert pc in last_pcs and (pc == RETURN) == returns, (name, hex(pc))
        assert all(value == (0xFFFFFFFF if routine == reset else ep2_in) for value in flushed), name
        assert bool(flushed) == (name != "reset_prime_stuck"), name
        if name == "close_stat_stuck":
            assert len(flushed) > 1
        results[name] = {"returned": returns, "final_pc": f"0x{pc:08x}", "flush_requests": len(flushed)}
    return {"instruction_budget": budget, "cases": results,
            "scope": "Native application reset and close loops with synthetic USB registers."}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    for name in ("boot", "baseline", "candidate", "report"):
        cli.add_argument(name, type=Path)
    args = cli.parse_args()
    boot, baseline, candidate = (p.read_bytes() for p in (args.boot, args.baseline, args.candidate))
    assert sha(boot) == PINNED_BOOT and sha(baseline) == PINNED_BASELINE
    assert 20 < len(candidate) <= BANK
    magic, board, payload_offset, payload_length, crc = struct.unpack_from("<IIIII", candidate)
    assert magic == 0xBEAF5AA5 and board == 0x0030000A
    assert payload_offset == 4096 and payload_length == len(candidate) - payload_offset
    assert payload_length >= 4
    assert zlib.crc32(candidate[payload_offset:]) == crc

    boot_choices = bank_scenarios(boot, baseline, candidate, payload_offset, payload_length)
    waits = native_usb_waits(boot, baseline, candidate)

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
    corrupt = with_bad_crc(candidate)
    machine.transfer(corrupt)
    assert machine.validate() == 0 and machine.run(STARTUP) == 1
    assert machine.active(len(baseline)) == baseline
    machine = Recovery(boot, b"", b"")
    assert not machine.run(STARTUP) and not machine.erased and not machine.programmed

    evidence = {"boot_sha256": sha(boot), "baseline_sha256": sha(baseline),
                "candidate_sha256": sha(candidate), "candidate_bytes": len(candidate),
                "accepted_chunks": count, "programmed_blocks": programs, "erased_sectors": (len(candidate)+4095)//4096,
                "interrupted_transfers": outcomes, "crc_corruption_rejected": True,
                "invalid_banks_wait_in_recovery": True, "erased_banks_wait_in_recovery": True,
                "update_marker_waits_in_recovery": True,
                "startup": boot_choices, "native_usb_waits": waits,
                "scope": "Exact bootloader command and startup RV32 logic with simulated NOR service boundaries. "
                         "No device was opened. The modeled flash operations are atomic."}
    args.report.write_text(json.dumps(evidence, indent=2)+"\n", encoding="utf-8")
    print(f"PASS: {count} exact bootloader chunk acknowledgments, {programs} programmed blocks, "
          f"{len(outcomes)} interruption points, 4 startup bank combinations, valid-CRC unresponsive handoff, "
          "6 native USB wait scenarios, CRC rejection and backup restoration.")


if __name__ == "__main__":
    main()
