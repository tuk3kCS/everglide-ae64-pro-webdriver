"""Execute both startup observations, vendor requests and proof writes on the linked RV32 image.
Models the ADC, UID and flash hardware. Never opens a real device. SPDX-License-Identifier: MIT
"""
from pathlib import Path
import json, sys, struct
from supervised.verify_recovery import Boot, APP, PAIR, PERF, UID, record, state_layout
D=Path(__file__).resolve().parent
sys.path.insert(0,str(D/'led'))
import verify_led as led

digest=led.bind(led.DEFAULT)
image=led.DEFAULT.with_suffix('.candidate').read_bytes()
state,cycle=state_layout(led.sym,led.DEFAULT)
BASE=0x800b2000
REST=(51900,51011)
BOTTOM=(25333,25807)
counts=dict(boots=0,reads=0,approved_writes=0,rejections=0)

def configured(pref=2):
    blob=bytearray(b'\xff'*8192)
    blob[0x1d10:0x1d20]=record(struct.pack('<IHHHBB',25,28000,48000,500,0xc1,0))
    blob[0x1bc0:0x1bec]=record(struct.pack('<I12s8HBBHI',0x32524341,UID,
        0,0,0,0,0,0,28000,48000,pref,1,0,25))
    return bytes(blob)

class Session(led.Board):
    def __init__(self,flash,depth=REST,bottoms=BOTTOM,tear=False):
        self.boot=t=Boot(image,led.sym,depth=depth,keymap=flash,bottoms=bottoms)
        self.m=t.m
        self.resp=[]
        self.log=[]
        counts['boots']+=1
        def erase(a,n,_):
            assert a==BASE and n==8192
            self.m.mem_write(a,b'\xff'*n)
            self.log.append((a,n))
        def program(a,n,src):
            assert BASE<=a<a+n<=BASE+8192 and bytes(self.m.mem_read(a,n))==b'\xff'*n
            self.log.append((a,n))
            if tear and a==BASE+0x1bc0:n-=4
            self.m.mem_write(a,bytes(self.m.mem_read(src,n)))
        self.platform(APP+0x15900,erase)
        self.platform(APP+0x1592a,program)
        self.start_usb()
        for i,v in zip(PAIR,REST):self.raw(i,v)
        assert not self.log
    def raw(self,i,v):
        self.put(0x836d0+72*i+24,v,2)
    def flash(self):
        return bytes(self.m.mem_read(BASE,8192))
    def get_status(self):
        counts['reads']+=1
        before=len(self.log)
        r=self.request(b'\x10\x3f\x01\x34AGP1\x00\x00')
        assert len(self.log)==before and r[8:11]==bytes([0,24,2])
        return r
    def check(self,stage,pending,route=1,rearm=0):
        r=self.get_status()
        assert (r[28],r[30],r[27],r[11])==(stage,pending,route,rearm), r.hex()
        assert r[27]==self.boot.selector
        return self
    def command(self,op,*,reject=False,revision=None,p=None,pref=None,tear=False):
        r=self.get_status()
        rev,=struct.unpack_from('<I',r,18)
        body=bytearray(r[18:22]+r[12:18]+bytes((r[26] if pref is None else pref,op)))
        if revision is not None:struct.pack_into('<I',body,0,revision)
        if p is not None:struct.pack_into('<H',body,4,p)
        before=len(self.log)
        ack=self.request(b'\x10\x3f\x01\x35AGP1\x00\x0c'+body)
        if reject:
            assert ack[8] and len(self.log)==before,(op,ack.hex(),self.log)
            counts['rejections']+=1
        else:
            assert ack[8]==(8 if tear else 0),(op,r.hex(),ack.hex(),self.log)
            assert self.log[before]==(BASE,8192) and self.log[-1]==(BASE+0x1bc0,44)
            if not tear:
                fresh=self.get_status()
                assert fresh[10:]==ack[10:] and int.from_bytes(ack[18:22],'little')==rev+1
                counts['approved_writes']+=1
        return self

def roundtrip():
    import subprocess
    b=Session(bytes([255])*8192)
    requests=0
    with subprocess.Popen(['node',D/'setup.cjs'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as proc:
        for line in proc.stdout:
            cmd=line.strip()
            if cmd in ('rest','mixed','held','recalibrated'):
                b=Session(b.flash(),{'held':BOTTOM,'mixed':(BOTTOM[0],REST[1])}.get(cmd,REST),
                          (24000,BOTTOM[1]) if cmd=='recalibrated' else BOTTOM)
                answer='00'
            else:
                data=bytes.fromhex(cmd)
                assert data[:2]==bytes([16,63]) and len(data)<=64
                answer=b.request(data).hex()
                requests+=1
            print(answer,file=proc.stdin,flush=True)
        assert proc.wait()==0 and requests>=20
    return requests

def run():
    for pref in (1,2):
        initial=configured(pref)
        first=Session(initial).check(1,1)
        first.command(4,reject=True).command(5,reject=True).command(2,reject=True)
        first.command(1,revision=24,reject=True).command(1,p=27999,reject=True)
        first.command(1,pref=3-pref,reject=True)
        for addr in (cycle['pending'],0x8de20):
            first.put(addr,1,1)
            first.command(1,reject=True)
            first.put(addr,0,1)
        for slot in (1,2,3):
            for a in [state['profile'],0x836c0]:first.put(a,slot,1)
            first.command(1,reject=True)
        for a in [state['profile'],0x836c0]:first.put(a,0,1)
        for key in PAIR:
            for value in (0,65535):
                first.raw(key,value)
                first.command(1,reject=True)
            first.raw(key,52000)
        first.check(1,1).command(1).check(2,0)
        first.command(1,reject=True).command(2,reject=True).command(4,reject=True)
        mid=first.flash()
        for depth in [REST,(25333,51000),(52000,25807),(37000,37000)]:
            Session(mid,depth).check(2,0).command(2,reject=True)
        held=Session(mid,BOTTOM).check(2,2)
        held.command(1,reject=True).command(2).check(3,0)
        held.command(2,reject=True)
        verified=held.flash()
        Session(verified).check(3,0,pref)
        Session(verified,BOTTOM).check(3,0)
        Session(verified,(REST[0],BOTTOM[1])).check(3,0)
        # Invalidated calibrations need an explicit SET rewrite and a new startup.
        stale=Session(verified,bottoms=(24000,25807)).check(1,0,1,1)
        stale.command(1,reject=True).command(3).check(1,0)
        Session(stale.flash(),bottoms=(24000,25807)).check(1,1)
        edit=Session(initial).command(0,p=27999).check(1,0)
        edit.command(1,reject=True)
        Session(edit.flash()).check(1,1)
        for source,depth,op in [(initial,REST,1),(mid,BOTTOM,2)]:
            torn=Session(source,depth,tear=True).command(op,tear=True)
            Session(torn.flash()).check(1,0)
            for addr in [BASE+0x1bc0,BASE+0x1d10,PERF+10*21+6,PERF+10*111+8]:
                t=Session(source,depth).check(op,op)
                old=t.get(addr,1)
                t.put(addr,old^1,1)
                assert not t.get_status()[30]
                t.put(addr,old,1)
                assert not t.get_status()[30]
                t.command(op,reject=True)
    print(json.dumps(dict(sha256=digest,physical=False,driver_requests=roundtrip(),**counts)))
if __name__=='__main__':run()
