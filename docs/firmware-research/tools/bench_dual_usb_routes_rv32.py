#!/usr/bin/env python3
"""Replay both linked USB boot routes against pinned native and managed images.

Unicorn executes the application and original native routines. The ADC probe
receives a recorded Hall capture, and the USB controller registers, tokens and
completion interrupts are modeled.
"""

import argparse
import hashlib
import json
from pathlib import Path
import struct

from unicorn import UC_HOOK_CODE, UC_HOOK_MEM_READ

from bench_endgame_travel_math_rv32 import decode_jal
from bench_native_usb_dma_rv32 import (
    CALLBACK, CALLBACK_TABLE, COMPLETE, CPU_REGISTERS, CTX, ISR, RETURN,
    SETUP, STATUS, descriptor_addresses, endpoint_mask, reg,
)
from bench_v017_usb_transport import (
    MIE, RING_BACKING, RING_CONTROL, RING_SLOTS, Transport, WIDTHS,
)


NATIVE_SHA = "8cf2a120308df3820d0583b44b6c47079986eeb925fcb757405bbc65b9cdaa41"
MANAGED_SHA = "5fc33a7ca4f5f2444720a945bcba431ba6bd4669757ea198c3c0cc870627aba0"
STOCK_PUSH = 0x80033962
STOCK_COMPLETION = 0x8002FDE0
ORIGINAL_CONSUMER = 0x8002C740
STAGING_FLAGS, NKRO_CACHE = 0x8081C, 0x80808
LINK_HISTORY = 0x8002C68C
END_PUBLISH = 0x80026554
STACK = 0x97FE0
PAYLOAD = 0x80021000
PACKET = 0x97900
PRESERVED = (reg.UC_RISCV_REG_SP, reg.UC_RISCV_REG_GP, reg.UC_RISCV_REG_TP,
             *(getattr(reg, f"UC_RISCV_REG_S{index}") for index in range(12)))
CONSUMERS = (0x80026E58, 0x8002CAC6)
PUBLISH = (0x800264E0, 0x8002652E, 0x8002656A, 0x80026588, 0x800265A4)
PUBLISH_SYMBOLS = ("push_boot", "push_nkro", "publish_aux", "publish_aux", "publish_aux")
HISTORY = ((0x8002C6B2, "boot_press", 0), (0x8002C6C6, "boot_release", 0),
           (0x8002C6F0, "nkro_press", 1), (0x8002C708, "nkro_release", 1))
COMPLETE_SITE = 0x8003048E


def read_build(directory):
    metadata = json.loads((directory / "build-manifest.json").read_bytes())
    image = (directory / metadata["image"]).read_bytes()
    assert hashlib.sha256(image).hexdigest() == metadata["image_sha256"]
    return metadata, image[4096:]


def packet(ring):
    ids = (0, 1, 3, 2, 4)
    return bytes((ids[ring], *range(0x20, 0x20 + WIDTHS[ring] - 1)))


def recorded_capture(path):
    raw = json.loads(path.read_bytes())
    data = raw["acquisition"]
    assert data["fixedComplete"] and data["complete"] and not data["timeout"] and not data["adcFault"]
    ranges = [tuple(item[key] for key in ("min", "max", "nativeBottom", "calibrationStatus", "slot"))
              for item in data["records"][:2]]
    assert [item[-1] for item in ranges] == [21, 111]
    return bytes((0x27, data["cycles"])) + b"".join(
        struct.pack("<HHHBB", *item) for item in (*ranges, (65535, 0, 0, 0, 255)))


