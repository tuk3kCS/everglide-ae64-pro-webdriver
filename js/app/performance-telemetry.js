/* APF1 WebHID client and Performance panel. SPDX-License-Identifier: MIT */
"use strict";
const AE64Performance = (() => {
  const MAGIC = [65, 80, 70, 49], family = 0x10, capabilityCache = new WeakMap();
  let sequence = 0;
  const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
  async function request(transport, command, payload = []) {
    const q = new Uint8Array(64);
    q.set([family, command, 1, ++sequence & 255, ...MAGIC, 0, payload.length]);
    q.set(payload, 10);
    const r = await transport.raw(q, { timeout: 1200, matcher: (b) => b[0] === family &&
      (b[1] === 255 || b[1] === command && b[3] === q[3] && MAGIC.every((v, i) => b[4 + i] === v)) });
    if (r[0] === family && r[1] === 255) return null;
    if (r.length !== 64 || !q.subarray(0, 8).every((b, i) => r[i] === b) || r[9] > 54 ||
        r.subarray(10 + r[9]).some(Boolean)) throw new Error("Invalid performance reply.");
    if (r[8]) {
      const error = new Error(({ 3: "The keyboard is busy.", 4: "Measurement is still running.",
        5: "Measurement was replaced.", 6: "Measurement expired.", 7: "Measurement token mismatch." })[r[8]] || "Performance request rejected.");
      error.status = r[8];
      throw error;
    }
    return r.subarray(10, 10 + r[9]);
  }
  async function capabilities(transport) {
    if (!capabilityCache.has(transport)) {
      const b = await request(transport, 0x40);
      if (b && (b.length !== 8 || view(b).getUint32(0, true) !== 0x0030000a ||
          b[4] !== 2 || !(b[5] & 1) || (b[5] & ~7) || b[6] !== 1 || b[7])) throw new Error("Unrecognized performance capability.");
      capabilityCache.set(transport, b ? { flags: b[5], clock: "native millisecond tick" } : null);
    }
    return capabilityCache.get(transport);
  }
  const stages = ["scanner", "keyboard", "controller", "rgb", "scheduler"];
  async function capture(transport, eligible, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))) {
    const active = () => { if (!eligible()) throw new Error("Measurement paused."); };
    active();
    const caps = await capabilities(transport);
    if (!caps) return null;
    active();
    const token = new Uint32Array(1);
    do { crypto.getRandomValues(token); } while (!token[0]);
    const start = new Uint8Array(4); view(start).setUint32(0, token[0], true);
    const receipt = await request(transport, 0x42, start);
    if (receipt?.length !== 4 || !view(receipt).getUint32(0, true)) throw new Error("Measurement did not start.");
    const id = view(receipt).getUint32(0, true), selector = new Uint8Array(9), args = view(selector);
    args.setUint32(0, id, true); args.setUint32(4, token[0], true);
    const pages = [];
    await wait(1050);
    for (let page = 0; page < 2; page++) {
      active();
      selector[8] = page;
      const b = await request(transport, 0x43, selector);
      if (b?.length !== 52 || view(b).getUint32(0, true) !== id ||
          b[8] !== page || b[9] !== 1 || b[10] !== caps.flags || b[11] !== 31 ||
          page && (b[32] > 3 || b[33] > 2 || ![1, 2, 4].includes(b[34]) || b[35] ||
            b[48] > 8 || b.subarray(49).some(Boolean))) throw new Error("Invalid performance snapshot page.");
      pages.push(view(b));
    }
    const [metrics, usb] = pages, durationMs = metrics.getUint32(4, true);
    if (durationMs < 1000 || durationMs > 1250 || durationMs !== usb.getUint32(4, true)) throw new Error("Inconsistent performance window.");
    return { id, durationMs, ...caps, board: "0030000A", source: "firmware observation",
      clockConfidence: "coarse monotonic tick",
      stages: Object.fromEntries(stages.map((stage, i) => [stage, {
        calls: metrics.getUint32(12 + i * 8, true), inclusiveMs: metrics.getUint32(16 + i * 8, true),
      }])),
      maxScanGapMs: usb.getUint32(12, true), accepted: usb.getUint32(16, true),
      completions: usb.getUint32(20, true), invalidFrames: usb.getUint32(24, true),
      busyChecks: usb.getUint32(28, true), profile: usb.getUint8(32), controllerMode: usb.getUint8(33),
      reportTargetHz: 1000 / usb.getUint8(34),
      queueOverflows: usb.getUint32(36, true), queueExpirations: usb.getUint32(40, true),
      watchdogEvents: usb.getUint32(44, true), queueDepth: usb.getUint8(48),
      validity: { stageCounts: "measured", elapsed: "coarse native tick", adc: "unavailable",
        cpuClock: "unavailable", cpuUtilization: "unavailable", usbSpeed: "unavailable" } };
  }
  return { capabilities, capture, stages };
})();
if (typeof module !== "undefined" && module.exports) module.exports = AE64Performance;

