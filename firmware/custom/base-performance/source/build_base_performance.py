"""Build the diagnostic-only AE64 Pro candidate from the pinned factory container."""
import argparse
import json
from pathlib import Path
import struct
import subprocess
import sys
import zlib

HERE = Path(__file__).resolve().parent
SHARED = HERE.parents[1] / "ae64-xinput" / "source"
sys.path.insert(0, str(SHARED))
from build import ACTIVE_END, APPEND, BASE, STOCK_SHA, direct_stack_frames, elf_read, jal, lui_addi, sha

HEADER = 4096
RAM_START, RAM_END = 0x8B924, 0x8B964
MARKER = b"AEPB\x01\x00\x01\x00\x00"
FILENAME = "AE64-Pro-v0.1.0.0-base-performance.candidate"
CALLS = (
    (0x6E08, "eff06f8c", "performance_scan"),
    (0x6E60, "efe04fd9", "performance_schedule"),
    (0xB7E6, "ef702043", "performance_boot_timeout"),
    (0xB80E, "ef70a040", "performance_ep2_timeout"),
    (0xD81A, "eff0dff5", "performance_dispatch"),
    (0xEB36, "ef00e07a", "performance_write"),
    (0xEB5C, "ef008078", "performance_write"),
)
POINTERS = (
    (0x19754, 0x8002DA42, "performance_device_info"),
    (0x1BC04, 0x8002F9B8, "performance_complete"),
    (0x1BC0C, 0x8002F9B8, "performance_complete"),
)

def require(condition, message):
    if not condition:
        raise ValueError(message)

