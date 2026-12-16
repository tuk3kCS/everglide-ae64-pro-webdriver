"""Execute the linked NzySL-Max image, our Web Driver, and the previous NS-LED suite offline."""
import json, sys, zlib, struct, subprocess
import build
from pathlib import Path
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
# Use this directory's pinned builder with the common NS-LED harness.
sys.path.append(str(HERE.parent/'ns-led'))
from verify import Test, LED, ACTIVE, APP, BIN, H, MAN, PACK, colors, wire, test, MAX, uc
assert MAX and build.OUT.read_bytes()==BIN
MODES=[0,3,4,5,6,7,11,12,15,16,20]
def legacy():
    # Exact v1 record layout. Check off and on profiles without automatic writes.
    flash=bytearray(b'\xff'*65536)
    for p in range(4):
        head=b'NSL1'+PACK(1)+bytes((p,p%2,1,0))+colors(p)
        record=head+PACK(zlib.crc32(head))+b'CMit'
        flash[p*16384:p*16384+428]=record
    for p in range(4):
        t=Test(bytes(flash));t.put(ACTIVE,p,1)
        assert t.op(0,p)[9:14]==bytes([1,0,100,50,0]) and t.read(p)==colors(p)
        t.save(colors(p),p,p%2)
        assert not t.mod and t.flash()==flash
        assert t.request(bytes([17,2,p,0,1])+b'NSL1')[5]==1
        t.save(colors(p),p,1,tune=(5,32,8,1))
        assert t.flash()[p*16384:p*16384+512]==flash[p*16384:p*16384+512]
        r=Test(t.flash());r.put(ACTIVE,p,1)
        assert r.op(0,p)[9:14]==bytes([1,5,32,8,1]) and r.read(p)==colors(p)
    t=Test()
    for bad in [(1,50,50,0),(0,101,50,0),(5,50,101,0),(5,50,50,2)]:
        t.save(colors(),tune=bad,expected=1)
    t.stage(colors())
    crc=zlib.crc32(bytes([0,1,2,0])+colors()+bytes([5,25,100,0]))
    t.op(3,data=PACK(crc)+bytes([5,26,100,0]),expected=4)
    assert not t.mod
    print('All four v1 migration, invalid metadata and CRC cases passed')

def animate():
    # Feed the actual JS client into the linked vendor dispatch. The Node
    # process also projects a deterministic local preview for every LED.
    js=r"""
    require('./js/lighting/ns-led.js');
    require('./js/lighting/max-preview.js');
    const stream=require('node:readline').createInterface({input:process.stdin})[Symbol.asyncIterator]();
    const transact=async frame=>{
      console.log(JSON.stringify({frame}));
      return new Uint8Array(JSON.parse((await stream.next()).value));
    };
    async function main(){
      const colors=Array.from({length:136},(_,i)=>'#'+[0,1,2].map(k=>((i*3+k)*37%256).toString(16).padStart(2,'0')).join(''));
      for(const effect of AE64NSLed.effects.keys()) {
        const profile=effect%4;
        console.log(JSON.stringify({profile}));
        const client=AE64NSLed.client({transact},profile,()=>{},true);
        for(const [brightness,speed,paint] of [[100,0,false],[37,56,true],[0,100,false],[75,100,false]]){
          const d={enabled:true,effect,brightness,speed,paint,colors};
          await client.save(d);
          const frames=[];
          for(let f=0;f<8;f++){
            const delta=Math.floor(f*400000/24000)*(8+Math.floor(speed*2/5));
            const rings=[{x:8,y:8,age:delta},{x:110,y:72,age:delta}];
            frames.push(AE64MaxPreview.grid.flatMap((p,i)=>AE64MaxPreview.color(d,i,delta>>8,rings)));
          }
          console.log(JSON.stringify({effect,brightness,speed,paint,frames}));
        }
      }
      process.exit(0);
    }
    main().catch(e=>{console.error(e);process.exit(1)});
    """
    t=Test();requests=pairs=0;seen=set()
    with subprocess.Popen(['node','-e',js],cwd=ROOT,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as child:
        while line:=child.stdout.readline():
            cmd=json.loads(line)
            if 'profile' in cmd:
                p=cmd['profile'];t.put(ACTIVE,p,1)
            elif 'frame' in cmd:
                frame=bytes(cmd['frame'])
                assert frame[0]==17 and frame[2]==p and frame[5:9]==b'NSL2'
                print(json.dumps(list(t.request(frame))),file=child.stdin,flush=True)
                requests+=1
            else:
                effect=cmd['effect'];seen.add(effect)
                r=Test(t.flash());r.put(ACTIVE,p,1)
                for k in (21,111):r.put(0x82bb8+72*k+9,1,1) # Esc and Space
                sequence=[]
                for f,expected in enumerate(cmd['frames']):
                    for bank in (0,1):
                        start=f*400000+bank*200000
                        for dt in (0,2400,16800,96000):r.task(start+dt)
                        expected_bytes=wire(bytes(expected[bank*204:bank*204+204]))
                        actual=[x for x in r.tx if x[1]==0][-1]
                        assert actual[0]==start+16800 and actual[2]&0xc00==(0x400 if bank else 0x800)
                        assert actual[3]==expected_bytes,(effect,cmd['speed'],f,bank,next((i,a,b)for i,(a,b)in enumerate(zip(actual[3],expected_bytes))if a!=b))
                    pairs+=1
                    sequence.append(bytes(expected))
                assert len([x for x in r.tx if x[1]==0])==16
                if effect and cmd['brightness']:
                    assert len(set(sequence))>1 and any(x[:204]!=x[204:] for x in sequence)
                if not cmd['brightness']:assert not any(map(any,sequence))
        assert child.wait()==0
    assert seen==set(MODES)
    print('Linked client requests',requests,'Paired preview frames',pairs)
    return dict(requests=requests,frame_pairs=pairs,pixels=pairs*136)

def stress():
    stats={}
    for mode in MODES:
        t=Test();t.save(colors(),tune=(mode,75,100,0))
        # Exercise real key latches and saturate the ring set.
        for k in range(21,35):t.put(0x82bb8+72*k+9,1,1)
        for now in (0,2400,16800,96000):t.task(now)
        hits=[0]
        def count(*a):hits[0]+=1
        h=t.m.hook_add(uc.UC_HOOK_CODE,count)
        t.task(200000)
        t.m.hook_del(h)
        stats[mode]=hits[0]
        if mode==20:
            assert t.get(int(MAN['symbols']['motion'],16)+144,1)==12
        for dt in (2400,16800,96000):t.task(200000+dt)
        for i in range(2,120):
            for dt in (0,2400,16800,96000):t.task(i*200000+dt)
        assert len([x for x in t.tx if x[1]==0])==120 and any(x[1]==1 for x in t.tx)
        assert all(pin&0xc00!=0xc00 for _,pin,_,_ in t.events)
    print('Sampled south task instructions',stats)
    return stats

if __name__=='__main__':
    result=test()
    legacy()
    result.update(legacy_profiles=4,animation_checks=animate(),sample_south_instructions=stress())
    (HERE/'verification.json').write_text(json.dumps(result,indent=2)+'\n')
    print('Passed',H(BIN))
