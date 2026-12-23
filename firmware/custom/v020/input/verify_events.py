"""Differential replay of the linked SOCDv2 dispatcher against frozen 49038f3.
The sensor wave path also runs the native scheduler. No device access.
SPDX-License-Identifier: MIT
"""
from collections import Counter
import hashlib
import itertools
import json
import random
import struct
import subprocess

from verify_input import (APP, CFG, CLOCK, FN, HERE, KEYS, LATCH, Board, bit,
                          calibrate, cfg, elf_layout, group, key, ledger, owner,
                          pos, reg, sample, schedule_step, uc)

ROOT = HERE.parent
NAME = 'AE64-Pro-v0.20'
REF = '69c82b34ba0f4195fb1bae462c34d5e8a6f56cc0a0846691c2364d154c850748'
ELF = '0bd937a42b385bc754b5ef0cc5c7180264ee0c16bf3c2e6e3c18f90acfc15e45'
K = (23, 43, 45)
CODES = (26, 4, 7)
# DWARF addresses from the frozen ELF only. These permit a source checkout
# without its ignored graphify-out directory to replay the exact Git blob.
FIELDS = dict(mapping=0x8ae30, report=0x8b078, previous_suppression=0x8b190,
              controller_suppression=0x8b198, keyboard_rearm=0x8b1a0,
              held_keys=0x8b1a8, socd_pressed=0x8b1b0, socd_output=0x8b1b8,
              native_socd=0x8b1c0, fn_origin_keys=0x8b1c8, triple_output=0x8b1d0,
              held_action=0x8b1d8, socd_partner=0x8b258, key_context=0x8b5bd,
              fn_origin=0x8b5bf, usb_enabled=0x8b601, initialized=0x8b604,
              provisional194=0x8b630)
ENTRY = dict(mapping_changed=0x8004b8b2, input_rebuild=0x800443c2,
             board_keyboard_reset_hook=0x80040002, board_key_process_hook=0x80040084,
             compose_owned_report=0x8004ad38, gp_physical_config_empty=0x80045f2e)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def boards():
    d = ROOT/'graphify-out'/'baseline'
    path = d/(NAME+'.candidate')
    if path.exists():
        data = path.read_bytes()
        elf = path.with_suffix('.elf')
        assert digest(elf.read_bytes()) == ELF
        symbols, fields = elf_layout(elf)
        assert ENTRY.items() <= symbols.items() and FIELDS.items() <= fields.items()
    else:
        data = subprocess.check_output(['git','show',f'49038f3:firmware/custom/v020/{path.name}'], cwd=ROOT)
    assert digest(data) == REF
    # Do not apply the new build's patch list to the independently pinned image.
    old = Board(data, {}, FIELDS)
    old.syms = ENTRY
    m = json.loads((ROOT/'build-manifest.json').read_bytes())
    elf = ROOT/(NAME+'.elf')
    data = (ROOT/path.name).read_bytes()
    assert digest(data) == m['sha256'] and digest(elf.read_bytes()) == m['elf_sha256']
    symbols, fields = elf_layout(elf)
    new = Board(data, symbols, fields)
    return (old, new), m


def snapshot(b):
    result = dict(ledger=b.ledger(), runtime=b.read(0x805f0,group(126)-0x805f0),
                  records=b.read(LATCH,126*72), config=b.read(CFG,126*46),
                  layer=b.get(FN), enabled=b.get(0x836cc), busy=b.get(0x8dd08),
                  flags=b.get(0x8de1c,4), dirty=b.get(0x8dd09), report=b.read(0x812fc,26))
    for field in ('previous_suppression','controller_suppression','keyboard_rearm',
                  'held_keys','socd_pressed','socd_output','native_socd','fn_origin_keys',
                  'triple_output','provisional194','held_action','socd_partner','fn_origin','key_context'):
        n = {'held_action':128,'socd_partner':64,'fn_origin':64,'key_context':1}.get(field,8)
        result[field] = b.read(b.fields[field],n)
    return result


