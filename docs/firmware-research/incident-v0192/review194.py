"""Independent linked keyboard ownership check. Offline, synthetic inputs only.

From this directory run python -B review194.py. Pass v0193 for the earlier
initializer comparison only. No devices or live settings are touched.
"""
import sys, hashlib, json
from pathlib import Path
patch=sys.argv[1] if len(sys.argv)>1 else 'v0194'
assert __debug__ and patch in ('v0193','v0194')
d=Path(__file__).resolve().parents[3]/'firmware/custom'/patch
sys.path.insert(0,str(d/'input'))
from verify_ordinary import (linked,adc_init,adc_sample,KEYS,APP,reg,PC,SP,RA,uc,STOP,
    schedule_step,CLOCK,ledger,owner,CODES,I,O,init,cfg,bit,FN,key)
b,h=linked()
manifest=json.loads((d/'build-manifest.json').read_bytes())
assert manifest['sha256']==h and hashlib.sha256(next(d.glob('*.elf')).read_bytes()).hexdigest()==manifest['elf_sha256']
u=b.u
u.mem_map(0,4096)
b.put(0,b.read(APP+0x104a,4096))
def skip(u,pc,*arg):
    u.reg_write(reg.UC_RISCV_REG_A0,0)
    u.reg_write(PC,u.reg_read(RA))
for name in ('stock_add_interface','stock_add_endpoint','stock_usb_initialize'):
    pc=b.syms[name]
    b.u.hook_add(uc.UC_HOOK_CODE,skip,begin=pc,end=pc)
def pause(u,pc,*arg):u.emu_stop()
pc=b.syms['usb_persona']

b.u.mem_map(0x800a0000,65536)
b.put(0x800a0000,b'\xff'*65536)
def interrupt(k,mid=False):
    adc_init(b,0)
    b.set(b.syms['board_power_on_safe_usb_selected'],2)
    u=b.u
    for r,x in ((reg.UC_RISCV_REG_GP,0x80b00),(SP,0x99000),(reg.UC_RISCV_REG_MSTATUS,8),
                (RA,STOP),(reg.UC_RISCV_REG_A0,0),(reg.UC_RISCV_REG_A1,0xf300c000),(reg.UC_RISCV_REG_A2,b.syms['stock_usb_event'])):u.reg_write(r,x)
    if mid:
        marker=b.fields['key_context']
        assert marker < b.fields['initialized']
        hook=u.hook_add(uc.UC_HOOK_MEM_WRITE,pause,begin=marker,end=marker)
    else:
        hook=u.hook_add(uc.UC_HOOK_CODE,pause,begin=pc,end=pc)
    u.emu_start(b.syms['board_usb_initialize'],STOP,count=1000000)
    u.hook_del(hook)
    resume=u.reg_read(PC)
    if mid:
        assert b.syms['board_usb_initialize']<=resume<b.syms['board_usb_initialize']+128,hex(resume)
    else:assert resume==pc
    assert u.reg_read(reg.UC_RISCV_REG_MSTATUS)&8
    assert b.get(b.fields['initialized'])==int(mid and patch=='v0193'),(mid,k,hex(resume))
    before=u.context_save()
    adc_sample(b,k,16000)
    u.reg_write(SP,0x95000);u.reg_write(RA,STOP)
    u.emu_start(0x124,STOP,count=200000)
    assert u.reg_read(PC)==STOP
    early=b.ledger()
    u.context_restore(before)
    u.emu_start(resume,STOP,count=1000000)
    assert u.reg_read(PC)==STOP and b.get(b.fields['initialized'])
    return early
def frame(k,value,seq):
    adc_sample(b,k,value)
    b.call(0x124-APP)
    b.set(CLOCK,30500+seq*7,4)
    schedule_step(b)
