"""Replay the linked power-on wrapper and check the factory startup ABI."""

import argparse
import hashlib
import json
from pathlib import Path
import struct

from unicorn import UC_ARCH_RISCV, UC_HOOK_CODE, UC_HOOK_MEM_WRITE, UC_MODE_RISCV32, Uc
from unicorn.riscv_const import UC_RISCV_REG_MSTATUS, UC_RISCV_REG_PC, UC_RISCV_REG_X0

from bench_endgame_travel_math_rv32 import decode_jal


STARTUP_SITES = (0x8002E95A, 0x8002E95E, 0x8002E962, 0x8002E966, 0x8002E96A)
FACTORY_TARGETS = (0x8002C4A4, 0x80033A78, 0x80033B3A, 0x80033C10, 0x80027CD4)
FLASH = 0x80020000
SP = UC_RISCV_REG_X0 + 2
RA = UC_RISCV_REG_X0 + 1
A0 = UC_RISCV_REG_X0 + 10
STACK = 0x99000
BOARD_STATE = (0x8A960, 0x8B960)
Q_SLOT = 43
STOP = 0x8002E96E


def fixture_capture(held):
    records = [(2000, 2004, 1008, 1, 21), (2110, 2114, 3308, 1, 111),
               (1202, 1208, 1208, 1, Q_SLOT) if held else (2302, 2308, 1208, 1, Q_SLOT)]
    return bytes((0x67, 8)) + b"".join(struct.pack("<HHHBB", *item) for item in records)


def fixed_pair_cases(released, pressed, additional_press=None, additional_reason=2):
    def records(path):
        report = json.loads(path.read_bytes())
        data = report.get("acquisition") or report["coldCapture"]
        assert data["fixedComplete"] and data["complete"] and data["cycles"] >= 8
        assert not data["adcFault"] and not data["timeout"]
        return [tuple(item[field] for field in ("min", "max", "nativeBottom", "calibrationStatus", "slot"))
                for item in data["records"][:2]]

    esc_rest, space_rest = records(released)
    esc_held, space_held = records(pressed)
    cases = {
        "fully_released": (0x27, esc_rest, space_rest, 0),
        "both_fully_held": (0x27, esc_held, space_held, 2),
        "only_escape_held": (0x27, esc_held, space_rest, 0),
        "only_space_held": (0x27, esc_rest, space_held, 0),
        "mid_travel": (0x27, (34506, 34666, *esc_held[2:]), (43975, 44183, *space_held[2:]), 3),
        "changed_escape_calibration": (0x27, (*esc_held[:2], esc_held[2] + 1, *esc_held[3:]), space_held, 3),
        "missing_common_calibration": (0x27, (*esc_held[:2], 0, 0, esc_held[4]), space_held, 3),
        "stale_dma": (0x09, esc_held, space_held, 3),
        "adc_fault": (0x13, esc_held, space_held, 3),
    }
    if additional_press:
        extra_escape, extra_space = records(additional_press)
        cases["additional_full_press"] = (0x27, extra_escape, extra_space, additional_reason)
        cases["additional_escape_only"] = (0x27, extra_escape, space_rest, 0)
        cases["additional_space_only"] = (0x27, esc_rest, extra_space, 0)
    for name, (flags, escape, space, reason) in cases.items():
        capture = bytes((flags, 66 if flags & 0x20 else 0)) + b"".join(
            struct.pack("<HHHBB", *item) for item in (escape, space, (65535, 0, 0, 0, 255)))
        yield name, (capture, reason)


