"""Offline XS117 scanner replay. Requires unicorn==2.1.4. No USB or firmware writes."""
import argparse
import csv
import hashlib
import json
import math
from pathlib import Path
import struct
import subprocess

from unicorn import Uc, UC_ARCH_RISCV, UC_MODE_RISCV32
from unicorn import riscv_const as rv

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
IMAGES = {
    "XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin": "3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d",
    "XS117_C048P010_AE64Pro_App_v0.1.3.0_20261209a.bin": "f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81",
    "custom/v020/AE64-Pro-v0.20.candidate": "e9bc385d1447895d4f9c112924dc146c2b0f087a86e6d31c654011dbefb5fda9",
    "custom/v020/AE64-Pro-v0.20-non-SOCDv2.candidate": "9f6a25206fb7b61efd72ede300f87ac9cb7ba63a48219989b121351eb07ee25a",
}
SP, PERF, LIVE = 0x99000, 0x90000, 0x90100
TOP, SPAN = 32000, 16384


def exercise_writer(cpu, old, triples):
    # Enter after the tuning writes, at the load of request bytes 20-23.
    start = 0x8002dc4a if old else 0x8002f502
    record = 0x865cc if old else 0x870e4
    runtime = 0x82bb8 if old else 0x836d0
    controls = [(4095, 3500, 20000), (4096, 999, 4096), (4096, 5001, 4096),
                (4096, 1000, 4095), (4096, 1000, 4096), (65535, 5000, 65535)]
    for axis, travel, coefficient in [*triples, *controls]:
        accepted = axis >= 4096 and 1000 <= travel <= 5000 and coefficient >= 4096
        for initial_id in [axis, 5000 if axis != 5000 else 5001]:
            before = struct.pack("<HHHHBB", initial_id, 3000, 4500, 7777, 1, 0)
            cpu.mem_write(record, before)
            cpu.mem_write(runtime + 4, bytes(4))
            cpu.mem_write(PERF + 21, struct.pack("<HHH", axis, travel, coefficient))
            for reg, value in [(rv.UC_RISCV_REG_A4, PERF), (rv.UC_RISCV_REG_A0, 0),
                               (rv.UC_RISCV_REG_A3, 0x8d000 if old else 0x8e000),
                               (rv.UC_RISCV_REG_A6, 0), (rv.UC_RISCV_REG_S1, 0), (rv.UC_RISCV_REG_S2, 0)]:
                cpu.reg_write(reg, value)
            cpu.emu_start(start, start + 0x118, count=10000)
            assert cpu.reg_read(rv.UC_RISCV_REG_PC) == start + 0x118
            expected = struct.pack("<HHHHBB", axis, travel, coefficient, 7777, initial_id == axis, 0)
            assert bytes(cpu.mem_read(record, 10)) == (expected if accepted else before), (axis, travel, coefficient)
            if accepted:
                scale, = struct.unpack("<f", cpu.mem_read(runtime + 4, 4))
                assert abs(scale - (1 - math.sqrt(coefficient / (65535 + coefficient)))) < 1e-6, (axis, scale)
    print(2 * (len(triples) + len(controls)), "writer cases")