class RouteReplay(Transport):
    def __init__(self, build, *, managed, capture=None, boot_selector=None):
        metadata, payload = build
        super().__init__(payload, managed)
        self.symbols = metadata["symbols"]
        self.capture = capture
        self.managed_access = []
        self.guard_stores = []
        self.trace = []
        self.capture_probe = self.address("power_on_sensor_probe")
        self.on_route = {
            STOCK_PUSH: "native_push",
            STOCK_COMPLETION: "native_complete",
            ORIGINAL_CONSUMER: "native_consume",
            self.address("board_adc_report_consumer"): "native_guard",
            self.address("board_native_usb_push"): "managed_push",
            self.address("board_native_usb_push_nkro"): "managed_nkro",
            self.address("board_native_usb_publish_aux"): "managed_aux",
            self.address("board_native_usb_consume"): "managed_consume",
            self.address("board_native_usb_completion_capture"): "managed_complete",
        }
        self.private = [(item["address"], item["address"] + item["bytes"])
                        for name in ("transport", "dma_reports") if (item := self.symbols.get(name))]
        if capture is not None:
            boot = self.address("board_power_on_detect")
            flag = self.address("board_power_on_safe_usb_selected")
            assert boot and flag and self.capture_probe
            self.execute(boot)
            assert self.cpu.mem_read(flag, 1) == bytes((2 if managed else 1,))
            self.execute(self.address("board_power_on_safe_usb"))
            assert self.cpu.reg_read(reg.UC_RISCV_REG_A0) == int(not managed)
        if boot_selector is not None:
            assert capture is None
            self.cpu.mem_write(self.address("board_power_on_safe_usb_selected"), bytes((boot_selector,)))
        if not managed:
            for lo, hi in self.private:
                self.cpu.mem_write(lo, bytes([0xC7]) * (hi - lo))
            self.cpu.hook_add(UC_HOOK_MEM_READ, self.protected_read, begin=0x8A960, end=0x8B95F)

    def address(self, name):
        return self.symbols.get(name, {}).get("address")

    def protected_read(self, _cpu, _access, address, size, _value, _data):
        if any(address < hi and address + size > lo for lo, hi in self.private):
            self.managed_access.append(("read", address, size))

    def on_write(self, cpu, access, address, size, value, data):
        super().on_write(cpu, access, address, size, value, data)
        if not self.managed and any(address < hi and address + size > lo for lo, hi in self.private):
            self.managed_access.append(("write", address, size))
        if address == self.address("adc_report_consumer_busy"):
            self.guard_stores.append(value)

    def on_instruction(self, cpu, address, size, data):
        super().on_instruction(cpu, address, size, data)
        if self.capture is not None and address == self.capture_probe:
            assert cpu.reg_read(reg.UC_RISCV_REG_A0) == 255
            cpu.mem_write(cpu.reg_read(reg.UC_RISCV_REG_A1), self.capture)
            cpu.reg_write(reg.UC_RISCV_REG_PC, cpu.reg_read(reg.UC_RISCV_REG_RA))
        if name := self.on_route.get(address):
            self.trace.append((name, cpu.reg_read(reg.UC_RISCV_REG_A0), cpu.reg_read(reg.UC_RISCV_REG_A1)))

    def window(self, start, end, *, ring=None, completion=None, interrupts=True, through_function=False,
               preserve_all=False):
        for register in CPU_REGISTERS:
            self.cpu.reg_write(register, 0x55AA0000 | register)
        self.cpu.reg_write(reg.UC_RISCV_REG_RA, RETURN)
        self.cpu.reg_write(reg.UC_RISCV_REG_GP, 0x80B00)
        self.cpu.reg_write(reg.UC_RISCV_REG_S0, STAGING_FLAGS)
        self.cpu.reg_write(reg.UC_RISCV_REG_SP, STACK)
        if ring is not None:
            self.cpu.reg_write(reg.UC_RISCV_REG_A0, RING_CONTROL[ring])
            self.cpu.reg_write(reg.UC_RISCV_REG_A1, PACKET)
            self.cpu.mem_write(PACKET, packet(ring))
        if completion is not None:
            self.cpu.reg_write(reg.UC_RISCV_REG_A0, CTX)
            self.words(COMPLETE, completion)
        mode = 0x1800 | (MIE if interrupts else 0)
        self.cpu.reg_write(reg.UC_RISCV_REG_MSTATUS, mode)
        preserved = CPU_REGISTERS if preserve_all else PRESERVED
        before = tuple(self.cpu.reg_read(register) for register in preserved)
        self.trace.clear()
        self.writes.clear()
        self.instructions = 0
        self.min_stack = STACK
        self.cpu.emu_start(start, end, count=10000)
        assert self.cpu.reg_read(reg.UC_RISCV_REG_PC) == end, (hex(start), hex(end))
        after = tuple(self.cpu.reg_read(register) for register in preserved)
        assert after == before, (hex(start), before, after)
        assert self.cpu.reg_read(reg.UC_RISCV_REG_MSTATUS) == mode
        assert not self.managed_access, self.managed_access
        if not self.managed:
            assert all(not name.startswith("managed_") for name, _, _ in self.trace), self.trace
        if through_function:
            assert self.cpu.reg_read(reg.UC_RISCV_REG_RA) == RETURN
        return self.cpu.reg_read(reg.UC_RISCV_REG_A0)

    def rings(self):
        return tuple((bytes(self.cpu.mem_read(control, 8)),
                      bytes(self.cpu.mem_read(backing, slots * width)))
                     for control, backing, slots, width in zip(RING_CONTROL, RING_BACKING, RING_SLOTS, WIDTHS))

    def ram(self, address, count):
        return bytes(self.cpu.mem_read(address, count))

    def usb_writes(self):
        dma = self.symbols.get("dma_reports")
        if dma is None:
            return self.writes
        base = dma["address"]
        limit = base + dma["bytes"]
        return [(address, size, ("dma_reports", value - base) if base <= value < limit else value)
                for address, size, value in self.writes]


