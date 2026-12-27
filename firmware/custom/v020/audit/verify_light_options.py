"""Exercise the actual tagged NSL2 packets and keymap erase pair on both images.
SPDX-License-Identifier: MIT
"""
import json
import verify_boundary as v
import verify_lighting as l

TAG=b'LGT1'
def packet(p, old=None, new=None):
    if old is None:return bytes((17,0,p,0,0))+b'NSL2'+TAG
    body=bytes((7,p,0,0))+b'NSL2'+TAG+bytes((old,new))
    return b'\x11'+l.checked(body)

def read(t,p,expected):
    plain=t.request(packet(p)[:9])
    extended=t.request(packet(p))
    assert plain[5]==extended[5]==0 and plain[2]==extended[2]==p
    assert plain[:16]==extended[:16] and plain[21:]==extended[21:]
    assert plain[16:21]==bytes(5) and extended[16:21]==TAG+bytes([expected])

def test(raw,syms):
    changes=rejects=0
    seed=l.factory_fixture()
    t=l.Fixture(raw,syms,seed)
    for p in range(4):
        t.load(p)
        read(t,p,0)
        before=t.flash()
        cmd=packet(p,0,3)
        for bad in [packet(p,1,2),packet(p,0,4),packet((p+1)%4,0,2),
                    cmd[:9]+b'BAD!'+cmd[13:],cmd[:-1]+bytes([cmd[-1]^1])]:
            assert t.request(bad)[5]!=0
            rejects+=1
        assert t.flash()==before
        offset=l.keymap(p)+0x1bb0
        for old,new in [(0,1),(1,3),(3,2),(2,0),(0,3)]:
            t.ops.clear()
            before=t.flash()
            reply=t.request(packet(p,old,new))
            assert reply[5]==0 and reply[16:21]==TAG+bytes([new]), (p,old,new,reply.hex())
            assert [entry for entry in t.ops if entry[1]==8192]==[(l.keymap(p),8192)]
            assert t.mem(offset,12)==(l.checked(TAG+bytes([p,new,0,0])) if new else b'\xff'*12)
            start=l.keymap(p)-0x800a0000
            after=t.flash()
            assert before[:start]==after[:start] and before[start+8192:]==after[start+8192:]
            for i,j in ((0,5804),(0x1700,0x1930),(0x1bc0,0x1bec),(0x1d10,0x1d20)):
                assert before[start+i:start+j]==after[start+i:start+j], (p,i)
            t.ops.clear()
            assert t.request(packet(p,new,new))[5]==0 and not t.ops
            read(t,p,new)
            t=l.Fixture(raw,syms,after,p)
            read(t,p,new)
            changes+=1
        # An unrelated native save must keep both bits across profile changes.
        t.call(syms['board_fn_save_hook'])
        t.load((p+1)%4)
        t.load(p)
        read(t,p,3)
    for p in range(4):
        t.load(p)
        read(t,p,3)
    return dict(profiles=4,changes=changes,rejected=rejects)

if __name__=='__main__':
    assert __debug__
    m=json.loads((l.D/'build-manifest.json').read_bytes())
    paired=json.loads((l.D/'non-socdv2-manifest.json').read_bytes())
    assert paired['base_sha256']==m['sha256']
    results={}
    for name,h in [('AE64-Pro-v0.20.candidate',m['sha256']),(paired['name'],paired['sha256'])]:
        results[h]=test(v.pinned(l.D/name,h),m['symbols'])
    print(json.dumps(dict(sha256=m['sha256'],hardware=False,results=results,result='PASS')))
