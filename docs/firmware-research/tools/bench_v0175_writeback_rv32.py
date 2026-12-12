#!/usr/bin/env python3
"""Exercise v0.17.5 linked ownership rules under modeled controller writeback."""

import argparse
import hashlib
import json
import struct
from pathlib import Path

from bench_ep2_diagnosis_rv32 import physical_writeback, trace_page
from bench_native_usb_dma_rv32 import COMPLETE, CTX, ISR, STATUS, descriptor_addresses, endpoint_mask
from bench_transport_final_rv32 import BOOT, IOC, SHARED, TICK, Controller, read_build
from bench_v017_usb_transport import RING_CONTROL, WIDTHS


class WritebackController(Controller):
    def __init__(self, image, symbols):
        self.coalesce = False
        super().__init__(image, symbols)

    def on_write(self, cpu, access, address, size, value, data):
        if address == COMPLETE and self.coalesce and value & endpoint_mask(SHARED):
            self.coalesce = False
            retire(self, SHARED, IOC, WIDTHS[1])
            self.latch[COMPLETE] |= endpoint_mask(SHARED)
        super().on_write(cpu, access, address, size, value, data)


def packet(ring):
    first = (2, 1, 3, 2, 4)[ring]
    return bytes((first, 1)) + bytes(WIDTHS[ring] - 2)


def submit(build, ring=1, accepted=True):
    unit = WritebackController(build[1], build[0]["symbols"])
    endpoint = SHARED if ring else BOOT
    unit.result = "armed" if accepted else "prime_stall"
    unit.words(TICK, 0)
    assert unit.publish(ring, packet(ring))
    unit.service()
    assert unit.health(endpoint)["accepted"] == int(accepted)
    return unit, endpoint


def retire(unit, endpoint, token, offset):
    qh, td = descriptor_addresses(endpoint)
    _, dma, _ = unit.owners[endpoint]
    unit.retire_descriptor(endpoint, token, irq=False)
    unit.words(td + 8, dma + offset)
    unit.words(td + 12, 0x8c43f)
    unit.words(qh + 8, 1, token)
    return dma


def irq(unit, endpoint):
    mask = endpoint_mask(endpoint)
    unit.latch[STATUS] |= 1
    unit.latch[COMPLETE] |= mask
    unit.latch_changed = True
    timings = unit.execute(ISR, 0, in_irq=True)
    assert not unit.latch[COMPLETE] & mask
    return timings


def partial_cases(build):
    cases = []
    for ring, width in enumerate(WIDTHS):
        for accepted in (False, True):
            for token, offset, outcome in (
                (IOC, width, "complete"), (IOC | 0x40 | 1 << 16, width - 1, "error"),
                (IOC | 2 << 16, 0, "error"), (IOC | 0x20 | 0x7fff << 16, 31, "error"),
                (IOC | 0x08, -1, "stale"), (IOC | 0x40, 32, "stale"),
            ):
                unit, endpoint = submit(build, ring, accepted)
                dma = retire(unit, endpoint, token, offset)
                before = unit.cursor(ring)
                irq(unit, endpoint)
                state = unit.health(endpoint)
                assert [state[k] for k in ("complete", "error", "stale")] == [
                    int(outcome == k) for k in ("complete", "error", "stale")]
                assert state["timeout"] == 0
                assert unit.cursor(ring) == int(accepted or outcome == "complete" or (outcome == "error" and ring >= 2))
                assert bytes(unit.cpu.mem_read(dma, width)) == packet(ring)
                if outcome == "error":
                    irq(unit, endpoint)
                    unit.service()
                    health = unit.health(endpoint)
                    assert health["flush"] == health["error"] == 1 and health["timeout"] == 0
                cases.append({"ring": ring, "stat": accepted, "token": hex(token), "offset": offset,
                              "previous_cursor": before, "counters": state})
    return cases


