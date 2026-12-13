"""Export C-like pseudocode for the five pinned RV32 factory applications."""
import argparse
import binascii
import hashlib
import json
from pathlib import Path
import struct
import subprocess
import tempfile

APP = 0x80021000
HEADER = 4096


def elf_image(payload):
    """Wrap the original payload in an ELF load segment for the RV32 importer."""
    names = b"\0.text\0.shstrtab\0"
    section_headers = (HEADER + len(payload) + len(names) + 3) & ~3
    ident = b"\x7fELF\x01\x01\x01" + b"\0" * 9
    header = struct.pack("<16sHHIIIIIHHHHHH", ident, 2, 243, 1, APP, 52, section_headers,
                         1, 52, 32, 1, 40, 3, 2)
    program = struct.pack("<8I", 1, HEADER, APP, APP, len(payload), len(payload), 5, HEADER)
    sections = (bytes(40) + struct.pack("<10I", 1, 1, 6, APP, HEADER, len(payload), 0, 0, 2, 0) +
                struct.pack("<10I", 7, 3, 0, 0, HEADER + len(payload), len(names), 0, 0, 1, 0))
    return ((header + program).ljust(HEADER, b"\0") + payload + names).ljust(section_headers, b"\0") + sections


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--ghidra", type=Path, required=True, help="Path to analyzeHeadless")
    cli.add_argument("--version", help="Export just this version, without a leading v")
    args = cli.parse_args()
    research = Path(__file__).resolve().parent
    firmware = research.parent
    pinned = json.loads((firmware / "manifest.json").read_text(encoding="utf-8"))["firmwares"]
    anchors_path = firmware.parent / "docs/firmware-research/protocol/native-handler-excerpts/index.json"
    anchors = json.loads(anchors_path.read_text(encoding="utf-8"))
    for entry in pinned:
        version = entry["firmware_version"][1:]
        if args.version and args.version != version:
            continue
        image = (firmware / entry["firmware_name"]).read_bytes()
        payload = image[HEADER:]
        assert hashlib.sha256(image).hexdigest() == entry["sha256"]
        assert struct.unpack_from("<5I", image) == (
            0xBEAF5AA5, 0x0030000A, HEADER, len(payload), binascii.crc32(payload))
        with tempfile.TemporaryDirectory(prefix="ae64-factory-") as temporary:
            directory = Path(temporary)
            path = directory / f"ae64-{version}.elf"
            path.write_bytes(elf_image(payload))
            seeds = directory / "seeds.txt"
            labels = {APP: "factory_start"}
            for item in anchors:
                if item["version"] == version:
                    address = APP + int(item["start"], 16)
                    labels.setdefault(address, f"webhid_{item['family']:02x}_{item['command']:02x}")
            seeds.write_text("".join(f"{address:x} {label}\n" for address, label in labels.items()), encoding="ascii")
            output = directory / f"v{version}.c"
            subprocess.run([str(args.ghidra.resolve()), str(directory), "factory",
                            "-import", str(path), "-processor", "RISCV:LE:32:default",
                            "-max-cpu", "2", "-analysisTimeoutPerFile", "180",
                            "-scriptPath", str(research), "-preScript", "SeedFactory.java", str(seeds),
                            "-postScript", "ExportFactoryC.java", str(output), version, "-deleteProject"], check=True)
            source = output.read_text(encoding="utf-8")
            if "/* Exported " not in source or "factory_start" not in source:
                raise RuntimeError(f"Incomplete export for {version}")
            (research / output.name).write_text(source, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
