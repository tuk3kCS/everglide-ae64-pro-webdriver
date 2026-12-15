"""Reproduce the firmware picker's instruction counts on exact linked images."""
import json
from pathlib import Path
import statistics
import struct

import bench_native_adc_filter as adc
import bench_native_adc_lookup as lookup
import bench_native_scanner_rv32 as scanner
from bench_endgame_travel_math_rv32 import TravelMachine


ROOT = Path(__file__).resolve().parents[3]
FIRMWARE = ROOT / "firmware"
BUILD = FIRMWARE / "custom/ae64-xinput"
VERSIONS = {
    "0.1.0.0": ("XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin", None),
    "0.16": ("AE64-Pro-v0.16-input-pipeline.bin", "v0.16"),
    "0.16.2": ("AE64-Pro-v0.16.2-Safe-Mode.bin", "candidates/v0.16.2-Safe-Mode"),
    "0.17.5.2": ("AE64-Pro-v0.17.5.2-Endgame.bin", "candidates/v0.17.5.2-Endgame"),
    "0.17.6-beta": ("AE64-Pro-v0.17.6-beta.bin", "candidates/v0.17.6-beta"),
}


def lookup_counts(image, symbols):
    fixture = lookup.Fixture(image, symbols.get("board_adc_lookup"), symbols.get("board_adc_report_consumer"))
    outcomes, counts = [], []
    for bank in range(2):
        for mux in range(8):
            for channel in range(4):
                for direction in (0, 1):
                    outcome, cost = fixture.run((bank, mux, channel, direction), 400, 2000, ())
                    outcomes.append(outcome)
                    counts.append(cost[0])
    return outcomes, statistics.median(counts)


def math_counts(payload, symbols, selectors, keys):
    machine = TravelMachine(payload, selectors, symbols.get("scanner_math_positive_guard", {}).get("address"), symbols)
    machine.enable_read = scanner.PATCH if symbols else scanner.OLD_ENABLE_READ
    machine.initialize(keys)
    counts, outcomes = [], []
    wave = (26000, 25000, 24000, 22000, 18000, 12000, 11000, 12000, 18000, 24000, 26000, 26200, 26000)
    for frame, sample in enumerate(wave * 3, 1):
        machine.put(scanner.TICK, 30000 + 7 * frame, 4)
        machine.sample(keys[16], sample)
        machine.sample(keys[41], sample - 450)
        trace = machine.call(scanner.NORMAL)
        counts.extend(trace.math_costs["calibrated_math"])
        outcomes.append((list(trace.event_slots), tuple(
            machine.get(scanner.RECORD + slot * scanner.RECORD_BYTES + 0x1a, 2)
            for slot in (keys[16], keys[41]))))
    assert counts, "Fixture did not reach calibrated travel"
    return outcomes, statistics.median(counts)


def main():
    stock_path = FIRMWARE / VERSIONS["0.1.0.0"][0]
    _, stock = adc.read_container(stock_path, adc.FACTORY_SHA256)
    selectors = struct.unpack_from("<126H", stock, 0x1a638)
    layout = struct.unpack_from("<126H", stock, 0x1a734)
    keys = [slot for slot, code in enumerate(layout) if code]
    results = {}
    for version, (filename, archive) in VERSIONS.items():
        path = FIRMWARE / filename
        manifest = json.loads((BUILD / archive / "build-manifest.json").read_text(encoding="utf-8")) if archive else {}
        digest, payload = adc.read_container(path, manifest.get("image_sha256", adc.FACTORY_SHA256))
        symbols = manifest.get("symbols", {})
        publication = tuple(symbols[key]["address"] for key in adc.PUBLICATION_SYMBOLS) if archive else ()
        if archive:
            adc.check_relocation(stock, stock, payload, True, publication)
            adc.verify_publication_hooks(payload, manifest)
        fixtures, _ = adc.fixtures(adc.AdcReplay(stock), adc.AdcReplay(payload, bool(archive), publication), False)
        stable, countdown = fixtures[:2]
        lookup_outcome, lookup_median = lookup_counts(path.read_bytes(), symbols)
        math_outcome, math_median = math_counts(payload, symbols, selectors, keys)
        if not archive:
            reference_lookup, reference_math = lookup_outcome, math_outcome
        assert lookup_outcome == reference_lookup and math_outcome == reference_math, version
        results[version] = {
            "sha256": digest,
            "imageBytes": path.stat().st_size,
            "adcStableInstructions": stable["instructions_after"],
            "adcCountdownInstructions": countdown["instructions_after"],
            "adcLookupInstructions": lookup_median,
            "travelMathInstructions": math_median,
        }
    destination = FIRMWARE / "performance-comparison.json"
    destination.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(destination)


if __name__ == "__main__":
    main()
