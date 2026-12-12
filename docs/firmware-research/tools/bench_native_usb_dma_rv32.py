#!/usr/bin/env python3
"""Replay the pinned factory USB DMA builder and completion ISR.

Unicorn executes the RV32 code. The mock register image models W1C and
explicitly supplied completion outcomes. It contains no USB controller.
"""

import argparse
import hashlib
import json
import struct
from pathlib import Path

from unicorn import UC_ARCH_RISCV, UC_HOOK_CODE, UC_HOOK_MEM_WRITE
from unicorn import UC_MODE_RISCV32, Uc
from unicorn import riscv_const as reg


FACTORY_HASH = "3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d"
PAYLOAD = 0x80021000
RETURN = 0x80022000
USB0 = 0xF300C000
STATUS = USB0 + 0x144
SETUP = USB0 + 0x1AC
PRIME = USB0 + 0x1B0
READY = USB0 + 0x1B8
COMPLETE = USB0 + 0x1BC
CTX = 0x8D800
DESC = 0x8E000
BUS = 0x876DC
CALLBACK_TABLE = 0x90800
CALLBACK = 0x80022004
IRQ_RETURN = 0x80022008
BUILDER = 0x8002FE74
WRITE = 0x800302E4
ISR = 0x8003039C
CPU_REGISTERS = [getattr(reg, f"UC_RISCV_REG_X{index}") for index in range(1, 32)]


def endpoint_mask(endpoint):
    return 1 << ((endpoint & 0xF) + (16 if endpoint & 0x80 else 0))


def descriptor_addresses(endpoint):
    index = 2 * (endpoint & 0xF) + (endpoint >> 7)
    return DESC + 64 * index, DESC + 0x800 + 0x100 * index


def descriptor_words(length, source):
    page = source & ~0xFFF
    return (
        1,
        (length << 16) | 0x8080,
        source,
        page + 0x1000,
        page + 0x2000,
        page + 0x3000,
        page + 0x4000,
        length,
    )


def select_managed_mode(machine, symbols):
    """Model the post-probe selector for tests that start inside the USB task."""
    selector = symbols.get("board_power_on_safe_usb_selected")
    if selector:
        machine.cpu.mem_write(selector["address"], bytes((2,)))


class Replay:
    def __init__(self, payload):
        self.cpu = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
        self.cpu.mem_map(PAYLOAD, 0x40000)
        self.cpu.mem_write(PAYLOAD, payload)
        self.cpu.mem_map(0x80000, 0x18000)
        self.cpu.mem_map(USB0, 0x1000)
        self.words(CTX, USB0, DESC)
        self.words(BUS, CTX)
        self.words(USB0 + 0x148, 1)
        self.writes = []
        self.instructions = 0
        self.latch = {address: 0 for address in (STATUS, SETUP, COMPLETE)}
        self.callbacks = []
        self.setup_seen = []
        self.errors = 0
        self.latch_changed = False
        self.cpu.hook_add(UC_HOOK_MEM_WRITE, self.on_write)
        self.cpu.hook_add(UC_HOOK_CODE, self.on_instruction)

    def words(self, address, *values):
        if values:
            self.cpu.mem_write(address, struct.pack(f"<{len(values)}I", *values))

    def read(self, address, count=1):
        return struct.unpack(f"<{count}I", self.cpu.mem_read(address, count * 4))

    def on_write(self, _cpu, _access, address, size, value, _data):
        if DESC <= address < DESC + 0x2800 or USB0 <= address < USB0 + 0x1000:
            self.writes.append((address, size, value))
        if address in self.latch:
            self.latch[address] &= ~value
            self.latch_changed = True

    def on_instruction(self, cpu, address, _size, _data):
        self.instructions += 1
        if self.latch_changed:
            for register, value in self.latch.items():
                self.words(register, value)
            self.latch_changed = False
        if address == CALLBACK:
            self.callbacks.append(tuple(cpu.reg_read(field) for field in (
                reg.UC_RISCV_REG_A0, reg.UC_RISCV_REG_A1, reg.UC_RISCV_REG_A2,
            )))
            cpu.reg_write(reg.UC_RISCV_REG_PC, cpu.reg_read(reg.UC_RISCV_REG_RA))
        if address == 0x8003050E:
            self.errors += 1
            cpu.reg_write(reg.UC_RISCV_REG_PC, 0x80030526)
        if address == 0x800304BA:
            self.setup_seen.append(self.latch[COMPLETE])
            cpu.reg_write(reg.UC_RISCV_REG_PC, 0x800304BE)

    def run(self, address, *args):
        self.writes.clear()
        self.instructions = 0
        for field, value in zip((
            reg.UC_RISCV_REG_A0, reg.UC_RISCV_REG_A1,
            reg.UC_RISCV_REG_A2, reg.UC_RISCV_REG_A3,
        ), args):
            self.cpu.reg_write(field, value)
        self.cpu.reg_write(reg.UC_RISCV_REG_GP, 0x80B00)
        self.cpu.reg_write(reg.UC_RISCV_REG_SP, 0x97FE0)
        self.cpu.reg_write(reg.UC_RISCV_REG_RA, RETURN)
        self.cpu.emu_start(address, RETURN, count=10000)
        assert self.cpu.reg_read(reg.UC_RISCV_REG_PC) == RETURN
        return self.cpu.reg_read(reg.UC_RISCV_REG_A0)


