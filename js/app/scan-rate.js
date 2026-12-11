"use strict";

const SCAN_RATE_PERIOD_MS = 2000;
const SCAN_RATE_HISTORY = 30;
const scanRateMonitor = {
  session: null, timer: null, pending: null, eligible: false, generation: 0,
  lastRequestAt: -Infinity, chart: null, shownSample: null,
};

function scanRatePanel() {
  return `<section class="panel full-span" aria-labelledby="scanRateTitle">
    <div class="panel-head"><div><h2 id="scanRateTitle">Scan Rate</h2><p>Counts native scan-loop invocations, including partial passes. Complete matrix, ADC, and USB polling rates are unavailable here.</p></div></div>
    <dl class="capability-grid scan-rate-values">
      <div class="capability yes"><dt>Native scan loop</dt><dd id="scanRateFrequency">—</dd></div>
      <div class="capability"><dt>Average interval</dt><dd id="scanRateInterval">—</dd></div>
      <div class="capability"><dt>Session minimum</dt><dd id="scanRateMin">—</dd></div>
      <div class="capability"><dt>Session maximum</dt><dd id="scanRateMax">—</dd></div>
      <div class="capability"><dt>Session average</dt><dd id="scanRateAverage">—</dd></div>
    </dl>
    <canvas id="scanRateGraph" class="scan-rate-graph" width="600" height="92" role="img" hidden></canvas>
    <p id="scanRateStatus" role="status">Connect a keyboard to measure scan rate.</p>
  </section>`;
}

function scanRateContext() {
  const transport = state.transport?.connected && !state.bootloaderConnected ? state.transport : null;
  const info = transport ? state.hardware.info : null;
  const build = info?.basePerformanceFirmware || info?.customFirmware || null;
  const supported = Boolean(info?.basePerformanceFirmware) || info?.customFirmware === "0.14.5.0";
  const visible = state.page === "diagnostics" && !document.hidden &&
    !document.querySelector("#workspace")?.classList.contains("hidden");
  const blocked = visible && (toolOperationBusy() || state.calibrationActive || state.calibrationBusy ||
    state.profileNeedsReload || flashInventoryView.scan || transport?.exclusiveToken);
  return { transport, build, visible, blocked, supported };
}

function resetScanRateStats(session) {
  session.latest = null;
  session.fresh = false;
  session.history = [];
  session.min = Infinity;
  session.max = 0;
  session.invocations = 0;
  session.elapsed = 0;
}

function scanRateWaitingContext() {
  const context = scanRateContext(), monitor = scanRateMonitor;
  if (!monitor.session || monitor.session.transport !== context.transport || monitor.session.build !== context.build) {
    monitor.session = { transport: context.transport, build: context.build, baseline: null, note: "", unavailable: false };
    resetScanRateStats(monitor.session);
    monitor.generation++;
  }
  const watch = context.visible && context.supported && !monitor.session.unavailable;
  const eligible = watch && !context.blocked;
  if (!eligible) {
    if (monitor.eligible) monitor.generation++;
    monitor.session.baseline = null;
    monitor.session.fresh = false;
  }
  monitor.eligible = eligible;
  return { ...context, watch, eligible };
}

function scheduleScanRate(delay) {
  const monitor = scanRateMonitor;
  if (monitor.timer !== null) return;
  monitor.timer = setTimeout(() => {
    monitor.timer = null;
    pollScanRate();
  }, delay);
}

function syncScanRatePolling() {
  const context = scanRateWaitingContext(), monitor = scanRateMonitor;
  if (context.watch) {
    const delay = context.eligible && !monitor.pending ?
      Math.max(0, monitor.lastRequestAt + SCAN_RATE_PERIOD_MS - performance.now()) : SCAN_RATE_PERIOD_MS;
    scheduleScanRate(delay);
  } else if (monitor.timer !== null) {
    clearTimeout(monitor.timer);
    monitor.timer = null;
  }
  paintScanRate(context);
}

function requestStillCurrent(request) {
  const monitor = scanRateMonitor, context = scanRateContext();
  return request.session === monitor.session && request.generation === monitor.generation &&
    context.visible && context.transport === request.session.transport && context.build === request.session.build && !context.blocked;
}

function acceptScanRate(session, sample) {
  const previous = session.baseline;
  session.baseline = sample;
  session.note = "";
  if (!previous) return;
  const elapsed = (sample.tick - previous.tick) >>> 0;
  const invocations = (sample.scans - previous.scans) >>> 0;
  // The device reads its counter somewhere within each request's send/receive
  // window. Use monotonic browser time to screen clock discontinuities only.
  const hostMin = sample.sentAt - previous.receivedAt;
  const hostMax = sample.receivedAt - previous.sentAt;
  const tolerance = Math.max(50, hostMax * 0.02);
  // A 100 MHz scan-rate jump on backward counters identifies an implausible
  // wrap even when the device timestamp alone cannot disambiguate it.
  if (elapsed > hostMax + tolerance || (sample.scans < previous.scans && invocations > elapsed * 100000)) {
    resetScanRateStats(session);
    session.note = "Device counters restarted. Waiting for the next sample.";
    return;
  }
  if (!elapsed || elapsed + tolerance < hostMin) {
    session.fresh = false;
    session.note = "Device clock paused or lagged. Waiting for the next sample.";
    return;
  }
  if (hostMin > 4 * SCAN_RATE_PERIOD_MS) {
    session.fresh = false;
    session.note = "Sampling was interrupted. Waiting for the next sample.";
    return;
  }
  const hz = invocations * 1000 / elapsed;
  session.latest = { hz, receivedAt: sample.receivedAt };
  session.fresh = true;
  session.min = Math.min(session.min, hz);
  session.max = Math.max(session.max, hz);
  session.invocations += invocations;
  session.elapsed += elapsed;
  session.history.push(hz);
  if (session.history.length > SCAN_RATE_HISTORY) session.history.shift();
}

