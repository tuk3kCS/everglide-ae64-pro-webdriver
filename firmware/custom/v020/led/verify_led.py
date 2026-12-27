"""Linked v0.20 RGB, Fn and journal replay. Python 3 + Unicorn + pyelftools + Node."""
from pathlib import Path
from elftools.elf.elffile import ELFFile
from hashlib import sha256
import json, sys, struct, zlib, random
if not __debug__:
    raise SystemExit("Run with assertions enabled")
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parents[1]/'v018'))
import verify as base
import led
from unicorn.riscv_const import UC_RISCV_REG_A0, UC_RISCV_REG_PC, UC_RISCV_REG_RA

APP=base.APP
DEFAULT=HERE.parent/'AE64-Pro-v0.20.elf'
def bind(elf):
    global sym,sz
    with elf.open('rb') as f:
        table=ELFFile(f).get_section_by_name('.symtab')
        sym={s.name:s['st_value'] for s in table.iter_symbols()}
        sz={s.name:s['st_size'] for s in table.iter_symbols()}
    blob=elf.with_suffix('.candidate').read_bytes()
    src=base.BASE.read_bytes()
    for off,was,name,rd in led.patches():
        raw=int.from_bytes(blob[off:off+4],'little')
        assert src[off:off+4].hex()==was and raw&127==111 and (raw>>7)&31==rd
        n=(raw>>31)<<20|(raw>>12&255)<<12|(raw>>20&1)<<11|(raw>>21&1023)<<1
        assert APP+off+(n if n<1<<20 else n-(1<<21))==sym[name],name
    for k,v in led.symbols().items():
        if k in sym:assert sym[k]==v,k
    base.BIN=blob
    jump=base.jump
    base.jump=lambda off:sym['ns_init'] if off==0x106be else jump(off)
    base.Test=Board
    if elf==DEFAULT:
        assert struct.unpack_from('<II',blob,12)==(len(blob)-4096,zlib.crc32(blob[4096:]))
        assert sym['stock_vendor_reply']==APP+0x101e8
        assert sym['__state_start']>=0x8ac7c and sym['__state_end']<=0x8c47c
        with elf.open('rb') as f:
            for sec in ELFFile(f).iter_sections():
                if sec['sh_flags']&2 and sec['sh_type']!='SHT_NOBITS' and sec['sh_size']:
                    off=sec['sh_addr']-APP
                    assert off>=0 and sec.data()==blob[off:off+sec['sh_size']],sec.name
    return sha256(blob).hexdigest()

class Board(base.Test):
    def stub(self,m,pc,size,data):
        if pc==APP+0x101e8 and getattr(self,'full',False):return
        super().stub(m,pc,size,data)
    def call(self,addr,*args):
        if addr==sym['ns_init']:
            self.m.mem_map(0x800a0000,0x20000)
            self.m.mem_write(0x800a0000,b'\xff'*0x20000)
            self.m.mem_write(0x8ac7c,bytes(0x8c47c-0x8ac7c))
        super().call(addr,*args)
    def platform(self,pc,callback):
        def stub(m,addr,size,_):
            callback(*[m.reg_read(UC_RISCV_REG_A0+i) for i in range(3)])
            m.reg_write(UC_RISCV_REG_A0,0)
            m.reg_write(UC_RISCV_REG_PC,m.reg_read(UC_RISCV_REG_RA))
        self.m.hook_add(base.uc.UC_HOOK_CODE,stub,begin=pc,end=pc)
    def start_usb(self):
        for name in ('stock_add_interface','stock_add_endpoint','stock_usb_initialize'):
            self.platform(sym[name],lambda *_:None)
        self.call(sym['board_usb_initialize'],0,0xf4100000,0)
        self.call(APP+0x10186)
        assert self.get(0x8de00)==0x81cb4 and self.get(0x8de08)==0x820b4
        def send(a,n,_):
            assert n==64 and a==0x81bf4
            self.resp.append(bytes(self.m.mem_read(a,n)))
        self.platform(APP+0x15b1c,send)
        self.full=True
    def request(self,data):
        if getattr(self,'full',False):
            self.m.mem_write(0x90000,data.ljust(64,b'\0'))
            self.call(APP+0x101c2,0x90000)
            self.call(APP+0x10558)
            assert len(self.resp)==1
            for a in (0x8ddfc,0x8de04):assert self.get(a,1)==self.get(a+1,1)
            return self.resp.pop()
        self.m.mem_write(0x81c74,data.ljust(64,b'\0'))
        self.call(sym['ns_command'],0x81c74,0x81c34)
        assert self.m.reg_read(UC_RISCV_REG_A0)==1
        return bytes(self.m.mem_read(0x81c34,64))

