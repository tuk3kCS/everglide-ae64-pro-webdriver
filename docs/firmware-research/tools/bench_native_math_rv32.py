"""Verify the scanner's positive-finite shortcut on linked RV32 machines.

Requires capstone==5.0.7 and unicorn==2.1.4, with no hardware access.
Compare scanner instructions, not emulator wall time or physical timing.
"""
import argparse
import hashlib
import importlib.util
import json
import math
import random
import statistics
import struct
import zlib
from collections import Counter
from pathlib import Path

import capstone
from unicorn import UC_HOOK_CODE, UC_MEM_READ
from unicorn.riscv_const import (UC_RISCV_REG_A0, UC_RISCV_REG_GP, UC_RISCV_REG_MSTATUS,
                                UC_RISCV_REG_PC, UC_RISCV_REG_RA, UC_RISCV_REG_S3, UC_RISCV_REG_S5,
                                UC_RISCV_REG_S7, UC_RISCV_REG_S8, UC_RISCV_REG_S9, UC_RISCV_REG_SP)

import bench_native_scanner_rv32 as scanner


BASE = scanner.BASE
MATH_SITE, MATH_FALLBACK = 0x8002738A, 0x8002738E
MATH_CONTINUE, MATH_REJECT = 0x800273C6, 0x8002767C
MATH_STOCK = bytes.fromhex("37d70380")
FLOAT_MAX_ADDR = 0x8003C810
BASELINE_SHA256 = "72f8d6310c7a720faec6b1905b002f68d96e4ad794ce8a65d594071e8c3c691d"
INF_BITS = 0x7F800000

# Exclusive instruction ranges for native helpers reached by this scanner.
HELPERS = (
    ("binary32_divide", 0x80023F10, 0x800241B0),
    ("binary32_compare_nan_less", 0x800241B0, 0x80024226),
    ("binary32_compare_nan_greater", 0x80024226, 0x8002429C),
    ("binary32_multiply", 0x8002429C, 0x800244D6),
    ("binary32_subtract", 0x800244D6, 0x800247F8),
    ("binary32_unordered", 0x800247F8, 0x8002482C),
    ("binary32_to_i32", 0x8002482C, 0x80024888),
    ("binary32_to_u32", 0x80024888, 0x800248E2),
    ("i32_to_binary32", 0x800248E2, 0x80024998),
    ("u32_to_binary32", 0x80024998, 0x80024A32),
    ("binary32_sqrt_wrapper", 0x80035B1A, 0x80035B64),
    ("binary32_sqrt_kernel", 0x800366E0, 0x800367A0),
)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def signed(value, bits):
    return (value ^ (1 << (bits - 1))) - (1 << (bits - 1))


def positive_finite(bits):
    return 0 < bits < INF_BITS


def read_container(path):
    raw = path.read_bytes()
    marker, identity, header, size, checksum = struct.unpack_from("<5I", raw)
    require((marker, identity, header) == (0xBEAF5AA5, 0x0030000A, 4096), "unexpected container")
    payload = raw[header:]
    require(len(payload) == size and zlib.crc32(payload) == checksum, "bad container integrity")
    return raw, payload


def operands(instruction):
    return [op.reg if op.type == capstone.riscv.RISCV_OP_REG else op.imm for op in instruction.operands]