class Replay:
    def __init__(self, pair):
        self.boards = pair
        self.frames = Counter()
        self.transcript = hashlib.sha256()
        self.packets = 0

    def check(self, name):
        x,y = map(snapshot,self.boards)
        for k,a in x.items():
            b = y[k]
            if a != b:
                if isinstance(a,bytes):
                    index = next(i for i in range(len(a)) if a[i]!=b[i])
                    raise AssertionError((name,self.frames[name],k,index,a[index:index+8].hex(),b[index:index+8].hex()))
                raise AssertionError((name,self.frames[name],k,a,b))
        assert not x['busy']
        self.frames[name] += 1
        return x['ledger']

    def reset(self):
        for b in self.boards:
            b.reset()

    def packet(self, q):
        q = q.ljust(64,b'\0')
        a,b = (board.request(q) for board in self.boards)
        assert a == b and a[:4]==q[:4], (q.hex(),a.hex(),b.hex())
        self.packets += 1
        self.transcript.update(q+a)
        return a

    def group(self, mode, keys=K, actions=CODES, delay=25, mirrors=True):
        modes = ((0,0,0),(1,2,2),(2,1,2),(3,3,3))[mode]
        orders = ((0,1,2),(1,0,2),(2,1,0) if mode==2 else (2,0,1))
        for (i,j,k),rule in zip(orders,modes):
            q = struct.pack('<9B4HB',6,2,*pos(keys[i]),10,*pos(keys[j]),*pos(keys[k]),
                            actions[i],actions[j],actions[k],delay,rule)
            assert self.packet(q)[:18] == q
            assert self.packet(bytes((6,1,*pos(keys[i]))))[4:18] == q[4:]
            if not mirrors:
                break

    def tick(self, name, mask, keys=K, now=None, compose=False):
        for b in self.boards:
            if now is not None:
                b.set(CLOCK, now & 0xffffffff, 4)
            b.tick(keys, mask)
            if compose and b.get(0x8dd09):
                b.call('compose_owned_report')
                b.set(0x812fc,0)
        return self.check(name)


def edges(r):
    for mode,mirrored,alias in itertools.product(range(4),(False,True),(False,True)):
        r.reset()
        actions = (26,26,26) if alias else CODES
        r.group(mode,actions=actions,mirrors=mirrored)
        for b in r.boards:
            b.set(cfg(44),26,2)
        previous = []
        for mask in (*range(8),0,7,7,5,2,3,4,1,6,0,3,7,3,2,0):
            # Tied new edges enter in member order, ahead of prior survivors.
            members = [j for j in range(3) if mask>>j&1]
            previous = ([i for i in members if i not in previous] +
                        [i for i in previous if i in members])
            want = []
            if previous and (mode!=3 or len(previous)==1):
                i = mode-1 if mode in (1,2) and mode-1 in previous else previous[0]
                want = [ledger(K[i], actions[i])]
            got = r.tick('ties',mask,compose=True)
            assert got==want, (mode,mask,got,want)
        for mask in (8,9,11,15,12,8,0):
            result = r.tick('ordinary_alias',mask,keys=K+(44,),compose=True)
            assert (ledger(44,26) in result)==bool(mask&8)
        assert not result


def edits(r):
    for mode,mask in itertools.product(range(4),range(1,8)):
        r.reset()
        r.group(mode,mirrors=False)
        keys = K+(44,)
        r.tick('edits',mask,keys)
        for rule,actions,delay in ((mode,(9,10,11),25),(3-mode,(9,10,11),0),
                                   (3-mode,(9,10,11),65535)):
            r.group(rule,actions=actions,delay=delay,mirrors=False)
            r.tick('edits',mask,keys)
        r.group(mode,(23,43,44),mirrors=False)
        r.tick('edits',mask|8,keys)
        for b in r.boards:
            b.set(cfg(23)+34,55)  # bypass the command rebuild
        r.tick('edits',mask|8,keys)
        r.packet(bytes((6,2,*pos(23),0)))
        assert not r.tick('edits',0,keys)
        r.group(mode)
        r.tick('edits',mask,keys)
        for k in K:
            r.packet(bytes((6,2,*pos(k),0)))
            r.tick('mirror_removal',mask,keys)
        assert not r.tick('mirror_removal',0,keys)


