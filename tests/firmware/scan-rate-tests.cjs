"use strict";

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
      assert.equal(options.matcher(response), true);
      return response;
    } };
  }
  const state = { page: "diagnostics", transport: connection(), hardware: { info: { customFirmware: "0.15.1.0" } } };
  const flashInventoryView = { scan: null };
  const context = vm.createContext({
    window: { AE64GamepadProtocol: Protocol }, document, state, flashInventoryView,
    toolOperationBusy: () => Boolean(state.firmwareBusy || state.gamepadBusy || state.writeInFlight || state.profileSyncInFlight),
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    performance: { now: () => time }, setTimeout: timer, clearTimeout: (id) => timers.delete(id),
  });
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
    text: (id) => document.querySelector(id).textContent,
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
    await assert.rejects(Protocol.readScanRate(verify(malformed, 0x36), beforeSend), /Invalid diagnostic snapshot/);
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
  await assert.rejects(Protocol.readAdcPipeline(adcTransport(0x7f), beforeSend), /Invalid ADC/);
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
  assert.equal(f.node("#scanRateGraph")["aria-label"], "Native scan rate over the last 2 samples");
  await f.advance(6000);
  assert.equal(f.text("#scanRateFrequency"), "—", "reboot starts a new session measurement");
  assert.match(f.text("#scanRateStatus"), /counters restarted/);
  await f.advance(8000);
  assert.equal(f.run("scanRateMonitor.session.latest.hz"), 2000);
  assert.deepEqual(f.times(), [0, 2000, 4000, 6000, 8000]);
  assert.ok(f.writes.every(({ command }) => command === 0x36));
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
  await measurements();
  await pauseAndReconnect();
  await exclusivityAndStaleRequests();
  await unavailableAndStale();
  await delayedSendCadence();
  await basePerformance();
  console.log("PASS: scan-rate and watchdog codecs, two-second send cadence, no overlap, clock and counter wrap, reboot, visibility, page/device changes, busy gates, delayed and stale replies, and stock silence.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
