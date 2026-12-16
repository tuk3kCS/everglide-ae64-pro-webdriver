"""Offline independent JS to RV32 integration and cadence sweep. No files written."""
import subprocess, json
from pathlib import Path
root = Path(__file__).resolve().parents[3]
from verify import Test, ACTIVE, LED, colors, wire, inventory, H, BIN

js = r"""
require('./js/lighting/ns-led.js')
const { createInterface }=require('node:readline')
const stream = createInterface({input:process.stdin})[Symbol.asyncIterator]()
async function transact(bytes) {
  console.log(JSON.stringify(bytes))
  const packet=await stream.next()
  return new Uint8Array(JSON.parse(packet.value))
}
async function run(){
 for(let p=0;p<4;p++){
  const client = AE64NSLed.client({transact}, p, ()=>{})
  const blank=await client.read()
  if(blank.colors.length || blank.enabled) throw Error("not blank")
  const colors = Array.from({length:136},(_,n)=>'#'+[0,1,2].map(b=>((n*3*37+37*b+p)%256).toString(16).padStart(2,'0')).join(''))
  await client.save({enabled:true,colors})
  const live = await client.read()
  if(!live.enabled||String(live.colors)!==String(colors)) throw Error("wrong live state")
 }
 process.exit(0)
}
run().catch(err=>{console.error(err);process.exit(1)})
"""
inventory()
print(H(BIN))
t = Test()
with subprocess.Popen(['node','-e',js],cwd=root,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as child:
    k=0
    while packet:=child.stdout.readline():
        data=bytes(json.loads(packet))
        assert data[0]==17
        t.put(ACTIVE,data[2],1)
        answer=t.request(data)
        child.stdin.write(json.dumps(list(answer))+'\n');child.stdin.flush()
        k+=1
    assert child.wait()==0
assert k==116
print('JS to linked dispatch requests',k)
image=t.flash()
for p in range(4):
    reboot=Test(image)
    reboot.put(ACTIVE,p,1)
    assert reboot.read(p)==colors(p)
    for j in range(1,73):reboot.save(colors(p+j),p)
    expected=[LED+16384*p+i*4096 for i in (0,1,2,3,0,1)]
    assert [a for (a,n) in reboot.mod if n==4096]==expected
    assert reboot.read(p)==colors(p+72)
    assert reboot.flash()[:p*16384]==image[:p*16384]
    assert reboot.flash()[(p+1)*16384:]==image[(p+1)*16384:]
    print('rollover OK',p)
from random import Random
for us in [125,250,500,1000,1500,1750,1900,2000,2100,2200,2250,2500,3000,4000,0]:
    sim=Test(image)
    now=0
    rng=Random(93)
    while now<24_000_000:
        sim.task(now)
        now+=24*(us or rng.randint(25,3450))
    main=[x for x in sim.tx if x[1]==0]
    seq=''.join('N' if x[2]&0xc00==0x800 else 'S' for x in main)
    assert all(x[2]&0xc00 in (0x400,0x800) for x in main)
    assert all(x[3]==wire(colors()[:204] if seq[i]=='N' else colors()[204:]) for i,x in enumerate(main))
    assert all(x[1]&0xc00!=0xc00 for x in sim.events)
    assert all(b[0]-a[0]>=72000 for a,b in zip(main,main[1:]))
    for now,_,pins,_ in main:
        changes=[(t,b&0xc00) for (t,b,addr,val) in sim.events if t<=now and val&0xc00]
        assert len(changes)>=2
        (dark,off),(on,bank)=changes[-2:]
        assert off==0 and pins&0xc00==bank and on-dark>=2400 and now-on>=14400
    assert seq.startswith("N") and "NN" not in seq and "SS" not in seq
    assert len(sim.tx)>len(main)
    if 0<us<=1900:assert len(main)==120
    print(f'{us:>4} us interval, {seq.count("N"):>3} N, {seq.count("S"):>3} S, {len(sim.tx)-len(main):>3} strip, alternating')