def lifecycle(r):
    for mode,layer in itertools.product(range(4),range(1,4)):
        r.reset()
        for b in r.boards:
            for k in K:
                b.put(cfg(k),struct.pack('<4H',5,18,19,20))
            b.set(cfg(115),0xf100+layer,2)
        r.group(mode)
        for mask in (1,9,9,9,11,10,8,0,0,8,8,9,1,1,0,0):
            actual = r.tick('fn',mask,K+(115,))
            if mask==9:
                assert r.boards[0].get(FN)==layer
        assert not actual
        r.tick('reset',7)
        for b in r.boards:
            b.call('board_keyboard_reset_hook')
        assert not r.check('reset')
        for mask in (7,7,0,1,0):
            actual = r.tick('reset',mask)
        assert not actual


def timer(r):
    # SOCDv2 stores the extra16 setting. Exercise actual MT deadlines in
    # the neighboring timed dispatch pass, including native unsigned wrap.
    for mode,start in itertools.product(range(4),(100,0xffffffe6,0xfffffff8)):
        r.reset()
        r.group(mode)
        q = bytes((6,2,*pos(44),3))+struct.pack('<3H',21,22,25)
        assert r.packet(q)[:len(q)]==q
        for dt,mask in ((0,9),(1,9),(24,9),(25,9),(26,9),(31,11),(39,3),(42,0),(64,0)):
            got = r.tick('mt_wrap',mask,K+(44,),start+dt,True)
            if dt==0:
                if start==0xfffffff8:
                    # Existing unsigned native comparison fires early on wrap.
                    assert ledger(44,22) in got
                else:
                    assert r.boards[0].get(key(44)+56,4)==start+25
            if dt==25 and start==100:
                assert ledger(44,22) in got
        assert not got


def scanner(r):
    for mode in range(4):
        for b in r.boards:
            calibrate(b, mode%3)
            m = b.fields['mapping']
            b.call('gp_physical_config_empty',m)
            b.set(m+8,owner(43)-1)
            b.set(b.fields['usb_enabled'],1)
        r.group(mode)
        for i in range(182):
            for b in r.boards:
                if i in (0,90,100,128):
                    policy = 1 if i in (90,128) else 2
                    b.set(b.fields['mapping']+4,policy,4)
                    b.call('mapping_changed')
                    assert b.get(b.fields['controller_suppression'],8)==(bit(43) if policy==1 else 0)
                sample(b,23,23000 if 60<=i<146 else 26000)
                sample(b,43,23000 if 75<=i<106 or 115<=i<138 else 26000)
                sample(b,45,23000 if 117<=i<128 else 26000)
                b.set(CLOCK,30007+i*7,4)
                schedule_step(b)
            result = r.check('scanner_policy')
            if i in (97,103,134):
                assert ledger(43,4) not in result
            if i in (97,103,113,144):
                for b in r.boards:
                    assert bool(b.get(b.fields['keyboard_rearm'],8)&bit(43))==(i==103)
        assert not result


