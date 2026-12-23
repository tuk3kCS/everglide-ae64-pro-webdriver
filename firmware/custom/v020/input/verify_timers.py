"""Linked XS117 input deadlines across 32-bit clock rollover. No hardware I/O.
SPDX-License-Identifier: MIT
"""
from collections import Counter
import json
import struct

from verify_events import REF, ROOT, NAME, boards, digest
from verify_input import APP, NATIVE, CLOCK, KEYS, cfg, key, ledger, pos, triple, uc

MT, TOGGLE, END = 3, 4, 5
TAP, HOLD, SIBLING = 21, 22, 36
MOD, HALF = 1<<32, 1<<31
START = 1000000
REPORT = 0x812fc


def configure(b, kind, slot, sibling, delay, boot, group=False):
    b.reset()
    if group:
        triple(b)
    b.set(cfg(sibling), SIBLING, 2)
    b.set(0x8de20, 0x100 if boot else 0, 4)
    q = bytes((6,2,*pos(slot),kind))+struct.pack('<3H',TAP,HOLD,delay)
    r = bytes((6,1,*pos(slot)))
    assert b.request(q)[:len(q)]==q
    assert b.request(r)[:len(q)]==r+q[4:]


def advance(b, now, keys, mask):
    b.set(CLOCK,now%MOD,4)
    b.set(0x8de1c,0,4)
    held = b.tick(keys,mask)
    dirty = b.get(0x8dd09)
    if dirty:
        b.call('compose_owned_report')
    output = b.read(REPORT,26)
    b.set(REPORT,0)
    # The absolute timer word is deliberately different. Compare all observable
    # actions, owner tags, event scheduling, phase and HID composition instead.
    return (held, b.get(key(keys[0])+60), dirty, output, b.get(0x8de1c,4),
            b.read(key(keys[0]),10), b.read(key(keys[1]),10))


def tests(pair):
    before, after = pair
    counts = Counter()
    failures = {}
    # For a non-wrapping start the frozen native timestamps are unambiguous.
    # Time-translate each trace, preserving every input and its relative time.
    def compare(label, kind, delay, starts, steps, slot=44, boot=False, group=False):
        sibling = 24 if slot==45 else 45
        if group:
            sibling = 24
        keys = (slot,sibling,23,43) if group else (slot,sibling)
        configure(before,kind,slot,sibling,delay,boot,group)
        want = [advance(before,START+dt,keys,mask) for dt,mask in steps]
        assert not want[-1][0], (label,want[-1][0])
        for start in sorted({i%MOD for i in starts}):
            configure(after,kind,slot,sibling,delay,boot,group)
            counts[label] += 1
            for (dt,mask),ref in zip(steps,want):
                got = advance(after,start+dt,keys,mask)
                counts['frames'] += 1
                if got!=ref:
                    failures.setdefault(label,(slot,delay,hex(start),dt,got[:3],ref[:3]))
                    break
        return want

    def starts(delay):
        return [0,100,MOD-1,MOD-8,MOD-delay,MOD-delay-1,MOD-delay+1,
                HALF-delay,HALF-delay-1,HALF-delay+1,HALF,HALF+25]

    for delay in (0,1,25,200,65535):
        times = sorted({0,max(0,delay-1),delay,delay+1})
        steps = [(dt,1) for dt in times]+[(delay+2,0),(delay+3,0)]
        trace = compare('hold',MT,delay,starts(delay),steps)
        for (dt,mask),result in zip(steps,trace):
            assert result[0]==([ledger(44,HOLD)] if mask and dt>=delay else [])
    # Every physical owner, including row boundaries and the last bit.
    for slot in KEYS:
        compare('all_keys',MT,25,(MOD-8,MOD-25),
                [(0,1),(1,1),(24,1),(25,1),(27,0),(28,0)],slot,boot=bool(slot%2))

    for boot in (False,True):
        offsets = starts(25)+[MOD-16,MOD-15,MOD-17,HALF-16]
        tap = compare('tap',MT,25,offsets,
                      [(0,1),(5,1),(6,0),(7,0),(15,0),(16,0),(17,0)],boot=boot)
        assert [r[0] for r in tap]==[[],[]]+[[ledger(44,TAP)]]*3+[[],[]]
        # A different ordinary key arriving before the hold threshold invokes
        # the native forced-Tap path at +724c rather than the release handler.
        for slot in (44,119):
            forced = compare('forced_tap',MT,25,offsets,
                [(0,1),(1,1),(6,3),(9,3),(10,1),(15,1),(16,1),(26,1),(30,0),(31,0)],
                slot,boot)
            assert sorted(forced[2][0])==sorted((ledger(slot,TAP),ledger(45,SIBLING)))
            assert forced[5][0]==[ledger(slot,TAP)] and not forced[6][0]
        compare('forced_hold',MT,25,offsets,
                [(0,1),(24,1),(25,3),(26,3),(27,2),(30,0)],boot=boot)
        compare('forced_release',MT,25,offsets,
                [(0,1),(6,3),(7,2),(8,0),(16,0),(17,0),(32,0)],boot=boot)
        compare('threshold_release',MT,25,offsets,
                [(0,1),(24,1),(25,0),(26,0)],boot=boot)
        compare('socd_with_mt',MT,25,offsets,
                [(0,5),(1,5),(24,5),(25,5),(26,13),(27,12),(28,0)],boot=boot,group=True)

    for release in (2,65534,65535,65536):
        steps = [(0,1),(1,1),(release,0),(release+1,0)]
        if release<65535:
            steps += [(release+2,1),(release+3,0)]
        toggle = compare('toggle',TOGGLE,25,starts(65535),steps)
        assert bool(toggle[2][0])==(release<65535)

    for delay in (1,25,65535):
        due = 2+delay
        trace = compare('end',END,delay,starts(due)+starts(due+11),
                        [(0,1),(1,1),(2,0),(due-1,0),(due,0),
                         (due+10,0),(due+11,0),(due+12,0),(due+13,0)])
        assert trace[4][0]==[ledger(44,HOLD)] and not trace[7][0]
    assert not failures, failures
    return dict(counts)