def check_patch_destinations(candidate):
    manifest, payload = candidate
    flow = [*((site, "consume", 1) for site in CONSUMERS),
            *((site, label, 1) for site, label in zip(PUBLISH, PUBLISH_SYMBOLS)),
            (COMPLETE_SITE, "capture_completion", 1),
            *((site, "history_" + label, 0) for site, label, _ in HISTORY)]
    for site, name, register in flow:
        symbol = "board_dual_usb_" + name
        assert decode_jal(payload, site, register) == manifest["symbols"][symbol]["address"]
    for off, signature in ((0x556e, "83470400ed9bf1bf"), (0x558c, "83470400dd9b7dbf"),
                           (0x55a8, "83470400bd9b4db7")):
        assert payload[off:off + 8].hex() == signature
    return len(flow) + 3


def preempt_native_consumer(unit, outer, inner):
    """Deliver a second consumer call from the opposing context while guarded."""
    saved = None
    delivered = False

    def interrupt(cpu, address, _size, _data):
        nonlocal saved, delivered
        if address == inner + 4 and saved is not None:
            assert not unit.packets and unit.guard_stores == [1]
            saved_regs, status = saved
            for register, value in zip(CPU_REGISTERS, saved_regs):
                cpu.reg_write(register, value)
            cpu.reg_write(reg.UC_RISCV_REG_MSTATUS, status)
            cpu.reg_write(reg.UC_RISCV_REG_PC, ORIGINAL_CONSUMER)
            saved = None
        elif address == ORIGINAL_CONSUMER and not delivered:
            status = cpu.reg_read(reg.UC_RISCV_REG_MSTATUS)
            assert status & MIE and unit.guard_stores == [1]
            saved = [cpu.reg_read(register) for register in CPU_REGISTERS], status
            delivered = True
            cpu.reg_write(reg.UC_RISCV_REG_MSTATUS, status & ~MIE)
            cpu.reg_write(reg.UC_RISCV_REG_PC, inner)

    hook = unit.cpu.hook_add(UC_HOOK_CODE, interrupt)
    unit.window(outer, outer + 4)
    unit.cpu.hook_del(hook)
    assert delivered and saved is None and unit.guard_stores == [1, 0]
    assert [name for name, _, _ in unit.trace].count("native_guard") == 2
    assert unit.cursor(0) == 1 and unit.packets == [(0x81, packet(0))]
    return unit.rings(), unit.packets, unit.usb_writes()