async function pollScanRate() {
  const context = scanRateWaitingContext(), monitor = scanRateMonitor, now = performance.now();
  if (!context.eligible || monitor.pending || now - monitor.lastRequestAt < SCAN_RATE_PERIOD_MS) {
    syncScanRatePolling();
    return;
  }
  const request = { session: monitor.session, generation: monitor.generation };
  monitor.pending = request;
  monitor.lastRequestAt = now;
  syncScanRatePolling();
  let sentAt;
  try {
    const sample = await window.AE64GamepadProtocol.readScanRate(context.transport, () => {
      if (!requestStillCurrent(request)) throw new Error("Scan-rate request no longer applies.");
      sentAt = performance.now();
      monitor.lastRequestAt = sentAt;
    });
    if (!requestStillCurrent(request)) return;
    if (sample) acceptScanRate(request.session, { ...sample, sentAt, receivedAt: performance.now() });
    else request.session.unavailable = true;
  } catch (_) {
    if (requestStillCurrent(request)) {
      request.session.baseline = null;
      request.session.fresh = false;
      request.session.note = "Scan-rate reading unavailable. Retrying.";
    }
  } finally {
    monitor.pending = null;
    syncScanRatePolling();
  }
}

function paintScanRate(context) {
  const status = document.querySelector("#scanRateStatus");
  if (!status) return;
  const monitor = scanRateMonitor, session = monitor.session, sample = session.latest;
  let message;
  if (!context.transport) message = "Connect a keyboard to measure scan rate.";
  else if (!context.supported || session.unavailable) message = "Scan-rate measurement unavailable on this firmware.";
  else if (!context.visible || context.blocked) message = "Scan-rate measurement paused.";
  else if (session.note) message = session.note;
  else if (!session.baseline) message = "Waiting for the first device snapshot.";
  else if (!session.fresh) message = "Baseline captured. Waiting for the next sample.";
  else message = "Live · device snapshots every 2 seconds";
  if (sample && (!context.eligible || session.note || !session.fresh ||
      performance.now() - sample.receivedAt >= 2 * SCAN_RATE_PERIOD_MS)) {
    message = message.startsWith("Live") ? "Stale · waiting for a device snapshot." : `Stale · ${message}`;
  }
  if (status.textContent !== message) status.textContent = message;

  const chart = document.querySelector("#scanRateGraph");
  if (monitor.chart === chart && monitor.shownSample === sample) return;
  monitor.chart = chart;
  monitor.shownSample = sample;
  const number = (value, unit) => value.toLocaleString(undefined, { maximumFractionDigits: 1 }) + " " + unit;
  document.querySelector("#scanRateFrequency").textContent = sample ? number(sample.hz, "Hz") : "—";
  document.querySelector("#scanRateInterval").textContent = sample?.hz ? number(1e6 / sample.hz, "µs") : "—";
  document.querySelector("#scanRateMin").textContent = sample ? number(session.min, "Hz") : "—";
  document.querySelector("#scanRateMax").textContent = sample ? number(session.max, "Hz") : "—";
  document.querySelector("#scanRateAverage").textContent = sample ? number(session.invocations * 1000 / session.elapsed, "Hz") : "—";
  chart.hidden = !sample;
  if (!sample) return;
  chart.setAttribute("aria-label", `Native scan rate over the last ${session.history.length} samples`);
  const draw = chart.getContext("2d");
  if (!draw) return;
  const { width, height } = chart;
  draw.clearRect(0, 0, width, height);
  const top = Math.max(...session.history, 1);
  const bottom = Math.min(...session.history);
  const span = Math.max(top - bottom, 1);
  const color = getComputedStyle(chart).getPropertyValue("--mint").trim();
  draw.strokeStyle = color || "#70dfb2";
  draw.lineWidth = 2;
  draw.beginPath();
  session.history.forEach((hz, index) => {
    const x = 5 + (width - 10) * index / Math.max(1, session.history.length - 1);
    const y = top === bottom ? height / 2 : height - 8 - (height - 16) * (hz - bottom) / span;
    if (index) draw.lineTo(x, y);
    else { draw.moveTo(x, y); draw.lineTo(x + 1, y); }
  });
  draw.stroke();
}

document.addEventListener("visibilitychange", syncScanRatePolling);
