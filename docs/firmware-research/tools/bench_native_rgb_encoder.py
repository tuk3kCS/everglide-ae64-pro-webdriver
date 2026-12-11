"""Compare the original and linked native 24-bit RGB encoders in RV32."""
import argparse
import json
import random
import statistics
from dataclasses import dataclass
from pathlib import Path

from unicorn import riscv_const as rv

from bench_native_rgb_rv32 import (
    ENCODE_BITS, ENCODER, ENCODER_PIXEL_BYTES, HDMA_CHEN, IMAGE, Fixture,
)

BASELINE = "959f5d70cdb07357a10df2b768f279c25e29171f373042fa5a57fe59b367ae8f"
DEFAULT_ALPHA = 0x8003A524
MAIN, STRIP = 0x8C388, 0x8BFF4
CHANNELS = ((MAIN, 68, 0x81058), (STRIP, 38, 0x81088))
GUARDS = 12
GPRS = tuple(getattr(rv, f"UC_RISCV_REG_X{r}") for r in range(32))


@dataclass(frozen=True)
class Case:
    group: str
    color: int
    gains: tuple[int, int, int] = (100, 100, 100)
    default: int = 8
    channel: int = 0
    pixel: int = 0
    destination: int | None = None
    dma: int = 0
    start_bit: int | None = None
    wide: bool = True


def bit_symbols(packed, start=23):
    return bytes(0xF8 if (packed >> bit) & 1 else 0xC0 for bit in range(start, -1, -1))