def check_builder(payload):
    cases = (
        (0x81, 8, 0x8D294, "boot"),
        (0x82, 17, 0x810C8, "NKRO"),
        (0x82, 3, 0x8D290, "system"),
        (0x82, 3, 0x8D28C, "consumer"),
        (0x82, 5, 0x8D284, "mouse"),
        (0x82, 17, 0x8BFFF, "page-crossing test fixture"),
    )
    for endpoint, length, source, name in cases:
        machine = Replay(payload)
        qh, td = descriptor_addresses(endpoint)
        machine.cpu.mem_write(DESC, bytes([0xB7]) * 0x2800)
        machine.cpu.mem_write(td, bytes([0xCC]) * 256)
        expected = bytearray(machine.cpu.mem_read(DESC, 0x2800))
        struct.pack_into("<I", expected, qh + 8 - DESC, td)
        struct.pack_into("<8I", expected, td - DESC, *descriptor_words(length, source))
        assert machine.run(BUILDER, CTX, endpoint, source, length) == 1
        assert machine.cpu.mem_read(DESC, len(expected)) == expected
        assert len(machine.writes) == 40
        assert machine.writes[-2:] == [
            (qh + 8, 4, td), (PRIME, 4, endpoint_mask(endpoint)),
        ]
        assert machine.read(READY) == (0,)
        print(f"{name}: {machine.instructions} RV32 instructions, 40 tracked stores")


def check_write(payload):
    machine = Replay(payload)
    assert machine.run(WRITE, 0, 0x81, 0, 8) == 0xFFFFFFFF
    assert not machine.writes
    assert machine.run(WRITE, 0, 0x81, 0x8D294, 8) == 0xFFFFFFFE
    assert not machine.writes
    machine.cpu.mem_write(BUS + 20 + 12, b"\x01")
    assert machine.run(WRITE, 0, 0x81, 0x8D294, 0x20001) == 0
    assert not machine.writes
    assert machine.run(WRITE, 0, 0x81, 0x8D294, 8) == 0
    assert machine.writes[-1] == (PRIME, 4, endpoint_mask(0x81))
    assert machine.read(READY) == (0,)
    print("native write: null and disabled errors, masked builder failure, PRIME without acceptance")


