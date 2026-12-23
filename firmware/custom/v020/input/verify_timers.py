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
        compare('threshold_held',MT,25,offsets,
                [(0,1),(24,1),(25,1),(26,0)],boot=boot)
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

def threshold_cases(pair):
    """First eligible Hold scan is also release. Native down/up used to cancel."""
    before,b = pair
    totals = Counter()

    def visible(report,boot,usage):
        if boot:
            assert not report[0]&2
            return usage in report[3:9]
        bit = usage-4
        return bool(report[10+bit//8] & (1<<(bit%8)))

    for boot in (False,True):
        configure(before,MT,44,45,25,boot)
        for dt,mask in ((0,1),(24,1),(25,0),(35,0)):
            result = advance(before,START+dt,(44,45),mask)
            assert not result[0] and not visible(result[3],boot,HOLD)
        totals['missing_before'] += 1

    seen = []
    def visit(u,pc,*args):
        seen.append(pc-APP)
    hooks = [b.u.hook_add(uc.UC_HOOK_CODE,visit,begin=APP+off,end=APP+off)
             for off in (0x5f96,0x72b6,0x5fae)]
    b.u.ctl_flush_tb()
    def check(slot,boot,start,release,forced=False,repress=False):
        sibling = 45 if slot!=45 else 44
        configure(b,MT,slot,sibling,25,boot)
        seen.clear()
        active = 2 if forced else 0
        steps = [(0,1),(24,1),(release,active),(release+1,active)]
        if repress:
            steps.extend([(release+2,1),(release+3,0),(release+10,0),
                          (release+13,0),(release+14,0)])
        else:
            steps.extend([(release+3,0),(release+9,0),(release+10,0),(release+11,0)])
        for dt,mask in steps:
            held, phase, dirty, report, *_ = advance(b,start+dt,(slot,sibling),mask)
            totals['frames'] += 1
            hold = release<=dt<release+(2 if repress else 10)
            tap = repress and release+3<=dt<release+13
            expected = []
            if hold:
                expected.append(ledger(slot,HOLD))
            if tap:
                expected.append(ledger(slot,TAP))
            if mask&2:
                expected.append(ledger(sibling,SIBLING))
            assert sorted(held)==sorted(expected), (slot,start,dt,held,expected,seen)
            assert visible(report,boot,HOLD)==hold, (dt,report.hex(),seen)
            assert visible(report,boot,TAP)==tap
            if dt in (release,release+(2 if repress else 10)):
                assert report[0] & (1 if boot else 2)
            if hold:
                assert phase==3 and b.get(key(slot)+56,4)==((start+release+10)%MOD or HALF)
            if dt==release+1 and forced:
                assert visible(report,boot,SIBLING)
        assert not phase and not b.get(key(slot)+56,4) and not b.get(key(slot))&128
        assert not visible(report,boot,SIBLING)
        assert seen==([0x72b6 if forced else 0x5f96]+([] if repress else [0x5fae])), seen
        totals['repress' if repress else 'forced' if forced else 'direct'] += 1

    try:
        for boot in (False,True):
            for release in (25,31):
                for start in (START,MOD-25,HALF-25,MOD-release-10,HALF-release-10,MOD-2):
                    check(44,boot,start,release)
                    check(44,boot,start,release,forced=True)
                    check(44,boot,start,release,repress=True)
            for slot in KEYS:
                check(slot,boot,MOD-35,25)
    finally:
        for h in hooks:
            b.u.hook_del(h)
        b.u.ctl_flush_tb()
    # Re-press while a normal Tap pulse is pending. Factory phase 2 used
    # to merge the two taps, or swallow an entire second held action.
    for boot in (False,True):
        for start in (START,MOD-15,HALF-15,MOD-32,HALF-32):
            for long_press in (False,True):
                configure(b,MT,44,45,25,boot)
                steps = [(0,1,None),(5,0,TAP),(6,0,TAP),(7,1,None)]
                if long_press:
                    steps.extend([(8,1,None),(31,1,None),(32,1,HOLD),(33,0,None)])
                else:
                    steps.extend([(8,0,TAP),(15,0,TAP),(17,0,TAP),(18,0,None)])
                for dt,mask,code in steps:
                    out = advance(b,start+dt,(44,45),mask)
                    assert out[0]==([ledger(44,code)] if code else []), (dt,code,out[0])
                    for usage in (TAP,HOLD):
                        assert visible(out[3],boot,usage)==(code==usage)
                    totals['frames'] += 1
                totals['tap_then_hold' if long_press else 'double_tap'] += 1

            configure(b,MT,44,45,25,boot)
            for dt,mask in ((0,1),(24,1),(25,0)):
                out = advance(b,start+dt,(44,45),mask)
                totals['frames'] += 1
            assert out[0]==[ledger(44,HOLD)] and visible(out[3],boot,HOLD)
            b.call('board_keyboard_reset_hook')
            assert not b.ledger()
            # The managed USB reset is outside this emulator. Explicitly
            # compose fresh state rather than interpreting stale scratch.
            b.call('compose_owned_report')
            assert not visible(b.read(REPORT,26),boot,HOLD)
            b.set(REPORT,0)
            for dt in (26,34,35,36):
                out = advance(b,start+dt,(44,45),0)
                assert not out[0] and not visible(out[3],boot,HOLD)
                totals['frames'] += 1
            assert not out[1] and not b.get(key(44)+56,4)
            totals['reset'] += 1
    return dict(totals)


def socd_pulses(b):
    # A SOCD winner change inside a pending Mod-Tap pulse must leave the
    # Hold active, then only the surviving SOCD direction after expiry.
    frames = 0
    for boot in (True,False):
        for start in (START,MOD-35,HALF-35):
            configure(b,MT,44,24,25,boot,True)
            for dt,mask in ((0,5),(24,5),(25,4),(26,4),(30,12),
                            (34,8),(35,8),(36,8),(37,0)):
                out = advance(b,start+dt,(44,24,23,43),mask)
                expected = [ledger(23,26)] if dt<30 else [ledger(43,4)] if mask else []
                if 25<=dt<35:
                    expected.append(ledger(44,HOLD))
                assert sorted(out[0])==sorted(expected)
                usages = {x for x,_ in expected}
                if boot:
                    assert set(out[3][3:9])-{0}==usages
                else:
                    assert int.from_bytes(out[3][10:26],'little')==sum(1<<(x-4) for x in usages)
                frames += 1
    return frames


def main():
    if not __debug__:
        raise SystemExit('Assertions required')
    pair,m = boards()
    cases = tests(pair)
    branch_cases = pulse_branch(pair[1])
    threshold = threshold_cases(pair)
    socd_frames = socd_pulses(pair[1])
    frames = cases.pop('frames')
    assert digest((ROOT/(NAME+'.candidate')).read_bytes()) == m['sha256']
    assert digest((ROOT/(NAME+'.elf')).read_bytes()) == m['elf_sha256']
    print(json.dumps(dict(
        sha256=m['sha256'], elf_sha256=m['elf_sha256'], reference_sha256=REF,
        hardware=False, unicorn=uc.__version__, cases=cases, traces=sum(cases.values()),
        threshold=threshold, socd_pulse_frames=socd_frames,
        frames=frames, zero_and_midpoint_pulses=branch_cases, owners=len(KEYS), wrap_bits=32,
        method='Linked native dispatch and HID composition with synthetic clock and latches. '
               'Compare translated traces to the frozen image away from rollover.',
        result='PASS'), sort_keys=True))


if __name__=='__main__':
    main()
