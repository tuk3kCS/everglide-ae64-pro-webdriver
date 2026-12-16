"use strict";
const assert = require("node:assert/strict");
const { AE64HidTransport } = require("../../protocol.js");
require("../../js/lighting/ns-led.js");
const { client, crc32 } = globalThis.AE64NSLed;
async function main() {
  assert.equal(crc32(Buffer.from("123456789")),0xcbf43926);
  const info=new Uint8Array(64);
  info.set([1,2,0,0,0,48,0,10,0,1,0,0]);
  info.set([78,83,76,69,68,1],48);
  const transport=new AE64HidTransport({});
  transport.transact=async()=>info.slice();
  assert.equal((await transport.getDeviceInfo()).nsLed,true);
  for(const pos of [7,9,16,48,49,50,51,52,53]) {
    info[pos]^=1;
    assert.equal((await transport.getDeviceInfo()).nsLed,undefined);
    info[pos]^=1;
  }
  info[53]=2;
  const maxInfo=await transport.getDeviceInfo();
  assert.equal(maxInfo.nsLedMax,true);
  assert.equal(maxInfo.firmwareDisplay,"v0.1.0.0-NzySL-Max");
  info[53]=3;
  assert.equal((await transport.getDeviceInfo()).nsLed,undefined);
  assert.throws(()=>client({},4,()=>{}),/Invalid LED profile/);
  // Reject incompatible protocols, settings or mixed journal generations.
  const sample={enabled:true,colors:Array(136).fill("#cd2240"),effect:5,brightness:20,speed:50,paint:false};
  let version=2, serial=4;
  const max=client({async transact(p) {
    assert.equal(p[8],50);
    const r=new Uint8Array(64);
    r.set([17,p[1],0,p[3],1,0,78,83,version,1,5,20,50,0]);
    r[60]=serial++;
    return r;
  }},0,()=>{},true);
  for(const bad of [{effect:10},{effect:256},{speed:-1},{brightness:101},{paint:1}])
    await assert.rejects(max.save({...sample,...bad}),/effect settings/);
  await assert.rejects(max.read(),/profile changed/);
  version=1;
  await assert.rejects(max.read(),/Unexpected NS-LED reply/);
  for(let profile=0;profile<4;profile++){
    const calls=[];
    let saved=null, staged=[], mode=0, fail="", stale=false;
    const port={async transact(p,{beforeSend}) {
      beforeSend();
      assert.deepEqual(p.slice(5,9),[78,83,76,49]);
      const [family,op,id,n,en]=p;
      assert.equal(family,17);assert.equal(id,profile);
      calls.push(op);
      const r=new Uint8Array(64);
      r.set([17,op,id,n,mode,0,78,83,1]);
      if(op===0)r[9]=fail==="foreign"?2:Number(!!saved);
      if(op===1) {
        r.set(saved.slice(51*n,51*n+51),9);
        if(fail==="corrupt")r[9]^=1;
        if(fail==="wrong")r[2]^=1;
      }
      if(op===2) {
        if(!n)staged=[];
        assert.equal(n*51,staged.length);
        assert.equal(p.length,60);
        staged.push(...p.slice(9));
        if(n===2&&fail==="late")stale=true;
        if(n===3&&fail==="reject")r[5]=3;
      }
      if(op===3) {
        assert.equal(staged.length,408);
        assert.equal(crc32(staged),Buffer.from(p).readUInt32LE(9));
        saved=staged;mode=en;
      }
      return r;
    }};
    const c=client(port,profile,()=>{if(stale)throw Error("stale session");});
    assert.deepEqual(await c.read(),{enabled:false,colors:[]});
    const data={enabled:true,colors:Array.from({length:136},(_,i)=>"#"+(i*83321+profile).toString(16).padStart(6,"0"))};
    await assert.rejects(c.save({...data,colors:[]}),/136/);
    assert.deepEqual(await c.save(data),data);
    fail="foreign";
    await assert.rejects(c.save(data),/read-only/); assert.equal(calls.at(-1),0);
    fail="reject";
    await assert.rejects(c.save(data),/out of order/); assert.equal(calls.at(-1),4);
    fail="wrong";await assert.rejects(c.read(),/profile or chunk/);
    fail="corrupt";await assert.rejects(c.save(data),/readback failed/);
    fail="late";await assert.rejects(c.save(data),/stale session/); assert.equal(calls.at(-1),2);
  }
  console.log("PASS: NS-LED identity, four profiles, guards, chunks, CRC, conflicts, stale transport and readback.");
}
main().catch(e=>{console.error(e);process.exitCode=1;});
