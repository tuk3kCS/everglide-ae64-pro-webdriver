#!/usr/bin/env python3
"""Replay EP2 publication and first-failure snapshots on the exact RV32 images."""

import argparse
import hashlib
import json
import struct
from pathlib import Path

from bench_native_usb_dma_rv32 import (
    BUILDER, COMPLETE, CTX, ISR, PRIME, STATUS, Replay, descriptor_addresses, endpoint_mask,
)
from bench_transport_final_rv32 import BOOT, Controller, IOC, PROTOCOL, SHARED, SHARED_MASK, TICK, read_build


REPORT = b"\x01\x02" + bytes(15)
OUTPUT = 0x97A00
BASELINE = "497948a57af8fc6a7b211eab19459f859b4abb858a133e314e1062ca81a675f1"


def trace_page(unit, page):
    unit.cpu.mem_write(OUTPUT, bytes(44))
    unit.execute(unit.addr("board_native_ep2_trace_page"), page, OUTPUT)
    return bytes(unit.cpu.mem_read(OUTPUT, 44))


def replay(metadata, payload, fault=None, *, corrected=False):
    schema = metadata.get("ep2_diagnostic", {}).get("trace_schema", 1)
    bounded_pending = metadata.get("build_profile") in ("combined-production", "combined-usb-probe")
    rejected = fault and (fault != "buffer" or not (corrected or schema == 2))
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
    if fault in ("buffer", "length_high") or (fault == "early" and bounded_pending):
        unit.words(TICK, 104)
        unit.service()
    if rejected:
        unit.recover(SHARED)
    counters = unit.health(SHARED)
    assert counters["complete"] == (0 if rejected else 1)
    assert counters["stale"] == counters["flush"] == counters["recovered"] == bool(rejected)
    assert counters["timeout"] == int(bool(rejected) and fault != "early")
    assert counters["error"] == counters["full"] == 0
    evidence = {"dma_address": dma, "dqh_address": qh, "dtd_address": td,
                "published_descriptor": publication, "counters": counters,
                "execution": {"idle": idle, "submit": submitted, "busy": busy,
                              "irq": irq, "next_scheduler": scheduler}}
    if schema == 2 and not rejected:
        header = trace_page(unit, 0)
        assert header[0:3] == bytes((2, 0, 0)) and struct.unpack_from("<H", header, 8)[0] == 1
        assert header[7] == int(fault == "buffer") and header[10] == length
        evidence["successful_retirement_header"] = list(header[:11])
    if rejected and metadata.get("ep2_diagnostic"):
        header = trace_page(unit, 0)
        assert header[:4] == bytes((schema, 0, 2, 31))
        assert header[6] == int(metadata["ep2_diagnostic"]["publisher"] == "factory")
        mask = struct.unpack_from("<H", header, 4)[0]
        assert mask == {"early": (1 << 6) | ((1 << 15) if bounded_pending else 0),
                        "buffer": 1 << 3, "length_high": 1 << 5}[fault]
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


def format_retirements(metadata, payload):
    cases = []
    for ring, width in enumerate((8, 17, 3, 3, 5)):
        ep = SHARED if ring else BOOT
        for accepted in (False, True):
            for offset in (0, width - 1, width):
                unit = Controller(payload, metadata["symbols"])
                unit.result = "armed" if accepted else "prime_stall"
                assert unit.publish(ring, bytes((ring + 1,)) + bytes(width - 1))
                unit.service()
                assert unit.health(ep)["accepted"] == int(accepted)
                _, td = descriptor_addresses(ep)
                _, address, _ = unit.owners[ep]
                assert address // 4096 == (address + width) // 4096 and width < 32
                unit.retire_descriptor(ep, IOC, irq=False)
                unit.words(td + 8, address + offset)
                unit.raise_completion(endpoint_mask(ep))
                result = unit.health(ep)
                clean = offset in (0, width)
                assert result["complete"] == int(clean) and result["stale"] == int(not clean)
                assert result["depth"] == int(not (accepted or clean))
                if clean:
                    unit.raise_completion(endpoint_mask(ep))
                    unit.words(TICK, 104)
                    unit.service()
                    assert unit.health(ep)["complete"] == 1 and unit.health(ep)["flush"] == 0
                cases.append({"ring": ring, "width": width, "stat_observed": accepted,
                              "pointer_advance": offset, "dma": address, "counters_after_irq": result})
    return cases