def replay(name, triples):
    image = (ROOT / "firmware" / name).read_bytes()
    assert hashlib.sha256(image).hexdigest() == IMAGES[name]
    cpu = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
    cpu.mem_map(0x80000, 0x1a000)
    cpu.mem_map(0x80020000, 0x40000)
    cpu.mem_write(0x80021000, image[4096:])
    cpu.reg_write(rv.UC_RISCV_REG_SP, SP)
    cpu.reg_write(rv.UC_RISCV_REG_GP, 0x80b00)
    old = "v0.1.0.0" in name
    exercise_writer(cpu, old, triples)
    if old:
        start, end = 0x800272ae, 0x800273d8
        record, runtime, result = rv.UC_RISCV_REG_S9, rv.UC_RISCV_REG_S11, rv.UC_RISCV_REG_S5
        cpu.mem_write(SP + 0x24, struct.pack("<I", 0x3e95f5ae))
    else:
        start, end = 0x80028144, 0x80028278
        record, runtime, result = rv.UC_RISCV_REG_S8, rv.UC_RISCV_REG_S10, rv.UC_RISCV_REG_S6
    cpu.reg_write(record, PERF)
    cpu.reg_write(runtime, LIVE)
    cpu.mem_write(LIVE + 0x20, struct.pack("<H", TOP))
    all_results = []
    for axis, travel, coefficient in triples:
        cpu.mem_write(PERF, struct.pack("<HHHHBB", axis, travel, coefficient, TOP - SPAN, 1, 0))
        cpu.mem_write(LIVE + 4, bytes(4))  # force scale rebuild on the first interior sample
        if old:
            cpu.reg_write(rv.UC_RISCV_REG_S7, travel)
        else:
            cpu.mem_write(SP + 12, struct.pack("<I", travel))
        samples = []
        for drop in [1, *range(128, SPAN, 128), SPAN-1, SPAN]:
            cpu.reg_write(rv.UC_RISCV_REG_S3, TOP - drop)
            cpu.emu_start(start, end, count=10000)
            assert cpu.reg_read(rv.UC_RISCV_REG_PC) == end, (name, axis, drop)
            value = cpu.reg_read(result)
            q = (drop << 16) // SPAN
            normalized = (1 - math.sqrt(coefficient / (coefficient + q))) / (1 - math.sqrt(coefficient / (coefficient + 65535)))
            assert 0 <= value <= travel and abs(value - int(travel * normalized)) <= 1, (name, axis, drop, value)
            assert not samples or samples[-1] <= value
            samples.append(value)
        assert samples[-1] == travel
        all_results.extend(samples)
    print(name, len(all_results), "samples")
    return all_results


def main():
    if not __debug__:
        raise RuntimeError("Run with Python assertions enabled")
    with (HERE / "xsyd-switch-curves.csv").open(encoding="utf-8-sig", newline="") as source:
        fixture = list(csv.DictReader(source))
    rows = [[int(row[field]) for field in ("id", "travel_um", "coefficient")] for row in fixture]
    assert len(rows) == len({k for k, _, _ in rows}) == 422
    assert all(4096 <= k <= 65535 and 1000 <= m <= 5000 and 4096 <= c <= 65535 for k, m, c in rows)
    folder = ROOT / "assets/hall-effect-switches"
    local = json.loads((folder / "catalog.json").read_bytes())["switches"]
    reference = json.loads((folder / "compatibility.json").read_bytes())["profiles"]
    assert {k: m for k, m, c in rows} == {e["id"]: e["travelUm"] for e in reference}
    known = {r["axisV2Id"]: (r["axisRangeMax"], r["axisCoefficient"]) for r in local}
    assert all([k, *pair] in rows for k, pair in known.items())
    for entry, (axis, limit, coefficient) in zip(fixture, rows):
        matches = [str(k) for k, pair in known.items() if pair == (limit, coefficient)]
        assert entry["identical_local_curve_ids"] == " / ".join(matches)
        assert (entry["in_local_catalog"] == "yes") == (axis in known)
    extra = [(m, c) for k, m, c in rows if k not in known]
    print("Additional records", len(extra), "distinct pairs", len(set(extra)),
          "matching local pairs", sum(pair in known.values() for pair in extra))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--assignments", action="store_true",
                        help="Replay selectable Web Driver triples instead of the raw manufacturer list")
    if parser.parse_args().assignments:
        rows = json.loads(subprocess.check_output(
            ["node", "tests/switch-extension-tests.cjs", "--json"], cwd=ROOT))
        assert len(rows) == len(set(map(tuple, rows))) == 397
        assert all(4096 <= k <= 65535 and 1000 <= m <= 5000 and 4096 <= c <= 65535 for k, m, c in rows)
        print("Selectable combinations", len(rows))
    baseline = None
    for name in IMAGES:
        results = replay(name, rows)
        if baseline is not None:
            assert baseline == results, name
        baseline = results


if __name__ == "__main__":
    main()