def read_guard(image, stock):
    """Check the exact patched JAL and decode its 28-byte guard."""
    pc = MATH_SITE - BASE
    word = struct.unpack_from("<I", image, pc)[0]
    require(word & 0xFFF == 0x06F, "math patch must be a non-linking JAL")
    distance = (((word >> 31) << 20) | (((word >> 12) & 0xFF) << 12)
                | (((word >> 20) & 1) << 11) | (((word >> 21) & 1023) << 1))
    destination = MATH_SITE + signed(distance, 21)
    require(0x8003D000 <= destination < 0x80060000, "guard target outside custom code")
    offset = destination - BASE
    data = image[offset:offset + 28]
    engine = capstone.Cs(capstone.CS_ARCH_RISCV, capstone.CS_MODE_RISCV32 | capstone.CS_MODE_RISCVC)
    engine.detail = True
    code = list(engine.disasm(data, destination, count=8))
    require([i.mnemonic for i in code] == [
        "lui", "bgeu", "c.beqz", "c.mv", "c.mv", "j", "lui", "j",
    ], "unexpected linked math guard instructions")
    require([i.op_str for i in code if i.mnemonic in ("lui", "c.mv")] == [
        "a4, 0x7f800", "s5, a0", "s8, a0", "a4, 0x8003d",
    ], "unexpected register or limit")
    require(code[1].op_str.startswith("a0, a4,") and code[2].op_str.startswith("a0,"),
            "math guard tests the wrong registers")
    require(all(i.address + operands(i)[-1] == code[6].address for i in (code[1], code[2])),
            "wrong destination for stock fallback")
    require(code[5].address + operands(code[5])[-1] == MATH_CONTINUE and
            code[7].address + operands(code[7])[-1] == MATH_FALLBACK,
            "wrong native continuations")
    require(code[6].bytes == MATH_STOCK, "fallback must restore displaced instruction")
    require(struct.unpack_from("<I", stock, FLOAT_MAX_ADDR - BASE)[0] == INF_BITS - 1,
            "factory upper limit differs from FLT_MAX")
    scan = stock[scanner.ALTERNATE:0x6CD4]
    expected = bytearray(scan)
    loop = scanner.PATCH - scanner.ALTERNATE
    expected[loop:loop + len(scanner.AFTER)] = scanner.AFTER
    relative = pc - scanner.ALTERNATE
    expected[relative:relative + 4] = image[pc:pc + 4]
    require(image[scanner.ALTERNATE:0x6CD4] == expected, "other native scanner bytes changed")
    require(image[0x1A638:0x1A830] == stock[0x1A638:0x1A830], "factory selectors or layout changed")
    return destination, bytes(data[:code[-1].address - destination + code[-1].size])


def continuation_liveness(factory):
    """Follow changed volatile inputs only until every one is redefined."""
    verifier = (Path(__file__).resolve().parents[3] / "firmware/custom/ae64-xinput/source"
                / "check_input_trampolines.py")
    spec = importlib.util.spec_from_file_location("native_trampoline_audit", verifier)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    audit = module.NativeActionAudit(factory)
    refreshed = frozenset({1, 10, 11, 12, 13, 14, 15, 16})
    pending = [(MATH_CONTINUE, refreshed, ())]
    checked = set()
    calls = set()
    closure = ((MATH_CONTINUE, 0x800273D2), (0x80024998, 0x80024A32),
               (0x80024C3E, 0x80024C7A), (0x80024226, 0x8002429C))
    while pending:
        pc, incoming, return_stack = pending.pop()
        if not incoming or (pc, incoming, return_stack) in checked:
            continue
        require(any(start <= pc < stop for start, stop in closure),
                f"liveness escaped exact continuation and callees at {pc:#x}")
        checked.add((pc, incoming, return_stack))
        reads, writes, edges = audit.insn(pc)
        require(not incoming.intersection(reads),
                f"live differing register read at {pc:#x}: {incoming.intersection(reads)}")
        remaining = incoming.difference(writes)
        if len(edges) == 2 and 1 in writes:  # Direct JAL/JALR convention, only pinned resolved callees here.
            target, continuation = edges
            calls.add((pc, target))
            pending.append((target, remaining, (*return_stack, continuation)))
        elif not edges:  # Return via the preserving native helper frame.
            require(reads == (1,) and return_stack, f"unexpected return at {pc:#x}")
            pending.append((return_stack[-1], remaining, return_stack[:-1]))
        else:
            pending.extend((edge, remaining, return_stack) for edge in edges)
    return {"states_checked": len(checked), "redefined_register_numbers": sorted(refreshed),
            "direct_call_edges": [[hex(site), hex(target)] for site, target in sorted(calls)],
            "first_exact_stock_instruction": hex(MATH_CONTINUE)}


class MathMachine(scanner.Machine):
    def __init__(self, image, selectors, guard):
        self.guard = guard
        super().__init__(image, selectors, patched=True)

    def code_hook(self, uc, address, size, data):
        super().code_hook(uc, address, size, data)
        counts = self.trace.points
        if address == MATH_SITE:
            counts["positive_finite" if positive_finite(uc.reg_read(UC_RISCV_REG_A0)) else "stock_fallback"] += 1
        if address == MATH_CONTINUE:
            counts["positive_clamp"] += 1
        if address == MATH_REJECT:
            counts["math_or_range_rejection"] += 1
        if address == 0x8002734A:
            counts["q16_hardware_divu"] += 1
        if self.guard and self.guard <= address < self.guard + 26:
            counts["math_guard_instructions"] += 1
        for name, begin, end in HELPERS:
            if begin <= address < end:
                counts[name + "_instructions"] += 1
                if address == begin:
                    counts[name + "_calls"] += 1
                break

    def mem_hook(self, uc, access, address, size, value, data):
        # These are the two redundant FLT_MAX loads skipped by the fast path.
        # They belong to immutable factory flash and cannot affect RAM order.
        if (access == UC_MEM_READ and address == FLOAT_MAX_ADDR and size == 4
                and uc.reg_read(UC_RISCV_REG_PC) in (0x80027392, 0x800273AA)):
            self.trace.points["math_bound_constant_reads"] += 1
            return
        super().mem_hook(uc, access, address, size, value, data)


