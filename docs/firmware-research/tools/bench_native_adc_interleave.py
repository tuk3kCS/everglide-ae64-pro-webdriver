#!/usr/bin/env python3
"""Reproduce concurrent pops on the factory report-ring consumer in RV32 replay."""
import argparse
import hashlib
import json
import struct
from pathlib import Path

from unicorn import UC_ARCH_RISCV, UC_HOOK_CODE, UC_MODE_RISCV32, Uc
from unicorn.riscv_const import (
    UC_RISCV_REG_A0, UC_RISCV_REG_A1, UC_RISCV_REG_GP, UC_RISCV_REG_MSTATUS,
    UC_RISCV_REG_PC, UC_RISCV_REG_RA, UC_RISCV_REG_SP,
)

FACTORY_SHA = "3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d"
IMAGE_BASE = 0x80021000
DEQUEUE = 0x800339AA
AFTER_READ_CURSOR = 0x800339AE
RETURN = 0x80022000
RING = 0x8D224
DATA = 0x8D500
TASK_OUT = 0x8D294
IRQ_OUT = 0x8D540
TASK_CALL = 0x8002CAC6
IRQ_CALL = 0x80026E58
BOOT_SEND = 0x80033C28
MIE = 8


def machine(payload):
    emu = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
    emu.mem_map(IMAGE_BASE, 0x40000)
    emu.mem_write(IMAGE_BASE, payload)
    emu.mem_map(0x80000, 0x10000)
    # Two entries pending, consumer starts at zero. Match the native
    # 8-byte ring descriptor and the boot report's fixed 8-byte stride.
    emu.mem_write(RING, struct.pack("<4BI", 2, 0, 4, 8, DATA))
    emu.mem_write(DATA, b"report01report02")
    return emu


def pop(emu, dest, stop=RETURN):
    emu.reg_write(UC_RISCV_REG_A0, RING)
    emu.reg_write(UC_RISCV_REG_A1, dest)
    emu.reg_write(UC_RISCV_REG_RA, RETURN)
    emu.emu_start(DEQUEUE, stop, count=250)


def read_result(emu):
    return {
        "task_record": bytes(emu.mem_read(TASK_OUT, 8)).decode("ascii"),
        "interrupt_record": bytes(emu.mem_read(IRQ_OUT, 8)).decode("ascii"),
        "producer_cursor": emu.mem_read(RING, 1)[0],
        "consumer_cursor": emu.mem_read(RING + 1, 1)[0],
    }


def jal_destination(payload, site):
    word, = struct.unpack_from("<I", payload, site - IMAGE_BASE)
    if word & 0xFFF != 0x0EF:
        raise ValueError(f"Expected a linking JAL at {site:#x}.")
    bits = ((word >> 21 & 0x3FF) << 1) | ((word >> 20 & 1) << 11) | ((word >> 12 & 0xFF) << 12)
    return site + bits - ((word >> 31) << 20)


