"""Linked XS117 v0.18 vs stock v0.1.3.0 RV32 differential replay.
Python 3 + unicorn 2.1.4. Entirely offline. No USB or hardware operations.
"""
from pathlib import Path
import itertools, json, math, random, struct, zlib
import unicorn as uc
from unicorn import riscv_const as reg
from build import BASE, OUT, SHA, HERE, sha
from input_patch import patches, substitutions

APP, STOP, REQ, RESP = 0x80020000, 0x70000000, 0x81c74, 0x81c34
CLOCK, CFG, LATCH, GROUP = 0x8de40, 0x85a40, 0x836d0, 0x806f0
NATIVE=BASE.read_bytes()
TARGET=OUT.read_bytes()
MAN=json.loads((HERE/'build-manifest.json').read_bytes())
assert sha(NATIVE)==SHA==MAN['base_sha256']
assert sha(TARGET)==MAN['sha256'] and zlib.crc32(TARGET[4096:])==struct.unpack_from('<I',TARGET,16)[0]
for off,expected,symbol,rd in patches():
    w=struct.unpack_from('<I',TARGET,off)[0]
    delta=((w>>31)<<20)|((w>>12&255)<<12)|((w>>20&1)<<11)|((w>>21&1023)<<1)
    assert NATIVE[off:off+4].hex()==expected and (w&4095)==(111|(rd<<7))
    assert delta<1<<20 and APP+off+delta==int(MAN['symbols'][symbol],16)
for off,pre,post,_ in substitutions():
    assert NATIVE[off:off+4].hex()==pre and TARGET[off:off+4].hex()==post

def pos(k):return divmod(k,21)
def cfg(k):return CFG+46*k
def key(k):return LATCH+72*k
def group(k):return GROUP+20*k
def triple(keys=(64,65,66),codes=(4,5,6),rule=0,extra=0):
    a,b,c=keys
    return struct.pack('<9B4HB',6,2,*pos(a),10,*pos(b),*pos(c),*codes,extra,rule)
def rt(k=44,mode=1,press=180,release=220):
    return struct.pack('<5B7H',4,2,*pos(k),mode,2000,1700,2000,press,release,150,150)

class Board:
    def __init__(self,data):
        u=self.u=uc.Uc(uc.UC_ARCH_RISCV,uc.UC_MODE_RISCV32)
        for a,n in ((APP,0x40000),(0x80000,0x20000),(STOP,4096),(0x800b0000,65536)):
            u.mem_map(a,n)
        self.put=u.mem_write
        self.put(APP,data)
        self.put(0x800b0000,b'\xff'*65536)
        self.new=data is TARGET
        self.sels=struct.unpack_from('<126H',data,0x1d5a0)
        self.replies=[]
        def capture(u,pc,*args):
            self.replies.append(self.read(u.reg_read(reg.UC_RISCV_REG_A0),64))
            u.reg_write(reg.UC_RISCV_REG_PC,u.reg_read(reg.UC_RISCV_REG_RA))
        u.hook_add(uc.UC_HOOK_CODE,capture,begin=APP+0x101e8,end=APP+0x101e8)
        self.reset()
    def read(self,a,n):return bytes(self.u.mem_read(a,n))
    def get(self,a,n=1):return int.from_bytes(self.read(a,n),'little')
    def set(self,a,x,n=1):self.put(a,x.to_bytes(n,'little'))
    def reset(self):
        self.put(0x80000,bytes(0x19c00))
        for k,sel in enumerate(self.sels):
            if sel!=65535:self.set(key(k),1)
        self.set(0x836cc,1)
    def call(self,entry,*args):
        u=self.u
        for r,v in [(reg.UC_RISCV_REG_GP,0x80b00),(reg.UC_RISCV_REG_SP,0x99000),
                    (reg.UC_RISCV_REG_MSTATUS,8),(reg.UC_RISCV_REG_RA,STOP)]:
            u.reg_write(r,v)
        for i,v in enumerate(args):u.reg_write(reg.UC_RISCV_REG_A0+i,v)
        u.emu_start(APP+entry,STOP,count=1000000)
        assert u.reg_read(reg.UC_RISCV_REG_PC)==STOP and u.reg_read(reg.UC_RISCV_REG_SP)==0x99000
        assert u.reg_read(reg.UC_RISCV_REG_MSTATUS)&8
        return u.reg_read(reg.UC_RISCV_REG_A0)
    def request(self,p):
        self.put(REQ,p.ljust(64,b'\0'))
        self.replies.clear()
        self.call(0x104be)
        assert len(self.replies)==1 and self.replies[0][:2]==p[:2]
        return self.replies[0]
    def rebuild(self):
        return self.call(int(MAN['symbols']['input_rebuild'],16)-APP if self.new else 0x641c)
    def tick(self,keys,held,blocked=0):
        for bit,k in enumerate(keys):
            a=key(k)
            prev,event=self.read(a+8,2)
            down=held>>bit&1
            ev=(2 if prev else 1) if down else (11 if prev else 0)
            self.set(a,(self.get(a)&~16)|((blocked>>bit&1)<<4)|(128 if event!=ev else 0))
            self.put(a+8,bytes([down,ev]))
        self.call(0x6d9c)
    def count(self,entry):
        n=[0]
        def count(*args):n[0]+=1
        self.u.ctl_flush_tb()
        h=self.u.hook_add(uc.UC_HOOK_CODE,count)
        entry()
        self.u.hook_del(h)
        self.u.ctl_flush_tb()
        return n[0]
    def memory(self):
        # Exclude stack and reserved heap. Include both ledgers, native flags,
        # all runtime keys, their cached groups, occupancy and complete config.
        return self.read(0x80000,0xb080)+self.read(0x8c47c,0x1a00)

