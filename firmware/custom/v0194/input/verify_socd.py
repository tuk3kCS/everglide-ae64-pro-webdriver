"""v0.19.4 SOCD differential replay and instruction counts. Offline only."""
import hashlib
import itertools
import json
import random
import struct
from verify_input import (APP, HERE, KEYS, CFG, FN, LATCH, GROUP, Board, linked,
                          elf_layout, cfg, group, key, pos, reg, triple, uc, ledger)

D = HERE.parent
BASE = D.parent / 'v0191' / 'AE64-Pro-v0.19.1'
BIN = D / 'AE64-Pro-v0.19.4.candidate'
BASE_HASH = '9161ed8bb70e162a0f3c3fad7bb84f3bf26c03a80e7772eb7d865411b30fb41d'
BASE_ELF = 'ad08ab0878c9c90c185df22ef0497af4484a7d3f101005a6e0c57cf95b0002c5'
BUSY, DIRTY, OWNER, ENABLE = 0x8dd08, 0x805f0, 0x80670, 0x836cc
K = (23,43,45)

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def baseline():
    path = BASE.parent / (BASE.name + '.candidate')
    assert digest(path) == BASE_HASH and digest(path.with_suffix('.elf')) == BASE_ELF
    syms, fields = elf_layout(path.with_suffix('.elf'))
    # Hash-pinned reference, predates the extra +6e92 call.
    b = Board(path.read_bytes(), {}, fields)
    b.syms = syms
    return b

def state(b):
    return (b.ledger(), b.read(DIRTY, group(126)-DIRTY),
            b.read(LATCH, 126*72), b.read(CFG, 126*46),
            b.get(FN), b.get(ENABLE), b.get(BUSY), b.get(0x8de1c,4),
            *(b.read(b.fields[f],8) for f in ('held_keys','native_socd','socd_pressed',
              'socd_output','triple_output','controller_suppression','keyboard_rearm','fn_origin_keys')),
            b.read(b.fields['held_action'],128), b.read(b.fields['fn_origin'],64))

def same(boards,case):
    x,y = map(state, boards)
    for i,(a,b) in enumerate(zip(x,y)):
        assert a == b, (case, i, repr(a)[:120], repr(b)[:120])
    assert not x[6]
    return x[0]

def tick(boards,keys,mask,case):
    for b in boards:
        b.tick(keys,mask)
    return same(boards,case)

def single(b,ks=K,mode=0):
    a,c,d = ks
    p = struct.pack('<9B4HB',6,2,*pos(a),10,*pos(c),*pos(d),26,4,7,25,mode)
    assert b.request(p)[4:18] == p[4:18]

def presses(boards):
    orders = list(itertools.permutations(range(3)))
    count = 0
    for mirrors,mode in itertools.product((False,True),range(4)):
        for b in boards:
            b.reset()
            if mirrors: triple(b,rule=mode)
            else: single(b,mode=mode)
        for down,up in itertools.product(orders,repeat=2):
            held = []
            assert not tick(boards,K,0,count)
            for i in down+up:
                if i in held: held.remove(i)
                else: held.append(i)
                result = tick(boards,K,sum(1<<j for j in held),count)
                expected = []
                if held and (mode!=3 or len(held)==1):
                    winner = mode-1 if mode in (1,2) and mode-1 in held else held[-1]
                    expected = [ledger(K[winner],(26,4,7)[winner])]
                assert result == expected, (mirrors,mode,down,up,held,result,expected)
                count += 1
        for mask in (7,0,3,0,5,0,6,0)*8:
            result = tick(boards,K,mask,count)
            if not mask: assert not result
            count += 1
    return count

def populated(b,n):
    b.reset()
    for j in range(n):
        triple(b, KEYS[3*j:3*j+3], (4+3*j,5+3*j,6+3*j),j%4)
    assert sum(b.get(group(k)+13) for k in range(126)) == n
    b.tick([],0)

def dense(boards):
    rng = random.Random(192)
    count = 0
    for n in (1,4,21):
        for b in boards:
            populated(b,n)
            b.set(cfg(KEYS[-1]),85,2)
        keys = KEYS[:3*n]+KEYS[-1:]
        for frame in range(384):
            mask = rng.getrandbits(len(keys)) if frame%32!=31 else 0
            result = tick(boards,keys,mask,('dense',n,frame))
            assert len(result) <= n+1 and len(set(result)) == len(result)
            if not mask: assert not result
            count += 1
    return count

