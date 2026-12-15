"""Check linked RV32 boot switch register behavior and factory clear."""
import hashlib
import json
import sys
from pathlib import Path
from unicorn import UC_ARCH_RISCV, UC_MODE_RISCV32, UC_HOOK_CODE, UC_HOOK_MEM_WRITE, Uc
from unicorn import riscv_const as rv

BASE = 0x80021000
NATIVE_PUSH = 0x80033962
NATIVE_COMPLETION = 0x8002FDE0
AUX_EPILOGUE = 0x80026554
SP = 0x98C00
REGS = {f"x{i}": getattr(rv, f"UC_RISCV_REG_X{i}") for i in range(1, 32)}
SITES = {
    0x5E58: ("consumer", "board_adc_report_consumer", "board_native_usb_consume"),
    0xBAC6: ("consumer", "board_adc_report_consumer", "board_native_usb_consume"),
    0x54E0: ("push", NATIVE_PUSH, "board_native_usb_push"),
    0x552E: ("push", NATIVE_PUSH, "board_native_usb_push_nkro"),
    0x556A: ("aux", NATIVE_PUSH, "board_native_usb_publish_aux"),
    0x5588: ("aux", NATIVE_PUSH, "board_native_usb_publish_aux"),
    0x55A4: ("aux", NATIVE_PUSH, "board_native_usb_publish_aux"),
    0xB6B2: ("history", NATIVE_PUSH, None),
    0xB6C6: ("history", NATIVE_PUSH, None),
    0xB6F0: ("history", NATIVE_PUSH, None),
    0xB708: ("history", NATIVE_PUSH, None),
    0xF48E: ("completion", NATIVE_COMPLETION, "board_native_usb_completion_capture"),
}


def make_machine(payload):
    core = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
    core.mem_map(BASE, 0x40000)
    core.mem_write(BASE, payload)
    core.mem_map(0x80000, 0x20000)
    return core


def check_route(payload, symbols, offset, mode, status):
    core = make_machine(payload)
    entry = BASE + offset
    kind, native, managed = SITES[offset]
    if offset == 0x55a4 and "board_dual_usb_publish_mouse" in symbols:
        native = "board_qol_native_mouse"
    target = (managed or entry + 4) if mode == 2 else native
    if isinstance(target, str):
        target = symbols[target]["address"]
    core.mem_write(symbols["board_power_on_safe_usb_selected"]["address"], bytes((mode,)))
    for index, register in enumerate(REGS.values()):
        core.reg_write(register, 0x72432510 + index * 16)
    core.reg_write(rv.UC_RISCV_REG_SP, SP)
    core.reg_write(rv.UC_RISCV_REG_MSTATUS, status)
    before = {name: core.reg_read(register) for name, register in REGS.items()}
    steps = []
    writes = []

    def step(core, address, width, _):
        steps.append(address)
        if address == target:
            core.emu_stop()

    def write(_, __, address, size, value, ___):
        writes.append((address, size, value))

    core.hook_add(UC_HOOK_CODE, step)
    core.hook_add(UC_HOOK_MEM_WRITE, write)
    core.emu_start(entry, BASE + 0x3FFFC, count=100)
    assert steps[-1] == target, (hex(entry), mode, hex(target), list(map(hex, steps)))
    after = {name: core.reg_read(register) for name, register in REGS.items()}
    expected = before.copy()
    if kind != "history" or mode != 2:
        expected["x1"] = AUX_EPILOGUE if kind == "aux" and mode == 2 else entry + 4
    assert after == expected, (hex(entry), mode, expected, after)
    assert core.reg_read(rv.UC_RISCV_REG_MSTATUS) == status
    assert writes == [(SP - 4, 4, before["x5"])], writes
    return len(steps) - 2


def check_bss(payload, include_symbols):
    low, high = 0x80598, 0x8D388
    for name in include_symbols:
        assert low <= include_symbols[name]["address"] < high
    for byte in (0x22, 0xFF):
        core = make_machine(payload)
        core.mem_write(low - 8, bytes((byte,)) * (high - low + 16))
        core.reg_write(rv.UC_RISCV_REG_GP, 0x80B00)
        core.reg_write(rv.UC_RISCV_REG_SP, SP)
        core.emu_start(0x800353D6, 0x800353F0, count=2000000)
        assert core.reg_read(rv.UC_RISCV_REG_PC) == 0x800353F0
        assert core.mem_read(low, high - low) == bytes(high - low)
        assert core.mem_read(low - 8, 8) == core.mem_read(high, 8) == bytes((byte,)) * 8
    return high - low


def main():
    build, output = map(Path, sys.argv[1:])
    manifest = json.loads((build / "build-manifest.json").read_bytes())
    image = (build / manifest["image"]).read_bytes()
    sha = hashlib.sha256(image).hexdigest()
    assert sha == manifest["image_sha256"]
    payload = image[4096:]
    symbols = manifest["symbols"]
    costs = {}
    for mode in (0, 1, 2, 255):
        costs[str(mode)] = {}
        for offset in SITES:
            assert len(set(counts := [check_route(payload, symbols, offset, mode, status)
                                      for status in (0x1800, 0x1808)])) == 1
            costs[str(mode)][f"{offset:#06x}"] = counts[0]
    bss = check_bss(payload, {name: symbols[name] for name in
                            ("board_power_on_safe_usb_selected", "adc_report_consumer_busy")})
    data = {
        "candidate_sha256": sha,
        "entry_assertion_cases": 96,
        "mode_encoding": {"0": "pending native", "1": "confirmed native", "2": "managed", "255": "invalid native"},
        "bridge_instructions_excluding_site_and_destination": costs,
        "temporary_stack_bytes": 16,
        "temporary_stack_write_bytes": 4,
        "mstatus_preserved": True,
        "factory_bss_bytes_cleared": bss,
        "factory_bss_nonzero_prefills": [0x22, 0xff],
        "scope": "Linked instructions executed in Unicorn with distinct mode/register fixtures. Cold/warm hardware effects unmeasured."
    }
    output.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(data, indent=2))


if __name__ == "__main__":
    main()
