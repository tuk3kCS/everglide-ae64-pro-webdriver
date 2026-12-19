"""Offline XS117 v0.19.4 owner and arbitration regression tests. Requires unicorn 2.1.4."""
import itertools
import math
import random
import json
import struct
import hashlib
from pathlib import Path
import unicorn as uc
from unicorn import riscv_const as reg
from input import patches, substitutions

HERE=Path(__file__).resolve().parent
APP,STOP,REQ,RESP=0x80020000,0x70000000,0x81c74,0x81c34
CFG,LATCH,GROUP=0x85a40,0x836d0,0x806f0
FN,LEDGER,COUNT=0x836b5,0x810e8,0x8dd10
CLOCK=0x8de40
NATIVE=next(HERE.parents[2].glob('XS117*_v0.1.3.0_*.bin')).read_bytes()
assert hashlib.sha256(NATIVE).hexdigest()=='f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81'
KEYS=[k for k,s in enumerate(struct.unpack_from('<126H',NATIVE,0x1d5a0)) if s!=65535]
def pos(k):return divmod(k,21)
def key(k):return LATCH+72*k
def cfg(k):return CFG+46*k
def owner(k):return KEYS.index(k)+1
def bit(k):return 1<<(owner(k)-1)
def ledger(k,code):return (code,owner(k))
def group(k):return GROUP+20*k

class Board:
    def __init__(self,data,syms,fields=None):
        u=self.u=uc.Uc(uc.UC_ARCH_RISCV,uc.UC_MODE_RISCV32)
        for a,n in ((APP,0x40000),(0x80000,0x20000),(STOP,4096),(0x800b0000,65536),(0xe6000000,4096)):
            u.mem_map(a,n)
        self.put=u.mem_write
        self.put(APP,data)
        self.syms=syms
        self.sels=struct.unpack_from('<126H',NATIVE,0x1d5a0)
        self.fields=fields
        self.put(0x800b0000,b'\xff'*65536)
        for off,expected,symbol,rd in patches() if syms else ():
            w=struct.unpack_from('<I',data,off)[0]
            delta=((w>>31)<<20)|((w>>12&255)<<12)|((w>>20&1)<<11)|((w>>21&1023)<<1)
            assert NATIVE[off:off+4].hex()==expected and (w&4095)==(111|(rd<<7))
            assert delta<1<<20 and APP+off+delta==syms[symbol]
        for off,pre,post,_ in substitutions() if syms else ():
            n=len(bytes.fromhex(pre))
            assert NATIVE[off:off+n].hex()==pre and data[off:off+n].hex()==post
        def capture(u,pc,*args):
            u.reg_write(reg.UC_RISCV_REG_PC,u.reg_read(reg.UC_RISCV_REG_RA))
        u.hook_add(uc.UC_HOOK_CODE,capture,begin=APP+0x101e8,end=APP+0x101e8)
        self.reset()
    def read(self,a,n):return bytes(self.u.mem_read(a,n))
    def get(self,a,n=1):return int.from_bytes(self.read(a,n),'little')
    def set(self,a,x,n=1):self.put(a,x.to_bytes(n,'little'))
    def reset(self):
        self.put(0x80000,bytes(0x19c00))
        for k in KEYS:self.set(key(k),1)
        self.set(0x836cc,1)
        if self.fields:
            self.set(self.fields['initialized'],1)
            self.set(self.fields['key_context'],255)
    def call(self,entry,*args):
        u=self.u
        for r,v in [(reg.UC_RISCV_REG_GP,0x80b00),(reg.UC_RISCV_REG_SP,0x99000),
                    (reg.UC_RISCV_REG_MSTATUS,8),(reg.UC_RISCV_REG_RA,STOP)]:
            u.reg_write(r,v)
        for i,v in enumerate(args):u.reg_write(reg.UC_RISCV_REG_A0+i,v)
        try:u.emu_start(self.syms[entry] if isinstance(entry,str) else APP+entry,STOP,count=1000000)
        except uc.UcError as e:raise RuntimeError((entry,hex(u.reg_read(reg.UC_RISCV_REG_PC)))) from e
        assert u.reg_read(reg.UC_RISCV_REG_PC)==STOP and u.reg_read(reg.UC_RISCV_REG_SP)==0x99000
        assert u.reg_read(reg.UC_RISCV_REG_MSTATUS)&8
        return u.reg_read(reg.UC_RISCV_REG_A0)
    def request(self,p):
        self.put(REQ,p.ljust(64,b'\0'))
        self.call(0x104be)
        return self.read(RESP,64)
    def tick(self,keys,held):
        for i,k in enumerate(keys):
            a=key(k)
            prev,event=self.read(a+8,2)
            down=held>>i&1
            ev=(2 if prev else 1) if down else (11 if prev else 0)
            self.set(a,self.get(a)|(128 if event!=ev else 0))
            self.put(a+8,bytes((down,ev)))
        self.call('input_rebuild')
        self.call('board_key_process_hook')
        return self.ledger()
    def ledger(self):
        n=self.get(COUNT,4)
        assert n<=128
        return [tuple(self.read(LEDGER+2*i,2)) for i in range(n)]

