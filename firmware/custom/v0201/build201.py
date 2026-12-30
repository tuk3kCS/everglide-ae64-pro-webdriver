"""Offline deterministic XS117 v0.20.1 overlay compiler. SPDX-License-Identifier: MIT"""
import hashlib, io, json, os, shutil, struct, subprocess, tempfile, zlib
from pathlib import Path
from elftools.elf.elffile import ELFFile

D=Path(__file__).resolve().parent
P=D.parent/'v020'
BASE=0x80020000
SIZE=208880
W=0x8c23c
ZIG='f54b14f02a4d7d8ac62a94a0663486eb166bba3745d85b466238c1b93e723d46'
PINS=('e9bc385d1447895d4f9c112924dc146c2b0f087a86e6d31c654011dbefb5fda9',
      '9f6a25206fb7b61efd72ede300f87ac9cb7ba63a48219989b121351eb07ee25a')
MANIFESTS=('build-manifest.json','non-socdv2-manifest.json')
SUFFIX=('','-non-SOCDv2')
HOOKS={0x20362:('397106de','wake_init'),0x29d0c:('011106ce','wake_event'),
       0x2452c:('97720480','wake_sample'),0xe446:('b7e60800','wake_begin'),
       0xe466:('ef70606a','wake_issue'),0x123d8:('93078028','wake_port'),
       0x116b4:('37b50380','wake_online'),0x2175a:('37b50800','wake_diag')}
DEST=dict(after_init=0x20366,after_event=0x29d10,after_sample=0x24534,
          after_begin=0xe44a,native_tail=0xe34c,irq_continue=0x123f2,
          after_port=0x123dc,after_online=0x116b8,native_offline=0x1169c,after_dispatch=0x2175e,vendor_reply=0x101e8)

if not __debug__: raise SystemExit('Enable Python assertions')
def sha(b):return hashlib.sha256(b).hexdigest()
def source(p):return sha((D/p).read_bytes().replace(b'\r\n',b'\n'))
def header(b):
    assert 4096<len(b)<=262144 and len(b)%4==0
    assert struct.unpack_from('<5I',b)==(0xbeaf5aa5,0x30000a,4096,len(b)-4096,zlib.crc32(b[4096:]))
def jump(pc,target):
    d=target-pc
    assert -(1<<20)<=d<1<<20 and not d&1
    return struct.pack('<I',111|(d>>20&1)<<31|(d>>1&1023)<<21|(d>>11&1)<<20|(d>>12&255)<<12)
def link():
    zig=shutil.which(os.environ.get('ZIG','zig'))
    if not zig or sha(Path(zig).read_bytes())!=ZIG:raise RuntimeError('Need pinned Zig 0.17.0 Windows x64')
    with tempfile.TemporaryDirectory() as folder:
        t=Path(folder)
        shutil.copyfile(D/'wake.S',t/'wake.S')
        (t/'wake.ld').write_text('OUTPUT_ARCH(riscv)\nSECTIONS { .text '+hex(BASE+SIZE)+
          ' : { *(.text*) } /DISCARD/ : { *(.comment .riscv.attributes) } }\n'+
          ''.join(f'{k} = {BASE+off:#x};\n' for k,off in DEST.items()))
        subprocess.run([zig,'cc','-target','riscv32-freestanding-none','-mcpu=generic_rv32+m+a+c',
            '-mabi=ilp32','-mno-relax','-g0','-c','wake.S','-o','wake.o'],cwd=t,check=True)
        subprocess.run([zig,'ld.lld','--entry','wake_init','--build-id=none','--no-relax',
            '-m','elf32lriscv','-T','wake.ld','-o','wake.elf','wake.o'],cwd=t,check=True)
        blob=(t/'wake.elf').read_bytes()
    elf=ELFFile(io.BytesIO(blob))
    assert [s.name for s in elf.iter_sections() if s['sh_flags']&2 and s['sh_size']]==['.text']
    section=elf.get_section_by_name('.text')
    assert section['sh_addr']==BASE+SIZE
    syms={s.name:s['st_value'] for s in elf.get_section_by_name('.symtab').iter_symbols() if s.name.startswith('wake_')}
    assert syms.pop('wake_bytes')==56 and W+56<=0x8c47c
    return blob,section.data(),syms
def make(parent,variant,linked):
    blob,tail,syms=linked
    header(parent)
    assert len(parent)==SIZE and sha(parent)==PINS[variant]
    base=json.loads((P/MANIFESTS[0]).read_bytes())
    assert base['symbols']['__state_end']==W and base['sha256']==PINS[0]
    b=bytearray(parent); ledger=[]
    def edit(i,expected,after,label):
        assert i>=4096 and b[i:i+len(after)]==expected and len(expected)==len(after),label
        ledger.append(dict(offset=hex(i),before=expected.hex(),after=after.hex(),purpose=label))
        b[i:i+len(after)]=after
    for pc,(old,name) in HOOKS.items():
        assert BASE+SIZE<=syms[name]<BASE+SIZE+len(tail)
        edit(pc,bytes.fromhex(old),jump(BASE+pc,syms[name]),name)
    # CLEAR_FEATURE is a permission change, never evidence of configuration.
    edit(0x1170a,bytes.fromhex('2386e1a8'),bytes.fromhex('13000000'),'clear_feature_no_online')
    marker=b'AE64\x01\x00\x14\x00'+bytes([variant])
    assert parent.count(marker)==1
    edit(parent.index(marker)+7,b'\0',b'\1','custom patch version')
    b.extend(tail);b.extend(b'\xff'*(-len(b)%4))
    assert len(b)<=52*4096
    crc=zlib.crc32(b[4096:])
    struct.pack_into('<II',b,12,len(b)-4096,crc)
    header(b)
    info=dict(version=f'0.20.1.{variant}',name='AE64-Pro-v0.20.1'+SUFFIX[variant]+'.candidate',
        sha256=sha(b),bytes=len(b),payload_crc32=hex(crc),sectors=(len(b)+4095)//4096,
        parent_sha256=PINS[variant],parent_bytes=SIZE,base_sha256=base['base_sha256'],
        compiler_sha256=ZIG,overlay_elf_sha256=sha(blob),overlay_bytes=len(tail),
        sources={n:source(n) for n in ['build201.py','wake.S']},
        budget=6144,static_bytes=W+56-0x8ac7c,heap_bytes=10240,
        symbols={**base['symbols'],**syms,'wake_state':W,'__state_end':W+56},
        patches=ledger,approved=False,verified_on_hardware=False)
    return bytes(b),info
def parent(i):return (P/('AE64-Pro-v0.20'+SUFFIX[i]+'.candidate')).read_bytes()
def build():
    linked=link()
    outputs=[make(parent(i),i,linked) for i in range(2)]
    (D/'wake.elf').write_bytes(linked[0])
    for i,(data,m) in enumerate(outputs):
        (D/m['name']).write_bytes(data)
        (D/MANIFESTS[i]).write_bytes((json.dumps(m,indent=2)+'\n').encode())
        print(m['name'],len(data),m['sha256'])
if __name__=='__main__': build()