class MathComparison(scanner.Comparison):
    def __init__(self, stock, candidate, guard):
        self.guard = guard
        self.rows = []
        super().__init__(stock, candidate)

    def reset(self):
        self.before = MathMachine(self.images[0], self.selectors, None)
        self.after = MathMachine(self.images[1], self.selectors, self.guard)
        self.each(lambda machine: machine.initialize(self.keys))

    def verify_pair(self, entry):
        old, new = self.before.call(entry), self.after.call(entry)
        require(all(old.points[name] == new.points[name] for name in (
            *scanner.MILESTONES.values(), "positive_finite", "stock_fallback",
            "positive_clamp", "math_or_range_rejection", "q16_hardware_divu")),
            f"branch or intermediate selection differs in frame {self.frame_number}")
        require(old.memory == new.memory and old.enabled_checks == new.enabled_checks
                and old.sample_reads == new.sample_reads and old.event_slots == new.event_slots,
                f"ordered memory access differs in frame {self.frame_number}")
        require(self.before.input_registers() == self.after.input_registers(),
                f"return GPR or MSTATUS differs in frame {self.frame_number}")
        require(self.before.uc.mem_read(scanner.RAM, scanner.RAM_BYTES)
                == self.after.uc.mem_read(scanner.RAM, scanner.RAM_BYTES),
                f"modeled RAM differs in frame {self.frame_number}")
        require((old.masked, old.longest_masked, old.minimum_sp)
                == (new.masked, new.longest_masked, new.minimum_sp), "IRQ masking or stack usage changed")
        # In a guarded path, exactly three calls and two literal reads disappear.
        accepted = old.points["positive_finite"]
        require(old.points["binary32_unordered_calls"] - new.points["binary32_unordered_calls"] == accepted
                and old.points["binary32_compare_nan_less_calls"] - new.points["binary32_compare_nan_less_calls"]
                == 2 * accepted and old.points["math_bound_constant_reads"]
                - new.points["math_bound_constant_reads"] == 2 * accepted, "unexpected math helper removal")
        return old, new

    def frame(self, entry=scanner.NORMAL):
        result = super().frame(entry)
        self.rows.append(result)
        return result

    def unpack_standard_cases(self, random_frames):
        summaries = self.cases(random_frames)
        rows = iter(self.rows)
        return {name: [next(rows) for _ in range(summary["frames"])] for name, summary in summaries.items()}

    def additional_cases(self):
        # Start each case with the same factory-history fixture, then use
        # realistic memory fields as inputs to the unmodified math pipeline.
        # Coefficients include a degenerate zero, min unit, standard and u16 max.
        cases = {}
        for coefficient in (0, 1, 1000, 65535):
            self.reset()
            for machine in (self.before, self.after):
                for slot in self.keys:
                    p = scanner.PERFORMANCE + slot * scanner.PERFORMANCE_BYTES
                    machine.put(p + 4, coefficient, 2)
            wave = (0, 65535, 26000, 25999, 16001, 16000, 15999, 0,
                    11000, 25600, 26000, 26200, 65535, 26000, 26000, 26000)
            cases[f"coefficient_{coefficient}_boundary_history"] = self.sweep(wave, (16, 29, 31, 41))
        return cases


def gate_run(machine, bits, seed):
    machine.trace = scanner.Trace()
    seeded = random.Random(seed)
    for register in scanner.REGISTER_IDS[1:]:
        machine.uc.reg_write(register, seeded.getrandbits(32))
    for register, value in ((UC_RISCV_REG_A0, bits), (UC_RISCV_REG_GP, scanner.GP),
                            (UC_RISCV_REG_SP, scanner.STACK), (UC_RISCV_REG_RA, scanner.STOP),
                            (UC_RISCV_REG_MSTATUS, 8)):
        machine.uc.reg_write(register, value)
    def stop(uc, address, *_):
        if address in (MATH_CONTINUE, MATH_REJECT):
            uc.emu_stop()
    handle = machine.uc.hook_add(UC_HOOK_CODE, stop)
    try:
        machine.uc.emu_start(MATH_SITE, scanner.STOP, count=1000)
    finally:
        machine.uc.hook_del(handle)
    pc = machine.uc.reg_read(UC_RISCV_REG_PC)
    require(pc in (MATH_CONTINUE, MATH_REJECT), f"gate failed to reach native continuation: {bits:#x}")
    return pc, machine.input_registers(), machine.trace


