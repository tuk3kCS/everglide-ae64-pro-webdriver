"""Offline only. Execute the linked v0.19.x image with synthetic ADC, calibration and profile flash."""
import sys, struct, random, json, hashlib
from pathlib import Path
import os
is194=os.environ.get('INCIDENT_194')=='1'
is193=os.environ.get("INCIDENT_193")=="1"
D=Path(__file__).resolve().parents[3]/"firmware/custom"/("v0194" if is194 else "v0193" if is193 else "v0192")
sys.path.insert(0,str(D/"input"))
import verify_input as x
import verify_ordinary as v
from verify_ordinary import O,I,APP,reg,uc,PC,RA,CLOCK,bit,key,cfg,REPORT,DIRTY
SHA='12f3b1451b128aa7a4503d63a03ff9c036c0948b7cd97175c874c9d06d1b3151'
if is194:SHA='ef8cfb5e150ab73ba8679d163cdcc0277b37cdca3c0ee7f877fbbc3572c9c99b'
elif is193:SHA='b0a7cc9424bc32decc6b9ddd2a7feef42e012289f3b76f51ffefe82b9f81472d'
assert __debug__
b,h=x.linked()
assert h==SHA and hashlib.sha256(next(D.glob('*.elf')).read_bytes()).hexdigest()==('a23cfdf6518956c079373a215eeeccf4c6341abb66a5a7cd062db7939de8b4a1' if is194 else '777e8c26b825ae53c722c607110d573b3532ac68a661ed59e703bec8b1f659b9' if is193 else '54d54d19dbb4dfeb601d80b79e17d88e497a339f0f6eba14d08730477bb24b0b')
f=b.fields
b.u.mem_map(0,4096)
b.put(0,b.read(APP+0x104a,4096))
b.u.mem_map(0x800a0000,65536)
b.put(0x800a0000,b'\xff'*65536)
def flash(u,pc,*unused):
    if pc==APP+0x15956:
        addr,n,dst=[u.reg_read(reg.UC_RISCV_REG_A0+i) for i in range(3)]
        assert (n,dst) in ((5796,x.CFG),(256,0x83434),(3840,0x82534)),(n,hex(dst))
        b.put(dst,b.read(addr,n))
    else: assert pc==APP+0x1969e,hex(pc)
    u.reg_write(PC,u.reg_read(RA))
for off in (0x15956,0x1592a,0x15900,0x1969e):
    b.u.hook_add(uc.UC_HOOK_CODE,flash,begin=APP+off,end=APP+off)
submissions=[]
inflight=[]
def setup_queue():
    b.set(0x8de1c, 0x208, 4)
    for q, n, data in ((0x8dd38, 17, 0x97000), (0x8dd40, 8, 0x97300)):
        b.put(q, struct.pack('<BBBBI', 0, 0, 16, n, data))
    b.set(0x8058c, 3)
    b.set(0x8de10, 1, 4)
    b.put(0x8ddc4, b'\x01\x01')
    b.set(0x881f4, 0x95f00, 4)
    b.set(0x95f00, 0x96000, 4)
    for ep in (1, 2):
        b.set(0x881f4+20*ep+12, 1)
    b.set(0x81bac, 1)
    inflight.clear()
    submissions.clear()

def intercept(u, pc, *args):
    ep = u.reg_read(reg.UC_RISCV_REG_A1)
    ptr = 0x881f4+(ep & 127)*20
    n = b.get(ptr+20, 4)
    assert (ep, n) in ((0x81, 8), (0x82, 17))
    inflight.append((ep, b.read(b.get(ptr+16, 4), n)))
    u.reg_write(reg.UC_RISCV_REG_A0, 0)
    u.reg_write(PC, u.reg_read(RA))

hook = b.u.hook_add(uc.UC_HOOK_CODE, intercept, begin=APP+0x11d14, end=APP+0x11d14)
def init(dz):
    global frame
    frame=0
    v.adc_init(b,0)
    setup_queue()
    for k in [I,O]:
        b.put(cfg(k)+26,struct.pack('<HH',dz,dz))
        assert b.get(cfg(k)+16,2)==0 and b.get(cfg(k)+18,2)==2000
        assert struct.unpack_from('<2H',b.request(bytes([4,1,*x.pos(k)])),15)==(dz,dz)
    for i in (0,1):
        b.put(0x800b2000+i*0x4000,struct.pack('<II',0x20250508,0x20260625)+b.read(x.CFG,126*46))
        b.put(0x800b0000+i*0x4000,struct.pack('<II',0x20250508,0x20260625)+bytes(4088))
        b.put(0x800b1000+i*0x4000,bytes(4096))
def switch(i,full=False,fn=False):
    b.set(v.ACTIVE,i)
    if full:
        b.set(0x8de20,128,4)
        b.set(0x8de1c,0x208|(0x20 if fn else 0),4)
        b.u.reg_write(reg.UC_RISCV_REG_S0,0x8e000)
        b.u.emu_start(APP+0xdb2e,APP+0xdb88,count=1000000)
        assert b.u.reg_read(PC)==APP+0xdb88
    else:b.call(0xd2ac)
    assert b.get(f["profile"])==i
