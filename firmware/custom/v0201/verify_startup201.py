"""XS117 addressed-but-unconfigured host suspend/resume in Unicorn.

Execute the linked setup dispatcher, USB ISR, connection task and scheduler.
Register latches, timer, endpoint I/O and the startup sensors are modeled.
SPDX-License-Identifier: MIT
"""
import hashlib
import json
from pathlib import Path
import struct
import sys

if not __debug__:
    raise RuntimeError("Run with Python assertions enabled")

ROOT = Path(__file__).resolve().parent
PREVIOUS = ROOT.parent / "v020"
sys.path.insert(0, str(PREVIOUS))
from supervised.verify_recovery import APP, Boot, STOP, check_usb_persona, reg, state_layout, uc, word

USB, TICK, ONLINE, NATIVE = 0xf300c000, 0x8de40, 0x8de10, 0x8058c
STATUS, INTERRUPTS, ADDRESS, PORT, FLUSH = (USB + off for off in (0x144, 0x148, 0x154, 0x184, 0x1b4))
CONFIG, LATCH = 0x91a1c, 0x881f8
MASK = 0xffffffff


def case(data, symbols, fields, pref, start, scenario):
    t = Boot(data, symbols, pref=pref)
    assert t.selector == pref
    m = t.m
    m.mem_map(USB, 4096)
    check_usb_persona(t, True)
    m.mem_write(0x881f4, word(0x8e800))
    m.mem_write(0x8e800, word(USB) + word(0x8f000))
    m.mem_write(0x91bf8, word(symbols["event"]))
    m.mem_write(INTERRUPTS, word(0x147))
    events, online, signals = [], [], []

    def callback(cpu, pc, size, user):
        assert cpu.reg_read(reg.UC_RISCV_REG_A0) == 0
        events.append(cpu.reg_read(reg.UC_RISCV_REG_A1))

    def write(cpu, access, addr, size, value, user):
        if addr == ONLINE and value & 1:
            online.append(value)
        if addr == PORT and value & 64:
            signals.append(value)

    def drained(cpu, access, addr, size, value, user):
        cpu.mem_write(FLUSH, word(0))

    m.hook_add(uc.UC_HOOK_CODE, callback, begin=symbols["event"], end=symbols["event"])
    m.hook_add(uc.UC_HOOK_MEM_READ, drained, begin=FLUSH, end=FLUSH)
    for address in (ONLINE, PORT):
        m.hook_add(uc.UC_HOOK_MEM_WRITE, write, begin=address, end=address)

    def get(addr, size=1):
        return int.from_bytes(m.mem_read(addr, size), "little")

    def tick(elapsed):
        m.mem_write(TICK, word((start + elapsed) & MASK))

    def irq(bits, port=5):
        events.clear()
        m.mem_write(PORT, word(port))
        m.mem_write(STATUS, word(bits))
        t.run(APP + 0x1223c, STOP, 0)
        m.mem_write(STATUS, word(0))  # modeled W1C
        t.run(APP + 0xe272)
        return events

    def setup(request):
        events.clear()
        m.mem_write(0x9f000, struct.pack("<BBHHH", 0, request, 1, 0, 0) + bytes(8))
        t.run(APP + 0x125f2, STOP, 0, 0x9f000, 0x9f008, 0x9f00c)
        assert t.read(reg.UC_RISCV_REG_A0) == 1
        t.run(APP + 0xe272)

    tick(0)
    assert irq(0x40) == [1] and get(fields["usb_startup"]) == 2
    setup(5)  # SET_ADDRESS, no SET_CONFIGURATION yet
    assert get(CONFIG, 2) == 0x100 and get(ADDRESS, 4) >> 25 == 1
    assert irq(0x100, 0x85) == [5]
    assert get(NATIVE) == 4 and get(fields["suspended"]) == get(LATCH) == get(CONFIG + 5) == 1
    tick(1000)
    if scenario == "reset":
        # Adversarial address loss before a stale port-change IRQ, followed
        # by a bus reset coincident with another port change.
        m.mem_write(ADDRESS, word(0))
        m.mem_write(CONFIG + 1, b"\0")
        assert irq(4) == [3] and get(fields["suspended"]) == 1 and get(LATCH) == 1
        assert get(fields["usb_startup_at"], 4) == start
        assert irq(0x44) == [1, 3] and get(CONFIG, 2) == 0
        setup(5)
    else:
        assert irq(4) == [6, 3] and not get(CONFIG + 5)
    assert not get(LATCH) and not get(fields["suspended"]) and get(fields["usb_startup"]) == 2
    assert get(fields["usb_startup_at"], 4) == (start + 1000) & MASK
    assert get(NATIVE) == 1 and not get(ONLINE) & 1 and not online and not signals

    # The original deadline is already past. A valid host resume must
    # restart the grace period without claiming the keyboard is online.
    tick(5999)
    t.run(symbols["board_schedule_hook"])
    assert get(fields["usb_startup"]) == 2 and get(fields["usb_phase"]) == 0
    assert not online and not signals
    if scenario == "deadline":
        tick(6000)
        t.run(symbols["board_schedule_hook"])
        assert get(fields["usb_startup"]) == 3 and get(fields["usb_phase"]) == 3
        assert not online
    else:
        setup(9)  # SET_CONFIGURATION
        assert events == [7] and get(CONFIG, 2) == 0x101
        assert get(NATIVE) == 3 and get(ONLINE) & 1 and online
    assert not signals


def run():
    parent = json.loads((PREVIOUS / "build-manifest.json").read_bytes())
    elf = PREVIOUS / "AE64-Pro-v0.20.elf"
    assert hashlib.sha256(elf.read_bytes()).hexdigest() == parent["elf_sha256"]
    fields, _ = state_layout(parent["symbols"], elf)
    results = {}
    for index, filename in enumerate(("build-manifest.json", "non-socdv2-manifest.json")):
        m = json.loads((ROOT / filename).read_bytes())
        data = (ROOT / m["name"]).read_bytes()
        assert hashlib.sha256(data).hexdigest() == m["sha256"] and m["version"] == f"0.20.1.{index}"
        assert m["symbols"]["state"] == parent["symbols"]["state"]
        for pref in (1, 2):
            for start in (10, MASK - 255):
                for scenario in ("configure", "deadline", "reset"):
                    case(data, m["symbols"], fields, pref, start, scenario)
        results[m["sha256"]] = dict(version=m["version"], transports=[1, 2], cases=12, rollover=6,
                                    addressed_resumes=8, zero_address_resets=4, configured=8,
                                    grace_deadlines=4, premature_online_writes=0, force_resume_writes=0)
    assert len(results) == 2
    return dict(result="PASS", hardware=False, grace_ms=5000, images=results,
                scope="Linked USB setup, suspend and port-change IRQs, connection task and scheduler in Unicorn.")


if __name__ == "__main__":
    print(json.dumps(run()))
