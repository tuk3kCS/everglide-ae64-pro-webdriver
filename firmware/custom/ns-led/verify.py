"""Offline RV32 replay of the complete linked NS-LED test image.
Unicorn 2.1.4. No real hardware. Original API boundaries for SPI, vendor
response, UID, cache control, platform flash services and RGB IO are modeled.
"""
from pathlib import Path
from hashlib import sha256
import struct,json,zlib
import unicorn as uc
from unicorn.riscv_const import *
from build import HERE,OUT,BASE,SHA

APP=0x80020000
LED=0x800c0000
STOP=0x70000000
PROGRAM=STOP+4
ERASE=STOP+8
ACTIVE=0x82ba8
TICK=0x8d2f4
MT=0xe6000000
CHEN=0xf00c8034
SPI=0xf0078034
G=0xf00d0104
MAN=json.loads((HERE/'build-manifest.json').read_bytes())
BIN=OUT.read_bytes()
MAX=MAN['version']=='v0.1.0.0-NzySL-Max'
VERSION=2 if MAX else 1
BODY=428 if MAX else 424
H=lambda b:sha256(b).hexdigest()
PACK=lambda n:struct.pack('<I',n)
def jump(offset):
    x=struct.unpack_from('<I',BIN,offset)[0]
    assert x&127==111
    n=(x>>31)<<20 | (x>>12&255)<<12 | (x>>20&1)<<11 | (x>>21&1023)<<1
    return APP+offset+(n if n<1<<20 else n-(1<<21))
def inventory():
    assert H(BIN)==MAN['sha256'] and H(BASE.read_bytes())==SHA
    assert len(BIN)==MAN['bytes']<=149416 and len(BIN)%8==0
    assert struct.unpack_from('<II',BIN,12)==(len(BIN)-4096,zlib.crc32(BIN[4096:]))
    assert BIN[0xaf52:0xb1c6]==BASE.read_bytes()[0xaf52:0xb1c6]
    for addr,sym in [(0xe962,'ns_init'),(0xe9d0,'ns_task'),(0xe776,'ns_dispatch'),(0x13b86,'ns_select')]:
        assert jump(addr)==int(MAN['symbols'][sym],16)
    assert struct.unpack_from('<I',BIN,0x1a754)[0]==int(MAN['symbols']['ns_info'],16)
    assert BIN[0x1166c:0x11670]+BIN[0x11674:0x11678]==bytes.fromhex('b7b5080093850556')
    assert 0x8b560<=int(MAN['symbols']['s'],16)<0x8b960
    assert int(MAN['symbols']['s'],16)+MAN['static_bytes']<=0x8b960
    allowed={0x1166c,0x11674,0xe962,0xe9d0,0xe776,0x13b86,0x1a754}
    assert all((12<=i<20 or any(addr<=i<addr+4 for addr in allowed)) for i,(a,b) in enumerate(zip(BASE.read_bytes()[:0x1d000],BIN)) if a!=b)
    if MAX:
        assert len(BASE.read_bytes())==121696
    else:
        assert BIN[len(BASE.read_bytes()):0x1d000]==b'\xff'*8
    dump=OUT.parent/'stock firmware'/'ae64-pro-flash-80020000-800fffff.bin'
    if dump.exists():
        blob=dump.read_bytes()
        assert blob[0xa0000:0xb0000]==b'\xff'*65536
        print('Archived 64 KiB blank, ownership unconfirmed on other keyboards')
