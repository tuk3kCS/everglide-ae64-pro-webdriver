"""Run linked endgame Hall mathematics against the pinned v0.16 RV32 oracle.

Requires Capstone 5.0.7 and Unicorn 2.1.4. Instruction counts are modeled work.
"""
import argparse
import json
import math
import random
import struct
import zlib
from collections import Counter, defaultdict
from pathlib import Path

from unicorn import UC_ARCH_RISCV, UC_HOOK_CODE, UC_MODE_RISCV32, Uc
from unicorn.riscv_const import (UC_RISCV_REG_A0, UC_RISCV_REG_A1, UC_RISCV_REG_GP,
                                UC_RISCV_REG_MSTATUS, UC_RISCV_REG_PC, UC_RISCV_REG_RA,
                                UC_RISCV_REG_S5, UC_RISCV_REG_S7, UC_RISCV_REG_SP)

import bench_native_math_rv32 as old_math
import bench_native_scanner_rv32 as scanner
from bench_native_math_rv32 import read_container, require, sha, signed

V016_SHA = "6f1e2224f4616eb6e314b4ec18950fbf6e7fc37d6095829606268fb1a1f9b1da"
START, CUTOFF, REJECT = 0x80027332, 0x800273D8, 0x8002767C
REBUILD_START, REBUILD_END = 0x800272EE, 0x8002732E
Q16_START, Q16_END = 0x80027340, 0x80027356
CLAMP_SITE = 0x800273C8
ERRNO_POINTER, FIXTURE_ERRNO = 0x80594, 0x98000
ABI_REG_NUMBERS = (1, 2, 3, 4, 8, 9, *range(18, 28))
BIT_LENGTH_ADDR = 0x80038858
OLD_BY_NAME = {
    "u17_to_binary32": 0x80024998,
    "i16_to_binary32": 0x800248E2,
    "binary32_divide": 0x80023F10,
    "binary32_sqrt": 0x80035B1A,
    "one_minus": 0x800244D6,
    "binary32_multiply": 0x8002429C,
    "travel_clamp": 0x80024998,
}
CALLS = {
    0x800272F6: "u17_to_binary32",
    0x80027304: "u17_to_binary32",
    0x8002733A: "u17_to_binary32",
    0x80027356: "u17_to_binary32",
    0x8002737E: "i16_to_binary32",
    0x8002730C: "binary32_divide",
    0x8002735E: "binary32_divide",
    0x80027376: "binary32_divide",
    0x80027310: "binary32_sqrt",
    0x80027362: "binary32_sqrt",
    0x8002731E: "one_minus",
    0x80027370: "one_minus",
    0x80027386: "binary32_multiply",
    CLAMP_SITE: "travel_clamp",
}
SIGNATURES = {
    0x800272F6: "efd02fea", 0x80027304: "efd04fe9", 0x8002733A: "efd0efe5", 0x80027356: "efd02fe4",
    0x8002737E: "efd04fd6", 0x8002730C: "efc05fc0", 0x8002735E: "efc03fbb", 0x80027376: "efc0bfb9",
    0x80027310: "efe0b000", 0x80027362: "efe0807b", 0x8002731E: "efd08f9b", 0x80027370: "efd06f96",
    0x80027386: "efc07ff1", CLAMP_SITE: "efd00fdd",
}
RETURNS = {address + 4: address for address in CALLS if address != CLAMP_SITE}
UNARY = {"u17_to_binary32", "i16_to_binary32", "binary32_sqrt"}
SPECIALS = (0, 0x80000000, 1, 0x80000001, 0x007FFFFF, 0x00800000,
            0x7F7FFFFF, 0xFF7FFFFF, 0x7F800000, 0xFF800000,
            0x7F800001, 0x7FC00000, 0xFFC00000, 0xFFFFFFFF)
EDGES = (0, 1, 2, 0x1FFFFF, 0x3FFFFF, 0x400000, 0x400001, 0x7FFFFE, 0x7FFFFF)


