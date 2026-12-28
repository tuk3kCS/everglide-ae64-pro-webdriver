"use strict";

const scanRateLabels = Object.freeze({
  sampling: "⟦scan-rate.Sampling⟧",
  offline: "⟦offline⟧",
  unavailable: "⟦diagnostics.Unavailable⟧",
  paused: "⟦scan-rate.Paused⟧",
  live: "⟦scan-rate.Live⟧",
  stale: "⟦scan-rate.Stale2⟧",
});

const SCAN_RATE_PERIOD_MS = 2000;
const SCAN_RATE_HISTORY = 30;
const scanRateMonitor = {
  session: null, timer: null, pending: null, eligible: false, generation: 0,
  lastRequestAt: -Infinity, chart: null, shownSample: null,
};

function scanRatePanel() {
  return `<section class="panel diagnostics-scan" aria-labelledby="scanRateTitle">
    <div class="panel-head">
      <div><h2 id="scanRateTitle">⟦scan-rate.ScanRate⟧</h2><p>⟦scan-rate.NativeKeyboardScanLoop⟧</p></div>
      <span class="diagnostics-badge" id="scanRateState" data-state="idle" aria-hidden="true">⟦offline⟧</span>
    </div>
    <dl class="scan-rate-values">
      <div class="scan-rate-primary"><dt>⟦scan-rate.NativeInvocations⟧</dt><dd id="scanRateFrequency">—</dd></div>
      <div><dt>⟦scan-rate.AverageInterval⟧</dt><dd id="scanRateInterval">—</dd></div>
      <div><dt>⟦scan-rate.SessionAverage⟧</dt><dd id="scanRateAverage">—</dd></div>
      <div><dt>⟦scan-rate.SessionMin⟧</dt><dd id="scanRateMin">—</dd></div>
      <div><dt>⟦scan-rate.SessionMax⟧</dt><dd id="scanRateMax">—</dd></div>
    </dl>
    <dl class="scan-rate-values scan-rate-pipeline">
      <div><dt>⟦scan-rate.MatrixTraversalsCompleted⟧</dt><dd id="scanRateTraversals">—</dd></div>
      <div><dt>⟦scan-rate.AdcFilterPublications⟧</dt><dd id="scanRatePublications">—</dd></div>
      <div><dt>⟦scan-rate.AdcHelperCalls⟧</dt><dd id="scanRateHelpers">—</dd></div>
      <div><dt>⟦scan-rate.IntervalJitterAcrossWindows⟧</dt><dd id="scanRateJitter">—</dd></div>
    </dl>
    <figure class="scan-rate-history">
      <figcaption><strong>⟦scan-rate.RecentSamples⟧</strong><span id="scanRateWindow">⟦scan-rate.UpToSamples⟧</span></figcaption>
      <div class="scan-rate-chart">
        <div class="scan-rate-scale" id="scanRateScale" hidden aria-hidden="true">
          <span id="scanRateUpper"></span><span id="scanRateLower"></span>
        </div>
        <div class="scan-rate-plot">
          <div class="scan-rate-empty" id="scanRateEmpty">⟦scan-rate.NoSamplesYet⟧</div>
          <canvas id="scanRateGraph" class="scan-rate-graph" width="640" height="144" role="img" hidden></canvas>
        </div>
      </div>
      <div class="scan-rate-axis" id="scanRateAxis" hidden aria-hidden="true"><span>⟦scan-rate.Oldest⟧</span><span>⟦scan-rate.Latest⟧</span></div>
    </figure>
    <p id="scanRateStatus" class="diagnostics-feedback" role="status">⟦scan-rate.ConnectAKeyboardToMeasureScanRate⟧</p>
    <p class="scan-rate-note">⟦scan-rate.NativeInvocationsIncludePartialPassesPhysicalSensorAcquisition⟧</p>
  </section>`;
}

