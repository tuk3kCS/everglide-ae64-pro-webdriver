"""Linked XS117 deferred keymap/Main RGB persistence checks. Offline only.
SPDX-License-Identifier: MIT
"""
import json
import struct
import subprocess

import verify_lighting as l
import verify_boundary as v

BEFORE = '8c74014ed4d37e8c2b351cbeb7c630380d0ea00c'
BEFORE_SHA = '0c36486e1d242e67a3efa57da7d1236d8afa68416765b4835da217fe10d56937'
BEFORE_METADATA = 'f2273dd7573cb724d00321599f2b8b82791bac0e0c94404898a90ed33006a05d'
KEY_TIMER = 0x8dd9c
RGB_TIMER = l.DEADLINE
FLASH = 0x800a0000
MRG = 0x1d20


def original():
    def read(name):
        path = f'{BEFORE}:firmware/custom/v020/{name}'
        try:
            return subprocess.check_output(['git', 'show', path], cwd=l.D, stderr=subprocess.PIPE)
        except (FileNotFoundError, subprocess.CalledProcessError):
            # A source export may lack Git history. Require the pinned pair in that case.
            return (l.D/'graphify-out'/'phase2'/name).read_bytes()
    binary = read('AE64-Pro-v0.20.candidate')
    metadata = read('build-manifest.json').replace(b'\r\n', b'\n')
    assert v.digest(binary) == BEFORE_SHA and v.digest(metadata) == BEFORE_METADATA
    manifest = json.loads(metadata)
    assert manifest['sha256'] == BEFORE_SHA
    return binary, manifest['symbols']


def key_packets(p, rev):
    for layer in range(4):
        yield bytes((3, 4, layer, 2, 5+p, 4+p*4+layer+rev*16, 0)).ljust(64, b'\0')


def read_keys(t, p, rev):
    for q in key_packets(p, rev):
        r = t.request(bytes([3, 3]) + q[2:5])
        assert r[:7] == bytes([3, 3]) + q[2:7], (q[:7].hex(), r[:7].hex())


def keys(t, p, rev=0):
    for q in key_packets(p, rev):
        assert t.request(q) == q
    read_keys(t, p, rev)


def colors(t, p, strip=False):
    for q in l.frames(p+1, int(strip)):
        assert t.request(q) == q


def erases(t):
    return [(hex(a), n) for a, n in t.ops if n in (8192, 4096)]


def timers(t):
    return tuple(struct.unpack('<I', t.mem(addr,4))[0] for addr in (KEY_TIMER, RGB_TIMER))


def pos(p, row, col, layer):
    return l.keymap(p) - FLASH + 8 + 46*(21*row + col) + 2*layer


def seed_flash(app):
    data = bytearray(l.seeded(app))
    for p in range(4):
        start = l.keymap(p) - FLASH + MRG
        data[start:start+376] = l.mrg(p, 7+p, l.matrix(l.payload(10+p)))
        for layer in range(4):
            data[pos(p, 1, 1, layer)] = 30 + p*4 + layer
    return bytes(data)


def expected(seed, p, key_rev=0, main=True, strip=False, rgb_rev=0):
    data = bytearray(seed)
    if key_rev is not None:
        for q in key_packets(p, key_rev):
            start = pos(p, q[3], q[4], q[2])
            data[start:start+2] = q[5:7]
    if main:
        start = l.keymap(p) - FLASH + MRG
        data[start:start+376] = l.mrg(p, 8+p, l.matrix(l.payload(p+1+rgb_rev)))
    if strip:
        start = l.SHARED - FLASH + 0x400
        data[start:start+152] = l.payload(p+1, 1)
    return bytes(data)


def check(t, seed, p, erase_count, key_rev=0, main=True, strip=False, rgb_rev=0):
    # Verify the entire region, including legacy shared Main, unaffected profiles,
    # the remainder of active keymap and all neighboring trailer records.
    want = expected(seed, p, key_rev, main, strip, rgb_rev)
    got = t.flash()
    assert got == want, (p, [hex(i+FLASH) for i,(a,b) in enumerate(zip(got,want)) if a!=b][:12])
    assert t.ops.count((l.keymap(p),8192)) == erase_count, (p, erases(t))
    assert t.ops.count((l.SHARED,4096)) == int(strip), (p, erases(t))
    assert len(erases(t)) == erase_count + int(strip)
    if main:
        header = l.keymap(p) + MRG
        assert t.ops.index((header+16,360)) < t.ops.index((header,16))


def fresh(app, t, p, rev=0, rgb_rev=0):
    u = l.Fixture(*app, flash=t.flash(), profile=p)
    read_keys(u, p, rev)
    for j in range(4):
        assert u.request(bytes((3,3,j,1,1)))[5:7] == bytes((30+p*4+j,0))
    assert u.mem(l.MAIN,360) == l.matrix(l.payload(p+1+rgb_rev))
    assert not u.ops


