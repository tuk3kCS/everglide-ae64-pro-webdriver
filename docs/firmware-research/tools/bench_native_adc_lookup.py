"""Differential replay of the pinned native exceptional ADC sensor lookup."""
import argparse
import hashlib
import json
from pathlib import Path
import statistics
import struct

from unicorn import Uc, UC_ARCH_RISCV, UC_HOOK_CODE, UC_HOOK_MEM_WRITE, UC_MODE_RISCV32
from unicorn import riscv_const as rv

APP = 0x80021000
ENTRY, GUARD, MATCH, LOOP_END, RETURN = 0x80026D7A, 0x80026B9C, 0x80026DDE, 0x80026E60, 0x8005F000
ADVANCED, FOLLOW_UP = 0x80026B28, 0x8002C740
SELECTORS, RECORDS, SETTINGS, FILTER = 0x8003B638, 0x82BB8, 0x84F28, 0x8199C
CALLEE = (rv.UC_RISCV_REG_SP, rv.UC_RISCV_REG_GP, rv.UC_RISCV_REG_TP,
          *(getattr(rv, f"UC_RISCV_REG_S{i}") for i in range(12)))
BASELINE = "ce0da1ecf5e32da4e7d0161e8d43f8340e79acdb48019c2f0b9f56152a5dcbb7"


V016 = "6f1e2224f4616eb6e314b4ec18950fbf6e7fc37d6095829606268fb1a1f9b1da"


class Fixture:
    def __init__(self, image, symbol=None, guard_symbol=None):
        self.machine = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
        self.machine.mem_map(APP & ~0xfff, 0x40000)
        self.machine.mem_write(APP, image[4096:])
        self.machine.mem_map(0x80000, 0x16000)
        self.lookup = None if symbol is None else (symbol["address"], symbol["address"] + symbol["bytes"])
        self.guard_address = guard_symbol["address"] if guard_symbol else None
        self.selectors = bytes(self.machine.mem_read(SELECTORS, 252))
        self.machine.hook_add(UC_HOOK_CODE, self.on_code)
        self.machine.hook_add(UC_HOOK_MEM_WRITE, self.on_write)

    def on_code(self, m, address, size, _):
        self.count += 1
        if (0x80026D8A <= address < MATCH or LOOP_END <= address < 0x80026E74
                or self.lookup and self.lookup[0] <= address < self.lookup[1]):
            self.search += 1
        if address == 0x80026DB8:
            self.visits += 1
        if address == GUARD:
            value = self.guards[len(self.tested_guards)]
            self.tested_guards.append(value)
            if not value:
                return
            m.reg_write(rv.UC_RISCV_REG_A0, value)
        elif address in (ADVANCED, FOLLOW_UP, self.guard_address):
            if address == ADVANCED:
                self.calls.append(("advanced", *(m.reg_read(r) for r in
                    (rv.UC_RISCV_REG_A0, rv.UC_RISCV_REG_A1, rv.UC_RISCV_REG_A2))))
            else:
                self.calls.append(("follow-up",))
        else:
            return
        m.reg_write(rv.UC_RISCV_REG_PC, m.reg_read(rv.UC_RISCV_REG_RA))

    def on_write(self, _machine, _access, address, size, value, _):
        if RECORDS <= address < RECORDS + 126 * 72:
            self.writes.append((address, size, value))

    def run(self, coords, reference, sample, enabled, guards=(0, 0), selector_swap=None):
        m = self.machine
        bank, mux, channel, _ = coords
        index = bank * 32 + mux * 4 + channel
        selectors = bytearray(self.selectors)
        if selector_swap:
            left, right = selector_swap
            a, b = 2 * left, 2 * right
            selectors[a:a+2], selectors[b:b+2] = selectors[b:b+2], selectors[a:a+2]
        m.mem_write(SELECTORS, bytes(selectors))
        scene = bytearray(126 * 72)
        selector = bank << 12 | mux << 8 | channel
        matched = None
        for i, (entry,) in enumerate(struct.iter_unpack("<H", selectors)):
            # Invalid parameter values must never be truncated and aliased.
            if (entry >> 12, entry >> 8 & 15, entry & 255) == (bank, mux, channel):
                if matched is None:
                    matched = i
                struct.pack_into("<H", scene, 72 * i + 32, reference)
            struct.pack_into("<I", scene, 72 * i, int(i not in enabled))
        m.mem_write(RECORDS, bytes(scene))
        if 0 <= index < 512:
            m.mem_write(FILTER + 2 * index, struct.pack("<H", sample))
        for i, reg in enumerate(CALLEE):
            m.reg_write(reg, 0x94FF0 if reg == rv.UC_RISCV_REG_SP else 0x33500 + i * 0x101)
        initial = tuple(m.reg_read(r) for r in CALLEE)
        m.reg_write(rv.UC_RISCV_REG_RA, RETURN)
        for reg, value in zip((rv.UC_RISCV_REG_A0, rv.UC_RISCV_REG_A1, rv.UC_RISCV_REG_A2, rv.UC_RISCV_REG_A3), coords):
            m.reg_write(reg, value & 0xffffffff)
        self.search = self.count = self.visits = 0
        self.calls, self.writes, self.tested_guards = [], [], []
        self.guards = guards
        m.emu_start(ENTRY, RETURN, count=10000)
        assert m.reg_read(rv.UC_RISCV_REG_PC) == RETURN
        assert initial == tuple(m.reg_read(r) for r in CALLEE)
        assert m.reg_read(rv.UC_RISCV_REG_RA) == RETURN
        if self.calls:
            expected_event = 1 if coords[-1] else 11
            assert matched is not None and matched not in enabled
            row, column = divmod(matched, 21)
            assert self.calls == [("advanced", RECORDS + matched * 72, SETTINGS + matched * 46,
                                   (row + 1) * (column + 1)), ("follow-up",)]
            assert self.writes == [(RECORDS + matched * 72 + 9, 1, expected_event)]
        else:
            assert not self.writes
        return ((self.calls, self.writes, self.tested_guards, m.reg_read(rv.UC_RISCV_REG_A0),
                 bytes(m.mem_read(RECORDS, len(scene)))), (self.search, self.count, self.visits))


