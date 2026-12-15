"""AE64 Pro v0.17.6-beta linked lighting replay. Python 3, Unicorn 2.1.4.
No physical device access. The emitter and USB peripherals are software models.
"""
import argparse
from functools import lru_cache
import hashlib
import json
from pathlib import Path
import struct
import zlib

import unicorn as uc
from unicorn import riscv_const as reg
from bench_native_rgb_rv32 import Fixture, profile_data
import bench_native_scanner_rv32 as scanner
from bench_v0175_writeback_rv32 import submit, retire, irq, IOC, WIDTHS
from bench_native_usb_dma_rv32 import RETURN

ROOT = Path(__file__).resolve().parents[3] / "firmware"
FACTORY = (ROOT / "XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin").read_bytes()
NOZY = (ROOT / "custom/nozyslay/AE64-Pro-v0.1.0.0-NozySlay.bin").read_bytes()
ENDGAME = (ROOT / "AE64-Pro-v0.17.5.1-Endgame.bin").read_bytes()
BASE, CTX, CFG, PIX = 0x80020000, 0x80c08, 0x81058, 0x8d084
STACK, STOP = 0x98c00, 0x70000000
KEYS = [i for i in range(126) if FACTORY[0x1b734 + 2*i + 1]]
COLORS = (0, 0xff3896d5, 0xff0000ff, 0xff00ff00, 0xffff0000, 0xffffff, 0x000000, 0x7eb47399)
SAVED = [getattr(reg, f"UC_RISCV_REG_S{i}") for i in range(12)]


def digest(data):
    return hashlib.sha256(data).hexdigest()


def load(folder):
    meta = json.loads((folder / "build-manifest.json").read_bytes())
    data = (folder / meta["image"]).read_bytes()
    assert digest(data) == meta["image_sha256"]
    assert struct.unpack_from("<5I", data) == (0xbeaf5aa5, 0x30000a, 4096, len(data)-4096, zlib.crc32(data[4096:]))
    return meta, data


def configure(m, mode, speed=60, palette=0, direction=0, strip=False):
    m.mem_write(CFG, struct.pack("<I7B", 0x8003c054 if strip else 0x8003c020,
                                255, 1, mode-1, 100, speed, direction, palette))
    m.mem_write(CFG+12, struct.pack("<8I", *COLORS))


def arguments(m, stack, stop):
    for r, value in ((reg.UC_RISCV_REG_A0, CFG), (reg.UC_RISCV_REG_A1, CTX),
                     (reg.UC_RISCV_REG_SP, stack), (reg.UC_RISCV_REG_RA, stop),
                     (reg.UC_RISCV_REG_MSTATUS, 8), (reg.UC_RISCV_REG_GP, 0x80b00)):
        m.reg_write(r, value)


class Board:
    def __init__(self, data, mode=20, speed=60, palette=0, direction=0, strip=False):
        m = self.m = uc.Uc(uc.UC_ARCH_RISCV, uc.UC_MODE_RISCV32)
        m.mem_map(BASE, 0x40000)
        m.mem_write(BASE, data)
        m.mem_protect(BASE, 0x40000, uc.UC_PROT_READ | uc.UC_PROT_EXEC)
        m.mem_map(0x80000, 0x1a000)
        m.mem_map(STOP, 4096)
        m.mem_write(0x80300, data[0x1cc00:0x1ce98])
        for r in SAVED:
            m.reg_write(r, 0xabc000 + r)
        for slot in KEYS:
            m.mem_write(0x82bb8 + slot*72, bytes([1])+bytes(8)+bytes([11]))
        configure(m, mode, speed, palette, direction, strip)
        self.area = (0x8cbb4, 152) if strip else (PIX, 360)
        self.frame()

    def key(self, slot, state):
        self.m.mem_write(0x82bb8 + slot*72 + 9, bytes([state]))

    def frame(self, entry=0xb258):
        m = self.m
        arguments(m, STACK, STOP)
        m.emu_start(BASE+entry, STOP, count=500000)
        assert m.reg_read(reg.UC_RISCV_REG_PC) == STOP and m.reg_read(reg.UC_RISCV_REG_SP) == STACK
        return bytes(m.mem_read(*self.area))

    def count(self):
        return int.from_bytes(self.m.mem_read(CTX+0xa6, 2), "little")


