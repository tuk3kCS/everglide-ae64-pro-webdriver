"""Offline key and timing ABI checks through the exact native request handler."""
from pathlib import Path
import sys,hashlib,json,struct
D=Path(__file__).resolve().parent
sys.path.insert(0,str(D/'input'))
from verify_input import APP,KEYS,CFG,LATCH,FN,COUNT,LEDGER,REQ,RESP,uc,linked,bit,key,cfg,calibrate,schedule_step
from verify_ordinary import adc_sample
def main():
    b,h=linked()
    man=json.loads((D/'build-manifest.json').read_bytes())
    assert __debug__ and h==man['sha256']
    def cmd(op,id,version=1,length=1,status=0):
        q=bytes([16,op,version,0x45])+b'AGP1'+bytes([0,length,id])
        b.request(q)
        r=b.read(b.fields['reply'],64)
        assert r[:8]==q[:8] and bool(r[8])==bool(status),(q,r)
        size=0 if status else {0x40:54,0x41:32,0x3a:44,0x38:36}[op]
        assert r[9]==size and not any(r[10+size:])
        return r[10:10+size]
    def state():
        # Exclude request/reply, CPU stack and emulated vendor scratch.
        return [b.read(addr,n) for addr,n in ((LATCH,72*126),(CFG,46*126),(LEDGER,256),
            (COUNT,4),(0x812fc,40),(0x805f0,0xaf8),(0x836b4,28),(0x875d0,512),
            (0x824b4,128),(0x800b0000,65536))]+[b.read(b.fields[k],n) for k,n in (
            ('held_keys',8),('held_action',128),('native_socd',8),('socd_output',8),
            ('controller_suppression',8),('fn_origin',64),('keyboard_rearm',8))]
    snapshots=0
    for i,k in enumerate(KEYS):
        b.reset()
        r,c=key(k),cfg(k)
        usage=i+4
        b.set(c,usage,2)
        b.set(c+16,i%3)
        b.put(c+18,struct.pack('<4H',2000,1900,110,210))
        adc_sample(b,k,24500+i)
        b.set(r+10,24400+i,2);b.set(r+24,24700+i,2);b.set(r+26,2080+i,2)
        for o in (34,40,42,44):b.set(r+o,300+o,2)
        assert b.tick([k],1)==[(usage,i+1)]
        for mode in (0,3):
            b.set(0x8de20,0 if mode else 256,4)
            b.call(0x5c20)
            b.set(c,usage+1,2)
            before=state()
            p=cmd(0x40,i)
            assert state()==before
            assert p[:4]==bytes((1,i,*divmod(k,21)))
            assert p[7:12]==bytes([mode,1,1,i%3,0]),(i,p)
            assert struct.unpack_from('<9H',p,12)==(24400+i,24700+i,2080+i,2000,1900,110,210,usage+1,usage)
            assert p[30]&1 and p[33:35]==bytes((1,usage)) and p[53]==1
            assert struct.unpack_from('<H',p,36)[0]==24500+i
            assert p[38:40]==bytes([1,usage]),(i,p)
            assert struct.unpack_from('<4H',p,40)==(334,340,342,344)
            snapshots+=1
        assert b.tick([k],0)==[]
        b.call(0x5c20)
        off=cmd(0x40,i)
        assert off[38]==off[33]==off[30]==0
        snapshots+=1
    for op,limit in ((0x40,64),(0x41,11)):
        for i in range(limit,256):cmd(op,i,status=1)
        for v,n in ((0,1),(2,1),(1,0),(1,2),(1,255)):cmd(op,0,v,n,1)
    b.reset()
    b.set(COUNT,129,4)
    assert cmd(0x40,22)[33]==255
    b.set(COUNT,128,4)
    b.put(LEDGER,bytes([12,23])*128)
    assert cmd(0x40,22)[33:36]==bytes([128,12,12])
    for flags in (0x11,0x81,0x91):
        b.set(key(50),flags)
        assert cmd(0x40,22)[52]==flags
    for n,name in enumerate(('held_keys','native_socd','socd_pressed','socd_output','triple_output','fn_origin_keys','controller_suppression','keyboard_rearm')):
        b.set(b.fields[name],bit(50),8)
        assert int.from_bytes(cmd(0x40,22)[30:32],'little')==(2<<n)-1
        assert int.from_bytes(cmd(0x40,23)[30:32],'little')==0
    calibrate(b,1)
    now=0xfffffff0
    for delta in (0,32,65,48):
        now=(now+delta)&0xffffffff
        b.set(0xe6000000,now,4)
        schedule_step(b)
    assert struct.unpack('<8I',cmd(0x41,0))==(1,3,48,32,65,145,0,0)
    assert struct.unpack_from('<I',cmd(0x3a,0,length=0),4)[0]==1
    assert struct.unpack_from('<I',cmd(0x38,0,length=0),12)[0]==4
    assert struct.unpack_from('<I',cmd(0x41,5),4)[0]==1
    for page in range(11):assert cmd(0x41,page)[0]==1
    result=dict(sha256=h,elf_sha256=man['elf_sha256'],hardware=False,physical_keys=64,
        boot_nkro_and_release=snapshots,guard_cases=256-64+256-11+10,
        protected_ranges=True,ledger_overflow=True,isolated_flags=8,stage_pages=11,
        synthetic_wrapped_intervals=[32,65,48],delivered_usb=False)
    (D/'diagnostic-verification.json').write_bytes((json.dumps(result,indent=2)+'\n').encode())
    print(json.dumps(result))
if __name__=='__main__':main()
