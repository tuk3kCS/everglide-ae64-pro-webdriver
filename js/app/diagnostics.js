"use strict";

// Bit order matches the EP2 trace. The exported trace retains native labels.
const ep2FailureLabels = [
  "⟦protocol.NoDescriptorOwner⟧",
  "⟦protocol.InvalidOwnerPhase⟧",
  "⟦protocol.NextDtdMismatch⟧",
  "⟦protocol.BufferPointerMismatch⟧",
  "⟦protocol.LengthLowHalfwordMismatch⟧",
  "⟦protocol.LengthUpperHalfwordMismatch⟧",
  "⟦protocol.ActiveToken⟧",
  "⟦protocol.GenerationMismatch⟧",
  "⟦protocol.CompletionDuringRecovery⟧",
  "⟦protocol.DuplicateCompletion⟧",
  "⟦protocol.QueueCommitFailed⟧",
  "⟦protocol.TransferTokenError⟧",
  "⟦protocol.NonzeroResidual⟧",
  "⟦protocol.InvalidReportRing⟧",
  "⟦protocol.UnverifiedTerminalWriteback⟧",
  "⟦protocol.PendingWritebackDeadlineExpired⟧",
];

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
      ${developmentDiagnosticsAvailable(info) ? developmentDiagnostics() : ""}
      ${live && powerOnSafeModeAvailable(info) ? powerOnSafeModePanel() : ""}
      ${runtimeDiagnosticsPanel(live, supportsRuntime)}
      ${PROFILE_CYCLE_FIRMWARE.has(info.customFirmware) ? adcPipelinePanel() : ""}
      ${endgameDiagnosticPanel(info.customFirmware)}
      ${ep2TracePanel(info.customFirmware)}
      ${flashInventoryPanel(Boolean(info.customFirmware))}
    </div>
    <div class="panel inspector-address">⟦hardwareAddress⟧ · <b>${esc(selectedKey().n)}</b> · ${position(selectedKey()).row}:${position(selectedKey()).col}</div>
    ${diagnosticsReferencePanel(live ? state.hardware.feature : null)}
  </div>`;
}

function bindDiagnostics() {
  bindFlashInventory();
  bindDevelopmentDiagnostics();
  document.querySelector("#readStorageStatus")?.addEventListener("click", readStorageStatus);
  document.querySelector("#readRuntimeDiagnostics")?.addEventListener("click", readRuntimeDiagnostics);
  document.querySelector("#readAdcPipeline")?.addEventListener("click", readAdcPipeline);
  document.querySelector("#exportSafeModeCapture")?.addEventListener("click", exportSafeModeCapture);
  document.querySelector("#exportEp2Trace")?.addEventListener("click", exportEp2Trace);
  document.querySelector("#readEndgameDiagnostic")?.addEventListener("click", readEndgameDiagnostic);
  document.querySelector("#readLayoutStyle")?.addEventListener("click", readLayoutStyle);
  document.querySelector("#exportLog")?.addEventListener("click", exportLog);
}

function powerOnSafeModeSummary(boot, managed = false) {
  if (!boot) return "⟦diagnostics.PowerOnSafeModeStatusUnavailable⟧";
  if (boot.reason === "indeterminate") return boot.safe
    ? "⟦diagnostics.NativeUsbFallbackPowerOnDetectionIndeterminate⟧" : "⟦diagnostics.PowerOnDetectionIndeterminate⟧";
  if (boot.safe) return "⟦diagnostics.SafeModeFactoryUsb⟧";
  return managed ? "⟦diagnostics.NormalStartupEndgameUsb⟧" : "⟦diagnostics.NormalStartupFactoryUsb⟧";
}
function powerOnSafeModePanel() {
  const boot = state.hardware.powerOnSafeMode, capture = state.hardware.powerOnSafeModeCapture;
  const fixedPair = POWER_ON_FIXED_PAIR_FIRMWARE.has(state.hardware.info?.customFirmware);
  const version = state.hardware.info?.customFirmware;
  const managed = recoveryAvailable() ? state.hardware.recovery?.active === 2 : MANAGED_USB_FIRMWARE.has(version);
  const reason = {
    "assigned-key": "⟦diagnostics.AssignedRecoveryKeyDetectedAtPowerOn⟧",
    "esc-space": "⟦diagnostics.EscSpaceDetectedAtPowerOn⟧",
    indeterminate: boot?.safe ? "⟦diagnostics.TheStartupReadingsCouldNotConfirmBothKeys⟧" : fixedPair
      ? `⟦diagnostics.TheStartupReadingsDidNotQualifyTheChord¦${managed ? "⟦diagnostics.EndgameUsb⟧" : "⟦diagnostics.ItsNormalUsbConfiguration⟧"}⟧`
      : "⟦diagnostics.TheDetectorCouldNotVerifyTheStartupKey⟧",
    normal: boot?.safe ? "⟦diagnostics.BothKeysWereReleasedFactoryUsbIsActive⟧" : "⟦diagnostics.NoRecoveryTriggerWasDetectedTheKeyboardIs⟧",
  }[boot?.reason] || "⟦diagnostics.ReconnectTheKeyboardToReadItsStartupStatus⟧";
  const location = [
    boot?.profile == null ? "" : `⟦profileNumber¦${boot.profile + 1}⟧`,
    boot?.bank == null ? "" : ["Windows", "macOS"][boot.bank],
    boot?.ordinal == null ? "" : `⟦diagnostics.PhysicalKey¦${boot.ordinal}⟧`,
  ].filter(Boolean).join(" · ");
  const captureFacts = capture ? [
    ["⟦diagnostics.FreshAcquisitionCycles⟧", capture.cycles],
    ["⟦diagnostics.AdcAcquisitionConfiguration⟧", capture.adcConfigurationValid ? "⟦diagnostics.Valid⟧" : "⟦diagnostics.Unverified⟧"],
    ["⟦diagnostics.EscSpaceSamples⟧", capture.fixedComplete ? "⟦diagnostics.Complete⟧" : "⟦diagnostics.Incomplete⟧"],
    ...(fixedPair ? [] : [["⟦diagnostics.AssignedKeySamples⟧", capture.records[2]?.slot == null ? "⟦diagnostics.NoKeyAtStartup⟧" : capture.assignedComplete ? "⟦diagnostics.Complete⟧" : "⟦diagnostics.Incomplete⟧"]]),
    ["⟦diagnostics.AdcAcquisition⟧", capture.adcFault ? "⟦diagnostics.Fault⟧" : capture.timeout ? "⟦diagnostics.TimedOut⟧" : capture.complete ? "⟦diagnostics.Complete⟧" : "⟦diagnostics.Incomplete⟧"],
    ...capture.records.slice(0, fixedPair ? 2 : 3).map(({ key, slot, min, max }, index) => {
      const complete = index === 2 ? capture.assignedComplete : capture.fixedComplete;
      return [index === 2 ? "⟦protocol.AssignedKey⟧" : key, min === null ? "⟦diagnostics.RangeUnavailable⟧" : `⟦diagnostics.RawSlot¦${min}¦${max}¦${slot}¦${complete ? "" : "⟦diagnostics.Partial⟧"}⟧`];
    }),
  ] : [];
  return `<section class="panel" aria-labelledby="powerOnSafeModeTitle">
    <div class="panel-head"><div>
      <h2 id="powerOnSafeModeTitle">${recoveryAvailable() ? "⟦diagnostics.PowerOnCapture⟧" : powerOnSafeModeSummary(boot, managed)}</h2>
      <p>${recoveryAvailable() ? recoveryReason(state.hardware.recovery) : reason}</p>
    </div></div>
    ${location ? `<p>${location}</p>` : ""}
    ${fixedPair && !boot?.safe ? "<p>⟦diagnostics.ToRequestSafeModeHoldEscAndSpace⟧</p>" : ""}
    ${boot?.safe && !recoveryAvailable() ? `<p>⟦diagnostics.XboxIsHiddenForThisPowerCycleUse¦${boot.reason === "indeterminate"
      ? "⟦diagnostics.EndgameUsbRequiresValidReleasedReadingsFromBoth⟧"
      : "⟦diagnostics.ToReturnToNormalDisconnectAndReconnectUsb⟧"}⟧</p>` : ""}
    ${qolAvailable() && !recoveryAvailable() ? safeModeControls() : ""}
    ${capture ? `<dl class="diagnostics-facts">${captureFacts.map(([label, value]) =>
      `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>
      <div class="apply-row diagnostics-actions"><button class="button ghost" id="exportSafeModeCapture" type="button">⟦diagnostics.ExportStartupCapture⟧</button></div>`
      : "<p>⟦diagnostics.StartupAcquisitionSnapshotUnavailable⟧</p>"}
  </section>`;
}