class Device(l.Fixture):
    """Exercise the linked board wrapper and its native deferred scheduler together."""
    def __init__(self, app, seed, p):
        self.wrapper = app[1]['board_profile_deferred']
        assert app[1]['stock_profile_deferred'] == v.BASE+0xd9f2
        super().__init__(*app, flash=seed, profile=p)
        self.injections = 0

    def advance(self, ms):
        self.tick += ms
        self.call(self.wrapper)

    def late_rearm(self):
        def dirty(m, pc, size, _):
            if self.injections:
                return
            assert not any(n == 8192 for addr,n in self.ops)
            self.injections += 1
            self.write(l.FLAGS, int.from_bytes(self.mem(l.FLAGS,4),'little') | 4)
        pc = v.BASE + 0xda90  # Return from RGB before the keymap scheduler branch.
        self.cpu.hook_add(v.uc.UC_HOOK_CODE, dirty, begin=pc, end=pc)


def together(app, seed, p, before, strip, unchanged=False):
    t = Device(app, seed, p)
    keys(t,p)
    colors(t,p+9 if unchanged else p)
    if strip:
        colors(t,p,True)
    assert t.mem(l.FLAGS,1) == b'\x24'
    t.advance(0)
    assert timers(t) == (601,601)
    t.advance(500)
    assert not t.ops
    t.advance(1)
    assert timers(t) == (0,0)
    count = 2 if before and not unchanged else 1
    check(t,seed,p,count,main=not unchanged,strip=strip)
    fresh(app,t,p,rgb_rev=9 if unchanged else 0)
    ops = list(t.ops)
    t.advance(501)
    assert t.ops == ops
    return count


def staggered(app, seed, p, key_first, overdue):
    t = Device(app, seed, p)
    first, second = (keys, colors) if key_first else (colors, keys)
    first(t,p)
    t.advance(0)
    second(t,p)
    t.advance(100)
    assert timers(t) == ((601,701) if key_first else (701,601))
    t.advance(400)
    assert not t.ops
    if not overdue:
        # Test strict comparison with the second deadline exactly equal to now.
        t.advance(100)
        assert timers(t) == ((0,701) if key_first else (701,0))
        check(t,seed,p,1,main=not key_first)
    t.advance(702-t.tick)
    assert timers(t) == (0,0)
    check(t,seed,p,1 if overdue else 2)
    fresh(app,t,p)


def rearm(app, seed, p, mode):
    t = Device(app, seed, p)
    keys(t,p)
    colors(t,p)
    t.advance(0)
    t.advance(500)
    assert not t.ops
    if mode == 'late':
        t.late_rearm()
    elif mode == 'keys':
        keys(t,p,1)
    elif mode == 'rgb':
        colors(t,p+1)
    else:
        raise ValueError(mode)
    t.advance(1)
    assert t.injections == int(mode == 'late')
    assert timers(t) == ((0,1102) if mode == 'rgb' else (1102,0))
    key_rev, rgb_rev = int(mode == 'keys'), int(mode == 'rgb')
    check(t,seed,p,1,key_rev,main=mode!='rgb')
    ops = list(t.ops)
    t.advance(500)
    assert t.ops == ops
    t.advance(1)
    assert timers(t) == (0,0)
    check(t,seed,p,2,key_rev,rgb_rev=rgb_rev)
    fresh(app,t,p,key_rev,rgb_rev)


def switch(app, seed, p, strip):
    # Force the linked load hook mid-window. Retain the native keymap timer,
    # but require precisely the same destination bytes as a keymap-only control.
    slot = (p+1)%4
    def run(main):
        t = Device(app,seed,p)
        keys(t,p)
        if main:
            colors(t,p)
        if strip:
            colors(t,p,True)
        t.advance(0)
        t.load(slot)
        t.advance(501)
        assert timers(t) == (0,0)
        assert t.ops.count((l.keymap(slot),8192)) == 1
        assert t.ops.count((l.SHARED,4096)) == int(strip)
        assert len(erases(t)) == 1+int(strip)
        assert t.mem(l.MAIN,360) == l.matrix(l.payload(10+slot))
        return t.flash()
    image = run(True)
    assert image == run(False)
    baseline = expected(seed,p,key_rev=None,main=False,strip=strip)
    # Loading the destination increments its GPR2 runtime revision and CRC.
    pos = l.keymap(slot)-FLASH+0x1c0c
    assert image[:pos]+image[pos+8:] == baseline[:pos]+baseline[pos+8:]
    assert image[pos:pos+4] == struct.pack('<I',3)