def encoder():
    # Compare each slot against the original 013 color conversion and bit loop.
    a,b=Board(),Board()
    a.m.mem_write(APP+0xc83a,base.BASE.read_bytes()[0xc83a:0xc83e])
    randoms=random.Random(819)
    count=0
    for ch,n,ptr in [(0,68,0x8cea0),(1,38,0x8cb0c)]:
        for j in range(n):
            for color in [0,0xffffffff,randoms.getrandbits(32),randoms.getrandbits(24)]:
                for t in (a,b):
                    t.call(APP+0xc7a0,j,color,0x81b38+48*ch)
                loc=ptr+j*24
                assert a.m.mem_read(loc,24)==b.m.mem_read(loc,24),(ch,j,color)
                count+=1
    print('Stock GRB parity',count)
    return count

def overlap():
    count=0
    for mode,pc in [(18,0xbdec),(19,0xc0ce)]:
        for palette in (0,1):
            t=Board();fx=0x816e8
            t.put(0x81b38+6,mode,1);t.put(0x81b38+10,palette,1)
            t.put(fx+16,0x55010203)
            t.call(APP+0xb936,0x81b38,fx)
            assert t.get(fx+0xa6,2)==0
            for key in [21+3,21+10]:t.put(0x836d0+72*key+9,1,1)
            for i in range(9):
                t.call(APP+pc,0x81b38,fx)
                assert t.get(fx+0xa6,2)==2
                assert t.get(fx)==100
                count+=1
            pixels=[t.get(0x8db9c+4*j) for j in range(90)]
            assert pixels[18]!=0x55010203 and pixels[25]!=0x55010203
            assert (pixels[33]==0x55010203)==(mode==18)
            for key in range(21,35):t.put(0x836d0+72*key+9,1,1)
            t.call(APP+pc,0x81b38,fx)
            assert t.get(fx+0xa6,2)==12
    print('Main L19 / L20 overlapping waves',count)
    return count

def fn_image(profile):
    head=b'FNR2'+struct.pack('<BBHI',2,profile,544,5)
    raw=b''.join(struct.pack('<H',c)*90 for c in (0xf800,0x07e0,0x001f))+bytes([7,0,0,0])
    return head+base.PACK(zlib.crc32(head+raw))+raw

def layers():
    t=Board();fn=fn_image(0)
    t.m.mem_write(0x800b3700,fn)
    t.save(base.colors())
    now=0
    for i,color in enumerate([0xffff0000,0xff00ff00,0xff0000ff],1):
        for dt in (0,2400,16800,96000):t.task(now+dt)
        main=[f for f in t.tx if f[1]==0]
        assert main[-1][0]==now+16800 and main[-1][3]==base.wire(base.colors()[:204])
        t.put(0x836b5,i,1);t.put(0x8de1c,0x20)
        t.put(0x8dd88,0)
        t.task(now+200000)
        assert t.pins&0xc00==0xc00
        assert bytes(t.m.mem_read(0x8db9c,360))==base.PACK(color)*90
        t.put(0x836b5,0,1);t.put(0x8de1c,0)
        now+=400000
    assert t.m.mem_read(0x800b3700,len(fn))==fn
    print('Fn1–3 palette and return to split RGB')
    return 3

def trailers():
    # Exercise the actual 013 keymap load and save paths with only the
    # platform calls and debug print stubbed. The LED journal is separate.
    for p in range(4):
        t=Board()
        t.put(base.ACTIVE,p,1)
        t.save(base.colors(p),p)
        old=t.flash()
        slot=0x800b2000+0x4000*p
        matrix=bytes([0x55,0x22,0x77,0xff])*90
        header=b'MRG1'+struct.pack('<BBHI',1,p,360,2)
        main=header+base.PACK(zlib.crc32(header+matrix))+matrix
        layer=fn_image(p)
        stock=bytes.fromhex('0805252025062620')+bytes(5796)
        t.m.mem_write(slot,stock)
        t.m.mem_write(slot+0x1700,layer)
        t.m.mem_write(slot+0x1d20,main)
        writes=[]
        def erase(a,n,_):
            assert a==slot and n==8192
            writes.append((a,n))
            t.m.mem_write(a,b'\xff'*n)
        def program(a,n,src):
            assert slot<=a<a+n<=slot+8192 and not (a|n|src)&3
            assert t.m.mem_read(a,n)==b'\xff'*n
            writes.append((a,n))
            t.m.mem_write(a,bytes(t.m.mem_read(src,n)))
        t.platform(APP+0x1969e,lambda *_:None)
        t.platform(APP+0x15900,erase)
        t.platform(APP+0x1592a,program)
        # v0.20 must not depend on custom trailers while early emergency
        # USB is being selected. Start the board before checking overlay restore.
        t.call(APP+0xd2ac)
        assert t.m.mem_read(0x8da34,360)!=matrix
        t.start_usb()
        t.m.mem_write(0x8da34,bytes(360))
        t.call(APP+0xd2ac)
        assert t.m.mem_read(0x8da34,360)==matrix
        t.call(APP+0xd3e8)
        assert writes[:3]==[(slot,8192),(slot+8,5796),(slot,8)]
        for off,content in [(0,stock),(0x1700,layer),(0x1d20,main)]:
            assert t.m.mem_read(slot+off,len(content))==content
        assert t.flash()==old
    print('Native save and reload with independent RGB and Fn records',4)
    return 4

