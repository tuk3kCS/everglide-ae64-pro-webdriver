"""Linked RV32 gamepad restore regressions. Uses in-memory fixtures only.
SPDX-License-Identifier: MIT
"""
import json
from pathlib import Path
import struct
import sys
import zlib

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT/'replay'))
from compare import Board, load, digest, uc

assert __debug__
PREVIOUS = '70addd4388bb5dc1a093643a78d4f27070b42154dbc59daf4eb5acbac39dcdef'
PROFILE = 0x836c0
BASE = 0x800b3c00
STRIDE = 0x4000
CEILING = struct.pack('<64H', *([10000]*64))
WIRE, MAP, TRANSPORT, SRC = 0x93000, 0x93200, 0x93400, 0x93600
OUTPUTS = [(WIRE,208), (MAP,268), (TRANSPORT,1)]


def historic():
    folder = ROOT.parent/'v0195'
    raw = folder/'AE64-Pro-v0.19.5.candidate'
    assert digest(folder/'build-manifest.json') == 'd34c23f3f3b52d7291df58e3b58579a6d90d2387a508eeb7e203890cb158fd18'
    old = json.loads((folder/'build-manifest.json').read_bytes())
    assert digest(raw) == old['sha256'] == PREVIOUS
    b = Board(raw.read_bytes(), {})
    b.syms = old['symbols']
    # Historic image has no ELF. Check the ABI positions against each
    # publication and the known v0195 state base in its pinned binary.
    assert b.syms['state'] == 0x8acc0
    b.fields = dict(vendor=0x8acc0,mapping=0x8ae30,profile=0x8b5db,
                    profile_valid=0x8b620,usb_enabled=0x8b621,
                    initialized=0x8b624,key_context=0x8b5dd,usb_preference_enabled=0x8b623)
    return b


def trace(b):
    b.calls = []
    def hook(u,pc,*args):
        b.calls.append(pc)
    pc=b.syms['gp_wire_decode']
    b.u.hook_add(uc.UC_HOOK_CODE,hook,begin=pc,end=pc)


def record(wire, profile=0, revision=1, usb=0):
    header = struct.pack('<4s4BHHI', b'GPR2',2,profile,usb,0,208,0,revision)
    return header+struct.pack('<I', zlib.crc32(header+wire))+bytes(12)+wire


def edit(data, at, val):
    return data[:at]+bytes([val])+data[at+1:]


def default(b):
    return b.read(b.syms['default_profile'],208)

def restore(b, image, profile, valid, decodes, null=None):
    # Guard all outputs independently and require no change on failure.
    fill = b'\xa5'
    for p,n in OUTPUTS:
        b.put(p-8,fill*(16+n))
    b.put(SRC,image)
    args=[SRC,profile,WIRE,MAP,TRANSPORT]
    if null is not None:
        args[null]=0
    b.calls.clear()
    assert b.call('gp_storage_restore',*args)==int(valid), (profile,image.hex())
    assert len(b.calls)==decodes
    assert b.read(SRC,240)==image
    for p,n in OUTPUTS:
        assert b.read(p-8,8)==b.read(p+n,8)==fill*8
        if not valid:
            assert b.read(p,n)==fill*n
    if valid:
        assert b.read(WIRE,208)==image[32:] and b.get(TRANSPORT)==image[38]
        assert b.read(MAP,4)==image[12:16] and b.get(MAP+4,4)==image[37]
        return b.read(MAP,268)


def publish(b, image, profile, wire, revision, decodes):
    b.calls.clear()
    field=b.fields
    address=b.call('gp_storage_address',profile)
    assert address==(BASE+profile*STRIDE if profile<4 else 0)
    if address:
        b.put(address,image)
    b.set(PROFILE,profile)
    usb=(field['usb_enabled'],field['usb_preference_enabled'])
    original=tuple(b.get(p) for p in usb)
    b.call('gp_load_current')
    assert len(b.calls)==decodes, (len(b.calls),decodes)
    assert tuple(b.get(p) for p in usb)==original
    assert b.get(field['profile'])==profile and b.get(field['profile_valid'])==(profile<4)
    vendor=b.read(field['vendor'],358)  # ends before version-specific pointers
    assert vendor[:208]==wire and vendor[208:336]==CEILING
    assert vendor[336:]==struct.pack('<I',revision)+bytes(16)+b'\xfe\x01'
    mapping=b.read(field['mapping'],268)
    assert mapping[:8]==struct.pack('<II',revision,wire[5])
    return mapping


