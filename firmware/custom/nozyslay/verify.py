"""Run the linked RV32 factory and NozySlay images in Unicorn 2.1.4. No hardware I/O."""
import json
import struct
import zlib
from unicorn import Uc, UC_ARCH_RISCV, UC_MODE_RISCV32, UC_HOOK_CODE, UC_HOOK_MEM_WRITE, UC_PROT_READ, UC_PROT_EXEC
from unicorn.riscv_const import (
    UC_RISCV_REG_GP, UC_RISCV_REG_RA, UC_RISCV_REG_SP, UC_RISCV_REG_A0, UC_RISCV_REG_A1,
    UC_RISCV_REG_PC, UC_RISCV_REG_S0, UC_RISCV_REG_S1, UC_RISCV_REG_S2, UC_RISCV_REG_S11,
)
from build import FACTORY, OUTPUT, HERE, sha, check

STOCK, PATCH = FACTORY.read_bytes(), OUTPUT.read_bytes()
BASE, CTX, CFG, PIX = 0x80020000, 0x80c08, 0x81058, 0x8d084
STACK, STOP = 0x98c00, 0x70000000
KEYS = [i for i in range(126) if STOCK[0x1b734 + 2*i + 1]]
PALETTE = (0, 0xff3896d5, 0xff0000ff, 0xff00ff00, 0xffff0000, 0xffffff, 0x000000, 0x7eb47399)
SAVED = [UC_RISCV_REG_S0, UC_RISCV_REG_S1, *range(UC_RISCV_REG_S2, UC_RISCV_REG_S11+1)]


class Board:
    def __init__(self, data, speed=60, palette=0, mode=19):
        u = self.u = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
        u.mem_map(BASE, 0x20000)
        u.mem_write(BASE, data)
        u.mem_protect(BASE, 0x20000, UC_PROT_READ | UC_PROT_EXEC)
        u.mem_map(0x80000, 0x1a000)
        u.mem_map(STOP, 4096)
        u.reg_write(UC_RISCV_REG_GP, 0x80b00)
        u.reg_write(UC_RISCV_REG_SP, STACK)
        for r in SAVED:
            u.reg_write(r, 0xabc000 + r)
        u.mem_write(0x80300, data[0x1cc00:0x1ce98])
        u.mem_write(CFG, struct.pack("<I7B", 0x8003c020, 255, 1, mode, 100, speed, 0, palette))
        u.mem_write(CFG+12, struct.pack("<8I", *PALETTE))
        for key in KEYS:
            u.mem_write(0x82bb8 + key*72, bytes([1])+bytes(8)+bytes([11]))
        self.frame()  # Enter via the untouched mode initializer.

    def key(self, slot, value):
        self.u.mem_write(0x82bb8 + 72*slot + 9, bytes([value]))

    def mode(self, mode):
        self.u.mem_write(CFG+6, bytes([mode]))
        self.frame()

    def frame(self, entry=0xb258):
        u = self.u
        u.reg_write(UC_RISCV_REG_RA, STOP)
        u.reg_write(UC_RISCV_REG_A0, CFG)
        u.reg_write(UC_RISCV_REG_A1, CTX)
        u.emu_start(BASE+entry, STOP, count=500000)
        assert u.reg_read(UC_RISCV_REG_PC) == STOP and u.reg_read(UC_RISCV_REG_SP) == STACK
        return bytes(u.mem_read(PIX, 360))

    def count(self):
        return int.from_bytes(self.u.mem_read(CTX+0xa6, 2), "little")


def solo(data, key, speed, palette):
    board = Board(data, speed, palette)
    board.key(key, 1)
    result = []
    for t in range(96):
        if t == 3:
            board.key(key, 11)
        result.append(board.frame())
    assert not any(result[-1])
    return result


def intensity(color):
    return max(color & 255, color >> 8 & 255, color >> 16 & 255)


def multiple(keys, speed, palette):
    # The reference is an independent stock execution for each press.
    traces = [(t, solo(STOCK, key, speed, palette)) for t, key in keys]
    board = Board(PATCH, speed, palette)
    stock = Board(STOCK, speed, palette)
    different = 0
    for t in range(96 + max(start for start, _ in keys)):
        for start, key in keys:
            if t == start or t == start+1:
                for device in (board, stock):
                    device.key(key, 1 if t == start else 11)
        actual = board.frame()
        different += actual != stock.frame()
        frames = [struct.unpack("<90I", frames[t-start]) for start, frames in traces if 0 <= t-start < 96]
        expected = [max(reversed(colors), key=lambda c: (intensity(c), bool(c))) for colors in zip(*frames)]
        assert actual == struct.pack("<90I", *expected), (keys, speed, palette, t)
    assert different > 0 and board.count() == 0
    return t+1, different


