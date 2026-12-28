"use strict";

const { english, englishError } = require("../english.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Protocol = require("../../js/gamepad/protocol");
const source = fs.readFileSync(path.join(__dirname, "../../js/app/scan-rate.js"), "utf8");

function frame(packet, { scans, tick, flags = 1, status = 0, length = 12, reserved = 0, version = 1 }) {
  const bytes = new Uint8Array(64), data = new DataView(bytes.buffer);
  bytes.set(packet.subarray(0, 8));
  bytes.set([status, length, version, flags, reserved, 0], 8);
  data.setUint32(14, scans, true);
  data.setUint32(18, tick, true);
  return bytes;
}

function fixture() {
  let time = 0, nextId = 0, workspaceHidden = false;
  const timers = new Map(), nodes = new Map(), events = new Map(), writes = [], samples = [];
  const draw = { beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {}, arc() {}, clearRect() {} };
  const document = { hidden: false, addEventListener: (name, fn) => events.set(name, fn), querySelector(id) {
    if (!nodes.has(id)) nodes.set(id, {
      textContent: "",
      classList: { contains: () => workspaceHidden },
      setAttribute(name, value) { this[name] = value; },
      getContext: () => draw, width: 600, height: 92,
    });
    return nodes.get(id);
  } };
  const timer = (fn, delay) => {
    const id = ++nextId;
    timers.set(id, { at: time + delay, fn });
    return id;
  };
  const wait = (delay) => new Promise((resolve) => timer(resolve, delay));
  const calls = [];
  function connection() {
    return { connected: true, exclusiveToken: null, async raw(outgoing, options) {
      calls.push(time);
      const sample = samples.shift() || { scans: time * 2, tick: time };
      if (sample.queued) await wait(sample.queued);
      options.beforeSend();
      writes.push({ time, command: outgoing[1], connection: this });
      if (sample.delayed) await wait(sample.delayed);
      if (sample.error) throw new Error("Timed out");
      const response = frame(outgoing, sample);
      if (outgoing[1] === 0x38) {
        assert.equal(outgoing[9], 0);
        response.set([36, 1, 0x1f], 9);
        const data = new DataView(response.buffer);
        [sample.calls, sample.publications, sample.scans, sample.traversals, 0, sample.tick]
          .forEach((value, i) => data.setUint32(14 + 4 * i, value, true));
      }
      assert.equal(options.matcher(response), true);
      return response;
    } };
  }
  const state = { page: "diagnostics", transport: connection(), hardware: { info: { customFirmware: "0.15.1.0" } } };
  const flashInventoryView = { scan: null };
  const context = vm.createContext({
    AE64Protocol: require("../../protocol.js"),
    window: { AE64GamepadProtocol: Protocol }, document, state, flashInventoryView,
    toolOperationBusy: () => Boolean(state.firmwareBusy || state.gamepadBusy || state.writeInFlight || state.profileSyncInFlight),
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    performance: { now: () => time }, setTimeout: timer, clearTimeout: (id) => timers.delete(id),
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../../js/app/firmware-capabilities.js"), "utf8"), context);
  vm.runInContext(source, context);
  const run = (code) => vm.runInContext(code, context);
  const sync = () => run("syncScanRatePolling()");
  async function advance(to) {
    assert.ok(to >= time);
    for (;;) {
      const item = Array.from(timers).sort(([, a], [, b]) => a.at - b.at)[0];
      if (!item || item[1].at > to) break;
      time = item[1].at;
      timers.delete(item[0]);
      item[1].fn();
      await new Promise((resolve) => setImmediate(resolve));
    }
    time = to;
  }
  return {
    state, document, flashInventoryView, calls, writes, samples, timers, advance, sync, run, connection,
    times: () => writes.map(({ time }) => time),
    text: (id) => english(document.querySelector(id).textContent),
    node: (id) => document.querySelector(id),
    hide: (hidden) => { document.hidden = hidden; events.get("visibilitychange")(); },
    home: (hidden) => { workspaceHidden = hidden; sync(); },
  };
}

async function wire() {
  let claimed = 0;
  const verify = (sample, command) => ({
    async raw(outgoing, options) {
      options.beforeSend();
      assert.equal(outgoing[0], 0x10);
      assert.equal(outgoing[1], command);
      assert.equal(outgoing[9], 0, "no command payload");
      assert.deepEqual(Array.from(outgoing.subarray(4, 8)), [65, 71, 80, 49]);
      const reply = frame(outgoing, sample);
      assert.ok(options.matcher(reply));
      return reply;
    },
  });
  const beforeSend = () => ++claimed;
  const sample = { scans: 0xfffffff0, tick: 0xffffff00 };
  assert.deepEqual(await Protocol.readScanRate(verify(sample, 0x36), beforeSend), sample);
  assert.deepEqual(await Protocol.readNativeWatchdog(verify(sample, 0x37), beforeSend), {
    boot: sample.scans, sharedEp2: sample.tick,
  });
  for (const unavailable of [{ flags: 0 }, { status: 1 }]) {
    assert.equal(await Protocol.readScanRate(verify(unavailable, 0x36), beforeSend), null);
    assert.equal(await Protocol.readNativeWatchdog(verify(unavailable, 0x37), beforeSend), null);
  }
  for (const malformed of [{ flags: 2 }, { version: 2 }, { length: 11 }, { reserved: 1 }])
    await assert.rejects(Protocol.readScanRate(verify(malformed, 0x36), beforeSend), englishError(/Invalid diagnostic snapshot/));
  assert.equal(claimed, 10);
  const nativeRuntime = await Protocol.readRuntimeDiagnostics(verify({ length: 54, flags: 0 }, 0x2f), {
    basePerformance: true, beforeSend,
  });
  assert.equal(nativeRuntime.schema, 1);
  assert.equal(nativeRuntime.queues, null);
  assert.equal(claimed, 11, "base performance issues exactly one request with no Gamepad INFO probe");
  const stockCommands = [];
  assert.equal(await Protocol.readRuntimeDiagnostics({ async raw(outgoing) {
    stockCommands.push(outgoing[1]);
    return Uint8Array.of(0x10, 0xff);
  } }), null);
  assert.deepEqual(stockCommands, [Protocol.CMD.INFO], "the existing capability probe remains the default");
  const adcTransport = (flags) => ({ async raw(outgoing, options) {
    options.beforeSend();
    assert.deepEqual(Array.from(outgoing.slice(0, 3)), [0x10, 0x38, 1]);
    const reply = frame(outgoing, { scans: 0xffffffff, tick: 20, flags, length: 36 });
    const data = new DataView(reply.buffer);
    [32, 31, 4, 500].forEach((value, i) => data.setUint32(22 + 4 * i, value, true));
    data.setBigUint64(38, 9007199254740993n, true);
    return reply;
  } });
  assert.deepEqual(await Protocol.readAdcPipeline(adcTransport(0x5f), beforeSend), {
    helperInvocations: 0xffffffff, filterPublications: 20, scannerInvocations: 32,
    completedTraversals: 31, publicationOverlaps: 4, tick: 500,
    machineTimer: 9007199254740993n, freshAcquisitions: null,
  });
  assert.equal((await Protocol.readAdcPipeline(adcTransport(0x1f), beforeSend)).machineTimer, null);
  await assert.rejects(Protocol.readAdcPipeline(adcTransport(0x7f), beforeSend), englishError(/Invalid ADC/));
}

async function developmentDiagnostics() {
  const { AE64HidTransport } = require("../../protocol.js");
  const keyboard = new AE64HidTransport({});
  const identity = new Uint8Array(64);
  identity.set([1, 2, 0, 0, 0, 48, 0, 10, 0, 1, 3, 0]);
  identity.set([65, 69, 54, 52, 1, 0, 19, 2, 0], 48);
  keyboard.transact = async () => identity;
  const info = await keyboard.getDeviceInfo();
  assert.equal(info.customFirmware, "0.19.2.0");
  assert.ok(info.nsLedMax && info.uidHex && keyboard.nativeAutosave && Protocol.supportsRecovery(info));
  assert.match(info.firmwareDisplay, /Development candidate/);
  identity[10] = 0;
  assert.equal((await keyboard.getDeviceInfo()).customFirmware, null);
  assert.ok(!Protocol.supportsRecovery({ ...info, firmware: "0.1.0.0" }));

  let reads = 0, corrupt = () => {};
  const transport = { async raw(packet, { beforeSend, matcher }) {
    beforeSend();
    const r = new Uint8Array(64), p = r.subarray(10), d = new DataView(r.buffer, 10);
    r.set(packet.slice(0, 8));
    assert.ok(matcher(r));
    const id = packet[10];
    assert.deepEqual([...packet.slice(8, 10)], [0, 1]);
    assert.equal(packet.slice(11).some(Boolean), false);
    if (packet[1] === 0x40) {
      r[9] = 54;
      p.set([1, id, 2, 8, 1, 2, 1, 3, 1, 11, 2, 0]);
      [1100, 1050, 1500, 1000, 950, 100, 125, 1, 12, 0x7ff].forEach((v, i) => d.setUint16(12 + 2*i, v, true));
      p.set([3, 3, 12, 13, 1, 2, 1, 12], 32);
      [100, 200, 300, 400].forEach((v, i) => d.setUint16(40 + 2*i, v, true));
      d.setUint32(48, 0xfffffff0, true);
      p.set([0x91, 4], 52);
    } else {
      assert.equal(packet[1], 0x41);
      r[9] = 32;
      p[0] = 1;
      [5000000, 1100, 1000, 2000, 5, 2, 12].forEach((v, i) => d.setUint32(4 + 4*i, v, true));
    }
    corrupt(p, r);
    return r;
  }};
  const guard = () => reads++;
  const read = id => Protocol.readKeySnapshot(transport, id, guard);
  for (const id of [-1, 64, 1.5, "1"]) await assert.rejects(read(id), englishError(/Invalid physical/));
  assert.equal(reads, 0);
  for (let id = 0; id < 64; id++) {
    const s = await read(id);
    assert.equal(s.id, id);
    assert.equal(s.rawAdc, 513);
    assert.equal(s.resolvedAction, 12);
    assert.equal(s.scans, 0xfffffff0);
    assert.ok(s.reportPresent && Object.values(s.ownership).every(Boolean));
    assert.deepEqual(s.usages, [12, 13]);
    assert.deepEqual(s.rtState, [100, 200, 300, 400]);
  }
  assert.equal(reads, 64);
  corrupt = p => { p[30] = p[31] = 0; p[33] = p[36] = p[37] = p[38] = p[53] = 255; };
  const empty = await read(23);
  for (const field of ["rawAdc", "matches", "reportPresent", "ledgerCount"]) assert.equal(empty[field], null);
  assert.equal(empty.resolvedAction, 12, "transparent fallback without current ownership");
  assert.deepEqual(empty.usages, []);
  for (const [i, v] of [[0, 0], [1, 22], [3, 21], [4, 4], [6, 2], [31, 8], [33, 5], [38, 3], [53, 255]]) {
    corrupt = p => p[i] = v;
    await assert.rejects(read(23), englishError(/Invalid physical/));
  }
  corrupt = () => {};
  for (let i = 0; i <= 10; i++) {
    const result = await Protocol.readScanIntervals(transport, guard, i);
    assert.deepEqual(result, { count: 5000000, last: 1100, min: 1000, max: 2000, total: 8589934597n, overhead: 12 });
  }
  await assert.rejects(Protocol.readScanIntervals(transport, guard, 11), englishError(/Invalid timing/));
  corrupt = p => p[15] = 1;
  await assert.rejects(Protocol.readScanIntervals(transport, guard), englishError(/Invalid scan interval range/));
}

async function measurements() {
  const f = fixture();
  f.samples.push(
    { scans: 0xffffff00, tick: 0xfffffc18 },
    { scans: 3704, tick: 980 },
    { scans: 6704, tick: 2980 },
    { scans: 900, tick: 400 },
    { scans: 4900, tick: 2400 },
  );
  f.sync();
  await f.advance(0);
  assert.equal(f.text("#scanRateFrequency"), "—");
  assert.match(f.text("#scanRateStatus"), /Baseline/);
  await f.advance(1999);
  assert.deepEqual(f.times(), [0]);
  await f.advance(2000);
  const first = (3704 + 256) * 1000 / 1980;
  assert.equal(f.run("scanRateMonitor.session.latest.hz"), first);
  assert.equal(f.run("scanRateMonitor.session.elapsed"), 1980, "use actual device elapsed time");
  assert.match(f.text("#scanRateInterval"), /500 µs/);
  await f.advance(4000);
  assert.equal(f.run("scanRateMonitor.session.min"), 1500);
  assert.equal(f.run("scanRateMonitor.session.max"), 2000);
  assert.equal(f.run("scanRateMonitor.session.invocations"), 6960);
  assert.equal(f.run("scanRateMonitor.session.elapsed"), 3980);
  assert.equal(english(f.node("#scanRateGraph")["aria-label"]), "Native scan rate over the last 2 samples");
  await f.advance(6000);
  assert.equal(f.text("#scanRateFrequency"), "—", "reboot starts a new session measurement");
  assert.match(f.text("#scanRateStatus"), /counters restarted/);
  await f.advance(8000);
  assert.equal(f.run("scanRateMonitor.session.latest.hz"), 2000);
  assert.deepEqual(f.times(), [0, 2000, 4000, 6000, 8000]);
  assert.ok(f.writes.every(({ command }) => command === 0x36));
}

async function pipelineRates() {
  for (const version of ["0.17.0.0", "0.19.0.0", "0.19.1.0", "0.19.2.0", "0.19.3.0", "0.19.4.0"]) {
    const f = fixture();
    f.state.hardware.info.customFirmware = version;
    f.samples.push(
      { scans: 0, tick: 0, calls: 0xfffffff0, publications: 500, traversals: 100 },
      { scans: 2000, tick: 2000, calls: 5984, publications: 4500, traversals: 1900 },
      { scans: 6000, tick: 4000, calls: 11984, publications: 8500, traversals: 5500 },
      { scans: 8000, tick: 6000, calls: 18000, publications: 2, traversals: 7300 },
    );
    f.sync();
    await f.advance(2000);
    assert.equal(f.run("scanRateMonitor.session.latest.hz"), 1000);
    assert.equal(f.text("#scanRateTraversals"), "900 Hz");
    assert.equal(f.run("scanRateMonitor.session.latest.helperInvocations"), 3000);
    assert.equal(f.run("scanRateMonitor.session.latest.filterPublications"), 2000);
    assert.equal(f.text("#scanRateJitter"), "—");
    await f.advance(4000);
    assert.equal(f.text("#scanRateJitter"), "250 µs");
    await f.advance(6000);
    assert.match(f.text("#scanRateStatus"), /counters restarted/);
    assert.equal(f.text("#scanRateHelpers"), "—");
    assert.deepEqual(f.writes.map(w => w.command), [0x38, 0x38, 0x38, 0x38]);
  }
  const f = fixture();
  f.state.hardware.info.customFirmware = "0.17.0.0";
  f.samples.push({ status: 1 });
  f.sync();
  await f.advance(4000);
  assert.deepEqual(f.writes.map(w => w.command), [0x38, 0x36, 0x36]);
  assert.equal(f.text("#scanRateHelpers"), "—");
  assert.equal(f.run("scanRateMonitor.session.latest.hz"), 2000);
}

async function pauseAndReconnect() {
  const f = fixture();
  f.sync();
  await f.advance(2000);
  f.hide(true);
  assert.equal(f.timers.size, 0);
  assert.match(f.text("#scanRateStatus"), /Stale.*paused/);
  await f.advance(2200);
  f.hide(false);
  await f.advance(4000);
  assert.deepEqual(f.times(), [0, 2000, 4000]);
  assert.match(f.text("#scanRateStatus"), /Stale.*Baseline/);
  f.state.page = "firmware";
  f.sync();
  await f.advance(6500);
  assert.deepEqual(f.times(), [0, 2000, 4000]);
  f.state.page = "diagnostics";
  f.sync();
  await f.advance(6500);
  f.home(true);
  await f.advance(8500);
  assert.equal(f.timers.size, 0);
  assert.deepEqual(f.times(), [0, 2000, 4000, 6500]);
  f.state.transport.connected = false;
  f.home(false);
  assert.match(f.text("#scanRateStatus"), /Connect a keyboard/);
  assert.equal(f.text("#scanRateFrequency"), "—");
  await f.advance(10000);
  f.state.transport = f.connection();
  f.sync();
  await f.advance(10000);
  assert.equal(f.text("#scanRateFrequency"), "—");
  assert.match(f.text("#scanRateStatus"), /Baseline/);
  await f.advance(12000);
  assert.equal(f.run("scanRateMonitor.session.latest.hz"), 2000);
}

async function exclusivityAndStaleRequests() {
  for (const busy of ["firmwareBusy", "gamepadBusy", "writeInFlight", "calibrationActive",
    "calibrationBusy", "profileSyncInFlight", "profileNeedsReload"]) {
    const f = fixture();
    f.state[busy] = true;
    f.sync();
    await f.advance(6000);
    assert.equal(f.writes.length, 0, busy);
    f.state[busy] = false;
    f.sync();
    await f.advance(8000);
    assert.equal(f.writes.length, 1, busy);
  }
  const f = fixture();
  f.flashInventoryView.scan = {};
  f.sync();
  await f.advance(3200);
  f.flashInventoryView.scan = null;
  f.state.transport.exclusiveToken = Symbol("exclusive");
  await f.advance(5100);
  assert.equal(f.writes.length, 0);
  f.state.transport.exclusiveToken = null;
  f.samples.push({ queued: 500, tick: 6500, scans: 13000 }, { queued: 600, delayed: 3100, tick: 8800, scans: 17600 });
  await f.advance(6100);
  assert.deepEqual(f.calls, [6000]);
  f.hide(true);
  await f.advance(6200);
  f.hide(false);
  await f.advance(6500);
  assert.equal(f.writes.length, 0, "queued operation after hide is canceled before keyboard write");
  await f.advance(10500);
  assert.deepEqual(f.calls, [6000, 8200]);
  assert.deepEqual(f.times(), [8800]);
  f.state.transport = f.connection();
  f.sync();
  await f.advance(11900);
  assert.equal(f.text("#scanRateFrequency"), "—");
  assert.match(f.text("#scanRateStatus"), /first/);
  await f.advance(13000);
  assert.equal(f.writes.length, 2);
  assert.ok(f.times()[1] - f.times()[0] >= 2000);
  assert.match(f.text("#scanRateStatus"), /Baseline/);
}

async function unavailableAndStale() {
  for (const build of [null, "0.14.4.0"]) {
    const f = fixture();
    f.state.hardware.info.customFirmware = build;
    f.sync();
    await f.advance(10000);
    assert.equal(f.calls.length, 0);
    assert.match(f.text("#scanRateStatus"), /unavailable/);
  }
  const f = fixture();
  f.samples.push({ scans: 0, tick: 0 }, { scans: 4000, tick: 2000 },
    { delayed: 4000, error: true }, { scans: 8000, tick: 4000 }, { scans: 11000, tick: 5000 });
  f.sync();
  await f.advance(6100);
  assert.match(f.text("#scanRateStatus"), /Stale/);
  assert.deepEqual(f.calls, [0, 2000, 4000], "one outstanding request");
  await f.advance(8000);
  assert.equal(f.run("scanRateMonitor.session.latest.hz"), 2000, "keep stale result with no new valid measurement");
  await f.advance(10000);
  assert.match(f.text("#scanRateStatus"), /clock paused or lagged/);
  const unsupported = fixture();
  unsupported.samples.push({ status: 1 });
  unsupported.sync();
  await unsupported.advance(10000);
  assert.deepEqual(unsupported.times(), [0]);
  assert.match(unsupported.text("#scanRateStatus"), /unavailable/);
}

async function delayedSendCadence() {
  const f = fixture();
  f.samples.push({ queued: 300, tick: 300, scans: 600 });
  f.sync();
  await f.advance(2299);
  assert.deepEqual(f.times(), [300]);
  await f.advance(2300);
  assert.deepEqual(f.times(), [300, 2300]);
  assert.equal(f.run("scanRateMonitor.session.latest.hz"), 2000);
}

async function basePerformance() {
  const f = fixture();
  f.state.hardware.info = { firmware: "0.1.0.0", customFirmware: null,
    basePerformanceFirmware: "v0.1.0.0-base-performance" };
  f.sync();
  await f.advance(4000);
  assert.deepEqual(f.times(), [0, 2000, 4000]);
  assert.ok(f.writes.every(({ command }) => command === Protocol.CMD.SCAN_RATE));
  assert.equal(f.run("scanRateMonitor.session.latest.hz"), 2000);
  f.state.hardware.info.basePerformanceFirmware = null;
  f.sync();
  assert.match(f.text("#scanRateStatus"), /unavailable on this firmware/);
  assert.equal(f.text("#scanRateFrequency"), "—");
  await f.advance(10000);
  assert.deepEqual(f.times(), [0, 2000, 4000], "factory 0.1.0.0 does not receive diagnostic polls");
}

(async () => {
  await wire();
  await developmentDiagnostics();
  await measurements();
  await pipelineRates();
  await pauseAndReconnect();
  await exclusivityAndStaleRequests();
  await unavailableAndStale();
  await delayedSendCadence();
  await basePerformance();
  console.log("PASS: scan and ADC rates, window jitter, 64 key IDs and eleven timer pages, watchdogs, cadence, rollover, reboot, visibility, busy gates, stale replies and stock silence.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
