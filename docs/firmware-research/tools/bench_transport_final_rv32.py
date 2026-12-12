#!/usr/bin/env python3
"""Exercise the final linked managed USB image with deterministic controller events.

The USB registers, DMA retirement, physical reset and interrupt arrival are modeled.
Unicorn executes the managed code and the pinned stock ISR. The simulator cannot
establish physical DMA quiescence or validate a keyboard update on hardware.
"""

import argparse
import hashlib
import json
import struct
from pathlib import Path

from bench_native_usb_dma_rv32 import (
    CALLBACK, CALLBACK_TABLE, CPU_REGISTERS, CTX, ISR, IRQ_RETURN, COMPLETE,
    PRIME, READY, STATUS, USB0, descriptor_addresses, descriptor_words, endpoint_mask, reg, select_managed_mode,
)
from bench_v017_usb_transport import FLUSH, MIE, RING_CONTROL, Transport, WIDTHS


ARCHIVE_SHA = "50a674adef836842c14f5723234233b8f5b2d6739c75307d9d12d837f61873a9"
BOOT, SHARED = 0x81, 0x82
BOOT_MASK, SHARED_MASK = map(endpoint_mask, (BOOT, SHARED))
TICK, PROTOCOL = 0x8D2F4, 0x8D2D4
URI = 1 << 6
SLI = 1 << 8
LINK_HISTORY = 0x8002C68C
IOC = 0x8000
FIRST_BOOT = bytes.fromhex("02 00 1a 00 00 00 00 00")
NEXT_BOOT = bytes(8)
FIRST_MOUSE = bytes.fromhex("04 01 0f 00 02")
REPAIR_MOUSE = bytes.fromhex("04 01 00 00 00")


