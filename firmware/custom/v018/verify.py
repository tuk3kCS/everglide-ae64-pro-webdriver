"""Offline RV32 replay of the complete linked v0.18 test image.
Unicorn 2.1.4. No real hardware. Original API boundaries for SPI, vendor
response, UID, cache control, platform flash services and RGB IO are modeled.
"""
from pathlib import Path
from hashlib import sha256
import struct,json,zlib,subprocess
if not __debug__:raise RuntimeError("Assertions required")
import unicorn as uc
from unicorn.riscv_const import *
from build import HERE,OUT,BASE,SHA
ROOT=HERE.parents[2]
MODES=[0,3,4,5,6,7,11,12,15,16,20]

APP=0x80020000
LED=0x800c0000
STOP=0x70000000
PROGRAM=STOP+4
ERASE=STOP+8
SIZE=65536+8192
ACTIVE=0x836c0
TICK=0x8de40
MT=0xe6000000
CHEN=0xf00c8034
SPI=0xf0078034
G=0xf00d0104
MAN=json.loads((HERE/'build-manifest.json').read_bytes())
BIN=OUT.read_bytes()
MAX=MAN['version']=='v0.18'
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
    src=BASE.read_bytes()
    assert H(BIN)==MAN['sha256'] and H(src)==SHA
    for k,h in MAN['source_sha256_lf'].items():
        path=HERE/k if k!='geometry.h' else HERE.parent/'nzysl-max'/k
        assert H(path.read_bytes().replace(b'\r\n',b'\n'))==h
    assert len(BIN)==MAN['bytes']<=149416 and len(BIN)%8==0
    assert struct.unpack_from('<II',BIN,12)==(len(BIN)-4096,zlib.crc32(BIN[4096:]))
    for addr,sym in [(0x106be,'ns_init'),(0x1072c,'ns_task'),(0x104be,'ns_dispatch'),(0x15a6e,'ns_select')]:
        assert jump(addr)==int(MAN['symbols'][sym],16)
    assert struct.unpack_from('<I',BIN,0x1c6bc)[0]==int(MAN['symbols']['ns_info'],16)
    assert BIN[0x1350c:0x13510]+BIN[0x13514:0x13518]==bytes.fromhex('b7b5080093850508')
    assert 0x8b080<=int(MAN['symbols']['s'],16)<0x8c47c
    assert MAN['static_bytes']<=5116
    rebuilt=bytearray(src)
    for item in MAN['patches']:
        k=int(item['offset'],16)
        assert rebuilt[k:k+4].hex()==item['expected']
        rebuilt[k:k+4]=bytes.fromhex(item['bytes'])
    rebuilt[12:20]=BIN[12:20]
    assert rebuilt==BIN[:len(src)]
    dump=OUT.parent/'stock firmware'/'ae64-pro-flash-80020000-800fffff.bin'
    if dump.exists():
        blob=dump.read_bytes()
        assert blob[0xb0000:0xb2000]==b'\xff'*8192
        print('Archived 8 KiB blank, ownership unconfirmed on other keyboards')