@lru_cache(maxsize=8)
def fixture(image, mode, speed, palette):
    b = Board(image, mode, speed, palette)
    return b, bytes(b.m.mem_read(0x80000, 0x1a000)), b.m.context_save()


def solo(image, mode, key, speed, palette):
    b, ram, registers = fixture(image, mode, speed, palette)
    b.m.mem_write(0x80000, ram)
    b.m.context_restore(registers)
    b.key(key, 1)
    frames = []
    for t in range(96):
        if t == 3:
            b.key(key, 11)
        frames.append(b.frame())
    assert not any(frames[-1])
    return frames


def rank(color):
    return max(color & 255, color >> 8 & 255, color >> 16 & 255), bool(color)


def multi(data, mode, events, speed, palette):
    ref = [(start, solo(FACTORY, mode, key, speed, palette)) for start, key in events]
    boards = [Board(d, mode, speed, palette) for d in (FACTORY, data, NOZY)]
    different = 0
    for t in range(96 + events[-1][0]):
        for start, key in events:
            if t in (start, start+1):
                for b in boards:
                    b.key(key, 1 if t == start else 11)
        frames = [struct.unpack("<90I", f[t-s]) for s, f in ref if 0 <= t-s < 96]
        composed = [max(reversed(colors), key=rank) for colors in zip(*frames)]
        original, actual, nozy = [b.frame() for b in boards]
        assert actual == struct.pack("<90I", *composed), (mode, events, speed, palette, t)
        assert nozy == (actual if mode == 20 else original)
        different += original != actual
    assert not boards[1].count()
    return t + 1, different