def install_profiles(b):
    b.u.mem_map(0x800a0000,65536,uc.UC_PROT_READ)
    b.put(0x800a0000,b'\xff'*65536)

    def read(u,pc,*args):
        if pc==APP+0x15956:
            a,n,dst = (u.reg_read(reg.UC_RISCV_REG_A0+i) for i in range(3))
            assert a==0x800b2008+0x4000*b.get(0x836c0) and n==5796 and dst==CFG
            b.put(dst,b.read(a,n))
        else:
            assert pc==APP+0x1969e  # logger only, never erase or program
        u.reg_write(reg.UC_RISCV_REG_PC,u.reg_read(reg.UC_RISCV_REG_RA))
    for off in (0x15956,0x1592a,0x15900,0x1969e):
        b.u.hook_add(uc.UC_HOOK_CODE,read,begin=APP+off,end=APP+off)


def profiles(r):
    for b in r.boards:
        install_profiles(b)
    for slot in range(4):
        r.reset()
        r.group(slot, actions=(30+slot,40+slot,50+slot))
        for b in r.boards:
            b.put(0x800b2000+0x4000*slot,struct.pack('<II',0x20250508,0x20260625)+b.read(CFG,5796))
    for slot in (0,1,2,3,0):
        for b in r.boards:
            b.call('board_keyboard_reset_hook')
            b.set(0x836c0,slot)
            b.call(0xd2ac)
            assert b.get(cfg(23)+34,2)==30+slot
        r.check('profile_load')
        for mask in (7,0,1,1,3,4,7):
            got = r.tick('profile_held',mask)
            if mask==1:
                assert got==[ledger(23,30+slot)]
    assert not r.tick('profile_held',0)


def configure(r,n):
    r.reset()
    for i in range(n):
        r.group(i%4, KEYS[3*i:3*i+3],(4+3*i,5+3*i,6+3*i))
    assert not r.tick('populate',0,KEYS)
    for b in r.boards:
        assert sum(b.get(group(j)+13) for j in range(126))==n


def dense(r):
    rng = random.Random(0x20)
    for n in (1,4,21):
        configure(r,n)
        keys = KEYS[:3*n]
        for i in range(256):
            mask = rng.getrandbits(len(keys)) if i%32!=31 else 0
            result = r.tick('dense',mask,keys,0xffffffc0+i,compose=True)
            assert len(result)<=n and len(set(result))==len(result)
            if not mask:
                assert not result