def fixtures(w):
    # Explicit expected behavior independent of the previous linked image.
    for p in range(4):
        for mode in range(3):
            for caps in (1,2):
                a=bytearray(w)
                a[5:7]=bytes([mode,caps])
                a[16:96:8]=bytes(range(10))
                a[176:190]=bytes(range(10,23))+b'\x3f'
                struct.pack_into('<HHH',a,18,0,10,10)
                struct.pack_into('<HHH',a,26,9999,10000,10000)
                struct.pack_into('<H',a,10,9499)
                rev=(0,1,0xfffffffe,0xffffffff)[p]
                yield 'valid',p,record(bytes(a),p,rev,p&1)
    for key in range(64):
        yield 'valid',0,record(edit(w,16,key),revision=key)
    for p in (4,255):
        yield 'header',p,record(w,p)
    yield 'header',0,record(w,1)
    yield 'header',3,b'\xff'*240
    yield 'header',1,bytes(240)
    for offset in (0,4,6,7,8,9,10,11,20,31):
        # Force rejection by header constraints even with valid CRC.
        src=record(w)
        bad=edit(src,offset,src[offset]^2)
        yield 'header',0,bad[:16]+struct.pack('<I',zlib.crc32(bad[:16]+bad[32:]))+bad[20:]
    for offset in (12,16,32,48,100,239):
        src=record(w)
        yield 'header',0,edit(src,offset,src[offset]^1)
    for offset,value in [(0,0),(4,1),(5,3),(6,0),(6,3),(7,8),(8,0),(9,1),(14,23),
                         (16,64),(17,1),(96,255),(189,64),(190,1),(207,1)]:
        yield 'semantic',0,record(edit(w,offset,value))
    for first,second in [(16,24),(16,189),(176,177)]:
        yield 'semantic',0,record(edit(edit(w,first,0),second,0))
    for first,last,maximum in [(0,9,9),(500,500,4000),(0,4001,4000),(0,5000,10001)]:
        yield 'semantic',0,record(w[:18]+struct.pack('<HHH',first,last,maximum)+w[24:])
    yield 'semantic',0,record(w[:10]+struct.pack('<H',9500)+w[12:])


def run():
    old=historic()
    new,path,manifest=load(20)
    assert new.read(new.syms['gp_storage_ceiling'],128)==CEILING
    initial=default(old)
    assert initial==default(new)
    flash_writes=[]
    for b in (old,new):
        trace(b)
        b.u.hook_add(uc.UC_HOOK_MEM_WRITE,lambda u,op,a,*args:flash_writes.append(a),
                     begin=0x80000000,end=0x800fffff)
    cases=list(fixtures(initial))
    counts=dict(valid=0,header=0,semantic=0,unsupported_transport=0)
    calls=[0,0]
    for category,p,image in cases:
        counts[category]+=1
        valid=category=='valid'
        direct=restore(new,image,p,valid,int(category!='header'))
        unsupported=valid and image[38]!=2 and image[37]!=0
        counts['unsupported_transport']+=int(unsupported)
        wire=image[32:] if valid and not unsupported else initial
        revision=int.from_bytes(image[12:16],'little') if valid else 1
        maps=[]
        for i,b in enumerate((old,new)):
            b.reset()
            b.set(b.fields['usb_enabled'],1)
            b.set(b.fields['usb_preference_enabled'],1)
            n=1+int(category=='semantic')+int(unsupported)+int(valid and i==0)
            maps.append(publish(b,image,p,wire,revision,n))
            calls[i]+=n
        assert maps[0]==maps[1]
        if valid and not unsupported:
            assert maps[1]==direct
    # Without resetting vendor state, reloading increments the active
    # revision even through a corrupt profile and uint32 rollover.
    for b in (old,new):
        b.reset()
    for i,p in enumerate((0,1,2,3,0,3,1,2)):
        wire=edit(initial,16,i)
        image=record(wire,p,0xfffffffe if not i else 777)
        if i==2:
            image=edit(image,16,image[16]^1)
            wire=initial
        args=(image,p,wire,(0xfffffffe+i)&0xffffffff)
        assert publish(old,*args,1 if i==2 else 2)==publish(new,*args,1)
    good=record(initial)
    for null in (0,2,3,4):
        restore(new,good,0,False,int(null in (3,4)),null=null)
    for bit in range(240*8):
        offset=bit//8
        restore(new,edit(good,offset,good[offset]^(1<<(bit%8))),0,False,0)
    assert flash_writes==[] and manifest['sha256']==digest(path)
    result=dict(sha256=manifest['sha256'],elf_sha256=manifest['elf_sha256'],
                hardware=False,script_sha256=digest(Path(__file__)),reference=PREVIOUS,
                linked_restore_cases=len(cases),categories=counts,profile_transitions=8,
                null_arguments=4,one_bit_corruptions=1920,flash_writes=0,
                supported_restore_decodes=dict(v0195=2,v020=1),
                total_decodes_cold_fixtures=dict(v0195=calls[0],v020=calls[1]))
    (HERE/'restore-results.json').write_bytes((json.dumps(result,indent=2)+'\n').encode())
    print(json.dumps(result))


if __name__=='__main__':
    run()