function safeModeControls() {
  return `<form class="qol-safe-controls" data-qol="safe" data-keyboard-input="allow">
    <div class="diagnostics-facts qol-raw-readings">
      <div><strong>⟦diagnostics.EscRaw⟧</strong><output data-qol-raw="esc">—</output></div>
      <div><strong>⟦diagnostics.SpaceRaw⟧</strong><output data-qol-raw="space">—</output></div>
    </div>
    <p>⟦diagnostics.CheckEachKeyFullyPressedAndFullyReleased⟧</p>
    <div class="qol-thresholds">
      <label class="field"><span>⟦diagnostics.PressedWhenRaw⟧</span><input name="pressedMax" type="number" min="1" max="65533" required disabled></label>
      <label class="field"><span>⟦diagnostics.ReleasedWhenRaw⟧</span><input name="releasedMin" type="number" min="2" max="65534" required disabled></label>
    </div>
    <div class="apply-row"><button class="button primary" type="submit" disabled>⟦diagnostics.SaveThresholds⟧</button></div>
    <p class="diagnostics-feedback" data-qol-status role="status"></p>
  </form>`;
}

function mouseSpeedControls() {
  return `<form class="qol-mouse-controls" data-qol="mouse" data-keyboard-input="allow">
    <div><label for="mouseMovementSpeed">⟦diagnostics.MouseMovementSpeed⟧</label>
      <output data-qol-speed for="mouseMovementSpeed">⟦diagnostics.CountsS⟧</output>
      <input id="mouseMovementSpeed" name="mouseSpeed" type="range" min="50" max="3000" value="500" disabled>
    </div>
    <button class="button ghost" type="submit" disabled>⟦diagnostics.SaveSpeed⟧</button>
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
  const beforeSend = () => { if (!current()) throw new Error("⟦diagnostics.TheKeyboardOrPageChanged⟧"); };
  const showSpeed = () => { form.querySelector("[data-qol-speed]").textContent = `⟦diagnostics.CountsS2¦${fields[0].value}⟧`; };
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
      status.textContent = "⟦diagnostics.ThePressedMaximumMustBeLowerThanThe⟧";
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
        status.textContent = safe ? "⟦diagnostics.SavedOnTheKeyboardTestByReconnectingWhile⟧" : "⟦diagnostics.SavedOnTheKeyboard⟧";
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

const keyCaptures = new WeakMap();
const keySampleLimits = "⟦diagnostics.TheCpuReadsThisSnapshotWithInterruptsMasked⟧";
const diagnosticStages = ["⟦diagnostics.ScanInterval⟧", "⟦diagnostics.NativeScanner⟧", "⟦diagnostics.ReportComposition⟧", "⟦diagnostics.Scheduling⟧", "⟦diagnostics.Dispatch⟧",
  "⟦diagnostics.Socdv2Builder⟧", "⟦diagnostics.OwnershipPolicy⟧", "⟦diagnostics.MainRgb⟧", "⟦diagnostics.SplitRgbEncoding⟧", "XInput", "⟦diagnostics.AdcHelper⟧"];

function developmentDiagnosticsAvailable(info) {
  return AE64Protocol.ENDGAME_013.timing.includes(info?.customFirmware) && window.AE64GamepadProtocol.supportsRecovery(info);
}

function developmentDiagnostics() {
  const selected = keyCaptures.get(state.transport)?.sample.id ?? keys.find(key => key.n === "I").id;
  return `<section class="panel" aria-labelledby="keySnapshotTitle">
    <div class="panel-head"><div><h2 id="keySnapshotTitle">⟦diagnostics.PhysicalKeySnapshot⟧</h2>
      <p>⟦diagnostics.BeforeSwitchingProfilesCaptureTheAffectedKeyWhile⟧</p></div></div>
    <label class="field"><span>⟦diagnostics.PhysicalKey2⟧</span>
      <select id="snapshotKey" data-keyboard-input="allow">${keys.map(key =>
        `<option value="${key.id}"${key.id === selected ? " selected" : ""}>${esc(key.n)} · #${key.id}</option>`).join("")}</select>
    </label>
    <div class="apply-row diagnostics-actions">
      <button class="button primary" type="button" id="readKeySnapshot">⟦diagnostics.CaptureOnce⟧</button>
      <button class="button ghost" type="button" id="exportKeySnapshot" disabled>⟦diagnostics.ExportJson⟧</button>
    </div>
    <p class="diagnostics-feedback" role="status" id="keySnapshotStatus"></p>
    <div class="diagnostics-snapshot" id="keySnapshotOutput"></div>
    <p class="form-hint">${keySampleLimits}</p>
  </section>
  <section class="panel" aria-labelledby="intervalTitle">
    <div class="panel-head"><div><h2 id="intervalTitle">⟦diagnostics.FirmwareTiming⟧</h2>
      <p>⟦diagnostics.CumulativeTimerSamplesSinceStartupStagesMayOverlap⟧</p></div></div>
    <label class="field"><span>⟦diagnostics.Measurement⟧</span>
      <select id="intervalStage" data-keyboard-input="allow">${diagnosticStages.map((label, i) =>
        `<option value="${i}">${label}</option>`).join("")}<option value="summary">⟦diagnostics.StageSummary⟧</option></select>
    </label>
    <div class="apply-row diagnostics-actions"><button class="button ghost" type="button" id="readIntervals">⟦diagnostics.ReadTiming⟧</button></div>
    <p class="diagnostics-feedback" role="status" id="intervalStatus"></p>
    <dl class="diagnostics-facts" id="intervalOutput"></dl>
    <p class="form-hint">⟦diagnostics.DurationsUseTheNominalMhzMachineTimerAnd⟧</p>
  </section>`;
}

function diagnosticFacts(rows) {
  return rows.map(([label, value]) =>
    `<div><dt>${esc(label)}</dt><dd>${esc(value ?? "⟦diagnostics.Unavailable⟧")}</dd></div>`).join("");
}

function keySnapshotHtml({ sample: s, key, capturedAt }) {
  const hex = (value, digits = 2) => "0x" + value.toString(16).padStart(digits, "0");
  const yes = value => value == null ? null : value ? "⟦diagnostics.Yes⟧" : "⟦diagnostics.No⟧";
  const mm = value => (value / 1000).toFixed(3) + " mm";
  const event = { 1: "⟦diagnostics.Press⟧", 2: "⟦diagnostics.Held⟧", 11: "⟦diagnostics.Release⟧" }[s.event] ?? "⟦diagnostics.Other⟧";
  const mode = ["Normal", "Continuous RT", "Interval RT"][s.mode] ?? "⟦diagnostics.Unknown⟧";
  const protocol = { 0: "⟦diagnostics.Boot⟧", 3: "NKRO" }[s.protocol] ?? "⟦diagnostics.Unknown⟧";
  const o = s.ownership;
  const groups = [
    ["⟦diagnostics.Sample⟧", [
      ["⟦diagnostics.KeyId⟧", `${key} · #${s.id}`], ["⟦diagnostics.ProfileLayer⟧", `${s.profile + 1} · ${s.layer}`],
      ["⟦diagnostics.MatrixRowColumn⟧", `${s.row} · ${s.col}`], ["⟦diagnostics.NativeScanCount⟧", s.scans], ["⟦diagnostics.Received⟧", capturedAt],
    ]],
    ["⟦diagnostics.SensorAndActuation⟧", [
      ["⟦diagnostics.RawAdcDma⟧", s.rawAdc], ["⟦diagnostics.AdcConsumedByScanner⟧", s.publishedAdc], ["⟦diagnostics.FilteredAdc⟧", s.filteredAdc],
      ["⟦diagnostics.Travel⟧", mm(s.travelUm)], ["⟦diagnostics.NormalPressRtFirstTouch⟧", `${mm(s.actuationUm)} · ${mm(s.releaseUm)}`],
      ["⟦diagnostics.Mode⟧", `${mode} (${s.mode})`], ["⟦diagnostics.RtPressRelease⟧", `${mm(s.rtPressUm)} · ${mm(s.rtReleaseUm)}`],
      ["⟦diagnostics.RtState⟧", s.rtState.join(" · ")],
    ]],
    ["⟦diagnostics.NativeStateAndActions⟧", [
      ["⟦diagnostics.PressedLatch⟧", hex(s.latch)], ["⟦diagnostics.Event⟧", `${event} (${hex(s.event)})`],
      ["⟦diagnostics.RecordFlags⟧", hex(s.recordFlags)], ["⟦diagnostics.Present⟧", yes(s.recordFlags & 1)], ["⟦diagnostics.Locked⟧", yes(s.recordFlags & 16)],
      ["⟦diagnostics.Pending⟧", yes(s.recordFlags & 128)], ["⟦diagnostics.AdvancedType⟧", s.advanced],
      ["⟦diagnostics.LayerActionBeforeFallback⟧", hex(s.configuredAction, 4)],
      ["⟦diagnostics.ResolvedActionBeforeArbitration⟧", hex(s.resolvedAction, 4)],
    ]],
    ["⟦diagnostics.Ownership⟧", [
      ["⟦diagnostics.Held⟧", yes(o.held)], ["⟦diagnostics.NativeSocd⟧", yes(o.nativeSocd)], ["⟦diagnostics.SocdPressed⟧", yes(o.socdPressed)],
      ["⟦diagnostics.SocdOutput⟧", yes(o.socdOutput)], ["⟦diagnostics.TripleOwner⟧", yes(o.tripleOwner)], ["⟦diagnostics.TripleOutput⟧", yes(o.tripleOutput)],
      ["⟦diagnostics.FnOrigin⟧", hex(s.fnOrigin)], ["⟦diagnostics.FnOriginKey⟧", yes(o.fnOriginKey)],
      ["⟦diagnostics.ControllerSuppression⟧", yes(o.controllerSuppression)], ["⟦diagnostics.KeyboardRearm⟧", yes(o.keyboardRearm)],
      ["⟦diagnostics.ProfileCycleHeld⟧", yes(o.cycleHeld)], ["⟦diagnostics.ProfileCycleReleased⟧", yes(o.cycleReleased)],
    ]],
    ["⟦diagnostics.KeyboardReport⟧", [
      ["USB", `${s.managed ? "⟦diagnostics.Managed⟧" : "⟦diagnostics.Factory⟧"} · ${protocol} (${s.protocol})`],
      ["⟦diagnostics.TotalLedgerEntries⟧", s.ledgerCount], ["⟦diagnostics.MatchingEntries⟧", s.matches],
      ["⟦diagnostics.FirstTwoMatchingUsages⟧", s.matches == null ? null : s.usages.map(value => hex(value)).join(", ") || "⟦diagnostics.None⟧"],
      ["⟦diagnostics.TargetUsageBeforeArbitration⟧", hex(s.targetUsage)], ["⟦diagnostics.TargetInComposedReport⟧", yes(s.reportPresent)],
    ]],
  ];
  return groups.map(([label, rows]) => `<div><h3>${label}</h3><dl class="diagnostics-facts">${diagnosticFacts(rows)}</dl></div>`).join("");
}

