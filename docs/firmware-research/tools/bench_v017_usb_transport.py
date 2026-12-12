#!/usr/bin/env python3
"""Compare linked boot service and replay managed native USB faults on RV32."""

import argparse
import hashlib
import json
import struct
from pathlib import Path

from unicorn import UC_HOOK_MEM_READ

from bench_native_usb_dma_rv32 import (
    BUS, COMPLETE, DESC, ISR, PRIME, READY, STATUS, USB0, Replay,
    descriptor_addresses, descriptor_words, endpoint_mask, jal_target, reg, select_managed_mode,
)


V016 = "6f1e2224f4616eb6e314b4ec18950fbf6e7fc37d6095829606268fb1a1f9b1da"
RING_CONTROL = (0x8D224, 0x8D21C, 0x8D214, 0x8D20C, 0x8D204)
RING_BACKING = (0x80920, 0x80898, 0x8088C, 0x80880, 0x80858)
RING_SLOTS = (16, 8, 4, 4, 8)
WIDTHS = (8, 17, 3, 3, 5)
FLUSH = USB0 + 0x1B4
MIE = 8
LEGACY_BOOT_SEND = 0x80033C28


class Transport(Replay):
    def __init__(self, payload, managed):
        super().__init__(payload)
        self.managed = managed
        self.packets = []
        self.owners = {}
        self.result = "armed"
        self.mmio_reads = 0
        self.dlm_reads = self.dlm_writes = 0
        self.irq_off = 0
        self.max_irq_off = 0
        self.min_stack = 0x97FE0
        self.next_register_values = {}
        self.cpu.hook_add(UC_HOOK_MEM_READ, self.on_read, begin=USB0, end=USB0 + 0xFFF)
        self.cpu.hook_add(UC_HOOK_MEM_READ, self.on_read, begin=0x80000, end=0x97FFF)
        for address, slots, width, backing in zip(RING_CONTROL, RING_SLOTS, WIDTHS, RING_BACKING):
            self.words(address, (width << 24) | (slots << 16), backing)
        self.words(USB0 + 0x140, 1)
        self.words(USB0 + 0x158, DESC)
        self.words(USB0 + 0x184, 1)
        self.words(USB0 + 0x1C4, 1 << 23, 1 << 23)
        self.words(0x8D2C4, 1)
        self.words(0x8D2D0, 0x200)
        self.words(0x8D2F4, 1)
        self.cpu.mem_write(0x80584, b"\x03")
        self.cpu.mem_write(0x8D280, b"\1\1")
        self.cpu.mem_write(BUS + 32, b"\1")
        self.cpu.mem_write(BUS + 52, b"\1")

    def on_read(self, _cpu, _access, address, _size, _value, _data):
        self.mmio_reads += USB0 <= address < USB0 + 0x1000
        self.dlm_reads += 0x80000 <= address < 0x98000

    def on_write(self, cpu, access, address, size, value, data):
        super().on_write(cpu, access, address, size, value, data)
        self.dlm_writes += 0x80000 <= address < 0x98000
        if address == FLUSH and self.managed:
            assert value in (endpoint_mask(0x81), endpoint_mask(0x82))
            assert not (self.read(PRIME)[0] & value)
        if address != PRIME:
            return
        assert value in (endpoint_mask(0x81), endpoint_mask(0x82))
        endpoint = 0x81 if value == endpoint_mask(0x81) else 0x82
        assert endpoint not in self.owners
        assert not (self.read(FLUSH)[0] & value)
        assert not (self.read(READY)[0] & value)
        qh, td = descriptor_addresses(endpoint)
        length, source = self.read(td + 28)[0], self.read(td + 8)[0]
        assert self.read(qh + 8) == (td,)
        assert self.read(td, 8) == descriptor_words(length, source)
        if self.managed:
            assert source % 32 == 0 and 0x8A960 <= source <= 0x8B940
        packet = bytes(cpu.mem_read(source, length))
        self.packets.append((endpoint, packet))
        self.owners[endpoint] = (length, source, packet)
        if self.result == "armed":
            self.words(qh + 4, td)
            self.next_register_values = {PRIME: 0, READY: self.read(READY)[0] | value}

    def on_instruction(self, cpu, address, size, data):
        super().on_instruction(cpu, address, size, data)
        for register, value in self.next_register_values.items():
            self.words(register, value)
        self.next_register_values.clear()
        status = cpu.reg_read(reg.UC_RISCV_REG_MSTATUS)
        self.irq_off = self.irq_off + 1 if not (status & MIE) else 0
        self.max_irq_off = max(self.max_irq_off, self.irq_off)
        self.min_stack = min(self.min_stack, cpu.reg_read(reg.UC_RISCV_REG_SP))

    def execute(self, address, *args, in_irq=False):
        self.mmio_reads = self.dlm_reads = self.dlm_writes = self.irq_off = self.max_irq_off = 0
        self.min_stack = 0x97FE0
        mask = 0 if in_irq else MIE
        self.cpu.reg_write(reg.UC_RISCV_REG_MSTATUS, mask)
        super().run(address, *args)
        assert self.cpu.reg_read(reg.UC_RISCV_REG_MSTATUS) & MIE == mask
        return {
            "instructions": self.instructions, "device_reads": self.mmio_reads,
            "device_writes": sum(USB0 <= address < USB0 + 0x1000 for address, _, _ in self.writes),
            "dlm_reads": self.dlm_reads, "dlm_writes": self.dlm_writes, "peak_critical_instructions": self.max_irq_off,
            "stack_span_in_replay": 0x97FE0 - self.min_stack,
        }

    def seed(self, ring, *packets):
        assert all(len(p) == WIDTHS[ring] for p in packets)
        self.cpu.mem_write(RING_BACKING[ring], b"".join(packets))
        self.cpu.mem_write(RING_CONTROL[ring], bytes([len(packets), 0]))

    def cursor(self, ring):
        return self.cpu.mem_read(RING_CONTROL[ring] + 1, 1)[0]

    def retire(self, endpoint, token=0x8000):
        mask = endpoint_mask(endpoint)
        qh, td = descriptor_addresses(endpoint)
        length, source, submitted = self.owners.pop(endpoint)
        assert self.read(td, 8) == descriptor_words(length, source)
        assert bytes(self.cpu.mem_read(source, length)) == submitted
        self.words(qh + 4, 0)
        self.words(td + 4, token)
        self.words(PRIME, self.read(PRIME)[0] & ~mask)
        self.words(READY, self.read(READY)[0] & ~mask)
        self.latch[STATUS] = 1
        self.latch[COMPLETE] |= mask
        self.latch_changed = True
        timing = self.execute(ISR, 0, in_irq=True)
        assert not self.latch[COMPLETE]
        return timing

    def snapshot(self, addr):
        area = 0x97A00
        self.execute(addr, area)
        report = bytes(self.cpu.mem_read(area, 52))
        assert report[0] in (1, 2)
        return report[1], struct.unpack_from("<25H", report, 2)


