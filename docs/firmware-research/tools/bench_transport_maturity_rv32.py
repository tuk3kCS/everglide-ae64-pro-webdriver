#!/usr/bin/env python3
"""Compare archived and hardened managed USB machine code in the same RV32 model.

The input directories contain candidates and build manifests. The model supplies
the USB register transitions, descriptor writeback and bus notifications. It
never opens a keyboard and cannot establish physical DMA or USB timing.
"""

import argparse
import hashlib
import json
from pathlib import Path

from unicorn import UC_HOOK_CODE

from bench_native_usb_dma_rv32 import (
    PRIME,
    READY,
    USB0,
    descriptor_addresses,
    endpoint_mask,
    reg,
    select_managed_mode,
)
from bench_v017_usb_transport import FLUSH, RING_CONTROL, RING_SLOTS, Transport


ARCHIVED_SHA256 = "46d33538e9e1ccc58f0e9d36b482009263a70fb785f207b4ca847912fee70203"
PORTSC = USB0 + 0x184
FIRST_MOUSE = bytes.fromhex("04 00 0f 00 00")
NEXT_MOUSE = bytes.fromhex("04 00 00 0f 00")
SHARED_EP = 0x82
MOUSE_RING = 4
NKRO_RING = 1
BOOT_RING = 0
SHARED_MASK = endpoint_mask(SHARED_EP)
ACTIVE_HALTED = 0xC0
OVERLAY_IOC = 0x8000

AUXILIARY_CASES = (
    (2, "system", bytes.fromhex("03 01 00"), bytes.fromhex("03 00 00"), bytes.fromhex("03 00 00")),
    (3, "consumer", bytes.fromhex("02 e9 01"), bytes.fromhex("02 00 00"), bytes.fromhex("02 00 00")),
    (4, "mouse", bytes.fromhex("04 01 12 00 00"), bytes.fromhex("04 00 34 56 00"), bytes.fromhex("04 00 00 00 00")),
)


class OverlayReplay(Transport):
    def __init__(self, payload, managed):
        super().__init__(payload, managed)
        self.overlay_at_reprime = []

    def on_write(self, cpu, access, address, size, value, data):
        if address == PRIME and value == SHARED_MASK and self.packets:
            head, _ = descriptor_addresses(SHARED_EP)
            self.overlay_at_reprime.append(self.read(head + 12)[0])
        super().on_write(cpu, access, address, size, value, data)


def fresh(payload, symbols, replay=Transport):
    fixture = replay(payload, True)
    select_managed_mode(fixture, symbols)
    fixture.words(PORTSC, 1)
    return fixture


def push(fixture, symbols, ring, report):
    scratch = 0x97A00
    fixture.cpu.mem_write(scratch, report)
    fixture.execute(symbols["push"], RING_CONTROL[ring], scratch)
    return bool(fixture.cpu.reg_read(reg.UC_RISCV_REG_A0))


def not_attached(payload, symbols, hardened):
    fixture = fresh(payload, symbols)
    fixture.seed(MOUSE_RING, FIRST_MOUSE)
    fixture.words(PORTSC, 0)
    fixture.execute(symbols["event"], 4)
    fixture.execute(symbols["consume"])
    detached_submissions = len(fixture.packets)
    assert detached_submissions == (0 if hardened else 1), fixture.packets
    if hardened:
        fixture.words(PORTSC, 1)
        assert not push(fixture, symbols, MOUSE_RING, FIRST_MOUSE)
        fixture.seed(MOUSE_RING, FIRST_MOUSE)
        fixture.execute(symbols["event"], 6)
        fixture.execute(symbols["consume"])
        assert not fixture.packets, "Resume opened a link still waiting for configuration"
        fixture.execute(symbols["event"], 7)
        assert push(fixture, symbols, MOUSE_RING, NEXT_MOUSE)
        expected = []
        if "new_session_sync" in symbols:
            fixture.execute(symbols["consume"])
            assert not fixture.packets, "Auxiliary report passed the new NKRO session fence"
            neutral_nkro = b"\x01" + bytes(16)
            fixture.execute(symbols["refresh_begin"], NKRO_RING)
            assert push(fixture, symbols, NKRO_RING, neutral_nkro)
            fixture.execute(symbols["refresh_end"], NKRO_RING)
            fixture.execute(symbols["consume"])
            expected.append((SHARED_EP, neutral_nkro))
            assert fixture.packets == expected
            fixture.retire(SHARED_EP)
        fixture.execute(symbols["consume"])
        assert fixture.packets == [*expected, (SHARED_EP, NEXT_MOUSE)]
    return {"submitted_while_not_attached": detached_submissions}