def verify_groups(a,b):
    def equal():
        x,y=a.memory(),b.memory()
        if x!=y:
            i=next(i for i,z in enumerate(zip(x,y)) if z[0]!=z[1])
            raise AssertionError((hex(0x80000+i if i<0xb080 else 0x8c47c+i-0xb080),x[i:i+8],y[i:i+8]))
    def both(op):
        x,y=op(a),op(b)
        assert x==y,(x,y)
        equal()
        return x
    n=0
    for keys in [(64,65,66),(66,65,64)]:
        for rule in range(4):
            for size in range(4):
                for hist in itertools.permutations(range(3),size):
                    both(lambda t:t.reset())
                    p=triple(keys,rule=rule,extra=0xfeac)
                    assert both(lambda t:t.request(p))[4:18]==p[4:18]
                    assert both(lambda t:t.request(bytes([6,1,*pos(keys[0])])))[4:18]==p[4:18]
                    held=0
                    both(lambda t:t.tick(keys,0))
                    for j in reversed(hist):
                        held|=1<<j;both(lambda t:t.tick(keys,held))
                    before=a.memory()
                    for mask in range(8):
                        for t in (a,b):
                            t.put(0x80000,before[:0xb080]);t.put(0x8c47c,before[0xb080:])
                        both(lambda t:t.rebuild())
                        both(lambda t:t.tick(keys,mask))
                        n+=1
    print(n,"native triple transitions matched")
    rng=random.Random(404)
    for i in range(1024):
        if i%16==0:both(lambda t:t.reset())
        if i%4==0:
            keys=tuple(rng.sample([k for k,s in enumerate(a.sels) if s!=65535],3))
            p=triple(keys,(4,4,0x123),rng.randrange(4))
            both(lambda t:t.request(p))
        if i%16==1:both(lambda t:t.request(triple(keys,(6,8,7),2)))
        if i%16==2:both(lambda t:t.request(triple(keys[::-1])))
        if i%16==3:both(lambda t:t.request(bytes([6,2,*pos(keys[0]),0])))
        mask,supp=rng.randrange(8),rng.randrange(8)
        for t in (a,b):
            t.set(0x836b5,i%7 if i%7<4 else 0)
            t.set(0x836cc,int(i%13!=0))
        both(lambda t:t.rebuild())
        both(lambda t:t.tick(keys,mask,supp))
    # Replace records without calling the setter, including latent corruption.
    for p in (triple(),triple(codes=(8,9,10)),triple(rule=1),triple((64,65,67)),
              triple((64,65,65)),triple(rule=99),triple((64,500,65)),triple(codes=(4,4096,6)),triple()):
        for t in (a,b):
            t.set(cfg(64)+17,10);t.put(cfg(64)+30,p[5:])
        both(lambda t:t.rebuild())
        both(lambda t:t.tick((64,65,66),7))
    for who,val in [(key(65),0),(key(65),1),(cfg(65)+17,7),(cfg(65)+17,0),(cfg(64)+17,0)]:
        for t in (a,b):t.set(who,val)
        both(lambda t:t.rebuild())
    print("Suppression, profile resets, Fn, duplicates, edits and invalid entries matched")
    return n

