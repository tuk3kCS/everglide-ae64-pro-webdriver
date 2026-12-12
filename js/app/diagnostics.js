"use strict";

function diagnosticsPage() {
  const live = connected();
  const info = live ? state.hardware.info || {} : {};
  const protocol = live ? state.hardware.protocol : null;
  const supportsRuntime = Boolean(info.customFirmware || info.basePerformanceFirmware);
  return `<div class="diagnostics-page">
    <div class="diagnostics-overview">
      ${scanRatePanel()}
      ${diagnosticsDevicePanel(live, info, protocol)}
    </div>
    <div class="diagnostics-tools">
      ${runtimeDiagnosticsPanel(live, supportsRuntime)}
      ${PROFILE_CYCLE_FIRMWARE.has(info.customFirmware) ? adcPipelinePanel() : ""}
      ${endgameDiagnosticPanel(info.customFirmware)}
      ${flashInventoryPanel(Boolean(info.customFirmware))}
    </div>
    ${diagnosticsReferencePanel(live ? state.hardware.feature : null)}
  </div>`;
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

function endgameDiagnosticPanel(version) {
  if (!["0.17.0.0", "0.17.0.7", "0.17.0.8", "0.17.0.12"].includes(version)) return "";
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
  if (!["0.17.0.7", "0.17.0.8", "0.17.0.12"].includes(version)) return;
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
