"use strict";
const assert=require("node:assert/strict");
const GP=require("../../../js/gamepad/protocol.js");
const RGB=require("../../../js/lighting/fn-rgb.js");
const {AE64HidTransport}=require("../../../protocol.js");
const updater=require("../../../js/firmware/flasher.js");
const lines=require("node:readline").createInterface({input:process.stdin});
const replies=lines[Symbol.asyncIterator]();
const send=async data=>{
  console.log(typeof data==="string" ? data : Buffer.from(data).toString("hex"));
  return Uint8Array.from(Buffer.from((await replies.next()).value,"hex"));
};
(async()=>{
  const manifest=require('./build-manifest.json');
  const bytes=require('node:fs').readFileSync(require('node:path').join(__dirname,'AE64-Pro-v0.20.candidate'));
  globalThis.location=new URL("http://127.0.0.1/");
  assert.equal(manifest.version,"0.20.0.0");
  assert.equal(manifest.approved,false);
  assert.equal(manifest.bytes,bytes.length);
  assert.equal(require("node:crypto").createHash("sha256").update(bytes).digest("hex"),manifest.sha256);
  for(const e of [...updater.localTestFirmwares(),...updater.experimentalBuilds,updater.endgame194]) {
    assert.notEqual(e.sha256,manifest.sha256);
    assert.notEqual(e.customFirmware,manifest.version);
  }
  assert.throws(()=>updater.inspect(bytes,manifest.sha256),/not approved/);
  const t=Object.create(AE64HidTransport.prototype);
  Object.defineProperty(t,"connected",{value:true}); t.transact=t.raw=send;
  const info=await t.getDeviceInfo();
  assert.equal(info.customFirmware,"0.20.0.0");
  assert.ok(info.nsLedMax && info.nsLed && !info.native18 && t.nativeAutosave);
  assert.ok(GP.supportsRecovery(info) && GP.supportsNativeDiagnostics(info));
  const reconnect=updater.decodeInfo(await send([1,2]));
  assert.ok(reconnect.nsLedMax && reconnect.customFirmware===info.customFirmware);
  assert.ok(updater.requiresRecovery(reconnect));
  const wrong=await send([1,2]);
  wrong[10]=0;
  assert.equal(updater.decodeInfo(wrong).customFirmware,null);
  assert.equal(updater.decodeInfo(wrong).nsLed,false);
  const caps=await GP.read(t);
  assert.ok(caps.curvePoints && caps.transports.xinput && caps.persistent);
  await GP.readUsbState(t);
  await GP.readKeyboardTransport(t);
  await GP.readAdcPipeline(t);
  await GP.readStageTiming(t);
  for(let i=0;i<=10;i++)await GP.readScanIntervals(t,null,i);
  for(let i=0;i<64;i++){
    const k=await GP.readKeySnapshot(t,i);
    assert.equal(k.id,i);
    if(i===22||i===23)assert.deepEqual([k.row,k.col],[2,i-14]);
  }
  await send("factory");
  assert.equal((await GP.readKeySnapshot(t,22)).managed,false);
  await GP.readRecovery(t,info);
  const rgb=new RGB.Client(t);
  for(let i=0;i<4;i++)assert.ok((await rgb.read(0,i)).persistent);
  const {colors,revision}=await rgb.read(0,1);
  colors[0]="#ff0000";
  await rgb.write(0,1,{enabled:true,colors,revision});
  await send("reload");
  assert.equal((await rgb.read(0,1)).colors[0],"#ff0000");
  await GP.upload(t,caps.config,{profileIndex:0});
  await send("reload");
  assert.deepEqual((await GP.read(t)).config,caps.config);
  assert.equal((await rgb.read(0,1)).colors[0],"#ff0000");
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>lines.close());