def suspend_late_relative(payload, symbols, hardened):
    fixture = fresh(payload, symbols)
    fixture.seed(MOUSE_RING, FIRST_MOUSE, NEXT_MOUSE)
    fixture.result = "prime_stall"
    fixture.execute(symbols["consume"])
    assert fixture.cursor(MOUSE_RING) == 0
    fixture.execute(symbols["event"], 5)
    fixture.retire(SHARED_EP)
    committed_during_suspend = fixture.cursor(MOUSE_RING)
    assert committed_during_suspend == int(hardened and not symbols.get("qualify_late_completion"))
    fixture.execute(symbols["event"], 6)
    fixture.execute(symbols["consume"])
    assert fixture.read(FLUSH)[0] & SHARED_MASK
    for _ in range(6):
        fixture.words(FLUSH, 0)
        fixture.result = "armed"
        fixture.execute(symbols["consume"])
        if len(fixture.packets) > 1:
            break
    expected = NEXT_MOUSE if hardened else FIRST_MOUSE
    assert fixture.packets == [(SHARED_EP, FIRST_MOUSE), (SHARED_EP, expected)], fixture.packets
    return {"head_after_late_completion": committed_during_suspend,
            "prime_payloads": [report.hex() for _, report in fixture.packets]}


def overlay_after_abort(payload, symbols, hardened):
    fixture = fresh(payload, symbols, OverlayReplay)
    fixture.seed(MOUSE_RING, FIRST_MOUSE, NEXT_MOUSE)
    fixture.execute(symbols["consume"])
    head, _ = descriptor_addresses(SHARED_EP)
    fixture.words(head + 12, OVERLAY_IOC | ACTIVE_HALTED)
    fixture.words(0x8D2F4, 104)
    fixture.execute(symbols["consume"])
    assert fixture.read(FLUSH)[0] & SHARED_MASK
    fixture.owners.pop(SHARED_EP)
    fixture.words(READY, 0)
    fixture.words(FLUSH, 0)
    for _ in range(6):
        fixture.execute(symbols["consume"])
        if fixture.overlay_at_reprime:
            break
    expected = OVERLAY_IOC if hardened else OVERLAY_IOC | ACTIVE_HALTED
    assert fixture.overlay_at_reprime == [expected], fixture.overlay_at_reprime
    return {"overlay_at_reprime": hex(fixture.overlay_at_reprime[0])}


def saturated_releases(payload, symbols, hardened):
    results = {}
    for ring, name, held, rejected_release, repair in AUXILIARY_CASES:
        fixture = fresh(payload, symbols)
        admitted = RING_SLOTS[ring] - 1
        for _ in range(admitted):
            assert push(fixture, symbols, ring, held)
        assert not push(fixture, symbols, ring, rejected_release)
        for _ in range(admitted + 3):
            fixture.execute(symbols["consume"])
            if SHARED_EP in fixture.owners:
                fixture.retire(SHARED_EP)
        expected = [(SHARED_EP, held)] * admitted
        if hardened:
            expected.append((SHARED_EP, repair))
        assert fixture.packets == expected, (name, fixture.packets)
        results[name] = {"admitted_press_reports": admitted,
                         "last_prime_payload": fixture.packets[-1][1].hex()}
    return results


def continuous_nkro(payload, symbols, hardened):
    fixture = fresh(payload, symbols)
    for ring, _, held, _, _ in AUXILIARY_CASES:
        assert push(fixture, symbols, ring, held)
    for _ in range(24):
        push(fixture, symbols, NKRO_RING, b"\x01" + bytes(16))
        fixture.execute(symbols["consume"])
        if SHARED_EP in fixture.owners:
            fixture.retire(SHARED_EP)
    arrivals = [(i, report[0]) for i, (_, report) in enumerate(fixture.packets, 1) if report[0] != 1]
    if hardened:
        assert [report_id for _, report_id in arrivals] == [3, 2, 4], arrivals
        assert arrivals[-1][0] <= 15, arrivals
    else:
        assert not arrivals, arrivals
    return {"auxiliary_prime_index_and_report_id": arrivals}


def sticky_status_after_flush(payload, symbols, hardened):
    """Observe a flush that clears its command bit before clearing STAT."""
    fixture = fresh(payload, symbols)
    fixture.seed(MOUSE_RING, FIRST_MOUSE, NEXT_MOUSE)
    fixture.execute(symbols["consume"])
    original_head, original_td = descriptor_addresses(SHARED_EP)
    old_descriptor = fixture.read(original_td, 8)
    fixture.words(0x8D2F4, 104)
    flush_count = 0
    for _ in range(6):
        fixture.execute(symbols["consume"])
        flush_count += sum(address == FLUSH and value == SHARED_MASK
                           for address, _, value in fixture.writes)
        fixture.words(FLUSH, 0)
        assert fixture.read(original_td, 8) == old_descriptor
        assert bytes(fixture.cpu.mem_read(old_descriptor[2], len(FIRST_MOUSE))) == FIRST_MOUSE
        assert fixture.read(original_head + 4)[0] == original_td
        assert fixture.read(READY)[0] & SHARED_MASK
        assert fixture.packets == [(SHARED_EP, FIRST_MOUSE)]
    assert flush_count == (3 if hardened else 1), flush_count
    # A still-busy EP2 does not hold back a separate boot keyboard submission.
    fixture.seed(BOOT_RING, bytes(8))
    fixture.execute(symbols["consume"])
    assert fixture.packets[-1] == (0x81, bytes(8))
    return {"flush_writes": flush_count, "ep2_owned_until_quiet": True,
            "boot_submitted_during_ep2_recovery": True}


