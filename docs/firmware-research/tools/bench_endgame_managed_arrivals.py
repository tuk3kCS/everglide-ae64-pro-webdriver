"""Feed linked scanner event/cost traces into two linked managed USB machines.

The synthetic clock and host poll cadences are chosen for sensitivity tests.
Only the order and number of scanner events are native. The mapper below
turns logical slot transitions into synthetic absolute NKRO reports.
"""
import argparse
import hashlib
import json
from pathlib import Path

from bench_native_usb_dma_rv32 import READY, descriptor_addresses, endpoint_mask, select_managed_mode
from bench_v017_usb_transport import FLUSH, RING_CONTROL, Transport, reg

EP = 0x82
MASK = endpoint_mask(EP)
TICK = 0x8D2F4
UNITS_PER_TICK = 16000


def arrival_timeline(trace, cost, cadence):
    """Offer one report when a scanner frame changes the modeled key state."""
    finish, active, arrivals, windows = 0, set(), {}, []
    for i, frame in enumerate(trace):
        start = max(finish, i*cadence)
        finish = start+frame[cost]
        windows.append((start, finish))
        before = active.copy()
        for slot, event in frame["logical_events"]:
            if event == 1:
                active.add(slot)
            elif event == 11:
                active.discard(slot)
        if before != active:
            keys = sum(1 << slot for slot in active)
            arrivals[finish] = bytes([1]) + keys.to_bytes(16, "little")
    return arrivals, windows, finish


def scenario(directory, trace, cost, cadence, interval, outage):
    manifest = json.loads((directory/"build-manifest.json").read_text(encoding="utf-8"))
    image = (directory/manifest["image"]).read_bytes()
    assert hashlib.sha256(image).hexdigest() == manifest["image_sha256"]
    symbols = manifest["symbols"]
    address = lambda name: symbols[name]["address"]
    arrivals, windows, end = arrival_timeline(trace, cost, cadence)
    fixture = Transport(image[4096:], True)
    select_managed_mode(fixture, symbols)
    consume = address("board_dual_usb_consume" if "board_dual_usb_consume" in symbols else "board_native_usb_consume")
    first = min(arrivals, default=0)
    # Phase-lock the deliberate host outage to the fixture, not its scan
    # speed. Heartbeats keep scheduler service available during backpressure.
    stalled_until = outage
    duration = max(end, stalled_until)+max(20*interval, UNITS_PER_TICK)
    polls = set(range(interval, duration+1, interval))
    heartbeats = set(range(UNITS_PER_TICK, duration+1, UNITS_PER_TICK))
    deadline = sorted(polls | heartbeats | arrivals.keys())
    accepted, rejected, retired, aborted = [], 0, [], []
    flush_requests = suspended_poll_windows = 0
    active_frame = 0
    maximum_depth = 0
    for now in deadline:
        fixture.words(TICK, 1+now//UNITS_PER_TICK)
        if now in polls:
            while active_frame<len(windows) and windows[active_frame][1]<now:
                active_frame+=1
            if active_frame<len(windows) and windows[active_frame][0]<=now<windows[active_frame][1]:
                suspended_poll_windows+=1
            if EP in fixture.owners and now>=stalled_until:
                retired.append(fixture.owners[EP][2])
                fixture.retire(EP)
        if now in arrivals:
            report=arrivals[now]
            scratch=0x97A00
            fixture.cpu.mem_write(scratch, report)
            fixture.execute(address("board_native_usb_push"), RING_CONTROL[1], scratch)
            if fixture.cpu.reg_read(reg.UC_RISCV_REG_A0):
                accepted.append(report)
            else:
                rejected+=1
        fixture.execute(consume)
        write, read = fixture.cpu.mem_read(RING_CONTROL[1], 2)
        maximum_depth=max(maximum_depth,(write-read)&7)
        if fixture.read(FLUSH)[0]&MASK:
            flush_requests+=1
            if EP in fixture.owners:
                length, memory, report=fixture.owners.pop(EP)
                assert bytes(fixture.cpu.mem_read(memory,length))==report
                _,td=descriptor_addresses(EP)
                assert fixture.read(td+8)[0]==memory
                aborted.append(report)
            fixture.words(FLUSH,0)
            fixture.words(READY,fixture.read(READY)[0]&~MASK)
    # Every retained FIFO entry must reach PRIME exactly once in generated order.
    assert [packet for endpoint,packet in fixture.packets if endpoint==EP] == accepted
    assert len(accepted)==len(retired)+len(aborted) and not fixture.owners
    flags, stats=fixture.snapshot(address("board_native_usb_snapshot"))
    assert stats[2]==0 and stats[23]==rejected
    assert stats[20]==len(aborted) and stats[21]==flush_requests
    return {"image_sha256":manifest["image_sha256"],"frames":len(trace),
            "trace_finish_units":end,"first_report_units":first,"offered_reports":len(arrivals),
            "host_polls_inside_scan":suspended_poll_windows,"admitted":len(accepted),
            "full_rejections":rejected,"peak_queued":max(maximum_depth,stats[3]),
            "delivered_in_model":len(retired),"cancelled_by_flush":len(aborted),
            "flush_requests":flush_requests,"recovered":stats[22],
            "reconciliation_needed":bool(flags&8)}


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    for name in ("control","combined","timeline","report"):
        cli.add_argument(name,type=Path)
    args=cli.parse_args()
    data=json.loads(args.timeline.read_text(encoding="utf-8"))
    traces=data["traces"]
    trace=traces["alternating_AD"]+traces["rapid_trigger_AD"]+traces["dense_rollover"]
    results={}
    for label,cadence,interval,outage in (
        ("input-paced",20000,16000,0),
        ("scan-paced",0,16000,0),
        ("slow-host",0,128000,0),
        ("long-host-stall",0,16000,160000*13),
    ):
        control=scenario(args.control,trace,"control_instructions",cadence,interval,outage)
        combined=scenario(args.combined,trace,"candidate_instructions",cadence,interval,outage)
        assert control["image_sha256"]==data["scanner_control_sha256"]
        assert combined["image_sha256"]==data["candidate_sha256"]
        assert control["offered_reports"]==combined["offered_reports"]>0
        results[label]={"control":control,"combined":combined,
                        "scan_period_units":cadence,"host_poll_units":interval,"host_outage_units":outage}
    report={"scope":"Instruction-count-based arrival schedule and modeled host retirement, not physical rates, ISR timing, or end-to-end latency.",
            "traces":["alternating_AD","rapid_trigger_AD","dense_rollover"],"scenarios":results}
    args.report.write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")


if __name__=="__main__":
    main()