def guarded_replay(candidate):
    payload = candidate[4096:]
    target = jal_destination(payload, TASK_CALL)
    assert target == jal_destination(payload, IRQ_CALL) and target >= 0x8003D000
    emu = machine(payload)
    emu.mem_write(0x8D2C4, struct.pack("<I", 1))  # Native keyboard service enabled.
    emu.mem_write(0x8D2D0, struct.pack("<I", 0x200))
    emu.mem_write(0x8D280, b"\x01")  # Boot endpoint is ready.
    emu.mem_write(0x8D2F4, struct.pack("<I", 1))
    # Model only the USB boundary. The consumer, cursor updates and scratch
    # writes remain the native instructions from the linked candidate.
    emu.mem_write(BOOT_SEND, bytes.fromhex("67800000"))
    sent = []
    send_mie = []

    def record_send(uc, address, size, user_data):
        a0 = uc.reg_read(UC_RISCV_REG_A0)
        a1 = uc.reg_read(UC_RISCV_REG_A1)
        assert a0 == TASK_OUT and a1 == 8
        sent.append(bytes(uc.mem_read(a0, a1)).decode("ascii"))
        send_mie.append(bool(uc.reg_read(UC_RISCV_REG_MSTATUS) & MIE))

    emu.hook_add(UC_HOOK_CODE, record_send, begin=BOOT_SEND, end=BOOT_SEND)
    emu.reg_write(UC_RISCV_REG_GP, 0x80B00)
    emu.reg_write(UC_RISCV_REG_SP, 0x8F000)
    emu.reg_write(UC_RISCV_REG_MSTATUS, MIE)
    emu.emu_start(TASK_CALL, AFTER_READ_CURSOR, count=250)
    assert emu.reg_read(UC_RISCV_REG_PC) == AFTER_READ_CURSOR
    assert emu.reg_read(UC_RISCV_REG_MSTATUS) & MIE
    task_context = emu.context_save()
    scratch = emu.mem_read(TASK_OUT, 8)

    # Keep the interrupted native frame in RAM. The IRQ wrapper would hold
    # the task's registers and use lower stack addresses until its return.
    emu.reg_write(UC_RISCV_REG_SP, 0x8EE00)
    emu.emu_start(IRQ_CALL, IRQ_CALL + 4, count=250)
    assert emu.reg_read(UC_RISCV_REG_PC) == IRQ_CALL + 4
    assert emu.reg_read(UC_RISCV_REG_SP) == 0x8EE00
    assert emu.reg_read(UC_RISCV_REG_MSTATUS) & MIE
    assert emu.mem_read(RING + 1, 1) == b"\x00" and not sent
    assert emu.mem_read(TASK_OUT, 8) == scratch

    emu.context_restore(task_context)
    emu.emu_start(AFTER_READ_CURSOR, TASK_CALL + 4, count=250)
    assert emu.reg_read(UC_RISCV_REG_PC) == TASK_CALL + 4
    assert emu.reg_read(UC_RISCV_REG_SP) == 0x8F000
    assert emu.reg_read(UC_RISCV_REG_MSTATUS) & MIE
    assert sent == ["report01"] and emu.mem_read(RING + 1, 1) == b"\x01"

    # A later native visit receives the remaining report once the endpoint
    # is ready. Exercise the direct IRQ call site with initial MIE clear.
    emu.mem_write(0x8D280, b"\x01")
    emu.reg_write(UC_RISCV_REG_MSTATUS, 0)
    emu.emu_start(IRQ_CALL, IRQ_CALL + 4, count=250)
    assert emu.reg_read(UC_RISCV_REG_PC) == IRQ_CALL + 4
    assert emu.reg_read(UC_RISCV_REG_SP) == 0x8F000
    assert not emu.reg_read(UC_RISCV_REG_MSTATUS) & MIE
    assert sent == ["report01", "report02"] and emu.mem_read(RING + 1, 1) == b"\x02"
    assert send_mie == [True, False]
    return {"candidate_sha256": hashlib.sha256(candidate).hexdigest(), "guard_target": hex(target),
            "nested_report_deferred": True, "sent_in_order": sent, "consumer_cursor": 2,
            "native_send_observed_mie": send_mie, "stack_and_mie_restored": True}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("factory", type=Path)
    parser.add_argument("--candidate", type=Path, help="Replay both guarded call sites in a linked candidate.")
    args = parser.parse_args()
    image = args.factory.read_bytes()
    if hashlib.sha256(image).hexdigest() != FACTORY_SHA:
        raise ValueError("Expected the pinned factory application container.")
    payload = image[4096:]
    signature = payload[DEQUEUE - IMAGE_BASE:AFTER_READ_CURSOR - IMAGE_BASE]
    if signature != bytes.fromhex("83471500"):
        raise ValueError("Unexpected instruction at the native dequeue entry.")
    emu = machine(payload)
    pop(emu, TASK_OUT)
    pop(emu, IRQ_OUT)
    serial = read_result(emu)
    assert serial == {
        "task_record": "report01", "interrupt_record": "report02",
        "producer_cursor": 2, "consumer_cursor": 2,
    }
    emu = machine(payload)
    pop(emu, TASK_OUT, AFTER_READ_CURSOR)
    task_context = emu.context_save()
    pop(emu, IRQ_OUT)
    emu.context_restore(task_context)
    emu.emu_start(AFTER_READ_CURSOR, RETURN, count=250)
    interleaved = read_result(emu)
    assert interleaved == {
        "task_record": "report01", "interrupt_record": "report01",
        "producer_cursor": 2, "consumer_cursor": 2,
    }
    report = {
        "factory_sha256": FACTORY_SHA,
        "model": "Native dequeue instructions with a forced preemption, no USB or hardware.",
        "serial": serial,
        "interleaved": interleaved,
    }
    if args.candidate:
        report["guarded"] = guarded_replay(args.candidate.read_bytes())
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