class Controller(Transport):
    def __init__(self, payload, symbols):
        super().__init__(payload, True)
        select_managed_mode(self, symbols)
        self.symbols = symbols
        self.trigger = None
        self.pending_event = None
        self.saved_irq = None
        self.irq_log = []
        self.quiet_injection = None

    def on_read(self, cpu, access, address, size, value, data):
        super().on_read(cpu, access, address, size, value, data)
        if address == COMPLETE and self.quiet_injection is not None:
            self.quiet_injection -= 1
            if self.quiet_injection == 0:
                self.latch[COMPLETE] |= SHARED_MASK
                self.words(COMPLETE, self.latch[COMPLETE])
                self.quiet_injection = None

    def on_write(self, cpu, access, address, size, value, data):
        super().on_write(cpu, access, address, size, value, data)
        if self.trigger is None:
            return
        boundary, event = self.trigger
        _, td = descriptor_addresses(BOOT)
        bounce = self.symbols["dma_reports"]["address"]
        hit = {"staging": address == bounce, "descriptor": address == td + 12,
               "prime": address == PRIME and value == BOOT_MASK}[boundary]
        if not hit:
            return
        enabled = bool(cpu.reg_read(reg.UC_RISCV_REG_MSTATUS) & MIE)
        assert enabled == (boundary == "staging"), (boundary, enabled)
        self.irq_log.append((boundary, enabled, len(self.packets)))
        self.trigger = None
        self.pending_event = event
        if event in (1, 5):
            self.latch[STATUS] |= URI if event == 1 else SLI
            self.latch_changed = True

    def on_instruction(self, cpu, address, size, data):
        super().on_instruction(cpu, address, size, data)
        if address == IRQ_RETURN:
            assert self.saved_irq is not None
            saved_pc, status, saved_regs = self.saved_irq
            self.saved_irq = None
            for field, value in zip(CPU_REGISTERS, saved_regs):
                cpu.reg_write(field, value)
            cpu.reg_write(reg.UC_RISCV_REG_MSTATUS, status)
            cpu.reg_write(reg.UC_RISCV_REG_PC, saved_pc)
            return
        status = cpu.reg_read(reg.UC_RISCV_REG_MSTATUS)
        if self.pending_event is None or not status & MIE or self.saved_irq is not None:
            return
        # Run the linked notification at the first interruptible instruction.
        # The callback models the stock IRQ's delivery, not physical reset.
        event = self.pending_event
        self.pending_event = None
        self.saved_irq = (address, status, [cpu.reg_read(field) for field in CPU_REGISTERS])
        self.irq_log.append(("delivered", True, len(self.packets)))
        cpu.reg_write(reg.UC_RISCV_REG_MSTATUS, status & ~MIE)
        cpu.reg_write(reg.UC_RISCV_REG_A0, event)
        cpu.reg_write(reg.UC_RISCV_REG_RA, IRQ_RETURN)
        cpu.reg_write(reg.UC_RISCV_REG_PC, self.addr("board_native_usb_bus_event"))

    def addr(self, name):
        return self.symbols[name]["address"]

    def service(self):
        name = "board_dual_usb_consume" if "board_dual_usb_consume" in self.symbols else "board_native_usb_consume"
        self.execute(self.addr(name))

    def event(self, value):
        self.execute(self.addr("board_native_usb_bus_event"), value, in_irq=True)

    def health(self, endpoint):
        area = 0x97A00
        self.execute(self.addr("board_native_usb_snapshot"), area)
        raw = bytes(self.cpu.mem_read(area, 54))
        assert raw[0] == 2
        kind = endpoint == SHARED
        values = struct.unpack_from("<10H", raw, 10 + kind * 20)
        names = ("attempted", "accepted", "rejected", "complete", "error", "stale",
                 "timeout", "flush", "recovered", "full")
        return {**dict(zip(names, values)), "flags": raw[1],
                "depth": struct.unpack_from("<H", raw, 2 + kind * 4)[0],
                "uncertain_aux": struct.unpack_from("<H", raw, 52)[0]}

    def raise_completion(self, bits):
        self.latch[STATUS] |= 1
        self.latch[COMPLETE] |= bits
        self.latch_changed = True
        self.execute(ISR, 0, in_irq=True)
        assert not self.latch[COMPLETE], hex(self.latch[COMPLETE])

    def no_overwrite(self, endpoint, active=True):
        length, address, report = self.owners[endpoint]
        _, td = descriptor_addresses(endpoint)
        assert bytes(self.cpu.mem_read(address, length)) == report
        if active:
            assert self.read(td, 8) == descriptor_words(length, address)

    def retire_descriptor(self, endpoint, token, irq=True):
        self.no_overwrite(endpoint)
        mask = endpoint_mask(endpoint)
        qh, td = descriptor_addresses(endpoint)
        self.words(qh + 4, 0)
        self.words(td + 4, token)
        self.words(PRIME, self.read(PRIME)[0] & ~mask)
        self.words(READY, self.read(READY)[0] & ~mask)
        self.owners.pop(endpoint)
        if irq:
            self.raise_completion(mask)

    def finish_flush(self, endpoint):
        mask = endpoint_mask(endpoint)
        if endpoint in self.owners:
            self.no_overwrite(endpoint)
            self.owners.pop(endpoint)
        for address in (FLUSH, PRIME, READY):
            self.words(address, self.read(address)[0] & ~mask)

    def recover(self, endpoint, opportunities=7):
        for _ in range(opportunities):
            if self.read(FLUSH)[0] & endpoint_mask(endpoint):
                self.finish_flush(endpoint)
            self.service()

    def publish(self, ring, packet, refreshing=False):
        assert len(packet) == WIDTHS[ring]
        self.cpu.mem_write(0x97A00, packet)
        if refreshing:
            self.execute(self.addr("board_native_usb_refresh_begin"), ring)
        self.execute(self.addr("board_native_usb_push"), RING_CONTROL[ring], 0x97A00)
        admitted = bool(self.cpu.reg_read(reg.UC_RISCV_REG_A0))
        if refreshing:
            self.execute(self.addr("board_native_usb_refresh_end"), ring)
        return admitted


