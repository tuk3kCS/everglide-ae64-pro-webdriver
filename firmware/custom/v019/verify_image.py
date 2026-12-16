"""Reconstruct the candidate from the pinned base, ELF sections and patch ledger."""
from pathlib import Path
from hashlib import sha256
import sys,struct,json,zlib
D=Path(__file__).resolve().parent
sys.path.insert(0,str(D.parent/'ae64-xinput/source'))
import build as eg
import audit_stack as audit
from elftools.elf.elffile import ELFFile
from port import HEAP_END,HEAP_START,STATE_END,BASE,APPEND
def digest(b):return sha256(b).hexdigest()
def check():
    if not __debug__:raise ValueError("Assertions must be enabled")
    info=json.loads((D/'build-manifest.json').read_bytes())
    source=(D.parents[1]/info['base']).read_bytes()
    img=(D/'AE64-Pro-v0.19.candidate').read_bytes()
    elf=D/'AE64-Pro-v0.19.elf'
    assert digest(source)==info['base_sha256']=='f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81'
    assert digest(elf.read_bytes())==info['elf_sha256']
    for file,h in info['sources'].items():assert digest((D.parents[2]/file).read_bytes())==h,file
    assert digest(img)==info['sha256'] and len(img)==info['bytes']<=0x40000
    assert struct.unpack_from('<IIIII',img)==(0xbeaf5aa5,0x0030000a,4096,len(img)-4096,zlib.crc32(img[4096:]))
    reconstructed=bytearray(source.ljust(len(img),b'\xff'))
    used=set()
    with elf.open('rb') as f:
        e=ELFFile(f)
        assert e['e_machine']=='EM_RISCV' and e.elfclass==32
        syms={s.name:s['st_value'] for s in e.get_section_by_name('.symtab').iter_symbols()}
        for section in e.iter_sections():
            size=section['sh_size']
            if size==0 or not section['sh_flags']&2:continue
            start=section['sh_addr']
            if section['sh_type']=='SHT_NOBITS':
                assert HEAP_END<=start<start+size<=STATE_END
                continue
            assert section.name in ('.text','.rodata') and APPEND<=start<start+size<=BASE+len(img)
            reconstructed[start-BASE:start-BASE+size]=section.data()
    for offset,old,new,label in info['patches']:
        i=int(offset,16)
        before,after=map(bytes.fromhex,(old,new))
        region=set(range(i,i+len(after)))
        assert 4096<=i and i+len(after)<=len(source) and len(before)==len(after)
        assert not region.intersection(used) and source[i:i+len(before)]==before
        used.update(region)
        if label in syms:
            w=int.from_bytes(after[:4],'little')
            if len(after)==8:
                j=int.from_bytes(after[4:],'little')
                target=(i-0x104a+(w&0xfffff000)+(j>>20)-(4096 if j>>31 else 0)) & 0xffffffff
            elif w&127==111:
                offs=((w>>31)<<20)|((w>>12&255)<<12)|((w>>20&1)<<11)|((w>>21&1023)<<1)
                target=BASE+i+offs-((w>>31)<<21)
            else:target=w
            assert target==syms[label],(label,hex(target),hex(syms[label]))
        reconstructed[i:i+len(after)]=after
    struct.pack_into('<II',reconstructed,12,len(reconstructed)-4096,zlib.crc32(reconstructed[4096:]))
    assert reconstructed==img
    assert syms['__state_start']==HEAP_END and syms['__state_end']-HEAP_END==info['static_bytes']
    assert STATE_END-HEAP_END==info['budget']==5500 and HEAP_END-HEAP_START==10884
    data,sections,symbols=eg.elf_read(elf)
    frames=eg.direct_stack_frames(data,sections,symbols)
    stack=audit.linked_stack(data,sections,symbols,frames)
    expanded=stack['callback_expanded']
    assert not expanded['unmatched_expected_sites']
    assert max(frames.values())<=1024 and stack['largest_bytes']<=2048 and expanded['largest_bytes']<=2432
    print('Exact image reconstruction OK',digest(img),'static',info['static_bytes'],'direct, linked, expanded',max(frames.values()),stack['largest_bytes'],expanded['largest_bytes'])
    (D/'image-verification.json').write_text(json.dumps(dict(sha256=digest(img),patches=len(info['patches']),source_hashes=len(info['sources']),
      sectors=(len(img)+4095)//4096,physical=False,static=info['static_bytes'],free=STATE_END-syms['__state_end'],
      stack=stack),indent=2)+'\n')
if __name__=='__main__':check()
