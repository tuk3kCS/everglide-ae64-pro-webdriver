"use strict";

function diagnosticsPage() {
  const live = connected();
  const info = live ? state.hardware.info || {} : {};
  const protocol = live ? state.hardware.protocol : null;
  const supportsRuntime = Boolean(info.customFirmware || info.basePerformanceFirmware);
  return `<div class="diagnostics-page">
    ${live && recoveryAvailable() ? recoverySetup() : ""}
    <div class="diagnostics-overview">
      ${scanRatePanel()}
      ${diagnosticsDevicePanel(live, info, protocol)}
    </div>
    <div class="diagnostics-tools">
      ${live && powerOnSafeModeAvailable(info) ? powerOnSafeModePanel() : ""}
      ${runtimeDiagnosticsPanel(live, supportsRuntime)}
      ${PROFILE_CYCLE_FIRMWARE.has(info.customFirmware) ? adcPipelinePanel() : ""}
      ${endgameDiagnosticPanel(info.customFirmware)}
      ${ep2TracePanel(info.customFirmware)}
      ${flashInventoryPanel(Boolean(info.customFirmware))}
    </div>
    ${diagnosticsReferencePanel(live ? state.hardware.feature : null)}
  </div>`;
}

function powerOnSafeModeSummary(boot, managed = false) {
  if (!boot) return "Power-on Safe Mode status unavailable";
  if (boot.reason === "indeterminate") return boot.safe
    ? "Native USB fallback — Power-on detection indeterminate" : "Power-on detection indeterminate";
  if (boot.safe) return "Safe Mode · Factory USB";
  return managed ? "Normal startup · Endgame USB" : "Normal startup · Factory USB";
}
function powerOnSafeModePanel() {
  const boot = state.hardware.powerOnSafeMode, capture = state.hardware.powerOnSafeModeCapture;
  const fixedPair = POWER_ON_FIXED_PAIR_FIRMWARE.has(state.hardware.info?.customFirmware);
  const version = state.hardware.info?.customFirmware;
  const managed = recoveryAvailable() ? state.hardware.recovery?.active === 2 : MANAGED_USB_FIRMWARE.has(version);
  const reason = {
    "assigned-key": "Assigned recovery key detected at power-on.",
    "esc-space": "Esc + Space detected at power-on.",
    indeterminate: boot?.safe ? "The startup readings could not confirm both keys were released. The keyboard is using native USB." : fixedPair
      ? `The startup readings did not qualify the chord. The keyboard is using ${managed ? "Endgame USB" : "its normal USB configuration"}.`
      : "The detector could not verify the startup key state. This qualification build uses native USB. Thresholds need startup captures with the key released, partially pressed, and fully pressed.",
    normal: "No recovery trigger was detected. The keyboard is using its normal USB configuration.",
  }[boot?.reason] || "Reconnect the keyboard to read its startup status.";
  const location = [
    boot?.profile == null ? "" : `Profile ${boot.profile + 1}`,
    boot?.bank == null ? "" : ["Windows", "macOS"][boot.bank],
    boot?.ordinal == null ? "" : `Physical key ${boot.ordinal}`,
  ].filter(Boolean).join(" · ");
  const captureFacts = capture ? [
    ["Fresh acquisition cycles", capture.cycles],
    ["ADC acquisition configuration", capture.adcConfigurationValid ? "Valid" : "Unverified"],
    ["Esc + Space samples", capture.fixedComplete ? "Complete" : "Incomplete"],
    ...(fixedPair ? [] : [["Assigned key samples", capture.records[2]?.slot == null ? "No key at startup" : capture.assignedComplete ? "Complete" : "Incomplete"]]),
    ["ADC acquisition", capture.adcFault ? "Fault" : capture.timeout ? "Timed out" : capture.complete ? "Complete" : "Incomplete"],
    ...capture.records.slice(0, fixedPair ? 2 : 3).map(({ key, slot, min, max }, index) => {
      const complete = index === 2 ? capture.assignedComplete : capture.fixedComplete;
      return [key, min === null ? "Range unavailable" : `${min}–${max} raw (slot ${slot}${complete ? "" : ", partial"})`];
    }),
  ] : [];
  return `<section class="panel" aria-labelledby="powerOnSafeModeTitle">
    <div class="panel-head"><div>
      <h2 id="powerOnSafeModeTitle">${recoveryAvailable() ? "Power-on capture" : powerOnSafeModeSummary(boot, managed)}</h2>
      <p>${recoveryAvailable() ? recoveryReason(state.hardware.recovery) : reason}</p>
    </div></div>
    ${location ? `<p>${location}</p>` : ""}
    ${fixedPair && !boot?.safe ? "<p>To request Safe Mode, hold Esc and Space fully down while reconnecting USB.</p>" : ""}
    ${boot?.safe && !recoveryAvailable() ? `<p>Xbox is hidden for this power cycle. ${boot.reason === "indeterminate"
      ? "Endgame USB requires valid released readings from both recovery keys."
      : "To return to normal, disconnect and reconnect USB without holding a recovery key."} Use Firmware to install a known-good image if needed.</p>` : ""}
    ${qolAvailable() && !recoveryAvailable() ? safeModeControls() : ""}
    ${capture ? `<dl class="diagnostics-facts">${captureFacts.map(([label, value]) =>
      `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>
      <div class="apply-row diagnostics-actions"><button class="button ghost" id="exportSafeModeCapture" type="button">Export startup capture</button></div>`
      : "<p>Startup acquisition snapshot unavailable.</p>"}
  </section>`;
}

function safeModeControls() {
  return `<form class="qol-safe-controls" data-qol="safe" data-keyboard-input="allow">
    <div class="diagnostics-facts qol-raw-readings">
      <div><strong>Esc raw</strong><output data-qol-raw="esc">—</output></div>
      <div><strong>Space raw</strong><output data-qol-raw="space">—</output></div>
    </div>
    <p>Check each key fully pressed and fully released. Set the pressed maximum at or above both held readings and the released minimum at or below both rest readings.</p>
    <div class="qol-thresholds">
      <label class="field"><span>Pressed when raw ≤</span><input name="pressedMax" type="number" min="1" max="65533" required disabled></label>
      <label class="field"><span>Released when raw ≥</span><input name="releasedMin" type="number" min="2" max="65534" required disabled></label>
    </div>
    <div class="apply-row"><button class="button primary" type="submit" disabled>Save thresholds</button></div>
    <p class="diagnostics-feedback" data-qol-status role="status"></p>
  </form>`;
}

function mouseSpeedControls() {
  return `<form class="qol-mouse-controls" data-qol="mouse" data-keyboard-input="allow">
    <div><label for="mouseMovementSpeed">Mouse movement speed</label>
      <output data-qol-speed for="mouseMovementSpeed">— counts/s</output>
      <input id="mouseMovementSpeed" name="mouseSpeed" type="range" min="50" max="3000" value="500" disabled>
    </div>
    <button class="button ghost" type="submit" disabled>Save speed</button>
    <p class="diagnostics-feedback" data-qol-status role="status"></p>
  </form>`;
}

function bindQolControls() {
  const form = document.querySelector("form[data-qol]"), transport = state.transport;
  if (!form || !transport?.connected) return;
  const safe = form.dataset.qol === "safe", protocol = window.AE64GamepadProtocol;
  const info = state.hardware.info, recovery = recoveryAvailable();
  const read = () => recovery ? protocol.readRecovery(transport, info, beforeSend) : protocol.qolControls(transport, null, beforeSend);
  const names = safe ? ["pressedMax", "releasedMin"] : ["mouseSpeed"];
  const fields = names.map((name) => form.elements.namedItem(name));
  const status = form.querySelector("[data-qol-status]"), submit = form.querySelector("button");
  const current = () => form.isConnected && state.transport === transport && transport.connected;
  const beforeSend = () => { if (!current()) throw new Error("The keyboard or page changed."); };
  const showSpeed = () => { form.querySelector("[data-qol-speed]").textContent = `${fields[0].value} counts/s`; };
  let saved, saving = false;
  if (!safe) fields[0].addEventListener("input", showSpeed);
  function show(data) {
    saved = data;
    fields.forEach((field) => { field.value = data[field.name]; field.disabled = false; });
    submit.disabled = false;
    if (!safe) showSpeed();
  }
  function showRaw(data) {
    if (!safe) return;
    for (const key of ["esc", "space"])
      form.querySelector(`[data-qol-raw="${key}"]`).textContent = data?.[key] ?? "—";
  }
  async function poll() {
    if (!current()) return;
    if (!saving && !document.hidden && !toolOperationBusy()) {
      try {
        const data = await read();
        if (!current()) return;
        if (!saved) { show(data); status.textContent = ""; }
        showRaw(data);
      } catch (error) {
        if (current()) { showRaw(null); if (!saved) status.textContent = error.message; }
        if (!safe && current()) setTimeout(poll, 1000);
      }
    } else if (!safe && !saved) setTimeout(poll, 500);
    if (safe && current()) setTimeout(poll, 120);
  }
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!saved || !current() || saving || toolOperationBusy()) return;
    const next = { ...saved };
    for (const field of fields) next[field.name] = field.valueAsNumber;
    if (safe && next.pressedMax >= next.releasedMin) {
      status.textContent = "The pressed maximum must be lower than the released minimum.";
      return;
    }
    saving = true; submit.disabled = true;
    if (recovery) { state.writeInFlight = true; renderStatus(); }
    try {
      const data = recovery ? await protocol.saveRecovery(transport, info, saved, { mouseSpeed: next.mouseSpeed }, beforeSend)
        : await protocol.qolControls(transport, next, beforeSend);
      if (current() && recovery) state.hardware.recovery = data;
      if (current()) {
        show(data);
        status.textContent = safe ? "Saved on the keyboard. Test by reconnecting while holding Esc + Space." : "Saved on the keyboard.";
      }
    } catch (error) {
      if (current()) {
        status.textContent = error.message;
        // Refresh stale or uncertain revisions before allowing another write.
        try { const data = await read(); if (current()) show(data); }
        catch { /* A later read or reconnect can recover the view. */ }
      }
    } finally {
      saving = false; if (current()) submit.disabled = !saved;
      if (recovery) { state.writeInFlight = false; renderStatus(); }
    }
  });
  poll();
}

function exportSafeModeCapture() {
  const status = state.hardware.powerOnSafeMode, acquisition = state.hardware.powerOnSafeModeCapture;
  if (!connected() || !powerOnSafeModeAvailable() || !status || !acquisition) return;
  downloadJson("ae64-power-on-safe-mode.json", {
    format: "ae64-power-on-safe-mode", version: 1, exportedAt: new Date().toISOString(),
    firmware: state.hardware.info.customFirmware, status, acquisition,
  });
}

function adcPipelinePanel() {
  return `<section class="panel" aria-labelledby="adcPipelineTitle">
    <div class="panel-head"><h2 id="adcPipelineTitle">ADC and scanner counters</h2></div>
    <button class="button ghost" id="readAdcPipeline" type="button">Read snapshot</button>
    <p class="diagnostics-feedback" id="adcPipelineStatus" role="status"></p>
    <dl class="diagnostics-facts" id="adcPipelineSnapshot" hidden></dl>
  </section>`;
}

async function readAdcPipeline() {
  const button = document.querySelector("#readAdcPipeline");
  const panel = document.querySelector("#adcPipelineSnapshot");
  const status = document.querySelector("#adcPipelineStatus");
  if (!button || button.disabled || !profileCycleAvailable() || toolOperationBusy()) return;
  const transport = state.transport;
  button.disabled = true;
  panel.hidden = true;
  status.textContent = "Reading keyboard…";
  const guard = () => {
    if (transport !== state.transport || state.page !== "diagnostics" || toolOperationBusy() || !profileCycleAvailable())
      throw new Error("The keyboard or diagnostics view changed.");
  };
  try {
    const r = await window.AE64GamepadProtocol.readAdcPipeline(transport, guard);
    guard();
    const rows = [
      ["ADC helper invocations", r.helperInvocations],
      ["Completed filter publications", r.filterPublications],
      ["Primary scanner invocations", r.scannerInvocations],
      ["Completed software traversals", r.completedTraversals],
      ["Scan calls overlapping publication", r.publicationOverlaps],
      ["Verified fresh physical matrices", r.freshAcquisitions],
      ["Machine timer ticks", r.machineTimer],
    ];
    panel.innerHTML = rows.map(([label, value]) =>
      `<div><dt>${label}</dt><dd>${value === null ? "Unavailable" : value.toLocaleString()}</dd></div>`).join("");
    panel.hidden = false;
    status.textContent = "";
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
}

function endgameSnapshotAvailable(version) {
  if (recoveryAvailable()) return state.hardware.recovery?.active === 2;
  if (MANAGED_USB_FIRMWARE.has(version))
    return state.hardware.powerOnSafeMode?.safe === false;
  return ["0.17.0.7", "0.17.0.8", "0.17.0.12"].includes(version);
}
function ep2TracePanel(version) {
  if (!EP2_DIAGNOSTIC_FIRMWARE.has(version)) return "";
  const managed = endgameSnapshotAvailable(version);
  const description = EP2_RETIREMENT_FIRMWARE.has(version)
    ? "Export successful EP2 retirements, initial keyboard synchronization, and the raw state of the first failure."
    : "The firmware freezes the first failure. Export its raw controller and descriptor state for analysis.";
  return `<section class="panel" aria-labelledby="ep2TraceTitle">
    <div class="panel-head"><h2 id="ep2TraceTitle">EP2 completion capture</h2></div>
    <p>${managed ? description : "Reconnect without holding Esc or Space to capture Endgame USB."}</p>
    <button class="button ghost" id="exportEp2Trace" type="button" ${managed ? "" : "disabled"}>Export EP2 capture</button>
    <p class="diagnostics-feedback" id="ep2TraceStatus" role="status"></p>
  </section>`;
}
async function exportEp2Trace() {
  const button = document.querySelector("#exportEp2Trace"), status = document.querySelector("#ep2TraceStatus");
  const version = state.hardware.info?.customFirmware, transport = state.transport;
  const guard = () => {
    if (!connected() || transport !== state.transport || state.page !== "diagnostics" ||
        toolOperationBusy() || !EP2_DIAGNOSTIC_FIRMWARE.has(version) || !endgameSnapshotAvailable(version))
      throw new Error("The keyboard or diagnostics view changed.");
  };
  if (!button || button.disabled) return;
  button.disabled = true;
  status.textContent = "Reading EP2 capture…";
  try {
    guard();
    const api = window.AE64GamepadProtocol;
    const trace = await api.readEp2Trace(transport, guard);
    const counters = await api.readKeyboardTransport(transport, guard);
    guard();
    downloadJson("ae64-ep2-completion.json", { format: "ae64-ep2-completion", version: 1,
      exportedAt: new Date().toISOString(), firmware: version, boot: state.hardware.powerOnSafeMode, trace, counters });
    const failure = trace.state === "frozen"
      ? trace.failedPredicates.join(", ") || "Capture saved with no named completion predicate."
      : "No frozen failure yet.";
    status.textContent = trace.success
      ? `Recorded ${trace.success.count} successful EP2 retirements. Initial synchronization ${trace.success.initialSyncCompleted ? "completed" : "pending"}. ${failure}`
      : failure;
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
}

function endgameDiagnosticPanel(version) {
  if (version !== "0.17.0.0" && !endgameSnapshotAvailable(version)) return "";
  const heading = version === "0.17.0.12" ? "Machine timer" : "Keyboard transport";
  return `<section class="panel" aria-labelledby="endgameDiagnosticTitle">
    <div class="panel-head"><h2 id="endgameDiagnosticTitle">${heading}</h2></div>
    ${version === "0.17.0.0" ? "<p>Managed transport counters are available in the USB comparison firmware.</p>" :
      `<button class="button ghost" id="readEndgameDiagnostic" type="button">Read snapshot</button>
       <p class="diagnostics-feedback" id="endgameDiagnosticStatus" role="status"></p>
       <dl class="diagnostics-facts" id="endgameDiagnosticSnapshot" hidden></dl>`}
  </section>`;
}
async function readEndgameDiagnostic() {
  const button = document.querySelector("#readEndgameDiagnostic");
  const panel = document.querySelector("#endgameDiagnosticSnapshot");
  const status = document.querySelector("#endgameDiagnosticStatus");
  if (!button || button.disabled || !connected() || toolOperationBusy()) return;
  const version = state.hardware.info?.customFirmware, transport = state.transport;
  if (!endgameSnapshotAvailable(version)) return;
  const guard = () => {
    if (transport !== state.transport || !connected() || state.page !== "diagnostics" || toolOperationBusy())
      throw new Error("The keyboard or diagnostics view changed.");
  };
  button.disabled = true;
  panel.hidden = true;
  status.textContent = "Reading keyboard…";
  try {
    const api = window.AE64GamepadProtocol;
    const rows = [];
    if (version !== "0.17.0.12") {
      const result = await api.readKeyboardTransport(transport, guard);
      const metrics = { depth: "queued", peak: "queue high-water",
        queueFull: "queue full", attempts: "submission attempts", accepted: "controller acceptances",
        rejected: "submission rejections", completed: "controller completions", errors: "transfer errors",
        stale: "stale completions", timeouts: "timeouts", flushes: "flushes", recoveries: "recoveries",
        quarantined: "quarantined", reconcile: "reconciliation pending", owned: "endpoint owned", recovering: "recovering" };
      for (const [label, endpoint] of [["Boot", result.boot], ["Shared EP2", result.ep2]])
        for (const [key, name] of Object.entries(metrics))
          rows.push([`${label} ${name}`, typeof endpoint[key] === "boolean" ? (endpoint[key] ? "Yes" : "No") : endpoint[key]]);
      rows.push(["Auxiliary queue rejections", result.auxiliaryFull],
        ["Auxiliary deliveries with unknown outcome", result.auxiliaryUncertain]);
    } else {
      const result = await api.readStageTiming(transport, guard);
      rows.push(["Empty bracket (ticks)", result.bracket]);
      for (const { name, value } of result.stages)
        rows.push([name, value ? `${value.samples} samples · last ${value.last} ticks · max ${value.max} ticks` : null]);
    }
    guard();
    panel.innerHTML = rows.map(([label, value]) =>
      `<div><dt>${label}</dt><dd>${value === null ? "Unavailable" : value.toLocaleString()}</dd></div>`).join("");
    panel.hidden = false;
    status.textContent = "";
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
}

function diagnosticsDevicePanel(live, info, protocol) {
  const firmware = info.firmwareDisplay || info.firmware || (live ? "Firmware version unavailable" : "Connect to read firmware");
  const facts = [
    ["Serial number", info.serial],
    ["Board ID", live ? info.boardIdHex : "0030000A (expected)"],
    ["USB VID / PID", "1CA6:300A"],
    ["Protocol", protocol ? [protocol.main, protocol.sub].join(".") : null],
    ["Rapid Trigger precision", live ? `${Number(state.hardware.precision || 0.001).toFixed(3)} mm` : null],
  ];
  return `<section class="panel diagnostics-device" aria-labelledby="diagnosticsDeviceTitle">
    <div class="panel-head">
      <h2 id="diagnosticsDeviceTitle">Device identity</h2>
      <span class="diagnostics-badge" data-state="${live ? "live" : "idle"}">${live ? "Connected" : "Offline"}</span>
    </div>
    <div class="diagnostics-device-build"><span>Firmware</span><strong>${esc(firmware)}</strong></div>
    <dl class="diagnostics-facts">
      ${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value || "—")}</dd></div>`).join("")}
    </dl>
    <div class="apply-row diagnostics-actions">
      <button class="button ghost" type="button" id="readLayoutStyle"${live ? "" : " disabled"}>Read layout metadata</button>
      <button class="button ghost" type="button" id="exportLog">Export session log</button>
    </div>
  </section>`;
}