def late_failures(payload, symbols, baseline=False):
    result = {}
    stages = ("before_acceptance", "after_acceptance", "need_flush", "flushing", "draining", "after_resume")
    tokens = {"halted": IOC | 0x40, "transaction_error": IOC | 0x08, "data_buffer_error": IOC | 0x20,
              "full_residual": IOC | 5 << 16, "partial_residual": IOC | 2 << 16}
    for stage in stages:
        result[stage] = {}
        for name, token in tokens.items():
            unit = Controller(payload, symbols)
            unit.result = "armed" if stage in ("after_acceptance", "after_resume") else "prime_stall"
            assert unit.publish(4, FIRST_MOUSE)
            unit.service()
            if stage in ("need_flush", "flushing", "draining"):
                unit.words(TICK, 102)
                unit.service()
                assert unit.health(SHARED)["timeout"] == 1
                if stage in ("flushing", "draining"):
                    unit.words(PRIME, 0)
                    unit.service()
                    assert unit.read(FLUSH)[0] & SHARED_MASK
                if stage == "draining":
                    unit.words(FLUSH, 0)
                    unit.words(READY, 0)
                    unit.service()
                    assert unit.health(SHARED)["recovered"] == 0
            if stage == "after_resume":
                unit.event(5)
                unit.event(6)
            before = unit.health(SHARED)
            unit.retire_descriptor(SHARED, token)
            after = unit.health(SHARED)
            expected = int(not baseline or stage in ("before_acceptance", "after_acceptance"))
            assert (after["error"], after["complete"], after["accepted"]) == (expected, 0, before["accepted"]), (stage, name, after)
            assert after["uncertain_aux"] == 1
            unit.raise_completion(SHARED_MASK)
            assert unit.health(SHARED)["error"] == expected
            unit.result = "armed"
            unit.recover(SHARED)
            assert unit.packets == [(SHARED, FIRST_MOUSE), (SHARED, REPAIR_MOUSE)], (stage, name, unit.packets)
            result[stage][name] = {"counted_error": after["error"], "duplicate_counted_again": False,
                                   "original_motion_replayed": False}
    return result


def premature_completion(payload, symbols):
    unit = Controller(payload, symbols)
    assert unit.publish(4, FIRST_MOUSE)
    unit.service()
    unit.raise_completion(SHARED_MASK)
    unit.no_overwrite(SHARED)
    assert unit.health(SHARED)["complete"] == 0
    unit.retire_descriptor(SHARED, IOC, irq=False)
    unit.service()
    assert unit.packets == [(SHARED, FIRST_MOUSE)] and unit.health(SHARED)["complete"] == 0
    unit.words(TICK, 102)
    unit.recover(SHARED)
    assert unit.packets == [(SHARED, FIRST_MOUSE), (SHARED, REPAIR_MOUSE)]
    assert unit.health(SHARED)["complete"] == 0 and unit.health(SHARED)["uncertain_aux"] == 1
    failed = Controller(payload, symbols)
    assert failed.publish(4, FIRST_MOUSE)
    failed.service()
    failed.raise_completion(SHARED_MASK)
    assert failed.health(SHARED)["error"] == 0
    failed.retire_descriptor(SHARED, IOC | 0x08, irq=False)
    failed.service()
    assert failed.health(SHARED)["error"] == 1 and failed.health(SHARED)["complete"] == 0
    failed.raise_completion(SHARED_MASK)
    assert failed.health(SHARED)["error"] == 1
    return {"early_latch_did_not_complete_active_descriptor": True,
            "later_token_without_latch_not_counted_successful": True,
            "late_error_counted_once_without_second_latch": True,
            "repair_packet": REPAIR_MOUSE.hex()}


def deferred_setup_irq(payload, symbols, boundary, event, primes, baseline=False):
    unit = Controller(payload, symbols)
    unit.words(PROTOCOL, 0x100)
    unit.seed(0, FIRST_BOOT)
    unit.trigger = boundary, event
    unit.service()
    assert unit.trigger is None and unit.pending_event is None and unit.saved_irq is None
    assert len(unit.packets) == primes, (boundary, event, unit.packets, unit.irq_log)
    if event == 1:
        assert unit.health(BOOT)["depth"] == (1 if baseline else 0)
    if primes:
        unit.no_overwrite(BOOT)
        unit.service()
        unit.no_overwrite(BOOT)
    return {"boundary_interruptible": unit.irq_log[0][1],
            "prime_writes_when_notification_delivered": unit.irq_log[1][2],
            "prime_writes_in_fixture": len(unit.packets)}