def cost(a,b):
    rows={}
    for groups in range(3):
        rows[groups]=[]
        for t in (a,b):
            t.reset()
            if groups:t.request(triple())
            if groups==2:t.request(triple((67,68,69)))
            t.tick((64,65,66),0)
            row=[t.count(t.rebuild),t.count(lambda:t.call(0x6d9c))]
            rows[groups].append(row)
        assert all(x>y for x,y in zip(*rows[groups]))
    print("RV32 cost by group count [[native builder, dispatch],[new builder, dispatch]]",rows)
    return rows

def persistence(t):
    log=[]
    def model(u,pc,*args):
        off=pc-APP
        a,n,d=(u.reg_read(reg.UC_RISCV_REG_A0+i) for i in range(3))
        if off!=0x1969e:
            log.append([off,a,n])
            assert base<=a<a+n<=base+8192,log
        if off==0x15900:t.put(a,b'\xff'*n)
        elif off==0x1592a:
            assert t.read(a,n)==b'\xff'*n
            t.put(a,t.read(d,n))
        elif off==0x15956:t.put(d,t.read(a,n))
        u.reg_write(reg.UC_RISCV_REG_PC,u.reg_read(reg.UC_RISCV_REG_RA))
    for f in [0x15900,0x1592a,0x15956,0x1969e]:
        t.u.hook_add(uc.UC_HOOK_CODE,model,begin=APP+f,end=APP+f)
    header=struct.pack('<II',0x20250508,0x20260625)
    saved=[]
    for slot in range(4):
        t.reset();log.clear()
        base=0x800b2000+slot*0x4000
        t.set(0x836c0,slot)
        t.set(CLOCK,100,4)
        p=rt(44,1,180+slot,220+slot)
        qs=mirrored((45,43,23),slot,slot*15)
        for r in (p,*qs):
            assert t.request(r)[4]==r[4]
            assert t.get(0x8de20,4)==4
        blob=t.read(CFG,0x16a4)
        for group_code in (2,5):
            assert t.request(bytes((2,2,group_code)))[2]==255
        t.call(0xd9f2)
        assert t.get(0x8dd9c,4)==600 and t.get(0x8de20,4)==0
        t.set(CLOCK,600,4);t.call(0xd9f2)
        assert not log
        t.set(CLOCK,601,4);t.call(0xd9f2)
        assert log==[[0x15900,base,8192],[0x1592a,base+8,0x16a4],[0x1592a,base,8]],log
        assert t.read(base,len(blob)+8)==header+blob
        t.put(CFG,bytes(len(blob)))
        t.call(0xd2ac)
        assert log[-1]==[0x15956,base+8,len(blob)]
        assert t.read(CFG,len(blob))==blob
        assert t.request(bytes((4,1,*pos(44))))[9:19]==p[9:19]
        for q in qs:
            assert t.request(bytes((6,1))+q[2:4])[4:18]==q[4:18]
        saved.append([base,blob])
        for a,b in saved:assert t.read(a,8+len(b))==header+b
    print("All 4 slots passed native deferred save + profile reload")
    return len(saved)


def sample(t,k,n):
    s=t.sels[k]
    t.set(0x824b4+2*((s>>12)*32+(s>>8&15)*4+(s&255)),n,2)