def check_completion(payload):
    cases = (
        (0x81, 8, 0x8000, False, [(0, 0x81, 8)], 0),
        (0x82, 17, 0x38000, False, [(0, 0x82, 14)], 0),
        (0x81, 8, 0x8080, False, [], 0),
        (0x81, 8, 0x8040, False, [], 1),
        (0x82, 17, 0x8020, False, [], 1),
        (0x82, 17, 0x8008, False, [], 1),
        (0x82, 0x55aa0011, 0x8000, False, [(0, 0x82, 17)], 0),
        (0x81, 8, 0x8000, True, [(0, 0x81, 8)], 0),
    )
    for endpoint, length, token, setup, expected, errors in cases:
        machine = Replay(payload)
        _qh, td = descriptor_addresses(endpoint)
        mask = endpoint_mask(endpoint)
        machine.words(td, 1, token, 0, 0, 0, 0, 0, length)
        machine.words(CALLBACK_TABLE + 0x280 + 12 * (endpoint & 0xF), CALLBACK)
        machine.latch.update({STATUS: 1, COMPLETE: mask, SETUP: int(setup)})
        machine.latch_changed = True
        machine.run(ISR, 0)
        assert machine.callbacks == expected, (endpoint, token, machine.callbacks)
        assert machine.errors == errors
        assert [(addr, size, value) for addr, size, value in machine.writes
                if addr == COMPLETE] == [(COMPLETE, 4, mask)]
        assert machine.latch[COMPLETE] == 0
        assert machine.setup_seen == ([0] if setup else [])
    print("native ISR: 8 cases covering residual, active, errors, upper software length bits and completion across setup")


class InterruptedReplay(Replay):
    def __init__(self, payload, tick_address, retain_current):
        super().__init__(payload)
        self.tick_address = tick_address
        self.retain_current = retain_current
        self.boot_primed = False
        self.interrupted = None
        self.irq_count = 0
        self.bounce = 0

    def on_write(self, cpu, access, address, size, value, data):
        super().on_write(cpu, access, address, size, value, data)
        if address != PRIME:
            return
        assert value == endpoint_mask(0x81)
        assert not self.boot_primed
        assert not (cpu.reg_read(reg.UC_RISCV_REG_MSTATUS) & 8)
        qh, td = descriptor_addresses(0x81)
        assert self.read(qh + 8) == (td,)
        self.bounce, = self.read(td + 8)
        assert self.bounce % 32 == 0 and 0x8A960 <= self.bounce <= 0x8B940
        assert self.read(td, 8) == descriptor_words(8, self.bounce)
        self.boot_primed = True

    def on_instruction(self, cpu, address, size, data):
        super().on_instruction(cpu, address, size, data)
        if address == self.tick_address:
            cpu.reg_write(reg.UC_RISCV_REG_A0, 100)
            cpu.reg_write(reg.UC_RISCV_REG_PC, cpu.reg_read(reg.UC_RISCV_REG_RA))
            return
        if address == IRQ_RETURN:
            saved_pc, saved_status, saved_regs = self.interrupted
            for field, value in zip(CPU_REGISTERS, saved_regs):
                cpu.reg_write(field, value)
            cpu.reg_write(reg.UC_RISCV_REG_MSTATUS, saved_status)
            cpu.reg_write(reg.UC_RISCV_REG_PC, saved_pc)
            return
        status = cpu.reg_read(reg.UC_RISCV_REG_MSTATUS)
        if not self.boot_primed or self.irq_count or not (status & 8):
            return
        self.interrupted = (address, status, [cpu.reg_read(field) for field in CPU_REGISTERS])
        self.irq_count += 1
        qh, td = descriptor_addresses(0x81)
        self.words(qh + 4, td if self.retain_current else 0)
        self.words(td + 4, 0x8000)
        self.words(PRIME, 0)
        self.latch[STATUS] = 1
        self.latch[COMPLETE] = endpoint_mask(0x81) | endpoint_mask(0x83)
        self.latch_changed = True
        cpu.reg_write(reg.UC_RISCV_REG_MSTATUS, status & ~8)
        cpu.reg_write(reg.UC_RISCV_REG_A0, 0)
        cpu.reg_write(reg.UC_RISCV_REG_RA, IRQ_RETURN)
        cpu.reg_write(reg.UC_RISCV_REG_PC, ISR)


def jal_target(payload, address):
    word, = struct.unpack_from("<I", payload, address - PAYLOAD)
    assert word & 0xFFF == 0x0EF
    offset = ((word >> 31) << 20 | ((word >> 21) & 0x3FF) << 1 |
              ((word >> 20) & 1) << 11 | (word & 0xFF000))
    return address + ((offset ^ 0x100000) - 0x100000)