let performanceHistory = [], performanceCaptureTask = null, performanceSessionDevice = null;
function performanceTelemetryPanel() {
  const available = connected() && /^0\.13(?:\.|$)/.test(state.hardware.info?.customFirmware || "");
  return `<section class="panel" id="performanceTelemetry"><div class="panel-head"><div><h2>Firmware measurements</h2>
    <p>Scanner calls count entries into the native processing loop. USB completions count gamepad reports accepted by the endpoint. Timing uses the keyboard’s millisecond clock.</p>
    <p>ADC acquisition, CPU frequency, total CPU load and negotiated USB speed are unavailable.</p></div></div>
    <p id="performanceTelemetryStatus" role="status">${available ? "Ready to measure." : "Requires v0.13 diagnostics firmware."}</p>
    <div class="apply-row"><button class="button ghost" id="performanceTelemetryStart" ${available ? "" : "disabled"}>Start</button>
    <button class="button ghost" id="performanceTelemetryPause" disabled>Pause</button>
    <button class="button ghost" id="performanceTelemetryJson" disabled>Export JSON</button>
    <button class="button ghost" id="performanceTelemetryCsv" disabled>Export CSV</button></div>
    <div id="performanceTelemetryData"></div></section>`;
}

function bindPerformanceTelemetry() {
  const panel = document.querySelector("#performanceTelemetry");
  if (!panel) return;
  const find = (name) => panel.querySelector("#performanceTelemetry" + name),
    transport = state.transport, { customFirmware: firmware, firmware: factoryVersion } = state.hardware.info || {};
  if (performanceSessionDevice !== transport) { performanceHistory = []; performanceSessionDevice = transport; }
  const start = find("Start"), pause = find("Pause"), status = find("Status");
  let running = false;
  const eligible = () => running && panel.isConnected && document.visibilityState !== "hidden" &&
    (typeof settingsWindowFocused !== "function" || settingsWindowFocused()) && connected() &&
    state.page === "performance" && state.transport === transport &&
    !toolOperationBusy() && !state.calibrationActive && !state.calibrationBusy;
  const rows = [
    ["Scanner and workload", [
      ["Native scanner calls/s", (s) => s.stages.scanner.calls * 1000 / s.durationMs],
      ["Maximum gap between scanner calls (ms)", (s) => s.stages.scanner.calls > 1 ? s.maxScanGapMs : null],
      ["Gamepad evaluations/s", (s) => s.stages.controller.calls * 1000 / s.durationMs],
      ["Invalid gamepad frames", (s) => s.invalidFrames],
      ...[["scanner", "Native scanner"], ["keyboard", "Native key processing"], ["controller", "Gamepad evaluation"],
        ["rgb", "Native Fn renderer"], ["scheduler", "Native scheduler"]].map(([key, label]) =>
        [`${label} elapsed (ms)`, (s) => s.stages[key].calls ? s.stages[key].inclusiveMs : null]),
    ]],
    ["Gamepad USB", [
      ["Report target (Hz)", (s) => s.reportTargetHz],
      ["Accepted submissions/s", (s) => s.accepted * 1000 / s.durationMs],
      ["Completion callbacks/s", (s) => s.completions * 1000 / s.durationMs],
      ["Endpoint busy checks", (s) => s.busyChecks],
      ["Queue depth at window end", (s) => s.queueDepth],
      ["Queue overflows", (s) => s.queueOverflows],
      ["Expired transitions", (s) => s.queueExpirations],
      ["Watchdog events", (s) => s.watchdogEvents],
    ]],
  ];
  function update() {
    const latest = performanceHistory.at(-1);
    find("Json").disabled = find("Csv").disabled = !latest;
    if (!latest) return;
    find("Data").innerHTML = `<p>Board ${latest.board} · ${latest.durationMs} ms window · Profile ${latest.profile + 1}</p>
      ${rows.map(([group, metrics]) => `<h3>${group}</h3><ul class="fact-list">${metrics.map(([label, value]) => {
        const current = value(latest);
        if (current === null) return `<li><span>${label}</span><strong>No events</strong></li>`;
        const values = performanceHistory.map(value), max = Math.max(1, ...values);
        const points = values.flatMap((v, i) => v === null ? [] :
          [`${i * 108 / Math.max(1, values.length - 1)},${22 - 20 * v / max}`]).join(" ");
        return `<li><span>${label}</span><strong>${current.toFixed(1)} <svg width="108" height="24" aria-hidden="true"><polyline fill="none" stroke="currentColor" points="${points}"/></svg></strong></li>`;
      }).join("")}</ul>`).join("")}`;
  }
  start.addEventListener("click", async () => {
    if (performanceCaptureTask) return;
    running = true;
    if (!eligible()) { running = false;pause.disabled = true;return; }
    start.disabled = true;pause.disabled = false;
    performanceCaptureTask = (async () => {
      while (eligible()) {
        status.textContent = "Measuring a one-second window…";
        const sample = await AE64Performance.capture(transport, eligible);
        if (!eligible()) break;
        if (!sample) { status.textContent = "This build has diagnostics disabled.";return; }
        const variant = (sample.flags & 6) === 6 ? "optimized" : sample.flags === 1 ? "diagnostics" : "custom flags";
        performanceHistory.push({ ...sample, firmware, factoryVersion,
          buildProfile: variant, sampledAt: new Date().toISOString() });
        if (performanceHistory.length > 120) performanceHistory.shift();
        update();
      }
    })();
    try { await performanceCaptureTask; }
    catch (error) { if (eligible()) status.textContent = error.message; }
    finally {
      performanceCaptureTask = null;
      if (!eligible() && panel.isConnected) status.textContent = "Measurement paused.";
      running = false;start.disabled = false;pause.disabled = true;
    }
  });
  pause.addEventListener("click", () => { running = false; });
  find("Json").addEventListener("click", () => downloadJson("ae64-performance.json", { schema: 1, snapshots: performanceHistory }));
  find("Csv").addEventListener("click", () => {
    const fields = ["sampledAt", "firmware", "factoryVersion", "buildProfile", "board", "id", "durationMs",
      "flags", "profile", "controllerMode", "reportTargetHz", "maxScanGapMs", "accepted", "completions",
      "invalidFrames", "busyChecks", "queueOverflows", "queueExpirations", "watchdogEvents", "queueDepth",
      "source", "clock", "clockConfidence"];
    const stages = AE64Performance.stages.flatMap((stage) => [`${stage}.calls`, `${stage}.inclusiveMs`]);
    const validity = Object.keys(performanceHistory[0]?.validity || {});
    const csv = [fields.concat(stages, validity.map((key) => `validity.${key}`)).join(","),
      ...performanceHistory.map((sample) => fields.map((field) => sample[field]).concat(
        AE64Performance.stages.flatMap((stage) => [sample.stages[stage].calls, sample.stages[stage].inclusiveMs]),
        validity.map((key) => sample.validity[key])).join(","))].join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" })), link = document.createElement("a");
    link.href = url;link.download = "ae64-performance.csv";link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  update();
}
