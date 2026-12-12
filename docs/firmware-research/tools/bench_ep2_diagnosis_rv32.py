#!/usr/bin/env python3
"""Replay EP2 publication and first-failure snapshots on the exact RV32 images."""

import argparse
import json
import struct
from pathlib import Path

from bench_native_usb_dma_rv32 import (
    BUILDER, COMPLETE, CTX, ISR, PRIME, STATUS, Replay, descriptor_addresses, endpoint_mask,
)
from bench_transport_final_rv32 import Controller, IOC, SHARED, SHARED_MASK, TICK, read_build


REPORT = b"\x01\x02" + bytes(15)
OUTPUT = 0x97A00
BASELINE = "497948a57af8fc6a7b211eab19459f859b4abb858a133e314e1062ca81a675f1"


def trace_page(unit, page):
    unit.cpu.mem_write(OUTPUT, bytes(44))
    unit.execute(unit.addr("board_native_ep2_trace_page"), page, OUTPUT)
    return bytes(unit.cpu.mem_read(OUTPUT, 44))


def replay(metadata, payload, fault=None):
    unit = Controller(payload, metadata["symbols"])
    service = unit.addr("board_dual_usb_consume")
    idle = unit.execute(service)
    assert unit.publish(1, REPORT)
    submitted = unit.execute(service)
    busy = unit.execute(service)
    assert unit.packets == [(SHARED, REPORT)]
    length, dma, data = unit.owners[SHARED]
    assert data == REPORT and length == len(REPORT) and dma == unit.addr("dma_reports") + 32
    qh, td = descriptor_addresses(SHARED)
    publication = unit.read(td, 8)
    if fault != "early":
        unit.retire_descriptor(SHARED, IOC, irq=False)
    if fault == "buffer":
        unit.words(td + 8, dma + length)
    elif fault == "length_high":
        unit.words(td + 28, 0x55AA0000 | length)
    unit.latch[STATUS] |= 1
    unit.latch[COMPLETE] |= SHARED_MASK
    unit.latch_changed = True
    irq = unit.execute(ISR, 0, in_irq=True)
    assert not unit.latch[COMPLETE]
    if fault == "early":
        unit.retire_descriptor(SHARED, IOC, irq=False)
    scheduler = unit.execute(service)
    if fault in ("buffer", "length_high"):
        unit.words(TICK, 104)
        unit.service()
    if fault:
        unit.recover(SHARED)
    counters = unit.health(SHARED)
    assert counters["complete"] == (0 if fault else 1)
    assert counters["stale"] == counters["flush"] == counters["recovered"] == bool(fault)
    assert counters["timeout"] == int(fault in ("buffer", "length_high"))
    assert counters["error"] == counters["full"] == 0
    evidence = {"dma_address": dma, "dqh_address": qh, "dtd_address": td,
                "published_descriptor": publication, "counters": counters,
                "execution": {"idle": idle, "submit": submitted, "busy": busy,
                              "irq": irq, "next_scheduler": scheduler}}
    if fault and metadata.get("ep2_diagnostic"):
        header = trace_page(unit, 0)
        assert header[:4] == bytes((1, 0, 2, 31))
        assert header[6] == int(metadata["ep2_diagnostic"]["publisher"] == "factory")
        mask = struct.unpack_from("<H", header, 4)[0]
        assert mask == {"early": 1 << 6, "buffer": 1 << 3, "length_high": 1 << 5}[fault]
        stages = []
        for stage in range(5):
            a, b = (trace_page(unit, stage * 2 + offset) for offset in (1, 2))
            words = struct.unpack("<20I", a[4:] + b[4:])
            assert words[16] == dma
            stages.append(words)
        assert stages[0][:8] == publication and stages[0][14] & SHARED_MASK == 0
        assert stages[1][13] & SHARED_MASK and stages[2][14] & SHARED_MASK
        assert not stages[3][14] & SHARED_MASK and stages[3][1] == IOC
        evidence.update(first_failed_predicate_mask=mask, modeled_raw_snapshots=stages)
    return evidence


def pinned_writer_replay(baseline, comparison):
    checked = []
    for endpoint, size in ((0x80, 8), (0x81, 8), (0x82, 17), (0x83, 64), (0x85, 20)):
        observed = []
        for payload in (baseline, comparison):
            machine = Replay(payload)
            qh, td = descriptor_addresses(endpoint)
            status = machine.run(BUILDER, CTX, endpoint, 0x8B800, size)
            observed.append((status, machine.writes, machine.read(qh, 16), machine.read(td, 8)))
        assert observed[0] == observed[1], endpoint
        assert observed[1][0] == 1 and observed[1][1][-1] == (PRIME, 4, endpoint_mask(endpoint))
        checked.append(hex(endpoint))
    return checked


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("baseline", type=Path)
    cli.add_argument("custom", type=Path)
    cli.add_argument("factory", type=Path)
    cli.add_argument("--output", type=Path, required=True)
    args = cli.parse_args()
    inputs = {name: read_build(getattr(args, name)) for name in ("baseline", "custom", "factory")}
    assert inputs["baseline"][0]["image_sha256"] == BASELINE
    evidence = {"scope": "Linked RV32 on a modeled USB controller. Raw snapshots here are synthetic.",
                "checks": {}}
    for name, (metadata, payload) in inputs.items():
        evidence["checks"][name] = {"sha256": metadata["image_sha256"],
                                    "healthy": replay(metadata, payload)}
        for fault in ("early", "buffer", "length_high"):
            evidence["checks"][name][fault] = replay(metadata, payload, fault)
    evidence["factory_unchanged_while_inactive"] = pinned_writer_replay(inputs["baseline"][1], inputs["factory"][1])
    args.output.write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf-8")
    print("PASS: 12 linked EP2 cases and five unchanged factory endpoint publications")


if __name__ == "__main__":
    main()