def scheduler_aux_producer_overlap(payload, symbols, hardened):
    outcomes = {}
    flags = 0x8081C
    stages = (0x80836, 0x80839, 0x8083C)
    # In the dual image the managed wrapper resumes at the common scheduler
    # epilogue. Its first caller instruction replaces each old aux tail.
    returns = ((0x80026554,) * 3 if "board_power_on_safe_usb_selected" in symbols else
               (0x8002656E, 0x8002658C, 0x800265A8))
    for (ring, name, press, release, _), stage, boundary in zip(AUXILIARY_CASES, stages, returns):
        fixture = fresh(payload, symbols)
        mask = 1 << ring
        fixture.cpu.mem_write(stage, press)
        fixture.cpu.mem_write(flags, bytes([mask]))
        observed = []

        def irq(cpu, _address, _size, _):
            if not observed:
                assert cpu.reg_read(reg.UC_RISCV_REG_MSTATUS) & 8
                observed.append(True)
                cpu.mem_write(stage, release)
                cpu.mem_write(flags, bytes([mask]))

        fixture.cpu.hook_add(UC_HOOK_CODE, irq, begin=boundary, end=boundary)
        fixture.execute(0x800263F4)
        assert observed, name
        pending = bytes(fixture.cpu.mem_read(flags, 1))[0] & mask
        assert pending == (mask if hardened else 0), name
        fixture.execute(0x800263F4)
        fixture.execute(symbols["consume"])
        assert fixture.packets == [(SHARED_EP, press)], name
        fixture.retire(SHARED_EP)
        fixture.execute(symbols["consume"])
        expected = [press, release] if hardened else [press]
        assert [packet for _, packet in fixture.packets] == expected, name
        outcomes[name] = {"new_pending_flag_retained": bool(pending),
                          "prime_payloads": [packet.hex() for _, packet in fixture.packets]}
    return outcomes


def run(directory, hardened):
    manifest = json.loads((directory / "build-manifest.json").read_text(encoding="utf-8"))
    image = (directory / manifest["image"]).read_bytes()
    sha = hashlib.sha256(image).hexdigest()
    assert sha == manifest["image_sha256"]
    assert (sha != ARCHIVED_SHA256) == hardened, sha
    assert "native-usb" in manifest["endgame_features"]
    symbols = {name: manifest["symbols"][symbol]["address"] for name, symbol in (
        ("consume", "board_native_usb_consume"),
        ("event", "board_native_usb_bus_event"),
        ("push", "board_native_usb_push"),
    )}
    if selector := manifest["symbols"].get("board_power_on_safe_usb_selected"):
        symbols["board_power_on_safe_usb_selected"] = selector
        symbols["consume"] = manifest["symbols"]["board_dual_usb_consume"]["address"]
    if manifest.get("build_profile") in ("combined-production", "combined-usb-probe"):
        symbols["qualify_late_completion"] = True
    if "board_native_usb_keyboard_sync_pending" in manifest["symbols"]:
        symbols.update({name: manifest["symbols"][symbol]["address"] for name, symbol in (
            ("new_session_sync", "board_native_usb_keyboard_sync_pending"),
            ("refresh_begin", "board_native_usb_refresh_begin"),
            ("refresh_end", "board_native_usb_refresh_end"),
        )})
    fixtures = (not_attached, suspend_late_relative, overlay_after_abort,
                saturated_releases, continuous_nkro, sticky_status_after_flush,
                scheduler_aux_producer_overlap)
    return {"candidate_sha256": sha, "fixtures": {
        fixture.__name__: fixture(image[4096:], symbols, hardened) for fixture in fixtures
    }}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="published v0.17 managed comparison and manifest")
    parser.add_argument("hardened", type=Path, help="new linked managed candidate and manifest")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    result = {
        "scope": "Linked RV32 machine code with modeled USB register changes and descriptor retirement.",
        "archive": run(args.archive, False),
        "hardened": run(args.hardened, True),
    }
    report = json.dumps(result, indent=2) + "\n"
    if args.output:
        args.output.write_text(report, encoding="utf-8")
    else:
        print(report, end="")


if __name__ == "__main__":
    main()
