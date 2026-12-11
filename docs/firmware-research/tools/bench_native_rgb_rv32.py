"""Replay the linked Fn overlay and factory compositor in a RAM model.

Use Unicorn 2.1.4. The send and blocking delay calls are modeled boundaries.
The captured encoded bytes describe the native submission, not a DMA transfer.
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import struct
import zlib

from unicorn import (
    UC_ARCH_RISCV, UC_MODE_RISCV32, UC_HOOK_CODE, UC_HOOK_MEM_READ,
    UC_HOOK_MEM_WRITE, Uc,
)
from unicorn.riscv_const import (
    UC_RISCV_REG_A0, UC_RISCV_REG_A1, UC_RISCV_REG_A2, UC_RISCV_REG_GP,
    UC_RISCV_REG_MSTATUS, UC_RISCV_REG_PC, UC_RISCV_REG_RA, UC_RISCV_REG_SP,
)

RAM, IMAGE, STOP, STACK = 0x80000, 0x80020000, 0x70000000, 0x98C00
PIXELS, LAYER, PROFILE, FLAGS = 0x8D084, 0x82B9D, 0x82BA8, 0x8D2D0
STOCK_RENDER, COMPOSITOR = 0x8003556A, 0x8002B536
SEND, DELAY = 0x80033B6A, 0x80033BB6
BASELINE = "72f8d6310c7a720faec6b1905b002f68d96e4ad794ce8a65d594071e8c3c691d"


def expected(color):
    red = (color >> 11) & 31
    green = (color >> 5) & 63
    blue = color & 31
    return 0xFF000000 | ((red * 8 + red // 4) << 16) | ((green * 4 + green // 16) << 8) | (blue * 8 + blue // 4)


class Fixture:
    def __init__(self, directory, stub_renderer=False):
        self.manifest = json.loads((directory / "build-manifest.json").read_bytes())
        self.symbols = {name: info["address"] for name, info in self.manifest["symbols"].items()}
        self.image = (directory / self.manifest["image"]).read_bytes()
        self.sha = hashlib.sha256(self.image).hexdigest()
        if self.sha != self.manifest["image_sha256"]:
            raise ValueError(f"Image manifest mismatch in {directory}")
        self.machine = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
        for address, size in ((RAM, 0x1A000), (IMAGE, 0xE0000), (STOP, 0x1000), (0xF00D0000, 0x1000)):
            self.machine.mem_map(address, size)
        self.machine.mem_write(IMAGE, self.image)
        self.machine.mem_write(0x80300, self.image[0x1CC00:0x1CE98])
        self.machine.reg_write(UC_RISCV_REG_GP, 0x80B00)
        self.write(0x81058, 0x8003C020, 4)
        self.write(0x81088, 0x8003C054, 4)
        self.machine.mem_write(0x81084, bytes([100, 100, 100]))
        self.machine.mem_write(0x810B4, bytes([100, 100, 100]))
        occupied = self.image[0x1B734:0x1B830]
        for slot in range(126):
            if occupied[slot * 2 + 1]:
                self.write(0x82BB8 + slot * 72, 1)
            for layer in range(4):
                action = (0x04, 1, 0xF101, 0xF306, 0xF205)[(slot + layer) % 5]
                self.write(0x84F28 + slot * 46 + layer * 2, action, 2)
        self.stub_renderer = stub_renderer
        self.colors = self.symbols["fn_colors"]
        self.stats = Counter()
        self.packets = []
        self.measure = True
        self.machine.hook_add(UC_HOOK_CODE, self.step)
        self.machine.hook_add(UC_HOOK_MEM_READ, self.read)
        self.machine.hook_add(UC_HOOK_MEM_WRITE, self.store)

    def write(self, address, value, size=1):
        self.machine.mem_write(address, value.to_bytes(size, "little"))

    def step(self, machine, address, _size, _data):
        if address == DELAY:
            self.stats["native_delays"] += 1
        elif address == SEND:
            channel, start, length = (machine.reg_read(r) for r in
                                      (UC_RISCV_REG_A0, UC_RISCV_REG_A1, UC_RISCV_REG_A2))
            expected_region = (0x8C388, 0x661) if channel == 0 else (0x8BFF4, 0x391)
            if (start, length) != expected_region or channel not in (0, 1):
                raise ValueError(f"Unexpected modeled LED DMA region {channel}, {start:#x}, {length:#x}")
            self.packets.append((channel, start, length, hashlib.sha256(machine.mem_read(start, length)).hexdigest()))
        elif address == STOCK_RENDER and self.stub_renderer:
            machine.mem_write(PIXELS, bytes([0x55]) * 360)
            self.stats["factory_renderer_calls"] += 1
        else:
            if self.measure:
                self.stats["instructions"] += 1
                if STOCK_RENDER <= address < 0x80035906:
                    self.stats["factory_renderer_body_instructions"] += 1
                if address == STOCK_RENDER:
                    self.stats["factory_renderer_calls"] += 1
                if address == self.symbols["board_fn_render_hook"]:
                    self.stats["custom_wrapper_calls"] += 1
                if not machine.reg_read(UC_RISCV_REG_MSTATUS) & 8:
                    self.stats["irq_masked_instructions"] += 1
                self.stats["stack_bytes"] = max(self.stats["stack_bytes"], STACK - machine.reg_read(UC_RISCV_REG_SP))
            return
        machine.reg_write(UC_RISCV_REG_PC, machine.reg_read(UC_RISCV_REG_RA))

    def read(self, _machine, _access, address, size, _value, _data):
        if not self.measure:
            return
        if self.colors <= address < self.colors + 540:
            self.stats["rgb565_source_loads"] += 1
            self.stats[f"rgb565_{size}_byte_loads"] += 1
        if RAM <= address < RAM + 0x1A000:
            self.stats["ram_reads"] += 1
        if PIXELS <= address < PIXELS + 360:
            self.stats["frame_reads"] += 1
        if IMAGE <= address < IMAGE + len(self.image):
            self.stats["flash_reads"] += 1

    def store(self, machine, _access, address, _size, _value, _data):
        if not self.measure:
            return
        if RAM <= address < RAM + 0x1A000:
            self.stats["ram_writes"] += 1
        if PIXELS <= address < PIXELS + 360:
            self.stats["frame_writes"] += 1
            pc = machine.reg_read(UC_RISCV_REG_PC)
            if pc >= 0x8003D000:
                self.stats["custom_overlay_writes"] += 1

    def load_profile(self, profile, colors, enabled=7):
        body = b"".join(struct.pack("<90H", *row) for row in colors) + bytes((enabled, 0, 0, 0))
        header = b"FNR2" + struct.pack("<BBHI", 2, profile, 544, 2)
        self.machine.mem_write(0x800B3700 + profile * 0x4000,
                               header + struct.pack("<I", zlib.crc32(header + body)) + body)
        self.write(PROFILE, profile)
        self.call(self.symbols["fn_load_current"])

    def call(self, address):
        self.stats = Counter()
        self.packets = []
        for register, value in ((UC_RISCV_REG_SP, STACK), (UC_RISCV_REG_RA, STOP), (UC_RISCV_REG_MSTATUS, 8)):
            self.machine.reg_write(register, value)
        self.machine.emu_start(address, STOP, count=500000)
        if self.machine.reg_read(UC_RISCV_REG_PC) != STOP or self.machine.reg_read(UC_RISCV_REG_SP) != STACK:
            raise ValueError(f"Renderer did not return correctly from {address:#x}")
        self.stats["native_sends"] = len(self.packets)
        return dict(sorted(self.stats.items()))

    def render(self, layer=1, active=True, compositor=False, calibration=False):
        self.write(LAYER, layer)
        self.write(FLAGS, (0x20 if active else 0) | (4 if calibration else 0), 4)
        return self.call(COMPOSITOR if compositor else self.symbols["board_fn_render_hook"])

    def frame(self):
        return struct.unpack("<90I", self.machine.mem_read(PIXELS, 360))

    def native_state(self):
        native = bytearray(self.machine.mem_read(RAM, 0x8A960 - RAM))
        # Relocated USB callback pointers are unrelated to rendering. Compare
        # their semantic targets and normalize the linked addresses.
        for address in (0x80304, 0x8030C):
            offset = address - RAM
            target = struct.unpack_from("<I", native, offset)[0]
            if target != self.symbols["board_keyboard_complete"]:
                raise ValueError("Unexpected boot/NKRO callback identity")
            struct.pack_into("<I", native, offset, 0)
        return (bytes(native),
                bytes(self.machine.mem_read(0x8B960, 0x98000 - 0x8B960)),
                bytes(self.machine.mem_read(0xF00D0000, 0x1000)))


def profile_data(profile):
    return [[(position * 421 + (layer + 1) * 10007 + profile * 29759) & 65535
             for position in range(90)] for layer in range(3)]


def check_entire_color_space(before, after):
    colors = profile_data(0)
    for fixture in (before, after):
        fixture.load_profile(0, colors)
        fixture.measure = False
        fixture.write(LAYER, 1)
        fixture.write(FLAGS, 0x20, 4)
    for start in range(0, 65536, 45):
        values = []
        for index in range(start, start + 45):
            values.extend((index & 65535, (index * 40503 + 0xBB67) & 65535))
        wanted = tuple(expected(color) for color in values)
        for fixture in (before, after):
            fixture.machine.mem_write(fixture.colors, struct.pack("<90H", *values))
            fixture.call(fixture.symbols["board_fn_render_hook"])
            if fixture.frame() != wanted:
                raise ValueError(f"ARGB expansion differs starting at RGB565 {start:#06x}")
    return 65536


def compare(before_path, after_path, exhaustive):
    before, after = (Fixture(p) for p in (before_path, after_path))
    if before.sha != BASELINE:
        raise ValueError("Expected pinned v0.14.7 comparison baseline")
    fixtures = (before, after)
    results = {}
    for f in fixtures:
        f.load_profile(0, profile_data(0))
    for label, options in (
        ("stock renderer + custom overlay", {}),
        ("full native compositor, static Fn", {"compositor": True}),
        ("full native compositor, no Fn", {"compositor": True, "active": False}),
        ("full native compositor, calibration", {"compositor": True, "calibration": True}),
    ):
        results[label] = dict(zip(("before", "after"), (f.render(**options) for f in fixtures)))
        if before.native_state() != after.native_state() or before.packets != after.packets:
            raise ValueError(f"Native or encoded output changed in {label}")

    checks = 0
    for profile in range(4):
        colors = profile_data(profile)
        for fixture in fixtures:
            fixture.load_profile(profile, colors, enabled=3 if profile == 3 else 7)
        for layer in range(1, 4):
            for frame in range(3):
                wanted = tuple(expected(color) for color in colors[layer - 1])
                for fixture in fixtures:
                    fixture.write(0x8D2F4, 20 + frame * 10, 4)
                    fixture.write(0x8105F, (0, 5, 9)[frame])
                    # Alternate factory effect inputs, including the separate strip.
                    fixture.machine.mem_write(0x8CC4C, bytes((profile + frame + 11 * n) % 256 for n in range(360)))
                    fixture.machine.mem_write(0x8C9EC, bytes((layer + frame + 7 * n) % 256 for n in range(152)))
                    fixture.render(layer=layer, compositor=True)
                    if (profile, layer) != (3, 3) and fixture.frame() != wanted:
                        raise ValueError("Wrong profile or layer color in native composition")
                if before.native_state() != after.native_state() or before.packets != after.packets:
                    raise ValueError(f"Native or encoded output changed in {profile=}, {layer=}, {frame=}")
                checks += 1
    stubbed = [Fixture(p, stub_renderer=True) for p in (before_path, after_path)]
    for fixture in stubbed:
        fixture.load_profile(0, profile_data(0))
    results["isolated custom overlay"] = dict(zip(("before", "after"), (f.render() for f in stubbed)))
    verified_colors = check_entire_color_space(*stubbed) if exhaustive else 0
    return {
        "baseline_sha256": before.sha, "candidate_sha256": after.sha,
        "candidate_size": after.manifest["image_bytes"],
        "native_profile_layer_compositions": checks,
        "all_rgb565_colors_in_each_lane": verified_colors,
        "model": "Linked RV32, initialized factory data and synthetic LED state. LED send and delay boundaries modeled.",
        "workloads": results,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("--report", type=Path)
    parser.add_argument("--exhaustive", action="store_true")
    args = parser.parse_args()
    result = json.dumps(compare(args.baseline, args.candidate, args.exhaustive), indent=2) + "\n"
    if args.report:
        args.report.write_text(result, encoding="utf-8")
    else:
        print(result, end="")


if __name__ == "__main__":
    main()