def gate_cases(before, after, random_values):
    fixtures = [
        (sign << 31) | (exponent << 23) | fraction
        for sign in range(2) for exponent in range(256)
        for fraction in (0, 1, 2, 0x3FFFFF, 0x400000, 0x7FFFFE, 0x7FFFFF)
    ]
    rng = random.Random(0xAE64150)
    fixtures.extend(rng.getrandbits(32) for _ in range(random_values))
    costs = {"positive_finite": [[], []], "stock_fallback": [[], []]}
    # Scratch a0-a6 and RA are refreshed by the arithmetic continuation.
    # The direct guard test checks everything else at the early join, in
    # addition to comparing every GPR at the end of complete scanner calls.
    refreshed = {1, 10, 11, 12, 13, 14, 15, 16}
    for seed, bits in enumerate(fixtures):
        left, right = gate_run(before, bits, seed), gate_run(after, bits, seed)
        fast = positive_finite(bits)
        expected_pc = MATH_CONTINUE if fast else MATH_REJECT
        require(left[0] == right[0] == expected_pc, f"classification mismatch for {bits:#x}")
        for index, (old, new) in enumerate(zip(left[1], right[1])):
            require(old == new or (fast and index in refreshed),
                    f"unexpected gate live register x{index} change for {bits:#x}")
        group = costs["positive_finite" if fast else "stock_fallback"]
        for position, (_, _, trace) in enumerate((left, right)):
            group[position].append(trace.instructions - 1)  # Exclude the stopping PC.
    return {
        "tested": len(fixtures),
        "mode": "all sign and exponent encodings with mantissa boundaries plus deterministic random bits",
        "groups": {name: {"cases": len(before), "before_instructions": scanner.stats(before),
                         "after_instructions": scanner.stats(after)}
                   for name, (before, after) in costs.items()},
    }


def rounding_counterexample(comparison):
    """Reject fusing the calibrated expression before integer conversion."""
    coefficient, scale_bits, maximum = 10015, 0x3F29CE97, 5726
    reference, floor, filtered = 65535, 0, 31185
    shape = ((reference - filtered) << 16) // (reference - floor)
    require(shape == 34350, "wrong counterexample quotient")
    scale = struct.unpack("<f", struct.pack("<I", scale_bits))[0]
    fused = int((1.0 - math.sqrt(coefficient / (coefficient + shape))) / scale * maximum)
    def native_travel(machine):
        sp = scanner.STACK - 128
        for register, value in ((UC_RISCV_REG_SP, sp), (UC_RISCV_REG_GP, scanner.GP),
                                (UC_RISCV_REG_MSTATUS, 8), (UC_RISCV_REG_RA, scanner.STOP),
                                (UC_RISCV_REG_S9, scanner.PERFORMANCE), (UC_RISCV_REG_S7, maximum),
                                (UC_RISCV_REG_S5, reference), (UC_RISCV_REG_S3, filtered),
                                (UC_RISCV_REG_S8, floor)):
            machine.uc.reg_write(register, value)
        machine.put(sp + 8, scale_bits, 4)
        machine.put(scanner.PERFORMANCE + 4, coefficient, 2)
        machine.uc.emu_start(0x80027332, 0x800273D8, count=10000)
        require(machine.uc.reg_read(UC_RISCV_REG_PC) == 0x800273D8, "wrong native math exit")
        return machine.uc.reg_read(UC_RISCV_REG_S5)
    before = native_travel(comparison.before)
    after = native_travel(comparison.after)
    require(before == after == 4531 and fused == 4530, "bad binary32 rounding counterexample")
    return {"coefficient": coefficient, "scale_bits": hex(scale_bits), "travel_limit": maximum,
            "reference": reference, "floor": floor, "filtered_input": filtered,
            "q16_ratio": shape, "factory_integer_travel": before, "optimized_integer_travel": after,
            "rejected_fused_integer_travel": fused}