def calibrate(t,mode):
    t.reset()
    for k,s in enumerate(t.sels):
        if s==65535:continue
        r,p,z=key(k),0x870e4+10*k,cfg(k)
        sample(t,k,26000)
        t.put(r+4,struct.pack('<f',1-math.sqrt(16000/(16000+65535))))
        for o in (24,32):t.set(r+o,26000,2)
        for o in (12,16):t.set(r+o,26000*8,4)
        t.put(p+2,struct.pack('<4H',4000,16000,16000,1))
        t.set(z,4,2)
        t.put(z+16,struct.pack('<BB6H',mode,0,2000,2000,180,220,150,150))
    for a in (0x8dd54,0x8dd4c):t.set(a,29999,4)
    t.set(0x8de1c,8,4)
    assert t.request(rt(mode=3))[4]==255
    for x,y in ((1,1),(5,5),(10,10),(100,100),(180,220)):
        assert t.request(rt(44,mode,x,y))[4]==mode
        got=t.request(bytes((4,1,2,2)))
        assert got[4]==mode and struct.unpack_from('<7H',got,5)==(2000,2000,2000,x,y,150,150)

def scan(a,b):
    wave=[]
    for sample_value in [26000,24750,23000,24600,25200,24600,25300,26000,24600,22900,26000]:
        wave+=[sample_value]*(60 if sample_value==26000 else 12)
    stats={}
    for mode in (0,1,2):
        for t in (a,b):calibrate(t,mode)
        records=[]
        for i,x in enumerate(wave):
            counts=[]
            for t in (a,b):
                sample(t,44,x)
                t.set(CLOCK,30007+i*7,4)
                if i in (0,119):counts.append(t.count(lambda:t.call(0x7d62)))
                else:t.call(0x7d62)
            if counts:
                assert counts[0]>counts[1]
                stats[f'mode{mode}_scan{i}']=counts
            assert a.memory()==b.memory(),(mode,i)
            r=key(44)
            records.append([b.get(r+26,2),int(bool(b.get(r)&4)),b.get(r+8)&1])
        if mode==1:assert records[119]==[1445,1,1],records[119]
        if mode==2:assert records[119]==[1415,0,0],records[119]
        assert records[203][1:]==[0,0]
    print(3*len(wave),"native scanner frames matched",stats)
    return {"frames":3*len(wave),"instructions":stats}


# Manufacturer's SOCDV2 encoder, keyboard/js/esm-mdYkopS2.js. A single
# anchor may be sufficient for the MCU but is not the factory wire form.
def mirrored(keys,rule,delay,codes=(0x1a,4,7)):
    modes=((0,0,0),(1,2,2),(2,1,2),(3,3,3))[rule]
    return [triple(tuple(keys[j] for j in order),tuple(codes[j] for j in order),mode,delay)
            for order,mode in zip(((0,1,2),(1,0,2),(2,1,0) if rule==2 else (2,0,1)),modes)]