def healthy(payload, managed, symbols=None):
    machine = Transport(payload, managed)
    if symbols:
        select_managed_mode(machine, symbols)
    # Both native callsites are measured through the actual linked entry.
    service = jal_target(payload, 0x8002CAC6)
    assert service == jal_target(payload, 0x80026E58)
    idle = machine.execute(service)
    first, second = b"\x02\0\x1a" + bytes(5), bytes(8)
    machine.seed(0, first, second)
    new = machine.execute(service)
    assert machine.packets == [(0x81, first)]
    assert machine.cursor(0) == 1
    busy = machine.execute(service)
    assert machine.packets == [(0x81, first)]
    assert machine.cursor(0) == 1
    complete = machine.retire(0x81)
    return {"idle": idle, "boot_submit_armed": new, "boot_busy_with_next_queued": busy,
            "boot_completion_isr": complete}


def publish(payload, target, managed):
    machine = Transport(payload, managed)
    control, buffer = RING_CONTROL[0], 0x97A00
    first = b"\0\0\x1a" + bytes(5)
    machine.cpu.mem_write(buffer, first)
    normal = machine.execute(target, control, buffer)
    assert machine.cpu.mem_read(control, 2) == b"\1\0"
    assert machine.cpu.mem_read(RING_BACKING[0], 8) == first
    machine.seed(0, *([first] * 15))
    full = machine.execute(target, control, buffer)
    cursor = bytes(machine.cpu.mem_read(control, 2))
    assert cursor == (b"\x0f\0" if managed else b"\0\0")
    return {"normal": normal, "full": full, "full_cursors": list(cursor)}