def measured(b,mask):
    count = visits = peak = 0
    def retire(u,pc,*_):
        nonlocal count,visits,peak
        count += 1
        if pc==APP+0x6fdc:
            visits += 1  # Three passes per native winner calculation.
        peak = max(peak,0x99000-u.reg_read(reg.UC_RISCV_REG_SP))
    hook = b.u.hook_add(uc.UC_HOOK_CODE,retire)
    b.u.ctl_flush_tb()
    try:
        b.tick(KEYS,mask)
    finally:
        b.u.hook_del(hook)
        b.u.ctl_flush_tb()
    assert visits%3==0
    return dict(instructions=count,arbitrations=visits//3,stack_bytes=peak)


def performance(r):
    rows = []
    for n in (0,1,4,21):
        configure(r,n)
        all_down = (1<<(3*n))-1
        for name,mask in [('idle',0),('press',all_down),('held',all_down),
                          ('one_edge',all_down^1),('release',0)]:
            if not n and name!='idle':
                break
            # Fully settle request/event bytes before counting steady work.
            if name in ('idle','held'):
                r.tick('prepare',mask,KEYS)
                r.tick('prepare',mask,KEYS)
            a,b = (measured(board,mask) for board in r.boards)
            r.check('measured')
            assert a['arbitrations']==n, (name,n,a)
            rows.append(dict(groups=n,scenario=name,baseline=a,candidate=b))
    return rows


def retained_mask(r):
    for mode,mask in itertools.product(range(4),range(1,8)):
        r.reset()
        r.group(mode)
        for k in K:
            initial = r.tick('retained',mask)
            for b in r.boards:
                b.set(key(k),b.get(key(k))|0x82)
            assert r.tick('retained',mask)==initial
            # A native lock change can suppress a logical member without
            # changing its +8 latch. Then remove that lock while still held.
            for flag in (16,0):
                for b in r.boards:
                    b.set(key(k),(b.get(key(k))&~16)|flag)
                r.tick('lock_change',mask)
        for enabled in (0,1):
            for b in r.boards:
                b.set(0x836cc,enabled)
            r.tick('enable_change',mask)
        assert not r.tick('retained',0)

def concurrent(r):
    # Independent native pairs and SOCDv2 groups may emit the same usages.
    # Ensure the two ownership tables survive separate releases and edits.
    for mode,rule in itertools.product(range(4),repeat=2):
        r.reset()
        r.group(mode)
        for a,b,x,y in ((24,25,26,4),(25,24,4,26)):
            q = struct.pack('<7B3HB',6,2,*pos(a),6,*pos(b),x,y,0,rule)
            assert r.packet(q)[:14]==q
            assert r.packet(bytes((6,1,*pos(a))))[4:14]==q[4:]
        for mask in (0,9,9,11,27,31,19,17,16,24,8,0,0):
            actual = r.tick('pair_and_triple',mask,K+(24,25),compose=True)
        assert not actual, (mode,rule,actual)

def reports(r):
    # Check the native report bytes a consumer would receive. This comparison
    # ends before queueing; it does not assert actual host delivery.
    for mode,boot in itertools.product(range(4),(False,True)):
        r.reset()
        r.group(mode)
        for b in r.boards:
            b.set(0x8de20,0x100 if boot else 0,4)
            b.set(cfg(44),26,2)
        name = 'boot' if boot else 'nkro'
        for mask in (1,1,9,9,11,15,15,8,0,7,6,2,0):
            actual = r.tick(name,mask,K+(44,),compose=True)
            usages = list(dict.fromkeys(code for code,_ in actual))
            for b in r.boards:
                if boot:
                    assert b.read(0x812fd,8)==bytes((0,0,*usages)).ljust(8,b'\0')
                else:
                    bits = sum(1<<(u-4) for u in usages)
                    assert b.read(0x81305,17)==bytes([1])+bits.to_bytes(16,'little')
            if mask&8:
                assert 26 in usages
            if not mask:
                assert not usages


def main():
    if not __debug__:
        raise SystemExit('Run with Python assertions enabled')
    pair,m = boards()
    r = Replay(pair)
    for test in (edges, edits, lifecycle, timer, retained_mask, concurrent, scanner, profiles, dense):
        test(r)
    rows = performance(r)
    reports(r)
    assert sum(r.frames.values())==3506 and r.packets==1516
    assert r.transcript.hexdigest()=='54bdc4ee219f56cfe4a25f2efd5709c39502c9e8c7a0edd6701e8770649a38c7'
    for row in rows:
        n, name = row['groups'], row['scenario']
        old, new = row['baseline'], row['candidate']
        expected = 0 if name in ('idle','held') else 1 if name=='one_edge' else n
        assert new['arbitrations'] == expected, row
        if n:
            assert new['instructions'] < old['instructions'], row
        else:
            assert new['instructions'] <= old['instructions'], row
    assert digest((ROOT/(NAME+'.candidate')).read_bytes())==m['sha256']
    assert digest((ROOT/(NAME+'.elf')).read_bytes())==m['elf_sha256']
    print(json.dumps(dict(
        sha256=m['sha256'], elf_sha256=m['elf_sha256'], reference_sha256=REF,
        hardware=False, unicorn=uc.__version__, compared_states=sum(r.frames.values()),
        cases=dict(r.frames), oem_packets=r.packets, transcript_sha256=r.transcript.hexdigest(),
        scope='Linked RV32. Synthetic keys, clock and sensor data. Profile reads and log sink stubbed.',
        timer_note='Native MT Hold still fires early when an unsigned deadline wraps.',
        metrics='Dynamic instructions for input_rebuild plus board_key_process_hook. No physical cycle measurements.',
        instructions=rows), sort_keys=True))


if __name__=='__main__':
    main()