def build(zig, stock_path, output):
    stock = stock_path.read_bytes()
    native = stock[HEADER:]
    require(sha(stock) == STOCK_SHA, "Factory image hash mismatch")
    require(struct.unpack_from("<5I", stock) ==
            (0xBEAF5AA5, 0x0030000A, HEADER, len(native), zlib.crc32(native)),
            "Invalid factory container")
    compiler = subprocess.check_output([zig, "version"], text=True).strip()
    require(compiler == "0.17.0", "Use the pinned Zig 0.17.0 toolchain")
    output.mkdir(parents=True, exist_ok=True)

    code = [HERE / "diagnostics.c", SHARED / "board/runtime.c"]
    commands, objects = [], []
    for src in code:
        obj = output / (src.stem + ".o")
        cmd = [zig, "cc", "-target", "riscv32-freestanding-none", "-mcpu=generic_rv32+m+a+c",
               "-mabi=ilp32", "-ffreestanding", "-fno-builtin", "-fno-stack-protector",
               "-ffunction-sections", "-fdata-sections", "-msmall-data-limit=0", "-mno-relax",
               "-Os", "-Wall", "-Wextra", "-Werror", "-I", str(SHARED / "board"),
               "-c", str(src), "-o", str(obj)]
        subprocess.run(cmd, check=True)
        commands.append(cmd)
        objects.append(str(obj))
    elf_path = output / "ae64-base-performance.elf"
    cmd = [zig, "build-exe", "-target", "riscv32-freestanding-none", "-mcpu", "generic_rv32+m+a+c",
           "-O", "ReleaseSmall", "-fno-strip", "-fentry=performance_scan", "--gc-sections",
           "-T", str(HERE / "memory.ld"), "-femit-bin=" + str(elf_path), *objects]
    subprocess.run(cmd, check=True)
    commands.append(cmd)
    elf, sections, symbols = elf_read(elf_path)
    require(not struct.unpack_from("<I", elf, 36)[0] & 6, "Unexpected floating-point ABI")
    require(not any(s["type"] in (4, 9) and s["bytes"] for s in sections), "Unresolved relocations")
    require(BASE + len(native) <= APPEND, "Append overlaps factory image")
    payload = bytearray(native)
    payload.extend(b"\xff" * (APPEND - BASE - len(payload)))
    memory = {}
    for section in sections:
        size, name = section["bytes"], section["name"]
        if not size or not section["flags"] & 2:
            continue
        start = section["address"]
        memory[name] = size
        if name == ".bss":
            require(section["type"] == 8 and RAM_START <= start < start + size <= RAM_END,
                    "Diagnostic state outside reserved SRAM")
        else:
            require(name in (".text", ".rodata") and APPEND <= start < start + size <= ACTIVE_END,
                    "Unexpected loadable section")
            at = start - BASE
            if len(payload) < at + size:
                payload.extend(b"\xff" * (at + size - len(payload)))
            payload[at:at + size] = elf[section["offset"]:section["offset"] + size]
    require(memory.get(".bss", 0) > 0, "Missing diagnostic state")

    patches = []
    def patch(offset, before, after, purpose):
        require(native[offset:offset + len(before)] == before, "Address signature mismatch " + purpose)
        require(len(before) == len(after), "Patch width mismatch")
        payload[offset:offset + len(after)] = after
        patches.append({"offset": hex(offset), "before": before.hex(), "after": after.hex(), "purpose": purpose})

    for offset, instruction, name in CALLS:
        patch(offset, bytes.fromhex(instruction), jal(BASE + offset, symbols[name]["address"]), name)
    for offset, address, name in POINTERS:
        patch(offset, struct.pack("<I", address), struct.pack("<I", symbols[name]["address"]), name)
    upper, lower = struct.unpack("<2I", lui_addi(11, RAM_START))
    require(native[0x1066c:0x10670] == struct.pack("<I", upper), "Heap end upper immediate mismatch")
    patch(0x10674, bytes.fromhex("93854596"), struct.pack("<I", lower), "64-byte diagnostics reservation")

    restored = bytearray(payload[:len(native)])
    for site in patches:
        offset = int(site["offset"], 16)
        before = bytes.fromhex(site["before"])
        restored[offset:offset + len(before)] = before
    require(restored == native, "Unexpected modification to factory instructions or data")
    require(native.count(MARKER) == 0 and payload.count(MARKER) == 1, "Missing dedicated diagnostic identity")
    payload.extend(b"\xff" * (-len(payload) % 8))
    require(BASE + len(payload) <= ACTIVE_END, "Image exceeds the active application bank")
    header = bytearray(stock[:HEADER])
    crc = zlib.crc32(payload)
    struct.pack_into("<II", header, 12, len(payload), crc)
    image = header + payload
    (output / FILENAME).write_bytes(image)

    files = code + [
        HERE / "memory.ld", HERE / "build_base_performance.py", HERE / "test_diagnostics.c",
        SHARED / "build.py", SHARED / "board/stock_runtime_abi.h",
    ]
    repo = HERE.parents[3]
    manifest = {
        "name": "v0.1.0.0-base-performance",
        "factory_version": "0.1.0.0",
        "identity_marker_hex": MARKER.hex(),
        "compiler": compiler,
        "baseline_sha256": STOCK_SHA,
        "image": FILENAME,
        "image_bytes": len(image),
        "image_sha256": sha(image),
        "payload_crc32": f"{crc:08x}",
        "elf_sha256": sha(elf),
        "diagnostic_ram": {"start": hex(RAM_START), "end_exclusive": hex(RAM_END), "reserved_bytes": 64},
        "heap_span_bytes": RAM_START - 0x87964,
        "allocator_accounted_capacity_bytes": RAM_START - 0x87964 - 0x58,
        "sections": memory,
        "direct_stack_frames_bytes": direct_stack_frames(elf, sections, symbols),
        "patches": patches,
        "source_sha256": {file.relative_to(repo).as_posix(): sha(file.read_bytes().replace(b"\r\n", b"\n")) for file in files},
        "build_commands": commands,
        "verified": {"factory_payload_patch_scope": True, "physical_flash": False, "hardware_measurement": False},
    }
    (output / "build-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"{FILENAME}: {len(image)} bytes, SHA-256 {manifest['image_sha256']}")
    print(f"{memory}, {manifest['heap_span_bytes']} B native heap span")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--zig", required=True, type=Path)
    parser.add_argument("--stock", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    build(str(args.zig.resolve()), args.stock.resolve(), args.out.resolve())

if __name__ == "__main__":
    main()