def changes(boards):
    for b in boards:
        b.u.mem_map(0x80060000,0x50000,uc.UC_PROT_READ)
        b.put(0x80060000,b'\xff'*0x50000)
    count = 0
    for mode,mask in itertools.product(range(4),range(1,8)):
        for b in boards:
            b.reset()
            triple(b,rule=mode)
            b.tick(K,0)
        tick(boards,K,mask,count)
        # Direct RAM edits exercise the scanner fallback independently of
        # the native post-command rebuild. Include timing and strategy.
        for address,value in [(cfg(23)+34,29),(cfg(23)+40,90),(cfg(23)+42,3-mode),
                              (cfg(23)+31,2),(cfg(23)+31,1),(key(43),0),(key(43),1),
                              (cfg(45)+17,6),(cfg(45)+17,10),(ENABLE,0),(ENABLE,1),
                              (FN,1),(FN,2),(FN,3),(FN,0)]:
            for b in boards: b.set(address,value)
            tick(boards,K,mask,(count,address,value))
            count += 1
        for k in K:
            for b in boards: b.request(bytes((6,2,*pos(k),0)))
            tick(boards,K,mask,('delete',k))
            count += 1
        assert not tick(boards,K,0,count)
        # Model profile image replacement using the linked reload with a
        # valid profile header in mapped read-only-by-convention flash.
        for b in boards:
            triple(b,rule=mode)
            b.tick(K,mask)
            b.call('board_keyboard_reset_hook')
            b.set(0x836c0,1)
            b.put(0x800b6000,struct.pack('<II',0x20250508,0x20260625)+bytes(5796))
            def storage(u,pc,*args):
                if pc==APP+0x15956:
                    src,n,dst=(u.reg_read(reg.UC_RISCV_REG_A0+i) for i in range(3))
                    assert (src,n,dst)==(0x800b6008,5796,CFG)
                    b.put(dst,b.read(src,n))
                u.reg_write(reg.UC_RISCV_REG_PC,u.reg_read(reg.UC_RISCV_REG_RA))
            hooks=[b.u.hook_add(uc.UC_HOOK_CODE,storage,begin=APP+o,end=APP+o)
                   for o in (0x15956,0x1969e)]
            b.call(0xd2ac)
            for hook in hooks: b.u.hook_del(hook)
            assert not b.get(cfg(23)+17)
        assert not tick(boards,K,0,('profile',count))
        count += 1
    return count

def invalid(boards):
    cases = [(cfg(k)+j,x) for k in K for j,x in
             [(30,6),(31,21),(32,255),(33,99),(35,240),(37,16),(39,128),(42,4)]]
    cases += [(group(k)+13,2) for k in range(126)]
    cases += [(cfg(k)+17,10) for k in range(126)]
    for i,(addr,value) in enumerate(cases):
        for b in boards:
            b.reset()
            triple(b)
            b.set(addr,value)
            b.put(OWNER,b'\xff'*126)
        tick(boards,K,0,i)
    for b in boards:
        b.reset()
        single(b)
        # Bypass the host writer rejection, simulating a malformed profile.
        b.set(cfg(24)+17,10)
        b.put(cfg(24)+30,struct.pack('<4B4HB',*pos(43),*pos(44),12,13,14,25,0))
    tick(boards,K,0,'overlap')
    assert boards[1].get(group(23)+13)==1 and not boards[1].get(group(24)+13)
    return len(cases)+1

