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
  status.textContent = "⟦runtime-diagnostics.ReadingRuntimeDiagnostics⟧";
  const isCurrent = () => state.page === "diagnostics" && state.transport === connection &&
    document.querySelector("#runtimeDiagnostics") === output;
  const beforeSend = () => {
    if (!isCurrent() || toolOperationBusy()) throw new Error("⟦runtime-diagnostics.RuntimeDiagnosticsRequestNoLongerApplies⟧");
  };
  try {
    const result = await window.AE64GamepadProtocol.readRuntimeDiagnostics(connection, { basePerformance, beforeSend });
    if (!isCurrent()) return;
    if (!result) {
      status.textContent = "⟦runtime-diagnostics.RuntimeDiagnosticsAreUnavailableOnThisFirmware⟧";
      return;
    }
    const watchdog = window.AE64GamepadProtocol.supportsNativeDiagnostics(info) && !toolOperationBusy() ?
      await window.AE64GamepadProtocol.readNativeWatchdog(connection, beforeSend).catch(() => null) : null;
    if (!isCurrent()) return;
    output.innerHTML = renderRuntimeSnapshot(result, watchdog);
    output.hidden = false;
    status.textContent = "⟦runtime-diagnostics.SnapshotCaptured⟧";
  } catch (error) {
    if (isCurrent()) status.textContent = `⟦runtime-diagnostics.RuntimeDiagnosticsUnavailable¦${error.message}⟧`;
  } finally {
    button.disabled = false;
  }
}

function renderRuntimeSnapshot(result, watchdog) {
  const { queues, reconciliation, timing, minSampledSp, writeSubmissions, writeRejections, heap, fullLengthCompletions } = result;
  const count = (value) => value == null ? "⟦diagnostics.Unavailable⟧" : value.toLocaleString();
  const queue = (value) => value ? `${count(value.depth)} / ${count(value.highWater)}` : "⟦diagnostics.Unavailable⟧";
  const milliseconds = (value) => value == null ? "⟦diagnostics.Unavailable⟧" :
    `${value === 65535 ? "≥" : ""}${count(value)} ms`;
  const bytes = (value) => value == null ? "⟦diagnostics.Unavailable⟧" : `${count(value)} B`;
  const reportRows = [
    ["⟦runtime-diagnostics.QueueDepthPeak⟧", queue(queues?.boot), queue(queues?.nkro)],
    ["⟦runtime-diagnostics.WritesAccepted⟧", count(writeSubmissions?.boot), count(writeSubmissions?.nkro)],
    ["⟦runtime-diagnostics.WritesRejected⟧", count(writeRejections?.boot), count(writeRejections?.nkro)],
    ["⟦runtime-diagnostics.FullLengthCompletions⟧", count(fullLengthCompletions?.boot), count(fullLengthCompletions?.nkro)],
    ["⟦runtime-diagnostics.WatchdogExpiries⟧", count(watchdog?.boot), count(watchdog?.sharedEp2)],
  ].map(([label, boot, nkro]) => `<tr><th scope="row">${label}</th><td>${esc(boot)}</td><td>${esc(nkro)}</td></tr>`).join("");
  const facts = (rows) => rows.map(([label, value]) =>
    `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join("");
  return `<table class="diagnostics-reports">
      <caption>⟦runtime-diagnostics.KeyboardReports⟧</caption>
      <thead><tr><th scope="col">⟦runtime-diagnostics.Metric⟧</th><th scope="col">⟦diagnostics.Boot⟧</th><th scope="col">⟦runtime-diagnostics.NkroEp2⟧</th></tr></thead>
      <tbody>${reportRows}</tbody>
    </table>
    <div class="diagnostics-runtime-groups">
      <div><h3>⟦runtime-diagnostics.RefreshAndTiming⟧</h3><dl class="diagnostics-facts">${facts([
        ["⟦runtime-diagnostics.PeriodicRefresh⟧", count(reconciliation?.periodic)],
        ["⟦runtime-diagnostics.PriorityRefresh⟧", count(reconciliation?.priority)],
        ["⟦runtime-diagnostics.DeferredChecks⟧", count(reconciliation?.deferred)],
        ["⟦runtime-diagnostics.LongestObservedScan⟧", milliseconds(timing?.maxScanMs)],
        ["⟦runtime-diagnostics.LongestObservedScheduler⟧", milliseconds(timing?.maxSchedulerMs)],
      ])}</dl></div>
      <div><h3>⟦runtime-diagnostics.Memory⟧</h3><dl class="diagnostics-facts">${facts([
        ["⟦runtime-diagnostics.MinimumSampledStackPointer⟧", minSampledSp == null ? "⟦diagnostics.Unavailable⟧" : `0x${minSampledSp.toString(16)}`],
        ["⟦runtime-diagnostics.AllocatorPeakAccounted⟧", bytes(heap?.peakAccountedBytes)],
        ["⟦runtime-diagnostics.MinimumUnaccountedCapacity⟧", bytes(heap?.minimumUnaccountedBytes)],
      ])}</dl></div>
    </div>
    <details class="diagnostics-disclosure">
      <summary data-keyboard-input="allow">⟦runtime-diagnostics.MeasurementLimits⟧</summary>
      <ul class="diagnostics-limits">
        <li>⟦runtime-diagnostics.FullLengthCompletionsAreGroupedByEndpointAnd⟧</li>
        <li>⟦runtime-diagnostics.WatchdogExpiriesAreSoftwareTimeoutsForAllFormats⟧</li>
        <li>⟦runtime-diagnostics.UnavailableMetricsIncludeVerifiedReportDeliveryDroppedReports⟧</li>
      </ul>
    </details>`;
}