function scanRateContext() {
  const transport = state.transport?.connected && !state.bootloaderConnected ? state.transport : null;
  const info = transport ? state.hardware.info : null;
  const build = info?.basePerformanceFirmware || info?.customFirmware || null;
  const supported = window.AE64GamepadProtocol?.supportsNativeDiagnostics?.(info) ?? false;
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
  const fields = sample.adc && previous.adc ? ["completedTraversals", "filterPublications", "helperInvocations"] : [];
  const delta = field => (sample.adc[field] - previous.adc[field]) >>> 0;
  // The device reads its counter somewhere within each request's send/receive
  // window. Use monotonic browser time to screen clock discontinuities only.
  const hostMin = sample.sentAt - previous.receivedAt;
  const hostMax = sample.receivedAt - previous.sentAt;
  const tolerance = Math.max(50, hostMax * 0.02);
  // A 100 MHz scan-rate jump on backward counters identifies an implausible
  // wrap even when the device timestamp alone cannot disambiguate it.
  if (elapsed > hostMax + tolerance || (sample.scans < previous.scans && invocations > elapsed * 100000) ||
      fields.some(field => sample.adc[field] < previous.adc[field] && delta(field) > elapsed * 100000)) {
    resetScanRateStats(session);
    session.note = "⟦scan-rate.DeviceCountersRestartedWaitingForTheNextSample⟧";
    return;
  }
  if (!elapsed || elapsed + tolerance < hostMin) {
    session.fresh = false;
    session.note = "⟦scan-rate.DeviceClockPausedOrLaggedWaitingForThe⟧";
    return;
  }
  if (hostMin > 4 * SCAN_RATE_PERIOD_MS) {
    session.fresh = false;
    session.note = "⟦scan-rate.SamplingWasInterruptedWaitingForTheNextSample⟧";
    return;
  }
  const hz = invocations * 1000 / elapsed;
  session.latest = { hz, receivedAt: sample.receivedAt };
  for (const field of fields) session.latest[field] = delta(field) * 1000 / elapsed;
  session.fresh = true;
  session.min = Math.min(session.min, hz);
  session.max = Math.max(session.max, hz);
  session.invocations += invocations;
  session.elapsed += elapsed;
  session.history.push(hz);
  if (session.history.length > SCAN_RATE_HISTORY) session.history.shift();
}

function scanWindowJitter(history) {
  if (history.length < 2 || history.includes(0)) return null;
  const intervals = history.map(hz => 1e6 / hz);
  const mean = intervals.reduce((sum, value) => sum + value, 0) / intervals.length;
  return Math.sqrt(intervals.reduce((sum, value) => sum + (value - mean) ** 2, 0) / intervals.length);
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
  const protocol = window.AE64GamepadProtocol;
  const pipeline = PROFILE_CYCLE_FIRMWARE.has(context.build) && !request.session.scanOnly;
  let sentAt;
  try {
    const guard = () => {
      if (!requestStillCurrent(request)) throw new Error("⟦scan-rate.ScanRateRequestNoLongerApplies⟧");
      sentAt = performance.now();
      monitor.lastRequestAt = sentAt;
    };
    // 0x38 includes both 0x36 counters in the same interrupt-locked snapshot.
    const adc = pipeline && await protocol.readAdcPipeline(context.transport, guard);
    const sample = adc ? { scans: adc.scannerInvocations, tick: adc.tick, adc }
      : await protocol.readScanRate(context.transport, guard);
    if (!requestStillCurrent(request)) return;
    if (sample) acceptScanRate(request.session, { ...sample, sentAt, receivedAt: performance.now() });
    else request.session.unavailable = true;
  } catch (error) {
    if (requestStillCurrent(request)) {
      if (pipeline && (error instanceof protocol.UnsupportedFirmwareError ||
          (error instanceof protocol.KeyboardRejectedError && error.status === 1))) request.session.scanOnly = true;
      request.session.baseline = null;
      request.session.fresh = false;
      request.session.note = "⟦scan-rate.ScanRateReadingUnavailableRetrying⟧";
    }
  } finally {
    monitor.pending = null;
    syncScanRatePolling();
  }
}