def dirty_contract(boards):
    # Stop *before* the first dirty action, or after the empty row.
    # Compare all integer registers except ra (the saved link) and all
    # dirty bytes. Include nonphysical slots and noncanonical flags.
    count = 0
    for row,dirty in itertools.product(range(6),range(-1,21)):
        states = []
        for b in boards:
            b.reset()
            u = b.u
            for i in range(1,32): u.reg_write(reg.UC_RISCV_REG_X0+i,0xf1230000+i)
            k = row*21
            for r,v in [('S6',0),('S7',DIRTY+k),('S8',key(k)),('S11',cfg(k)),
                        ('A1',243),('A4',row+1),('A6',21)]:
                u.reg_write(getattr(reg,'UC_RISCV_REG_'+r),v)
            if dirty>=0: b.set(DIRTY+k+dirty,129)
            end = APP+(0x6e98 if dirty>=0 else 0x6f02)
            u.ctl_flush_tb()
            u.emu_start(APP+0x6e92,end,count=1000)
            assert u.reg_read(reg.UC_RISCV_REG_PC)==end
            states.append(([u.reg_read(reg.UC_RISCV_REG_X0+i) for i in range(2,32)],b.read(DIRTY,126)))
        assert states[0]==states[1],(row,dirty)
        count += 1
    return count

def busy_trace(b,case):
    b.reset()
    single(b)
    b.tick(K,0)
    assert b.tick(K,1)==[ledger(23,26)]
    assert b.call(0x63d2,*pos(23)) == 1
    assert b.call(0x63d2,*pos(24)) == 0
    b.set(BUSY,1)
    assert b.call(0x63d2,*pos(24)) == 1
    b.set(BUSY,0)
    events = []
    fired = False
    trigger,target,value = case
    def watch(u,access,addr,size,v,_):
        nonlocal fired
        if not (DIRTY<=addr<group(126) or CFG<=addr<cfg(126)
                or addr in (BUSY,FN,ENABLE) or LATCH<=addr<key(126)): return
        if addr==trigger and not fired:
            b.set(target,value)
            fired = True
        if OWNER<=addr<group(126) or CFG<=addr<cfg(126):
            assert b.get(BUSY)==1
        events.append((access,addr,size,v if access==uc.UC_MEM_WRITE else None))
    hook = b.u.hook_add(uc.UC_HOOK_MEM_READ|uc.UC_HOOK_MEM_WRITE,watch)
    b.u.ctl_flush_tb()
    active = b.call('input_rebuild')
    b.u.hook_del(hook)
    assert fired and not b.get(BUSY)
    values = [v for kind,a,_,v in events if a==BUSY and kind==uc.UC_MEM_WRITE]
    assert values in ([1,0],[1,1,0])
    b.call('board_key_process_hook')
    first = state(b)
    # The hypothetical write might follow the last read of its setting.
    # Verify the next validation and full release as well as this result.
    b.tick(K,1)
    second = state(b)
    assert not b.tick(K,0)
    assert not b.get(b.fields['triple_output'],8)
    return active,events,first,second,state(b)

def interrupted(boards):
    # Forced concurrent changes at matched data accesses, not claims
    # that WebHID actually runs inside the foreground validator.
    count = 0
    for trigger in (BUSY,OWNER,group(23)+13,group(24)+13,group(125)+13):
        for target,value in ((cfg(23)+17,0),(cfg(23)+34,33),(group(23)+13,2),(group(23)+13,0),
                              (cfg(23)+42,3),(0x824b4,199),(FN,1),(ENABLE,0)):
            case = (trigger,target,value)
            x,y = [busy_trace(b,case) for b in boards]
            assert x==y,case
            count+=1
    return count

def writer_boundaries(boards):
    # A host write runs after the foreground scan. Check every command
    # boundary separately, including partial mirror creation and deletion.
    def run(b):
        b.reset()
        seen = []
        active = False
        def observe(u,pc,*args):
            nonlocal active
            off = pc-APP
            if off==0xf816:
                assert not active
                active = True
            if off in (0xf834,0xf8ce):
                assert active
                # Inject a sensor publication while a type byte has already
                # changed but its advanced payload has yet to be copied.
                b.set(0x824b4,17200+len(seen),2)
                assert u.reg_read(reg.UC_RISCV_REG_A2)==(13 if off==0xf834 else 16)
            if off==0xf844:
                assert active
                active = False
            if off==0x7d62:
                assert not active
            seen.append(off)
        hooks = [b.u.hook_add(uc.UC_HOOK_CODE,observe,begin=APP+o,end=APP+o)
                 for o in (0xf816,0xf834,0xf8ce,0xf844,0x7d62)]
        b.u.ctl_flush_tb()
        states = []
        for i,k in enumerate(K):
            single(b,K[i:]+K[:i])
            b.tick(K,1)
            states.append(state(b))
        for k in K:
            b.request(bytes((6,2,*pos(k),0)))
            b.tick(K,1)
            states.append(state(b))
        assert not b.tick(K,0)
        assert seen==[0xf816,0xf834,0xf844]*3+[0xf816,0xf8ce,0xf844]*3,seen
        for h in hooks: b.u.hook_del(h)
        return states
    old,new = map(run,boards)
    assert old==new
    return len(old)