def pulse_branch(b):
    # The phase-two branch at +5ffa targets a compressed load at +5fde.
    # Replacing the preceding two compressed instructions with a single
    # 4-byte call would enter the middle of that call on the next frame.
    assert b.read(APP+0x5fde,2)==NATIVE[0x5fde:0x5fe0]
    assert b.read(APP+0x5ffa,4)==NATIVE[0x5ffa:0x5ffe]
    seen = []
    def visit(u,pc,*args):
        seen.append(pc-APP)
    hooks = [b.u.hook_add(uc.UC_HOOK_CODE,visit,begin=APP+off,end=APP+off)
             for off in (0x7134,0x724c,0x5ffa,0x5fde)]
    b.u.ctl_flush_tb()
    covered = 0
    try:
        for forced in (False,True):
            for start in (MOD-16,HALF-16):
                seen.clear()
                configure(b,MT,44,45,25,False)
                for dt,mask in ((0,1),(1,1),(6,3 if forced else 0),(7,3 if forced else 0),
                                (15,1 if forced else 0),(16,1 if forced else 0),(30,0)):
                    result = advance(b,start+dt,(44,45),mask)
                    assert (ledger(44,TAP) in result[0])==(6<=dt<16)
                    assert (ledger(45,SIBLING) in result[0])==bool(mask&2)
                    assert ledger(44,HOLD) not in result[0]
                    if 6<=dt<16:
                        assert b.get(key(44)+56,4)==HALF
                assert 0x7134 in seen and (0x724c in seen)==forced, seen
                assert (0x5ffa,0x5fde) in zip(seen,seen[1:]),seen
                covered += 1
    finally:
        for h in hooks:
            b.u.hook_del(h)
        b.u.ctl_flush_tb()
    return covered

def main():
    if not __debug__:
        raise SystemExit('Assertions required')
    pair,m = boards()
    cases = tests(pair)
    branch_cases = pulse_branch(pair[1])
    frames = cases.pop('frames')
    assert digest((ROOT/(NAME+'.candidate')).read_bytes()) == m['sha256']
    assert digest((ROOT/(NAME+'.elf')).read_bytes()) == m['elf_sha256']
    print(json.dumps(dict(
        sha256=m['sha256'], elf_sha256=m['elf_sha256'], reference_sha256=REF,
        hardware=False, unicorn=uc.__version__, cases=cases, traces=sum(cases.values()),
        frames=frames, zero_and_midpoint_pulses=branch_cases, owners=len(KEYS), wrap_bits=32,
        method='Linked native dispatch and HID composition with synthetic clock and latches. '
               'Compare translated traces to the frozen image away from rollover.',
        result='PASS'), sort_keys=True))


if __name__=='__main__':
    main()
