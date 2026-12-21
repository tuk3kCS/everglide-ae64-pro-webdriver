"""Offline linked execution of the exact candidate and its published reference."""
import itertools
import json
import random
import struct
import sys

from build import BASE, D, OUTPUT, PARENT_SHA, build, sha

if not __debug__:
    raise RuntimeError('Tests require assertions')
sys.path.insert(0, str(BASE.parent / 'input'))
import verify_input as v
import verify_ordinary as ordinary

# Field addresses read from the SHA-pinned v0.19.4 DWARF. The variant has
# no changed addresses, section boundaries, or state. Allow a clean checkout
# to run the replay without requiring the untracked 0.19.4 ELF.
fields = {
    'keyboard_writes': 570608, 'keyboard_completions': 570624,
    'initialized': 570916, 'key_context': 570845, 'held_keys': 569768,
    'held_action': 569816, 'mapping': 568880, 'profile': 570843,
    'keyboard_rearm': 569760, 'provisional194': 570960, 'triple_output': 569808,
    'usb_enabled': 570913, 'fn_origin_keys': 569800, 'controller_suppression': 569752,
    'socd_pressed': 569776, 'socd_output': 569784, 'native_socd': 569792,
    'fn_origin': 570847, 'physical_frame_tick': 570572,
}
manifest = json.loads((BASE.parent/'build-manifest.json').read_bytes())
assert manifest['sha256'] == PARENT_SHA
if BASE.with_suffix('.elf').exists():
    elf = BASE.with_suffix('.elf')
    assert sha(elf.read_bytes()) == manifest['elf_sha256']
    _, dwarf = v.elf_layout(elf)
    assert all(dwarf[k] == x for k, x in fields.items())
candidate, patches = build()
assert candidate == OUTPUT.read_bytes()
assert sha(candidate) == json.loads((D/'build-manifest.json').read_bytes())['sha256']
ref = v.Board(BASE.read_bytes(), manifest['symbols'], fields)
b = v.Board(candidate, manifest['symbols'], fields)


def saved_triples():
    # Use the real enabled firmware to construct all three valid record
    # variants. Carry their bytes to the disabled firmware as a stored profile.
    total = denied = 0
    for anchor in range(64):
        keys = tuple(v.KEYS[(anchor+j) % 64] for j in range(3))
        normal = (4, 5, 6)
        for rule in range(4):
            b.reset()
            ref.reset()
            v.triple(ref, keys, (26, 7, 8), rule)
            for k, code in zip(keys, normal):
                b.set(v.cfg(k), code, 2)
                row = ref.read(v.cfg(k)+30,13)
                request = bytes([6, 2, *v.pos(k), 10]) + row
                before = b.read(v.CFG, 126*46)
                assert b.request(request)[4] == 255
                assert before == b.read(v.CFG, 126*46)
                denied += 1
                b.set(v.cfg(k)+17, 10)
                b.put(v.cfg(k)+30, row)
                assert b.request(bytes([6,1,*v.pos(k)]))[4:18] == request[4:18]
            unchanged = b.read(v.CFG, 126*46)
            assert b.call(0x641c) == b.call('input_rebuild') == 0
            for order in itertools.permutations(range(3)):
                mask = 0
                for bit in order+order[::-1]:
                    mask ^= 1 << bit
                    expect = [v.ledger(k, code) for i,(k,code) in enumerate(zip(keys,normal)) if mask >> i & 1]
                    assert sorted(b.tick(keys,mask)) == sorted(expect), (keys,mask,b.ledger(),expect)
                    assert not b.get(fields['triple_output'],8)
                    total += 1
            assert b.read(v.CFG,126*46) == unchanged
            for k in keys:
                assert b.request(bytes([6,2,*v.pos(k),0]))[4] == 0
                assert b.get(v.cfg(k)+17) == 0
    return dict(frames=total, rejected_group_writes=denied, dormant_slots_cleared=denied)


def pairs():
    # Keep the 0.19.4 strategies as the exact oracle, including Fn
    # remaps, both press orders, overlap, handoffs and releases.
    total = 0
    keys = (23,43,45)
    for layer in (1,2,3):
        for rule in range(4):
            for t in (ref,b):
                t.reset()
                for k,x in zip(keys,(5,6,0xf100+layer)):
                    t.put(v.cfg(k),struct.pack('<4H',x,18,19,20))
                v.pair(t,keys[:2],(26,4),rule)
            for mask in (0,1,3,2,0,2,3,1,0,1,5,5,5,4,4,0,0,2,6,6,2,2,0,0):
                expected = ref.tick(keys,mask)
                assert expected == b.tick(keys,mask), (rule,mask,expected,b.ledger())
                if mask == 1 and total % 24 == 1:
                    assert expected == [v.ledger(23,26)]
                assert ref.get(v.FN) == b.get(v.FN)
                assert ref.read(v.LATCH,126*72) == b.read(v.LATCH,126*72)
                total += 1
            assert not b.ledger()
    return total