def dispatch():
    t=Board();t.start_usb()
    raw=base.colors(11)
    t.save(raw,tune=(20,67,89,1))
    assert t.read(0)==raw and t.op(0)[9:14]==bytes([1,20,67,89,1])
    print('Native command and reply rings with endpoint submission stub verified')
    return True

def amber():
    t=Board()
    t.save(base.colors())
    # The final three fields are a 32-bit tick, four one-byte metadata
    # fields and a 32-bit enum. Trigger safe boot's first amber interval.
    end=sym['boot']+sz['boot']
    t.put(end-4,1);t.put(end-12,100)
    t.task(0)
    assert bytes(t.m.mem_read(0x8db9c,360))==base.PACK(0xffff8c00)*90
    for dt in (0,2400,16800):t.task(24000000+dt)
    assert [q for q in t.tx if q[1]==0][-1][3]==base.wire(base.colors()[:204])
    print('Safe-mode amber then split lighting')
    return True

def cadence():
    t=Board();t.save(base.colors())
    t.put(0x8dd94,0x12345678)
    for i in range(120):
        for dt in (0,2399,2400,16799,16800,96000):t.task(200000*i+dt)
    main=[q for q in t.tx if q[1]==0]
    assert len(main)==120 and t.get(0x8dd94)==0x12345678
    for i,(timestamp,_,pins,raw) in enumerate(main):
        assert timestamp==i*200000+16800 and pins&0xc00==(0x400 if i&1 else 0x800)
        assert raw==base.wire(base.colors()[204*(i&1):204*(1+(i&1))])
    t.put(base.CHEN,1);t.task(24000000)
    t.put(base.CHEN,0);t.put(base.SPI+0x4000,1);t.task(24002000)
    t.put(base.SPI+0x4000,0)
    assert len([q for q in t.tx if q[1]==0])==120
    count=[0]
    def count_insn(*args):count[0]+=1
    h=t.m.hook_add(base.uc.UC_HOOK_CODE,count_insn)
    t.task(24008000)
    t.m.hook_del(h)
    print('Static half-frame task instructions',count[0])
    return dict(submissions=len(main),static_task_instructions=count[0])