def decode_jal(data, address, rd):
    word, = struct.unpack_from("<I", data, address-scanner.BASE)
    require(word & 0xFFF == rd << 7 | 0x6F, f"bad JAL form at {address:#x}")
    displacement = ((word >> 31) << 20 | ((word >> 12) & 255) << 12
                    | ((word >> 20) & 1) << 11 | ((word >> 21) & 1023) << 1)
    return address + signed(displacement, 21)


def absolute_bytes(image, address, size):
    offset = address-scanner.BASE
    return image[offset:offset+size]


def linked_audit(factory, baseline, candidate, symbols, baseline_symbols):
    table = bytes(number.bit_length() for number in range(256))
    require(absolute_bytes(factory, BIT_LENGTH_ADDR, 256) == table, "factory normalization table bytes")
    require(absolute_bytes(candidate, BIT_LENGTH_ADDR, 256) == table, "candidate normalization table bytes")
    seeds = struct.pack("<12H", *(math.isqrt((bucket+1)*(1 << 28)-1) for bucket in range(4, 16)))
    require(candidate.count(seeds) == 1, "linked square-root seed table differs from exact upper bounds")
    evidence = []
    for address, operation in CALLS.items():
        before = absolute_bytes(baseline, address, 4)
        require(before == absolute_bytes(factory, address, 4) == bytes.fromhex(SIGNATURES[address]),
                f"unexpected stock call bytes at {address:#x}")
        require(decode_jal(baseline, address, 1) == OLD_BY_NAME[operation], "stock call target mismatch")
        target = decode_jal(candidate, address, 1)
        symbol = symbols["endgame_" + operation]
        require(target == symbol["address"] and 0x8003D000 <= target < 0x80060000,
                "candidate call does not target linked math function")
        evidence.append({"address": hex(address), "target": hex(target),
                         "native_bytes": before.hex(), "patch": absolute_bytes(candidate, address, 4).hex()})

    # In the math comparison only the intentional calls may change in the
    # calibrated scanner range. The old guard may relocate without changing.
    start, end = 0x800272BC, 0x80027470
    expected = bytearray(absolute_bytes(baseline, start, end-start))
    for address in (*CALLS, old_math.MATH_SITE):
        expected[address-start:address-start+4] = absolute_bytes(candidate, address, 4)
    require(expected == absolute_bytes(candidate, start, end-start), "unexpected calibrated scanner byte change")
    for payload, table_symbols in ((baseline, baseline_symbols), (candidate, symbols)):
        guard = decode_jal(payload, old_math.MATH_SITE, 0)
        require(guard == table_symbols["scanner_math_positive_guard"]["address"], "old guard target changed")
    alternate_start, alternate_end = 0x80026CA2, 0x80026D7A
    require(absolute_bytes(baseline, alternate_start, alternate_end-alternate_start) ==
            absolute_bytes(candidate, alternate_start, alternate_end-alternate_start),
            "alternate scanner changed outside the mathematical feature")
    return evidence, scanner.BASE + candidate.index(seeds)


class DirectOracle:
    def __init__(self, image, trace=False):
        self.uc = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
        for address, length in ((scanner.RAM, scanner.RAM_BYTES), (0x80020000, 0x40000), (scanner.STOP, 0x1000)):
            self.uc.mem_map(address, length)
        self.uc.mem_write(scanner.BASE, image)
        self.uc.mem_write(ERRNO_POINTER, struct.pack("<I", FIXTURE_ERRNO))
        self.uc.reg_write(UC_RISCV_REG_GP, scanner.GP)
        self.uc.reg_write(UC_RISCV_REG_SP, scanner.STACK)
        self.uc.reg_write(UC_RISCV_REG_RA, scanner.STOP)
        self.uc.reg_write(UC_RISCV_REG_MSTATUS, 8)
        self.cost = 0
        if trace:
            self.uc.hook_add(UC_HOOK_CODE, self._count)

    def _count(self, *_):
        self.cost += 1

    def call(self, address, a, b=0):
        self.cost = 0
        self.uc.reg_write(UC_RISCV_REG_A0, a)
        self.uc.reg_write(UC_RISCV_REG_A1, b)
        self.uc.emu_start(address, scanner.STOP, count=10000)
        return self.uc.reg_read(UC_RISCV_REG_A0)

    def errno(self):
        return struct.unpack("<I", self.uc.mem_read(FIXTURE_ERRNO, 4))[0]


