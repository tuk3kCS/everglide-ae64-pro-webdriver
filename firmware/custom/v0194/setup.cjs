"use strict";
// The other side is a local RV32 emulator on stdin/stdout, never WebHID.
const assert=require("node:assert/strict");
const gp=require("../../../js/gamepad/protocol.js");
const lines=require("node:readline").createInterface({input:process.stdin});
const rx=lines[Symbol.asyncIterator]();
async function send(value) {
  console.log(typeof value==="string" ? value : Buffer.from(value).toString("hex"));
  return Uint8Array.from(Buffer.from((await rx.next()).value,"hex"));
}
const t={raw:send}, info={boardId:0x0030000a,firmware:"0.1.3.0",runMode:0,customFirmware:"0.19.4.0"};
const read=()=>gp.readRecovery(t,info);
const save=(d,changes)=>gp.saveRecovery(t,info,d,changes);
(async()=>{
  let d=await read();
  assert.equal(d.progress,0);
  d=await save(d,{pressedMax:28000,releasedMin:48000});
  d=await save(d,{preference:2});
  assert.equal(d.confirmable,0);
  await assert.rejects(save(d,{op:1}),/Reconnect/);
  await send("rest");
  d=await read();
  assert.equal(d.confirmable,1);
  await assert.rejects(gp.readRecovery(t,{...info,customFirmware:"0.19.2.0"}),/Inconsistent/);
  d=await save(d,{op:1});
  assert.equal(d.active,1);
  await send("mixed");
  await assert.rejects(save(await read(),{op:2}),/Reconnect/);
  await send("held");
  d=await save(await read(),{op:2});
  assert.ok(d.qualified && d.active===1);
  await send("rest");
  assert.equal((await read()).active,2);
  await send("recalibrated");
  d=await read();
  assert.ok(!d.qualified && d.needsRearm && !d.confirmable && d.active===1);
  d=await save(d,{op:3});
  assert.ok(!d.needsRearm && d.progress===1 && !d.confirmable);
  await send("recalibrated");
  assert.equal((await read()).confirmable,1);
})().catch(e=>{ console.error(e); process.exitCode=1; }).finally(()=>lines.close());
