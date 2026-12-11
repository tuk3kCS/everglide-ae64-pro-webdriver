"""Compare native factory RGB effects and their encoded LED submissions."""
import argparse
import hashlib
import json
from pathlib import Path

from unicorn.riscv_const import UC_RISCV_REG_A0, UC_RISCV_REG_A1

from bench_native_rgb_rv32 import Fixture, profile_data


def compare(baseline, candidate, all_modes=False):
    before, after = Fixture(baseline), Fixture(candidate)
    modes = {}
    ticks = (100, 197) if all_modes else (100, 137, 197, 289)
    for mode in range(20) if all_modes else (0, 1, 10):
        replays, effect_hashes = [], set()
        for index, tick in enumerate(ticks):
            fn_active = index % 2 == 1
            outcomes = []
            for machine in (before, after):
                profile = index % 4
                machine.load_profile(profile, profile_data(profile))
                machine.write(0x8105D, 1)
                machine.write(0x8105E, mode)
                machine.write(0x8105F, 8)
                machine.write(0x81061, 4)
                machine.write(0x8D2F4, tick, 4)
                if all_modes:
                    # Supply a user palette. Factory mode 6 expects one before it
                    # enters the drawing loop and would dereference null without it.
                    machine.write(0x81062, 1)
                    machine.write(0x81068, 0xFF3896D5, 4)
                    record = 0x82BB8 + 21 * 72
                    machine.write(record + 8, 1 if fn_active else 0)
                    machine.write(record + 9, 1 if fn_active else 11)
                machine.machine.reg_write(UC_RISCV_REG_A0, 0x81058)
                machine.machine.reg_write(UC_RISCV_REG_A1, 0x80C08)
                effect = machine.call(0x8002B258)
                frame = hashlib.sha256(machine.machine.mem_read(0x8CC4C, 360)).hexdigest()
                effect_hashes.add(frame)
                compositor = machine.render(layer=index % 3 + 1, active=fn_active, compositor=True)
                outcomes.append(((frame, effect, machine.rgb_state()), compositor))
            (old, before_compositor), (new, after_compositor) = outcomes
            if old != new:
                raise ValueError(f"Native LED output changed at mode {mode}, tick {tick}")
            replays.append({
                "tick": tick, "fn": fn_active, "stock_effect_instructions": old[1]["instructions"],
                "before_compositor_instructions": before_compositor["instructions"],
                "after_compositor_instructions": after_compositor["instructions"], "effect_sha256": old[0],
            })
        modes[str(mode)] = {"distinct_effect_frames": len(effect_hashes), "replays": replays}
    return {
        "baseline_sha256": before.sha, "candidate_sha256": after.sha,
        "logical_record_latch_varied": all_modes,
        "native_effect_comparisons": sum(len(entry["replays"]) for entry in modes.values()),
        "modes": modes,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("report", type=Path)
    parser.add_argument("--all-modes", action="store_true",
                        help="Replay two ticks for every factory mode with a varied native key latch")
    args = parser.parse_args()
    args.report.write_text(json.dumps(compare(args.baseline, args.candidate, args.all_modes), indent=2) + "\n",
                           encoding="utf-8")


if __name__ == "__main__":
    main()