def close_reopen_and_unrelated_completions(payload, symbols):
    unit = Controller(payload, symbols)
    unit.words(PROTOCOL, 0x100)
    assert unit.publish(4, FIRST_MOUSE)
    unit.service()
    unit.words(TICK, 102)
    unit.service()
    assert unit.read(FLUSH)[0] & SHARED_MASK
    unit.words(USB0 + 0x1C8, 0)
    unit.seed(0, FIRST_BOOT)
    unit.service()
    unit.no_overwrite(SHARED)
    unit.no_overwrite(BOOT)
    unit.words(USB0 + 0x1C8, 1 << 23)
    # The hardware begins retirement. Before the owner is reused, put a new
    # COMPLETE latch in the last quiescence read of the recovery poll.
    unit.words(FLUSH, 0)
    unit.words(READY, BOOT_MASK)
    unit.service()
    unit.quiet_injection = 2
    unit.service()
    assert unit.quiet_injection is None and unit.latch[COMPLETE] == SHARED_MASK
    assert unit.health(SHARED)["recovered"] == 0
    assert len(unit.packets) == 2
    unit.no_overwrite(BOOT)
    for endpoint, length in ((0x80, 8), (0x83, 64)):
        _, dtd = descriptor_addresses(endpoint)
        unit.words(dtd, 1, IOC, 0, 0, 0, 0, 0, length)
        unit.words(CALLBACK_TABLE + 0x280 + 12 * (endpoint & 0xF), CALLBACK)
    unit.retire_descriptor(SHARED, IOC | 0x20, irq=False)
    unit.raise_completion(endpoint_mask(0x80) | endpoint_mask(0x83))
    assert unit.callbacks == [(0, 0x80, 8), (0, 0x83, 64)], unit.callbacks
    assert unit.health(SHARED)["error"] == 1
    unit.recover(SHARED)
    assert unit.packets == [(SHARED, FIRST_MOUSE), (BOOT, FIRST_BOOT), (SHARED, REPAIR_MOUSE)]
    unit.no_overwrite(BOOT)
    return {"forwarded_stock_callbacks": unit.callbacks, "early_reuse_at_pending_latch": False,
            "concurrent_boot_descriptor_unchanged": True, "repair_packet": REPAIR_MOUSE.hex()}


def keyboard_sessions(payload, symbols, baseline=False):
    unit = Controller(payload, symbols)
    unit.words(PROTOCOL, 0x100)
    unit.seed(0, FIRST_BOOT)
    unit.event(1)
    unit.event(7)
    unit.service()
    assert unit.packets == ([(BOOT, FIRST_BOOT)] if baseline else [])
    if not baseline:
        assert unit.publish(0, NEXT_BOOT, refreshing=True)
        unit.service()
        assert unit.packets == [(BOOT, NEXT_BOOT)]
    return {"reports_after_reset_and_configuration": [p.hex() for _, p in unit.packets]}


def reconnect_history_is_not_input(payload, symbols, baseline=False):
    unit = Controller(payload, symbols)
    old_nkro = bytes.fromhex("01 02 03") + bytes(14)
    unit.cpu.mem_write(0x8D294, FIRST_BOOT)
    unit.cpu.mem_write(0x810C8, old_nkro)
    unit.execute(LINK_HISTORY)
    boot, nkro = [unit.health(ep)["depth"] for ep in (BOOT, SHARED)]
    assert (boot, nkro) == ((2, 2) if baseline else (0, 0)), (boot, nkro)
    unit.service()
    assert unit.packets == ([(BOOT, FIRST_BOOT), (SHARED, old_nkro)] if baseline else [])
    return {"boot_records_enqueued": boot, "nkro_records_enqueued": nkro,
            "reports_emitted": [packet.hex() for _, packet in unit.packets]}


def boot_to_nkro_reconciliation(payload, symbols):
    unit = Controller(payload, symbols)
    unit.words(PROTOCOL, 0x100)
    unit.seed(0, FIRST_BOOT, NEXT_BOOT)
    unit.service()
    assert unit.publish(4, FIRST_MOUSE)
    unit.words(PROTOCOL, 0)
    unit.execute(unit.addr("board_native_usb_poll_protocol"))
    assert unit.health(BOOT)["depth"] == 0 and unit.health(SHARED)["depth"] == 1
    assert not unit.publish(1, bytes(17))
    unit.service()
    assert unit.packets == [(BOOT, FIRST_BOOT)]
    unit.no_overwrite(BOOT)
    unit.recover(BOOT)
    assert unit.packets == [(BOOT, FIRST_BOOT)]
    fresh_nkro = b"\x01" + bytes(16)
    assert unit.publish(1, fresh_nkro, refreshing=True)
    unit.service()
    assert unit.packets == [(BOOT, FIRST_BOOT), (SHARED, fresh_nkro)]
    unit.retire_descriptor(SHARED, IOC)
    unit.service()
    assert unit.packets == [(BOOT, FIRST_BOOT), (SHARED, fresh_nkro), (SHARED, FIRST_MOUSE)]
    return {"fresh_nkro_preceded_waiting_auxiliary": True,
            "preserved_auxiliary_packet": FIRST_MOUSE.hex(), "replayed_old_boot_report": False}


