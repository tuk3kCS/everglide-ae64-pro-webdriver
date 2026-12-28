"use strict";

// State is held only for the current WebHID connection. The keyboard owns all
// qualifications, thresholds and boot decisions, including after a page reload.
const transportLabel = ["⟦recovery-setup.NotSelected⟧", "⟦firmware-page.FactoryUsb⟧", "⟦firmware-page.ManagedUsb⟧"];
const recoveryStage = ["⟦recovery-setup.Unconfigured⟧", "⟦recovery-setup.ConfiguredUnverified⟧", "⟦recovery-setup.NormalBootVerified⟧", "⟦recovery-setup.ConfiguredAndVerified⟧"];
const preparingRecovery = () => state.hardware.info?.customFirmware === "0.16.2.0";

const onboardRecoverySetup = () => AE64Protocol.ENDGAME_013.onboardSetup.includes(state.hardware.info?.customFirmware) &&
  window.AE64GamepadProtocol.supportsRecovery(state.hardware.info);
const canConfirmRecovery = () => preparingRecovery() || onboardRecoverySetup();

function recoveryReason(data) {
  if (!data) return "⟦recovery-setup.StartupInformationUnavailable⟧";
  if (data.reason === 2) return "⟦recovery-setup.EscSpaceAtPowerOn⟧";
  if (data.reason === 3) return "⟦recovery-setup.UncertainStartupReadings⟧";
  if (preparingRecovery()) return "⟦recovery-setup.FactoryUsbOnlyOnV0⟧";
  if (state.hardware.powerOnSafeMode?.safe) return "⟦recovery-setup.FactoryFallbackRecoveryQualificationUnavailableAtStartup⟧";
  if (data.active === 2 || data.bootPreference === 1) return "⟦recovery-setup.NormalStartupSavedPreference⟧";
  return "⟦recovery-setup.FactoryFallbackManagedUsbWasNotAuthorizedAt⟧";
}

function recoveryBanner() {
  const banner = document.querySelector("#recoveryBanner");
  if (!banner) return;
  const snapshot = state.hardware.recovery;
  banner.hidden = !recoveryAvailable() || Boolean(snapshot?.qualified);
  if (banner.hidden) return;
  banner.querySelector("span").textContent = snapshot
    ? canConfirmRecovery() ? "⟦recovery-setup.VerifyEscSpaceInDiagnosticsBeforeUsingManaged⟧"
      : "⟦recovery-setup.EscSpaceIsUnverifiedOpenDiagnosticsForCompatible⟧"
    : "⟦recovery-setup.CouldnTReadRecoveryStatusReconnectOrRetry⟧";
  const open = banner.querySelector("button");
  open.disabled = toolOperationBusy();
  open.onclick = async () => {
    if (toolOperationBusy()) return;
    if (state.calibrationActive) await stopCalibration(true);
    if (!recoveryAvailable()) return;
    state.page = "diagnostics";
    render();
    const section = document.querySelector("#recoverySetup");
    if (section) {
      section.querySelector("details").open = true;
      section.scrollIntoView({ block: "start" });
      section.querySelector("summary").focus({ preventScroll: true });
    }
  };
}