def all_formats(payload, symbols):
    machine = Transport(payload, True)
    select_managed_mode(machine, symbols)
    service, snapshot = (symbols[k]["address"] for k in
                         ("board_native_usb_consume", "board_native_usb_snapshot"))
    for i, width in enumerate(WIDTHS):
        machine.seed(i, bytes([i]) * width)
    machine.execute(service)
    assert machine.packets == [(0x81, bytes(8)), (0x82, b"\1" * 17)]
    machine.retire(0x81)
    for i in range(1, 5):
        assert machine.packets[-1] == (0x82, bytes([i]) * WIDTHS[i])
        assert machine.cursor(i) == 1
        machine.retire(0x82)
        machine.execute(service)
    assert len(machine.packets) == 5
    flags, counts = machine.snapshot(snapshot)
    assert flags == 0 and counts[0] == counts[2] == 0
    assert counts[4:8] == (1, 1, 0, 1) and counts[14:18] == (4, 4, 0, 4)


def delayed_and_late(payload, symbols):
    machine = Transport(payload, True)
    select_managed_mode(machine, symbols)
    service, snapshot = (symbols[k]["address"] for k in
                         ("board_native_usb_consume", "board_native_usb_snapshot"))
    first, second = b"\x04\x00\x0f\x00\x00", b"\x04\x00\x00\x0f\x00"
    machine.seed(4, first, second)
    machine.result = "prime_stall"
    attempt = machine.execute(service)
    assert machine.cursor(4) == 0
    machine.words(0x8D2F4, 103)
    watchdog = machine.execute(service)
    assert machine.cursor(4) == 0 and len(machine.packets) == 1
    machine.words(0x8D2F4, 130)
    machine.execute(service)
    flags, counts = machine.snapshot(snapshot)
    assert flags & (2 | 8 | 32 | 128) == (2 | 8 | 32 | 128)
    assert counts[16] == 1 and counts[20] == 1 and counts[21] == 0
    machine.retire(0x82)
    assert machine.cursor(4) == 1
    machine.execute(service)
    assert machine.read(FLUSH)[0] == endpoint_mask(0x82)
    for _ in range(3):
        machine.execute(service)
    assert len(machine.packets) == 1
    machine.words(FLUSH, 0)
    machine.execute(service)
    assert len(machine.packets) == 1
    machine.result = "armed"
    machine.execute(service)
    assert machine.cursor(4) == 2 and machine.packets == [(0x82, first), (0x82, second)]
    machine.retire(0x82)
    flags, counts = machine.snapshot(snapshot)
    assert flags & (2 | 32 | 128) == 0
    assert counts[14:23] == (2, 2, 1, 1, 0, 1, 1, 1, 1)
    return {"prime_without_acceptance": attempt, "watchdog_while_prime_stuck": watchdog}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path, help="pinned v0.16 linked image")
    parser.add_argument("candidate", type=Path)
    parser.add_argument("manifest", type=Path)
    args = parser.parse_args()
    baseline, candidate = args.baseline.read_bytes(), args.candidate.read_bytes()
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    assert hashlib.sha256(baseline).hexdigest() == V016
    assert hashlib.sha256(candidate).hexdigest() == manifest["image_sha256"]
    candidate = candidate[4096:]
    result = {"baseline_sha256": V016, "candidate_sha256": manifest["image_sha256"],
              "baseline": healthy(baseline[4096:], False), "managed": healthy(candidate, True, manifest["symbols"])}
    result["queue_publication"] = {
        "baseline": publish(baseline[4096:], 0x80033962, False),
        "managed": publish(candidate, manifest["symbols"]["board_native_usb_push"]["address"], True),
    }
    all_formats(candidate, manifest["symbols"])
    result["recovery"] = delayed_and_late(candidate, manifest["symbols"])
    result["scenarios_passed"] = ["boot healthy and busy", "boot + exact EP2 order",
                                   "stuck PRIME, late mouse retirement, FLUSH then new owner"]
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
