"""Force input preemption on the linked factory ledger and composer."""
import argparse
import hashlib
import json
from pathlib import Path
import struct

from unicorn import Uc, UC_ARCH_RISCV, UC_HOOK_CODE, UC_MODE_RISCV32
from unicorn import riscv_const as rv

BASE = 0x80021000
PINNED = "6f1e2224f4616eb6e314b4ec18950fbf6e7fc37d6095829606268fb1a1f9b1da"
GP, STACK, RETURN = 0x80B00, 0x94500, 0x80050000
PRESS, RELEASE, APPEND = 0x800256EE, 0x8002584A, 0x80025718
COMPOSE, AFTER_COUNT, SCHEDULE = 0x80025994, 0x80025A02, 0x800263F4
TASK, IRQ_PUBLISH = 0x80027E58, 0x80026B7E
LEDGER, COUNT, DIRTY = 0x80608, 0x8D1FC, 0x8D1F4
FLAGS, WORK_BOOT, WORK_NKRO = 0x8081C, 0x8081D, 0x80825
MIE = 8


class Fixture:
    def __init__(self, image):
        self.m = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
        self.m.mem_map(BASE, 0x40000)
        self.m.mem_write(BASE, image[4096:])
        self.m.mem_map(0x80000, 0x16000)
        self.m.mem_write(SCHEDULE, bytes.fromhex("67800000"))
        for register, value in ((rv.UC_RISCV_REG_GP, GP), (rv.UC_RISCV_REG_SP, STACK),
                                (rv.UC_RISCV_REG_MSTATUS, MIE), (rv.UC_RISCV_REG_S0, 0x8D000)):
            self.m.reg_write(register, value)
        self.put(WORK_NKRO, 1)
        self.schedules = []
        self.composes = self.instructions = self.masked = self.current_masked = self.longest_masked = 0
        self.m.hook_add(UC_HOOK_CODE, self.observe)

    def observe(self, m, pc, *_):
        self.instructions += 1
        if self.enabled():
            self.current_masked = 0
        else:
            self.masked += 1
            self.current_masked += 1
            self.longest_masked = max(self.longest_masked, self.current_masked)
        if pc == COMPOSE:
            self.composes += 1
        elif pc == SCHEDULE:
            self.schedules.append((self.get(FLAGS), self.get(DIRTY), bytes(m.mem_read(WORK_BOOT, 8)).hex()))

    def enabled(self):
        return bool(self.m.reg_read(rv.UC_RISCV_REG_MSTATUS) & MIE)

    def get(self, address, width=1):
        return int.from_bytes(self.m.mem_read(address, width), "little")

    def put(self, address, value, width=1):
        self.m.mem_write(address, value.to_bytes(width, "little"))

    def seed(self, pairs):
        self.put(COUNT, len(pairs), 4)
        if pairs:
            self.m.mem_write(LEDGER, bytes(v for pair in pairs for v in pair))
        self.put(DIRTY, bool(pairs))

    def pairs(self):
        count = self.get(COUNT, 4)
        return list(struct.iter_unpack("BB", self.m.mem_read(LEDGER, count * 2))) if count else []

    def execute(self, entry, stop):
        self.m.emu_start(entry, stop, count=20000)
        assert self.m.reg_read(rv.UC_RISCV_REG_PC) == stop, (hex(entry), hex(stop))

    def access(self, usage, owner, entry=PRESS, stop=RETURN):
        for register, value in ((rv.UC_RISCV_REG_A0, usage), (rv.UC_RISCV_REG_A1, owner),
                                (rv.UC_RISCV_REG_RA, RETURN)):
            self.m.reg_write(register, value)
        self.execute(entry, stop)

    def irq(self, callback):
        saved = self.m.context_save()
        self.m.reg_write(rv.UC_RISCV_REG_SP, STACK - 0x800)
        self.m.reg_write(rv.UC_RISCV_REG_MSTATUS, MIE)
        callback()
        self.m.context_restore(saved)


def append_race(image):
    f = Fixture(image)
    f.access(26, 1, stop=APPEND)
    preempted = f.enabled()
    if preempted:
        f.irq(lambda: f.access(4, 2))
    f.execute(APPEND, RETURN)
    if not preempted:
        f.irq(lambda: f.access(4, 2))
    assert f.enabled()
    return {"interrupted_mutation": preempted, "ledger": f.pairs(), "dirty": f.get(DIRTY)}


def compose_race(image):
    f = Fixture(image)
    f.seed([(26, 1)])
    f.put(0x8D2D4, 0x100, 4)
    f.execute(TASK, AFTER_COUNT)
    assert f.enabled()
    def nested():
        f.access(4, 2)
        f.execute(IRQ_PUBLISH, IRQ_PUBLISH + 8)
    f.irq(nested)
    f.execute(AFTER_COUNT, TASK + 12)
    first = {"schedules": f.schedules[:], "compositions": f.composes, "dirty": f.get(DIRTY)}
    if f.get(DIRTY):
        f.execute(TASK, TASK + 12)
    assert f.pairs() == [(26, 1), (4, 2)]
    return {"first_pass": first, "all_schedules": f.schedules, "max_masked": f.longest_masked}


def bounds(image):
    pairs = tuple((4, n) for n in range(1, 129))
    result = {}
    for name, seed, action, usage, owner in (
        ("one_press", (), PRESS, 26, 1),
        ("full_search_press", pairs[:-1], PRESS, 26, 127),
        ("full_search_release", pairs, RELEASE, 4, 128),
        ("longest_shift_release", pairs, RELEASE, 4, 1),
    ):
        f = Fixture(image)
        f.seed(seed)
        f.access(usage, owner, entry=action)
        assert f.m.reg_read(rv.UC_RISCV_REG_SP) == STACK
        result[name] = {"instructions": f.instructions, "masked": f.masked, "longest_masked": f.longest_masked}
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    a, b = args.baseline.read_bytes(), args.candidate.read_bytes()
    assert hashlib.sha256(a).hexdigest() == PINNED
    old_append, new_append = append_race(a), append_race(b)
    assert old_append["ledger"] == [(26, 1)] and old_append["interrupted_mutation"]
    assert new_append["ledger"] == [(26, 1), (4, 2)] and not new_append["interrupted_mutation"]
    old_compose, new_compose = compose_race(a), compose_race(b)
    assert old_compose["first_pass"]["compositions"] == 2 and old_compose["first_pass"]["dirty"] == 0
    assert new_compose["first_pass"]["compositions"] == 1 and new_compose["first_pass"]["dirty"] == 1
    assert new_compose["first_pass"]["schedules"][0][0] & 3 == 0
    assert new_compose["all_schedules"][1][0] & 1
    assert "1a04" in new_compose["all_schedules"][1][2], new_compose
    evidence = {"baseline_sha256": PINNED, "candidate_sha256": hashlib.sha256(b).hexdigest(),
                "model": "Linked RV32 input paths with forced IRQ edges and observed scheduler entry.",
                "native_append": {"before": old_append, "after": new_append},
                "concurrent_composition": {"before": old_compose, "after": new_compose},
                "ledger_brackets": {"before": bounds(a), "after": bounds(b)}}
    if args.report:
        args.report.write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf8")
    print("PASS: exact linked ledger and composer forced-preemption cases.")


if __name__ == "__main__":
    main()