def replay(image, symbols, mstatus, held, assigned, measured, pair=None, conservative=False, profile_flash=None,
           *, recovery=None):
    core = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
    core.mem_map(FLASH, 0x40000)
    core.mem_map(0x80000, 0x1A000)
    if profile_flash is not None:
        core.mem_map(0x800b2000, 4 * 0x4000)
        for address, data in profile_flash:
            core.mem_write(address, data)
    if recovery:
        for slot, bottom in zip((21,111), recovery['bottom']):
            core.mem_write(0x865cc+slot*10+6, struct.pack('<HB',bottom,1))
    core.mem_write(FLASH, image)
    core.reg_write(UC_RISCV_REG_MSTATUS, mstatus)
    registers = tuple(UC_RISCV_REG_X0 + index for index in range(2, 32))
    for register in registers:
        core.reg_write(register, 0x5aab0000 | register)
    core.reg_write(SP, STACK)
    incoming = tuple(core.reg_read(register) for register in registers)
    capture = symbols["power_on_sensor_probe"]
    snapshot = symbols["board_power_on_status"]
    paths = []
    lowest_sp = STACK
    stack_alignment = []
    detector = symbols["board_power_on_detect"]
    selector = symbols.get("board_power_on_safe_usb_selected")
    if pair:
        capture_bytes, reason = pair
        configured_slot, ordinal = 255, 0
    else:
        capture_bytes = fixture_capture(held)
        reason = 1 if held and assigned and measured else 0 if measured else 3
        configured_slot, ordinal = (Q_SLOT, 16) if assigned else (255, 0)

    native = reason in (1, 2) or conservative and reason == 3

    if recovery:
        native = recovery['safe']
    uid_calls = 0

    def return_from_call(uc):
        uc.reg_write(UC_RISCV_REG_PC, uc.reg_read(RA))

    def on_code(uc, address, _size, _user):
        nonlocal lowest_sp, uid_calls
        if recovery and address == 0x8002eca2:
            at = uc.reg_read(A0)
            assert BOARD_STATE[0] <= at <= BOARD_STATE[1]-12 or STACK-512 <= at <= STACK-12
            uc.mem_write(at, recovery["uid"])
            uid_calls += 1
            return_from_call(uc)
            return
        lowest_sp = min(lowest_sp, uc.reg_read(SP))
        if address == detector:
            stack_alignment.append(uc.reg_read(SP) % 16)
        if address in FACTORY_TARGETS:
            paths.append(address)
            if address == FACTORY_TARGETS[0]:
                uc.mem_write(0x82BA8, bytes((2, 1)))
                if assigned:
                    uc.mem_write(0x84F28 + Q_SLOT * 46 + 8, b"\x0b\xf2")
            if address == FACTORY_TARGETS[2]:
                assert uc.reg_read(RA) == STARTUP_SITES[2] + 4
                assert tuple(uc.reg_read(register) for register in registers) == incoming
                assert uc.reg_read(UC_RISCV_REG_MSTATUS) == mstatus
            if address == FACTORY_TARGETS[1] and selector is not None:
                assert bytes(uc.mem_read(selector, 1)) == b"\x00"
            if address == FACTORY_TARGETS[3]:
                # Prove a decision exists before entering the original USB initializer.
                at = symbols["boot"]
                assert BOARD_STATE[0] <= at < BOARD_STATE[1]
                assert bytes(uc.mem_read(at, 2)) == capture_bytes[:2]
                if selector is not None:
                    assert bytes(uc.mem_read(selector, 1)) == bytes((recovery["route"] if recovery else (1 if native else 2),))
            return_from_call(uc)
        elif address == capture:
            assert uc.reg_read(A0) == configured_slot
            uc.mem_write(uc.reg_read(A0 + 1), capture_bytes)
            return_from_call(uc)

    def check_write(_uc, _kind, address, size, _value, _user):
        assert 0x82ba8 <= address and address + size <= 0x82baa or \
            BOARD_STATE[0] <= address and address + size <= BOARD_STATE[1] or \
            STACK - 512 <= address and address + size <= STACK

    core.hook_add(UC_HOOK_CODE, on_code)
    core.hook_add(UC_HOOK_MEM_WRITE, check_write)
    core.emu_start(STARTUP_SITES[0], STOP, count=50000 if recovery else 18000)
    assert core.reg_read(UC_RISCV_REG_PC) == STOP
    assert uid_calls == int(bool(recovery))
    assert paths == list(FACTORY_TARGETS)
    assert stack_alignment == [0]
    assert core.reg_read(SP) == STACK and core.reg_read(UC_RISCV_REG_MSTATUS) == mstatus
    startup_stack = STACK - lowest_sp
    core.reg_write(A0, STACK - 32)
    core.reg_write(RA, STOP)
    core.emu_start(snapshot, STOP, count=1000)
    status = list(core.mem_read(STACK - 32, 8))
    assert status == [1, int(native), reason, 2, 1, ordinal, capture_bytes[0], 0], status
    return startup_stack


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("stock", type=Path)
    cli.add_argument("candidate_dir", type=Path)
    cli.add_argument("--output", type=Path)
    cli.add_argument("--fixed-pair-captures", nargs=2, type=Path, metavar=("RELEASED", "PRESSED"))
    cli.add_argument("--additional-full-press", type=Path)
    cli.add_argument("--additional-result", choices=("safe", "indeterminate"), default="safe")
    args = cli.parse_args()
    manifest = json.loads((args.candidate_dir / "build-manifest.json").read_bytes())
    image = (args.candidate_dir / manifest["image"]).read_bytes()
    candidate = hashlib.sha256(image).hexdigest()
    assert candidate == manifest["image_sha256"]
    symbols = {name: item["address"] for name, item in manifest["symbols"].items()}
    original = args.stock.read_bytes()
    assert hashlib.sha256(original).hexdigest() == manifest["stock_sha256"]
    for site, target in zip(STARTUP_SITES, FACTORY_TARGETS):
        assert decode_jal(original[4096:], site, 1) == target
        assert decode_jal(image[4096:], site, 1) == (symbols["board_power_on_startup"] if
                                                    site == STARTUP_SITES[2] else target)
    measured = bool(manifest["power_on_safe_mode"]["reference_count"])
    assert bool(args.fixed_pair_captures) == bool(manifest["power_on_safe_mode"].get("fixed_pair_only"))
    if args.fixed_pair_captures:
        cases = dict(fixed_pair_cases(*args.fixed_pair_captures, args.additional_full_press,
                                      2 if args.additional_result == "safe" else 3))
        conservative = bool(manifest.get("ep2_diagnostic") or
                            manifest.get("power_on_safe_mode", {}).get("requires_released_pair"))
        if conservative:
            for name, (samples, reason) in list(cases.items()):
                if "only" in name:
                    cases[name] = samples, 3
            rest, _ = cases["fully_released"]
            held, _ = cases["both_fully_held"]
            partial, _ = cases["mid_travel"]
            cases["partial_escape_with_space_released"] = partial[:10] + rest[10:], 3
            cases["timeout_after_pressed_samples"] = bytes((held[0] | 8, held[1])) + held[2:], 3
            cases["invalid_space_calibration_with_escape_released"] = rest[:16] + bytes((0,)) + rest[17:], 3
        if manifest["version"] == "0.17.4.63" or manifest.get("build_profile") in ("combined-production", "combined-usb-probe"):
            for key, offset in (("escape", 2), ("space", 10)):
                for name, samples, low, high, reason in (
                    ("pressed_limit", held, 26900, 27000, 2),
                    ("above_pressed_limit", held, 27000, 27001, 3),
                    ("released_limit", rest, 50000, 50100, 0),
                    ("below_released_limit", rest, 49999, 50000, 3),
                    ("zero", held, 0, 1, 3),
                    ("highest_valid_code", rest, 65533, 65534, 0),
                    ("saturated", rest, 65534, 65535, 3),
                ):
                    capture = samples[:offset] + struct.pack("<HH", low, high) + samples[offset+4:]
                    cases[f"{key}_{name}"] = capture, reason
        depths = [replay(image, symbols, state, False, assigned, measured, pair, conservative)
                  for state in (0x1800, 0x1808) for assigned in (False, True) for pair in cases.values()]
    else:
        cases = {}
        depths = [replay(image, symbols, state, held, assigned, measured)
                  for state in (0x1800, 0x1808) for held in (False, True) for assigned in (False, True)]
    evidence = {"candidate_sha256": candidate, "cases": len(depths),
                "maximum_wrapper_stack_bytes_with_modeled_acquisition": max(depths),
                "measured_reference_fixture": measured and not cases,
                "fixed_pair_scenarios": list(cases),
                "additional_full_press_result": args.additional_result if args.additional_full_press else None,
                "scope": "Exact startup instructions and classifier. Native initializer bodies and physical ADC inputs modeled."}
    if args.output:
        args.output.write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(evidence))


if __name__ == "__main__":
    main()