def rates():
    # Use the actual JS client and both native rings to program all four rates.
    import subprocess
    script=r"""
    require('./js/lighting/ns-led.js');
    const stream=require('node:readline').createInterface({input:process.stdin})[Symbol.asyncIterator]();
    const transact=async frame=>{
      console.log(JSON.stringify(frame));
      return new Uint8Array(JSON.parse((await stream.next()).value));
    };
    async function main() {
      const client=AE64NSLed.client({transact},0,()=>{},true,true);
      for (const [slot,rate] of AE64NSLed.rates.entries()) {
        if(await client.readRate(slot)!==60)throw Error("default");
        await client.setRate(slot,rate);
      }
      process.exit(0);
    }
    main().catch(e=>{console.error(e);process.exit(1)});
    """
    t=BrowserBoard()
    with subprocess.Popen(['node','-e',script],cwd=base.ROOT,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as child:
        while line:=child.stdout.readline():
            q=bytes(json.loads(line))
            assert q[0]==17 and q[1] in (5,6)
            print(json.dumps(list(t.request(q))),file=child.stdin,flush=True)
        assert child.wait()==0
    def probe(slot,rate,p=0,corrupt=0):
        q=bytes([17,6,p,slot,0])+b'NSL2'+bytes([rate])
        return t.request(q+base.PACK(zlib.crc32(q[1:])^corrupt))[5]
    for invalid in (0,1,59,61,74,76,89,91,119,121,255):assert probe(1,invalid)==1
    assert probe(4,75)==1 and probe(0,90,1)==2 and probe(1,90,corrupt=1)==4
    t.put(0x8de20,0x80)
    assert probe(1,120)==2
    t.put(0x8de20,0)
    assert not t.mod and t.flash()==bytes([255])*base.SIZE
    for p,rate in enumerate([60,75,90,120]):
        t.put(base.ACTIVE,p,1)
        assert t.request(bytes([17,5,p,p,0])+b'NSL2')[9]==rate
        t.save(base.colors(p),p)
    # Reset should leave the palette intact but always restore the 60 Hz default.
    cold=Board(t.flash())
    for p in range(4):
        assert cold.request(bytes([17,5,0,p,0])+b'NSL2')[9]==60
    start=0xffff0000
    results={}
    for p,rate in enumerate([60,75,90,120]):
        t.put(base.ACTIVE,p,1);t.tx.clear()
        for i in range(2*rate):
            at=start+i*12000000//rate
            for dt in (0,2399,2400,16799,16800,96000):t.task(at+dt)
        main=[q for q in t.tx if q[1]==0]
        assert len(main)==2*rate and any(q[1] for q in t.tx)
        for j,(at,_,pins,payload) in enumerate(main):
            assert at==start+j*12000000//rate+16800
            assert pins&0xc00==(0x400 if j&1 else 0x800)
            assert payload==base.wire(base.colors(p)[204*(j&1):204*(1+(j&1))])
        results[rate]=len(main)
        start+=24000000
    before=t.flash()
    assert probe(3,60,3)==0
    assert before==t.flash()
    print('Per-bank target and modeled total submissions',results)
    return results

def allocator():
    # Replay RTOS heap creation with both stock threads. A failed request
    # must not modify the extension state or the neighboring native data.
    t=Board()
    def run(offset,*args):
        t.call(APP+offset,*args)
        return t.m.reg_read(UC_RISCV_REG_A0)
    snapshot=t.m.mem_read(0x8ac7c,6144)
    assert run(0x13508)==0
    assert run(0x14e94,0x8003b3dc,APP+0x13656,0,4096,10,20)==0x884c8
    assert run(0x14e94,0x8003aff4,APP+0x105ec,0,4096,0,1)==0x89570
    assert t.get(0x8847c+40)==8528
    assert run(0x142ea,1628)==0 and run(0x142ea,1624)==0x8a618
    assert run(0x142ea,4)==0 and t.m.mem_read(0x8ac7c,6144)==snapshot
    return dict(span=10240,thread_bytes=8528,additional_payload=1624,
                led_static_bytes=sz['s']+sz['motion'],static_bytes=sym['__state_end']-0x8ac7c,
                initial_padding=sym['__state_start']-0x8ac7c)

def damaged():
    t=Board();t.save(base.colors())
    good=t.flash()
    for n in (4,base.BODY):
        t=Board(good);t.fail=n;t.save(base.colors(1),expected=6)
        reboot=Board(t.flash())
        assert reboot.op(0)[9]==2 and reboot.op(0)[14] and reboot.read(0)==base.colors()
        reboot.save(base.colors(2),expected=5)
        assert not reboot.mod
    for offset in (0,427,511,4096,5024,7680,8191):
        flash=bytearray(b'\xff'*base.SIZE)
        flash[65536+offset]=4
        t=Board(bytes(flash))
        t.save(base.colors(),expected=5)
        assert not t.mod and t.flash()==flash
    return dict(torn=2,foreign=7)

def rotation_memory():
    """Sample stack and source ownership at every modeled program service."""
    from unicorn.riscv_const import UC_RISCV_REG_SP, UC_RISCV_REG_A3
    assert sz["s"]+sz["motion"]<=1024
    seed=Board()
    for i in range(13):
        seed.put(base.ACTIVE,i%4,1)
        seed.save(base.colors(i),i%4)

    class RotationBoard(BrowserBoard):
        def stub(self,m,pc,size,data):
            if pc==base.PROGRAM:
                assert not m.reg_read(base.UC_RISCV_REG_MSTATUS)&8
                src,off,n=(m.reg_read(UC_RISCV_REG_A3+i) for i in range(3))
                sp=m.reg_read(UC_RISCV_REG_SP)
                assert 0x98c00-2048 <= sp < 0x98c00 and not sp%16
                assert n in (base.BODY,4) and src%4==0
                assert 0xd0000<=off<off+n<=0xd2000
                if len(self.samples)<6:
                    assert sp<=src<src+n<=0x98c00  # lifetime spans both programs
                else:
                    assert sym['s']<=src<src+n<=sym['s']+432  # upload
                if n==4:
                    assert src==self.samples[-1][0]+base.BODY
                self.samples.append((src,off,n,0x98c00-sp))
            super().stub(m,pc,size,data)
    t=RotationBoard(seed.flash())
    t.samples=[]
    t.save(base.colors(70))
    assert len(t.samples)==8
    assert [n for _,_,n,_ in t.samples]==[428,4]*4
    assert [(off+0x80000000,n) for _,off,n,_ in t.samples]==t.mod[1:]
    return dict(program_sources_verified=len(t.samples),carry_programs=6,
                sampled_program_stack_bytes=max(row[3] for row in t.samples),
                note="Vendor queue replay at ROM program entry only. No physical high-water measurement.")

def profile_switches():
    """Switch at every modeled erase/program boundary, without cutting power."""
    changes = [(base.ACTIVE,1),(0x8de20,0x80),(0x8de1c,0x04),(0x8de1c,0x80)]
    body = base.BODY
    assert body == 428
    cases = retries = 0
    initial = Board()
    latest = {}
    # Direct append, rotation into a blank page, then rotations in both
    # directions with an obsolete page that must be erased.
    for seed in range(18):
        key = seed%4
        initial.put(base.ACTIVE,key,1)
        initial.save(base.colors(seed),key)
        latest[key] = seed
        if seed+1 not in (4,8,13,18):
            continue
        image = initial.flash()
        control = Board(image)
        control.save(base.colors(61))
        ops = [n for _,n in control.mod]
        assert ops == ([body,4] if seed==3 else ([] if seed==7 else [4096])+[body,4]*4)
        for cut, size in enumerate(ops,1):
            for addr,flag in changes:
                t = Board(image)
                def inject(_):
                    if len(t.mod)==cut:
                        t.put(addr,flag,1 if addr==base.ACTIVE else 4)
                t.after_mod = inject
                t.save(base.colors(61),expected=2)
                # Finish a verified body only. No subsequent append may start.
                stop = cut + (size==body)
                assert t.mod == control.mod[:stop], (seed,cut,addr,t.mod)
                snapshot = t.flash()
                assert snapshot[:65536] == image[:65536]
                expected = latest.copy()
                if stop == len(ops):
                    expected[0] = 61
                reboot = Board(snapshot)
                for p in range(4):
                    reboot.put(base.ACTIVE,p,1)
                    meta = reboot.op(0,p)
                    assert meta[9]==1 and meta[4] and not meta[14]
                    assert reboot.read(p) == base.colors(expected[p]), (seed,cut,addr,p)
                # Resume even when the user saves a different profile first.
                # Every still-live head has to survive a partial rotation.
                p = cases%4
                reboot.put(base.ACTIVE,p,1)
                reboot.save(base.colors(80+p),p)
                expected[p] = 80+p
                again = Board(reboot.flash())
                for p in range(4):
                    again.put(base.ACTIVE,p,1)
                    assert again.op(0,p)[9] == 1
                    assert again.read(p) == base.colors(expected[p])
                cases += 1
                retries += 1

    # A damaged write still fails closed, even during a switch. Unrecognized
    # contents in the seal/padding must never be overwritten.
    for offset in (0,body-1,body,511):
        t = Board()
        def contaminate(_):
            if len(t.mod)==1:
                slot=t.mod[0][0]
                t.put(slot+offset,t.get(slot+offset,1)^1,1)
                t.put(base.ACTIVE,1,1)
        t.after_mod=contaminate
        t.save(base.colors(),expected=6)
        assert len(t.mod)==1 and t.mod[0][1]==body
        cold=Board(t.flash())
        cold.save(base.colors(1),expected=5)
        assert not cold.mod
    assert cases==112
    return dict(switches=cases,resumed_writes=retries,contaminated_slots=4)

class BrowserBoard(Board):
    def request(self,data):
        if not getattr(self,'full',False):self.start_usb()
        return super().request(data)

def run(elf):
    result=dict(sha256=bind(elf),hardware=False)
    result.update(encoder=encoder(),overlap=overlap(),layers=layers())
    result.update(amber=amber(),full_dispatch=dispatch(),trailers=trailers(),cadence=cadence())
    result.update(allocator=allocator(),damage=damaged(),rates=rates(),rotation_memory=rotation_memory())
    base.legacy()
    result.update(legacy_profiles=8,rotation_boundaries=base.rotation_cuts(),profile_switches=profile_switches())
    base.Test=BrowserBoard
    result.update(animations=base.animate())
    assert result["sha256"]==sha256(elf.with_suffix(".candidate").read_bytes()).hexdigest()
    return result

if __name__=='__main__':
    data=run(DEFAULT)
    (HERE/'verification.json').write_text(json.dumps(data,indent=2)+'\n')
    print(data)