function runtimeDiagnosticsPanel(live, supported) {
  const feedback = supported ? "" : live ?
    "This firmware does not expose runtime diagnostics." : "Connect a compatible keyboard to read a runtime snapshot.";
  return `<section class="panel" aria-labelledby="runtimeDiagnosticsTitle">
    <div class="panel-head"><div>
      <h2 id="runtimeDiagnosticsTitle">Runtime diagnostics</h2>
      <p>Report queues, watchdogs, timing, and memory.</p>
    </div></div>
    <div class="apply-row diagnostics-actions">
      <button class="button ghost" id="readRuntimeDiagnostics" type="button"${supported ? "" : " disabled"}>Read runtime diagnostics</button>
    </div>
    <p class="diagnostics-feedback" id="runtimeDiagnosticsStatus" role="status"${feedback ? "" : " hidden"}>${feedback}</p>
    <div class="diagnostics-snapshot" id="runtimeDiagnostics" hidden></div>
  </section>`;
}

function diagnosticsReferencePanel(features) {
  const capabilities = [
    ["Mechanical", "mechanical"], ["Magnetic", "magnetic"], ["Optical", "optical"],
    ["Inductive", "inductive"], ["3D magnetic", "magnetic3D"], ["USB", "usb"],
    ["2.4 GHz wireless", "wireless24"], ["Bluetooth", "bluetooth"], ["USB 3", "usb3"],
    ["RGB", "rgb"], ["Knob", "knob"], ["Small screen", "smallScreen"], ["Full screen", "fullScreen"],
    ["Haptics", "haptic"], ["Voice playback", "voicePlayback"], ["Voice recognition", "voiceRecognition"],
    ["Gamepad", "gamepad"], ["Dot matrix", "dotMatrix"],
  ];
  const flags = { ...features?.axis, ...features?.connection, ...features?.basic, ...features?.extended };
  const reported = capabilities.map(([label, key]) => {
    const flag = flags[key];
    const value = flag === true ? "Reported" : flag === false ? "Not reported" : "Unknown";
    return `<div><dt>${label}</dt><dd${flag === true ? ' class="diagnostics-reported"' : ""}>${value}</dd></div>`;
  }).join("");
  const commands = ["Device identity", "Profiles", "System settings", "Four key layers", "Hall performance",
    "Raw axis data", "Base RGB", "Custom RGB", "Advanced key reads", "Macro read/write", "Calibration", "Read-back verify"];
  const logData = { layoutStyle: state.hardware.layoutStyle, recent: state.hardware.logs.slice(0, 12) };
  return `<section class="panel diagnostics-reference" aria-labelledby="diagnosticsReferenceTitle">
    <div class="panel-head"><h2 id="diagnosticsReferenceTitle">Firmware reference</h2></div>
    <details class="diagnostics-disclosure">
      <summary data-keyboard-input="allow">Reported capabilities</summary>
      <dl class="diagnostics-capabilities">${reported}</dl>
    </details>
    <details class="diagnostics-disclosure">
      <summary data-keyboard-input="allow">Supported protocol commands</summary>
      <ul class="diagnostics-protocol">${commands.map((label) => `<li>${label}</li>`).join("")}</ul>
    </details>
    <details class="diagnostics-disclosure">
      <summary data-keyboard-input="allow">Layout metadata and recent log</summary>
      <pre class="raw-output" tabindex="0" data-keyboard-input="allow" aria-label="Layout metadata and recent log">${esc(JSON.stringify(logData, null, 2))}</pre>
    </details>
  </section>`;
}

async function readStorageStatus() {
  const connection = state.transport, status = document.querySelector("#storageStatus");
  const button = document.querySelector("#readStorageStatus");
  if (state.page !== "diagnostics" || !status || !button || button.disabled || !connection?.connected ||
      !state.hardware.info?.customFirmware || toolOperationBusy()) return;
  button.disabled = true;
  status.hidden = false;
  status.textContent = "Reading transactional storage status…";
  const isCurrent = () => state.page === "diagnostics" && state.transport === connection && document.querySelector("#storageStatus") === status;
  try {
    const result = await window.AE64GamepadProtocol.readStorageStatus(connection);
    if (isCurrent()) status.textContent = result
      ? "Transactional storage is disabled. This keyboard uses its existing profile storage."
      : "This firmware does not report transactional storage status.";
  } catch (error) {
    if (isCurrent()) status.textContent = `Storage status unavailable. ${error.message}`;
  } finally {
    button.disabled = false;
  }
}