def triple(b,keys=(23,43,45),codes=(26,4,7),rule=0):
    modes=((0,0,0),(1,2,2),(2,1,2),(3,3,3))[rule]
    for order,mode in zip(((0,1,2),(1,0,2),(2,1,0) if rule==2 else (2,0,1)),modes):
        x,y,z=order
        p=struct.pack('<9B4HB',6,2,*pos(keys[x]),10,*pos(keys[y]),*pos(keys[z]),
                      codes[x],codes[y],codes[z],25,mode)
        assert b.request(p)[4:18]==p[4:18]
def pair(b,keys,codes,rule=0):
    for k,o,c,d in [(keys[0],keys[1],*codes),(keys[1],keys[0],*codes[::-1])]:
        p=struct.pack('<7B3HB',6,2,*pos(k),6,*pos(o),c,d,0,rule)
        assert b.request(p)[4:14]==p[4:14]

def elf_layout(path):
    from elftools.elf.elffile import ELFFile
    with path.open('rb') as file:
        elf=ELFFile(file)
        syms={s.name:s.entry.st_value for s in elf.get_section_by_name('.symtab').iter_symbols()}
        attrs={}
        for cu in elf.get_dwarf_info().iter_CUs():
            for die in cu.iter_DIEs():
                if die.tag!='DW_TAG_structure_type':continue
                name=die.attributes.get('DW_AT_name')
                if not name or name.value!=b'board_state':continue
                for m in die.iter_children():
                    if m.tag!='DW_TAG_member':continue
                    attrs[m.attributes['DW_AT_name'].value.decode()]=syms['state']+m.attributes['DW_AT_data_member_location'].value
            if attrs:break
    assert attrs and syms['state']>=0x8847c
    return syms,attrs

def linked():
    data=(HERE.parent/'AE64-Pro-v0.19.4.candidate').read_bytes()
    syms,attrs=elf_layout(HERE.parent/'AE64-Pro-v0.19.4.elf')
    return Board(data,syms,attrs),hashlib.sha256(data).hexdigest()

def permutations(b):
    # Exercise all six permutations against the row-major winner, then all
    # press orders and reverse release orders.
    codes=(26,4,7)
    n=0
    for ks in itertools.permutations((23,43,45)):
        for rule in range(4):
            b.reset();triple(b,ks,codes,rule)
            for order in itertools.permutations(range(3)):
                assert b.tick(ks,0)==[]
                active=[]
                for i in order+order[::-1]:
                    if i in active:active.remove(i)
                    else:active.append(i)
                    expected=[]
                    if active and (rule!=3 or len(active)==1):
                        winner=rule-1 if rule in (1,2) and rule-1 in active else active[-1]
                        expected=[ledger(ks[winner],codes[winner])]
                    actual=b.tick(ks,sum(1<<j for j in active))
                    assert actual==expected,(ks,rule,order,active,actual,expected)
                    n+=1
    return n