def vendor(a,b):
    for t in (a,b):
        t.reset()
        assert t.request(bytes((1,1)))[2:6]==bytes((1,3,int(t is b),0))
    assert [p.hex() for p in mirrored((23,43,45),2,25)]==[
        "060201020a020102031a0004000700190002",
        "060202010a0102020304001a000700190001",
        "060202030a02010102070004001a00190002"]
    count=0
    def diff(op):
        x,y=op(a),op(b)
        assert x==y and a.memory()==b.memory()
        return x
    for keys in itertools.permutations((23,43,45)):
        for rule in range(4):
            for delay in (0,25,50):
                diff(lambda t:t.reset())
                packets=mirrored(keys,rule,delay)
                for p in packets:
                    assert diff(lambda t:t.request(p))[4:18]==p[4:18]
                for p in packets:
                    assert diff(lambda t:t.request(bytes([6,1])+p[2:4]))[4:18]==p[4:18]
                for order in itertools.permutations((1,2,4)):
                    mask=0
                    for bit in order+order:
                        mask^=bit
                        for t in (a,b):t.set(CLOCK,t.get(CLOCK,4)+1+delay,4)
                        diff(lambda t:t.rebuild())
                        diff(lambda t:t.tick(keys,mask))
                        count+=1
                        assert a.get(group(23)+13)==1 and not a.get(group(43)+13) and not a.get(group(45)+13)
                diff(lambda t:t.tick(keys,7))
                for p in packets:
                    diff(lambda t:t.request(bytes((6,2))+p[2:4]+b'\0'))
                    diff(lambda t:t.rebuild())
                    diff(lambda t:t.tick(keys,7))
                diff(lambda t:t.tick(keys,0))
                assert not any(a.get(group(k)+13) for k in keys)
    costs=[]
    for t in (a,b):
        t.reset()
        for p in mirrored((45,43,23),2,25):t.request(p)
        t.tick((23,43,45),0)
        costs.append([t.count(t.rebuild),t.count(lambda:t.call(0x6d9c))])
    assert all(x>y for x,y in zip(*costs))
    print(count,"manufacturer mirrored transitions matched, costs",costs)
    return {"transitions":count,"instructions":costs}


def integrated(a,b):
    # Exercise all 64 channels. Twenty-one disjoint groups and one ordinary
    # key, multiple RT modes, competing scans. The final six rows are sparse.
    keys=[k for k,s in enumerate(a.sels) if s!=65535]
    rng=random.Random(1414141)
    rng.shuffle(keys)
    assert len(keys)==64
    for t in (a,b):
        calibrate(t,1)
        for i,k in enumerate(keys):
            assert t.request(rt(k,i%3,1+i,3+i))[4]==i%3
        for i in range(21):
            for p in mirrored(keys[3*i:3*i+3],i%4,i):
                assert t.request(p)[4:18]==p[4:18]
        assert sum(t.get(group(k)+13) for k in keys)==21
    costs=[]
    for j in range(384):
        samples=[rng.randrange(16900,26001) for _ in keys]
        for t in (a,b):
            for k,x in zip(keys,samples):sample(t,k,x)
            t.set(CLOCK,30007+j*7,4)
            t.set(0x836b5,(j//24)%4)
            if j==0:
                costs.append([t.count(lambda:t.call(0x7d62)),t.count(lambda:t.call(0x6d9c))])
            else:
                t.call(0x7d62);t.call(0x6d9c)
        assert a.memory()==b.memory(),j
    assert sum(costs[0])>sum(costs[1])
    # Inject out-of-band corruption and type changes in each mirrored record.
    # Change either partner, any action/delay/strategy, once per copy.
    base=a.memory()
    for k in keys[:3]:
        for off in [17,*range(30,43)]:
            for val in (0,10,21,127,255):
                for t in (a,b):
                    t.put(0x80000,base[:0xb080]);t.put(0x8c47c,base[0xb080:])
                    t.set(cfg(k)+off,val)
                    t.rebuild()
                    t.call(0x6d9c)
                assert a.memory()==b.memory(),(k,off,val)
    print('64-channel dense scans, 210 corruption/edits matched',costs)
    return dict(channels=64,groups=21,frames=384,edits=210,instructions=costs)

if __name__=="__main__":
    if not __debug__:raise SystemExit("Assertions required. Run without -O.")
    a,b=Board(NATIVE),Board(TARGET)
    result=dict(native_sha256=SHA,sha256=sha(TARGET),unicorn=uc.__version__,
                basis="RV32 simulation, synthetic ADC and clock, USB reply capture and simulated flash",
                cost_layout="stock then linked, builder then dispatcher unless scanner test",
                stable_groups=cost(a,b),transitions=verify_groups(a,b),seeded_ticks=1024,
                vendor_mirrors=vendor(a,b),scanner=scan(a,b),dense_scanner=integrated(a,b),
                deferred_save_reload_slots=[persistence(t) for t in (a,b)])
    assert sha(OUT.read_bytes())==result['sha256']
    (HERE/'input-verification.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf8')
    print('PASS',result['sha256'])