def physical_writeback(metadata, payload, capture_path):
    capture_bytes = capture_path.read_bytes()
    capture = json.loads(capture_bytes)
    assert capture["firmware"] == "0.17.3.56" and capture["trace"]["mask"] == 8
    stages = capture["trace"]["stages"]
    before, retired = stages["beforePrime"]["dtd"], stages["completionInterrupt"]["dtd"]
    offset = retired[2] - before[2]
    assert offset == before[7] == retired[7] == len(REPORT)
    assert retired[1] == IOC and retired[3] in (0x8c3de, 0x8c43f)

    unit = Controller(payload, metadata["symbols"])
    unit.words(PROTOCOL, 0)
    unit.service()
    unit.event(7)
    assert not unit.publish(1, REPORT) and unit.publish(1, REPORT, refreshing=True)
    unit.service()
    qh, td = descriptor_addresses(SHARED)
    _, dma, _ = unit.owners[SHARED]
    unit.retire_descriptor(SHARED, retired[1], irq=False)
    words = list(retired)
    words[2] = dma + offset
    unit.words(td, *words)
    unit.words(qh + 4, td, retired[0], retired[1])
    unit.raise_completion(SHARED_MASK)
    assert unit.health(SHARED)["complete"] == 1
    evidence = {"capture_sha256": hashlib.sha256(capture_bytes).hexdigest(),
                "original_dtd": retired, "replayed_dtd": words}
    if metadata.get("ep2_diagnostic"):
        header = trace_page(unit, 0)
        assert header[:3] == bytes((2, 0, 0)) and header[4:6] == bytes(2)
        assert header[7:11] == bytes((3, 1, 0, len(REPORT)))
        evidence["first_success_header"] = list(header[:11])
    assert unit.publish(1, bytes(len(REPORT)))
    unit.service()
    assert len(unit.packets) == 2
    unit.retire_descriptor(SHARED, IOC)
    unit.words(TICK, 104)
    unit.service()
    after = unit.health(SHARED)
    assert after["complete"] == 2 and after["timeout"] == after["flush"] == 0
    return {**evidence, "final_counters": after}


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
    cli.add_argument("--corrected", type=Path)
    cli.add_argument("--physical-capture", type=Path, action="append", default=[])
    cli.add_argument("--output", type=Path, required=True)
    args = cli.parse_args()
    inputs = {name: read_build(getattr(args, name)) for name in ("baseline", "custom", "factory")}
    if args.corrected:
        inputs["corrected"] = read_build(args.corrected)
    assert inputs["baseline"][0]["image_sha256"] == BASELINE
    evidence = {"scope": "Linked RV32 on a modeled USB controller. Raw snapshots here are synthetic.",
                "checks": {}}
    for name, (metadata, payload) in inputs.items():
        evidence["checks"][name] = {"sha256": metadata["image_sha256"],
                                    "healthy": replay(metadata, payload)}
        for fault in ("early", "buffer", "length_high"):
            evidence["checks"][name][fault] = replay(metadata, payload, fault, corrected=name == "corrected")
    evidence["factory_unchanged_while_inactive"] = pinned_writer_replay(inputs["baseline"][1], inputs["factory"][1])
    if args.corrected:
        corrected = inputs["corrected"]
        evidence["factory_unchanged_with_corrected_transport_inactive"] = pinned_writer_replay(
            inputs["baseline"][1], corrected[1])
        evidence["retirement_formats"] = format_retirements(*corrected)
        evidence["physical_writeback_replays"] = [physical_writeback(*corrected, path) for path in args.physical_capture]
    args.output.write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf-8")
    print(f"PASS: {4 * len(inputs)} linked EP2 comparison cases, "
          f"{len(evidence.get('retirement_formats', []))} report-format cases, "
          f"{len(evidence.get('physical_writeback_replays', []))} physical descriptor replays, "
          "and five unchanged factory endpoint publications for each comparison")


if __name__ == "__main__":
    main()