def fn(b):
    n=0
    for layer in (1,2,3):
        for variant in range(9):
            for released in (True,False):
                ks=(23,43,45)
                b.reset()
                for k,x in [(23,26 if not variant else 5),(43,6),(45,0xf100+layer)]:
                    b.put(cfg(k),struct.pack('<4H',x,18,19,20))
                if 1<=variant<=4:pair(b,(23,43),(26,4),variant-1)
                if variant>=5:triple(b,(23,43,44),rule=variant-5)
                assert not b.tick(ks,0)
                for mask in (1,5,5,5):
                    actual=b.tick(ks,mask)
                    assert actual==[ledger(23,26)],(layer,variant,mask,actual)
                assert b.get(FN)==layer
                if released:
                    assert b.tick(ks,4)==[]
                    assert b.tick(ks,4)==[]
                else:
                    for mask in (1,1,1):assert b.tick(ks,mask)==[ledger(23,26)]
                assert b.tick(ks,0)==[] and b.get(FN)==0
                n+=1
        # Press a different action on Fn, keep it through a return to a
        # configured Main triple, and ensure release clears that Fn action.
        b.reset()
        b.put(cfg(23),struct.pack('<4H',5,18,19,20))
        b.set(cfg(45),0xf100+layer,2)
        triple(b,(23,43,44))
        for mask in (0,4,4):assert b.tick(ks,mask)==[]
        for mask in (5,5,1,1):assert b.tick(ks,mask)==[ledger(23,17+layer)]
        assert b.tick(ks,0)==[]
        n+=1
    return n

def rt(k=44,mode=1,press=180,release=220):
    return struct.pack('<5B7H',4,2,*pos(k),mode,2000,1700,2000,press,release,150,150)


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



def scanner(b):
    native=Board(NATIVE,{})
    wave=[]
    for value in [26000,24750,23000,24600,25200,24600,25300,26000,24600,22900,26000]:
        wave+=[value]*(60 if value==26000 else 12)
    for mode in (0,1,2):
        for t in (native,b):calibrate(t,mode)
        for i,x in enumerate(wave):
            for t in (native,b):
                sample(t,44,x)
                t.set(CLOCK,30007+i*7,4)
                t.call(0x7d62)
            if b.read(LATCH,126*72)!=native.read(LATCH,126*72):
                for k in KEYS:
                    if native.read(key(k),72)!=b.read(key(k),72):
                        raise AssertionError((mode,i,k,native.read(key(k),72).hex(),b.read(key(k),72).hex()))
    return len(wave)*3

def stress(b):
    rng=random.Random(819)
    native=Board(NATIVE,{})
    for t in (native,b):
        calibrate(t,1)
        triple(t)
        for i,k in enumerate(KEYS):
            t.set(cfg(k)+16,i%3)
            t.set(cfg(k)+22,i+1,2)
            t.set(cfg(k)+24,200-i,2)
    for frame in range(1024):
        for k in KEYS:
            v=rng.randrange(16000,26001)
            for t in (native,b):sample(t,k,v)
        for t in (native,b):
            t.set(CLOCK,30007+frame*7,4)
            t.call(0x7d62)
        assert native.read(LATCH,126*72)==b.read(LATCH,126*72),frame
    return 1024


def schedule_step(b):
    # Run the linked 013 scan, event-gate and dispatch slice, including
    # the stock event flag clear BEFORE dispatch (+8cd0).
    u=b.u
    for r,v in [(reg.UC_RISCV_REG_GP,0x80b00),(reg.UC_RISCV_REG_SP,0x99000),
                (reg.UC_RISCV_REG_MSTATUS,8),(reg.UC_RISCV_REG_RA,STOP)]:
        u.reg_write(r,v)
    u.emu_start(APP+0x8cbc,APP+0x8cd8,count=1000000)
    assert u.reg_read(reg.UC_RISCV_REG_PC)==APP+0x8cd8 and u.reg_read(reg.UC_RISCV_REG_SP)==0x99000

def xinput(b):
    calibrate(b,1)
    triple(b)
    f=b.fields
    m=f['mapping']
    b.call('gp_physical_config_empty',m)
    b.set(m+8,owner(43)-1) # first negative X source
    b.set(f['usb_enabled'],1)
    checks=0
    trace={}
    for i in range(172):
        if i in (0,93,127):
            mode=2 if i==93 else 1
            b.set(m+4,mode,4)
            b.call('mapping_changed')
            assert b.get(f['controller_suppression'],8)==(0 if mode==2 else bit(43))
        sample(b,23,23000 if 60<=i<143 else 26000)
        sample(b,43,23000 if 75<=i<105 or 115<=i<138 else 26000)
        b.set(CLOCK,30007+i*7,4)
        schedule_step(b)
        assert b.get(f['invalid_frames'],4)==0
        if i in (55,70,82,92,93,100,108,113,125,127,131,141,163):
            trace[i]=[b.ledger(),b.get(f['report'],2),b.get(f['keyboard_rearm'],8)]
    w=[ledger(23,26)]
    a=[ledger(43,4)]
    for i,(actual,lx,rearm) in trace.items():
        expected=[] if i in (55,163) else a if i==125 else w
        assert actual==expected,(i,actual,expected)
        assert rearm==(bit(43) if i in (93,100) else 0),(i,rearm)
        if i in (82,92,125):assert lx==0x8000,(i,lx)
        if i in (55,70,93,100,108,113,127,131,141,163):assert lx==0,(i,lx)
        checks+=1
    return dict(frames=172,snapshots=checks)

