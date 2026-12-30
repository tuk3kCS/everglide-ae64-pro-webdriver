"""Generate logical-frame fixtures with Unicorn 2.1.4. No device or external network."""
import hashlib
import json
import struct
import subprocess
from pathlib import Path

import unicorn as uc
from unicorn import riscv_const as reg

ROOT = Path(__file__).resolve().parents[2]
FLASH, STOP = 0x80020000, 0x70000000
tables = json.loads(subprocess.check_output(
    ["node", "-p", "JSON.stringify(require('./js/lighting/main-replay.js'))"], cwd=ROOT))
palette = [0xff0000, 0x123456, 0xffff00, 0x0000ff, 0xff00ff, 0x00ffff, 0xffffff, 0]


def sample(image, version, mode, index, speed, direction, digest):
    entry, descriptor, data, keys, *stride = tables["layouts"][version]
    stride = stride[0] if stride else 72
    cfg, ctx = (0x81b38, 0x816e8) if version == "0.1.3.0" else (0x81058, 0x80c08)
    machine = uc.Uc(uc.UC_ARCH_RISCV, uc.UC_MODE_RISCV32)
    machine.mem_map(FLASH, 0x40000)
    machine.mem_write(FLASH, image)
    machine.mem_map(0x80000, 0x1a000)
    machine.mem_map(0, 4096, uc.UC_PROT_READ)  # L7 unused palette reads
    machine.mem_map(STOP, 4096)
    machine.mem_write(0x80300, image[data:data+0x2a0])
    machine.mem_write(cfg, struct.pack("<I7Bx8I3B", FLASH+descriptor, 255, 1, mode, 100,
                                      speed, direction, index, *(0xff000000 | c for c in palette), 100, 100, 100))
    pixels, = struct.unpack_from("<I", image, descriptor+4)
    for key in range(126):
        machine.mem_write(keys+stride*key, b"\x01")
    for i in range(16):
        for key, start in ((21, 1), (24, 4), (111, 4)):
            machine.mem_write(keys+stride*key+9, bytes([2 if i == start else 0]))
        for name, value in (("SP", 0x98c00), ("GP", 0x80b00), ("RA", STOP), ("A0", cfg), ("A1", ctx)):
            machine.reg_write(getattr(reg, "UC_RISCV_REG_"+name), value)
        machine.emu_start(FLASH+entry, STOP, count=400000)
        assert machine.reg_read(reg.UC_RISCV_REG_PC) == STOP
        digest.update(bytes([machine.reg_read(reg.UC_RISCV_REG_A0)]))
        digest.update(machine.mem_read(pixels, 360))


def generate():
    results = {}
    for name, (version, file, sha) in tables["references"].items():
        image = (ROOT / "firmware" / file).read_bytes()
        assert hashlib.sha256(image).hexdigest() == sha
        results[name] = {}
        modes = {"overlap": [18, 19], "nozy": [19], "max": [19]}.get(name, range(20))
        for mode in modes:
            digest = hashlib.sha256()
            for settings in [(0, 30, 0), (1, 100, 1)]:
                sample(image, version, mode, *settings, digest)
            results[name][mode] = digest.hexdigest()
    Path(__file__).with_suffix(".json").write_bytes((json.dumps(results, indent=2)+"\n").encode())


if __name__ == "__main__":
    generate()