def stress():
    board = Board(PATCH)
    for key in KEYS:
        board.key(key, 1)
    board.frame()
    assert board.count() == 12
    for _ in range(100):
        board.frame()
    assert board.count() == 0  # Held keys cannot retrigger dropped or retired waves.
    board.key(21, 11)
    board.frame()
    board.key(21, 1)
    board.frame()
    assert board.count() == 1
    board.mode(18)
    board.mode(19)
    assert board.count() == 0
    for t in range(1000):
        board.key(KEYS[t % 64], 1)
        board.key(KEYS[(t-9) % 64], 11)
        board.frame()
        assert 0 <= board.count() <= 12
    for _ in range(100):
        board.frame()
    assert board.count() == 0


def measure(data, keys, frames):
    board = Board(data)
    u = board.u
    for key in keys:
        board.key(key, 1)
    for _ in range(frames):
        board.frame()
    writes = set()
    instructions = 0

    def instruction(*_):
        nonlocal instructions
        instructions += 1

    def write(_, access, addr, size, value, user):
        writes.update(range(addr, addr+size))

    u.hook_add(UC_HOOK_CODE, instruction)
    u.hook_add(UC_HOOK_MEM_WRITE, write)
    # Invalidate translated blocks from warm-up frames before counting instructions.
    u.ctl_flush_tb()
    board.frame(0xaf52)
    assert instructions > 1000
    for r in SAVED:
        assert u.reg_read(r) == 0xabc000 + r
    assert u.reg_read(UC_RISCV_REG_GP) == 0x80b00
    if data is PATCH:
        for addr in writes:
            assert (STACK-96 <= addr < STACK or PIX <= addr < PIX+360 or
                    CTX <= addr < CTX+4 or CTX+0x28 <= addr < CTX+0xc0), hex(addr)
    return {"rv32_instructions": instructions, "deepest_stack_write": STACK-min(a for a in writes if a > STACK-1024)}


def main():
    check(PATCH)
    assert len(KEYS) == 64
    manifest = json.loads((HERE / "build-manifest.json").read_text())
    assert sha(PATCH) == manifest["sha256"]
    assert PATCH[0xb1bc:] == STOCK[0xb1bc:] and len(PATCH) == 118776
    assert struct.unpack_from("<5I", PATCH) == (0xbeaf5aa5, 0x30000a, 4096, 114680, zlib.crc32(PATCH[4096:]))
    assert struct.unpack_from("<40I", STOCK, 0x1c0b0) == struct.unpack_from("<40I", PATCH, 0x1c0b0)
    report = {"sha256": sha(PATCH), "factory_sha256": sha(STOCK), "hardware": "not tested"}
    # The other 19 Main modes, across the same native dispatcher and initialized RAM.
    for mode in range(19):
        a, b = [Board(data, palette=1, mode=mode) for data in (STOCK, PATCH)]
        for t in range(12):
            for board in (a, b):
                board.key(21, 1 if t % 3 == 0 else 11)
                board.u.mem_write(0x8d2f4, struct.pack("<I", 100 + 17*t))
            assert a.frame() == b.frame(), (mode, t)
            assert a.u.mem_read(0x80000, 0xd300) == b.u.mem_read(0x80000, 0xd300), (mode, t)
    report["other_mode_frames_equal"] = 19*12
    cases = [(key, speed, p) for key in KEYS for speed in (0,20,40,60,80,100) for p in (0,1)]
    cases += [(key, 59, p) for key in (21,49,119) for p in range(2,8)]
    for case in cases:
        assert solo(STOCK, *case) == solo(PATCH, *case), case
    report["single_press_frames_equal"] = len(cases)*96
    report["single_press_cases"] = len(cases)
    overlaps = [
        [(0, 21), (6, 119)], [(0, 21), (0, 34)], [(0, 43), (3, 43), (10, 43)],
        [(0, 43), (1, 64), (2, 65), (3, 66)], [(i, key) for i, key in enumerate(KEYS[:12])],
    ]
    runs = [multiple(events, speed, p) for events in overlaps for speed in (0,60,100) for p in (0,1)]
    report["overlap_frames_equal_to_composed_factory_waves"] = sum(n for n, _ in runs)
    report["overlap_frames_different_from_restarting_factory"] = sum(n for _, n in runs)
    stress()
    report["rapid_typing_frames"] = 1000
    report["linked_handler_samples"] = {
        "factory_single": measure(STOCK, [21], 31),
        "idle": measure(PATCH, [], 0),
        "single": measure(PATCH, [21], 31),
        "twelve": measure(PATCH, KEYS[:12], 31),
    }
    print(json.dumps(report, indent=2))
    (HERE / "verification.json").write_text(json.dumps(report, indent=2)+"\n", encoding="utf8")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Assertions required. Do not use -O.")
    main()