def lifecycle(mid):
    n=0
    for k in KEYS:
        early=interrupt(k,mid)
        raw=(1+k//21)*(1+k%21)
        assert early==([] if patch=='v0194' else [(CODES[k],owner(k) if mid else raw)]),(k,early)
        for i in range(24):frame(k,16000,i)
        expected=[ledger(k,CODES[k])]
        if patch=='v0193' and not mid and raw!=owner(k):
            expected+=early
            n+=1
        assert sorted(b.ledger())==sorted(expected),(k,b.ledger(),expected)
        for i in range(24,70):frame(k,26000,i)
        assert b.ledger()==expected[1:],(k,b.ledger(),expected[1:])
    return dict(positions=len(KEYS),retained_after_release=n)
report=dict(sha256=h,elf_sha256=manifest['elf_sha256'],hardware=False,
    emulator='Unicorn '+uc.__version__,script_sha256=hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
    limits='Synthetic keyboard samples and IRQ placements, USB attachment and registration stubbed. No physical timing, reconnect or host-delivery claim.',
    usb_persona=lifecycle(False),mid_clear=lifecycle(True))
if patch=='v0193':
    print(json.dumps(report,indent=2))
    sys.exit(0)

def calls(keys,ids,actions):
    expected=[]
    for k in keys:
        if k in ids:
            action=actions[k]
            if action&0xf000==0x1000:
                expected.extend((224+i,owner(k)) for i in range(4) if action&(0x100<<i))
            expected.append((action&255,owner(k)))
    return sorted(expected)
def aliases():
    n=0
    for action in (18,0xe0,0x1f12):
        for layer in (1,2,3):
            for i,k in enumerate(KEYS):
                b.reset()
                other=KEYS[(i+1)%64]
                fn=KEYS[(i+2)%64]
                ks=(k,other,fn)
                b.set(cfg(fn),0xf100+layer,2)
                b.set(cfg(k),action,2)
                b.set(cfg(k)+2*layer,8,2)
                b.set(cfg(other),9,2)
                b.set(cfg(other)+2*layer,action,2)
                for mask in (1,5,5,7,6,2,2,0):
                    got=b.tick(ks,mask)
                    want=calls(ks,[p for j,p in enumerate(ks[:2]) if mask>>j&1],{k:action,other:action})
                    assert sorted(got)==want,(k,layer,action,mask,b.get(FN),got,want)
                    n+=1
                assert not b.get(b.fields['held_keys'],8) and not b.get(FN)
    return n
report['fn_alias_frames']=aliases()

def distort(context):
    handles=[]
    def clobber(u,pc,*args):
        b.set(b.fields['key_context'],context)
    for symbol in ('board_keyboard_press_hook','board_keyboard_release_hook'):
        at=b.syms[symbol]
        handles.append(u.hook_add(uc.UC_HOOK_CODE,clobber,begin=at,end=at))
    return handles

def exercise_context():
    n=0
    for invalid in (False,True):
        for i,k in enumerate(KEYS):
            other=KEYS[(i+1)%64]
            sink=255 if invalid else owner(other)-1
            handles=distort(sink)
            for a in (18,0xe1,0x1f12):
                b.reset()
                b.set(cfg(k),a,2)
                b.set(b.fields['controller_suppression'],bit(other),8)
                assert sorted(b.tick((k,),1))==calls([k],(k,),{k:a})
                assert not b.tick((k,),0)
                b.set(b.fields['controller_suppression'],bit(k),8)
                assert not b.tick((k,),1)
                assert not b.tick((k,),0)
                n+=1
            adc_init(b,0)
            b.set(b.fields['controller_suppression'],bit(other),8)
            adc_sample(b,k,16000)
            b.call(0x124-APP)
            assert b.ledger()==[ledger(k,CODES[k])]
            assert not b.get(b.fields['held_keys'],8)
            b.put(key(k)+8,bytes((1,2)))
            assert not b.tick([k],0),(k,b.ledger())
            n+=1
            adc_init(b,0)
            b.set(b.fields['controller_suppression'],bit(other),8)
            for frame_id in range(54):
                frame(k,16000 if frame_id<20 else 26000,frame_id)
                if frame_id==19:assert b.ledger()==[ledger(k,CODES[k])]
            assert not b.ledger()
            assert not b.get(b.fields['held_keys'],8)
            n+=1
            for handle in handles:u.hook_del(handle)
    return n
report['context_cases']=exercise_context()

def capacity():
    for action in (18,0x1112):
        b.reset()
        for k in KEYS:b.set(cfg(k),action,2)
        keys={k:action for k in KEYS}
        for mask in ((1<<64)-1,0x5555555555555555,0x5555555555555555,0):
            result=b.tick(KEYS,mask)
            held=[k for i,k in enumerate(KEYS) if mask>>i&1]
            assert sorted(result)==calls(KEYS,held,keys)
            assert b.get(b.fields['held_keys'],8)==mask
    return '64 simultaneous aliases and 128 modifier+alias pairs'
report['capacity']=capacity()
print(json.dumps(report,indent=2))