def held_fn():
    keys = (23,43,45)
    for layer in (1,2,3):
        b.reset()
        ref.reset()
        v.triple(ref,(23,43,44))
        b.put(v.CFG,ref.read(v.CFG,126*46))
        b.put(v.cfg(23),struct.pack('<4H',5,18,19,20))
        b.set(v.cfg(45),0xf100+layer,2)
        for mask in (1,5,5,5):
            assert b.tick(keys,mask) == [v.ledger(23,5)]
        assert b.get(v.FN)==layer
        for mask in (4,4):
            assert not b.tick(keys,mask)
        for mask in (5,5,1,1):
            assert b.tick(keys,mask)==[v.ledger(23,17+layer)]
        assert not b.tick(keys,0)
    return 3


def ordinary_chords():
    rng = random.Random(1941)
    for t in (b,ref):
        t.reset()
        for k,code in ordinary.CODES.items():
            t.set(v.cfg(k),code,2)
    mask = 0
    for i in range(1536):
        mask ^= 1 << rng.randrange(64)
        assert ref.tick(v.KEYS,mask) == b.tick(v.KEYS,mask)
    assert not ref.tick(v.KEYS,0) and not b.tick(v.KEYS,0)
    return 1536


def dormant_adc():
    # Armed on the old firmware, then left alone during an upgrade. Compare
    # the raw ADC helper and full scheduling slice to ordinary ungrouped
    # v0.19.4, including early shortcuts and unqualified one-sample pulses.
    total = 0
    for t in (ref,b):
        t.u.mem_map(0,4096)
        t.put(0,t.read(v.APP+0x104a,4096))
    for mode in range(3):
        for i,k in enumerate(v.KEYS):
            for t in (ref,b):
                ordinary.adc_init(t,mode)
            keys = tuple(v.KEYS[(i+j)%64] for j in range(3))
            for j,a in enumerate(keys):
                x,y = keys[(j+1)%3],keys[(j+2)%3]
                b.set(v.cfg(a)+17,10)
                b.put(v.cfg(a)+30,struct.pack('<4B4HB',*v.pos(x),*v.pos(y),26,4,7,25,0))
            for frame,raw in enumerate([22500]*9+[26000]*24+[22500]+[26000]*32):
                for t in (ref,b):
                    ordinary.adc_sample(t,k,raw)
                    t.call(0x124-v.APP)
                    t.set(v.CLOCK,30500+frame*7,4)
                    v.schedule_step(t)
                assert b.ledger() == ref.ledger(), (mode,k,frame,b.ledger(),ref.ledger())
                assert b.read(v.key(k),72) == ref.read(v.key(k),72), (mode,k,frame)
                for field in ('held_keys','provisional194'):
                    assert b.get(fields[field],8) == ref.get(fields[field],8)
                if frame == 8:
                    assert b.ledger() == [v.ledger(k,ordinary.CODES[k])]
                if frame in (32,65):
                    assert not b.ledger()
                total += 1
    return total


def count():
    out = {}
    for name,t in (('v0194',ref),('non_socdv2',b)):
        v.calibrate(t,0)
        for _ in range(56):
            t.call(0x7d62)
        def pc(u,addr,size,unused):
            nonlocal n
            n += 1
        hook = t.u.hook_add(v.uc.UC_HOOK_CODE,pc)
        t.u.ctl_flush_tb()
        out[name] = {}
        for label,fn in (('idle_scan',0x7d62),('empty_dispatch','board_key_process_hook')):
            n = 0
            t.call(fn)
            out[name][label] = n
        t.u.hook_del(hook)
    assert all(out['non_socdv2'][k] < out['v0194'][k] for k in out['v0194'])
    return out


if __name__ == '__main__':
    report = dict(sha256=sha(candidate), hardware=False, unicorn=v.uc.__version__)
    # 01/02 reads four words through a ROM function table. In this test
    # the synthetic serial read simply returns the word index (c.jr ra).
    b.u.mem_map(0x2001f000,4096)
    b.set(0x2001ff0c,0x2001fe00,4)
    b.set(0x2001fe0c,0x2001fd00,4)
    b.set(0x2001fd00,0x8082,2)
    reply = b.request(bytes([1,2]))
    assert reply[8:12] == bytes((0,1,3,0)) and reply[48:57] == b'AE64' + bytes((1,0,19,4,1))
    report['triples'] = saved_triples()
    report['pair_frames'] = pairs()
    report['fn_layers'] = held_fn()
    report['ordinary_chords'] = ordinary_chords()
    report['instructions'] = count()
    report['scanner'] = v.scanner(b)
    report['adc'] = ordinary.adc_cases(b, True)
    report['preemption'] = ordinary.preemption(b)
    report['layers_and_edits'] = ordinary.layers_and_edits(b)
    report['profiles'] = ordinary.profiles(b)
    report['provisional'] = ordinary.provisional(b)
    report['controller_frames'] = ordinary.controller(b)
    report['transport'] = ordinary.usb_delay(b)
    report['sensor'] = ordinary.sensor_sequences(b)
    b, ref = [v.Board(data, manifest['symbols'], fields) for data in (candidate, BASE.read_bytes())]
    report['dormant_adc_frames'] = dormant_adc()
    assert sha(OUTPUT.read_bytes()) == report['sha256']
    (D/'verification.json').write_bytes((json.dumps(report, indent=2)+'\n').encode())
    print(json.dumps(report))