async function readDevelopmentSnapshot(button, select, status, read, show) {
  if (button.disabled) return;
  const { transport } = state, info = state.hardware.info;
  const guard = () => {
    const context = scanRateContext();
    if (!button.isConnected || !context.visible || context.blocked || !context.transport ||
        context.transport !== transport || state.hardware.info !== info || !developmentDiagnosticsAvailable(info))
      throw new Error("⟦diagnostics.TheKeyboardIsBusyOrTheDiagnosticsView⟧");
  };
  button.disabled = select.disabled = true;
  status.textContent = "⟦diagnostics.ReadingKeyboard⟧";
  try {
    guard();
    const result = await read(transport, guard);
    guard();
    show(result);
    status.textContent = "";
  } catch (error) {
    status.textContent = `⟦diagnostics.ReadFailed¦${error.message}⟧`;
  } finally {
    button.disabled = select.disabled = false;
  }
}

function bindDevelopmentDiagnostics() {
  if (!connected() || !developmentDiagnosticsAvailable(state.hardware.info)) return;
  const transport = state.transport, api = window.AE64GamepadProtocol;
  const key = document.querySelector("#snapshotKey"), capture = document.querySelector("#readKeySnapshot");
  const save = document.querySelector("#exportKeySnapshot"), status = document.querySelector("#keySnapshotStatus");
  const showKey = record => {
    document.querySelector("#keySnapshotOutput").innerHTML = keySnapshotHtml(record);
    save.disabled = false;
  };
  if (keyCaptures.has(transport)) showKey(keyCaptures.get(transport));
  capture.addEventListener("click", () => readDevelopmentSnapshot(capture, key, status,
    (t, guard) => api.readKeySnapshot(t, Number(key.value), guard), sample => {
      const record = { format: "ae64-key-snapshot", version: 1, firmware: state.hardware.info.customFirmware,
        capturedAt: new Date().toISOString(), key: keys[sample.id].n, limits: typeof AE64Locale !== "undefined" ? AE64Locale.resolve(keySampleLimits) : keySampleLimits, sample };
      keyCaptures.set(transport, record);
      showKey(record);
    }));
  save.addEventListener("click", () => {
    const record = keyCaptures.get(transport);
    if (record) downloadJson(`ae64-key-${record.sample.id}-profile-${record.sample.profile + 1}-${record.sample.scans}.json`, record);
  });

  const stage = document.querySelector("#intervalStage"), read = document.querySelector("#readIntervals");
  const output = document.querySelector("#intervalOutput"), feedback = document.querySelector("#intervalStatus");
  stage.addEventListener("change", () => { output.textContent = feedback.textContent = ""; });
  read.addEventListener("click", () => {
    output.textContent = "";
    const summary = stage.value === "summary";
    return readDevelopmentSnapshot(read, stage, feedback,
      (t, guard) => summary ? api.readStageTiming(t, guard) : api.readScanIntervals(t, guard, Number(stage.value)), result => {
        const ticks = value => `⟦diagnostics.TicksS¦${value}¦${(value / 24).toFixed(2)}⟧`;
        const rows = summary ? [["⟦diagnostics.EmptyBracketTicks⟧", result.bracket],
          ...result.stages.map(({ name, value }) => [name, value && `⟦diagnostics.SamplesLastTicksMaxTicks¦${value.samples}¦${value.last}¦${value.max}⟧`])]
          : [["⟦diagnostics.Samples⟧", result.count], ["⟦diagnostics.TimerOverhead⟧", ticks(result.overhead)]];
        if (!summary && result.count) rows.push(["⟦diagnostics.Last⟧", ticks(result.last)], ["⟦diagnostics.Minimum⟧", ticks(result.min)],
          ["⟦diagnostics.Maximum⟧", ticks(result.max)], ["⟦diagnostics.Range⟧", ticks(result.max - result.min)],
          ["⟦diagnostics.Mean⟧", `${(Number(result.total) / result.count / 24).toFixed(2)} µs`], ["⟦diagnostics.TotalTicks⟧", result.total.toString()]);
        output.innerHTML = diagnosticFacts(rows);
      });
  });
}