def step(o=26000,i=26000,adc=True):
    global frame
    frame+=1
    for k,val in ((O,o),(I,i)):
        (v.adc_sample if adc else x.sample)(b,k,val)
    if adc:b.call(0x124-APP)
    b.set(CLOCK,30500+frame*7,4)
    before=b.get(b.syms['adc_scanner_traversals'],4)
    x.schedule_step(b)
    if b.get(DIRTY):
        b.call('board_endgame_publish_now')
    b.call(0xe138)
    for ep,r in inflight:
        if ep==0x82:submissions.append(r)
        b.call('board_keyboard_complete',0,ep,len(r))
    inflight.clear()
    return b.get(b.syms['adc_scanner_traversals'],4)==before
def snap(k):
    b.request(bytes([16,64,1,69])+b'AGP1'+bytes([0,1,x.owner(k)-1]))
    packet=b.read(f['reply'],64)
    assert packet[8:12]==bytes((0,54,1,x.owner(k)-1))
    p=packet[10:]
    return dict(um=int.from_bytes(p[16:18],'little'),latch=p[8],event=p[9],flags=p[52],
      action=int.from_bytes(p[26:28],'little'),resolved=int.from_bytes(p[28:30],'little'),
      bits=int.from_bytes(p[30:32],'little'),entries=p[33],target=p[39],present=p[38],
      ledger=b.ledger(),nkro=b.read(REPORT+9,17).hex())
def pose(o,i,n):
    for _ in range(n):step(16000 if o else 26000,16000 if i else 26000)
def directed(fault,dz,fn=False):
    init(dz)
    if fault in ('held_zero','held_wrong'):
        b.set(f['held_keys'],bit(O),8)
        b.set(f['held_action']+2*(x.owner(O)-1),0 if fault=='held_zero' else 12,2)
    elif fault in ('keyboard_rearm','controller_suppression','native_socd','socd_pressed','triple_output'):
        b.set(f[fault],bit(O),8)
    elif fault=='lock':b.set(key(O),b.get(key(O))|16)
    elif fault=='no_action':b.set(cfg(O),0,2)
    elif fault=='threshold':b.set(cfg(O)+18,4500,2)
    elif fault=='wrong_owner':
        b.put(x.LEDGER,bytes((18,23)));b.set(x.COUNT,1,4);b.set(DIRTY,1)
    elif fault=='lost_press':
        pose(True,False,18)
        b.set(x.COUNT,0,4);b.set(f['held_keys'],0,8);b.set(DIRTY,1)
    elif fault=='lost_release':
        pose(True,False,18)
        b.set(key(O)+8,128);b.set(key(O)+9,0)
    else:assert fault=='control'
    ans={}
    for j in range(5):
        if j>=2:
            before=b.read(x.LATCH,126*72)
            switch(int(j==3),j>=3,fn)
            ans['loader'+str(j)]=snap(O)
            after=b.read(x.LATCH,126*72)
            ans['changed'+str(j)]=[i for i in range(len(before)) if after[i]!=before[i]]
            pose(False,False,30)
        submissions.clear()
        pose(True,False,18)
        ans['down'+str(j)]=snap(O)
        pose(True,True,18)
        ans['both'+str(j)]=snap(O)
        assert (12,23) in b.ledger(), (fault,j,snap(I))
        pose(True,False,32)
        ans['solo'+str(j)]=snap(O)
        pose(False,False,32)
        ans['up'+str(j)]=snap(O)
        ans['staged'+str(j)]=[r[2] for r in submissions]
    return ans




if __name__=='__main__':
    cases=['control','held_zero','held_wrong','keyboard_rearm','controller_suppression',
           'lock','no_action','threshold','wrong_owner','lost_press','lost_release',
           'native_socd','socd_pressed','triple_output']
    report=dict(image=SHA,hardware=False,model='native producer, dTD entry and synthetic callbacks',
                stages=['stroke','repeat','same slot loader','switch 0 to 1','switch 1 to 0'],runs=[])
    for dz,fn in ((200,False),(0,False),(200,True),(0,True)):
        for case in cases:
            a=directed(case,dz,fn)
            staged=[a['staged'+str(j)] for j in range(5)]
            if case!='wrong_owner':
                missing={'held_zero':3,'controller_suppression':2,'lock':5,'no_action':2,
                         'keyboard_rearm':1,'held_wrong':1,'lost_press':1}.get(case,0)
                for j,r in enumerate(staged):
                    assert bool(any(y&64 for y in r))==(j>=missing),(case,dz,fn,j,r)
                    assert any(y&1 for y in r)
                    if j<missing and case in ('controller_suppression','lock','held_zero','no_action'):
                        assert not a['both'+str(j)]['entries']
                        assert a['both'+str(j)]['latch']&1
                        assert a['both'+str(j)]['um']>3500
            if case=='control':
                assert staged[0]==[64,65,64,0] and a['down0']['present']==0
            if case=='held_zero':
                assert a['up1']['bits']==1 and a['down1']['resolved']==0
                assert a['up3']['bits']==0 and staged[4][-4:]==[64,65,64,0]
            if case=='lock':assert a['down4']['flags']&16
            assert not a['changed3'] and not a['changed4']
            row=dict(case=case,dz=dz,fn=fn,staged=staged)
            if dz==200 and not fn:row.update(down=a['down1'],up=a['up1'],both=a['both1'])
            report['runs'].append(row)
    print(json.dumps(report))