def stress(data, mode):
    b = Board(data, mode)
    for key in KEYS:
        b.key(key, 1)
    b.frame()
    assert b.count() == 12
    assert b.m.mem_read(CTX+0xa8, 24)[::2] == bytes((k//21)*16 + (k%21) for k in KEYS[:12])
    for _ in range(100):
        b.frame()
    assert b.count() == 0  # No deferred held-key queue.
    b.key(21, 11)
    b.frame()
    b.key(21, 1)
    b.frame()
    assert b.count() == 1
    for alternate in (17, 18, 19 if mode == 20 else 20, 1):
        for effect in (alternate, mode):
            b.m.mem_write(CFG+6, bytes([effect-1]))
            b.frame()
        assert b.count() == 0
    for t in range(1000):
        b.key(KEYS[t % 64], 1)
        b.key(KEYS[(t-9) % 64], 11)
        b.m.mem_write(CFG+8, bytes([t % 101, t % 2, t % 8]))
        b.frame()
        assert b.count() <= 12
    for _ in range(100):
        b.frame()
    assert b.count() == 0
    return 1000


def benchmark(image, mode, n, guard):
    b = Board(image, mode)
    for key in KEYS[:n]:
        b.key(key, 1)
    for _ in range(31):
        b.frame()
    count, masked, depth, writes = 0, 0, 0, set()

    def step(m, *_):
        nonlocal count, depth, masked
        count += 1
        depth = max(depth, STACK - m.reg_read(reg.UC_RISCV_REG_SP))
        masked += not m.reg_read(reg.UC_RISCV_REG_MSTATUS) & 8

    def write(_, access, address, size, value, data):
        writes.update(range(address, address+size))

    b.m.hook_add(uc.UC_HOOK_CODE, step)
    b.m.hook_add(uc.UC_HOOK_MEM_WRITE, write)
    b.m.ctl_flush_tb()
    b.frame(0xac78 if mode == 19 else 0xaf52)
    assert count > 1000 and not masked
    for r in SAVED:
        assert b.m.reg_read(r) == 0xabc000 + r
    if guard:
        assert depth <= 192
        assert all(STACK-depth <= a < STACK or PIX <= a < PIX+360 or CTX <= a < CTX+4 or
                   CTX+0x28 <= a < CTX+0xc0 for a in writes)
    return {"instructions": count, "stack_span_bytes": depth, "irq_masked": masked}


def unaffected(data, stable):
    total = 0
    for strip, limit in ((False, 18), (True, 5)):
        for mode in range(1, limit+1):
            for speed, direction, palette in ((20, 0, 1), (100, 1, 2)):
                boards = [Board(d, mode, speed, palette, direction, strip)
                          for d in (FACTORY, stable, data)]
                for t in range(24):
                    for b in boards:
                        b.key(21, (0, 3, 1, 11)[t % 4])
                        b.key(34, (0, 3, 11)[t % 3])
                        b.m.mem_write(0x8d2f4, struct.pack("<I", 100 + 17*t))
                    assert len({b.frame() for b in boards}) == 1, (strip, mode, t)
                    total += 1
    return total

def output(stable, beta):
    machines = [Fixture(d) for d in (stable, beta)]
    packets = set()
    total = 0
    for profile in range(4):
        for mode in (19, 20):
            for fx in machines:
                fx.load_profile(profile, profile_data(profile))
                fx.write(0x82bb8 + 21*72 + 9, 11)
                configure(fx.machine, mode, 60, profile)
                fx.machine.reg_write(reg.UC_RISCV_REG_A0, CFG)
                fx.machine.reg_write(reg.UC_RISCV_REG_A1, CTX)
                fx.call(BASE + 0xb258)
                fx.write(0x82bb8 + 21*72 + 9, 1)
                for _ in range(4):
                    fx.machine.reg_write(reg.UC_RISCV_REG_A0, CFG)
                    fx.machine.reg_write(reg.UC_RISCV_REG_A1, CTX)
                    fx.call(BASE + 0xb258)
            for brightness, held in ((20, False), (100, False), (100, True)):
                for fx in machines:
                    fx.write(CFG+7, brightness)
                    fx.render(layer=profile%3+1, active=held, compositor=True)
                assert machines[0].packets == machines[1].packets
                packets.add(machines[1].packets[0][-1])
                total += 1
    assert len(packets) >= 3
    return {"identical_encoded_submissions": total, "unique_main_payloads": len(packets)}


def mixed_scan(data):
    # Compare the same linked beta with/without a heavy render before each scan.
    # Model distinct thread stacks and save/restore the suspended register file.
    selectors = struct.unpack_from("<126H", data, 0x1b638)
    machines = [scanner.Machine(data[4096:], selectors, True) for _ in range(2)]
    for m in machines:
        m.initialize(KEYS)
    busy = machines[1].uc
    configure(busy, 20)
    busy.mem_write(CTX+0xa6, struct.pack("<H", 12) + bytes(
        v for k in KEYS[:12] for v in ((k//21)*16 + k%21, 26)))
    totals, reports = [], set()
    for t in range(6):
        for m in machines:
            m.put(scanner.TICK, 30007 + 7*t, 4)
            for key in (KEYS[16], KEYS[41]):
                m.sample(key, 11000 if 1 <= t < 4 else 26000)
        before = busy.context_save()
        arguments(busy, STACK, STOP)
        busy.emu_start(BASE + 0xaf52, STOP, count=100000)
        assert busy.reg_read(reg.UC_RISCV_REG_PC) == STOP
        busy.context_restore(before)
        assert int.from_bytes(busy.mem_read(CTX+0xa6, 2), "little") == 12
        for entry in (scanner.NORMAL, scanner.KEYS, scanner.COMPOSE):
            pair = [m.call(entry) for m in machines]
            assert pair[0].memory == pair[1].memory and pair[0].instructions == pair[1].instructions
            assert pair[0].masked == pair[1].masked
            totals.append(pair[1].instructions)
        pair = [bytes(m.uc.mem_read(scanner.REPORTS, 26)) for m in machines]
        assert pair[0] == pair[1]
        reports.add(pair[1])
    assert len(reports) >= 2
    return {"equal_scan_key_compose_instructions": totals, "distinct_report_images": len(reports)}


def mixed_usb(meta, data):
    results = []
    for ring in range(5):
        unit, ep = submit((meta, data[4096:]), ring)
        m = unit.cpu
        configure(m, 20)
        m.mem_write(CTX+0xa6, struct.pack("<H", 12) + bytes(
            v for k in KEYS[:12] for v in ((k//21)*16 + k%21, 30)))
        arguments(m, 0x96f00, RETURN)
        m.emu_start(BASE + 0xaf52, RETURN, count=5000 + ring*4000)
        assert m.reg_read(reg.UC_RISCV_REG_PC) != RETURN and m.reg_read(reg.UC_RISCV_REG_MSTATUS) & 8
        interrupted = m.context_save()
        unit.no_overwrite(ep)
        retire(unit, ep, IOC, WIDTHS[ring])
        timing = irq(unit, ep)
        assert unit.health(ep)["complete"] == 1
        m.context_restore(interrupted)
        m.emu_start(m.reg_read(reg.UC_RISCV_REG_PC), RETURN, count=100000)
        assert m.reg_read(reg.UC_RISCV_REG_PC) == RETURN
        saved = bytes(m.mem_read(CTX, 192))
        for event in (5, 6, 1, 7):
            unit.event(event)
            assert m.mem_read(CTX, 192) == saved
        results.append(timing["instructions"])
    return {"interrupted_render_complete_isr_instructions": results, "events_per_case": [5, 6, 1, 7]}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("stable", type=Path, help="v0.17.5.2 build directory")
    cli.add_argument("beta", type=Path, help="v0.17.6-beta build directory")
    cli.add_argument("report", type=Path)
    args = cli.parse_args()
    _, stable = load(args.stable)
    meta, data = load(args.beta)
    assert digest(FACTORY) == "3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d"
    assert digest(NOZY) == "88e090267caeee78a618fbf7867b81b8e9410a5e22c3596bb1758f7a47715bbf"
    assert len(KEYS) == 64
    for image in (NOZY, ENDGAME, stable, data):
        assert image[0x1c020:0x1c150] == FACTORY[0x1c020:0x1c150]
    for image in (ENDGAME, stable):
        assert image[0x8772:0xb400] == FACTORY[0x8772:0xb400]
    for start, end in ((0x8772, 0xac78), (0xac7c, 0xaf52), (0xaf56, 0xb400)):
        assert data[start:end] == FACTORY[start:end]
    report = {"sha256": {key: digest(blob) for key, blob in
                         zip(("factory","nozy","v0.17.5.1","v0.17.5.2","beta"),
                             (FACTORY, NOZY, ENDGAME, stable, data))},
              "model": f"Unicorn {uc.__version__}, software-only, no physical qualification",
              "L1_L18_and_five_strip_frames": unaffected(data, stable),
              "profiles_brightness_fn": output(args.stable, args.beta),
              "scan": mixed_scan(data), "usb": mixed_usb(meta, data)}
    events = [[(0, 21), (7, 24)], [(0, 21), (0, 34)], [(0, 43), (3, 43), (10, 43)],
              [(0, 43), (1, 64), (2, 65), (3, 66)], [(i, key) for i, key in enumerate(KEYS[:12])]]
    cases = [(key, speed, p) for speed in range(0, 101, 20) for p in (0,1) for key in KEYS]
    cases += [(key, 59, p) for key in (21,49,119) for p in range(2,8)]
    for mode in (19, 20):
        for case in cases:
            assert solo(FACTORY, mode, *case) == solo(data, mode, *case), (mode, case)
        runs = [multi(data, mode, taps, speed, p) for taps in events for speed in (0,60,100) for p in (0,1)]
        assert sum(d for _, d in runs) > 0
        report[f"L{mode}"] = {
            "solo_frames_equal": len(cases)*96,
            "overlap_frames_equal_to_composed_factory": sum(n for n, _ in runs),
            "frames_different_from_factory": sum(d for _, d in runs),
            "stress_frames": stress(data, mode),
            "frame_31": {name: {str(n): benchmark(image, mode, n, name == "beta")
                                for n in (0, 1, 4, 12)} for name, image in
                         (("stable",stable), ("nozy",NOZY), ("beta",data))},
        }
        print(f"L{mode} passed", flush=True)
    assert load(args.beta)[1] == data and load(args.stable)[1] == stable, "Rebuilt during test"
    args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Assertions required")
    main()
