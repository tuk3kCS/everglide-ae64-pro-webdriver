"use strict";

// Reads a volatile snapshot from compatible custom firmware.
async function readRuntimeDiagnostics() {
  const connection = state.transport, output = document.querySelector("#runtimeDiagnostics");
  const button = document.querySelector("#readRuntimeDiagnostics");
  if (state.page !== "diagnostics" || !output || !button || button.disabled || !connection?.connected ||
      !state.hardware.info?.customFirmware || toolOperationBusy()) return;
  button.disabled = true;
  output.hidden = false;
  output.textContent = "Reading runtime diagnostics…";
  const isCurrent = () => state.page === "diagnostics" && state.transport === connection &&
    document.querySelector("#runtimeDiagnostics") === output;
  try {
    const build = state.hardware.info.customFirmware;
    const result = await window.AE64GamepadProtocol.readRuntimeDiagnostics(connection);
    if (!isCurrent()) return;
    if (!result) {
      output.textContent = "Runtime diagnostics are unavailable on this firmware.";
      return;
    }
    const watchdog = build === "0.14.5.0" && !toolOperationBusy() ?
      await window.AE64GamepadProtocol.readNativeWatchdog(connection, () => {
        if (!isCurrent() || toolOperationBusy()) throw new Error("Runtime diagnostics request no longer applies.");
      }).catch(() => null) : null;
    if (!isCurrent()) return;
    const { queues, reconciliation, timing, minSampledSp, writeSubmissions, writeRejections, heap, fullLengthCompletions } = result;
    const queue = (sample) => sample ? `${sample.depth} queued, ${sample.highWater} maximum observed` : "unavailable";
    const count = (value) => value ?? "unavailable";
    const milliseconds = (value) => value === 65535 ? "≥65535" : value;
    output.textContent = [
      `Boot queue — ${queue(queues?.boot)}`,
      `NKRO queue — ${queue(queues?.nkro)}`,
      `Accepted boot write submissions — ${count(writeSubmissions?.boot)}`,
      `Accepted NKRO write submissions — ${count(writeSubmissions?.nkro)}`,
      `Rejected boot write submissions — ${count(writeRejections?.boot)}`,
      `Rejected NKRO write submissions — ${count(writeRejections?.nkro)}`,
      `Full-length boot completion events — ${count(fullLengthCompletions?.boot)}`,
      `Full-length NKRO completion events — ${count(fullLengthCompletions?.nkro)}`,
      "Completion events are counted by endpoint and report size. They carry no report identity.",
      watchdog
        ? `Native watchdog expiries — ${watchdog.boot} boot, ${watchdog.sharedEp2} shared EP2 (software timeouts)`
        : "Native watchdog expiries — unavailable",
      reconciliation
        ? `Report refresh requests — ${reconciliation.periodic} periodic, ${reconciliation.priority} priority, ${reconciliation.deferred} deferred checks`
        : "Report refresh requests — unavailable",
      timing
        ? `Longest observed scan / scheduler — ${milliseconds(timing.maxScanMs)} / ${milliseconds(timing.maxSchedulerMs)} ms (1 ms resolution)`
        : "Observed scan / scheduler timing — unavailable",
      `Minimum sampled task stack pointer — ${minSampledSp === null ? "unavailable" : `0x${minSampledSp.toString(16)}`}`,
      `Native allocator peak accounted bytes — ${heap?.peakAccountedBytes ?? "unavailable"}`,
      `Native allocator minimum unaccounted capacity — ${heap ? `${heap.minimumUnaccountedBytes} bytes` : "unavailable"}`,
      "Stack high-water, native allocation failures, and maximum interrupt-disabled time — unavailable",
      "Per-report delivery, dropped reports, transfer errors, and transfer duration — unavailable",
    ].join("\n");
  } catch (error) {
    if (isCurrent()) output.textContent = `Runtime diagnostics unavailable. ${error.message}`;
  } finally {
    button.disabled = false;
  }
}