def summary(costs):
    return {label: {"min": min(values), "median": statistics.median(values), "max": max(values),
                    "mean": round(statistics.mean(values), 2)}
            for label, values in zip(("search", "complete", "visited_records"), zip(*costs))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--report", type=Path)
    parser.add_argument("--baseline-manifest", type=Path)
    args = parser.parse_args()
    original, candidate = args.baseline.read_bytes(), args.candidate.read_bytes()
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    sha = lambda data: hashlib.sha256(data).hexdigest()
    baseline_sha=sha(original)
    assert sha(candidate) == manifest["image_sha256"]
    symbols = manifest["symbols"]
    if args.baseline_manifest:
        control=json.loads(args.baseline_manifest.read_text(encoding="utf-8"))
        assert baseline_sha == V016 == control["image_sha256"]
        control_symbols=control["symbols"]
        stock=Fixture(original, control_symbols["board_adc_lookup"], control_symbols["board_adc_report_consumer"])
    else:
        assert baseline_sha == BASELINE
        stock=Fixture(original)
    optimized = Fixture(candidate, symbols["board_adc_lookup"], symbols.get("board_adc_report_consumer"))
    cases = {}
    def compare(group, coords, reference, sample, disabled=(), guards=(0, 0), selector_swap=None):
        before, cost_before = stock.run(coords, reference, sample, disabled, guards, selector_swap)
        after, cost_after = optimized.run(coords, reference, sample, disabled, guards, selector_swap)
        assert before == after, (group, coords, reference, sample, disabled, guards, selector_swap, before[:4], after[:4])
        cases.setdefault(group, ([], []))[0].append(cost_before)
        cases[group][1].append(cost_after)
        return before

    for i in range(64):
        bank, remainder = divmod(i, 32)
        mux, channel = divmod(remainder, 4)
        code = bank << 12 | mux << 8 | channel
        slot = list(struct.unpack("<126H", stock.selectors)).index(code)
        for direction in (0, 1):
            coords = bank, mux, channel, direction
            assert compare("enabled sensor at reference limit", coords, 400, 2000)[0]
            assert not compare("enabled sensor above reference limit", coords, 400, 2001)[0]
            assert not compare("disabled mapped sensor", coords, 0, 0, (slot,))[0]
            assert not compare("first guard", coords, 0, 0, guards=(1, 0))[0]
            assert not compare("second guard", coords, 0, 0, guards=(0, 1))[0]
            assert compare("factory selector mismatch fallback", coords, 65535, 65535,
                           selector_swap=(slot, 0))[0]
    # 0xFFFF is genuinely selectable by an unusual native caller when an
    # invalid slot is artificially enabled. The original search must survive.
    for coords in ((2, 0, 0, 1), (0, 8, 0, 0), (0, 0, 4, 1),
                   (15, 15, 255, 0), (-1, 0, 0, 1), (0, 0, 65536, 0)):
        compare("invalid coordinates retain stock search", coords, 200, 1200)
    report = {"baseline_sha256": baseline_sha, "candidate_sha256": sha(candidate),
              "comparisons": sum(len(v[0]) for v in cases.values()),
              "model": "Linked RV32 through native lookup, event publication and ABI return. Advanced and report service observed at call entries.",
              "groups": {key: {"cases": len(before), "baseline": summary(before), "candidate": summary(after)}
                         for key, (before, after) in cases.items()}}
    out = json.dumps(report, indent=2) + "\n"
    if args.report:
        args.report.write_text(out, encoding="utf-8")
    print(f"PASS: {report['comparisons']} linked ADC lookup comparisons.")


if __name__ == "__main__":
    main()