def pending_cases(build, probe):
    results = {}
    for name in ("coalesced", "single_irq", "fresh_irq", "missing", "deadline", "invalid_metadata", "protocol_reset", "port_change"):
        unit, ep = submit(build)
        _, td = descriptor_addresses(ep)
        if name == "coalesced":
            unit.coalesce = True
        if name == "invalid_metadata":
            unit.words(td + 28, 0x55aa0011)
        if name == "port_change":
            # Deliver the flag at the managed attribution boundary. Stock
            # ISR interrupt ordering is exercised by the lifecycle replays.
            unit.latch[COMPLETE] |= endpoint_mask(ep)
            unit.latch[STATUS] |= 1 << 2
            unit.words(COMPLETE, unit.latch[COMPLETE])
            unit.words(STATUS, unit.latch[STATUS])
            unit.execute(unit.addr("board_native_usb_completion_capture"), CTX, in_irq=True)
            assert not unit.latch[COMPLETE] & endpoint_mask(ep)
            unit.latch[STATUS] = 0
            unit.words(STATUS, 0)
            timings = {}
        else:
            timings = {"early_irq": irq(unit, ep)}
        assert unit.health(ep)["complete"] == 0
        if name == "protocol_reset":
            unit.execute(unit.addr("board_native_usb_keyboard_reset"), in_irq=True)
        if name not in ("coalesced", "missing"):
            if name == "invalid_metadata":
                unit.words(td + 28, 17)
            retire(unit, ep, IOC, WIDTHS[1])
        unit.words(TICK, 2 if name in ("deadline", "missing") else 1)
        if name == "fresh_irq":
            timings["fresh_irq"] = irq(unit, ep)
        service = unit.addr("board_dual_usb_consume")
        timings["first_service"] = unit.execute(service)
        expected = name == "fresh_irq" or probe and name in ("coalesced", "single_irq")
        first = unit.health(ep)
        assert first["complete"] == int(expected) and first["timeout"] == 0, (name, first)
        regular_timeout = name in ("invalid_metadata", "port_change")
        unit.words(TICK, 100 if regular_timeout else 2)
        timings["deadline_service"] = unit.execute(service)
        final = unit.health(ep)
        assert final["complete"] == int(expected) and final["flush"] == int(not expected), (name, final)
        assert final["timeout"] == int(regular_timeout)
        if name == "missing":
            unit.no_overwrite(ep)
        if name == "protocol_reset":
            assert final["flags"] & 8
        if probe and name in ("deadline", "single_irq"):
            header = trace_page(unit, 0)
            mask = struct.unpack_from("<H", header, 4)[0]
            assert mask == (1 << 6) | ((1 << 15) if name == "deadline" else 0)
            assert header[11] == (1 if name == "deadline" else 3)
        results[name] = {"first": first, "final": final, "execution": timings}
    return results


def timing(build):
    out = {}
    unit = Controller(build[1], build[0]["symbols"])
    service = unit.addr("board_dual_usb_consume")
    out["idle"] = unit.execute(service)
    unit.cpu.mem_write(0x97a00, packet(1))
    out["publish"] = unit.execute(unit.addr("board_native_usb_push"), RING_CONTROL[1], 0x97a00)
    out["submit"] = unit.execute(service)
    out["busy"] = unit.execute(service)
    retire(unit, SHARED, IOC, WIDTHS[1])
    out["healthy_irq"] = irq(unit, SHARED)
    assert unit.health(SHARED)["complete"] == 1
    unit, ep = submit(build)
    retire(unit, ep, IOC | 0x40 | 1 << 16, WIDTHS[1] - 1)
    out["partial_irq"] = irq(unit, ep)
    out["partial_next_service"] = unit.execute(service)
    return out


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    for name in ("baseline", "production", "diagnostic", "output"):
        cli.add_argument(name, type=Path)
    cli.add_argument("--physical-capture", type=Path, action="append", default=[])
    args = cli.parse_args()
    results = {"scope": "Linked RV32 instructions and modeled writeback. No physical timing or completion attribution."}
    results["replay_tool_sha256"] = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    for name in ("baseline", "production", "diagnostic"):
        build = read_build(getattr(args, name))
        meta, payload = build
        values = {"image_sha256": meta["image_sha256"], "elf_sha256": meta["elf_sha256"], "timing": timing(build)}
        if name != "baseline":
            values["partial"] = partial_cases(build)
            values["pending"] = pending_cases(build, name == "diagnostic")
        values["physical_descriptor_replays"] = [physical_writeback(meta, payload, f) for f in args.physical_capture]
        results[name] = values
    args.output.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    print("PASS: exact baseline/candidate timing, 120 linked partial cases, 16 pending scenarios, and recorded descriptor replay.")


if __name__ == "__main__":
    main()
