"""Rebuild the in-place L20 replacement. No device access."""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import subprocess
from tempfile import TemporaryDirectory
import zlib

HERE = Path(__file__).resolve().parent
FACTORY = HERE.parents[1] / "XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin"
OUTPUT = HERE / "AE64-Pro-v0.1.0.0-NozySlay.bin"
STOCK_SHA = "3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d"
START, END = 0xaf52, 0xb1c6
FLAGS = [
    "-march=rv32imc", "-mabi=ilp32", "-ffreestanding", "-fno-builtin",
    "-fno-stack-protector", "-fno-pic", "-fno-unwind-tables", "-msmall-data-limit=0",
    "-mrelax", "-nostdlib", "-Oz", "-Wall", "-Wextra", "-Werror",
    "-Wl,--build-id=none,-e,ripple,-Ttext=0x8002af52,--defsym=to_hsv=0x80028204,--defsym=to_color=0x800282a0",
]


def sha(data):
    return hashlib.sha256(data).hexdigest()


def check(image):
    stock = FACTORY.read_bytes()
    if sha(stock) != STOCK_SHA:
        raise ValueError("Original factory image required")
    if struct.unpack_from("<II", stock, 0x1c148) != (0x8002a7d6, 0x8002af52):
        raise ValueError("Unexpected Main L20 table")
    if (len(image) != len(stock) or image[:16] != stock[:16] or
            image[20:START] != stock[20:START] or image[END:] != stock[END:]):
        raise ValueError("Bytes changed outside the L20 routine or header CRC")
    if image[START:END] == stock[START:END]:
        raise ValueError("No L20 patch found")
    if struct.unpack_from("<I", image, 16)[0] != zlib.crc32(image[4096:]):
        raise ValueError("Invalid payload CRC")


def build(prefix):
    image = bytearray(FACTORY.read_bytes())
    if sha(image) != STOCK_SHA:
        raise ValueError("Factory SHA-256 mismatch")
    compiler = subprocess.check_output([prefix + "gcc", "--version"], text=True).splitlines()[0]
    with TemporaryDirectory() as directory:
        elf = Path(directory) / "ripple.elf"
        raw = elf.with_suffix(".bin")
        subprocess.run([prefix + "gcc", *FLAGS, "-o", elf, "ripple.c"], cwd=HERE, check=True)
        subprocess.run([prefix + "objcopy", "-O", "binary", elf, raw], check=True)
        code = raw.read_bytes()
        sections = subprocess.check_output([prefix + "size", elf], text=True).splitlines()[1].split()
        if list(map(int, sections[:3])) != [len(code), 0, 0]:
            raise ValueError("Only code is permitted")
        if struct.unpack_from("<I", elf.read_bytes(), 24)[0] != 0x8002af52:
            raise ValueError("Incorrect entry point")
    if not code or len(code) % 2 or len(code) > END - START:
        raise ValueError(f"Handler size {len(code)} does not fit the original region")
    image[START:START + len(code)] = code
    struct.pack_into("<I", image, 16, zlib.crc32(image[4096:]))
    check(image)
    report = {
        "version": "v0.1.0.0-NozySlay", "image": OUTPUT.name, "bytes": len(image),
        "sha256": sha(image), "payload_crc32": f"{zlib.crc32(image[4096:]):08x}",
        "factory": FACTORY.name, "factory_sha256": STOCK_SHA,
        "compiler": compiler, "flags": FLAGS, "entry": "0x8002af52",
        "code_bytes": len(code), "original_function_bytes": END - START,
        "allowed_file_ranges_inclusive": ["0x10-0x13", f"0xaf52-{START + len(code) - 1:#x}"],
        "new_static_ram_bytes": 0, "changed_bytes": sum(a != b for a, b in zip(image, FACTORY.read_bytes())),
        "source_sha256_lf": {file: sha((HERE / file).read_bytes().replace(b"\r\n", b"\n"))
                             for file in ["build.py", "ripple.c"]},
    }
    OUTPUT.write_bytes(image)
    (HERE / "build-manifest.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    print(OUTPUT.name, report["sha256"], len(code), "bytes of code")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prefix", default="riscv-none-elf-", help="GCC tool path including trailing dash")
    build(parser.parse_args().prefix)