def macro_guard(app, seed, p):
    # Schedule an independent macro deadline. Only the unrelated macro writer
    # is stubbed, so the linked scheduler must still decide ordering.
    t = Device(app,seed,p)
    t.stub(v.BASE+0xd232)
    keys(t,p)
    colors(t,p)
    t.write(l.FLAGS,0x26)
    t.advance(0)
    assert t.mem(0x8dda0,4) == struct.pack('<I',601)
    t.advance(501)
    assert t.mem(0x8dda0,4) == bytes(4)
    assert timers(t) == (0,0)
    check(t,seed,p,2)



def first_save(app, seed, p):
    # Fresh migration from a shared legacy Main, with an otherwise populated slot.
    start = l.keymap(p) - FLASH + MRG
    legacy = seed[:start] + b'\xff'*376 + seed[start+376:]
    t = Device(app,legacy,p)
    assert t.mem(l.MAIN,360) == l.LEGACY
    colors(t,p)
    keys(t,p)
    t.deferred()
    want = bytearray(expected(legacy,p,main=False))
    want[start:start+376] = l.mrg(p,1,l.matrix(l.payload(p+1)))
    assert t.flash() == bytes(want)
    assert erases(t) == [(hex(l.keymap(p)),8192)]
    fresh(app,t,p)


def rollover(app,seed):
    total=0
    for due in (0xfffffffe,0xffffffff,0,1,499,0x7fffffff,0x80000000,0x80000001):
        for with_macro in (False,True):
            p=total%4
            t=Device(app,seed,p)
            t.stub(v.BASE+0xd232)
            t.stub(v.BASE+0xd688)
            keys(t,p)
            colors(t,p)
            t.write(l.FLAGS,0x34 | (2 if with_macro else 0))
            t.tick=(due-500)&0xffffffff
            encoded=due or 0x80000000
            for elapsed in (0,1,499,500,501):
                t.tick=(due-500+elapsed)&0xffffffff
                t.advance(0)
                want=encoded if elapsed<=500 else 0
                assert timers(t)==(want,want)
                assert t.mem(0x8dd98,4)==struct.pack('<I',want)
                assert t.mem(0x8dda0,4)==struct.pack('<I',want if with_macro else 0)
                if elapsed<=500:assert not t.ops
            check(t,seed,p,2 if with_macro else 1)
            fresh(app,t,p)
            total+=1
    return total


def main():
    app = l.images()['candidate']
    old = original()
    seed = seed_flash(old)
    assert seed == seed_flash(app)
    before, after = [], []
    for p in range(4):
        for strip in (False,True):
            before.append(together(old,seed,p,True,strip))
            after.append(together(app,seed,p,False,strip))
            together(app,seed,p,False,strip,unchanged=True)
            switch(app,seed,p,strip)
        for key_first in (False,True):
            for overdue in (False,True):
                staggered(app,seed,p,key_first,overdue)
        for mode in ('keys','rgb','late'):
            rearm(app,seed,p,mode)
        macro_guard(app,seed,p)
        first_save(app,seed,p)
    result = {
        'sha256': v.digest(app[0]),
        'baseline_sha256': BEFORE_SHA,
        'baseline_commit': BEFORE,
        'hardware': False,
        'evidence': 'Linked RV32 board wrapper and native deferred scheduler. Synthetic RAM, time, flash, UID and USB. Macro writer stubbed in the macro timing check.',
        'profiles': 4,
        'rollover_cases':rollover(app,seed),
        'coincident_main_and_keymap': {
            'order': 'Profiles 0-3, each without strip then with strip',
            'prior_8192_byte_erases': before,
            'candidate_8192_byte_erases': after,
            'shared_4096_byte_erases_per_case': 'One if strip changed, zero otherwise',
            'early_saves_through_500_ticks': 0,
            'elapsed_ticks_at_save': 501,
            'full_region_compared_bytes': len(seed),
            'fresh_load': 'Main and all four keymap layers'
        },
        'candidate_cases_per_profile': {
            'coincident': 2,
            'unchanged_main': 2,
            'forced_load_with_and_without_strip': 2,
            'separate_deadlines_at_strict_equality': 2,
            'unequal_deadlines_both_overdue': 2,
            'rearm': ['keymap','Main','late keymap flag at +0xda90'],
            'separate_writes_when_macro_due': 1,
            'first_MRG1': 1
        },
        'switch_scope': 'Forced load cancels pending Main. The native keymap timer saves the destination once, matching the keymap-only control. GPR2 revision and CRC may change.',
        'result': 'PASS'
    }
    text = json.dumps(result,indent=2) + '\n'
    (v.HERE/'coalescing-results.json').write_bytes(text.encode())
    print(text, end='')


if __name__ == '__main__':
    main()
