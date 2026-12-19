"""Offline build only. SPDX-License-Identifier: MIT"""
from pathlib import Path as P
import shutil,concurrent.futures,sys,os,re,hashlib,json,struct,zlib,subprocess,tempfile
from port import *
D=P(__file__).resolve().parent
S=D.parent/'ae64-xinput/source'
sys.path[:0]=[str(S),*(str(D/name) for name in ('input','led','supervised'))]
import build as eg,input as inp,led,recovery_port as safety,usb_waits
parts=(inp,led,safety,usb_waits)
sha=lambda b:hashlib.sha256(b).hexdigest()
name='AE64-Pro-v0.19.2'
manifest=json.loads((D/'adc-abi.json').read_bytes())
zig=os.environ.get('ZIG','zig')
stockfile=D.parents[1]/'XS117_C048P010_AE64Pro_App_v0.1.3.0_20261209a.bin'
stock=stockfile.read_bytes()
assert __debug__ and sha(stock)=='f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81'
if not __debug__:raise RuntimeError('Python assertions are required')
assert stock[0x10492:0x1049c]==bytes.fromhex('b70710f42947d8cffdbf')
def main(out):
    if sha(P(shutil.which(zig)).read_bytes())!='f54b14f02a4d7d8ac62a94a0663486eb166bba3745d85b466238c1b93e723d46':
        raise RuntimeError('Use pinned Zig 0.17.0 for Windows x64')
    assert subprocess.check_output([zig,'version'],text=True).strip()=='0.17.0'
    assert stock[0x1a7ac:0x1a8ac]==bytes(i.bit_length() for i in range(256))
    files=set()
    def read(p):
        files.add(p)
        return p.read_text('utf8')
    # Generate selector inventories using identical validated geometry.
    view=bytearray(stock)
    view[0x1b638:0x1b638+252]=stock[0x1d5a0:0x1d5a0+252]
    eg.generate_adc_sensor_table(view,out/'adc_sensor_table.inc')
    eg.generate_safe_mode_references(view,None,out/'power_on_references.inc')
    board=out/'board';board.mkdir(exist_ok=True)
    sources=sorted((S/'src').glob('*.c'))
    for f in sorted((S/'board').iterdir()):
        if f.suffix not in ('.S','.c','.h') or f.name.startswith(('test_','rgb_overlap','led_encode.S','example_','fn_legacy')):continue
        s=safety.transform(f.name,read(f))
        if f.name=='board_port.c':s=led.transform(inp.transform(s))
        s=transform(f.name,s)
        dest=board/f.name
        dest.write_bytes(s.encode())
        if f.suffix!='.h':sources.append(dest)
    for directory in [D/'led', D/'input',D/'supervised']:
        sources.extend(f for f in sorted(directory.iterdir()) if f.suffix in ('.S','.c') and not f.name.startswith(('test','verify')))
    objects=[out/(f.stem+'.o') for f in sources]
    assert len(set(objects))==len(objects)
    commands={}
    def compile_one(pair):
        f,obj=pair
        flags=['-DAE64_QOL_CONTROLS','-DAE64_RECOVERY_V2','-g']
        if f.name in ('power_on_safe_mode.c','recovery.c','board_port.c'):flags+=['-DAE64_DUAL_USB']
        if f.name=='power_on_safe_mode.c':flags+=['-DAE64_POWER_ON_FIXED_PAIR_ONLY']
        if f.name=='board_port.c':flags+='-DAE64_V016_VARIANT=0 -DAE64_CUSTOM_MINOR=19 -DAE64_ENDGAME_TIMING -DAE64_CUSTOM_PATCH=2 -DAE64_INPUT_CONCURRENCY -DAE64_NATIVE_USB -DAE64_POWER_ON_SAFE_MODE -DAE64_ADC_OBSERVATION -DAE64_PROFILE_CYCLE'.split()
        flags+=['-I'+str(x) for x in (S/'include',board,D/'input',D/'led',out)]
        cmd=[zig,'cc','-ffile-prefix-map='+str(out)+'=generated','-ffile-prefix-map='+str(D.parents[2])+'=src','-fdebug-compilation-dir=.','-target','riscv32-freestanding-none','-mcpu=generic_rv32+m+a+c','-mabi=ilp32','-ffreestanding','-fno-builtin','-fno-stack-protector','-ffunction-sections','-fdata-sections','-msmall-data-limit=0','-mno-relax','-O2' if f.name=='ae64_gamepad_physical.c' else '-Os','-Wall','-Wextra','-Werror',*flags,'-c',f.name,'-o',obj]
        commands[obj.name]=dict(cwd=str(f.parent),argv=list(map(str,cmd)))
        subprocess.run(cmd,check=True,cwd=f.parent)
    with concurrent.futures.ThreadPoolExecutor(4) as pool:list(pool.map(compile_one,zip(sources,objects)))
    adc=objects.pop(sources.index(board/'adc_filter.S'))
    data,layout,_=eg.elf_read(adc)
    filt={s['name']:data[s['offset']:s['offset']+s['bytes']] for s in layout if s['name'].startswith('.ae64_adc_')}
    ld=read(S/'board/memory.ld').split('stock_scan =')[0]
    ld=ld.replace('0x8003D000','0x8003F000').replace('0x23000','0x21000').replace('0x0008A960','0x0008AC7C').replace('0x1000',hex(STATE_END-HEAP_END)).replace('0x8B960',hex(STATE_END))
    # Emit only the three extension regions. No ELF headers in the native heap.
    ld=ld.replace('SECTIONS {','PHDRS { code PT_LOAD FLAGS(5); const PT_LOAD FLAGS(4); state PT_LOAD FLAGS(6); }\nSECTIONS {')
    ld=ld.replace('} > PATCH','} > PATCH :code',1).replace('} > PATCH\n','} > PATCH :const\n').replace('} > STATE','} > STATE :state')
    syms=symbols()
    branches=[(off,stock[off:off+4].hex(),fn,rd) for off,fn,rd in hooks()]
    literals=[]
    pointers=[]
    for module in parts:
        for k,v in module.symbols().items():
            assert syms.get(k,v)==v,k
            syms[k]=v
        branches.extend(module.patches())
        literals.extend(module.substitutions())
        pointers.extend(getattr(module,'pointer_patches',lambda:[])())
    for off,ptr,fn in [(0x1c6bc,0xf2b8,'device_info'),(0x1eb8c,0x1174e,'keyboard_complete'),(0x1eb94,0x1174e,'keyboard_complete'),(0x1ceec,0x11a32,'device_descriptor'),(0x1cef0,0x11a38,'configuration'),(0x1cef8,0x11a4c,'other_speed')]:
        pointers.append((off,struct.pack('<I',BASE+ptr).hex(),'board_'+fn))
    keep=set([x[2] for x in branches+pointers]+['ns_init'])
    ld=ld.replace('KEEP(*(.text.board_usb_initialize','KEEP(*('+' '.join('.text.'+k for k in sorted(keep))+' .text.board_usb_initialize')
    ld+=''.join(f'{k} = {v:#x};\n' for k,v in sorted(syms.items()))
    linker=out/'memory.ld';linker.write_text(ld)
    elf=out/(name+'.elf')
    mapfile=out/(name+'.map')
    link=[zig,'ld.lld','--error-limit=0','-mllvm','-target-abi=ilp32','-O2','--entry','board_usb_initialize',
        '--build-id=none','-T',linker.name,'--gc-sections','--eh-frame-hdr','-znow','-m','elf32lriscv','-static',
        '-Map='+mapfile.name,'-o',elf.name,*[obj.name for obj in objects]]
    subprocess.run(link,cwd=out,check=True)
    (D/mapfile.name).write_bytes(mapfile.read_bytes())
    (D/'memory.ld').write_bytes(linker.read_bytes())
    data,sections,sym=eg.elf_read(elf)
    image=bytearray(stock.ljust(APPEND-BASE,b'\xff'))
    for s in sections:
        if not s['flags']&2 or not s['bytes']:continue
        lo=s['address'];hi=lo+s['bytes']
        if s['type']==8:
            assert HEAP_END<=lo<hi<=STATE_END
            continue
        assert APPEND<=lo<hi<=0x80060000 and lo>=BASE+len(image) and s['name'] in ('.text','.rodata'),s
        image.extend(b'\xff'*(lo-BASE-len(image)))
        image.extend(data[s['offset']:s['offset']+s['bytes']])
    def addr(k):
        a=sym[k]['address']
        assert APPEND<=a<BASE+len(image),k
        return a
    patches=[];used=set()
    def patch(i,b,c,label):
        assert i>=4096 and i+len(b)<=len(stock) and len(b)==len(c) and image[i:i+len(b)]==b,(hex(i),label,b.hex(),image[i:i+len(b)].hex())
        region=set(range(i,i+len(c)));assert not used&region,label
        used.update(region);image[i:i+len(c)]=c
        patches.append([hex(i),b.hex(),c.hex(),label])
    for i,b,fn,rd in branches:patch(i,bytes.fromhex(b),eg.jal(BASE+i,addr(fn),rd),fn)
    for i,b,fn in pointers:patch(i,bytes.fromhex(b),struct.pack('<I',addr(fn)),fn)
    for i,b,c,k in literals:patch(i,bytes.fromhex(b),bytes.fromhex(c),k)
    for p in manifest['patches']:
        key=p['reason'];i=int(p['container_offset'],16)
        if key.startswith('.ae64_adc_'):
            assert filt[key]==bytes.fromhex(p['after'])
            patch(i,bytes.fromhex(p['before']),filt[key],key)
        if key in ('board_adc_observe_enter','board_adc_observe_publish'):
            patch(i,bytes.fromhex(p['before']),eg.runtime_tail(i-0x104a,addr(key)),key)
    heap=eg.lui_addi(11,HEAP_END)
    for i,b in [(0x1350c,heap[:4]),(0x13514,heap[4:])]:patch(i,stock[i:i+4],b,'heap end')
    patch(0x1ec08,b'\x02\0',b'\x0d\x01','bcdDevice')
    for i,l in [(0x7312,12),(0x79c0,4),(0x8d0c,8)]:patch(i,stock[i:i+l],bytes.fromhex('13000000')*(l//4),'owned compose')
    image.extend(b'\xff'*(-len(image)%4))
    struct.pack_into('<II',image,12,len(image)-4096,zlib.crc32(image[4096:]))
    assert len(image)<=0x40000
    files.update(f for f in sources if f.parent!=board)
    files.update((S/'include').glob('*.h'))
    files.update([S/'build.py',D/'adc-abi.json',D.parent/'v018/storage.h',D.parent/'nzysl-max/geometry.h'])
    files.update(f for f in D.rglob('*') if f.suffix in ('.py','.inc','.h') and not f.name.startswith(('test','verify')))
    info=dict(version='0.19.2.0',base=stockfile.name,base_sha256=sha(stock),bytes=len(image),sha256=sha(image),elf_sha256=sha(data),patches=patches,symbols={k:x['address'] for k,x in sym.items()},abi=syms,static_bytes=sym['__state_end']['address']-HEAP_END,budget=STATE_END-HEAP_END,heap_bytes=HEAP_END-HEAP_START,zig='0.17.0',sources={p.relative_to(D.parents[2]).as_posix():sha(p.read_bytes()) for p in sorted(files)},verified_on_hardware=False,approved=False)
    def portable(s):
        return s.replace(str(zig),'zig').replace(str(out),'$BUILD').replace(str(D.parents[2]),'$ROOT').replace(chr(92),'/')
    info.update(compiler_sha256=sha(P(shutil.which(zig)).read_bytes()),toolchain='Zig 0.17.0 x86_64-windows',target='riscv32-freestanding-none generic_rv32+m+a+c ilp32',
        map_sha256=sha(mapfile.read_bytes()),linker_script_sha256=sha(linker.read_bytes()),
        commands=[dict(cwd=portable(commands[obj.name]['cwd']),argv=[portable(x) for x in commands[obj.name]['argv']]) for obj in [adc,*objects]],link=[portable(x) for x in link],
        rendered={f.relative_to(out).as_posix():sha(f.read_bytes()) for f in sorted(out.rglob('*')) if f.suffix in ('.S','.h','.c','.inc','.ld')})
    (D/(name+'.elf')).write_bytes(data)
    (D/(name+'.candidate')).write_bytes(image)
    (D/'build-manifest.json').write_text(json.dumps(info,indent=2)+'\n')
    print(info['sha256'],len(image),info['static_bytes'],len(patches))
if __name__=='__main__':
    with tempfile.TemporaryDirectory(prefix='ae64v019') as d:main(P(d))
