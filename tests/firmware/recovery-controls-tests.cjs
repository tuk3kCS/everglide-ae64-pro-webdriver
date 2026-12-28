"use strict";
const { englishError } = require("../english.cjs");
const assert = require("node:assert/strict"), api = require("../../js/gamepad/protocol.js");
const info = { boardId: 0x0030000a, runMode: 0, customFirmware: "0.16.2.0" };

function simulate(packet, d) {
  const out = new Uint8Array(64), data = new DataView(out.buffer), input = new DataView(packet.buffer);
  out.set(packet.slice(0, 8)); out[9] = 24; out[10] = 2;
  if (packet[9]) {
    d.writes++;
    if (packet[9] !== 12 || input.getUint32(10, true) !== d.revision) { out[8] = 3; return out; }
    const p = input.getUint16(14, true), r = input.getUint16(16, true);
    if (d.p !== p || d.r !== r) d.progress = 1;
    if (packet[21] === 3) d.progress = 1;
    else if (packet[21]) {
      if (packet[21] !== d.confirmable) { out[8] = 4; return out; }
      d.progress++;
    }
    d.p = p; d.r = r; d.speed = input.getUint16(18, true); d.pref = packet[20];
    d.revision++; d.confirmable = 0;
  }
  data.setUint16(12, d.p, true); data.setUint16(14, d.r, true); data.setUint16(16, d.speed, true);
  data.setUint32(18, d.revision, true);
  data.setUint16(22, d.esc, true); data.setUint16(24, d.space, true);
  out.set([d.pref, d.active, d.progress, d.reason, d.confirmable, d.valid, d.slot, d.boot], 26);
  return out;
}
const initial = { p:65535, r:65535, speed:500, revision:0, pref:0, active:1, progress:0, reason:3,
  confirmable:0, valid:3, esc:52123, space:53021, slot:0, boot:0, writes:0 };

async function main() {
  let d = { ...initial }, requests = 0, corrupt = () => {};
  const transport = { raw: async p => {
    requests++;
    assert.deepEqual([...p.slice(0, 3)], [0x10, 0x3f, 1]);
    const out = simulate(p, d); corrupt(out); return out;
  }};
  const read = () => api.readRecovery(transport, info);
  const save = (snapshot, changes) => api.saveRecovery(transport, info, snapshot, changes);
  for (const patch of [{boardId:0}, {runMode:255}, {customFirmware:null}, {customFirmware:"0.16.1.1"}, {customFirmware:"0.17.5.1"}])
    await assert.rejects(api.readRecovery(transport, {...info, ...patch}), englishError(/compatible firmware/));
  assert.equal(requests, 0);
  let a = await read();
  await assert.rejects(api.requestRecoveryRestart(transport, info, a), englishError(/Verify recovery/));
  assert.equal(a.progress, 0); assert.equal(a.qualified, false); assert.equal(a.space, 53021);
  for (const [pressedMax, releasedMin] of [[0, 1025], [20000,20000], [20000,20999], [50000, 10000], [60000, 65535]])
    await assert.rejects(save(a, { pressedMax, releasedMin }), englishError(/thresholds/));
  await save(a, { mouseSpeed: 500 }); assert.equal(d.writes, 0);
  a = await save(a, { mouseSpeed: 750 }); assert.equal(a.progress, 0); assert.equal(a.mouseSpeed, 750);
  const stale = a;
  a = await save(a, { pressedMax:27000, releasedMin:50000 });
  await assert.rejects(save(stale, {preference:2}), englishError(/settings changed/));
  d.slot = 1; await assert.rejects(save(a, {preference:2}), englishError(/profile 1/));
  a = await save(a, {mouseSpeed:1300}); assert.equal(a.mouseSpeed, 1300);
  d.slot = 0;
  a = await save(a, {preference:2});
  assert.equal(a.active, 1); assert.equal(a.preference, 2);
  await assert.rejects(save(a, {op:1}), englishError(/cold boot/));
  d.boot = 2; d.reason = 0; d.confirmable = 1;
  a = await save(await read(), {op:1}); assert.equal(a.progress, 2);
  await assert.rejects(save(a, {op:2}), englishError(/cold boot/));
  d.reason = 2; d.confirmable = 2;
  a = await save(await read(), {op:2}); assert.equal(a.qualified, true);
  d.valid = 1; a = await read(); assert.equal(a.qualified, false); assert.equal(a.space, null);
  d.valid = 3;
  d.space = 65535; assert.equal((await read()).qualified, false);
  d.space = 53021;
  for (const customFirmware of ["0.17.5.2","0.17.6.0"]) {
    d.active = 2; d.reason = 0;
    assert.equal((await api.readRecovery(transport, {...info, customFirmware})).active, 2);
    d.active = 1; d.reason = 2;
    assert.equal((await api.readRecovery(transport, {...info, customFirmware})).active, 1);
  }
  for (const [offset, byte] of [[9, 16], [10, 1], [11, 1], [26, 0], [27, 2], [28, 0], [29, 4], [30, 3], [31, 4], [32, 4], [33, 3]]) {
    corrupt = out => out[offset] = byte;
    await assert.rejects(read(), englishError(/recovery/));
  }
  corrupt = () => {};
  a = await save(await read(), {op:3}); assert.equal(a.progress, 1);
  const before = requests;
  corrupt = out => { if (requests === before + 3) out[16] ^= 1; };
  await assert.rejects(save(a, {mouseSpeed:1400}), englishError(/did not confirm/));
  console.log("PASS: v2 read and verified save, unsupported builds, sentinel, speed, conflicts, profile isolation, boot proofs, route and corruption.");
}
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { simulate, initial };