function transportFacts(d) {
  const next = preparingRecovery() || !d.qualified ? 1 : d.preference;
  const restart = !d.preference ? "⟦recovery-setup.ChooseAPreference⟧" : next !== d.active ? "⟦recovery-setup.YesNormalBoot⟧" :
    d.reason ? "⟦recovery-setup.ReconnectWithKeysReleased⟧" : "⟦diagnostics.No⟧";
  const facts = [
    ["⟦recovery-setup.ActiveThisSession⟧", transportLabel[d.active]],
    ["⟦recovery-setup.SavedPreference⟧", transportLabel[d.preference]],
    ["⟦recovery-setup.NextNormalStartup⟧", transportLabel[next]],
    ["⟦recovery-setup.RestartRequired⟧", restart],
    ["⟦recovery-setup.RecoveryThresholds⟧", d.progress ? `≤ ${d.pressedMax} / ≥ ${d.releasedMin}` : "⟦recovery-setup.Unconfigured⟧"],
    ["⟦device.RecoveryVerification⟧", d.progress === 3 && !d.qualified ? "⟦recovery-setup.CheckSensorValidity⟧" : recoveryStage[d.progress]],
  ];
  return `<dl class="transport-facts">${facts.map(([label, value]) =>
    `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>
    <p>⟦recovery-setup.StartupReason¦${recoveryReason(d)}⟧</p>
    ${state.hardware.powerOnSafeMode?.safe ? "<p>⟦recovery-setup.SafeModeHidesXboxUntilTheNextNormal⟧</p>" :
      d.active === 1 && state.hardware.powerOnSafeMode ? "<p>⟦recovery-setup.FactoryUsbDuringNormalOperationKeepsYourXbox⟧</p>" : ""}`;
}

function recoveryProfileNotice(d) {
  return d?.slot ? `<p class="recovery-caution" role="note"><strong>⟦recovery-setup.SelectProfile⟧</strong> ⟦recovery-setup.ToEditDeviceWideRecoveryAndTransportSettings⟧</p>` : "";
}

function transportForm(d) {
  const inactive = d.slot ? "disabled" : "";
  return `<form class="transport-form" data-keyboard-input="allow">
    <label class="field"><span>⟦recovery-setup.PreferredUsbTransport⟧</span>
      <select name="preference" required ${inactive}>
        <option value="" disabled ${!d.preference ? "selected" : ""}>⟦recovery-setup.ChooseATransport⟧</option>
        <option value="1" ${d.preference === 1 ? "selected" : ""}>⟦firmware-page.FactoryUsb⟧</option>
        <option value="2" ${d.preference === 2 ? "selected" : ""}>⟦recovery-setup.ManagedUsb¦${preparingRecovery() ? " ⟦recovery-setup.ForEndgame⟧" : ""}⟧</option>
      </select></label>
    <button class="button primary" ${inactive}>⟦recovery-setup.SavePreference⟧</button>
    <button class="button ghost" type="button" data-restart>⟦recovery-setup.RestartKeyboard⟧</button>
  </form>
  <p>${preparingRecovery() ? "⟦recovery-setup.V0AlwaysRunsFactoryUsbAManagedUsb⟧" :
      "⟦recovery-setup.TheActiveTransportIsFixedUntilPowerOff⟧"}
    ⟦recovery-setup.HoldEscSpaceWhileReconnectingToUseFactory⟧</p>`;
}

function transportPanel() {
  if (!recoveryAvailable()) return "";
  const d = state.hardware.recovery;
  const rows = [
    ["⟦recovery-setup.Implementation⟧", "⟦recovery-setup.OriginalKeyboardFirmware⟧", "⟦recovery-setup.CustomEndgameTransport⟧"],
    ["⟦recovery-setup.Compatibility⟧", "⟦recovery-setup.EstablishedCompatibilityAndRecoveryPath⟧", "⟦recovery-setup.DependsOnTheKeyboardAndHost⟧"],
    ["⟦recovery-setup.Validation⟧", "⟦recovery-setup.FactoryBaseline⟧", "⟦recovery-setup.ExtensiveSoftwareTestsHardwareQualificationIsIncomplete⟧"],
    ["⟦recovery-setup.TransferOwnership⟧", "⟦recovery-setup.FactoryQueuesAndBuffers⟧", "⟦recovery-setup.ExplicitOwnershipFencesBeforeBufferReuse⟧"],
    ["⟦recovery-setup.Completion⟧", "⟦recovery-setup.NativeCallbacks⟧", "⟦recovery-setup.CountsConfirmedTransfersAndClassifiesFailures⟧"],
    ["⟦recovery-setup.TimeoutRecovery⟧", "⟦recovery-setup.FactoryHandling⟧", "⟦recovery-setup.BoundedWaitForPendingCompletionThenCheckedRecovery⟧"],
    ["⟦diagnostics⟧", "⟦recovery-setup.NativeCountersWhereAvailable⟧", "⟦recovery-setup.AdditionalTransferAndFaultCounters⟧"],
    ["⟦recovery-setup.WhenToUse⟧", "⟦recovery-setup.RecoveryCompatibilityOrTroubleshooting⟧", "⟦recovery-setup.AfterRecoverySetupOnATestedSystem⟧"],
  ];
  return `<section class="panel transport-panel" data-recovery>
    <h2>⟦firmware-page.UsbTransport⟧</h2>
    ${recoveryProfileNotice(d)}
    ${d ? transportFacts(d) + transportForm(d) : recoveryRetry()}
    <p class="diagnostics-feedback" data-recovery-feedback role="status"></p>
    <details><summary>⟦recovery-setup.CompareFactoryUsbAndManagedUsb⟧</summary>
      <div class="recovery-scroll"><table><thead><tr><th scope="col">⟦recovery-setup.Feature⟧</th><th scope="col">⟦firmware-page.FactoryUsb⟧</th><th scope="col">⟦firmware-page.ManagedUsb⟧</th></tr></thead>
        <tbody>${rows.map(([name, factory, managed]) => `<tr><th scope="row">${name}</th><td>${factory}</td><td>${managed}</td></tr>`).join("")}</tbody></table></div>
      <p>⟦recovery-setup.ManagedUsbIsExperimentalNoLatencyPollingOr⟧</p>
    </details>
  </section>`;
}

function recoveryRetry() {
  return '<p>⟦recovery-setup.RecoverySettingsUnavailable⟧</p><button type="button" class="button ghost" data-recovery-retry>⟦recovery-setup.ReadSettingsAgain⟧</button>';
}

function recoverySetup() {
  const d = state.hardware.recovery;
  const setupBuild = canConfirmRecovery() ? "⟦recovery-setup.OnThisBuild⟧" :
    state.hardware.info?.firmware === "0.1.3.0" ? "⟦recovery-setup.OnBuildsWithOnboardRecoverySetup⟧" : "⟦recovery-setup.OnV0⟧";
  return `<section class="panel recovery-setup" id="recoverySetup" data-recovery data-keyboard-input="allow">
    <h2>⟦firmware-page.EscSpaceRecovery⟧</h2>
    ${recoveryProfileNotice(d)}
    <details ${d?.qualified ? "" : "open"}><summary>⟦recovery-setup.SetUpYourKeyboardSEmergencyRecoveryMode⟧</summary>
      <p>⟦recovery-setup.ManagedUsbGivesEndgameMoreControlOverReport⟧</p>
      <p>⟦recovery-setup.HallReadingsVaryWithTheKeyboardSwitchesAnd⟧</p>
      <ol>
        <li>⟦recovery-setup.LeaveBothKeysUntouchedForSeveralSecondsAnd⟧</li>
        <li>⟦recovery-setup.ResetTheRangeFullyHoldBothKeysAnd⟧</li>
        <li>⟦recovery-setup.EnterTheHighestRawValueThatCountsAs⟧ <b>⟦recovery-setup.Pressed⟧</b> ⟦recovery-setup.AndTheLowestThatCountsAs⟧ <b>⟦recovery-setup.Released⟧</b>⟦recovery-setup.AllowForNormalVariationReadingsInBetweenAre⟧ <b>⟦recovery-setup.Indeterminate⟧</b> ⟦recovery-setup.AndPreventANormalManagedUsbStartup⟧</li>
        <li>⟦recovery-setup.PressAndReleaseBothRepeatedlyCheckTheStates⟧</li>
        <li>⟦recovery-setup.UnplugAndReconnectWithBothKeysUntouchedReturn¦${setupBuild}⟧</li>
        <li>⟦recovery-setup.UnplugAgainHoldEscSpaceFullyDownAs⟧</li>
        ${onboardRecoverySetup() ? "<li>⟦recovery-setup.ReconnectOnceMoreWithBothKeysReleasedCheck⟧</li>" : ""}
      </ol>
    </details>
    ${d ? recoveryEditor(d) : recoveryRetry()}
    <p class="diagnostics-feedback" data-recovery-feedback role="status"></p>
  </section>`;
}

function recoveryStep(d) {
  return !canConfirmRecovery() && !d.qualified ?
    (state.hardware.info?.firmware === "0.1.3.0" ? "⟦recovery-setup.UseV0Socdv2InCustomFirmwareToVerify⟧" :
      "⟦recovery-setup.InstallV0ToCompletePhysicalVerification⟧") :
    onboardRecoverySetup() && (d.esc === null || d.space === null) ? "⟦recovery-setup.CheckEscAndSpaceCalibrationBeforeVerifyingStartup⟧" :
    d.needsRearm ? "⟦recovery-setup.ThePreviousVerificationNoLongerMatchesCalibrationRestart⟧" :
    onboardRecoverySetup() && d.qualified && (d.reason || d.active !== d.preference) ?
      "⟦recovery-setup.BothColdBootsAreVerifiedUnplugAndReconnect⟧" :
    !d.progress ? "⟦recovery-setup.EnterAndSaveYourThresholds⟧" : !d.preference ? "⟦recovery-setup.SaveATransportPreference⟧" :
    d.qualified ? "⟦recovery-setup.BothColdBootsAreVerified⟧" : d.confirmable ? "⟦recovery-setup.ConfirmTheStartupRecordedByTheKeyboard⟧" :
    d.progress === 1 ? "⟦recovery-setup.NextReconnectWithBothKeysReleased⟧" : "⟦recovery-setup.NextReconnectWhileHoldingEscSpace⟧";
}

function recoveryEditor(d) {
  return `${transportFacts(d)}
    <div class="recovery-scroll">
      <table aria-label="⟦recovery-setup.LiveRecoverySensors⟧">
        <thead><tr>${["⟦sensorColumn.Key⟧", "⟦sensorColumn.Raw⟧", "⟦sensorColumn.Min⟧", "⟦sensorColumn.Max⟧", "⟦recovery-setup.Pressed2⟧", "⟦recovery-setup.Released2⟧", "⟦sensorColumn.State⟧", "⟦sensorColumn.Sensor⟧"].map(s => `<th scope="col">${s}</th>`).join("")}</tr></thead>
        <tbody>${["Esc", "Space"].map(key => `<tr data-sensor="${key.toLowerCase()}"><th scope="row">${key}</th>${"<td>—</td>".repeat(7)}</tr>`).join("")}</tbody>
      </table>
    </div>
    <button class="button ghost small" type="button" data-clear-range>⟦recovery-setup.ResetObservedRange⟧</button>
    <form class="recovery-form">
      <p>⟦recovery-setup.EscAndSpaceShareBothThresholdsTheTable⟧</p>
      <div class="qol-thresholds">
        <label class="field"><span>⟦recovery-setup.PressedMaximum⟧</span><input name="pressedMax" type="number" min="1" max="64510" required placeholder="⟦recovery-setup.Unconfigured⟧" value="${d.progress ? d.pressedMax : ""}" ${d.slot ? "disabled" : ""}></label>
        <label class="field"><span>⟦recovery-setup.ReleasedMinimum⟧</span><input name="releasedMin" type="number" min="1025" max="65534" required placeholder="⟦recovery-setup.Unconfigured⟧" value="${d.progress ? d.releasedMin : ""}" ${d.slot ? "disabled" : ""}></label>
      </div>
      <p>⟦recovery-setup.KeepThePressedValueAtLeastBelowThe⟧</p>
      <button class="button primary" ${d.slot ? "disabled" : ""}>⟦diagnostics.SaveThresholds⟧</button>
    </form>
    ${transportForm(d)}
    <div class="recovery-step"><strong>${recoveryStep(d)}</strong>
      ${d.confirmable && canConfirmRecovery() ? `<button class="button primary" type="button" data-confirm-boot ${d.slot || d.esc === null || d.space === null ? "disabled" : ""}>⟦recovery-setup.ConfirmBoot¦${d.confirmable === 1 ? "⟦state.normal⟧" : "⟦firmware-page.EscSpaceRecovery⟧"}⟧</button>` : ""}
      ${d.progress >= 2 || d.needsRearm ? `<button class="button ghost" type="button" data-clear-proof ${d.slot ? "disabled" : ""}>${d.needsRearm ? "⟦recovery-setup.RestartVerification⟧" : "⟦recovery-setup.ClearVerification⟧"}</button>` : ""}
    </div>`;
}

const recoveryLabels = Object.freeze({
  "Invalid or unavailable": "⟦recovery-setup.InvalidOrUnavailable⟧",
  "Indeterminate": "⟦recovery-setup.Indeterminate2⟧",
  "Pressed": "⟦recovery-setup.Pressed3⟧",
  "Released": "⟦recovery-setup.Released3⟧"
});
function classifyRecoveryReading(value, pressed, released) {
  if (!Number.isInteger(value) || value <= 0 || value >= 65535) return "Invalid or unavailable";
  if (!Number.isInteger(pressed) || !Number.isInteger(released) || pressed < 1 || released > 65534 || released - pressed < 1024)
    return "Indeterminate";
  return value <= pressed ? "Pressed" : value >= released ? "Released" : "Indeterminate";
}

function recoverySensors(panel) {
  const form = panel.querySelector(".recovery-form");
  if (!form) return () => {};
  const rows = [...panel.querySelectorAll("[data-sensor]")];
  let ranges = {}, snapshot = null;
  function draw(data) {
    snapshot = data;
    const confirm = panel.querySelector("[data-confirm-boot]");
    if (confirm) confirm.disabled = !data || !!data.slot || data.esc === null || data.space === null;
    if (data) panel.querySelector(".recovery-step strong").textContent = recoveryStep(data);
    const { pressedMax, releasedMin } = form.elements;
    for (const row of rows) {
      const name = row.dataset.sensor, raw = data?.[name];
      const valid = Number.isInteger(raw) && raw > 0 && raw < 65535;
      if (valid) {
        const [min, max] = ranges[name] || [raw, raw];
        ranges[name] = [Math.min(min, raw), Math.max(max, raw)];
      }
      const status = classifyRecoveryReading(raw, pressedMax.valueAsNumber, releasedMin.valueAsNumber);
      const [min, max] = ranges[name] || ["—", "—"];
      const values = [valid ? raw : "—", min, max, pressedMax.value || "⟦recovery-setup.Unconfigured⟧", releasedMin.value || "⟦recovery-setup.Unconfigured⟧", recoveryLabels[status],
        valid ? "⟦diagnostics.Valid⟧" : "⟦diagnostics.Unavailable⟧"];
      row.dataset.state = status;
      values.forEach((value, i) => { row.cells[i + 1].textContent = value; });
    }
  }
  form.addEventListener("input", () => draw(snapshot));
  panel.querySelector("[data-clear-range]").onclick = () => { ranges = {}; draw(null); };
  return draw;
}

const recoveryRefresh = { busy: false, time: 0 };
async function refreshRecovery({ force = false, sensor = null } = {}) {
  const transport = state.transport, info = state.hardware.info;
  if (!recoveryAvailable() || toolOperationBusy() || document.hidden || recoveryRefresh.busy ||
      (!force && (state.page === "diagnostics" || Date.now() < recoveryRefresh.time + 4000))) return;
  const current = () => transport === state.transport && info === state.hardware.info && recoveryAvailable() && !toolOperationBusy();
  recoveryRefresh.busy = true;
  recoveryRefresh.time = Date.now();
  try {
    const data = await window.AE64GamepadProtocol.readRecovery(transport, info, () => {
      if (!current()) throw new Error("⟦recovery-setup.RecoveryReadInterrupted⟧");
    });
    if (!current()) return;
    const previous = state.hardware.recovery;
    state.hardware.recovery = data;
    const changed = !previous || ["revision", "progress", "slot", "confirmable", "qualified", "active", "needsRearm"].some(k => previous[k] !== data[k]);
    sensor?.(data);
    recoveryBanner();
    if (changed && document.querySelector("[data-recovery]")) render();
  } catch (error) {
    if (!current()) return;
    state.hardware.recovery = null;
    sensor?.(null);
    recoveryBanner();
    if (document.querySelector("[data-recovery]") && !document.querySelector("[data-recovery-retry]")) render();
    log("Recovery read failed", error.message);
  } finally { recoveryRefresh.busy = false; }
}

function bindRecovery() {
  const panel = document.querySelector("[data-recovery]");
  if (!panel || !recoveryAvailable()) return;
  const transport = state.transport, info = state.hardware.info;
  const saved = state.hardware.recovery, feedback = panel.querySelector("[data-recovery-feedback]");
  const current = () => panel.isConnected && transport === state.transport && info === state.hardware.info && recoveryAvailable();
  if (!saved) {
    panel.querySelector("[data-recovery-retry]").onclick = async () => {
      await refreshRecovery({ force: true });
      if (current()) feedback.textContent = "⟦recovery-setup.UnableToReadRecoverySettingsReconnectTheKeyboard⟧";
    };
    return;
  }
  const thresholds = panel.querySelector(".recovery-form"), choice = panel.querySelector(".transport-form");
  const draft = () => thresholds && { pressedMax: thresholds.elements.pressedMax.valueAsNumber, releasedMin: thresholds.elements.releasedMin.valueAsNumber };
  const thresholdsDirty = () => thresholds && Object.entries(draft()).some(([key, value]) => saved.progress ? saved[key] !== value : !Number.isNaN(value));
  const preferenceDirty = () => Number(choice.elements.preference.value) !== saved.preference;
  if (thresholds) {
    const draw = recoverySensors(panel);
    draw(saved);
    const poll = async () => {
      if (!current()) return;
      if (document.hidden || toolOperationBusy()) draw(null);
      else await refreshRecovery({ force: true, sensor: draw });
      if (current()) setTimeout(poll, 150);
    };
    setTimeout(poll, 150);
    thresholds.onsubmit = e => { e.preventDefault(); save(draft()); };
  }
  choice.onsubmit = e => {
    e.preventDefault();
    if (thresholdsDirty()) feedback.textContent = "⟦recovery-setup.SaveOrDiscardTheThresholdEditsFirst⟧";
    else save({ preference: Number(choice.elements.preference.value) });
  };
  const confirm = panel.querySelector("[data-confirm-boot]"), clear = panel.querySelector("[data-clear-proof]");
  if (confirm) confirm.onclick = () => save({ op: saved.confirmable });
  if (clear) clear.onclick = () => save({ op: 3 });
  panel.querySelector("[data-restart]").onclick = () => {
    if (thresholdsDirty() || preferenceDirty()) feedback.textContent = "⟦recovery-setup.SaveYourEditsBeforeRestarting⟧";
    else guideRecoveryRestart(saved, feedback);
  };

  async function save(changes) {
    if (!current() || toolOperationBusy() || state.calibrationBusy || state.calibrationActive) return;
    if (changes.op && (thresholdsDirty() || preferenceDirty())) {
      feedback.textContent = "⟦recovery-setup.SaveYourEditsBeforeUpdatingVerification⟧";
      return;
    }
    state.writeInFlight = true;
    renderStatus();
    try {
      const data = await window.AE64GamepadProtocol.saveRecovery(transport, info, saved, changes, () => {
        if (!current()) throw new Error("⟦recovery-setup.TheKeyboardChanged⟧");
      });
      if (!current()) return;
      state.hardware.recovery = data;
      render();
      showToast(data.revision === saved.revision ? "⟦recovery-setup.SettingsAlreadyMatchTheKeyboard⟧" : "⟦recovery-setup.SavedAndReadBackFromTheKeyboard⟧");
    } catch (error) {
      if (current()) feedback.textContent = error.message;
    } finally {
      state.writeInFlight = false;
      renderStatus();
    }
  }
}

// Only a verified v2 identity may issue the normal reset. Qualification itself
// always uses physical cold boots. No bootloader command or RAM flag is used.
function restartDialog(automatic, device) {
  const dialog = document.createElement("dialog");
  dialog.className = "app-dialog compact-dialog";
  dialog.setAttribute("aria-labelledby", "restartGuideTitle");
  dialog.innerHTML = `<form method="dialog"><div class="dialog-copy">
    <h2 id="restartGuideTitle">⟦recovery-setup.RestartKeyboard2⟧</h2>
    <p>${automatic ? "⟦recovery-setup.ReleaseAllKeysRestartingBrieflyDisconnectsTheKeyboard⟧" :
      "⟦recovery-setup.RecoveryVerificationRequiresAPhysicalPowerCycleFollow⟧"}</p>
    <p>⟦recovery-setup.ForOneFactoryUsbRecoveryBootUnplugUsb⟧</p>
  </div><div class="dialog-actions"><button value="cancel" class="button ghost" autofocus>⟦cancel⟧</button>
    ${automatic ? '<button value="restart" class="button primary">⟦recovery-setup.RestartKeyboard2⟧</button>' : ""}</div></form>`;
  document.body.append(dialog);
  return new Promise(resolve => {
    const unplug = event => {
      if (event.device === device) dialog.close("disconnected");
    };
    dialog.addEventListener("close", () => {
      navigator.hid.removeEventListener("disconnect", unplug);
      dialog.remove();
      resolve(dialog.returnValue);
    }, { once: true });
    navigator.hid.addEventListener("disconnect", unplug);
    openDialog(dialog);
  });
}

async function resetAndWait(connection, info, saved, original) {
  let onUnplug, timer, sent = false;
  const lease = await connection.acquireExclusive();
  const unplugged = new Promise(resolve => {
    onUnplug = event => { if (sent && event.device === connection.device) resolve(true); };
    navigator.hid.addEventListener("disconnect", onUnplug);
  });
  try {
    const id = await window.AE64Firmware.identity(lease);
    window.AE64Firmware.checkIdentity(id, 0, original);
    if (id.serial !== original.serial || id.customFirmware !== info.customFirmware)
      throw new Error("⟦recovery-setup.KeyboardIdentityChangedBeforeRestart⟧");
    const transport = { raw: (p, options) => lease.request(p, { ...options, beforeSend: () => {
      options.beforeSend();
      if (p[9] === 12 && p[21] === 4) sent = true;
    } }) };
    try {
      await window.AE64GamepadProtocol.requestRecoveryRestart(transport, id, saved, () => {
        if (connection !== state.transport || !connection.connected || state.writeInFlight || state.firmwareBusy ||
            state.profileRestoreInFlight || state.profileSyncInFlight || state.calibrationBusy || state.calibrationActive ||
            state.gamepadBusy || state.usbSwitchBusy || state.fnLightingBusy || pendingChangeCount())
          throw new Error("⟦recovery-setup.KeyboardUnavailableOrBusyRestartCanceled⟧");
      });
    } catch (error) {
      if (!sent || error.rejected || error.name === "UnsupportedFirmwareError") throw error;
    }
    if (!await Promise.race([unplugged, new Promise(resolve => { timer = setTimeout(resolve, 3500, false); })]))
      throw new Error("⟦recovery-setup.NoUsbDisconnectObservedRestartUnconfirmedReconnectManually⟧");
  } finally {
    clearTimeout(timer);
    navigator.hid.removeEventListener("disconnect", onUnplug);
    await lease.release();
  }
}

async function guideRecoveryRestart(saved, feedback) {
  const connection = state.transport, info = state.hardware.info;
  if (!recoveryAvailable() || toolOperationBusy() || pendingChangeCount() || state.calibrationActive || state.calibrationBusy || state.profileNeedsReload) {
    feedback.textContent = "⟦recovery-setup.FinishCurrentOperationsAndApplyOrDiscardPending⟧";
    return;
  }
  state.recoveryBusy = true;
  renderStatus();
  let disconnected = false;
  try {
    const original = window.AE64Firmware.decodeInfo(await connection.raw([1, 2]));
    window.AE64Firmware.checkIdentity(original, 0);
    if (!original.serial || original.customFirmware !== info.customFirmware) throw new Error("⟦recovery-setup.CannotVerifyThisKeyboardSIdentity⟧");
    const current = await window.AE64GamepadProtocol.readRecovery(connection, info);
    if (connection !== state.transport || current.revision !== saved.revision || current.preference !== saved.preference)
      throw new Error("⟦recovery-setup.SettingsChangedCheckTheSavedPreferenceBeforeRestarting⟧");
    const action = await restartDialog(current.qualified, connection.device);
    if (action === "restart" && current.qualified) {
      showProgress("⟦recovery-setup.RestartingKeyboard⟧", "⟦recovery-setup.WaitingForTheKeyboardToDisconnect⟧");
      await resetAndWait(connection, info, saved, original);
    } else if (action !== "disconnected") return;
    disconnected = true;
    showProgress("⟦recovery-setup.WaitingForTheKeyboard⟧", "⟦recovery-setup.ReconnectUsbToCheckTheActiveTransport⟧");
    const reconnect = new window.AE64FirmwareReconnect.Reconnector({
      getDevices: () => navigator.hid.getDevices(), inspect: inspectFirmwareDevice,
      checkIdentity: window.AE64Firmware.checkIdentity, timeout: 15000,
    });
    const found = await reconnect.wait({ mode: 0, original });
    const device = found.transport.device;
    await found.transport.close();
    if (!await connectKeyboard(device, { silent: true })) throw new Error("⟦recovery-setup.ReconnectToVerifyTheActiveTransport⟧");
    const data = state.hardware.recovery;
    const reconnected = window.AE64Firmware.decodeInfo(await state.transport.raw([1, 2]));
    if (!data || !recoveryAvailable() || original.serial !== reconnected.serial ||
        original.customFirmware !== reconnected.customFirmware || data.preference !== saved.preference ||
        data.revision !== saved.revision)
      throw new Error("⟦recovery-setup.StartupCouldNotBeVerifiedCheckDeviceSettings⟧");
    const applied = data.active === saved.preference && data.bootPreference === saved.preference && data.reason === 0;
    showToast(`⟦recovery-setup.Active¦${transportLabel[data.active]}¦${applied ? "⟦recovery-setup.SavedPreferenceConfirmed⟧" : recoveryReason(data)}⟧`);
  } catch (error) {
    const message = disconnected ? "⟦recovery-setup.AutomaticVerificationFailedClickConnectKeyboardAndCheck⟧" : error.message;
    if (feedback.isConnected) feedback.textContent = message;
    showToast(message, true);
  } finally {
    state.recoveryBusy = false;
    hideProgress();
    renderStatus();
  }
}