function adcPipelinePanel() {
  return `<section class="panel" aria-labelledby="adcPipelineTitle">
    <div class="panel-head"><h2 id="adcPipelineTitle">⟦diagnostics.AdcAndScannerCounters⟧</h2></div>
    <button class="button ghost" id="readAdcPipeline" type="button">⟦diagnostics.ReadSnapshot⟧</button>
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
  status.textContent = "⟦diagnostics.ReadingKeyboard⟧";
  const guard = () => {
    if (transport !== state.transport || state.page !== "diagnostics" || toolOperationBusy() || !profileCycleAvailable())
      throw new Error("⟦diagnostics.TheKeyboardOrDiagnosticsViewChanged⟧");
  };
  try {
    const r = await window.AE64GamepadProtocol.readAdcPipeline(transport, guard);
    guard();
    const rows = [
      ["⟦diagnostics.AdcHelperInvocations⟧", r.helperInvocations],
      ["⟦diagnostics.CompletedFilterPublications⟧", r.filterPublications],
      ["⟦diagnostics.PrimaryScannerInvocations⟧", r.scannerInvocations],
      ["⟦diagnostics.CompletedSoftwareTraversals⟧", r.completedTraversals],
      ["⟦diagnostics.ScanCallsOverlappingPublication⟧", r.publicationOverlaps],
      ["⟦diagnostics.VerifiedFreshPhysicalMatrices⟧", r.freshAcquisitions],
      ["⟦diagnostics.MachineTimerTicks⟧", r.machineTimer],
    ];
    panel.innerHTML = rows.map(([label, value]) =>
      `<div><dt>${label}</dt><dd>${value === null ? "⟦diagnostics.Unavailable⟧" : value.toLocaleString()}</dd></div>`).join("");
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
    ? "⟦diagnostics.ExportSuccessfulEp2RetirementsInitialKeyboardSynchronizationAnd⟧"
    : "⟦diagnostics.TheFirmwareFreezesTheFirstFailureExportIts⟧";
  return `<section class="panel" aria-labelledby="ep2TraceTitle">
    <div class="panel-head"><h2 id="ep2TraceTitle">⟦diagnostics.Ep2CompletionCapture⟧</h2></div>
    <p>${managed ? description : "⟦diagnostics.ReconnectWithoutHoldingEscOrSpaceToCapture⟧"}</p>
    <button class="button ghost" id="exportEp2Trace" type="button" ${managed ? "" : "disabled"}>⟦diagnostics.ExportEp2Capture⟧</button>
    <p class="diagnostics-feedback" id="ep2TraceStatus" role="status"></p>
  </section>`;
}
async function exportEp2Trace() {
  const button = document.querySelector("#exportEp2Trace"), status = document.querySelector("#ep2TraceStatus");
  const version = state.hardware.info?.customFirmware, transport = state.transport;
  const guard = () => {
    if (!connected() || transport !== state.transport || state.page !== "diagnostics" ||
        toolOperationBusy() || !EP2_DIAGNOSTIC_FIRMWARE.has(version) || !endgameSnapshotAvailable(version))
      throw new Error("⟦diagnostics.TheKeyboardOrDiagnosticsViewChanged⟧");
  };
  if (!button || button.disabled) return;
  button.disabled = true;
  status.textContent = "⟦diagnostics.ReadingEp2Capture⟧";
  try {
    guard();
    const api = window.AE64GamepadProtocol;
    const trace = await api.readEp2Trace(transport, guard);
    const counters = await api.readKeyboardTransport(transport, guard);
    guard();
    downloadJson("ae64-ep2-completion.json", { format: "ae64-ep2-completion", version: 1,
      exportedAt: new Date().toISOString(), firmware: version, boot: state.hardware.powerOnSafeMode, trace, counters });
    const failure = trace.state === "frozen"
      ? ep2FailureLabels.filter((_, bit) => trace.mask & (1 << bit)).join(", ") || "⟦diagnostics.CaptureSavedWithNoNamedCompletionPredicate⟧"
      : "⟦diagnostics.NoFrozenFailureYet⟧";
    status.textContent = trace.success
      ? `⟦diagnostics.RecordedSuccessfulEp2RetirementsInitialSynchronization¦${trace.success.count}¦${trace.success.initialSyncCompleted ? "⟦status.completed⟧" : "⟦status.pending⟧"}¦${failure}⟧`
      : failure;
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
}

function endgameDiagnosticPanel(version) {
  if (version !== "0.17.0.0" && !endgameSnapshotAvailable(version)) return "";
  const heading = version === "0.17.0.12" ? "⟦diagnostics.MachineTimer⟧" : "⟦diagnostics.KeyboardTransport⟧";
  return `<section class="panel" aria-labelledby="endgameDiagnosticTitle">
    <div class="panel-head"><h2 id="endgameDiagnosticTitle">${heading}</h2></div>
    ${version === "0.17.0.0" ? "<p>⟦diagnostics.ManagedTransportCountersAreAvailableInTheUsb⟧</p>" :
      `<button class="button ghost" id="readEndgameDiagnostic" type="button">⟦diagnostics.ReadSnapshot⟧</button>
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
      throw new Error("⟦diagnostics.TheKeyboardOrDiagnosticsViewChanged⟧");
  };
  button.disabled = true;
  panel.hidden = true;
  status.textContent = "⟦diagnostics.ReadingKeyboard⟧";
  try {
    const api = window.AE64GamepadProtocol;
    const rows = [];
    if (version !== "0.17.0.12") {
      const result = await api.readKeyboardTransport(transport, guard);
      const metrics = { depth: "⟦metric.depth⟧", peak: "⟦metric.peak⟧",
        queueFull: "⟦metric.queueFull⟧", attempts: "⟦metric.attempts⟧", accepted: "⟦metric.accepted⟧",
        rejected: "⟦metric.rejected⟧", completed: "⟦metric.completed⟧", errors: "⟦metric.errors⟧",
        stale: "⟦metric.stale⟧", timeouts: "⟦metric.timeouts⟧", flushes: "⟦metric.flushes⟧", recoveries: "⟦metric.recoveries⟧",
        quarantined: "⟦metric.quarantined⟧", reconcile: "⟦metric.reconcile⟧", owned: "⟦metric.owned⟧", recovering: "⟦metric.recovering⟧" };
      for (const [label, endpoint] of [["Boot", result.boot], ["Shared EP2", result.ep2]])
        for (const [key, name] of Object.entries(metrics))
          rows.push([`${label} ${name}`, typeof endpoint[key] === "boolean" ? (endpoint[key] ? "⟦diagnostics.Yes⟧" : "⟦diagnostics.No⟧") : endpoint[key]]);
      rows.push(["⟦diagnostics.AuxiliaryQueueRejections⟧", result.auxiliaryFull],
        ["⟦diagnostics.AuxiliaryDeliveriesWithUnknownOutcome⟧", result.auxiliaryUncertain]);
    } else {
      const result = await api.readStageTiming(transport, guard);
      rows.push(["⟦diagnostics.EmptyBracketTicks⟧", result.bracket]);
      for (const { name, value } of result.stages)
        rows.push([name, value ? `⟦diagnostics.SamplesLastTicksMaxTicks¦${value.samples}¦${value.last}¦${value.max}⟧` : null]);
    }
    guard();
    panel.innerHTML = rows.map(([label, value]) =>
      `<div><dt>${label}</dt><dd>${value === null ? "⟦diagnostics.Unavailable⟧" : value.toLocaleString()}</dd></div>`).join("");
    panel.hidden = false;
    status.textContent = "";
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
}

function diagnosticsDevicePanel(live, info, protocol) {
  const firmware = info.firmwareDisplay || info.firmware || (live ? "⟦diagnostics.FirmwareVersionUnavailable⟧" : "⟦diagnostics.ConnectToReadFirmware⟧");
  const facts = [
    ["⟦diagnostics.SerialNumber⟧", info.serial],
    ["⟦boardId⟧", live ? info.boardIdHex : "⟦diagnostics.AExpected⟧"],
    ["⟦diagnostics.UsbVidPid⟧", "1CA6:300A"],
    ["⟦navProtocol⟧", protocol ? [protocol.main, protocol.sub].join(".") : null],
    ["⟦diagnostics.RapidTriggerPrecision⟧", live ? `⟦diagnostics.Mm¦${Number(state.hardware.precision || 0.001).toFixed(3)}⟧` : null],
  ];
  return `<section class="panel diagnostics-device" aria-labelledby="diagnosticsDeviceTitle">
    <div class="panel-head">
      <h2 id="diagnosticsDeviceTitle">⟦deviceIdentity⟧</h2>
      <span class="diagnostics-badge" data-state="${live ? "live" : "idle"}">${live ? "⟦connected⟧" : "⟦offline⟧"}</span>
    </div>
    <div class="diagnostics-device-build"><span>⟦firmware⟧</span><strong>${esc(firmware)}</strong></div>
    <dl class="diagnostics-facts">
      ${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value || "—")}</dd></div>`).join("")}
    </dl>
    <div class="apply-row diagnostics-actions">
      <button class="button ghost" type="button" id="readLayoutStyle"${live ? "" : " disabled"}>⟦readLayoutMetadata⟧</button>
      <button class="button ghost" type="button" id="exportLog">⟦exportSessionLog⟧</button>
    </div>
  </section>`;
}

