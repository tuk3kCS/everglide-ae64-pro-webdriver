"use strict";
const { englishError } = require("../english.cjs");
// Offline tests only: fake transports and, optionally, a compiled stdin C harness.
const assert = require("node:assert/strict"), cp = require("node:child_process");
const Model = require("../../js/gamepad/model.js"), Protocol = require("../../js/gamepad/protocol.js");
let checks = 0;
const equal = (a, b) => { assert.deepEqual(a, b); checks++; };
const makeView = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);

async function main() {
  equal(Protocol.crc32(Buffer.from("123456789")), 0xcbf43926);
  const config = Model.defaults(), wire = Protocol.encode(config);
  equal(wire.length, 208); equal(Protocol.encode(Protocol.decode(wire)), wire);
  equal(Array.from(wire.slice(0, 16)), [65, 71, 67, 50, 2, 1, 2, 1, 1, 0, 244, 1, 244, 1, 24, 0]);
  const curves = Model.defaults();
  curves.bindings[2].curve = [[25, 75], [100, 200], [150, 10], [200, 120]];
  curves.bindings[10].key = 40;
  const curveWire = Protocol.encode(curves);
  equal(Protocol.decode(curveWire).bindings, curves.bindings);
  equal(Array.from(curveWire.slice(112, 120)), curves.bindings[2].curve.flat());
  equal(curveWire[176], 40);
  const badPoints = curveWire.slice(); badPoints[114] = badPoints[112];
  assert.throws(() => Protocol.decode(badPoints), englishError(/strictly increasing/)); checks++;
  const reordered = { ...config, bindings: [...config.bindings].reverse() };
  equal(Protocol.encode(reordered), wire);
  const corrupt = wire.slice(); corrupt[9] = 1; assert.throws(() => Protocol.decode(corrupt)); checks++;
  const unsupported = { raw: async () => { const r = new Uint8Array(64); r.set([16, 255]); return r; } };
  await assert.rejects(Protocol.probe(unsupported), Protocol.UnsupportedFirmwareError); checks++;
  let writes = 0;
  const wrongBoard = { raw: async (request) => { const reply = request.slice(); reply[9] = 20; reply.set([1, 2, 3, 4, 2, 24, 1, 0], 10); return reply; } };
  await assert.rejects(Protocol.upload(wrongBoard, config), Protocol.UnsupportedFirmwareError); equal(writes, 0);
  // The connected AE64 reports 3310um, while the original example asks for 3500um.
  // Verify the mismatch is caught before BEGIN/WRITE, and fitting changes only the draft.
  const queried = [], limitedTransport = {
    raw: async (request) => { if (request[1] !== Protocol.CMD.INFO) { writes++; throw new Error("Unexpected configuration write"); } const r = request.slice(); r[9] = 20; r.set([10, 0, 48, 0, 34, 24, 1, 0], 10); makeView(r).setUint16(24, 208, true); return r; },
    getPerformance: async (position) => { queried.push([position.row, position.col]); return { axisRangeMax: 3310, calibrate: 1 }; },
  };
  const commands = [];
  function diagnosticTransport({ diagnostics, payload = [1, 0], status = 0, opcode = Protocol.CMD.STORAGE_STATUS }) {
    return { raw: async (command) => {
      commands.push(command[1]);
      if (command[1] === Protocol.CMD.INFO) {
        const reply = await limitedTransport.raw(command);
        if (diagnostics) reply[14] |= 64;
        return reply;
      }
      assert.equal(command[1], opcode);
      assert.equal(command[9], 0);
      const reply = command.slice();
      reply[8] = status;reply[9] = payload.length;reply.set(payload, 10);
      return reply;
    } };
  }
  equal(await Protocol.readStorageStatus(unsupported), null);
  equal(await Protocol.readStorageStatus(diagnosticTransport({ diagnostics: false })), null);
  equal(commands.splice(0), [Protocol.CMD.INFO]);
  equal(await Protocol.readStorageStatus(diagnosticTransport({ diagnostics: true })), { schema: 1, available: false });
  equal(commands.splice(0), [Protocol.CMD.INFO, 0x2e]);
  equal(await Protocol.readStorageStatus(diagnosticTransport({ diagnostics: true, status: 1 })), null);
  await assert.rejects(Protocol.readStorageStatus(diagnosticTransport({ diagnostics: true, payload: [1, 1] })), englishError(/Unsupported transactional storage status reply/));checks++;
  commands.length = 0;
  const runtimePayload = new Uint8Array(54);
  runtimePayload.set([1, 255, 2, 5, 0, 255]);
  const runtimeView = makeView(runtimePayload);
  for (const [offset, value] of [[6, 1], [20, 65535], [42, 8001], [44, 4195]])
    runtimeView.setUint16(offset, value, true);
  for (const [offset, value] of [[8, 91], [12, 14], [16, 3], [22, 0x98b00], [26, 101], [30, 132],
      [34, 7], [38, 9], [46, 0xf1234567], [50, 112]])
    runtimeView.setUint32(offset, value, true);
  const runtimeTransport = (options = {}) => diagnosticTransport({
    diagnostics: true, opcode: Protocol.CMD.RUNTIME_DIAGNOSTICS, payload: runtimePayload, ...options,
  });
  equal(await Protocol.readRuntimeDiagnostics(unsupported), null);
  equal(await Protocol.readRuntimeDiagnostics(runtimeTransport({ diagnostics: false })), null);
  equal(commands.splice(0), [Protocol.CMD.INFO]);
  equal(await Protocol.readRuntimeDiagnostics(runtimeTransport({ status: 1 })), null);
  equal(commands.splice(0), [Protocol.CMD.INFO, 0x2f]);
  equal(await Protocol.readRuntimeDiagnostics(runtimeTransport()), {
    schema: 1, queues: { boot: { depth: 2, highWater: 5 }, nkro: null },
    reconciliation: { periodic: 91, priority: 14, deferred: 3 },
    timing: { maxScanMs: 1, maxSchedulerMs: 65535 }, minSampledSp: 0x98b00,
    writeSubmissions: { boot: 101, nkro: 132 }, writeRejections: { boot: 7, nkro: 9 },
    heap: { peakAccountedBytes: 8001, minimumUnaccountedBytes: 4195 },
    fullLengthCompletions: { boot: 0xf1234567, nkro: 112 },
  });
  runtimePayload[1] = 0;
  equal(await Protocol.readRuntimeDiagnostics(runtimeTransport()), {
    schema: 1, queues: null, reconciliation: null, timing: null, minSampledSp: null,
    writeSubmissions: null, writeRejections: null, heap: null, fullLengthCompletions: null,
  });
  runtimePayload[1] = 1;runtimePayload[2] = 6;
  await assert.rejects(Protocol.readRuntimeDiagnostics(runtimeTransport()), englishError(/Invalid runtime diagnostics queue/));checks++;
  await assert.rejects(Protocol.readRuntimeDiagnostics(runtimeTransport({ payload: runtimePayload.slice(0, 52) })), englishError(/Invalid runtime diagnostics reply/));checks++;
  runtimePayload[0] = 2;
  await assert.rejects(Protocol.readRuntimeDiagnostics(runtimeTransport()), englishError(/Invalid runtime diagnostics reply/));checks++;
  const transportPayload = new Uint8Array(52);
  transportPayload.set([1, 0x65]);
  for (const [offset, value] of [[2, 1], [4, 7], [6, 16], [8, 20], [12, 10], [36, 100], [50, 65535]])
    makeView(transportPayload).setUint16(offset, value, true);
  const transportSnapshot = (payload) => diagnosticTransport({ opcode: Protocol.CMD.KEYBOARD_TRANSPORT, payload });
  const transport = await Protocol.readKeyboardTransport(transportSnapshot(transportPayload));
  equal([transport.boot.depth, transport.boot.peak, transport.boot.accepted, transport.ep2.completed, transport.auxiliaryFull], [1, 7, 10, 100, 65535]);
  equal([transport.boot.quarantined, transport.boot.reconcile, transport.ep2.owned, transport.boot.recovering], [true, true, true, true]);
  equal(transport.auxiliaryUncertain, null);
  const extendedTransport = new Uint8Array(54);
  extendedTransport.set(transportPayload);
  extendedTransport[0] = 2;
  makeView(extendedTransport).setUint16(52, 73, true);
  equal((await Protocol.readKeyboardTransport(transportSnapshot(extendedTransport))).auxiliaryUncertain, 73);
  await assert.rejects(Protocol.readKeyboardTransport(transportSnapshot(extendedTransport.slice(0, 52))),
    englishError(/Invalid keyboard transport snapshot/));checks++;
  transportPayload[6] = 21;
  await assert.rejects(Protocol.readKeyboardTransport(transportSnapshot(transportPayload)), englishError(/Invalid transport queue occupancy/));checks++;
  const timing = new Uint8Array(44);
  timing.set([1, 9]);
  for (const [offset, value] of [[4, 256], [8, 4], [12, 32], [40, 3]])
    makeView(timing).setUint32(offset, value, true);
  const timerSnapshot = () => diagnosticTransport({ opcode: Protocol.CMD.STAGE_TIMING, payload: timing });
  equal(await Protocol.readStageTiming(timerSnapshot()), {
    stages: [{ name: "Scan", value: { samples: 256, last: 4, max: 32 } },
      { name: "Composition", value: null }, { name: "Scheduling", value: null }], bracket: 3,
  });
  timing[1] |= 0x80;
  await assert.rejects(Protocol.readStageTiming(timerSnapshot()), englishError(/Invalid stage timing snapshot/));checks++;
  const bootSnapshot = (payload) => diagnosticTransport({ opcode: Protocol.CMD.POWER_ON_SAFE_MODE, payload: Uint8Array.from(payload) });
  equal(await Protocol.readPowerOnSafeMode(bootSnapshot([1, 1, 1, 3, 1, 64, 7, 0])), {
    safe: true, reason: "assigned-key", profile: 3, bank: 1, ordinal: 64, flags: 7,
  });
  equal(await Protocol.readPowerOnSafeMode(bootSnapshot([1, 0, 3, 255, 255, 0, 0, 0])), {
    safe: false, reason: "indeterminate", profile: null, bank: null, ordinal: null, flags: 0,
  });
  for (const malformed of [[2, 1, 1, 1, 1, 1, 1, 0], [1, 0, 1, 4, 1, 1, 1, 0], [1, 0, 3, 0, 0, 65, 0, 0]]) {
    await assert.rejects(Protocol.readPowerOnSafeMode(bootSnapshot(malformed)), englishError(/Invalid Power-on Safe Mode snapshot/)); checks++;
  }
  const capture = Uint8Array.from([1, 127, 6, 0, 100, 0, 200, 3, 244, 1, 2, 0,
    255, 255, 0, 0, 0, 0, 1, 10, 255, 255, 0, 0, 0, 0, 0, 255]);
  const captureSnapshot = (payload) => diagnosticTransport({ opcode: Protocol.CMD.SAFE_MODE_CAPTURE, payload });
  equal(await Protocol.readSafeModeCapture(captureSnapshot(capture)), {
    flags: 127, adcConfigurationValid: true, banksAdvanced: true, complete: true, timeout: true, adcFault: true,
    fixedComplete: true, assignedComplete: true, cycles: 6,
    records: [{ key: "Esc", slot: 0, min: 100, max: 968, nativeBottom: 500, calibrationStatus: 2 },
      { key: "Space", slot: 10, min: null, max: null, nativeBottom: 0, calibrationStatus: 1 },
      { key: "Assigned key", slot: null, min: null, max: null, nativeBottom: null, calibrationStatus: null }],
  });
  await assert.rejects(Protocol.readSafeModeCapture(captureSnapshot(capture.slice(0, 27))), englishError(/Invalid Safe Mode acquisition/)); checks++;
  capture[6] = 99; capture[7] = 0;
  await assert.rejects(Protocol.readSafeModeCapture(captureSnapshot(capture)), englishError(/Invalid Safe Mode sensor range/)); checks++;
  equal(Protocol.supportsNativeDiagnostics({ customFirmware: "0.17.0.18" }), true);
  equal(Protocol.supportsNativeDiagnostics({ customFirmware: "0.17.1.50" }), true);
  equal(Protocol.supportsNativeDiagnostics({ customFirmware: "0.17.2.56" }), true);
  equal(Protocol.supportsNativeDiagnostics({ customFirmware: "0.17.0.0" }), true);
  equal(Protocol.supportsNativeDiagnostics({ firmware: "0.1.0.0" }), false);
  const older = { raw: async (request) => { const reply = await limitedTransport.raw(request); reply[14] &= ~32; return reply; } };
  equal((await Protocol.probe(older)).curvePoints, false);
  await assert.rejects(Protocol.reportTuning(older), Protocol.UnsupportedFirmwareError); checks++;
  const tuned = { raw: async (packet) => {
    if (packet[1] === Protocol.CMD.INFO) {
      const reply = await limitedTransport.raw(packet);reply[14] |= 128;return reply;
    }
    assert.equal(packet[1], Protocol.CMD.REPORT_TUNING);
    assert.deepEqual([...packet.slice(9, 11)], [1, 4]);
    const reply = packet.slice();reply[9] = 24;reply.set([1, 4, 2, 5], 10);
    makeView(reply).setUint32(26, 120, true);
    return reply;
  } };
  equal(await Protocol.reportTuning(tuned, 250), { rate: 250, depth: 2, highWater: 5, overflows: 0, discarded: 0, expirations: 0, completions: 120, tick: 0 });
  await assert.rejects(Protocol.read(older), englishError(/v0\.10/)); checks++;
  await assert.rejects(Protocol.upload(older, config), englishError(/v0\.10/)); equal(writes, 0);
  const limits = await Protocol.readTravelLimits(limitedTransport, config);
  equal(limits.length, 6); equal(queried.slice(0, 2), [[2, 1], [2, 3]]);
  assert.throws(() => Protocol.validateTravelLimits(config, limits), englishError(/Q \(LT\).*3\.50.*3\.31/)); checks++;
  await assert.rejects(Protocol.upload(limitedTransport, config), englishError(/3\.31 mm/)); equal(writes, 0);
  const fitted = Protocol.fitTravelLimits(config, limits);
  equal(config.bindings[0].endMm, 3.5); equal(fitted.bindings[0].endMm, 3.31); equal(fitted.bindings[0].maxTravelMm, 3.31);
  equal(fitted.bindings[0].startMm, 0.5); Protocol.validateTravelLimits(fitted, limits); checks++;
  const sparse = Model.emptyProfile();
  const enter = Model.KEYS.find((key) => key.label === "Enter");
  sparse.bindings[0] = { ...fitted.bindings[0], key: enter.id };
  sparse.mode = "controller";
  const mappedTransport = {
    ...limitedTransport,
    getPerformance: async (address) => {
      equal(address, { row: 3, col: 13 });
      return { axisRangeMax: 3310 };
    },
    getCurrentConfig: async () => 2,
  };
  await assert.rejects(Protocol.upload(mappedTransport, sparse, {
    resolvePosition: (key) => ({ row: key.row, col: key.col + 1 }),
    profileIndex: 1,
  }), englishError(/onboard profile changed/)); checks++; equal(writes, 0);
  const alreadyShort = Model.defaults(); alreadyShort.bindings[0].startMm = 1; alreadyShort.bindings[0].endMm = 3;
  equal(Protocol.fitTravelLimits(alreadyShort, limits).bindings[0].endMm, 3);
  const tooDeep = Model.defaults(); tooDeep.bindings[0].startMm = 3.4;
  assert.throws(() => Protocol.fitTravelLimits(tooDeep, limits), englishError(/lower Start/)); checks++;
  await assert.rejects(Protocol.readTravelLimits({ getPerformance: async () => ({ axisRangeMax: 0 }) }, config), englishError(/usable switch travel/)); checks++;
  let aborts = 0;
  const rejectedCommit = { raw: async (request) => {
    if (request[1] === Protocol.CMD.INFO) return limitedTransport.raw(request);
    const r = request.slice(); r[9] = 0;
    if (request[1] === Protocol.CMD.COMMIT) r[8] = 4;
    if (request[1] === Protocol.CMD.ABORT) aborts++;
    return r;
  } };
  await assert.rejects(Protocol.upload(rejectedCommit, config), (e) => e instanceof Protocol.KeyboardRejectedError && e.status === 4 && !e.message.includes("could not be confirmed"));
  checks++; equal(aborts, 1);
  for (const [start, end] of [[1, 3], [0.5, 3.5]]) {
    const c = Model.defaults(); c.bindings[0].startMm = start; c.bindings[0].endMm = end;
    const b = Protocol.encode(c); equal(makeView(b).getUint16(18, true), start * 1000); equal(makeView(b).getUint16(20, true), end * 1000);
  }
  const tracePages = [];
  const traceTransport = { raw: async (request) => {
    equal([request[1], request[9]], [Protocol.CMD.EP2_TRACE, 1]);
    const page = request[10], reply = request.slice();
    tracePages.push(page);
    reply.fill(0, 10); reply[9] = 44;
    reply.set([1, page, 2, 4], 10);
    if (page === 0) reply.set([0x28, 0, 1], 14);
    else {
      for (let i = 0; i < 10; i++) makeView(reply).setUint32(14 + 4 * i, 100 * page + i, true);
      if (page === 6) makeView(reply).setUint32(50, 0x11730201, true);
    }
    return reply;
  } };
  const trace = await Protocol.readEp2Trace(traceTransport);
  equal(tracePages, [0, 5, 6]); equal(trace.publisher, "factory"); equal(trace.state, "frozen");
  equal(trace.failedPredicates, ["Buffer pointer mismatch", "Length upper halfword mismatch"]);
  equal(trace.stages.completionInterrupt.registers, { prime: 601, flush: 602, stat: 603, complete: 604, usbStatus: 605 });
  equal(trace.stages.completionInterrupt.owner, { expectedDma: 606, generation: 607, transportGeneration: 608,
    ring: 1, slot: 2, phase: 3, committed: true, hasDescriptor: true, prematureComplete: true,
    queueInvalidated: false, expectedLength: 17 });
  await assert.rejects(Protocol.readEp2Trace({ raw: async (request) => {
    const reply = await traceTransport.raw(request);
    if (request[10]) reply[13] = 0;
    return reply;
  } }), englishError(/changed during readback/)); checks++;
  const retirementHeader = { raw: async (request) => {
    equal(request[10], 0);
    const reply = request.slice();
    reply.fill(0, 10); reply[9] = 44;
    reply.set([2, 0, 0, 0, 0, 0, 0, 3, 0x34, 0x12, 17], 10);
    return reply;
  } };
  const successful = await Protocol.readEp2Trace(retirementHeader);
  equal(successful.schema, 2); equal(successful.failedPredicates, []);
  equal(successful.success, { count: 0x1234, latestLength: 17, latestPointerAdvanced: true, initialSyncCompleted: true });
  const writeback = await Protocol.readEp2Trace({ raw: async (request) => {
    const reply = await retirementHeader.raw(request);
    reply[15] = 0xc0;
    reply[21] = 3;
    return reply;
  } });
  equal(writeback.writeback, { trustedPending: true, deferredRetirement: true });
  equal(writeback.failedPredicates, ["Unverified terminal writeback", "Pending writeback deadline expired"]);
  await assert.rejects(Protocol.readEp2Trace({ raw: async (request) => {
    const reply = await retirementHeader.raw(request);
    reply[20] = 8;
    return reply;
  } }), englishError(/Invalid EP2 diagnostic header/)); checks++;
  if (process.argv[2]) {
    const target = process.argv[2], wasi = target.endsWith(".wasm");
    const args = wasi ? [require("node:path").resolve(__dirname, "../../firmware/custom/ae64-xinput/source/run-wasi.cjs"), target] : [];
    const processC = cp.spawn(wasi ? process.execPath : target, args, { stdio: ["pipe", "pipe", "pipe"] });
    let received = Buffer.alloc(0), pending = null, stderr = "";
    processC.stderr.on("data", (x) => { stderr += x; });
    processC.stdout.on("data", (chunk) => {
      received = Buffer.concat([received, chunk]);
      if (pending && received.length >= 64) { const p = pending; pending = null; clearTimeout(p.timer); const bytes = received.subarray(0, 64); received = received.subarray(64); p.resolve(new Uint8Array(bytes)); }
    });
    processC.on("error", (error) => pending?.reject(error));
    const exit = new Promise((resolve) => processC.on("exit", resolve));
    processC.stdin.write(Buffer.from(wire));
    const transport = { raw: (request) => new Promise((resolve, reject) => {
      if (pending) return reject(new Error("Overlapping raw transactions"));
      const timer = setTimeout(() => { pending = null; reject(new Error(`C harness timeout: ${stderr}`)); }, 3000);
      pending = { resolve, reject, timer }; processC.stdin.write(Buffer.from(request));
    }) };
    try {
      const info = await Protocol.probe(transport); equal(info.revision, 7); equal(info.transports.xinput, true); equal(info.persistent, false); equal(info.curvePoints, true);
      const initial = await Protocol.read(transport); equal(initial.bytes, wire);
      config.bindings[0].startMm = 1; config.bindings[0].endMm = 3; config.bindings[1].curve = curves.bindings[2].curve;
      const result = await Protocol.upload(transport, config); equal(result, { revision: 8, persistent: false, verified: true });
      const actual = await Protocol.read(transport); equal(actual.bytes, Protocol.encode(config));
      // Native C handler rejects malformed geometry before installing any mapping.
      const invalid = Protocol.encode(config); invalid[106] = invalid[104];
      const token = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
      const begin = new Uint8Array(18); makeView(begin).setUint32(0, 8, true); makeView(begin).setUint32(4, Protocol.crc32(invalid), true); makeView(begin).setUint16(8, 208, true); begin.set(token, 10);
      const commit = new Uint8Array(16); commit.set(token); makeView(commit).setUint32(8, Protocol.crc32(invalid), true); makeView(commit).setUint32(12, 8, true);
      let r = await transport.raw(Protocol.packet(Protocol.CMD.BEGIN, begin)); equal(r[8], 0);
      const repeated = new Uint8Array(11); repeated.set(token);makeView(repeated).setUint16(8, 4, true);repeated[10] = invalid[4];
      r = await transport.raw(Protocol.packet(Protocol.CMD.WRITE, repeated));equal(r[8], 0);
      r = await transport.raw(Protocol.packet(Protocol.CMD.WRITE, repeated));equal(r[8], 0);
      const overlap = new Uint8Array(12);overlap.set(token);makeView(overlap).setUint16(8, 3, true);
      overlap.set([invalid[3] ^ 1, invalid[4] ^ 1], 10);
      r = await transport.raw(Protocol.packet(Protocol.CMD.WRITE, overlap));equal(r[8], 3);
      for (let o = 0; o < 208; o += 40) { const p = new Uint8Array(10 + Math.min(40, 208 - o)); p.set(token); makeView(p).setUint16(8, o, true); p.set(invalid.slice(o, o + 40), 10); r = await transport.raw(Protocol.packet(Protocol.CMD.WRITE, p)); equal(r[8], 0); }
      r = await transport.raw(Protocol.packet(Protocol.CMD.COMMIT, commit)); equal(r[8], 4);
      equal((await Protocol.read(transport)).bytes, Protocol.encode(config)); equal((await Protocol.probe(transport)).revision, 8);
      // Missing data, malformed lengths, stale revision and CRC mismatch are bounded.
      makeView(begin).setUint32(0, 7, true); r = await transport.raw(Protocol.packet(Protocol.CMD.BEGIN, begin)); equal(r[8], 3);
      r = await transport.raw(Protocol.packet(Protocol.CMD.ABORT, token)); equal(r[8], 0);
      makeView(begin).setUint32(0, 8, true); r = await transport.raw(Protocol.packet(Protocol.CMD.BEGIN, begin)); equal(r[8], 0);
      r = await transport.raw(Protocol.packet(Protocol.CMD.COMMIT, commit)); equal(r[8], 5);
      const malformed = Protocol.packet(Protocol.CMD.WRITE); malformed[9] = 55; r = await transport.raw(malformed); equal(r[8], 2);
      r = await transport.raw(Protocol.packet(Protocol.CMD.ABORT, token)); equal(r[8], 0);
      r = await transport.raw(Protocol.packet(Protocol.CMD.COMMIT, commit)); equal(r[8], 3);
      const after = await Protocol.read(transport); equal(after.revision, 8);
      processC.stdin.end(); equal(await exit, 0);
    } finally { processC.kill(); }
  }
  console.log(`PASS: ${checks} codec/identity/atomic-transfer checks${process.argv[2] ? " against compiled C staging engine" : " (C harness not selected)"}.`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