def edits(b):
    count=0
    ks=(23,43,45)
    for rule in range(4):
        for mask in range(1,8):
            b.reset();triple(b,ks,rule=rule)
            b.tick(ks,mask)
            triple(b,ks,(9,10,11),rule=3-rule)
            assert not any(u in (26,4,7) for u,_ in b.tick(ks,mask))
            for k in ks:b.request(bytes([6,2,*pos(k),0]))
            assert b.tick(ks,0)==[]
            b.reset();pair(b,ks[:2],(26,4),rule)
            b.tick(ks,mask)
            for k in ks[:2]:b.request(bytes([6,2,*pos(k),0]))
            triple(b,ks,rule=rule)
            b.tick(ks,mask)
            assert b.tick(ks,0)==[]
            b.tick(ks,mask)
            b.call('board_keyboard_reset_hook')
            assert b.ledger()==[]
            assert all(b.get(b.fields[name],8)==0 for name in
                       ('held_keys','socd_pressed','native_socd','triple_output'))
            assert not b.get(group(23)+19)
            count+=1
    return count


def partial(b):
    # 013 takes +8ac6 on an ordinary event when no triple is active.
    # A later mapped key may still have a stale zero on that partial scan.
    calibrate(b,1)
    f=b.fields
    m=f['mapping']
    b.call('gp_physical_config_empty',m)
    b.set(m+8,owner(119)-1)
    b.set(f['usb_enabled'],1)
    b.set(m+4,1,4)
    b.call('mapping_changed')
    tr=b.syms['adc_scanner_traversals']
    trace=[]
    for i in range(73):
        sample(b,23,23000 if i>=70 else 26000)
        b.set(CLOCK,30007+i*7,4)
        before=b.get(tr,4)
        if i==70:b.set(f['physical_reset_pending'],1)
        schedule_step(b)
        if i>=69:trace.append([b.get(tr,4)-before,b.get(f['physical_rearming'])])
    assert trace==[[1,0],[0,1],[0,1],[1,0]],trace
    return trace

def collisions(b):
    # Ordinary 2:1 and group member 1:2 share factory owner token 6.
    # The runtime must still distinguish two identical keyboard usages.
    count=0
    for codes in [(4,4,4),(0xe2,4,0x87)]:
        b.reset()
        b.set(cfg(43),4,2)
        ks=(23,44,45,43)
        triple(b,ks[:3],codes)
        for mask,who in [(8,None),(9,0),(11,1),(15,2),(11,1),(9,0),(8,None)]:
            expected=[ledger(43,4)]
            if who is not None:expected.append(ledger(ks[who],codes[who]))
            assert b.tick(ks,mask)==expected
            count+=1
        assert b.tick(ks,0)==[]
    return count

def main():
    if not __debug__:raise SystemExit('Run with assertions enabled')
    b,h=linked()
    manifest=json.loads((HERE.parent/'build-manifest.json').read_bytes())
    assert h==manifest['sha256']
    assert manifest['elf_sha256']==hashlib.sha256((HERE.parent/'AE64-Pro-v0.19.4.elf').read_bytes()).hexdigest()
    result=dict(sha256=h,unicorn=uc.__version__,hardware=False,
                method='RV32 synthetic RAM, stock input settings dispatch, stubbed TX enqueue',
                native_scanner_frames=scanner(b),dense_frames=stress(b),
                group_transitions=permutations(b),fn_sequences=fn(b),
                held_edits_and_resets=edits(b),owner_collisions=collisions(b),
                xinput=xinput(b),completion_and_rearm=partial(b))
    assert h==hashlib.sha256((HERE.parent/'AE64-Pro-v0.19.4.candidate').read_bytes()).hexdigest()
    (HERE/'input-verification.json').write_text(json.dumps(result,indent=2)+'\n',encoding='ascii')
    print(json.dumps(result))

if __name__=='__main__':main()