def packed_native(color, alpha, gains):
    # Reference the observed factory arithmetic, including its asymmetric
    # isolated low-red cutoff and overflow into neighboring packed lanes.
    channels = [(color >> shift & 255) * (alpha + 1) // 256 for shift in (16, 8, 0)]
    if max(channels) <= 8:
        return 0
    red, green, blue = (linear * gain for linear, gain in zip(channels, gains))
    preserve_red = red > 199 or green > 99 or blue > 99
    return (green // 100 << 16) | ((red // 100 if preserve_red else 0) << 8) | (blue // 100)


def cases():
    colors = (
        0, 0xFFFFFF, 0xFF0000, 0xFF00, 0xFF, 0x555555, 0xAAAAAA,
        *(1 << bit for bit in range(24)),
        *(value << shift for shift in (16, 8, 0) for value in (7, 8, 9, 10, 127, 128, 254)),
    )
    for color in colors:
        yield Case("explicit and default alpha", 0xFF000000 | color)
        yield Case("explicit and default alpha", color, default=0)
        yield Case("explicit and default alpha", color, default=5)
    for shift in (16, 8, 0):
        for level in range(256):
            yield Case("all isolated channel intensities", 0xFF000000 | level << shift)
    for alpha in range(256):
        yield Case("every alpha level", alpha << 24 | 0xE139BA, channel=alpha & 1)
    for channel, (_, count, _) in enumerate(CHANNELS):
        for pixel in range(count):
            yield Case("entire native buffer", 0xFF000000 | (pixel * 301117 + channel * 19391), channel=channel, pixel=pixel)
    for gray in (0, 7, 8, 9, 10, 11, 31, 127, 128, 254, 255):
        for gains in ((0, 0, 0), (1, 99, 101), (22, 11, 255), (100, 100, 100), (255, 255, 255)):
            for color in (gray << 16, gray << 8, gray, gray * 0x010101):
                yield Case("gain ratios and low cutoffs", 0xFF000000 | color, gains)
    seeded = random.Random(151)
    for _ in range(256):
        yield Case("random native settings", seeded.getrandbits(32),
                   tuple(seeded.randrange(256) for _ in range(3)),
                   default=seeded.randrange(32), channel=seeded.randrange(2), pixel=seeded.randrange(38))
    for channel, (base, count, _) in enumerate(CHANNELS):
        for dma in (1, 2, 3, 0x80000001):
            yield Case("busy HDMA", 0xFF1234EE, channel=channel, pixel=count-1, dma=dma, wide=False)
        yield Case("other HDMA channel", 0xFFFFAB0C, channel=channel, dma=4)
        for shift in (1, 2, 3):
            yield Case("misaligned destination", 0xFFFF8E43, destination=base + shift, wide=False)
        for destination in (base - 4, base + count * ENCODER_PIXEL_BYTES - 4, 0x94000 + channel * 0x40):
            yield Case("outside encoded buffer", 0xFFBB7829, destination=destination, wide=False)
    for start in (0, 1, 7, 11, 22, 24, 31):
        yield Case("displaced loop fallback", 0x7653AFC1, pixel=4, start_bit=start, wide=False)


class Probe(Fixture):
    def __init__(self, directory):
        super().__init__(directory)
        self.writes = []

    def store(self, machine, access, address, size, value, data):
        self.writes.append((address, size, value))
        super().store(machine, access, address, size, value, data)

    def run_case(self, case):
        base, _, controls = CHANNELS[case.channel]
        destination = case.destination if case.destination is not None else base + case.pixel * ENCODER_PIXEL_BYTES
        start = 23 if case.start_bit is None else case.start_bit
        length = start+1
        self.machine.mem_write(destination-GUARDS, bytes([0x57])*(2*GUARDS+length))
        self.write(HDMA_CHEN, case.dma, 4)
        for number, register in enumerate(GPRS[3:], 3):
            if register != rv.UC_RISCV_REG_GP:
                self.machine.reg_write(register, (number*0x9E3779B1) & 0xFFFFFFFF)
        if case.start_bit is None:
            index = case.pixel if case.destination is None else 0
            if case.destination is None:
                self.write(controls, 0x8003C020 if case.channel == 0 else 0x8003C054, 4)
            else:
                descriptor = 0x940C0
                self.write(controls, descriptor, 4)
                self.write(descriptor+0x14, destination, 4)
            self.write(controls+7, case.default)
            self.machine.mem_write(controls+0x2C, bytes(case.gains))
            for register, value in ((rv.UC_RISCV_REG_A0, index), (rv.UC_RISCV_REG_A1, case.color),
                                    (rv.UC_RISCV_REG_A2, controls)):
                self.machine.reg_write(register, value)
            alpha = case.color >> 24 or self.machine.mem_read(DEFAULT_ALPHA + case.default, 1)[0]
            packed = packed_native(case.color, alpha, case.gains)
            entry = ENCODER
        else:
            packed = case.color
            for register, value in ((rv.UC_RISCV_REG_A0, destination), (rv.UC_RISCV_REG_A1, 0xFFFFFFFF),
                                    (rv.UC_RISCV_REG_A4, start), (rv.UC_RISCV_REG_A5, packed),
                                    (rv.UC_RISCV_REG_A6, 1)):
                self.machine.reg_write(register, value)
            entry = ENCODE_BITS
        self.writes.clear()
        stats = self.call(entry)
        expected = bit_symbols(packed, start)
        output = bytes(self.machine.mem_read(destination-GUARDS, 2*GUARDS+length))
        if output != bytes([0x57])*GUARDS+expected+bytes([0x57])*GUARDS:
            raise ValueError(f"Native encoder output or adjacent guard differs in {case}")
        if [item[1:] for item in self.encoder_entries] != [(packed,destination)]:
            raise ValueError(f"Packed input or computed destination differs in {case}")
        addresses = [addr + offset for addr, size, _ in self.writes for offset in range(size)]
        if addresses != list(range(destination, destination+length)):
            raise ValueError(f"Unexpected encoder write order, width or RAM side effect in {case}")
        if stats.get("irq_masked_instructions", 0) or stats.get("stack_bytes", 0):
            raise ValueError(f"Native encoder uses stack or masks interrupts in {case}")
        if self.machine.reg_read(rv.UC_RISCV_REG_MSTATUS) != 8:
            raise ValueError(f"Native encoder changes MSTATUS in {case}")
        return stats, tuple(self.machine.reg_read(reg) for reg in GPRS)


def describe(values):
    ordered = sorted(values)
    return {"min": ordered[0], "median": statistics.median(ordered), "max": ordered[-1]}


def compare(baseline, candidate):
    before, after = Probe(baseline), Probe(candidate)
    if before.sha != BASELINE:
        raise ValueError("Expected the pinned v0.15 baseline")
    table = after.symbols["led_encode_lut"] - IMAGE
    if after.image[table:table+64] != b"".join(bit_symbols(value, 3) for value in range(16)):
        raise ValueError("Linked flash read-only table does not encode the 16 expected nibbles")
    groups = {}
    for case in cases():
        old, original_gprs = before.run_case(case)
        new, optimized_gprs = after.run_case(case)
        if original_gprs != optimized_gprs:
            differences = [f"x{i}" for i in range(32) if original_gprs[i] != optimized_gprs[i]]
            raise ValueError(f"Changed architectural registers {', '.join(differences)} in {case}")
        count = (23 if case.start_bit is None else case.start_bit)+1
        if old["encoded_output_1_byte_stores"] != count:
            raise ValueError(f"Baseline must expose original byte-oriented output in {case}")
        size, expected = (4, 6) if case.wide else (1, count)
        if new.get(f"encoded_output_{size}_byte_stores") != expected or new["encoded_output_stores"] != expected:
            raise ValueError(f"Native guard sent output to an unexpected path in {case}")
        if new.get("encoding_stage_flash_loads", 0) != (6 if case.wide else 0):
            raise ValueError(f"Unexpected flash access pattern in {case}")
        reads_hdma = case.destination is None and case.start_bit is None
        if new.get("encoding_stage_hdma_reads", 0) != int(reads_hdma):
            raise ValueError(f"Unexpected HDMA status access pattern in {case}")
        groups.setdefault(case.group, []).append((old, new))
    keys = (
        "encoder_instructions", "encoding_stage_instructions", "encoded_output_stores",
        "encoding_stage_flash_loads", "encoding_stage_hdma_reads",
    )
    return {
        "baseline_sha256": before.sha, "candidate_sha256": after.sha,
        "model": "Linked RV32 instructions, seeded native controls and RAM. HDMA ownership is modeled.",
        "native_encoder_comparisons": sum(len(rows) for rows in groups.values()),
        "compared": "Packed color, output and guard bytes, ordered writes, all 32 GPRs, MSTATUS and return state.",
        "groups": {group: {
            "comparisons": len(rows),
            **{label: {key: describe([pair[index].get(key, 0) for pair in rows]) for key in keys}
               for index, label in enumerate(("before", "after"))},
        } for group, rows in groups.items()},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    evidence = compare(args.baseline, args.candidate)
    args.report.write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
