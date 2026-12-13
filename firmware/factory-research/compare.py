"""Compare recoverable interfaces and pinned native routines across releases."""
import difflib
import hashlib
import json
from pathlib import Path
import re
import sys
import tempfile

RESEARCH = Path(__file__).resolve().parent
FIRMWARE = RESEARCH.parent
sys.path.insert(0, str(FIRMWARE.parent / "docs/firmware-research/tools"))
from analyze_firmware import inspect


FUNCTION = re.compile(r"^/\* ram:([a-f0-9]+) (\S+) \*/\n", re.M)
FOCUS = ("webhid_02_03", "webhid_02_10", "webhid_04_02", "webhid_04_03")


def normalized(source):
    # Ignore relocation-only names while preserving instructions and constants.
    return re.sub(r"(?:FUN_ram_|LAB_ram_|DAT_ram_|_)[0-9a-f]{8}", "<address>", source).splitlines()


def main():
    pinned = sorted(json.loads((FIRMWARE / "manifest.json").read_text(encoding="utf-8"))["firmwares"],
                    key=lambda entry: tuple(map(int, entry["firmware_version"][1:].split("."))))
    results = []
    previous = {}
    with tempfile.TemporaryDirectory(prefix="ae64-stock-comparison-") as directory:
        for entry in pinned:
            version = entry["firmware_version"]
            image = inspect(FIRMWARE / entry["firmware_name"], Path(directory), False)
            assert image["sha256"] == entry["sha256"]
            source_path = RESEARCH / f"{version}.c"
            source = source_path.read_text(encoding="utf-8")
            functions = list(FUNCTION.finditer(source))
            success, failed = map(int, re.search(r"Exported (\d+) functions\. Unavailable (\d+)\.", source).groups())
            assert len(functions) == success + failed
            focus = {}
            for i, match in enumerate(functions):
                address, name = match.groups()
                if name not in FOCUS:
                    continue
                routine = source[match.end():functions[i + 1].start()]
                start_line = source.count("\n", 0, match.start()) + 1
                record = {"address": "0x" + address, "line": start_line}
                current = normalized(routine)
                if name in previous:
                    record["changed_after_address_normalization"] = current != previous[name]
                    diff = list(difflib.ndiff(previous[name], current))
                    record["lines_added"] = sum(line.startswith("+ ") for line in diff)
                    record["lines_removed"] = sum(line.startswith("- ") for line in diff)
                previous[name] = current
                focus[name] = record
            assert set(focus) == set(FOCUS)
            results.append({**image, "c_sha256": hashlib.sha256(source_path.read_bytes()).hexdigest(),
                            "decompiled_functions": success, "unavailable_functions": failed,
                            "exception_cause_and_epc": "Exception occurred! cause:" in source,
                            "routines": focus})
    (RESEARCH / "comparison.json").write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    print(f"Compared {len(results)} containers and their address-indexed C exports.")


if __name__ == "__main__":
    main()
