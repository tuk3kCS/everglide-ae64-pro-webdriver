"""Differential execute the pinned factory scanner and its 12-byte input-loop patch.

Run from the checkout with capstone==5.0.7 and unicorn==2.1.4. This runs
original RV32 instructions against modeled RAM and never accesses a device.
"""
import argparse
import hashlib
import json
import random
import statistics
import struct
from collections import Counter
from pathlib import Path

import capstone
from capstone.riscv import RISCV_OP_IMM
from unicorn import (UC_ARCH_RISCV, UC_HOOK_CODE, UC_HOOK_MEM_READ, UC_HOOK_MEM_WRITE,
                     UC_MEM_READ, UC_MODE_RISCV32, Uc, UcError)
from unicorn.riscv_const import (UC_RISCV_REG_GP, UC_RISCV_REG_MSTATUS, UC_RISCV_REG_PC,
                                UC_RISCV_REG_RA, UC_RISCV_REG_SP, UC_RISCV_REG_X0)


STOCK_SHA256 = "3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d"
BASE = 0x80021000
STOP = 0x70000000
RAM, RAM_BYTES = 0x80000, 0x1A000
STACK = 0x99000
GP = 0x80B00
RECORD, PERFORMANCE, ADVANCED, FILTERED = 0x82BB8, 0x865CC, 0x84F28, 0x8199C
RECORD_BYTES, PERFORMANCE_BYTES, ADVANCED_BYTES = 0x48, 10, 46
SLOTS = 6 * 21
NORMAL, ALTERNATE, KEYS, COMPOSE = 0x5ECE, 0x5CA2, 0x55B2, 0x4994
PATCH = 0x5FD0
BEFORE = bytes.fromhex("130780043387e40292473e97")
AFTER = bytes.fromhex("03a70d00058be308074a31a0")
OLD_ENABLE_READ = 0x5FDE
DISPLACED_STACK_READ = 0x5FD8
FLAGS, KEYBOARD_READY, TICK = 0x8D2D0, 0x8D2C8, 0x8D2F4
REPORTS, BOOT_REPORT, NKRO_REPORT, LEDGER_COUNT = 0x8081C, 0x8081D, 0x80825, 0x8D1FC
NORMAL_AGGREGATE = 0x6CC6
EVENT_WRITE = 0x6BFC
REGISTER_IDS = [UC_RISCV_REG_X0 + index for index in range(32)]
MILESTONES = {
    0x4EBA: "native_socd",
    0x5CF6: "alternate_visit",
    PATCH: "normal_visit",
    0x5FE6: "enabled",
    0x6004: "valid_selector",
    0x603C: "calibration_filter",
    0x628A: "calibration_update",
    0x63EE: "calibrated_travel",
    0x67F2: "actuation_clock",
    0x68AA: "rapid_trigger_history",
    NORMAL_AGGREGATE: "full",
    EVENT_WRITE: "event",
    KEYS: "key_processor",
    COMPOSE: "report_composer",
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def word(data, offset):
    return struct.unpack_from("<I", data, offset)[0]


def selector_address(selector):
    bank, mux, channel = selector >> 12, selector >> 8 & 15, selector & 255
    return FILTERED + 2 * (((bank * 8 + mux) * 4) + channel)


def code_audit(stock):
    engine = capstone.Cs(capstone.CS_ARCH_RISCV, capstone.CS_MODE_RISCV32 | capstone.CS_MODE_RISCVC)
    engine.detail = True
    engine.skipdata = True
    patched_dispatch = list(engine.disasm(AFTER, BASE + PATCH))
    require([i.mnemonic for i in patched_dispatch] == ["lw", "c.andi", "beqz", "c.j"],
            "unexpected replacement instruction form")
    require([i.address + i.operands[-1].imm - BASE for i in patched_dispatch[2:]] == [0x6C86, 0x5FE6],
            "replacement continuation")
    incoming = []
    # Scan every even offset to include compressed branch candidates even
    # when a linear sweep would lose sync across embedded tables.
    for offset in range(0, len(stock) - 3, 2):
        instruction = next(engine.disasm(stock[offset:offset + 4], BASE + offset, count=1), None)
        if instruction is None:
            continue
        if not instruction.id or not instruction.mnemonic.startswith(("b", "j", "c.b", "c.j")):
            continue
        operand = instruction.operands[-1]
        if operand.type != RISCV_OP_IMM:
            continue
        target = instruction.address + operand.imm - BASE
        if PATCH <= target < 0x5FE6:
            incoming.append([instruction.address - BASE, target])
    require(incoming == [[0x6C9A, PATCH]], f"unexpected direct destination {incoming}")
    fallthrough = stock[0x5FCA:PATCH]
    require(fallthrough == bytes.fromhex("d24d81443ec2"), "row-head pointer setup changed")
    require(stock[0x6C90:0x6C94] == bytes.fromhex("938d8d04"), "per-slot pointer increment changed")
    require(stock[0x6CA2:0x6CA6] == bytes.fromhex("9387875e"), "per-row pointer increment changed")
    table_targets = [word(stock, addr + 4 * index)
                     for addr, count in ((0x17C68, 10), (0x17C90, 31)) for index in range(count)]
    require(all(not BASE + PATCH <= target < BASE + 0x5FE6 for target in table_targets),
            "indirect scanner destination intersects dispatch")
    absolute_references = [BASE + off for off in range(PATCH, 0x5FE6, 2)
                           if struct.pack("<I", BASE + off) in stock]
    require(not absolute_references, f"absolute factory pointer to dispatch {absolute_references}")
    require(stock[0x5FE6:0x5FE8] == bytes.fromhex("c247")
            and stock[0x6C86:0x6C88] == bytes.fromhex("c247"), "a5 must be overwritten on both paths")
    return {
        "direct_incoming_payload_offsets": incoming,
        "fallthrough_payload_offset": 0x5FCE,
        "checked_jump_table_entries": len(table_targets),
        "absolutely_encoded_pointers_to_dispatch": absolute_references,
    }


class Trace:
    def __init__(self):
        self.instructions = self.masked = self.longest_masked = self.consecutive_masked = 0
        self.minimum_sp = STACK
        self.normal_body = self.enable_dispatch = 0
        self.points = Counter()
        self.memory = []
        self.enabled_checks = []
        self.sample_reads = []
        self.event_slots = []


class Machine:
    def __init__(self, image, selectors, patched):
        self.uc = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
        for address, length in ((RAM, RAM_BYTES), (0x80020000, 0x40000), (STOP, 0x1000)):
            self.uc.mem_map(address, length)
        self.uc.mem_write(BASE, image)
        self.selectors = selectors
        self.enable_read = PATCH if patched else OLD_ENABLE_READ
        self.trace = Trace()
        self.uc.hook_add(UC_HOOK_CODE, self.code_hook)
        self.uc.hook_add(UC_HOOK_MEM_READ | UC_HOOK_MEM_WRITE, self.mem_hook)

    def code_hook(self, uc, address, size, data):
        trace = self.trace
        trace.instructions += 1
        trace.minimum_sp = min(trace.minimum_sp, uc.reg_read(UC_RISCV_REG_SP))
        if uc.reg_read(UC_RISCV_REG_MSTATUS) & 8:
            trace.consecutive_masked = 0
        else:
            trace.masked += 1
            trace.consecutive_masked += 1
            trace.longest_masked = max(trace.longest_masked, trace.consecutive_masked)
        offset = address - BASE
        if NORMAL <= offset < 0x6CD4:
            trace.normal_body += 1
        if PATCH <= offset < 0x5FE6:
            trace.enable_dispatch += 1
        point = MILESTONES.get(offset)
        if point:
            trace.points[point] += 1

    def mem_hook(self, uc, access, address, size, value, data):
        trace = self.trace
        offset = uc.reg_read(UC_RISCV_REG_PC) - BASE
        read = access == UC_MEM_READ
        if offset == DISPLACED_STACK_READ and read:
            # Removed read only fetches a caller-owned, initialized row offset.
            require(address == STACK - 128 + 4 and size == 4, "unexpected removed stack read")
            return
        if offset == self.enable_read and read:
            trace.enabled_checks.append(address)
        if offset in (0x6018, 0x5D2A) and read:
            trace.sample_reads.append(address)
        if offset == EVENT_WRITE and not read:
            trace.event_slots.append((address - RECORD - 9) // RECORD_BYTES)
        trace.memory.append((access, address, size, 0 if read else value))

    def put(self, address, value, size=1):
        self.uc.mem_write(address, value.to_bytes(size, "little"))

    def get(self, address, size):
        return int.from_bytes(self.uc.mem_read(address, size), "little")

    def call(self, offset):
        self.trace = Trace()
        for reg, val in ((UC_RISCV_REG_GP, GP), (UC_RISCV_REG_SP, STACK), (UC_RISCV_REG_RA, STOP),
                         (UC_RISCV_REG_MSTATUS, 8)):
            self.uc.reg_write(reg, val)
        try:
            self.uc.emu_start(BASE + offset, STOP, count=1_000_000)
        except UcError as error:
            raise RuntimeError(f"RV32 fault at {self.uc.reg_read(UC_RISCV_REG_PC):08x}") from error
        require(self.uc.reg_read(UC_RISCV_REG_PC) == STOP, "native function failed to return")
        require(self.uc.reg_read(UC_RISCV_REG_SP) == STACK, "unrestored native SP")
        return self.trace

    def input_registers(self):
        return [self.uc.reg_read(reg) for reg in REGISTER_IDS] + [self.uc.reg_read(UC_RISCV_REG_MSTATUS)]

    def sample(self, slot, raw):
        self.put(selector_address(self.selectors[slot]), raw, 2)

    def initialize(self, keys):
        for index, slot in enumerate(keys):
            record = RECORD + slot * RECORD_BYTES
            performance = PERFORMANCE + slot * PERFORMANCE_BYTES
            settings = ADVANCED + slot * ADVANCED_BYTES
            self.sample(slot, 26000)
            self.put(record, 1, 2)
            self.put(record + 4, 0x3E800000, 4)
            for offset in (0x18, 0x20):
                self.put(record + offset, 26000, 2)
            for offset in (0xC, 0x10):
                self.put(record + offset, 26000 * 8, 4)
            self.put(performance + 2, 4000, 2)
            self.put(performance + 4, 1000, 2)
            self.put(performance + 6, 16000, 2)
            self.put(performance + 8, 1)
            self.put(settings, 4 + index % 26, 2)
            self.put(settings + 0x12, 2000, 2)
            self.put(settings + 0x14, 2000, 2)
            self.put(settings + 0x16, 180, 2)
            self.put(settings + 0x18, 220, 2)
            self.put(settings + 0x1A, 4000, 2)
        for key, usage in ((16, 0x1A), (29, 4), (31, 7), (41, 0xE1)):
            self.put(ADVANCED + keys[key] * ADVANCED_BYTES, usage, 2)
        self.put(0x8D238, 29999, 4)
        self.put(0x8D230, 29999, 4)
        self.put(FLAGS, 8, 4)


def stats(values):
    ordered = sorted(values)
    def quantile(percent):
        return ordered[(len(ordered) * percent + 99) // 100 - 1]
    return {
        "minimum": ordered[0], "mean": round(statistics.mean(ordered), 2),
        "median": statistics.median(ordered), "p95": quantile(95), "p99": quantile(99),
        "maximum": ordered[-1],
    }


def summarize(rows):
    points = Counter()
    key_points = Counter()
    for row in rows:
        points.update(row["before"].points)
        key_points.update(row["key_points"])
    before, after = ([row[variant].instructions for row in rows] for variant in ("before", "after"))
    result = {
        "frames": len(rows), "before_instructions": stats(before), "after_instructions": stats(after),
        "saved_instructions": stats([old - new for old, new in zip(before, after)]),
        "max_interrupt_masked_instructions": max(row["after"].longest_masked for row in rows),
        "max_scanner_stack_bytes": STACK - min(row["after"].minimum_sp for row in rows),
        "normal_candidate_visits": points["normal_visit"],
        "alternate_candidate_visits": points["alternate_visit"],
        "before_scanner_data_accesses": sum(len(row["before"].memory) + row["before"].points["normal_visit"] for row in rows),
        "after_scanner_data_accesses": sum(len(row["after"].memory) for row in rows),
        "whole_normal_scans": points["full"], "partial_event_scans": points["event"],
        "valid_selectors": points["valid_selector"], "enabled_records": points["enabled"],
        "native_branches": dict(points),
        "native_key_branches": dict(key_points),
        "event_positions": sorted({slot for row in rows for slot in row["before"].event_slots}),
        "event_codes": sorted({event for row in rows for event in row["events"]}),
        "key_processor_instructions": stats([row["key_instructions"] for row in rows if row["key_instructions"]])
                                       if any(row["key_instructions"] for row in rows) else None,
        "peak_ledger_count": max(row["ledger_count"] for row in rows),
        "nonempty_boot_reports": sum(row["boot_nonempty"] for row in rows),
        "nonempty_nkro_reports": sum(row["nkro_nonempty"] for row in rows),
    }
    if points["normal_visit"]:
        result["before_native_enable_dispatch_instructions"] = stats(
            [row["before"].enable_dispatch for row in rows])
        result["after_native_enable_dispatch_instructions"] = stats(
            [row["after"].enable_dispatch for row in rows])
        result["instructions_executed_in_native_callees"] = stats(
            [row["before"].instructions - row["before"].normal_body for row in rows])
    return result


class Comparison:
    def __init__(self, stock, replacement):
        self.selectors = struct.unpack_from("<126H", stock, 0x1A638)
        layout = struct.unpack_from("<126H", stock, 0x1A734)
        self.keys = [slot for slot, code in enumerate(layout) if code >> 8]
        require(self.keys == [slot for slot, item in enumerate(self.selectors) if item >> 12 != 15],
                "physical layout disagrees with native selector table")
        require(len(self.keys) == 64 and len(set(self.selectors[slot] for slot in self.keys)) == 64,
                "unexpected number or sharing of factory physical selectors")
        require(all(self.selectors[slot] == 0xFFFF for slot in range(SLOTS) if slot not in self.keys),
                "hole is not the pinned invalid selector")
        self.images = (stock, replacement)
        self.frame_number = 0
        self.reset()

    def reset(self):
        self.before, self.after = (Machine(image, self.selectors, patched=bool(index))
                                   for index, image in enumerate(self.images))
        self.each(lambda machine: machine.initialize(self.keys))

    def each(self, function):
        for machine in (self.before, self.after):
            function(machine)

    def verify_pair(self, entry):
        old, new = self.before.call(entry), self.after.call(entry)
        require(old.points == new.points, f"native branch divergence on frame {self.frame_number}")
        require(old.memory == new.memory, f"ordered memory access divergence on frame {self.frame_number}")
        require(old.enabled_checks == new.enabled_checks and old.sample_reads == new.sample_reads
                and old.event_slots == new.event_slots, "native input order or access width changed")
        require(self.before.input_registers() == self.after.input_registers(),
                f"native return register divergence on frame {self.frame_number}")
        require(self.before.uc.mem_read(RAM, RAM_BYTES) == self.after.uc.mem_read(RAM, RAM_BYTES),
                f"full RAM image divergence on frame {self.frame_number}")
        require(old.masked == new.masked and old.longest_masked == new.longest_masked,
                "interrupt masking changed")
        require(old.minimum_sp == new.minimum_sp, "native stack depth changed")
        require(old.instructions - new.instructions == (5 * old.points["normal_visit"] - old.points["enabled"]),
                "unexpected instruction difference")
        return old, new

    def frame(self, entry=NORMAL):
        self.frame_number += 1
        self.each(lambda machine: machine.put(TICK, 30000 + 7 * self.frame_number, 4))
        before, after = self.verify_pair(entry)
        require(before.enabled_checks == [RECORD + slot * RECORD_BYTES for slot in range(len(before.enabled_checks))],
                "primary loop skipped, reordered or repeated a candidate position")
        events = [self.before.get(RECORD + slot * RECORD_BYTES + 9, 1) for slot in before.event_slots]
        keys = 0
        key_points = {}
        if self.before.get(FLAGS, 4) & 0x101:
            # Pinned native caller 0x6E14–0x6E20 tests these bits and clears bit 0.
            self.each(lambda machine: machine.put(FLAGS, machine.get(FLAGS, 4) & ~1, 4))
            key_trace = self.verify_pair(KEYS)[0]
            keys = key_trace.instructions
            key_points = key_trace.points
            self.verify_pair(COMPOSE)
        return dict(before=before, after=after, events=events, key_instructions=keys, key_points=key_points,
                    ledger_count=self.before.get(LEDGER_COUNT, 4),
                    boot_nonempty=bool(self.before.get(BOOT_REPORT, 8)),
                    nkro_nonempty=bool(self.before.get(NKRO_REPORT + 1, 16)))

    def sweep(self, raw_values, keys):
        rows = []
        for raw in raw_values:
            for index, key in enumerate(keys):
                sample = raw if index % 2 == 0 else max(raw - 450, 0)
                for machine in (self.before, self.after):
                    machine.sample(self.keys[key], sample)
            rows.append(self.frame())
        return rows

    def alternating(self, keys):
        rows = []
        pattern = ((26000, 26000), (11000, 26000), (11000, 11000), (26000, 11000),
                   (26000, 26000), (26000, 11000), (11000, 11000), (11000, 26000))
        for positions in pattern * 2:
            for key, raw in zip(keys, positions):
                for machine in (self.before, self.after):
                    machine.sample(self.keys[key], raw)
            rows.append(self.frame())
        return rows

    def set_socd(self, keys, strategies):
        self.each(lambda machine: machine.put(0x82BB4, 1))
        for member, key in enumerate(keys):
            partner = keys[1 - member]
            row, column = divmod(self.keys[partner], 21)
            base = ADVANCED + self.keys[key] * ADVANCED_BYTES
            self.each(lambda machine: (
                machine.put(base + 0x11, 6),
                machine.put(base + 0x1E, row),
                machine.put(base + 0x1F, column),
                machine.put(base + 0x20, (4, 7)[member], 2),
                machine.put(base + 0x22, (7, 4)[member], 2),
                machine.put(base + 0x26, strategies[member]),
            ))

    def cases(self, random_frames):
        h = {}
        h["idle"] = [self.frame() for _ in range(6)]
        require(all(row["before"].points["full"] == 1 for row in h["idle"]), "idle fixture is partial")
        self.reset()
        disable = self.keys[16]
        self.each(lambda machine: (machine.put(RECORD, 1, 2),
                                  machine.put(RECORD + disable * RECORD_BYTES, 0, 2),
                                  machine.sample(disable, 11000)))
        h["invalid_selector_and_disabled_physical"] = [self.frame() for _ in range(4)]
        require(all(row["before"].points["enabled"] == 64
                    and row["before"].points["valid_selector"] == 63
                    for row in h["invalid_selector_and_disabled_physical"]), "enabled hole fixture lacked coverage")
        self.reset()
        h["alternate_control"] = [self.frame(ALTERNATE) for _ in range(4)]
        wave = (26000, 25000, 24000, 22000, 18000, 12000, 11000, 12000, 18000,
                24000, 26000, 26200, 26000)
        self.reset()
        h["W_and_Shift_NKRO"] = self.sweep(wave * 3, (16, 41))
        self.reset()
        self.each(lambda machine: machine.put(0x8D2D4, 0x100, 4))
        h["W_and_Shift_boot"] = self.sweep(wave * 3, (16, 41))
        self.reset()
        for key in (29, 31):
            self.each(lambda machine: machine.put(ADVANCED + self.keys[key] * ADVANCED_BYTES + 0x10, 2))
        h["rapid_trigger_AD"] = self.sweep(wave * 4, (29, 31))
        self.reset()
        h["alternating_AD"] = self.alternating((29, 31))
        for label, strategies in (("last_override", (0, 0)), ("A_priority", (1, 2)),
                                  ("D_priority", (2, 1)), ("neutral", (3, 3))):
            self.reset()
            self.set_socd((29, 31), strategies)
            h["native_SOCD_" + label] = self.alternating((29, 31))
        self.reset()
        h["last_matrix_position"] = self.sweep(wave, (63,))
        self.reset()
        self.each(lambda machine: (machine.put(FLAGS, 0xC04, 4),
                                  machine.put(PERFORMANCE + self.keys[16] * PERFORMANCE_BYTES + 8, 0),
                                  machine.put(RECORD + self.keys[16] * RECORD_BYTES + 0x1E, 26000, 2)))
        h["calibration"] = self.sweep(wave, (16, 29, 31, 41))
        self.reset()
        h["dense_rollover"] = self.sweep(wave * 2, tuple(range(14, 38)))
        self.reset()
        rng = random.Random(0xAE64147)
        h["randomized_settings_and_sensor_history"] = []
        for frame_index in range(random_frames):
            raw = [(slot, rng.choice((10000, 12000, 16000, 20000, 24000, 25850, 26000, 26200)))
                   for slot in rng.sample(self.keys, 11)]
            settings = [(slot, rng.choice((0, 1, 2)), rng.randrange(1000, 3601),
                         rng.randrange(25, 501), rng.randrange(25, 501))
                        for slot in rng.sample(self.keys, 5)]
            def inputs(machine):
                for slot, sample in raw:
                    machine.sample(slot, sample)
                if frame_index % 7 == 0:
                    for slot, mode, limit, press, release in settings:
                        base = ADVANCED + slot * ADVANCED_BYTES
                        machine.put(base + 0x10, mode)
                        machine.put(base + 0x12, limit, 2)
                        machine.put(base + 0x16, press, 2)
                        machine.put(base + 0x18, release, 2)
                if frame_index % 30 == 0:
                    machine.put(0x8D2D4, (frame_index // 30 & 1) * 0x100, 4)
            self.each(inputs)
            h["randomized_settings_and_sensor_history"].append(self.frame())
        result = {label: summarize(rows) for label, rows in h.items() if rows}
        require(all(case["native_key_branches"].get("native_socd", 0) > 0
                    for label, case in result.items() if label.startswith("native_SOCD_")),
                "native SOCD handler was not exercised")
        require(result["W_and_Shift_NKRO"]["nonempty_nkro_reports"] > 0, "NKRO reports never exercised")
        require(result["W_and_Shift_boot"]["nonempty_boot_reports"] > 0, "boot reports never exercised")
        require(result["rapid_trigger_AD"]["native_branches"].get("rapid_trigger_history", 0) > 0,
                "RT state path not reached")
        require(result["calibration"]["native_branches"].get("calibration_filter", 0) > 0, "calibration mode not reached")
        require(result["calibration"]["native_branches"].get("calibration_update", 0) > 0,
                "calibration state write not reached")
        return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("factory", type=Path)
    parser.add_argument("--candidate", type=Path, help="Independently verify the scanner slice in the actual packaged image")
    parser.add_argument("--baseline", type=Path, help="Independently verify the old scanner in the archived v0.14.6 image")
    parser.add_argument("--random-frames", type=int, default=192)
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    original = args.factory.read_bytes()
    require(hashlib.sha256(original).hexdigest() == STOCK_SHA256, "unexpected factory image")
    stock = original[4096:]
    require(stock[PATCH:PATCH + len(BEFORE)] == BEFORE, "stock dispatch bytes differ")
    require(stock[0x6E08:0x6E0C] == bytes.fromhex("eff06f8c"), "factory scanner call-site bytes differ")
    replacement = stock[:PATCH] + AFTER + stock[PATCH + len(BEFORE):]
    references = {}
    for path, label, expected in ((args.candidate, "candidate", replacement), (args.baseline, "baseline", stock)):
        if path:
            packaged = path.read_bytes()
            require(packaged[4096 + ALTERNATE:4096 + 0x6CD4] == expected[ALTERNATE:0x6CD4],
                    f"{label} scanner bytes differ from replay")
            require(packaged[4096 + 0x1A638:4096 + 0x1A830] == stock[0x1A638:0x1A830],
                    f"{label} physical layout or selector table differs")
            references[label] = hashlib.sha256(packaged).hexdigest()
    audit = code_audit(stock)
    experiment = Comparison(stock, replacement)
    report = {
        "stock_sha256": STOCK_SHA256, "compared_release_images": references,
        "stock_payload_patch_offset": hex(PATCH), "before": BEFORE.hex(), "after": AFTER.hex(),
        "static_control_flow": audit, "total_frames": 0,
        "model": "Unicorn RV32IMAC, exact native scanner and report machine code, synthetic filtered samples, no hardware",
        "cases": experiment.cases(args.random_frames),
    }
    report["total_frames"] = experiment.frame_number
    text = json.dumps(report, indent=2)
    if args.report:
        args.report.write_text(text + "\n", encoding="utf-8")
    else:
        print(text)


if __name__ == "__main__":
    main()