def replay_routes(oracle, candidate, held, released, managed, boot_selector=None):
    control = (released if managed else held) if boot_selector is None else None
    timing = {}
    def compare(prepare, evaluate, interrupts, label):
        stock = RouteReplay(oracle, managed=managed)
        dual = RouteReplay(candidate, managed=managed, capture=control, boot_selector=boot_selector)
        for device in (stock, dual):
            prepare(device)
        native, combined = (evaluate(device, interrupts) for device in (stock, dual))
        assert combined == native, (native, combined)
        entry = timing.setdefault(label, {"added_instructions": set(), "additional_stack_bytes": set()})
        entry["added_instructions"].add(dual.instructions - stock.instructions)
        entry["additional_stack_bytes"].add(stock.min_stack - dual.min_stack)
        return dual

    counts = dict(queue_writes=0, history_sites=0, history_sequences=0, service=0,
                  busy_native_guard=0, preempted_native_guard=0, completion_values=0, completion_irq=0)
    for interrupts in (False, True):
        for index, site in enumerate(PUBLISH):
            for full in (False, True):
                def seed(unit):
                    unit.cpu.mem_write(STAGING_FLAGS, bytes([0x1F]))
                    unit.cpu.mem_write(NKRO_CACHE, bytes([0x29]) * WIDTHS[1])
                    unit.cpu.mem_write(0x80825, packet(1))
                    if full:
                        unit.seed(index, *([bytes([0xD7]) * WIDTHS[index]] * (RING_SLOTS[index] - 1)))

                def publish(unit, ie):
                    end = site + 4 if index == 0 else END_PUBLISH
                    unit.window(site, end, ring=index, interrupts=ie)
                    return (unit.rings(), unit.ram(STAGING_FLAGS, 1), unit.ram(NKRO_CACHE, WIDTHS[1]))

                dual = compare(seed, publish, interrupts, "publish")
                target = "managed_push" if managed else "native_push"
                assert (target, RING_CONTROL[index], PACKET) in dual.trace, dual.trace
                assert bool([item for item in dual.trace if item[0] == "native_push"]) == (not managed)
                counts["queue_writes"] += 1

        for site, _, index in HISTORY:
            def native_history(unit, ie):
                unit.window(site, site + 4, ring=index, interrupts=ie, preserve_all=managed)
                return (unit.rings(), unit.cpu.reg_read(reg.UC_RISCV_REG_RA))

            dual = compare(lambda unit: None, native_history, interrupts, "history_site")
            expected = [] if managed else [("native_push", RING_CONTROL[index], PACKET)]
            assert dual.trace == expected
            counts["history_sites"] += 1

        def seed_history(unit):
            unit.cpu.mem_write(0x8D294, bytes([0x11]) * WIDTHS[0])
            unit.cpu.mem_write(0x810C8, packet(1))

        def full_history(unit, ie):
            unit.window(LINK_HISTORY, RETURN, interrupts=ie, through_function=True)
            return unit.rings(), unit.ram(0x8D294, WIDTHS[0]), unit.ram(0x810C8, WIDTHS[1])

        compare(seed_history, full_history, interrupts, "history_sequence")
        counts["history_sequences"] += 1

        for site in CONSUMERS:
            for index in range(5):
                def drain(unit, ie):
                    unit.window(site, site + 4, interrupts=ie)
                    writes = unit.usb_writes()
                    if managed and index and candidate[0].get("ep2_diagnostic", {}).get("publisher") == "factory":
                        # The native builder initializes the same dTD via
                        # byte and halfword stores before PRIME. Transport
                        # verifies its complete contents at the PRIME write.
                        _, td = descriptor_addresses(0x82)
                        assert all(address + size <= td + 32 for address, size, _ in writes
                                   if td <= address < td + 32)
                        writes = [item for item in writes if not td <= item[0] < td + 32]
                    return unit.rings(), unit.packets, writes

                dual = compare(lambda unit: unit.seed(index, packet(index)), drain, interrupts, "service")
                targets = [entry[0] for entry in dual.trace]
                assert targets == (["managed_consume"] if managed else ["native_guard", "native_consume"]), targets
                assert dual.packets == [(0x81 if index == 0 else 0x82, packet(index))]
                if not managed:
                    assert dual.guard_stores[-2:] == [1, 0]
                counts["service"] += 1

            if not managed:
                def busy_seed(unit):
                    guard = unit.address("adc_report_consumer_busy")
                    assert guard
                    unit.cpu.mem_write(guard, bytes([1]))
                    unit.seed(0, packet(0))

                dual = compare(busy_seed, drain, interrupts, "busy_guard")
                assert [entry[0] for entry in dual.trace] == ["native_guard"]
                assert not dual.packets and not dual.guard_stores
                counts["busy_native_guard"] += 1

        for mask in (0, 1 | 0x40000, 0x20000, 0xE0000, 0x10001 | 0xE0000):
            def capture(unit, ie):
                returned = unit.window(COMPLETE_SITE, COMPLETE_SITE + 4, completion=mask, interrupts=ie)
                return returned, unit.writes
            dual = compare(lambda unit: unit.latch.update({COMPLETE: mask}), capture, interrupts, "completion")
            assert ([x[0] for x in dual.trace] == (["managed_complete"] if managed else ["native_complete"]))
            assert dual.cpu.reg_read(reg.UC_RISCV_REG_A0) == (mask & ~0x60000 if managed else mask)
            if not managed:
                assert not dual.writes
            counts["completion_values"] += 1

    for setup in (0, 1):
        for token in (0x8000, 0x38000, 0x8080, 0x8020):
            def seed_irq(unit):
                mask = 0
                for endpoint, width in ((0x81, 8), (0x82, 17), (0x83, 64)):
                    _, td = descriptor_addresses(endpoint)
                    unit.words(td, 1, token if endpoint == 0x82 else 0x8000, 0, 0, 0, 0, 0, width)
                    unit.words(CALLBACK_TABLE + 0x280 + 12 * (endpoint & 0xF), CALLBACK)
                    mask |= endpoint_mask(endpoint)
                unit.latch.update({STATUS: 1, COMPLETE: mask, SETUP: setup})
                unit.latch_changed = True

            def actual_irq(unit, _):
                unit.execute(ISR, 0, in_irq=True)
                assert not unit.managed_access
                if not managed:
                    assert all(not name.startswith("managed_") for name, _, _ in unit.trace), unit.trace
                return unit.callbacks, unit.errors, unit.setup_seen, unit.usb_writes()

            dual = compare(seed_irq, actual_irq, False, "completion_irq")
            assert dual.latch[COMPLETE] == 0
            if not managed and token == 0x8000:
                assert dual.callbacks == [(0, 0x81, 8), (0, 0x82, 17), (0, 0x83, 64)]
            if managed:
                assert dual.callbacks == [(0, 0x83, 64)]
            counts["completion_irq"] += 1
    if not managed:
        for outer, inner in (CONSUMERS, CONSUMERS[::-1]):
            compare(lambda unit: unit.seed(0, packet(0), bytes(8)),
                    lambda unit, _: preempt_native_consumer(unit, outer, inner), True, "preempted_guard")
            counts["preempted_native_guard"] += 1
    return {**counts, "route_overhead": {
        label: {field: sorted(values) for field, values in sample.items()}
        for label, sample in timing.items()
    }}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("native_reference", type=Path)
    parser.add_argument("managed_reference", type=Path)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("--released-capture", required=True, type=Path)
    parser.add_argument("--held-capture", required=True, type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    native, managed, candidate = map(read_build, (args.native_reference, args.managed_reference, args.candidate))
    assert native[0]["image_sha256"] == NATIVE_SHA
    assert managed[0]["image_sha256"] == MANAGED_SHA
    assert set(candidate[0]["endgame_features"]) == {"travel-math", "input-concurrency", "native-usb", "safe-mode"}
    held, released = map(recorded_capture, (args.held_capture, args.released_capture))
    evidence = {
        "candidate_sha256": candidate[0]["image_sha256"],
        "native_reference_sha256": NATIVE_SHA,
        "managed_reference_sha256": MANAGED_SHA,
        "patch_site_observations": check_patch_destinations(candidate),
        "safe": replay_routes(native, candidate, held, released, False),
        "normal": replay_routes(managed, candidate, held, released, True),
        "pending_native": replay_routes(native, candidate, held, released, False, boot_selector=0),
        "invalid_selector_native": replay_routes(native, candidate, held, released, False, boot_selector=255),
        "scope": "Linked RV32 with recorded Hall input and modeled MMIO, DMA and interrupts.",
    }
    result = json.dumps(evidence, indent=2) + "\n"
    if args.output:
        args.output.write_text(result, encoding="utf-8")
    print(result, end="")


if __name__ == "__main__":
    main()
