"""Exercise sensor selector and release cursor edits against physical and nonphysical records."""
import json, random
from pathlib import Path
from compare import APP, LATCH, CFG, KEYS, load, digest, key, cfg, reg, uc, HERE

assert __debug__
SP=0x99000
def R(name): return getattr(reg,'UC_RISCV_REG_'+name.upper())
def setreg(b,**vals):
    for name,val in vals.items():b.u.reg_write(R(name),val)
def g(b,r):return b.u.reg_read(R(r))
def go(b,start,stop):
    b.u.ctl_remove_cache(APP+stop-64,APP+stop+64)
    b.u.emu_start(APP+start,APP+stop,count=80)
    assert g(b,'PC')==APP+stop,(hex(start),hex(g(b,'PC')))
def trials(version):
    b,path,m=load(version)
    table=b.syms.get('sensor_offsets195',APP+0x1d5a0)
    baseline=version==4
    assert (table==APP+0x1d5a0)==baseline
    stride=2 if baseline else 1
    adc=0x824b4
    state=random.Random(195771)
    setreg(b,sp=SP)
    go(b,0x7e08,0x7e12)
    assert b.get(SP+28,4)==table
    b.set(SP+56,adc,4)
    for slot in range(64):b.set(adc+slot*2,30800+slot,2)
    reads=[]
    def capture(u,typ,address,size,value,user):
        if SP<=address<SP+128 or address>=APP:return
        reads.append((address,size))
    b.u.hook_add(uc.UC_HOOK_MEM_READ,capture)
    # Compare the native physical record load and conditional calibrated ADC
    # reads in order. Every absent slot also runs with a forged presence bit.
    results=[]
    for k in range(126):
        row,col=divmod(k,21)
        perf=0x870e4+10*k
        code=b.get(APP+0x1d5a0+2*k,2)
        index=32*(code>>12)+4*(code>>8&15)+(code&255)
        assert (k in KEYS)==(code!=65535)
        for present in (False,True):
            for limit in (0,1,4000,65535):
                b.set(key(k),state.getrandbits(32)&0xfffffffe | present,4)
                b.set(perf+2,limit,2)
                b.set(SP+24,table+stride*(k if baseline else row*21),4)
                b.set(SP+12,0xdeadbeef,4)
                setreg(b,s11=LATCH,s10=key(k),s8=perf,s4=cfg(k),s2=col,s1=row,s5=12345)
                valid=present and k in KEYS
                reads.clear()
                go(b,0x7e56,0x7eac if valid else 0x8ac8)
                expected=[(key(k),4)]
                if present:expected.append((perf+2,2))
                if valid:expected.append((adc+index*2,2))
                assert reads==expected,(version,k,present,reads,expected)
                assert b.get(SP+12,4)==(limit if present else 0xdeadbeef)
                assert g(b,'s10')==key(k) and g(b,'s4')==cfg(k) and g(b,'s8')==perf
                assert g(b,'s2')==col and g(b,'s1')==row and g(b,'sp')==SP
                if valid:
                    assert g(b,'a3')==30800+index and g(b,'a4')==adc+index*2 and g(b,'s5')==0
                results.append((reads.copy(),g(b,'a3') if valid else None))
        # Original full cursor loop, including all row transitions.
        for field,value in [(28,table+stride*row*21),(32,perf-10*col),(36,key(k-col)),(40,cfg(k-col))]:
            b.set(SP+field,value,4)
        setreg(b,s11=LATCH,s10=key(k),s8=perf,s4=cfg(k),s2=col,s1=row)
        go(b,0x8ac8,0x7e56 if k<125 else 0x8b08)
        if k<125:
            assert g(b,'s2')==(k+1)%21 and g(b,'s1')==(k+1)//21
            assert g(b,'s10')==key(k+1) and g(b,'s4')==cfg(k+1) and g(b,'s8')==perf+10
            assert b.get(SP+24,4)==table+stride*(k+1 if baseline else (k+1)//21*21)
        for mask in (0,1,4,5,0xffffffff,state.getrandbits(32)):
            b.set(key(k),mask,4)
            setreg(b,s11=LATCH,s10=key(k),s2=col,s1=row,a4=0x11223344)
            reads.clear()
            go(b,0x8a58,0x83f8)
            assert reads==[(key(k),4)] and b.get(key(k),4)==(mask&~4)
            assert g(b,'a2')==mask&~4 and g(b,'a4')==0x11223344
    assert m['sha256']==digest(path)
    return m['sha256'],results

orig,first=trials(4)
cand,second=trials(20)
assert first==second
data=dict(reference=orig,candidate=cand,hardware=False,script_sha256=digest(Path(__file__)),
          selector_cases=len(first),column_transitions=126,release_cases=126*6,
          physical_slots=64,invalid_slots=62,limit_values=[0,1,4000,65535],
          mismatch_count=0,emulator=uc.__version__)
print(json.dumps(data))
(HERE/'cursor.json').write_bytes((json.dumps(data,indent=2)+'\n').encode())
