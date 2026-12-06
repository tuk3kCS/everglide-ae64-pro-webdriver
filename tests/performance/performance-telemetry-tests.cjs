"use strict";
const assert = require("node:assert/strict");
const performance = require("../../js/app/performance-telemetry.js");

function fixture(change = (reply) => reply) {
  const commands = [];
  let token;
  return { commands, async raw(q, { matcher }) {
    assert.equal(q.length, 64);
    assert.equal(Buffer.from(q.subarray(4, 8)).toString(), "APF1");
    assert.ok(q.subarray(10 + q[9]).every((v) => v === 0));
    commands.push(q[1]);
    const reply = new Uint8Array(64), d = new DataView(reply.buffer), request = new DataView(q.buffer);
    reply.set(q.subarray(0, 8));
    if (q[1] === 0x40) {
      reply[9] = 8;d.setUint32(10, 0x0030000a, true);reply.set([2, 7, 1, 0], 14);
    } else if (q[1] === 0x42) {
      token = request.getUint32(10, true);assert.notEqual(token, 0);
      reply[9] = 4;d.setUint32(10, 42, true);
    } else {
      assert.equal(q[1], 0x43);
      assert.equal(request.getUint32(10, true), 42);
      assert.equal(request.getUint32(14, true), token);
      const page = q[18];
      reply[9] = 52;
      d.setUint32(10, 42, true);d.setUint32(14, 1004, true);
      reply.set([page, 1, 7, 31], 18);
      if (page) { d.setUint32(30, 986, true);reply.set([3, 2, 2, 0], 42);reply[58] = 3; }
      else { d.setUint32(22, 1039, true);d.setUint32(26, 2, true); }
    }
    const packet = change(reply, q);
    assert.ok(matcher(packet));
    return packet;
  } };
}

(async () => {
  const live = fixture(), tick = () => Promise.resolve(), always = () => true;
  const snapshot = await performance.capture(live, always, tick);
  assert.deepEqual(live.commands, [0x40, 0x42, 0x43, 0x43]);
  assert.equal(snapshot.id, 42);
  assert.deepEqual(snapshot.stages.scanner, { calls: 1039, inclusiveMs: 2 });
  assert.equal(snapshot.durationMs, 1004);
  assert.equal(snapshot.completions, 986);
  assert.equal(snapshot.reportTargetHz, 500);
  assert.equal(snapshot.queueDepth, 3);
  assert.equal(snapshot.validity.adc, "unavailable");

  const stock = fixture((reply) => { reply[1] = 255;return reply; });
  assert.equal(await performance.capture(stock, always, tick), null);
  assert.equal(await performance.capture(stock, always, tick), null);
  assert.deepEqual(stock.commands, [0x40]);

  let eligible = true;
  const paused = fixture();
  await assert.rejects(performance.capture(paused, () => eligible, () => { eligible = false; }), /paused/);
  assert.deepEqual(paused.commands, [0x40, 0x42]);
  await assert.rejects(performance.capture(live, () => false, tick), /paused/);

  for (const [field, value] of [[18, 2], [19, 3], [20, 5], [21, 0], [44, 9], [45, 1], [58, 9], [63, 1]]) {
    const malformed = fixture((reply, q) => { if (q[1] === 0x43 && q[18]) reply[field] = value;return reply; });
    await assert.rejects(performance.capture(malformed, always, tick), /Invalid performance/);
  }
  const inconsistent = fixture((reply, q) => { if (q[1] === 0x43 && q[18]) reply[14]++;return reply; });
  await assert.rejects(performance.capture(inconsistent, always, tick), /Inconsistent performance window/);

  const busy = fixture((reply, q) => { if (q[1] === 0x42) { reply[8] = 3;reply.fill(0, 9); } return reply; });
  await assert.rejects(performance.capture(busy, always, tick), /keyboard is busy/);
  await assert.rejects(performance.capture({ raw: async () => { throw new Error("timed out"); } }, always, tick), /timed out/);
  console.log("PASS: APF1 WebHID session assembly, unsupported cache, clock consistency, malformed pages, pause, busy and timeout.");
})().catch((error) => { console.error(error);process.exitCode = 1; });