def persistent_endpoint_activity(payload, symbols):
    result = {}
    for source in (PRIME, FLUSH, READY):
        unit = Controller(payload, symbols)
        unit.result = "prime_stall"
        assert unit.publish(4, FIRST_MOUSE)
        unit.service()
        if source != PRIME:
            unit.words(PRIME, 0)
        if source == READY:
            unit.words(READY, SHARED_MASK)
        unit.words(TICK, 102)
        unit.service()
        unit.words(TICK, 180)
        for _ in range(12):
            if source == READY:
                unit.words(FLUSH, 0)
            unit.service()
            unit.no_overwrite(SHARED)
            assert unit.packets == [(SHARED, FIRST_MOUSE)]
        health = unit.health(SHARED)
        expected = {PRIME: 0, FLUSH: 1, READY: 3}[source]
        assert health["flush"] == expected and health["recovered"] == 0 and health["flags"] & 2
        result[{PRIME: "PRIME", FLUSH: "FLUSH", READY: "STAT"}[source]] = {
            "flush_attempts": health["flush"], "quarantined": True, "reprimes": 0,
        }
    return result


def initial_reconciliation_recomposes(payload, symbols):
    unit = Controller(payload, symbols)
    unit.words(PROTOCOL, 0x100)
    unit.service()
    unit.event(7)
    assert unit.publish(0, FIRST_BOOT, refreshing=True)
    unit.result = "prime_stall"
    unit.service()
    assert unit.packets == [(BOOT, FIRST_BOOT)] and unit.health(BOOT)["accepted"] == 0
    unit.retire_descriptor(BOOT, IOC | 0x08)
    assert unit.health(BOOT)["depth"] == 0 and unit.health(BOOT)["error"] == 1
    unit.recover(BOOT)
    assert unit.packets == [(BOOT, FIRST_BOOT)]
    assert not unit.publish(0, FIRST_BOOT) and unit.publish(0, NEXT_BOOT, refreshing=True)
    unit.result = "armed"
    unit.service()
    assert unit.packets == [(BOOT, FIRST_BOOT), (BOOT, NEXT_BOOT)]
    unit.retire_descriptor(BOOT, IOC)
    assert unit.health(BOOT)["complete"] == 1

    suspended = Controller(payload, symbols)
    suspended.words(PROTOCOL, 0x100)
    suspended.service()
    suspended.event(7)
    assert suspended.publish(0, FIRST_BOOT, refreshing=True)
    suspended.event(5)
    suspended.event(6)
    suspended.service()
    assert not suspended.packets and suspended.health(BOOT)["depth"] == 0
    assert suspended.publish(0, NEXT_BOOT, refreshing=True)
    suspended.service()
    assert suspended.packets == [(BOOT, NEXT_BOOT)]
    return {"failed_initial_snapshot_replayed": False,
            "suspended_unsubmitted_snapshot_replayed": False, "fresh_snapshot": NEXT_BOOT.hex()}


