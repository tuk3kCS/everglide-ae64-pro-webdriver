"""Run the factory and optimized ADC interrupt helpers from relocated RV32 RAM.

Run with Unicorn 2.1.4. The exceptional callback endpoint and the vendor CSRs
are modeled. The native wrapper, entry and return stubs execute as linked.
The replay cannot determine physical DMA or interrupt timing.
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import random
import struct
import zlib

from unicorn import (UC_ARCH_RISCV, UC_HOOK_CODE, UC_HOOK_MEM_READ, UC_HOOK_MEM_WRITE,
                     UC_MEM_WRITE, UC_MODE_RISCV32, Uc)
from unicorn import riscv_const as rv


FACTORY_SHA256 = "3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d"
BASELINE_SHA256 = "ce0da1ecf5e32da4e7d0161e8d43f8340e79acdb48019c2f0b9f56152a5dcbb7"
FLASH = 0x80021000
COPY_OFFSET, COPY_SIZE = 0x4A, 0xED8
ADC_VECTOR, ADC_HELPER, CALLBACK = 0x27C, 0x124, 0x80026D7A
WRAPPER_RESUME = 0x2C8
ACCUM, RAW, FILTERED = 0x86AB8, 0x86BB8, 0x8199C
COUNTDOWN, READY = 0x80578, 0x8D2C0
GP, SP, RESUME, EOI = 0x80B00, 0x99000, 0x70000000, 0xE4200004
REGISTERS = tuple(rv.UC_RISCV_REG_X0 + index for index in range(32))
A_REGISTERS = tuple(rv.UC_RISCV_REG_A0 + index for index in range(4))
VENDOR_REGISTERS = (0x7CB, 0x7CD)
# At most these are simulator substitutes. The wrapper's MSTATUS, MEPC,
# acknowledgement, fence and MRET still execute as native instructions.
VENDOR_STEPS = {0x2B2: (0x7CB, rv.UC_RISCV_REG_S5, True),
                0x2B6: (0x7CD, rv.UC_RISCV_REG_S6, True),
                0x2DE: (0x7CD, rv.UC_RISCV_REG_S6, False),
                0x2E2: (0x7CB, rv.UC_RISCV_REG_S5, False)}
WINDOWS = (("filter_only", 0x1C0, 0x228),
           ("compare", 0x238, 0x256),
           ("update", 0x270, 0x2A2))
MASK32 = 0xFFFFFFFF
PUBLICATION_WINDOWS = (("board_adc_observe_enter", 0x16E, 0x176),
                       ("board_adc_observe_publish", 0x230, 0x238))
PUBLICATION_SYMBOLS = ("adc_helper_invocations", "adc_filter_publications")


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def read_container(path, expected_sha=None):
    image = path.read_bytes()
    sha = hashlib.sha256(image).hexdigest()
    if expected_sha:
        require(sha == expected_sha, f"unexpected image SHA-256: {path}")
    signature, board, header, count, checksum = struct.unpack_from("<5I", image)
    payload = image[header:]
    require((signature, board, header, count) == (0xBEAF5AA5, 0x0030000A, 0x1000, len(payload))
            and zlib.crc32(payload) == checksum, f"invalid container: {path}")
    return sha, payload


def check_relocation(factory, before, after, filter_optimized, publication):
    require(struct.unpack_from("<I", factory, COPY_OFFSET + 4 * 34)[0] == ADC_VECTOR,
            "native interrupt vector 34 changed")
    require(factory[0x143B8:0x143D6] == bytes.fromhex(
        "8567938787ed13060000b71502803386c7409385a50413050000eff09e8a"),
        "native startup copy instruction signature differs")
    copied = slice(COPY_OFFSET, COPY_OFFSET + COPY_SIZE)
    require(before[copied] == factory[copied], "baseline ITCM differs from factory")
    merged = bytearray(factory)
    signatures = {}
    changed_windows = (WINDOWS if filter_optimized else ()) + (PUBLICATION_WINDOWS if publication else ())
    for name, begin, end in changed_windows:
        require(before[begin:end] != after[begin:end], f"missing patched {name} window")
        merged[begin:end] = after[begin:end]
        signatures[name] = {"payload_begin": hex(begin), "payload_end": hex(end),
                            "runtime_begin": hex(begin - COPY_OFFSET),
                            "stock": before[begin:end].hex(),
                            "optimized": after[begin:end].hex()}
    require(merged[copied] == after[copied], "candidate changed other copied ITCM bytes")
    return signatures


def verify_publication_hooks(candidate, manifest):
    for name, begin, _ in PUBLICATION_WINDOWS:
        hi, lo = struct.unpack_from("<II", candidate, begin)
        require(hi & 0xFFF == 0x317 and lo & 0xFFFFF == 0x30067,
                "ADC publication hook must use AUIPC t1 and nonlinking JALR")
        low_delta = ((lo >> 20) ^ 2048) - 2048
        target = ((begin - COPY_OFFSET) + (hi & 0xFFFFF000) + low_delta) & 0xFFFFFFFE
        require(target == manifest["symbols"][name]["address"],
                "ADC publication hook target must use relocated instruction RAM PC")


class AdcReplay:
    def __init__(self, image, filter_optimized=False, publication=()):
        self.cpu = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
        for address, size in ((0, 0x1000), (0x80000, 0x1A000),
                              (0x80020000, 0x40000), (0xE4200000, 0x1000),
                              (RESUME, 0x1000)):
            self.cpu.mem_map(address, size)
        self.cpu.mem_write(FLASH, image)
        self.cpu.mem_write(0, image[COPY_OFFSET:COPY_OFFSET + COPY_SIZE])
        self.filter_optimized = filter_optimized
        self.publication = publication
        self.cpu.hook_add(UC_HOOK_CODE, self.instruction)
        self.cpu.hook_add(UC_HOOK_MEM_READ | UC_HOOK_MEM_WRITE, self.memory)

    def instruction(self, cpu, address, size, _):
        self.count += 1
        nested_enabled = bool(cpu.reg_read(rv.UC_RISCV_REG_MSTATUS) & 8)
        self.consecutive_masked = 0 if nested_enabled else self.consecutive_masked + 1
        self.longest_masked = max(self.longest_masked, self.consecutive_masked)
        self.min_sp = min(self.min_sp, cpu.reg_read(rv.UC_RISCV_REG_SP))
        if address == ADC_HELPER:
            self.helper_begin = self.count
        elif address == WRAPPER_RESUME:
            self.helper_instructions = self.count - self.helper_begin
        vendor = VENDOR_STEPS.get(address)
        if vendor:
            csr, reg, reading = vendor
            if reading:
                cpu.reg_write(reg, self.vendor[csr])
            else:
                self.vendor[csr] = cpu.reg_read(reg)
            self.vendor_trace.append((csr, reading, self.vendor[csr]))
            cpu.reg_write(rv.UC_RISCV_REG_PC, address + size)
        elif address == CALLBACK:
            bank, mux, channel, direction = (cpu.reg_read(reg) for reg in A_REGISTERS)
            index = bank * 32 + mux * 4 + channel
            require(nested_enabled, "callback must allow nested IRQ")
            self.calls.append((bank, mux, channel, direction,
                               cpu.reg_read(rv.UC_RISCV_REG_RA), len(self.writes)))
            if index in self.callback_updates:
                cpu.mem_write(RAW + 4 * index, struct.pack("<I", self.callback_updates[index]))
            # Exercise the native callback ABI, including hostile caller-owned
            # registers. The stock helper explicitly reloads the bank in a0.
            for reg in (*range(rv.UC_RISCV_REG_A0, rv.UC_RISCV_REG_A7 + 1),
                        rv.UC_RISCV_REG_T0, rv.UC_RISCV_REG_T1, rv.UC_RISCV_REG_T2,
                        rv.UC_RISCV_REG_T3, rv.UC_RISCV_REG_T4, rv.UC_RISCV_REG_T5,
                        rv.UC_RISCV_REG_T6):
                cpu.reg_write(reg, (0x811193A2 + reg) & MASK32)
            cpu.reg_write(rv.UC_RISCV_REG_PC, cpu.reg_read(rv.UC_RISCV_REG_RA))
        elif address == 0x226 and self.between_reads:
            # The update instruction is reached with or without a callback.
            # At this boundary the first native raw load has completed.
            if self.raw_seen and self.raw_seen[-1] in self.between_reads:
                index = self.raw_seen[-1]
                cpu.mem_write(RAW + 4 * index, struct.pack("<I", self.between_reads[index]))
        if self.observe and len(self.published) in self.observe:
            checkpoint = len(self.published)
            self.observe.remove(checkpoint)
            self.observations.append((checkpoint, nested_enabled, bytes(cpu.mem_read(FILTERED, 128)).hex()))

    def memory(self, cpu, action, address, size, value, _):
        if action == UC_MEM_WRITE:
            bounded = value & ((1 << (8 * size)) - 1)
            if address in self.publication:
                self.publication_writes.append((address, size, bounded, len(self.writes)))
                return
            self.writes.append((address, size, bounded))
            if FILTERED <= address < FILTERED + 128:
                self.published.append(address)
        elif RAW <= address < RAW + 256:
            self.raw_seen.append((address - RAW) // 4)
            self.raw_reads.append((address, size))
        elif ACCUM <= address < ACCUM + 256:
            self.accum_reads.append((address, size))

    def run(self, raw_words, accum, samples, countdown, register_seed, callback_updates,
            between_reads, observe):
        cpu = self.cpu
        self.count = 0
        self.consecutive_masked = self.longest_masked = 0
        self.helper_begin = self.helper_instructions = 0
        self.min_sp = SP
        self.vendor = dict(zip(VENDOR_REGISTERS, (0x15239AA5, 0xAA51239C)))
        self.vendor_trace, self.calls, self.writes = [], [], []
        self.publication_writes = []
        self.raw_seen, self.raw_reads, self.accum_reads = [], [], []
        self.published, self.observations = [], []
        self.callback_updates = callback_updates
        self.between_reads, self.observe = between_reads, set(observe)
        cpu.mem_write(ACCUM - 8, b"\xA5" * 8 + struct.pack("<64I", *accum))
        cpu.mem_write(RAW, struct.pack("<64I", *raw_words) + b"\x5A" * 8)
        cpu.mem_write(FILTERED - 8, b"\xB6" * 8 + struct.pack("<64H", *samples) + b"\x6B" * 8)
        cpu.mem_write(COUNTDOWN - 4, struct.pack("<3I", 0xDD3444EF, countdown, 0x77223399))
        cpu.mem_write(READY - 4, struct.pack("<3I", 0xDDF29635, 0xBA198592, 0x34FE5209))
        cpu.mem_write(SP - 0x200, bytes([0xCC]) * 0x220)
        cpu.mem_write(EOI, bytes(4))
        previous_count = MASK32 - (register_seed & 1)
        for address in self.publication:
            cpu.mem_write(address, struct.pack("<I", previous_count))
        rng = random.Random(register_seed)
        for reg in REGISTERS[1:]:
            cpu.reg_write(reg, rng.getrandbits(32))
        cpu.reg_write(rv.UC_RISCV_REG_GP, GP)
        cpu.reg_write(rv.UC_RISCV_REG_SP, SP)
        cpu.reg_write(rv.UC_RISCV_REG_PRIV, 3)
        cpu.reg_write(rv.UC_RISCV_REG_MSTATUS, 0x1880)
        cpu.reg_write(rv.UC_RISCV_REG_MEPC, RESUME)
        initial_registers = tuple(cpu.reg_read(reg) for reg in REGISTERS)
        cpu.emu_start(ADC_VECTOR, RESUME, count=30000)
        require(cpu.reg_read(rv.UC_RISCV_REG_PC) == RESUME, "native ISR did not return to MEPC")
        registers = tuple(cpu.reg_read(reg) for reg in REGISTERS)
        require(registers == initial_registers, "native ISR did not restore all GPRs")
        final_ram = b"".join(bytes(cpu.mem_read(addr, size)) for addr, size in (
            (ACCUM - 8, 528), (FILTERED - 8, 144), (COUNTDOWN - 4, 12), (READY - 4, 12),
            (SP - 0x200, 0x220), (EOI, 4)))
        return {
            "instructions": self.count, "helper_instructions": self.helper_instructions,
            "longest_masked": self.longest_masked, "min_sp": self.min_sp, "vendor": self.vendor_trace,
            "registers": registers,
            "return_state": (cpu.reg_read(rv.UC_RISCV_REG_MSTATUS), cpu.reg_read(rv.UC_RISCV_REG_MEPC),
                             cpu.reg_read(rv.UC_RISCV_REG_PRIV)),
            "calls": self.calls, "writes": self.writes, "raw_reads": self.raw_reads,
            "accum_reads": self.accum_reads, "observations": self.observations,
            "final_ram": final_ram,
            "accumulators": struct.unpack("<64I", cpu.mem_read(ACCUM, 256)),
            "filtered": struct.unpack("<64H", cpu.mem_read(FILTERED, 128)),
            "guards": tuple(bytes(cpu.mem_read(addr, 8)) for addr in
                            (ACCUM - 8, RAW + 256, FILTERED - 8, FILTERED + 128)),
            "publication": self.publication_writes,
            "publication_values": tuple(struct.unpack("<I", cpu.mem_read(addr, 4))[0]
                                        for addr in self.publication),
            "expected_publication_value": (previous_count + 1) & MASK32,
        }


def expected_arrays(raw_words, prev, override):
    acc = tuple((value + (override.get(i, raw_words[i]) & 0xFFFF) - (value >> 2)) & MASK32
                for i, value in enumerate(prev))
    return acc, tuple((value >> 2) & 0xFFFF for value in acc)


def compare(before, after, name, raw, accum, filtered, countdown, seed,
            *, callback_updates=None, between_reads=None, observe=()):
    callback_updates = callback_updates or {}
    between_reads = between_reads or {}
    parameters = (raw, accum, filtered, countdown, seed, callback_updates, between_reads, observe)
    stock, candidate = (machine.run(*parameters) for machine in (before, after))
    for key in ("longest_masked", "min_sp", "vendor", "registers", "return_state", "calls", "writes",
                "raw_reads", "observations", "final_ram", "guards"):
        require(stock[key] == candidate[key], f"{name}: {key} differs")
    require(candidate["guards"] == (b"\xA5" * 8, b"\x5A" * 8, b"\xB6" * 8, b"\x6B" * 8),
            f"{name}: surrounding guards were overwritten")
    require(all(enabled for checkpoint, enabled, _ in candidate["observations"] if checkpoint),
            f"{name}: publication disabled native interrupt nesting")
    calls = [i for i in range(64) if abs((raw[i] & 0xFFFF) - filtered[i]) > 2400] if not countdown else []
    expected_calls = [(i // 32, (i // 4) % 8, i % 4,
                       int((raw[i] & 0xFFFF) - filtered[i] <= 2400), 0x224) for i in calls]
    require([event[:5] for event in candidate["calls"]] == expected_calls,
            f"{name}: native exceptional callback arguments or order differ from the model")
    updates = {i: callback_updates[i] for i in calls if i in callback_updates}
    if not countdown:
        updates.update(between_reads)
    expected_acc, expected_filtered = expected_arrays(raw, accum, updates)
    require(candidate["accumulators"] == expected_acc and candidate["filtered"] == expected_filtered,
            f"{name}: 32-bit math or output bytes differ from the independent model")
    write_ram = [item for item in candidate["writes"] if item[0] < SP - 0x200]
    expected_write_ram = [(READY, 4, 1)]
    for index, (v, f) in enumerate(zip(expected_acc, expected_filtered)):
        expected_write_ram.extend(((ACCUM + 4 * index, 4, v), (FILTERED + 2 * index, 2, f)))
    if countdown:
        expected_write_ram.append((COUNTDOWN, 4, countdown - 1))
    require(write_ram == expected_write_ram and candidate["writes"][-1] == (EOI, 4, 34),
            f"{name}: native publication, countdown or acknowledgement ordering changed")
    if after.publication:
        assert_publication(candidate, after.publication, name)
    expected_reads_per_accumulator = 1 if after.filter_optimized else 3
    expected_candidate_reads = [(ACCUM + 4 * i, 4) for i in range(64)
                                for _ in range(expected_reads_per_accumulator)]
    require(len(stock["accum_reads"]) == 192 and candidate["accum_reads"] == expected_candidate_reads,
            f"{name}: accumulator read order or count changed")
    reads_per_sample = 1 if countdown else 2
    expected_reads = [(RAW + 4 * index, 4) for index in range(64) for _ in range(reads_per_sample)]
    require(candidate["raw_reads"] == expected_reads, f"{name}: native source-read order or width changed")
    return {"fixture": name, "instructions_before": stock["instructions"],
            "instructions_after": candidate["instructions"], "notifications": len(calls),
            "helper_instructions_before": stock["helper_instructions"],
            "helper_instructions_after": candidate["helper_instructions"],
            "longest_masked_instructions": candidate["longest_masked"],
            "accumulator_reads_before": len(stock["accum_reads"]),
            "accumulator_reads_after": len(candidate["accum_reads"]),
            "raw_reads": len(stock["raw_reads"]), "stack_bytes": SP - stock["min_sp"],
            "interrupt_observation_points": list(observe)}


def assert_publication(trace, addresses, fixture):
    ready_index = next(i for i, write in enumerate(trace["writes"]) if write[:2] == (READY, 4))
    final_sample_index = max(i for i, write in enumerate(trace["writes"])
                             if write[0] == FILTERED + 126 or write[0] == COUNTDOWN)
    require(len(trace["publication"]) == 2, f"{fixture}: wrong ADC observation write count")
    started, finished = trace["publication"]
    next_value = trace["expected_publication_value"]
    require(started[:3] == (addresses[0], 4, next_value) and started[3] <= ready_index,
            f"{fixture}: invocation counter must advance before readiness")
    require(finished[:3] == (addresses[1], 4, next_value)
            and final_sample_index < finished[3] <= len(trace["writes"]) - 1,
            f"{fixture}: publication counter must advance after final sample and before IRQ acknowledgement")
    require(trace["publication_values"] == (next_value, next_value),
            f"{fixture}: ADC invocation/publication counters did not advance once")


def fixtures(before, after, exhaustive):
    rng = random.Random(0xAE640016)
    old = tuple(rng.getrandbits(32) for _ in range(64))
    stable = tuple((acc >> 2) & 0xFFFF for acc in old)
    raw = tuple((rng.getrandbits(16) << 16) | value for value in stable)
    rows = [
        compare(before, after, "normal_stable", raw, old, stable, 0, 1, observe=(0, 17, 63)),
        compare(before, after, "filter_only", raw, old, stable, 1, 2, observe=(0, 17, 63)),
        compare(before, after, "filter_only_max_countdown", raw, old, stable, MASK32, 3),
    ]
    # The six signed boundary values include both inclusive endpoints.
    half = (2401, 2400, 2399, -2399, -2400, -2401, 0, -30000)
    raw = tuple(((index * 977) << 16) | (30000 + half[index & 7]) for index in range(64))
    samples = (30000,) * 64
    acc_corners = (0, 1, 2, 3, 4, 0xFFFF, 0x10000, 0x7FFFFFFF, 0x80000000,
                   0xFFFFFFFC, 0xFFFFFFFD, 0xFFFFFFFE, MASK32)
    accum = tuple(acc_corners[index % len(acc_corners)] for index in range(64))
    rows.append(compare(before, after, "threshold_and_metadata", raw, accum, samples, 0, 4))
    rows.append(compare(before, after, "dma_changes_after_detection", raw, accum, samples, 0, 5,
                        callback_updates={i: 0x56780000 | (i * 433) for i in range(64)},
                        between_reads={i: 0x1200FFFF ^ i for i in range(64) if i % 3 == 0},
                        observe=(1, 32, 62)))
    # Every mux and channel triggers once in each direction on two consecutive
    # histories. A write to a fresh raw word can occur at either callback.
    for direction in (0, 1):
        raw = ((0xCECA0000 if direction else 0xAE64FFFF),) * 64
        samples = ((60000 if direction else 0),) * 64
        rows.append(compare(before, after, f"all_64_direction_{direction}", raw, accum, samples,
                            0, 6 + direction, callback_updates={i: 0xAE640000 | i
                                                              for i in (0, 31, 32, 63)}))
    historical_acc, historical_samples = accum, samples
    history_frames = 32
    for frame in range(history_frames):
        raw = tuple(rng.getrandbits(32) for _ in range(64))
        compare(before, after, "sequential filter history", raw, historical_acc, historical_samples,
                int(frame % 4 == 0), 0x10000 + frame)
        historical_acc, historical_samples = expected_arrays(raw, historical_acc, {})
    ordinary = Counter()
    if exhaustive:
        for start in range(0, 65536, 64):
            samples = tuple(range(start, start + 64))
            raw = tuple((rng.getrandbits(16) << 16) | value for value in samples)
            for countdown in (0, 1):
                case = compare(before, after, "exhaustive raw ramp", raw, accum, samples, countdown,
                               8 + start + countdown)
                ordinary[countdown] += len(samples)
                key = "filter_only" if countdown else "normal"
                ordinary[f"{key}_max_instructions_before"] = max(
                    ordinary[f"{key}_max_instructions_before"], case["instructions_before"])
                ordinary[f"{key}_max_instructions_after"] = max(
                    ordinary[f"{key}_max_instructions_after"], case["instructions_after"])
    coverage = {"sequential_history_frames": history_frames, "normal_raw_values": ordinary.pop(0, 0),
                "filter_only_raw_values": ordinary.pop(1, 0),
                **ordinary}
    return rows, coverage


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("factory", type=Path)
    cli.add_argument("baseline", type=Path)
    cli.add_argument("candidate", type=Path, help="Isolated v0.16 ADC filter candidate")
    cli.add_argument("--report", type=Path)
    cli.add_argument("--representative-only", action="store_true")
    cli.add_argument("--publication-manifest", type=Path,
                     help="Allow and verify combined image ADC entry/completion counters")
    cli.add_argument("--stock-filter", action="store_true",
                     help="Run the publication-only candidate with unchanged native filtering")
    opts = cli.parse_args()
    factory_sha, factory = read_container(opts.factory, FACTORY_SHA256)
    baseline_sha, baseline = read_container(opts.baseline, BASELINE_SHA256)
    candidate_sha, candidate = read_container(opts.candidate)
    publication = ()
    if opts.publication_manifest:
        manifest = json.loads(opts.publication_manifest.read_text(encoding="utf-8"))
        require(manifest["image_sha256"] == candidate_sha, "publication manifest describes another image")
        symbols = [manifest["symbols"][key] for key in PUBLICATION_SYMBOLS]
        publication = tuple(symbol["address"] for symbol in symbols)
        require(all(symbol["bytes"] in (0, 4) and 0x8A960 <= symbol["address"] < 0x8B960
                    and not symbol["address"] & 3 for symbol in symbols) and publication[1] == publication[0] + 4,
                "unexpected ADC observation storage")
        verify_publication_hooks(candidate, manifest)
    if opts.stock_filter and not publication:
        cli.error("--stock-filter requires --publication-manifest")
    filter_optimized = not opts.stock_filter
    signatures = check_relocation(factory, baseline, candidate, filter_optimized, publication)
    rows, coverage = fixtures(AdcReplay(baseline), AdcReplay(candidate, filter_optimized, publication),
                              not opts.representative_only)
    evidence = {"model": "Relocated RV32 vector through native mret with modeled MMIO, two vendor CSRs and the exceptional callback endpoint.",
                "factory_sha256": factory_sha, "baseline_sha256": baseline_sha,
                "candidate_sha256": candidate_sha, "patched_windows": signatures,
                "fixtures": rows, "exhaustive": coverage,
                "optimized_filter": filter_optimized,
                "publication_counters": dict(zip(PUBLICATION_SYMBOLS, map(hex, publication))),
                "physical_timing_measured": False}
    rendered = json.dumps(evidence, indent=2) + "\n"
    if opts.report:
        opts.report.write_text(rendered, encoding="utf-8")
    else:
        print(rendered, end="")


if __name__ == "__main__":
    main()