def dirty_dispatch(boards):
    for k in range(126):
        for b in boards:
            b.reset()
            b.set(DIRTY+k,1)
            b.call('board_key_process_hook')
            assert not b.get(DIRTY+k)
        same(boards,('dirty',k))
    return 126

def count_path(b,n,scenario,sampled):
    populated(b,n)
    if scenario=='transition': b.set(FN,1)
    if scenario=='held_edit':
        b.tick(KEYS[:3*n],(1<<(3*n))-1)
        b.set(cfg(KEYS[0])+34,73)
    if scenario=='fallback': b.set(cfg(KEYS[0])+42,4)
    if scenario=='held':
        for k in KEYS[:3*n]: b.put(key(k)+8,b'\x01\x01')
    if sampled: b.set(b.syms['sample192'],1)
    count = 0
    peak = 0
    def retire(u,pc,*args):
        nonlocal count,peak
        count += 1
        peak = max(peak,0x99000-u.reg_read(reg.UC_RISCV_REG_SP))
    hook = b.u.hook_add(uc.UC_HOOK_CODE,retire)
    b.u.ctl_flush_tb()
    result = b.call('input_rebuild')
    if 'stages192' in b.syms:
        sampled_builder = sampled and scenario not in ('fallback','held_edit')
        assert b.get(b.syms['stages192']+24*4,4)==int(sampled_builder)
    builder,depth,peak = count,peak,0
    b.call('board_key_process_hook')
    b.u.hook_del(hook)
    return dict(builder=builder,dispatcher=count-builder,builder_stack_bytes=depth,
                dispatcher_stack_bytes=peak),result,state(b)

def benchmark(boards):
    rows = []
    for n in (0,1,4,21):
        for scenario in (['stable'] if not n else ['stable','held','transition','fallback','held_edit']):
            row = dict(mirrored_groups=n,scenario=scenario)
            row['v0191'],*old = count_path(boards[0],n,scenario,False)
            row['v0194'],*new = count_path(boards[1],n,scenario,False)
            row['sampled'],*timed = count_path(boards[1],n,scenario,True)
            assert old==new==timed,(n,scenario)
            if scenario in ('fallback','held_edit'):
                for kind in ('v0194','sampled'):
                    assert row[kind]['builder_stack_bytes']<=row['v0191']['builder_stack_bytes']
            if scenario=='stable':
                for metric in ('builder','dispatcher'):
                    assert row['v0194'][metric]<row['v0191'][metric]
            rows.append(row)
    assert rows[0]['v0191']['builder']==1313
    return rows

def main():
    if not __debug__: raise SystemExit('Assertions required')
    candidate,h = linked()
    manifest = json.loads((D/'build-manifest.json').read_bytes())
    assert h==manifest['sha256'] and digest(BIN.with_suffix('.elf'))==manifest['elf_sha256']
    boards = baseline(),candidate
    result = dict(sha256=h,elf_sha256=manifest['elf_sha256'],baseline=BASE_HASH,
                  baseline_elf=BASE_ELF,unicorn=uc.__version__,hardware=False,
                  method='Linked RV32 entry through return, synthetic RAM, no physical USB or flash',
                  permutations_and_ties=presses(boards),random_frames=dense(boards),
                  edits_and_profile_loads=changes(boards),invalid_and_stale=invalid(boards),
                  dirty_dispatch=dirty_dispatch(boards),fault_injections=interrupted(boards),
                  writer_boundaries=writer_boundaries(boards),
                  instructions=benchmark(boards),dirty_row_register_checks=dirty_contract(boards))
    assert digest(BIN)==h and digest(BIN.with_suffix('.elf'))==manifest['elf_sha256']
    (HERE/'socd-verification.json').write_bytes((json.dumps(result,indent=2)+'\n').encode())
    print(json.dumps(result))

if __name__=='__main__': main()