function runtimeDiagnosticsPanel(live, supported) {
  const feedback = supported ? "" : live ?
    "⟦diagnostics.ThisFirmwareDoesNotExposeRuntimeDiagnostics⟧" : "⟦diagnostics.ConnectACompatibleKeyboardToReadARuntime⟧";
  return `<section class="panel" aria-labelledby="runtimeDiagnosticsTitle">
    <div class="panel-head"><div>
      <h2 id="runtimeDiagnosticsTitle">⟦diagnostics.RuntimeDiagnostics⟧</h2>
      <p>⟦diagnostics.ReportQueuesWatchdogsTimingAndMemory⟧</p>
    </div></div>
    <div class="apply-row diagnostics-actions">
      <button class="button ghost" id="readRuntimeDiagnostics" type="button"${supported ? "" : " disabled"}>⟦diagnostics.ReadRuntimeDiagnostics⟧</button>
    </div>
    <p class="diagnostics-feedback" id="runtimeDiagnosticsStatus" role="status"${feedback ? "" : " hidden"}>${feedback}</p>
    <div class="diagnostics-snapshot" id="runtimeDiagnostics" hidden></div>
  </section>`;
}

function diagnosticsReferencePanel(features) {
  const capabilities = [
    ["⟦diagnostics.Mechanical⟧", "mechanical"], ["⟦diagnostics.Magnetic⟧", "magnetic"], ["⟦diagnostics.Optical⟧", "optical"],
    ["⟦diagnostics.Inductive⟧", "inductive"], ["⟦diagnostics.DMagnetic⟧", "magnetic3D"], ["USB", "usb"],
    ["⟦radio.wireless24⟧", "wireless24"], ["⟦diagnostics.Bluetooth⟧", "bluetooth"], ["⟦diagnostics.Usb⟧", "usb3"],
    ["RGB", "rgb"], ["⟦diagnostics.Knob⟧", "knob"], ["⟦diagnostics.SmallScreen⟧", "smallScreen"], ["⟦diagnostics.FullScreen⟧", "fullScreen"],
    ["⟦diagnostics.Haptics⟧", "haptic"], ["⟦diagnostics.VoicePlayback⟧", "voicePlayback"], ["⟦diagnostics.VoiceRecognition⟧", "voiceRecognition"],
    ["⟦diagnostics.Gamepad⟧", "gamepad"], ["⟦diagnostics.DotMatrix⟧", "dotMatrix"],
  ];
  const flags = { ...features?.axis, ...features?.connection, ...features?.basic, ...features?.extended };
  const reported = capabilities.map(([label, key]) => {
    const flag = flags[key];
    const value = flag === true ? "⟦reported⟧" : flag === false ? "⟦notReported⟧" : "⟦diagnostics.Unknown⟧";
    return `<div><dt>${label}</dt><dd${flag === true ? ' class="diagnostics-reported"' : ""}>${value}</dd></div>`;
  }).join("");
  const commands = ["⟦deviceIdentity⟧", "⟦diagnostics.Profiles⟧", "⟦diagnostics.SystemSettings⟧", "⟦featureKeymapTitle⟧", "⟦featurePerformanceTitle⟧",
    "⟦diagnostics.RawAxisData⟧", "⟦diagnostics.BaseRgb⟧", "⟦diagnostics.CustomRgb⟧", "⟦diagnostics.AdvancedKeyReads⟧", "⟦diagnostics.MacroReadWrite⟧", "⟦diagnostics.Calibration⟧", "⟦diagnostics.ReadBackVerify⟧"];
  const logData = { layoutStyle: state.hardware.layoutStyle, recent: state.hardware.logs.slice(0, 12) };
  return `<section class="panel diagnostics-reference" aria-labelledby="diagnosticsReferenceTitle">
    <div class="panel-head"><h2 id="diagnosticsReferenceTitle">⟦diagnostics.FirmwareReference⟧</h2></div>
    <details class="diagnostics-disclosure">
      <summary data-keyboard-input="allow">⟦diagnostics.ReportedCapabilities⟧</summary>
      <dl class="diagnostics-capabilities">${reported}</dl>
    </details>
    <details class="diagnostics-disclosure">
      <summary data-keyboard-input="allow">⟦diagnostics.SupportedProtocolCommands⟧</summary>
      <ul class="diagnostics-protocol">${commands.map((label) => `<li>${label}</li>`).join("")}</ul>
    </details>
    <details class="diagnostics-disclosure">
      <summary data-keyboard-input="allow">⟦diagnostics.LayoutMetadataAndRecentLog⟧</summary>
      <pre class="raw-output" tabindex="0" data-keyboard-input="allow" aria-label="⟦diagnostics.layoutMetadata⟧">${esc(JSON.stringify(logData, null, 2))}</pre>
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
  status.textContent = "⟦diagnostics.ReadingTransactionalStorageStatus⟧";
  const isCurrent = () => state.page === "diagnostics" && state.transport === connection && document.querySelector("#storageStatus") === status;
  try {
    const result = await window.AE64GamepadProtocol.readStorageStatus(connection);
    if (isCurrent()) status.textContent = result
      ? "⟦diagnostics.TransactionalStorageIsDisabledThisKeyboardUsesIts⟧"
      : "⟦diagnostics.ThisFirmwareDoesNotReportTransactionalStorageStatus⟧";
  } catch (error) {
    if (isCurrent()) status.textContent = `⟦diagnostics.StorageStatusUnavailable¦${error.message}⟧`;
  } finally {
    button.disabled = false;
  }
}