function paintScanRate(context) {
  if (state.page !== "diagnostics") return;
  const status = document.querySelector("#scanRateStatus");
  if (!status) return;
  const monitor = scanRateMonitor, session = monitor.session, sample = session.latest;
  let phase = "sampling", message = "⟦scan-rate.WaitingForTheFirstDeviceSnapshot⟧";
  if (!context.transport) {
    phase = "offline";
    message = "⟦scan-rate.ConnectAKeyboardToMeasureScanRate⟧";
  } else if (!context.supported || session.unavailable) {
    phase = "unavailable";
    message = "⟦scan-rate.ScanRateMeasurementUnavailableOnThisFirmware⟧";
  } else if (!context.visible || context.blocked) {
    phase = "paused";
    message = "⟦scan-rate.ScanRateMeasurementPaused⟧";
  } else if (session.note) message = session.note;
  else if (session.baseline && !session.fresh) message = "⟦scan-rate.BaselineCapturedWaitingForTheNextSample⟧";
  else if (session.fresh) {
    phase = "live";
    message = "⟦scan-rate.LiveReadingsUpdateEveryTwoSeconds⟧";
  }
  if (sample && (!context.eligible || session.note || !session.fresh ||
      performance.now() - sample.receivedAt >= 2 * SCAN_RATE_PERIOD_MS)) {
    message = phase === "live" ? "⟦scan-rate.StaleWaitingForADeviceSnapshot⟧" : `⟦scan-rate.Stale¦${message}⟧`;
    phase = "stale";
  }
  if (status.textContent !== (typeof displayText === "function" ? displayText(message) : message)) status.textContent = message;
  const badge = document.querySelector("#scanRateState");
  badge.textContent = scanRateLabels[phase];
  badge.setAttribute("data-state", phase);

  const chart = document.querySelector("#scanRateGraph");
  if (monitor.chart === chart && monitor.shownSample === sample) return;
  monitor.chart = chart;
  monitor.shownSample = sample;
  const number = (value, unit) => value.toLocaleString(undefined, { maximumFractionDigits: 1 }) + " " + unit;
  document.querySelector("#scanRateFrequency").textContent = sample ? number(sample.hz, "⟦profile-migration.Hz⟧") : "—";
  document.querySelector("#scanRateInterval").textContent = sample?.hz ? number(1e6 / sample.hz, "µs") : "—";
  document.querySelector("#scanRateMin").textContent = sample ? number(session.min, "⟦profile-migration.Hz⟧") : "—";
  document.querySelector("#scanRateMax").textContent = sample ? number(session.max, "⟦profile-migration.Hz⟧") : "—";
  document.querySelector("#scanRateAverage").textContent = sample ? number(session.invocations * 1000 / session.elapsed, "⟦profile-migration.Hz⟧") : "—";
  for (const [id, field] of [["Traversals", "completedTraversals"], ["Publications", "filterPublications"], ["Helpers", "helperInvocations"]])
    document.querySelector("#scanRate" + id).textContent = sample?.[field] == null ? "—" : number(sample[field], "⟦profile-migration.Hz⟧");
  const jitter = scanWindowJitter(session.history);
  document.querySelector("#scanRateJitter").textContent = jitter == null ? "—" : number(jitter, "µs");
  chart.hidden = !sample;
  document.querySelector("#scanRateEmpty").hidden = Boolean(sample);
  document.querySelector("#scanRateScale").hidden = !sample;
  document.querySelector("#scanRateAxis").hidden = !sample;
  const historyCount = session.history.length;
  document.querySelector("#scanRateWindow").textContent = sample ? `⟦scan-rate.Samples¦${historyCount}¦${SCAN_RATE_HISTORY}⟧` : `⟦scan-rate.UpToSamples2¦${SCAN_RATE_HISTORY}⟧`;
  if (sample) drawScanRateHistory(chart, session.history, number);
}

function drawScanRateHistory(chart, history, number) {
  chart.setAttribute("aria-label", `⟦scan-rate.NativeScanRateOverTheLastSamples¦${history.length}⟧`);
  const draw = chart.getContext("2d");
  if (!draw) return;
  const { width, height } = chart;
  const min = Math.min(...history), max = Math.max(...history);
  const padding = Math.max(1, (max - min) * 0.12, max * 0.02);
  const bottom = Math.max(0, min - padding), top = max + padding;
  document.querySelector("#scanRateUpper").textContent = number(top, "⟦profile-migration.Hz⟧");
  document.querySelector("#scanRateLower").textContent = number(bottom, "⟦profile-migration.Hz⟧");
  const style = getComputedStyle(chart);
  const points = history.map((hz, index) => [
    history.length === 1 ? width - 6 : 6 + (width - 12) * index / (history.length - 1),
    height - 6 - (height - 12) * (hz - bottom) / (top - bottom),
  ]);

  draw.clearRect(0, 0, width, height);
  if (points.length > 1) {
    draw.beginPath();
    draw.moveTo(points[0][0], height);
    for (const [x, y] of points) draw.lineTo(x, y);
    draw.lineTo(points.at(-1)[0], height);
    draw.fillStyle = style.getPropertyValue("--diagnostics-plot-fill").trim();
    draw.fill();
  }
  draw.beginPath();
  draw.moveTo(...points[0]);
  for (const point of points.slice(1)) draw.lineTo(...point);
  draw.strokeStyle = style.getPropertyValue("--diagnostics-accent").trim();
  draw.lineWidth = 2.6;
  draw.lineJoin = "round";
  draw.stroke();
  draw.fillStyle = draw.strokeStyle;
  draw.beginPath();
  draw.arc(...points.at(-1), 4, 0, 2 * Math.PI);
  draw.fill();
}

document.addEventListener("visibilitychange", syncScanRatePolling);