def summarize(rows):
    before, after = [[row[path].instructions for row in rows] for path in ("before", "after")]
    totals = {}
    for path in ("before", "after"):
        counts = Counter()
        for row in rows:
            counts.update(row[path].points)
        totals[path] = dict(counts)
    return {
        "frames": len(rows),
        "before_instructions": scanner.stats(before),
        "after_instructions": scanner.stats(after),
        "median_saved_instructions": statistics.median(old - new for old, new in zip(before, after)),
        "before_known_helper_instructions": scanner.stats([
            sum(row["before"].points[name + "_instructions"] for name, _, _ in HELPERS)
            for row in rows
        ]),
        "after_known_helper_instructions": scanner.stats([
            sum(row["after"].points[name + "_instructions"] for name, _, _ in HELPERS)
            for row in rows
        ]),
        "native_counters": totals,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stock", type=Path)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("--report", type=Path)
    parser.add_argument("--pipeline-manifest", type=Path,
                        help="Verify v0.16 pipeline call sites and isolate only the scanner math guard")
    parser.add_argument("--random-frames", type=int, default=448)
    parser.add_argument("--random-float-bits", type=int, default=16384)
    args = parser.parse_args()
    factory, stock = read_container(args.stock)
    reference, baseline = read_container(args.baseline)
    firmware, candidate = read_container(args.candidate)
    require(sha(factory) == scanner.STOCK_SHA256, "unexpected factory binary")
    require(sha(reference) == BASELINE_SHA256, "unexpected v0.14.7 baseline binary")
    require(baseline[MATH_SITE-BASE:MATH_SITE-BASE+4] == MATH_STOCK, "baseline math site changed")
    isolated_hooks = {}
    if args.pipeline_manifest:
        manifest=json.loads(args.pipeline_manifest.read_bytes())
        require(manifest["image_sha256"] == sha(firmware) and manifest["endgame_features"]==["safe-mode"],
                "Expected the exact Factory USB recovery candidate")
        # Four hooks inside this scanner span are independently checked by the
        # image audit and host pipeline tests. Isolate them from the guard test.
        isolated=bytearray(candidate)
        for offset,rd,symbol in ((0x5d8a,0,"board_adc_lookup"),(0x5e58,1,"board_adc_report_consumer"),
                                 (0x6bf4,1,"board_profile_scan_release"),(0x6cc6,0,"board_adc_observe_traversal")):
            word,=struct.unpack_from("<I",candidate,offset)
            displacement=(((word >> 31) << 20) | (((word >> 12) & 0xff) << 12)
                          | (((word >> 20) & 1) << 11) | (((word >> 21) & 1023) << 1))
            target=BASE+offset+signed(displacement,21)
            require(word & 4095 == 0x6f | rd<<7 and target == manifest["symbols"][symbol]["address"],
                    f"Unexpected {symbol} hook")
            isolated_hooks[symbol]=[hex(offset),hex(target)]
            isolated[offset:offset+4]=stock[offset:offset+4]
        candidate=bytes(isolated)
    destination, code = read_guard(candidate, stock)
    # Isolate this optimization from other v0.15 changes, retaining the
    # byte-identical original factory key processor and report composer.
    # Copy the machine code from the two real packaged firmware images.
    native = bytearray(stock)
    native[scanner.ALTERNATE:0x6CD4] = baseline[scanner.ALTERNATE:0x6CD4]
    patched = bytearray(native)
    offset = MATH_SITE - BASE
    patched[offset:offset+4] = candidate[offset:offset+4]
    append = destination - BASE
    require(append >= len(native), "math guard overwrites a factory application section")
    patched.extend(b"\xFF" * (append - len(patched)) + code)
    comparison = MathComparison(bytes(native), bytes(patched), destination)
    liveness = continuation_liveness(factory)
    gate = gate_cases(comparison.before, comparison.after, args.random_float_bits)
    rounding = rounding_counterexample(comparison)
    comparison.reset()
    standard = comparison.unpack_standard_cases(args.random_frames)
    standard.update(comparison.additional_cases())
    evidence = {
        "factory_sha256": sha(factory), "baseline_sha256": sha(reference), "candidate_sha256": sha(firmware),
        "guard_offset": hex(MATH_SITE - BASE), "guard_target": hex(destination), "guard_bytes": code.hex(),
        "scope": "Isolated linked RV32 scanner patch, synthetic RAM and inputs. No physical timing or USB.",
        "full_and_partial_scanner_frames": comparison.frame_number,
        "guard_classification": gate, "stock_continuation_liveness": liveness,
        "rounding_counterexample": rounding,
        "cases": {name: summarize(rows) for name, rows in standard.items()},
    }
    if isolated_hooks:
        evidence["verified_hooks_excluded_from_math_replay"]=isolated_hooks
    text = json.dumps(evidence, indent=2) + "\n"
    if args.report:
        args.report.write_text(text, encoding="utf-8")
    else:
        print(text, end="")


if __name__ == "__main__":
    main()