class Test:
    def __init__(self,flash=b'\xff'*SIZE):
        self.m=m=uc.Uc(uc.UC_ARCH_RISCV,uc.UC_MODE_RISCV32)
        for a,n in [(APP,0x40000),(LED,SIZE),(0x80000,0x20000),(STOP,4096),
                    (MT,4096),(CHEN&~4095,4096),(SPI&~4095,0x5000),(G&~4095,4096)]:
            m.mem_map(a,n)
        m.mem_write(APP,BIN)
        m.mem_write(LED,flash)
        m.mem_write(0x80300,BIN[0x1eb88:0x1ee28])
        m.reg_write(UC_RISCV_REG_GP,0x80b00)
        m.reg_write(UC_RISCV_REG_MSTATUS,8)
        self.tx=[];self.events=[];self.pins=0;self.now=0;self.resp=[]
        self.mod=[];self.fail=False;self.waits=[];self.after_mod=None
        # Run both native flash wrappers and the native interrupt-mask code.
        # Run relocated ILM up to the platform service table. Stub the cache
        # CSRs, controller setup and the two final indirect program / erase calls.
        m.mem_map(0,8192)
        m.mem_write(0xed8,BIN[0x1ee28:0x1ef88])
        m.mem_map(0x2001f000,4096)
        self.put(0x2001ff14,0x2001f100)
        self.put(0x2001f128,PROGRAM);self.put(0x2001f118,ERASE)
        m.mem_write(PROGRAM,b'\x82\x80'*4)
        for pc in [0x15a22,0x15a52,0x15a9e,0x101e8,0x109fe,
                   0x15b20,0x15b38,0x15b48,0x15b5a,0x15b72,0xed8-APP,PROGRAM-APP,ERASE-APP]:
            m.hook_add(uc.UC_HOOK_CODE,self.stub,begin=APP+pc,end=APP+pc)
        m.hook_add(uc.UC_HOOK_MEM_WRITE,self.pin,begin=G,end=G+7)
        m.hook_add(uc.UC_HOOK_MEM_WRITE,self.guard,begin=0x8cb0c,end=0x8d500)
        m.mem_write(0x8b080,b'\xa5'*5116)
        self.call(jump(0x106be))
        self.put(0x8de10,1)
        self.put(TICK,100)
        for i in range(126):
            if BIN[0x1d69c+2*i+1]:self.put(0x836d0+72*i,1,1)
        for i in range(2):
            addr=0x81b38+i*48
            m.mem_write(addr,struct.pack('<I7B',APP+0x1df88+i*52,255,3 if i==0 else 1,0,100,60,0,1))
            m.mem_write(addr+44,bytes([100]*3))
            self.put(addr+16,0xffda4163)
    def put(self,p,n,size=4):
        self.m.mem_write(p,(n & ((1<<(8*size))-1)).to_bytes(size,'little'))
    def get(self,p,size=4):
        return int.from_bytes(self.m.mem_read(p,size),'little')
    def guard(self,m,access,addr,n,val,data):
        ch=0 if addr>=0x8cea0 else 1
        assert not self.get(CHEN)&(1<<ch)
        assert not self.get(SPI+(0 if ch else 0x4000))&1
    def pin(self,m,access,addr,n,val,data):
        assert val & ~0xe00==0
        self.pins=self.pins|val if addr==G else self.pins&~val
        self.events.append((self.now,self.pins,addr,val))
    def stub(self,m,pc,size,_):
        a,b,c=[m.reg_read(UC_RISCV_REG_A0+i) for i in range(3)]
        pc-=APP
        if pc==0x101e8:self.resp.append(bytes(m.mem_read(a,64)))
        elif pc==0x109fe:m.mem_write(a,b'ABCDEFGHIJKL')
        elif pc==0x15a9e:self.waits.append(a)
        elif pc==0x15a52:
            assert a in [0,1] and (b,c)==[(0x8cea0,1633),(0x8cb0c,913)][a]
            payload=bytes(m.mem_read(b,c))
            assert not payload[-1] and set(payload[:-1])<={192,248}
            raw=bytes(int(''.join('1' if k==248 else '0' for k in payload[i:i+8]),2) for i in range(0,c-1,8))
            self.tx.append((self.now,a,self.pins,raw))
        elif pc in [ERASE-APP,PROGRAM-APP]:
            assert not m.reg_read(UC_RISCV_REG_MSTATUS)&8
            assert c==0x877d0
            a,b,c=[m.reg_read(UC_RISCV_REG_A3+i) for i in range(3)]
            if pc==PROGRAM-APP:
                a,b,c=b,c,a  # platform receives source, flash offset, length
            a+=0x80000000
            lo=LED+65536
            assert lo<=a<a+b<=lo+8192 and b in (4,BODY,4096)
            self.mod.append((a,b))
            if pc==ERASE-APP:
                assert b==4096 and a%4096==0
                m.mem_write(a,b'\xff'*4096)
            else:
                assert bytes(m.mem_read(a,b))==b'\xff'*b
                n=b//2 if self.fail==b else b
                m.mem_write(a,bytes(m.mem_read(c,n)))
            if self.after_mod:self.after_mod(self.flash())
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
        self.m.mem_write(0x81c74,data.ljust(64,b'\0'))
        self.call(APP+0x104be)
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
        self.call(jump(0x1072c))
    def flash(self):return bytes(self.m.mem_read(LED,SIZE))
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
        if m.reg_read(UC_RISCV_REG_A2)==0x81b38:
            order.append(m.reg_read(UC_RISCV_REG_A1)&255)
    t.m.hook_add(uc.UC_HOOK_CODE,encoder,begin=APP+0xc7a0,end=APP+0xc7a0)
    for i in range(90):t.put(0x8db9c+4*i,0x80112200+i)
    t.call(APP+0xc8e6)
    labels=[j for j in range(90) if BIN[0x1d69c+2*((j//15)*21+(j%15))+1] or j in (79,80,82,83)]
    assert len(labels)==68 and list(wire(b''.join(bytes([j])*3 for j in labels))[::3])==order
    print('All 68 wire positions agree with the native compositor')
    t=Test()
    assert t.request(bytes([1,1]))==bytes([1,1,1,3,1,0])+bytes(58)
    info=t.request(b'\x01\x02')
    assert info[48:54]==b'NSLED'+bytes([3]) and info[8:12]==bytes([0,1,3,0]),info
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
    t.stage(colors());t.put(0x8de20,0x80);t.op(3,expected=2);t.put(0x8de20,0)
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
    for i in range(1,101):t.save(colors(i))
    assert t.read(0)==colors(100) and t.mod.count((LED+65536,4096))>=1
    for p in range(1,4):
        t.put(ACTIVE,p,1);assert t.read(p)==colors(p)
    for cut in [4,BODY]:
        t=Test(original);t.task(100000)
        t.fail=cut;t.save(colors(7),expected=6)
        t.task(200000);assert t.waits==[4] and t.pins&0xc00==0xc00
        reboot=Test(t.flash())
        assert reboot.op(0)[9]==2 and not reboot.op(0)[4]
        assert reboot.op(0)[14]==1 and reboot.read(0)==colors()
        reboot.task(100000);assert reboot.waits==[4] and reboot.pins&0xc00==0xc00
        reboot.save(colors(5),expected=5)
        assert not reboot.mod
    for p in range(4):
        for spot in (0,427,511,4096,5024,7680,8191):
            b=bytearray(b'\xff'*SIZE);b[65536+spot]=4
            t=Test(bytes(b));t.put(ACTIVE,p,1);assert t.op(0,p)[9]==2
            t.save(colors(),p,expected=5);assert not t.mod and t.flash()==b
    print('Persistence, four profiles, reboot, rollover, conflict, torn writes and foreign storage passed')
    t=Test(original)
    # +0xDA72 owns 0x8DD94 for native deferred writes. The perimeter
    # deadline is at 0x8DD90 (+0xCDA8 loads base 0x8DD8C, +4).
    t.put(0x8dd94,0x12345678)
    start=0xffff0000
    for i in range(120):
        x=start+i*200000
        for dt in (0,2399,2400,16799,16800,96000):t.task(x+dt)
    main=[q for q in t.tx if q[1]==0]
    assert not t.waits and len(main)==120,len(main)
    assert t.get(0x8dd94)==0x12345678 and t.get(0x8dd90)!=0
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
    t.put(0x8de10,0);t.task(x+26000)
    assert t.pins&0xc00==0 and t.get(0x8de14)&0x100
    x+=0x90000000
    t.put(0x8de10,1);t.put(0x8de14,0x300);t.task(x+52000)
    assert not t.get(0x8de14)&0x100 and not t.pins&0xc00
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
def rotation_cuts():
    # Fill both pages. The next save must erase only the obsolete page,
    # then clone three profiles before sealing the new fourth profile.
    t=Test()
    for i in range(13):
        p=i%4;t.put(ACTIVE,p,1);t.save(colors(i),p)
    previous=[12,9,10,11]
    snapshots=[]
    t.mod.clear()
    t.after_mod=snapshots.append
    t.save(colors(13))
    assert len(snapshots)==9 and [n for _,n in t.mod]==[4096]+[BODY,4]*4
    for i,flash in enumerate(snapshots):
        r=Test(flash)
        for p,seed in enumerate(previous):
            r.put(ACTIVE,p,1);status=r.op(0,p)
            assert r.read(p)==colors(13 if p==0 and i==8 else seed)
            if i%2:
                assert status[9]==2 and status[14] and not status[4]
            else:assert status[9]==1 and status[4]
        r.put(ACTIVE,0,1)
        r.save(colors(14),expected=5 if i%2 else 0)
        if i%2:assert not r.mod and r.flash()==flash
        else:
            cold=Test(r.flash())
            for p,seed in enumerate(previous):
                cold.put(ACTIVE,p,1)
                assert cold.read(p)==colors(seed if p else 14)
    print('Verified every flash service boundary during page rotation')
    return len(snapshots)

def allocator():
    # Execute the exact RTOS initialization, two thread creations and allocator.
    t=Test()
    snapshot=t.m.mem_read(0x8b080,5116)
    def call(off,*args):
        t.call(APP+off,*args)
        return t.m.reg_read(UC_RISCV_REG_A0)
    assert call(0x13508)==0
    assert call(0x14e94,0x8003b3dc,APP+0x13656,0,4096,10,20)==0x884c8
    assert call(0x14e94,0x8003aff4,APP+0x105ec,0,4096,0,1)==0x89570
    assert t.get(0x8847c+40)==8528
    assert call(0x142ea,2656)==0 and call(0x142ea,2652)==0x8a618
    assert call(0x142ea,4)==0 and t.m.mem_read(0x8b080,5116)==snapshot
    return dict(thread_stack_requests=[4096,4096],allocator_used_after_threads=8528,
                largest_further_payload_under_test=2652,rejected_payload=2656)
def legacy():
    flash=bytearray(b'\xff'*SIZE)
    for v in (1,2):
        for p in range(4):
            head=b'NSL1'+PACK(1)+bytes((p,1,v,0))+colors(p)
            if v==2:head+=bytes([11,32,8,1])
            record=head+PACK(zlib.crc32(head))+b'CMit'
            flash[p*16384:p*16384+len(record)]=record
        for p in range(4):
            t=Test(bytes(flash));t.put(ACTIVE,p,1)
            meta=t.op(0,p)
            assert not meta[4] and meta[9:14]==bytes([1,0,100,50,0] if v==1 else [1,11,32,8,1])
            assert t.read(p)==colors(p) and not t.mod and t.flash()==flash
            t.task(100000)
            assert t.waits==[4] and t.pins&0xc00==0xc00
            assert t.request(bytes([17,2,p,0,1])+b'NSL1')[5]==1
            t.save(colors(p),p,1,tune=(5,32,8,1))
            assert t.flash()[:65536]==flash[:65536]
            r=Test(t.flash());r.put(ACTIVE,p,1)
            meta=r.op(0,p)
            assert meta[4]==1 and meta[9:14]==bytes([1,5,32,8,1]) and r.read(p)==colors(p)
    t=Test()
    for bad in [(1,50,50,0),(0,101,50,0),(5,50,101,0),(5,50,50,2)]:
        t.save(colors(),tune=bad,expected=1)
    t.stage(colors())
    crc=zlib.crc32(bytes([0,1,2,0])+colors()+bytes([5,25,100,0]))
    t.op(3,data=PACK(crc)+bytes([5,26,100,0]),expected=4)
    assert not t.mod
    print('Four v1 and four v2 migration, invalid metadata and CRC cases passed')

def animate():
    # Feed the actual JS client into the linked vendor dispatch. The Node
    # process also projects a deterministic local preview for every LED.
    js=r"""
    require('./js/lighting/ns-led.js');
    require('./js/lighting/max-preview.js');
    const stream=require('node:readline').createInterface({input:process.stdin})[Symbol.asyncIterator]();
    const transact=async frame=>{
      console.log(JSON.stringify({frame}));
      return new Uint8Array(JSON.parse((await stream.next()).value));
    };
    async function main(){
      const colors=Array.from({length:136},(_,i)=>'#'+[0,1,2].map(k=>((i*3+k)*37%256).toString(16).padStart(2,'0')).join(''));
      for(const effect of AE64NSLed.effects.keys()) {
        const profile=effect%4;
        console.log(JSON.stringify({profile}));
        const client=AE64NSLed.client({transact},profile,()=>{},true);
        for(const [brightness,speed,paint] of [[100,0,false],[37,56,true],[0,100,false],[75,100,false]]){
          const d={enabled:true,effect,brightness,speed,paint,colors};
          await client.save(d);
          const frames=[];
          for(let f=0;f<8;f++){
            const delta=Math.floor(f*400000/24000)*(8+Math.floor(speed*2/5));
            const rings=[{x:8,y:8,age:delta},{x:110,y:72,age:delta}];
            frames.push(AE64MaxPreview.grid.flatMap((p,i)=>AE64MaxPreview.color(d,i,delta>>8,rings)));
          }
          console.log(JSON.stringify({effect,brightness,speed,paint,frames}));
        }
      }
      process.exit(0);
    }
    main().catch(e=>{console.error(e);process.exit(1)});
    """
    t=Test();requests=pairs=0;seen=set()
    with subprocess.Popen(['node','-e',js],cwd=ROOT,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as child:
        while line:=child.stdout.readline():
            cmd=json.loads(line)
            if 'profile' in cmd:
                p=cmd['profile'];t.put(ACTIVE,p,1)
            elif 'frame' in cmd:
                frame=bytes(cmd['frame'])
                assert frame[0]==17 and frame[2]==p and frame[5:9]==b'NSL2'
                print(json.dumps(list(t.request(frame))),file=child.stdin,flush=True)
                requests+=1
            else:
                effect=cmd['effect'];seen.add(effect)
                r=Test(t.flash());r.put(ACTIVE,p,1)
                for k in (21,111):r.put(0x836d0+72*k+9,1,1) # Esc and Space
                sequence=[]
                for f,expected in enumerate(cmd['frames']):
                    for bank in (0,1):
                        start=f*400000+bank*200000
                        for dt in (0,2400,16800,96000):r.task(start+dt)
                        expected_bytes=wire(bytes(expected[bank*204:bank*204+204]))
                        actual=[x for x in r.tx if x[1]==0][-1]
                        assert actual[0]==start+16800 and actual[2]&0xc00==(0x400 if bank else 0x800)
                        assert actual[3]==expected_bytes,(effect,cmd['speed'],f,bank,next((i,a,b)for i,(a,b)in enumerate(zip(actual[3],expected_bytes))if a!=b))
                    pairs+=1
                    sequence.append(bytes(expected))
                assert len([x for x in r.tx if x[1]==0])==16
                if effect and cmd['brightness']:
                    assert len(set(sequence))>1 and any(x[:204]!=x[204:] for x in sequence)
                if not cmd['brightness']:assert not any(map(any,sequence))
        assert child.wait()==0
    assert seen==set(MODES)
    print('Linked client requests',requests,'Paired preview frames',pairs)
    return dict(requests=requests,frame_pairs=pairs,pixels=pairs*136)

def stress():
    stats={}
    for mode in MODES:
        t=Test();t.save(colors(),tune=(mode,75,100,0))
        # Exercise real key latches and saturate the ring set.
        for k in range(21,35):t.put(0x836d0+72*k+9,1,1)
        for now in (0,2400,16800,96000):t.task(now)
        hits=[0]
        def count(*a):hits[0]+=1
        h=t.m.hook_add(uc.UC_HOOK_CODE,count)
        t.task(200000)
        t.m.hook_del(h)
        stats[mode]=hits[0]
        if mode==20:
            assert t.get(int(MAN['symbols']['motion'],16)+144,1)==12
        for dt in (2400,16800,96000):t.task(200000+dt)
        for i in range(2,120):
            for dt in (0,2400,16800,96000):t.task(i*200000+dt)
        if mode==0:
            for dt in (0,2400,16800,96000):t.task(120*200000+dt)
            hits[0]=0
            h=t.m.hook_add(uc.UC_HOOK_CODE,count)
            t.task(121*200000)
            t.m.hook_del(h)
            stats['cached']=hits[0]
            assert 0<hits[0]<stats[0]<25632
        assert len([x for x in t.tx if x[1]==0])==(121 if mode==0 else 120) and any(x[1]==1 for x in t.tx)
        assert all(pin&0xc00!=0xc00 for _,pin,_,_ in t.events)
    print('Sampled south task instructions',stats)
    return stats

if __name__=='__main__':
    result=test()
    legacy()
    result.update(legacy_profiles=8,rotation_boundaries=rotation_cuts(),allocator_probe=allocator(),animation_checks=animate(),sample_south_instructions=stress())
    assert H(OUT.read_bytes())==result['sha256']
    (HERE/'verification.json').write_text(json.dumps(result,indent=2)+'\n')
    print('Passed',H(BIN))
