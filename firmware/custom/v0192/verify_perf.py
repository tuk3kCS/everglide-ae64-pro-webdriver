"""Linked instruction census. Timer ticks are synthetic. No MCU time estimates."""
from pathlib import Path
import sys,hashlib,json,struct,math
D=Path(__file__).resolve().parent
sys.path.insert(0,str(D/'input'))
from verify_input import (Board, APP, KEYS, NATIVE, CLOCK, linked, key, cfg, triple, uc)
from verify_socd import baseline
FW=D.parents[1]
sha=lambda b:hashlib.sha256(b).hexdigest()

def init(b,old,mode,groups):
    b.reset()
    selectors=struct.unpack('<126H',b.read(APP+(0x1b638 if old else 0x1d5a0),252))
    assert [i for i,v in enumerate(selectors) if v!=65535]==KEYS
    b.put(0x82bb8 if old else 0x836d0,bytes(72*126))
    def set_adc(k,adc):
        v=selectors[k]
        b.set((0x8199c if old else 0x824b4)+2*((v>>12)*32+(v>>8&15)*4+(v&255)),adc,2)
    for i,k in enumerate(KEYS):
        r,p,z=(0x82bb8+72*k,0x865cc+10*k,0x84f28+46*k) if old else (key(k),0x870e4+10*k,cfg(k))
        b.set(r,1)
        set_adc(k,26000)
        b.put(r+4,struct.pack('<f',1-math.sqrt(16000/(16000+65535))))
        for o in (24,32): b.set(r+o,26000,2)
        for o in (12,16): b.set(r+o,26000*8,4)
        b.put(p+2,struct.pack('<4H',4000,16000,16000,1))
        b.set(z,4+i,2)
        b.put(z+16,struct.pack('<BB6H',mode,0,2000,2000,180,220,150,150))
    for a in ((0x8d238,0x8d230) if old else (0x8dd54,0x8dd4c)):b.set(a,29999,4)
    b.set(0x8d2d0 if old else 0x8de1c,8,4)
    for i in range(groups):
        ks=KEYS[i*3:i*3+3]
        for x,y,z in ((0,1,2),(1,0,2),(2,0,1)):
            c=cfg(ks[x])
            b.set(c+17,10)
            b.put(c+30,struct.pack('<4B4HB',*divmod(ks[y],21),*divmod(ks[z],21),4+x,4+y,4+z,25,0))
    return set_adc

def run(b,old,mode,groups,transport=0,xinput=False):
    feed=init(b,old,mode,groups)
    if transport:
        b.set(b.syms['board_power_on_safe_usb_selected'],transport)
        if xinput:
            m=b.fields['mapping']
            b.call('gp_physical_config_empty',m)
            b.set(m+8,22)
            b.set(m+4,1,4)
            b.set(b.fields['usb_enabled'],1)
            b.call('mapping_changed')
    flags,tick=(0x8d2d0,0x8d2f4) if old else (0x8de1c,CLOCK)
    scan,dispatch=('board_scan_hook','board_key_process_hook') if transport else ((0x6ece,0x65b2) if old else (0x7d62,0x6d9c))
    full,visit,event=(0x7cc6,0x6fd0,0x7bfc) if old else (0x8b08,0x7e56,0x8ac2)
    full+=APP;visit+=APP;event+=APP
    # Exclusive PC buckets, so nested helpers are not charged twice. These are
    # site windows, not a claim that every instruction implements one feature.
    bands={}
    def count(u,pc,n,data):
        nonlocal calls,complete,slots,edges
        calls+=1
        if not old:
            off=pc-APP
            region=('configuration' if 0x641c<=off<0x669c else
                    'group_and_layer' if 0x6d9c<=off<0x70f0 else
                    'dispatch' if 0x70f0<=off<0x7968 else
                    'acquisition_and_filter' if 0x7d62<=off<0x816e else
                    'travel' if 0x816e<=off<0x8292 else
                    'actuation_and_event' if 0x8292<=off<0x8b1a else
                    'extension' if off>=0x1f000 else 'other')
            bands[region]=bands.get(region,0)+1
        if pc==full:complete=True
        elif pc==visit:slots+=1
        elif pc==event:edges+=1
    results={}
    # Stable complete frame plus a reproducible isolated edge and return to rest.
    for frame in range(40):
        b.set(tick,30007+7*frame,4)
        feed(50,23000 if 16<=frame<27 else 26000)
        calls=slots=edges=0;complete=False
        collect=frame>=15
        if collect:h=b.u.hook_add(uc.UC_HOOK_CODE,count)
        b.call(scan)
        scanner=calls
        if b.get(flags,4)&0x101:
            b.set(flags,b.get(flags,4)&~1,4)
            b.call(dispatch)
        if collect:
            b.u.hook_del(h)
            kind='idle' if frame==15 else 'moving' if frame==16 else 'edge' if edges else 'steady'
            row=[scanner,calls-scanner,slots,int(complete),edges]
            results.setdefault(kind,[]).append(row)
    assert results['idle'][0][2:4]==[126,1],results
    allrows=sum(results.values(),[])
    if not old:assert sum(bands.values())==sum(r[0]+r[1] for r in allrows)
    return dict(exclusive_pc_bands=bands,idle=results['idle'][0],moving=results['moving'][0],edges=results.get('edge',[]),
        frames=len(allrows),full=sum(r[3] for r in allrows),dispatches=sum(r[1]>0 for r in allrows),
        scan=sum(r[0] for r in allrows),dispatch=sum(r[1] for r in allrows))

def main():
    m=json.loads((D/'build-manifest.json').read_bytes())
    new,h=linked()
    assert h==m['sha256'] and __debug__
    before=baseline()
    def file(pattern,expected):
        raw=next(FW.glob(pattern)).read_bytes()
        assert sha(raw)==expected
        return Board(raw,{})
    old=file('XS117*_v0.1.0.0_*.bin','3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d')
    v17=file('AE64-Pro-v0.17.5.2-Endgame.bin','57775eb0a775a7788a6dae6a22b0821db3e31334a42bb1240b97572fc2d9e63d')
    results={}
    for name,b,legacy in [('factory010',old,True),('v01752',v17,True),('factory013',Board(NATIVE,{}),False),('v0191',before,False),('v0192',new,False)]:
        cases=results[name]={}
        for mode in ((0,1) if legacy else (0,1,2)):
            cases['mode'+str(mode)]=run(b,legacy,mode,0)
        if not legacy:
            for n in (1,4):cases['groups'+str(n)]=run(b,False,1,n)
        if b.fields:
            for tr in (1,2):
                for n,x in ((0,False),(0,True),(4,True)):
                    cases[f'hook_usb{tr}_groups{n}_x{int(x)}']=run(b,False,1,n,tr,x)
        print(name,cases['mode0'],flush=True)
    assert sha((D/'AE64-Pro-v0.19.2.candidate').read_bytes())==h
    for name,r in results['v0191'].items():
        other=results['v0192'][name]
        for field in ('frames','full','dispatches'):assert r[field]==other[field],(name,field)
        assert [e[2:] for e in r['edges']]==[e[2:] for e in other['edges']]
    report=dict(sha256=h,elf_sha256=m['elf_sha256'],hardware=False,
        row=['scan instructions','dispatch instructions','visited slots','completed','event writes'],
        notes='25 measured frames at synthetic 7 ms steps. Hook rows include policy and XInput, no controller or RGB service. Legacy mode 1 is native RT, not necessarily continuous.',results=results)
    (D/'performance-verification.json').write_bytes((json.dumps(report,indent=2)+'\n').encode())
if __name__=='__main__':main()