class Test:
    def __init__(self,flash=b'\xff'*65536):
        self.m=m=uc.Uc(uc.UC_ARCH_RISCV,uc.UC_MODE_RISCV32)
        for a,n in [(APP,0x40000),(LED,65536),(0x80000,0x20000),(STOP,4096),
                    (MT,4096),(CHEN&~4095,4096),(SPI&~4095,0x5000),(G&~4095,4096)]:
            m.mem_map(a,n)
        m.mem_write(APP,BIN)
        m.mem_write(LED,flash)
        m.mem_write(0x80300,BIN[0x1cc00:0x1ce98])
        m.reg_write(UC_RISCV_REG_GP,0x80b00)
        m.reg_write(UC_RISCV_REG_MSTATUS,8)
        self.tx=[];self.events=[];self.pins=0;self.now=0;self.resp=[]
        self.mod=[];self.fail=False;self.waits=[]
        # Run both native flash wrappers and the native interrupt-mask code.
        # Run relocated ILM up to the platform service table. Stub the cache
        # CSRs, controller setup and the two final indirect program / erase calls.
        m.mem_map(0,8192)
        m.mem_write(0xed8,BIN[0x1ce98:0x1cff8])
        m.mem_map(0x2001f000,4096)
        self.put(0x2001ff14,0x2001f100)
        self.put(0x2001f128,PROGRAM);self.put(0x2001f118,ERASE)
        m.mem_write(PROGRAM,b'\x82\x80'*4)
        for pc in [0x13b3a,0x13b6a,0x13bb6,0xe4d8,0xeca2,
                   0x13c34,0x13c4c,0x13c5c,0x13c6e,0x13c86,0xed8-APP,PROGRAM-APP,ERASE-APP]:
            m.hook_add(uc.UC_HOOK_CODE,self.stub,begin=APP+pc,end=APP+pc)
        m.hook_add(uc.UC_HOOK_MEM_WRITE,self.pin,begin=G,end=G+7)
        m.hook_add(uc.UC_HOOK_MEM_WRITE,self.guard,begin=0x8bff4,end=0x8c9e8)
        m.mem_write(0x8b560,b'\xa5'*1024)
        self.call(jump(0xe962))
        self.put(0x8d2c4,1)
        self.put(TICK,100)
        for i in range(126):
            if BIN[0x1b734+2*i+1]:self.put(0x82bb8+72*i,1,1)
        for i in range(2):
            addr=0x81058+i*48
            m.mem_write(addr,struct.pack('<I7B',APP+0x1c020+i*52,255,3 if i==0 else 1,0,100,60,0,1))
            m.mem_write(addr+44,bytes([100]*3))
            self.put(addr+16,0xffda4163)
    def put(self,p,n,size=4):
        self.m.mem_write(p,(n & ((1<<(8*size))-1)).to_bytes(size,'little'))
    def get(self,p,size=4):
        return int.from_bytes(self.m.mem_read(p,size),'little')
    def guard(self,m,access,addr,n,val,data):
        ch=0 if addr>=0x8c388 else 1
        assert not self.get(CHEN)&(1<<ch)
        assert not self.get(SPI+(0 if ch else 0x4000))&1
    def pin(self,m,access,addr,n,val,data):
        assert val & ~0xe00==0
        self.pins=self.pins|val if addr==G else self.pins&~val
        self.events.append((self.now,self.pins,addr,val))
    def stub(self,m,pc,size,_):
        a,b,c=[m.reg_read(UC_RISCV_REG_A0+i) for i in range(3)]
        pc-=APP
        if pc==0xe4d8:self.resp.append(bytes(m.mem_read(a,64)))
        elif pc==0xeca2:m.mem_write(a,b'ABCDEFGHIJKL')
        elif pc==0x13bb6:self.waits.append(a)
        elif pc==0x13b6a:
            assert a in [0,1] and (b,c)==[(0x8c388,1633),(0x8bff4,913)][a]
            payload=bytes(m.mem_read(b,c))
            assert not payload[-1] and set(payload[:-1])<={192,248}
            raw=bytes(int(''.join('1' if k==248 else '0' for k in payload[i:i+8]),2) for i in range(0,c-1,8))
            self.tx.append((self.now,a,self.pins,raw))
        elif pc in [ERASE-APP,PROGRAM-APP]:
            assert not m.reg_read(UC_RISCV_REG_MSTATUS)&8
            assert c==0x86cb8
            a,b,c=[m.reg_read(UC_RISCV_REG_A3+i) for i in range(3)]
            if pc==PROGRAM-APP:
                a,b,c=b,c,a  # platform receives source, flash offset, length
            a+=0x80000000
            lo=LED+0x4000*self.get(ACTIVE,1)
            assert lo<=a<a+b<=lo+0x4000 and b in (4,BODY,4096)
            self.mod.append((a,b))
            if pc==ERASE-APP:
                assert b==4096 and a%4096==0
                m.mem_write(a,b'\xff'*4096)
            else:
                assert bytes(m.mem_read(a,b))==b'\xff'*b
                n=b//2 if self.fail==b else b
                m.mem_write(a,bytes(m.mem_read(c,n)))
        m.reg_write(UC_RISCV_REG_A0,0)
        m.reg_write(UC_RISCV_REG_PC,m.reg_read(UC_RISCV_REG_RA))
    def call(self,addr,*args):
        for j,v in enumerate(args):self.m.reg_write(UC_RISCV_REG_A0+j,v)
        self.m.reg_write(UC_RISCV_REG_SP,0x98c00)
        self.m.reg_write(UC_RISCV_REG_RA,STOP)
        try:self.m.emu_start(addr,STOP,count=3500000)
        except Exception:
            print('Replay fault',hex(addr),hex(self.m.reg_read(UC_RISCV_REG_PC)))
            raise
        assert self.m.reg_read(UC_RISCV_REG_PC)==STOP and self.m.reg_read(UC_RISCV_REG_SP)==0x98c00
        assert self.m.reg_read(UC_RISCV_REG_MSTATUS)&8
    def request(self,data):
        self.m.mem_write(0x8115c,data.ljust(64,b'\0'))
        self.call(APP+0xe776)
        assert len(self.resp)==1
        return self.resp.pop()
    def op(self,op,p=0,k=0,en=1,data=b'',expected=0):
        r=self.request(bytes([17,op,p,k,en])+b'NSL'+bytes([48+VERSION])+data)
        assert r[:2]==bytes([17,op]) and r[5:9]==bytes([expected,78,83,VERSION]),(op,r[:10])
        return r
    def stage(self,raw,p=0,en=1):
        for k in range(8):self.op(2,p,k,en,raw[51*k:51*k+51])
    def save(self,raw,p=0,en=1,expected=0,tune=(0,100,50,0)):
        self.stage(raw,p,en)
        tail=bytes(tune) if MAX else b''
        body=bytes([p,en,2,0])+raw+tail if MAX else raw
        self.op(3,p,0,en,PACK(zlib.crc32(body))+tail,expected)
    def read(self,p):
        return b''.join(self.op(1,p,i)[9:60] for i in range(8))
    def task(self,t):
        self.now=t
        self.put(MT,t);self.put(TICK,t//24000+100)
        self.call(jump(0xe9d0))
    def flash(self):return bytes(self.m.mem_read(LED,65536))
def colors(seed=0):return bytes((i*37+seed)%256 for i in range(408))
def wire(rgb):
    output=[]
    for n in (14,14,13,14,13):
        row=[rgb[i:i+3] for i in range(0,n*3,3)]
        if len(output) in (0,28,55):row.reverse()
        output+=row
        rgb=rgb[n*3:]
    return b''.join(bytes((p[1],p[0],p[2])) for p in output)
def test():
    inventory()
    # Feed unique colors into the original factory compositor. Collect the
    # original 68 chosen indices right at the main encoder's function entry.
    t=Test()
    order=[]
    def encoder(m,pc,*args):
        if m.reg_read(UC_RISCV_REG_A2)==0x81058:
            order.append(m.reg_read(UC_RISCV_REG_A1)&255)
    t.m.hook_add(uc.UC_HOOK_CODE,encoder,begin=APP+0xb456,end=APP+0xb456)
    for i in range(90):t.put(0x8d084+4*i,0x80112200+i)
    t.call(APP+0xb536)
    labels=[j for j in range(90) if BIN[0x1b734+2*((j//15)*21+(j%15))+1] or j in (79,80,82,83)]
    assert len(labels)==68 and list(wire(b''.join(bytes([j])*3 for j in labels))[::3])==order
    print('All 68 wire positions agree with the native compositor')
    t=Test()
    info=t.request(b'\x01\x02')
    assert info[48:54]==b'NSLED'+bytes([VERSION]) and info[8:12]==bytes([0,1,0,0]),info
    assert t.op(0,255)[9]==0
    t.task(100000)
    assert len(t.tx)==2 and t.waits==[4]
    assert t.op(1,0,0)[9:60]==bytes(51)
    assert t.request(b'\x11\x00')[5]==1
    t.op(1,k=8,expected=1); t.op(2,k=1,expected=3)
    t.stage(colors());t.op(3,data=bytes(4),expected=4)
    t.stage(colors());t.put(TICK,40000);t.op(3,expected=3)
    t.stage(colors());t.op(4);t.op(3,expected=3)
    t.stage(colors());t.put(ACTIVE,1,1);t.op(3,expected=2)
    t.put(ACTIVE,0,1)
    t.stage(colors());t.put(0x8d2d4,0x80);t.op(3,expected=2);t.put(0x8d2d4,0)
    t.stage(colors());t.put(ACTIVE,1,1);t.task(130000);t.put(ACTIVE,0,1)
    t.op(3,data=PACK(zlib.crc32(colors())),expected=3)
    assert not t.mod
    for p in range(4):
        t.put(ACTIVE,p,1)
        t.save(colors(p),p)
        assert t.read(p)==colors(p) and t.op(0,255)[9]==1
        t.save(colors(p),p)
    assert len(t.mod)==8
    original=t.flash()
    for p in range(4):
        t=Test(original);t.put(ACTIVE,p,1);assert t.read(p)==colors(p)
    t=Test(original)
    for i in range(1,35):t.save(colors(i))
    assert t.read(0)==colors(34) and t.flash()[16384:]==original[16384:]
    assert t.mod.count((LED,4096))==1
    for cut in [4,BODY]:
        t=Test(original);t.task(100000)
        t.fail=cut;t.save(colors(7),expected=6)
        t.task(200000);assert t.waits==[4] and t.pins&0xc00==0xc00
        reboot=Test(t.flash())
        assert reboot.read(0)==colors()
        assert reboot.op(0)[9]==2 and not reboot.op(0)[4]
        reboot.task(100000);assert reboot.waits==[4] and reboot.pins&0xc00==0xc00
        reboot.save(colors(5),expected=5)
        assert not reboot.mod
    for p in range(4):
        for spot in (0,427,511,4096,8192,12288,16383):
            b=bytearray(b'\xff'*65536);b[spot+16384*p]=4
            t=Test(bytes(b));t.put(ACTIVE,p,1);assert t.op(0,p)[9]==2
            t.save(colors(),p,expected=5);assert not t.mod and t.flash()==b
    print('Persistence, four profiles, reboot, rollover, conflict, torn writes and foreign storage passed')
    t=Test(original)
    start=0xffff0000
    for i in range(120):
        x=start+i*200000
        for dt in (0,2399,2400,16799,16800,96000):t.task(x+dt)
    main=[q for q in t.tx if q[1]==0]
    assert not t.waits and len(main)==120,len(main)
    for i,(when,_,pins,payload) in enumerate(main):
        assert when==start+200000*i+16800
        assert pins&0xc00==[0x800,0x400][i%2]
        j=i%2*204
        assert payload==wire(colors()[j:j+204])
    assert all(pin&0xc00!=0xc00 for _,pin,_,_ in t.events)
    assert sum(v==0xc00 and a==G+4 for _,p,a,v in t.events)>=120
    assert any(ch==1 for _,ch,_,_ in t.tx)
    # If the foreground runs slowly, throughput falls. No phase miss should
    # bias one side or indefinitely starve the independent perimeter strip.
    sweep={}
    for us in (250,500,1000,1750,2000,2100,2500,5000,10000):
        slow=Test(original)
        for i in range(0,1000000,us):slow.task(i*24)
        frames=[q for q in slow.tx if q[1]==0]
        rim=sum(q[1] for q in slow.tx)
        assert len(frames)>1 and rim
        for i,(when,_,pins,raw) in enumerate(frames):
            assert pins&0xc00==(0x400 if i%2 else 0x800)
            assert not i or when-frames[i-1][0]>=72000+16800
        assert all(pin&0xc00!=0xc00 for _,pin,_,_ in slow.events)
        sweep[us]=dict(north=(len(frames)+1)//2,south=len(frames)//2,strip=rim)
    x=start+24000000
    t.put(CHEN,1);t.task(x)
    t.put(CHEN,0);t.put(SPI+0x4000,1);t.task(x+1000)
    assert len([q for q in t.tx if q[1]==0])==120
    t.put(SPI+0x4000,0)
    t.put(0x8d2c4,0);t.task(x+26000)
    assert t.pins&0xc00==0 and t.get(0x8d2c8)&0x100
    x+=0x90000000
    t.put(0x8d2c4,1);t.put(0x8d2c8,0x300);t.task(x+52000)
    assert not t.get(0x8d2c8)&0x100 and not t.pins&0xc00
    for dt in (54400,68800):t.task(x+dt)
    assert t.tx[-1][0]==x+68800 and t.tx[-1][3]==wire(colors()[:204])
    x+=200000
    t.put(ACTIVE,1,1)
    for dt in (100000,102400,116800):t.task(x+dt)
    assert t.tx[-1][3]==wire(colors(1)[:204])
    t.save(colors(1),p=1,en=0)
    t.task(x+300000)
    assert t.waits==[4] and t.pins&0xc00==0xc00
    print('Timing, sleep/wake, active profile, disabled fallback and DMA checks passed')
    return dict(sha256=H(BIN),storage_tests=True,scheduler_tests=True,main_submissions=len(main),
                stock_compositor_positions=len(order),foreign_slot_cases=28,
                modeled_submissions_one_second_by_task_interval_us=sweep,
                modeled_ticks_per_second=24000000,hardware_tested=False)
if __name__=='__main__':
    result=test()
    (HERE/'verification.json').write_text(json.dumps(result,indent=2)+'\n')
    print(result)
