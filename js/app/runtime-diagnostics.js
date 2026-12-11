"use strict";

// Reads a volatile snapshot from a diagnostics-enabled build.
async function readRuntimeDiagnostics() {
  const connection = state.transport, output = document.querySelector("#runtimeDiagnostics");
  const button = document.querySelector("#readRuntimeDiagnostics");
  const status = document.querySelector("#runtimeDiagnosticsStatus");
  const info = state.hardware.info, basePerformance = Boolean(info?.basePerformanceFirmware);
  if (state.page !== "diagnostics" || !output || !status || !button || button.disabled || !connection?.connected ||
      (!basePerformance && !info?.customFirmware) || toolOperationBusy()) return;
  button.disabled = true;
  output.hidden = true;
  status.hidden = false;
  status.textContent = "Reading runtime diagnostics…";
  const isCurrent = () => state.page === "diagnostics" && state.transport === connection &&
    document.querySelector("#runtimeDiagnostics") === output;
  const beforeSend = () => {
    if (!isCurrent() || toolOperationBusy()) throw new Error("Runtime diagnostics request no longer applies.");
  };
  try {
    const result = await window.AE64GamepadProtocol.readRuntimeDiagnostics(connection, { basePerformance, beforeSend });
    if (!isCurrent()) return;
    if (!result) {
      status.textContent = "Runtime diagnostics are unavailable on this firmware.";
      return;
    }
    const watchdog = (basePerformance || ["0.14.5.0", "0.14.6.0"].includes(info.customFirmware)) && !toolOperationBusy() ?
      await window.AE64GamepadProtocol.readNativeWatchdog(connection, beforeSend).catch(() => null) : null;
    if (!isCurrent()) return;
    output.innerHTML = renderRuntimeSnapshot(result, watchdog);
    output.hidden = false;
    status.textContent = "Snapshot captured.";
  } catch (error) {
    if (isCurrent()) status.textContent = `Runtime diagnostics unavailable. ${error.message}`;
  } finally {
    button.disabled = false;
  }
}

function renderRuntimeSnapshot(result, watchdog) {
  const { queues, reconciliation, timing, minSampledSp, writeSubmissions, writeRejections, heap, fullLengthCompletions } = result;
  const count = (value) => value == null ? "Unavailable" : value.toLocaleString();
  const queue = (value) => value ? `${count(value.depth)} / ${count(value.highWater)}` : "Unavailable";
  const milliseconds = (value) => value == null ? "Unavailable" :
    `${value === 65535 ? "≥" : ""}${count(value)} ms`;
  const bytes = (value) => value == null ? "Unavailable" : `${count(value)} B`;
  const reportRows = [
    ["Queue depth / peak", queue(queues?.boot), queue(queues?.nkro)],
    ["Writes accepted", count(writeSubmissions?.boot), count(writeSubmissions?.nkro)],
    ["Writes rejected", count(writeRejections?.boot), count(writeRejections?.nkro)],
    ["Full-length completions", count(fullLengthCompletions?.boot), count(fullLengthCompletions?.nkro)],
    ["Watchdog expiries", count(watchdog?.boot), count(watchdog?.sharedEp2)],
  ].map(([label, boot, nkro]) => `<tr><th scope="row">${label}</th><td>${esc(boot)}</td><td>${esc(nkro)}</td></tr>`).join("");
  const facts = (rows) => rows.map(([label, value]) =>
    `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join("");
  return `<table class="diagnostics-reports">
      <caption>Keyboard reports</caption>
      <thead><tr><th scope="col">Metric</th><th scope="col">Boot</th><th scope="col">NKRO / EP2</th></tr></thead>
      <tbody>${reportRows}</tbody>
    </table>
    <div class="diagnostics-runtime-groups">
      <div><h3>Refresh and timing</h3><dl class="diagnostics-facts">${facts([
        ["Periodic refresh", count(reconciliation?.periodic)],
        ["Priority refresh", count(reconciliation?.priority)],
        ["Deferred checks", count(reconciliation?.deferred)],
        ["Longest observed scan", milliseconds(timing?.maxScanMs)],
        ["Longest observed scheduler", milliseconds(timing?.maxSchedulerMs)],
      ])}</dl></div>
      <div><h3>Memory</h3><dl class="diagnostics-facts">${facts([
        ["Minimum sampled stack pointer", minSampledSp == null ? "Unavailable" : `0x${minSampledSp.toString(16)}`],
        ["Allocator peak accounted", bytes(heap?.peakAccountedBytes)],
        ["Minimum unaccounted capacity", bytes(heap?.minimumUnaccountedBytes)],
      ])}</dl></div>
    </div>
    <details class="diagnostics-disclosure">
      <summary data-keyboard-input="allow">Measurement limits</summary>
      <ul class="diagnostics-limits">
        <li>Full-length completions are grouped by endpoint and report size. They carry no report identity.</li>
        <li>Watchdog expiries are software timeouts for all formats on the shared endpoint. Timing has a 1 ms resolution.</li>
        <li>Unavailable metrics include verified report delivery, dropped reports, USB errors and transfer duration, stack high-water, allocation failures, and time with interrupts disabled.</li>
      </ul>
    </details>`;
}