def check_linked_completion(payload, symbols, retain_current):
    machine = InterruptedReplay(payload, symbols["stock_tick"]["address"], retain_current)
    select_managed_mode(machine, symbols)
    machine.words(USB0 + 0x140, 1)
    machine.words(USB0 + 0x158, DESC)
    machine.words(USB0 + 0x184, 1)
    machine.words(USB0 + 0x1C4, 1 << 23)
    machine.words(0x8D2C4, 1)
    machine.words(0x8D2D0, 0x200)
    machine.cpu.mem_write(0x80584, b"\x03")
    machine.cpu.mem_write(BUS + 32, b"\x01")
    machine.words(0x8D224, 0x08100002, 0x80920)
    first = b"\x02\x00\x1a\x00\x00\x00\x00\x00"
    second = b"\x00" * 8
    machine.cpu.mem_write(0x80920, first + second)
    _qh, vendor_td = descriptor_addresses(0x83)
    machine.words(vendor_td, 1, 0x8000, 0, 0, 0, 0, 0, 64)
    machine.words(CALLBACK_TABLE + 0x280 + 12, CALLBACK)
    machine.words(CALLBACK_TABLE + 0x280 + 36, CALLBACK)

    machine.cpu.reg_write(reg.UC_RISCV_REG_MSTATUS, 8)
    consume = symbols.get("board_dual_usb_consume", symbols["board_native_usb_consume"])
    machine.run(consume["address"])
    assert machine.irq_count == 1
    assert machine.read(0x8D224) == (0x08100102,)
    assert machine.cpu.mem_read(machine.bounce, 8) == first
    assert machine.cpu.mem_read(0x80920, 16) == first + second
    assert machine.callbacks == [(0, 0x83, 64)]
    assert machine.latch[COMPLETE] == 0
    masks = [value for address, size, value in machine.writes if address == COMPLETE]
    assert masks == [endpoint_mask(0x81), endpoint_mask(0x83)]

    output = 0x97A00
    machine.run(symbols["board_native_usb_snapshot"]["address"], output)
    report = machine.cpu.mem_read(output, 52)
    assert report[0] in (1, 2) and not (report[1] & (1 | 4 | 16 | 64))
    assert struct.unpack_from("<H", report, 2) == (1,)
    assert struct.unpack_from("<4H", report, 10) == (1, 1, 0, 1)


def check_linked_preemption(payload, symbols):
    consume = symbols.get("board_dual_usb_consume", symbols["board_native_usb_consume"])["address"]
    assert jal_target(payload, 0x80026E58) == consume
    assert jal_target(payload, 0x8002CAC6) == consume
    complete = symbols.get("board_dual_usb_capture_completion", symbols["board_native_usb_completion_capture"])
    assert jal_target(payload, 0x8003048E) == complete["address"]
    for retain_current in (True, False):
        check_linked_completion(payload, symbols, retain_current)
    print("linked candidate: 2 completion IRQ fixtures at first enabled instruction after PRIME")
    print("each committed boot once and forwarded vendor with retained or cleared dQH.current")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("factory", type=Path, help="the pinned, packed factory firmware")
    parser.add_argument("--candidate", type=Path, help="optional linked custom image")
    parser.add_argument("--manifest", type=Path, help="matching build manifest for the custom image")
    args = parser.parse_args()
    if bool(args.manifest) != bool(args.candidate):
        parser.error("--candidate and --manifest must be supplied together")
    image = args.factory.read_bytes()
    if hashlib.sha256(image).hexdigest() != FACTORY_HASH:
        parser.error("factory firmware SHA-256 differs from the pinned factory image")
    payload = image[4096:]
    check_builder(payload)
    check_write(payload)
    check_completion(payload)
    if args.candidate:
        manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
        candidate = args.candidate.read_bytes()
        if hashlib.sha256(candidate).hexdigest() != manifest["image_sha256"]:
            parser.error("candidate firmware SHA-256 differs from its build manifest")
        check_linked_preemption(candidate[4096:], manifest["symbols"])


if __name__ == "__main__":
    main()