def f32_integer(n):
    return struct.unpack("<I", struct.pack("<f", n))[0]


def exact_hall_root(bits):
    exponent = (bits >> 23) - 127
    mantissa = (bits & 0x7fffff) | 0x800000
    radicand = mantissa << (23 + (exponent & 1))
    q = math.isqrt(radicand)
    return ((126 + (exponent >> 1)) << 23) + q + (radicand - q*q > q)


def direct_arithmetic(baseline, image, symbols, arithmetic_samples):
    baseline_oracle, candidate_oracle = DirectOracle(baseline), DirectOracle(image)
    measured_baseline, measured_candidate = DirectOracle(baseline, True), DirectOracle(image, True)
    rng = random.Random(0xAE6417)
    totals = Counter()
    measurements = defaultdict(lambda: [[], []])

    def compare(name, a, b=0, *, expected=None, record=None):
        left, right = ((measured_baseline, measured_candidate) if record else (baseline_oracle, candidate_oracle))
        old = left.call(OLD_BY_NAME[name], a, b)
        new = right.call(symbols["endgame_" + name]["address"], a, b)
        require(old == new and (expected is None or new == expected),
                f"{name} mismatch ({a:#x}, {b:#x}): {old:#x} != {new:#x}, expected {expected}")
        totals[name] += 1
        if name == "binary32_sqrt" and not 0x37800000 <= a <= 0x3F800000:
            require(left.errno() == right.errno(), "native square-root errno changed")
        if record:
            measurements[record][0].append(left.cost)
            measurements[record][1].append(right.cost)
            for oracle in (left, right):
                require(oracle.uc.reg_read(UC_RISCV_REG_PC) == scanner.STOP and
                        oracle.uc.reg_read(UC_RISCV_REG_SP) == scanner.STACK and
                        oracle.uc.reg_read(UC_RISCV_REG_MSTATUS) & 8,
                        f"{name} did not preserve the direct-call boundary")
        return new

    for value in range(1 << 17):
        compare("u17_to_binary32", value, expected=f32_integer(value),
                record="unsigned_integer" if value % 257 == 0 else None)
    for value in range(1 << 16):
        compare("i16_to_binary32", value, expected=f32_integer(value),
                record="signed_nonnegative_integer" if value % 257 == 0 else None)
    for value in (1 << 16, 1 << 17, 0xFFFFFF, 0x1000001, 0x7FFFFFFF, 0x80000000, 0xFFFFFFFF):
        compare("u17_to_binary32", value, record="unsigned_integer_checked_or_fallback")
        compare("i16_to_binary32", value, record="signed_integer_fallback")

    for exponent in range(256):
        for mantissa in EDGES:
            raw = exponent << 23 | mantissa
            compare("binary32_sqrt", raw)
            compare("binary32_sqrt", raw | 0x80000000)
            compare("one_minus", 0x3F800000, raw)
            compare("one_minus", 0x3F800000, raw | 0x80000000)
            for operand in (0x00800000, 0x3F7FFFFF, 0x3F800001, 0x7F7FFFFF):
                compare("binary32_divide", raw, operand)
                compare("binary32_divide", operand, raw)
                compare("binary32_multiply", raw, operand)
                compare("binary32_multiply", operand, raw)
    for a in SPECIALS:
        compare("binary32_sqrt", a, record="sqrt_fallback")
        for b in SPECIALS:
            compare("one_minus", a, b, record="subtract_checked_or_fallback")
            compare("binary32_divide", a, b, record="divide_fallback")
            compare("binary32_multiply", a, b, record="multiply_fallback")

    for h in range(32768, 65536):
        # Select bins on both sides of every upper-root integer boundary
        # and around the half-ULP threshold of a 24-bit rounded root.
        parity = int(h >= 46341)
        exponent = 125 + parity
        for root in ((h << 8) - 1, (h << 8), (h << 8) + 127):
            boundary = (root*root+root+1) >> (23+parity)
            for mantissa in (boundary, boundary+1):
                if 0x800000 <= mantissa <= 0xffffff:
                    a = exponent << 23 | (mantissa & 0x7fffff)
                    compare("binary32_sqrt", a, expected=exact_hall_root(a))
    for denominator in range(0x800001, 0x800101, 2):
        inverse = pow(1 << 23, -1, denominator)
        for remainder in (0, 1, denominator//2, denominator//2+1, denominator-1):
            numerator = denominator + (remainder * inverse) % denominator
            if numerator < 1 << 24:
                compare("binary32_divide", 0x3F800000 + numerator - (1 << 23),
                        0x3F800000 + denominator - (1 << 23))
    for a in (0x3F800001, 0x3F800003, 0x3F85F001, 0x3F9FFFFD):
        for b in (0x3F9FFFFF, 0x3FA00000, 0x3FA00001, 0x3FBFFFFF, 0x3FC00000, 0x3FC00001):
            compare("binary32_multiply", a, b)

    # Full calibrated-input distribution. The two division operations, square
    # root, subtraction and product run in both actual RV32 images. In addition
    # to raw positive finite ranges, test reachable halfword combinations
    # coefficient, ratio input, stored scale exponent and travel maximum.
    for index in range(arithmetic_samples):
        measure = index < 2048
        coefficient = rng.randrange(1, 65536)
        q16 = rng.randrange(1, 65536)
        c, cq = f32_integer(coefficient), f32_integer(coefficient+q16)
        ratio = compare("binary32_divide", c, cq, record="bounded_divide" if measure else None)
        root = compare("binary32_sqrt", ratio, expected=exact_hall_root(ratio), record="bounded_sqrt" if measure else None)
        difference = compare("one_minus", 0x3F800000, root, record="bounded_one_minus" if measure else None)
        scale = rng.randrange(0x3C000000, 0x3F800001)
        quotient = compare("binary32_divide", difference, scale, record="bounded_divide" if measure else None)
        compare("binary32_multiply", quotient, f32_integer(rng.randrange(1, 65536)),
                record="bounded_multiply" if measure else None)
    return {
        "pipeline_inputs": arithmetic_samples, "linked_helper_comparisons": dict(totals),
        "total_linked_helper_comparisons": sum(totals.values()),
        "direct_instruction_counts": {
            key: {"samples": len(values[0]), "before": scanner.stats(values[0]), "after": scanner.stats(values[1])}
            for key, values in sorted(measurements.items())
        },
    }


def clamp_edges(baseline, candidate):
    oracle = (DirectOracle(baseline, True), DirectOracle(candidate, True))
    edges = [i << 23 | bits for i in range(255) for bits in EDGES if i or bits]
    for limit in (1, 100, 101, 1200, 4000, 65534, 65535):
        boundary = f32_integer(limit)
        edges += [boundary-1, boundary, boundary+1]
    costs = [[], []]
    for z in edges:
        for limit in (0, 1, 100, 101, 1200, 4000, 65534, 65535):
            results = []
            for i, fixture in enumerate(oracle):
                fixture.cost = 0
                fixture.uc.reg_write(UC_RISCV_REG_S5, z)
                fixture.uc.reg_write(UC_RISCV_REG_S7, limit)
                fixture.uc.emu_start(0x800273C6, CUTOFF, count=1000)
                require(fixture.uc.reg_read(UC_RISCV_REG_PC) == CUTOFF, "clamp continuation mismatch")
                results.append(fixture.uc.reg_read(UC_RISCV_REG_S5))
                costs[i].append(fixture.cost)
            expected = min(int(struct.unpack("<f", struct.pack("<I", z))[0]), limit)
            require(results == [expected, expected], "direct positive finite clamp mismatch")
    return {"tested": len(costs[0]), "before": scanner.stats(costs[0]), "after": scanner.stats(costs[1])}


class TravelMachine(old_math.MathMachine):
    def __init__(self, image, selectors, guard, symbols):
        self.math_functions = {name: (item["address"], item["address"] + item["bytes"])
                               for name, item in symbols.items() if name.startswith("endgame_") and item["bytes"]}
        super().__init__(image, selectors, guard)
        self.put(ERRNO_POINTER, FIXTURE_ERRNO, 4)

    def code_hook(self, uc, address, size, data):
        super().code_hook(uc, address, size, data)
        trace = self.trace
        if not hasattr(trace, "stages"):
            trace.stages, trace.bits = {}, []
            trace.math_costs = defaultdict(list)
        if address in CALLS:
            a = uc.reg_read(UC_RISCV_REG_A0)
            b = 0 if CALLS[address] in UNARY else uc.reg_read(UC_RISCV_REG_A1)
            if address == CLAMP_SITE:
                b = uc.reg_read(UC_RISCV_REG_S5)
            trace.bits.append(("in", address, a, b))
            trace.stages[address] = trace.instructions
        if address in RETURNS:
            origin = RETURNS[address]
            if origin in trace.stages:
                trace.bits.append(("out", origin, uc.reg_read(UC_RISCV_REG_A0)))
                trace.points[f"stage_{CALLS[origin]}_work"] += trace.instructions - trace.stages.pop(origin)
        if address in (START, REBUILD_START, Q16_START):
            trace.stages[address] = trace.instructions
        if address in (CUTOFF, REJECT):
            self.record_stage(trace, "calibrated_math", START)
        if address == REBUILD_END:
            self.record_stage(trace, "scale_rebuild", REBUILD_START)
        if address == Q16_END:
            self.record_stage(trace, "q16_ratio", Q16_START)
        if address == CUTOFF and CLAMP_SITE in trace.stages:
            trace.bits.append(("travel", uc.reg_read(UC_RISCV_REG_S5)))
            trace.points["stage_travel_clamp_work"] += trace.instructions - trace.stages.pop(CLAMP_SITE)
        for name, (begin, end) in self.math_functions.items():
            if begin <= address < end:
                trace.points[name + "_instructions"] += 1
                if address == begin:
                    trace.points[name + "_calls"] += 1
                break

    @staticmethod
    def record_stage(trace, name, origin):
        if origin in trace.stages:
            trace.math_costs[name].append(trace.instructions - trace.stages.pop(origin))

class TravelComparison(old_math.MathComparison):
    def __init__(self, baseline, image, guards, symbols):
        self.both_guards = guards
        self.symbols = symbols
        super().__init__(baseline, image, guards[1])

    def reset(self):
        self.before, self.after = (TravelMachine(binary, self.selectors, guard, symbols)
                                   for binary, guard, symbols in zip(self.images, self.both_guards, self.symbols))
        self.each(lambda machine: machine.initialize(self.keys))

    def verify_pair(self, entry):
        old, new = self.before.call(entry), self.after.call(entry)
        require(old.bits == new.bits,
                f"binary32 intermediate or clamped travel mismatch in frame {self.frame_number}")
        require(all(old.points[name] == new.points[name] for name in (
            *scanner.MILESTONES.values(), "positive_finite", "stock_fallback",
            "positive_clamp", "math_or_range_rejection", "q16_hardware_divu")),
            f"scanner branch mismatch in frame {self.frame_number}")
        require(old.enabled_checks == new.enabled_checks and old.sample_reads == new.sample_reads and
                old.event_slots == new.event_slots, "physical input order changed")
        require(old.masked == new.masked and old.longest_masked == new.longest_masked,
                "interrupt-disabled work changed")
        def durable_access(trace):
            # Shorter arithmetic leaves intentionally untouched call frames.
            # Lookup reads are from pinned ROM and seed flash, not sensor RAM.
            return [item for item in trace.memory if scanner.RAM <= item[1] < scanner.STACK-2048]
        require(durable_access(old) == durable_access(new),
                f"ordered durable memory access changed in frame {self.frame_number}")
        def durable_image(machine):
            return bytes(machine.uc.mem_read(scanner.RAM, scanner.STACK-2048 - scanner.RAM))
        require(durable_image(self.before) == durable_image(self.after),
                f"native RAM or report state changed in frame {self.frame_number}")
        register_sets = [machine.input_registers() for machine in (self.before, self.after)]
        require(all(register_sets[0][idx] == register_sets[1][idx]
                    for idx in (*ABI_REG_NUMBERS, -1)),
                f"native callee-saved state or MSTATUS changed in frame {self.frame_number}")
        for machine, trace in ((self.before,old),(self.after,new)):
            trace.logical_events=[(slot,machine.get(scanner.RECORD+slot*scanner.RECORD_BYTES+9,1))
                                  for slot in trace.event_slots]
        require(old.logical_events==new.logical_events,"logical event values changed")
        return old, new


def summarize_case(rows, seed_table):
    counters = {}
    for key in ("before", "after"):
        aggregate = Counter()
        for row in rows:
            aggregate.update(row[key].points)
        counts = [row[key].instructions for row in rows]
        stages = {name: [value for row in rows for value in row[key].math_costs[name]]
                  for name in ("calibrated_math", "scale_rebuild", "q16_ratio")}
        touches = Counter()
        for row in rows:
            for _, address, _, _ in row[key].memory:
                if scanner.STACK-2048 <= address < scanner.STACK:
                    touches["stack_accesses"] += 1
                elif scanner.RAM <= address < scanner.RAM+scanner.RAM_BYTES:
                    touches["ram_accesses"] += 1
                elif scanner.BASE <= address < 0x80060000:
                    touches["flash_accesses"] += 1
                    if BIT_LENGTH_ADDR <= address < BIT_LENGTH_ADDR+256:
                        touches["factory_bit_length_reads"] += 1
                    elif seed_table <= address < seed_table+24:
                        touches["square_root_seed_reads"] += 1
        timings = {name: scanner.stats(values) if values else None for name, values in stages.items()}
        counters[key] = {"scanner_instructions": scanner.stats(counts),
                         **timings, "math_paths": len(stages["calibrated_math"]),
                         "scale_rebuild_paths": len(stages["scale_rebuild"]),
                         "counts": dict(aggregate), "memory": dict(touches),
                         "max_stack_bytes": scanner.STACK-min(row[key].minimum_sp for row in rows),
                         "max_irq_disabled_instructions": max(row[key].longest_masked for row in rows)}
    return {"scanner_frames": len(rows), "stages_and_costs": counters}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("stock", type=Path)
    cli.add_argument("baseline", type=Path)
    cli.add_argument("candidate", type=Path)
    cli.add_argument("--baseline-manifest", type=Path, required=True)
    cli.add_argument("--manifest", type=Path, required=True)
    cli.add_argument("--output", type=Path, required=True)
    cli.add_argument("--arrival-output", type=Path, help="Save paired scanner work and logical events for the host-poll model")
    cli.add_argument("--arithmetic-samples", type=int, default=400000)
    cli.add_argument("--control", type=Path, help="linked scanner control with only travel math disabled")
    cli.add_argument("--control-manifest", type=Path)
    cli.add_argument("--same-link-control", action="store_true",
                     help="In memory only, restore the pinned factory math calls in the exact candidate link")
    args = cli.parse_args()
    if bool(args.control) != bool(args.control_manifest):
        cli.error("--control and --control-manifest must be used together")
    if args.same_link_control and args.control:
        cli.error("Choose either a separate linked control or the same-link replay control")
    factory_container, stock = read_container(args.stock)
    baseline_container, baseline = read_container(args.baseline)
    candidate_container, candidate = read_container(args.candidate)
    require(sha(factory_container) == scanner.STOCK_SHA256 and sha(baseline_container) == V016_SHA,
            "expected pinned stock and v0.16 images")
    baseline_manifest = json.loads(args.baseline_manifest.read_text(encoding="utf-8"))
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    require(baseline_manifest["image_sha256"] == sha(baseline_container)
            and manifest["image_sha256"] == sha(candidate_container), "image/manifest mismatch")
    control_container, control, control_manifest = baseline_container, baseline, baseline_manifest
    if args.control:
        control_container, control = read_container(args.control)
        control_manifest = json.loads(args.control_manifest.read_text(encoding="utf-8"))
        require(control_manifest["image_sha256"] == sha(control_container), "control image/manifest mismatch")
    elif args.same_link_control:
        # Preserve every linked code and RAM address, including the diagnostic
        # workspace. Only the known travel calls change in this replay fixture.
        control = bytearray(candidate)
        for address in CALLS:
            offset = address - scanner.BASE
            control[offset:offset+4] = absolute_bytes(stock, address, 4)
        control = bytes(control)
        header = bytearray(candidate_container[:4096])
        struct.pack_into("<I", header, 16, zlib.crc32(control))
        control_container = bytes(header) + control
        control_manifest = {**manifest, "endgame_features": [name for name in manifest["endgame_features"]
                                                              if name != "travel-math"]}
    require(set(manifest["endgame_features"]) == set(control_manifest.get("endgame_features", [])) | {"travel-math"}
            and "travel-math" not in control_manifest.get("endgame_features", []),
            "scanner control must disable only the travel math feature")
    symbols, control_symbols = manifest["symbols"], control_manifest["symbols"]
    hooks, seed_table = linked_audit(stock, control, candidate, symbols, control_symbols)
    guards = [payload_symbols["scanner_math_positive_guard"]["address"]
              for payload_symbols in (control_symbols, symbols)]
    comparison = TravelComparison(control, candidate, guards, (control_symbols, symbols))
    classification = old_math.gate_cases(comparison.before, comparison.after, 16384)
    counterexample = old_math.rounding_counterexample(comparison)
    comparison.reset()
    fixtures = comparison.unpack_standard_cases(448)
    fixtures.update(comparison.additional_cases())
    arithmetic = direct_arithmetic(baseline, candidate, symbols, args.arithmetic_samples)
    arithmetic["direct_positive_finite_clamp"] = clamp_edges(baseline, candidate)
    output = {
        "stock_sha256": sha(factory_container), "v016_baseline_sha256": sha(baseline_container),
        "scanner_control_sha256": sha(control_container),
        "scanner_control_kind": "same-link replay only" if args.same_link_control else "linked build",
        "candidate_sha256": sha(candidate_container), "patches": hooks,
        "scope": "Linked RV32 application code with synthetic firmware RAM. Instruction counts, not physical cycles.",
        "full_and_partial_scanner_frames": comparison.frame_number,
        "positive_finite_classification": classification, "rounding_counterexample": counterexample,
        "arithmetic": arithmetic, "cases": {name: summarize_case(cases, seed_table) for name, cases in fixtures.items()},
    }
    args.output.write_text(json.dumps(output, indent=2) + "\n", encoding="utf-8")
    if args.arrival_output:
        timeline={"scanner_control_sha256":sha(control_container),"candidate_sha256":sha(candidate_container),
                  "traces":{name:[{"control_instructions":frame["before"].instructions,
                                   "candidate_instructions":frame["after"].instructions,
                                   "logical_events":frame["after"].logical_events} for frame in frames]
                            for name,frames in fixtures.items()}}
        args.arrival_output.write_text(json.dumps(timeline,indent=2)+"\n",encoding="utf-8")
    print(f"{comparison.frame_number} scanner frames and {arithmetic['total_linked_helper_comparisons']} linked arithmetic comparisons")


if __name__ == "__main__":
    main()
