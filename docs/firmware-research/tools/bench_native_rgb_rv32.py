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
    UC_RISCV_REG_A0, UC_RISCV_REG_A1, UC_RISCV_REG_A2, UC_RISCV_REG_A5, UC_RISCV_REG_GP,
    UC_RISCV_REG_MSTATUS, UC_RISCV_REG_PC, UC_RISCV_REG_RA, UC_RISCV_REG_SP,
)

RAM, IMAGE, STOP, STACK = 0x80000, 0x80020000, 0x70000000, 0x98C00
PIXELS, LAYER, PROFILE, FLAGS = 0x8D084, 0x82B9D, 0x82BA8, 0x8D2D0
STOCK_RENDER, COMPOSITOR = 0x8003556A, 0x8002B536
ENCODER, ENCODE_BITS = 0x8002B456, 0x8002B4F0
SEND, DELAY = 0x80033B6A, 0x80033BB6
BASELINES = {
    "6f1e2224f4616eb6e314b4ec18950fbf6e7fc37d6095829606268fb1a1f9b1da",
    "72f8d6310c7a720faec6b1905b002f68d96e4ad794ce8a65d594071e8c3c691d",
    "959f5d70cdb07357a10df2b768f279c25e29171f373042fa5a57fe59b367ae8f",
    "ce0da1ecf5e32da4e7d0161e8d43f8340e79acdb48019c2f0b9f56152a5dcbb7",
}
ENCODER_CALLERS = {0x8002B856: "main_matrix", 0x8002B86E: "main_linear", 0x8002B8D4: "strip"}
ENCODER_PIXEL_BYTES = 24
HDMA_CHEN = 0xF00C8034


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
        for address, size in ((RAM, 0x1A000), (IMAGE, 0xE0000), (STOP, 0x1000),
                              (HDMA_CHEN & ~0xFFF, 0x1000), (0xF00D0000, 0x1000)):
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
        self.led_events = []
        self.encoder_entries = []
        self.encoder_return = None
        self.encoding_bits = False
        self.measure = True
        self.machine.hook_add(UC_HOOK_CODE, self.step)
        self.machine.hook_add(UC_HOOK_MEM_READ, self.read)
        self.machine.hook_add(UC_HOOK_MEM_WRITE, self.store)

    def write(self, address, value, size=1):
        self.machine.mem_write(address, value.to_bytes(size, "little"))

    def track_encoder(self, machine, address):
        if address == self.encoder_return:
            self.encoder_return = None
            self.encoding_bits = False
        if address == ENCODER:
            self.encoder_return = machine.reg_read(UC_RISCV_REG_RA)
            self.stats["native_encoder_calls"] += 1
            caller = ENCODER_CALLERS.get(self.encoder_return, "direct")
            self.stats[f"{caller}_encoder_calls"] += 1
        if address == ENCODE_BITS and self.encoder_return is None:
            self.encoder_return = machine.reg_read(UC_RISCV_REG_RA)
        if self.encoder_return is not None:
            self.stats["encoder_instructions"] += 1
            caller = ENCODER_CALLERS.get(self.encoder_return, "direct")
            if address == ENCODE_BITS and not self.encoding_bits:
                packed, destination = (machine.reg_read(r) for r in (UC_RISCV_REG_A5, UC_RISCV_REG_A0))
                self.encoder_entries.append((self.encoder_return, packed, destination))
                self.encoding_bits = True
            if self.encoding_bits:
                self.stats["encoding_stage_instructions"] += 1
                self.stats[f"{caller}_encoding_stage_instructions"] += 1
            self.stats[f"{caller}_encoder_instructions"] += 1

    def step(self, machine, address, _size, _data):
        if address == DELAY:
            self.stats["native_delays"] += 1
            self.led_events.append(("delay", machine.reg_read(UC_RISCV_REG_A0)))
        elif address == SEND:
            channel, start, length = (machine.reg_read(r) for r in
                                      (UC_RISCV_REG_A0, UC_RISCV_REG_A1, UC_RISCV_REG_A2))
            expected_region = (0x8C388, 0x661) if channel == 0 else (0x8BFF4, 0x391)
            if (start, length) != expected_region or channel not in (0, 1):
                raise ValueError(f"Unexpected modeled LED DMA region {channel}, {start:#x}, {length:#x}")
            payload = machine.mem_read(start, length)
            if payload[-1] != 0:
                raise ValueError(f"Nonzero modeled LED terminator for channel {channel}")
            self.led_events.append(("send", channel, start, length))
            self.packets.append((channel, start, length, hashlib.sha256(payload).hexdigest()))
        elif address == STOCK_RENDER and self.stub_renderer:
            machine.mem_write(PIXELS, bytes([0x55]) * 360)
            self.stats["factory_renderer_calls"] += 1
        else:
            if self.measure:
                self.track_encoder(machine, address)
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
            if self.encoding_bits:
                self.stats["encoding_stage_flash_loads"] += 1
        if address == HDMA_CHEN and self.encoding_bits:
            self.stats["encoding_stage_hdma_reads"] += 1

    def store(self, machine, _access, address, size, _value, _data):
        if not self.measure:
            return
        if RAM <= address < RAM + 0x1A000:
            self.stats["ram_writes"] += 1
        if self.encoding_bits:
            self.stats["encoded_output_stores"] += 1
            self.stats[f"encoded_output_{size}_byte_stores"] += 1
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
        self.led_events = []
        self.encoder_entries = []
        self.encoder_return = None
        self.encoding_bits = False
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
        stats = self.call(COMPOSITOR if compositor else self.symbols["board_fn_render_hook"])
        if compositor:
            expected_events = [("send", 0, 0x8C388, 0x661), ("delay", 4), ("send", 1, 0x8BFF4, 0x391)]
            if self.led_events != expected_events:
                raise ValueError("Native LED submission order changed")
            expected_destinations = [0x8C388 + pixel * ENCODER_PIXEL_BYTES for pixel in range(68)]
            expected_destinations += [0x8BFF4 + pixel * ENCODER_PIXEL_BYTES for pixel in range(38)]
            if [destination for _, _, destination in self.encoder_entries] != expected_destinations:
                raise ValueError("Native LED pixel write order changed")
        return stats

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
                bytes(self.machine.mem_read(HDMA_CHEN & ~0xFFF, 0x1000)),
                bytes(self.machine.mem_read(0xF00D0000, 0x1000)))

    def rgb_state(self):
        return self.native_state(), self.packets, self.encoder_entries, self.led_events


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
    if before.sha not in BASELINES:
        raise ValueError("Expected a pinned RGB comparison baseline")
    fixtures = (before, after)
    results = {}
    for f in fixtures:
        f.load_profile(0, profile_data(0))
    for label, hdma, options in (
        ("stock renderer + custom overlay", 0, {}),
        ("full native compositor, static Fn", 0, {"compositor": True}),
        ("full native compositor, no Fn", 0, {"compositor": True, "active": False}),
        ("full native compositor, calibration", 0, {"compositor": True, "calibration": True}),
        ("full native compositor, LED HDMA busy", 1, {"compositor": True, "active": False}),
    ):
        for fixture in fixtures:
            fixture.write(HDMA_CHEN, hdma, 4)
        results[label] = dict(zip(("before", "after"), (f.render(**options) for f in fixtures)))
        if before.rgb_state() != after.rgb_state():
            raise ValueError(f"Native or encoded output changed in {label}")
        results[label]["native_submission_order"] = before.led_events
    for fixture in fixtures:
        fixture.write(HDMA_CHEN, 0, 4)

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
                if before.rgb_state() != after.rgb_state():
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
