"""Offline v0.17 owner lifecycle replay. Run with Python -B audit17.py <local archive root>."""
from pathlib import Path
import sys,struct,hashlib,json,subprocess,math
import unicorn as uc
from unicorn.riscv_const import (UC_RISCV_REG_PC as PC,UC_RISCV_REG_MSTATUS as STATUS,
    UC_RISCV_REG_GP as GP,UC_RISCV_REG_SP as SP,UC_RISCV_REG_RA as RA,UC_RISCV_REG_A0 as A0)
from elftools.elf.elffile import ELFFile
here=Path(__file__).resolve().parent
root=here.parents[2]
sys.path.insert(0,str(here.parent/'tools'))
from bench_native_adc_filter import read_container,RAW,ACCUM,FILTERED,ADC_HELPER,COPY_OFFSET,COPY_SIZE
from bench_endgame_concurrency import LEDGER,COUNT,WORK_NKRO
from bench_native_scanner_rv32 import RECORD,PERFORMANCE,ADVANCED,TICK
assert __debug__
APP,STOP=0x80020000,0x70000000
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def inventory(archive):
    found={}
    for folder in [root/'firmware',archive]:
        paths=subprocess.check_output(['rg','--files','-uu','-g','AE64-Pro-v0.17*.candidate','-g','AE64-Pro-v0.17*.bin',str(folder)]).decode().splitlines()
        for path in map(Path,paths):
            group=found.setdefault(sha(path),[])
            group.append(path)
    for digest,paths in sorted(found.items()):
        paths.sort(key=lambda p:(len(str(p)),str(p)))
        img=next(p for p in paths if p.with_name('ae64-xinput-experimental.elf').exists() and p.with_name('build-manifest.json').exists())
        yield digest,img,sorted(set(p.name for p in paths))