def wrapped_timer_and_generation(payload, symbols):
    unit = Controller(payload, symbols)
    unit.words(TICK, 0xFFFFFFF0)
    unit.seed(4, FIRST_MOUSE)
    unit.service()
    unit.words(TICK, 0x20)
    unit.service()
    assert unit.health(SHARED)["timeout"] == 0
    unit.words(TICK, 0x55)
    unit.service()
    assert unit.health(SHARED)["timeout"] == 1
    unit.no_overwrite(SHARED)

    # Discover the generation word from two linked epoch increments, then
    # place that exact word at UINT32_MAX without depending on a struct offset.
    unit = Controller(payload, symbols)
    obj = symbols["transport"]
    base, size = obj["address"], obj["bytes"]
    initial = bytes(unit.cpu.mem_read(base, size))
    unit.event(5)
    first = bytes(unit.cpu.mem_read(base, size))
    unit.event(5)
    second = bytes(unit.cpu.mem_read(base, size))
    locations = [base + i for i in range(0, size - 3, 4)
                 if tuple(struct.unpack_from("<I", blob, i)[0] for blob in (initial, first, second)) == (0, 1, 2)]
    assert len(locations) == 1, locations
    unit.event(6)
    unit.words(locations[0], 0xFFFFFFFF)
    unit.words(PROTOCOL, 0x100)
    unit.seed(0, FIRST_BOOT)
    unit.service()
    unit.event(1)
    assert unit.read(locations[0]) == (0,)
    unit.no_overwrite(BOOT)
    unit.event(7)
    unit.recover(BOOT)
    assert unit.packets == [(BOOT, FIRST_BOOT)] and unit.health(BOOT)["depth"] == 0
    assert unit.publish(0, NEXT_BOOT, refreshing=True)
    unit.service()
    assert unit.packets == [(BOOT, FIRST_BOOT), (BOOT, NEXT_BOOT)]
    return {"timeout_before_wrap_interval_elapsed": False, "timeout_after_wrap_interval_elapsed": True,
            "generation_wrapped_word": hex(locations[0]), "old_dma_held_across_generation_wrap": True}


def read_build(directory):
    metadata = json.loads((directory / "build-manifest.json").read_text(encoding="utf-8"))
    image = (directory / metadata["image"]).read_bytes()
    assert hashlib.sha256(image).hexdigest() == metadata["image_sha256"]
    assert {"input-concurrency", "native-usb"} <= set(metadata["endgame_features"])
    return metadata, image[4096:]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="reproduced c555c75 hardened USB baseline build directory")
    parser.add_argument("combined", type=Path, help="production combined candidate directory")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    archive, before = read_build(args.archive)
    combined, after = read_build(args.combined)
    assert archive["image_sha256"] == ARCHIVE_SHA
    features = set(combined["endgame_features"])
    assert features - {"safe-mode"} == {"travel-math", "input-concurrency", "native-usb"}
    old, final = archive["symbols"], combined["symbols"]
    report = {
        "scope": "Linked RV32 firmware and modeled USB state, not physical DMA or board validation.",
        "archive_sha256": archive["image_sha256"],
        "combined_sha256": combined["image_sha256"],
        "archive_reproductions": {
            "late_failed_completions": late_failures(before, old, baseline=True),
            "keyboard_sessions": keyboard_sessions(before, old, baseline=True),
            "stock_reconnect_history": reconnect_history_is_not_input(before, old, baseline=True),
        },
        "combined": {
            "late_failed_completions": late_failures(after, final),
            "premature_completion_and_writeback": premature_completion(after, final),
            "reset_during_report_staging": deferred_setup_irq(after, final, "staging", 1, 0),
            "reset_during_descriptor_publication": deferred_setup_irq(after, final, "descriptor", 1, 0),
            "suspend_before_prime": deferred_setup_irq(after, final, "staging", 5, 0),
            "suspend_during_descriptor_publication": deferred_setup_irq(after, final, "descriptor", 5, 0),
            "suspend_after_prime": deferred_setup_irq(after, final, "prime", 5, 1),
            "close_reopen_during_recovery_and_ep0_ep3": close_reopen_and_unrelated_completions(after, final),
            "keyboard_sessions": keyboard_sessions(after, final),
            "stock_reconnect_history": reconnect_history_is_not_input(after, final),
            "boot_to_nkro_reconciliation": boot_to_nkro_reconciliation(after, final),
            "persistent_endpoint_activity": persistent_endpoint_activity(after, final),
            "initial_reconciliation_recomposes": initial_reconciliation_recomposes(after, final),
            "timer_and_generation_wrap": wrapped_timer_and_generation(after, final),
        },
    }
    rendered = json.dumps(report, indent=2) + "\n"
    if args.output:
        args.output.write_text(rendered, encoding="utf-8")
    print(rendered, end="")


if __name__ == "__main__":
    main()
