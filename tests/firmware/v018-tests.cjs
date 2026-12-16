"use strict";
// No WebHID or network. Freeze the protocol independently of the UI renderer.
const assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path"), crypto=require("node:crypto");
const {AE64HidTransport,decodeAdvanced}=require("../../protocol.js");
const root=path.resolve(__dirname,"../../firmware/custom/v018");
const read=name=>fs.readFileSync(path.resolve(root,name));
const digest=data=>crypto.createHash("sha256").update(data).digest("hex");
const manifest=JSON.parse(read("build-manifest.json"));
const binary=read("../../"+manifest.image);
assert.equal(binary.length,manifest.bytes);
assert.equal(digest(binary),manifest.sha256);
assert.equal(digest(read("../../"+manifest.base)),manifest.base_sha256);
for(const [source,hash] of Object.entries(manifest.source_sha256_lf))
  assert.equal(digest(read(source==="geometry.h"?"../nzysl-max/"+source:source).toString().replaceAll("\r\n","\n")),hash,source);
for(const name of ["verification.json","input-verification.json"])
  assert.equal(JSON.parse(read(name)).sha256,manifest.sha256,"Stale evidence: "+name);
assert.ok(manifest.static_bytes<=manifest.static_budget && manifest.static_budget===5116);
assert.ok(manifest.heap_remaining>=11268);
const positions=[{row:1,col:2},{row:2,col:1},{row:2,col:3}], keycodes=[26,4,7];
const packets=[];
const device={transact:async p=>packets.push(p)};
const write=(args,guard)=>AE64HidTransport.prototype.setSocdTriple.call(device,{positions,keycodes,...args},guard);
(async()=>{
  const ABC="060201020a020102031a0004000700", BAC="060202010a0102020304001a000700";
  const CAB="060202030a0102020107001a000400", CBA="060202030a02010102070004001a00";
  for(const [socdMode,modes] of ["000","122","212","333"].entries()) {
    for(let extra=0;extra<=50;extra++) {
      packets.length=0;
      await write({socdMode,extra});
      const expected=[ABC,BAC,socdMode===2?CBA:CAB];
      assert.equal(packets.length,3);
      for(const [i,p] of packets.entries()) {
        assert.equal(Buffer.from(p).toString("hex"),expected[i]+extra.toString(16).padStart(2,"0")+"000"+modes[i]);
        const readback=decodeAdvanced(Uint8Array.from([6,1,...p.slice(2)]));
        assert.equal(readback.socdMode,Number(modes[i]));
        assert.equal(readback.extra,extra);
      }
    }
  }
  packets.length=0;
  for(const invalid of [{socdMode:4},{extra:51},{extra:-1},{keycodes:[0,4,7]},{keycodes:[4,4096,6]},
    {positions:[positions[0],...positions.slice(0,2)]},{positions:positions.slice(1)}])
    await assert.rejects(write(invalid),RangeError);
  assert.equal(packets.length,0);
  await assert.rejects(write({},()=>{if(packets.length) throw Error("slot changed");}),/slot changed/);
  assert.equal(packets.length,1);
  console.log("PASS v0.18 build evidence, 612 factory SOCDV2 records, invalid settings and interrupted writes");
})().catch(e=>{console.error(e);process.exitCode=1;});