def run(img,digest,names):
    h,data=read_container(img,digest)
    manifest=json.loads(img.with_name('build-manifest.json').read_bytes())
    assert manifest['image_sha256']==h and manifest['version'].startswith('0.17.')
    elf=img.with_name('ae64-xinput-experimental.elf')
    with elf.open('rb') as f:
        e=ELFFile(f)
        s={sym.name:sym.entry.st_value for sym in e.get_section_by_name('.symtab').iter_symbols()}
        for section in e.iter_sections():
            if section['sh_flags']&2 and section['sh_type']=='SHT_PROGBITS':
                off=section['sh_addr']-APP-4096
                assert data[off:off+section['sh_size']]==section.data(),section.name
    identity=s['board_device_info.identity']-APP-4096
    assert data[identity:identity+9]==b'AE64\x01'+bytes(map(int,manifest['version'].split('.')))
    u=uc.Uc(uc.UC_ARCH_RISCV,uc.UC_MODE_RISCV32)
    for start,n in [(0,4096),(APP,0x40000),(STOP,4096),(0x80000,0x20000),(0x800a0000,0x20000),(0xe6000000,4096)]:
        u.mem_map(start,n)
    u.mem_write(APP+4096,data)
    u.mem_write(0,data[COPY_OFFSET:COPY_OFFSET+COPY_SIZE])
    u.mem_write(0x800a0000,b'\xff'*0x20000)
    def put(a,v,n=1):u.mem_write(a,v.to_bytes(n,'little'))
    def get(a,n=1):return int.from_bytes(u.mem_read(a,n),'little')
    def ledger():
        n=get(COUNT,4)
        assert n<=128
        return [list(u.mem_read(LEDGER+2*i,2)) for i in range(n)]
    def setup(*args):
        for r,v in [(GP,0x80b00),(SP,0x99000),(RA,STOP),(STATUS,8),*enumerate(args,A0)]:u.reg_write(r,v)
    def execute(start,stop=STOP):
        try:u.emu_start(start,stop,count=1000000)
        except Exception as err:raise RuntimeError((hex(start),hex(u.reg_read(PC)))) from err
        assert u.reg_read(PC)==stop,hex(u.reg_read(PC))
    def skip(u,pc,*_):
        u.reg_write(A0,0)
        u.reg_write(PC,u.reg_read(RA))
    for name in ('stock_add_interface','stock_add_endpoint','stock_usb_initialize'):
        u.hook_add(uc.UC_HOOK_CODE,skip,begin=s[name],end=s[name])
    # Determine the two byte fields by the first two board state reads at the press hook.
    reads=[]
    def record(u,access,a,n,v,_):
        if n==1:reads.append(a)
    handle=u.hook_add(uc.UC_HOOK_MEM_READ,record,begin=s['state'],end=s['state']+0xfff)
    setup(18,30)
    execute(s['board_keyboard_press_hook'],s['stock_keyboard_press_original'])
    u.hook_del(handle)
    context,initialized=reads[:2]
    assert context<initialized
    sels=struct.unpack_from('<126H',data,0x1a638)
    keys=[k for k,v in enumerate(sels) if v>>12!=15]
    assert len(keys)==64 and keys[22:24]==[50,51]
    def index(k):
        val=sels[k]
        return (val>>12)*32+((val>>8)&15)*4+(val&255)
    def scan(i):
        put(TICK,30007+i*7,4)
        setup()
        execute(APP+0x7e08,APP+0x7e24)
    def reset():
        u.mem_write(0x80000,bytes(0x20000))
        put(initialized,1)
        put(context,255)
        if 'board_power_on_safe_usb_selected' in s:put(s['board_power_on_safe_usb_selected'],2)
        for k in keys:
            i=index(k)
            put(RAW+4*i,26000,4)
            put(ACCUM+4*i,26000*4,4)
            put(FILTERED+2*i,26000,2)
            r,p,z=RECORD+72*k,PERFORMANCE+10*k,ADVANCED+46*k
            put(r,1)
            u.mem_write(r+4,struct.pack('<f',1-math.sqrt(16000/(16000+65535))))
            for off in (24,32):put(r+off,26000,2)
            for off in (12,16):put(r+off,26000*8,4)
            u.mem_write(p+2,struct.pack('<4H',4000,16000,16000,1))
            put(z,{50:12,51:18}.get(k,4),2)
            u.mem_write(z+16,struct.pack('<BB6H',0,0,2000,2000,180,220,0,0))
        for a in (0x8d238,0x8d230):put(a,29999,4)
        put(0x8d2d0,8,4)
        put(WORK_NKRO,1)
        for i in range(56):scan(i)
        assert not ledger()
    reset()
    ram=bytes(u.mem_read(0x80000,0x20000))
    def test(k,window):
        u.mem_write(0x80000,ram)
        addr=RAW+4*index(k)
        setup(0,0xf300c000,s['stock_usb_event'])
        persona=s['usb_persona']
        mid=window=='mid_clear'
        marker=context if mid else persona
        handler=u.hook_add(uc.UC_HOOK_MEM_WRITE if mid else uc.UC_HOOK_CODE,
                           lambda u,*args:u.emu_stop(),begin=marker,end=marker)
        u.emu_start(s['board_usb_initialize'],STOP,count=1000000)
        u.hook_del(handler)
        resume=u.reg_read(PC)
        if mid:
            assert s['board_usb_initialize']<=resume<s['board_usb_initialize']+128
            assert get(initialized)==1 and u.reg_read(STATUS)&8
        else:assert resume==persona,hex(resume)
        if not mid:assert not get(initialized) and get(context)==255 and u.reg_read(STATUS)&8
        if window=='after':execute(persona)
        before=u.context_save()
        put(addr,16000,4)
        u.reg_write(SP,0x95000)
        u.reg_write(RA,STOP)
        execute(ADC_HELPER)
        early=ledger()
        u.context_restore(before)
        if window!='after':execute(resume)
        assert get(initialized)
        poses=[early]
        for i in range(70):
            put(addr,16000 if i<24 else 26000,4)
            setup()
            execute(ADC_HELPER)
            scan(i+70)
            if i in (23,69):poses.append(ledger())
        return poses
    result=dict(version=manifest['version'],sha256=h,elf_sha256=sha(elf),names=names,context=hex(context),initialized=hex(initialized),persona=hex(s['usb_persona']))
    for k,label in [(51,'O'),(50,'I')]:
        usage=18 if k==51 else 12
        raw=[usage,(k//21+1)*(k%21+1)]
        normal=[usage,keys.index(k)+1]
        for window in ('after','during','mid_clear'):
            observed=test(k,window)
            expected=[[raw],[raw,normal],[raw]] if window=='during' else [[normal],[normal],[]]
            assert observed==expected,(label,window,observed)
            result[label+'_'+window]=observed
    return result
if __name__=='__main__':
    images=list(inventory(Path(sys.argv[1])))
    rows=[]
    for digest,img,names in images:
        if len(sys.argv)>2 and not digest.startswith(sys.argv[2]):continue
        print(img.parent.name,digest[:10],flush=True)
        rows.append(run(img,digest,names))
    assert rows, 'No matching v0.17 image found'
    print('Verified',len(rows),'images')
    if len(sys.argv)==2:Path(__file__).with_suffix('.json').write_text('['+'\n'+',\n'.join(json.dumps(r) for r in rows)+'\n]'+'\n',encoding='utf8')
