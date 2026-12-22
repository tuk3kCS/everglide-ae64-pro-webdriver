"use strict";

// State is held only for the current WebHID connection. The keyboard owns all
// qualifications, thresholds and boot decisions, including after a page reload.
const transportLabel = ["Not selected", "Factory USB", "Managed USB"];
const recoveryStage = ["Unconfigured", "Configured · unverified", "Normal boot verified", "Configured and verified"];
const preparingRecovery = () => state.hardware.info?.customFirmware === "0.16.2.0";

const onboardRecoverySetup = () => AE64Protocol.ENDGAME_013.onboardSetup.includes(state.hardware.info?.customFirmware) &&
  window.AE64GamepadProtocol.supportsRecovery(state.hardware.info);
const canConfirmRecovery = () => preparingRecovery() || onboardRecoverySetup();

function recoveryReason(data) {
  if (!data) return "Startup information unavailable";
  if (data.reason === 2) return "Esc + Space at power-on";
  if (data.reason === 3) return "Uncertain startup readings";
  if (preparingRecovery()) return "Factory USB only on v0.16.2";
  if (state.hardware.powerOnSafeMode?.safe) return "Factory fallback · recovery qualification unavailable at startup";
  if (data.active === 2 || data.bootPreference === 1) return "Normal startup · saved preference";
  return "Factory fallback · Managed USB was not authorized at startup";
}

function recoveryBanner() {
  const banner = document.querySelector("#recoveryBanner");
  if (!banner) return;
  const snapshot = state.hardware.recovery;
  banner.hidden = !recoveryAvailable() || Boolean(snapshot?.qualified);
  if (banner.hidden) return;
  banner.querySelector("span").textContent = snapshot
    ? canConfirmRecovery() ? "Verify Esc + Space in Diagnostics before using Managed USB."
      : "Esc + Space is unverified. Open Diagnostics for compatible setup firmware."
    : "Couldn't read recovery status. Reconnect or retry in Diagnostics.";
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
  const restart = !d.preference ? "Choose a preference" : next !== d.active ? "Yes · normal boot" :
    d.reason ? "Reconnect with keys released" : "No";
  const facts = [
    ["Active this session", transportLabel[d.active]],
    ["Saved preference", transportLabel[d.preference]],
    ["Next normal startup", transportLabel[next]],
    ["Restart required", restart],
    ["Recovery thresholds", d.progress ? `≤ ${d.pressedMax} / ≥ ${d.releasedMin}` : "Unconfigured"],
    ["Recovery verification", d.progress === 3 && !d.qualified ? "Check sensor validity" : recoveryStage[d.progress]],
  ];
  return `<dl class="transport-facts">${facts.map(([label, value]) =>
    `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>
    <p>Startup reason · ${recoveryReason(d)}</p>
    ${state.hardware.powerOnSafeMode?.safe ? "<p>Safe Mode hides Xbox until the next normal startup.</p>" :
      d.active === 1 && state.hardware.powerOnSafeMode ? "<p>Factory USB during normal operation keeps your Xbox visibility preference.</p>" : ""}`;
}

function recoveryProfileNotice(d) {
  return d?.slot ? `<p class="recovery-caution" role="note"><strong>Select profile 1</strong> to edit device-wide recovery and transport settings.</p>` : "";
}

function transportForm(d) {
  const inactive = d.slot ? "disabled" : "";
  return `<form class="transport-form" data-keyboard-input="allow">
    <label class="field"><span>Preferred USB transport</span>
      <select name="preference" required ${inactive}>
        <option value="" disabled ${!d.preference ? "selected" : ""}>Choose a transport</option>
        <option value="1" ${d.preference === 1 ? "selected" : ""}>Factory USB</option>
        <option value="2" ${d.preference === 2 ? "selected" : ""}>Managed USB${preparingRecovery() ? " · for Endgame" : ""}</option>
      </select></label>
    <button class="button primary" ${inactive}>Save preference</button>
    <button class="button ghost" type="button" data-restart>Restart keyboard…</button>
  </form>
  <p>${preparingRecovery() ? "v0.16.2 always runs Factory USB. A Managed USB preference takes effect only after upgrading to compatible Endgame firmware and completing verification." :
      "The active transport is fixed until power-off. Managed USB requires verified recovery and both keys fully released at startup."}
    Hold Esc + Space while reconnecting to use Factory USB for one boot.</p>`;
}

function transportPanel() {
  if (!recoveryAvailable()) return "";
  const d = state.hardware.recovery;
  const rows = [
    ["Implementation", "Original keyboard firmware", "Custom Endgame transport"],
    ["Compatibility", "Established compatibility and recovery path", "Depends on the keyboard and host"],
    ["Validation", "Factory baseline", "Extensive software tests. Hardware qualification is incomplete."],
    ["Transfer ownership", "Factory queues and buffers", "Explicit ownership fences before buffer reuse"],
    ["Completion", "Native callbacks", "Counts confirmed transfers and classifies failures"],
    ["Timeout recovery", "Factory handling", "Bounded wait for pending completion, then checked recovery"],
    ["Diagnostics", "Native counters where available", "Additional transfer and fault counters"],
    ["When to use", "Recovery, compatibility or troubleshooting", "After recovery setup on a tested system"],
  ];
  return `<section class="panel transport-panel" data-recovery>
    <h2>USB transport</h2>
    ${recoveryProfileNotice(d)}
    ${d ? transportFacts(d) + transportForm(d) : recoveryRetry()}
    <p class="diagnostics-feedback" data-recovery-feedback role="status"></p>
    <details><summary>Compare Factory USB and Managed USB</summary>
      <div class="recovery-scroll"><table><thead><tr><th scope="col">Feature</th><th scope="col">Factory USB</th><th scope="col">Managed USB</th></tr></thead>
        <tbody>${rows.map(([name, factory, managed]) => `<tr><th scope="row">${name}</th><td>${factory}</td><td>${managed}</td></tr>`).join("")}</tbody></table></div>
      <p>Managed USB is experimental. No latency, polling or delivery advantage is guaranteed.</p>
    </details>
  </section>`;
}

function recoveryRetry() {
  return '<p>Recovery settings unavailable.</p><button type="button" class="button ghost" data-recovery-retry>Read settings again</button>';
}

function recoverySetup() {
  const d = state.hardware.recovery;
  const setupBuild = canConfirmRecovery() ? "On this build," :
    state.hardware.info?.firmware === "0.1.3.0" ? "On builds with onboard recovery setup," : "On v0.16.2,";
  return `<section class="panel recovery-setup" id="recoverySetup" data-recovery data-keyboard-input="allow">
    <h2>Esc + Space recovery</h2>
    ${recoveryProfileNotice(d)}
    <details ${d?.qualified ? "" : "open"}><summary>Set up your keyboard’s emergency recovery mode</summary>
      <p>Managed USB gives Endgame more control over report transmission, buffer ownership and recovery. Software tests cannot establish compatibility with every keyboard and host. Hold Esc and Space fully down while reconnecting USB to start with Factory USB if you need to switch back or install another firmware.</p>
      <p>Hall readings vary with the keyboard, switches and calibration. Use both keys’ readings to set one shared pair of thresholds.</p>
      <ol>
        <li>Leave both keys untouched for several seconds and observe their resting ranges.</li>
        <li>Reset the range, fully hold both keys and observe their pressed ranges.</li>
        <li>Enter the highest raw value that counts as <b>pressed</b> and the lowest that counts as <b>released</b>. Allow for normal variation. Readings in between are <b>indeterminate</b> and prevent a normal Managed USB startup.</li>
        <li>Press and release both repeatedly. Check the states below, save thresholds and select your preferred USB transport.</li>
        <li>${setupBuild} unplug and reconnect with both keys untouched. Return here and confirm the normal boot.</li>
        <li>Unplug again. Hold Esc + Space fully down as you reconnect, then release after startup. Return here to confirm the recovery boot. Live readings alone cannot verify a boot.</li>
        ${onboardRecoverySetup() ? "<li>Reconnect once more with both keys released. Check Active this session to verify your USB preference.</li>" : ""}
      </ol>
    </details>
    ${d ? recoveryEditor(d) : recoveryRetry()}
    <p class="diagnostics-feedback" data-recovery-feedback role="status"></p>
  </section>`;
}

function recoveryStep(d) {
  return !canConfirmRecovery() && !d.qualified ?
    (state.hardware.info?.firmware === "0.1.3.0" ? "Use v0.19.4 - SOCDv2 in Custom firmware to verify Esc + Space on this firmware base." :
      "Install v0.16.2 to complete physical verification.") :
    onboardRecoverySetup() && (d.esc === null || d.space === null) ? "Check Esc and Space calibration before verifying startup." :
    d.needsRearm ? "The previous verification no longer matches calibration. Restart verification, then reconnect with both keys released." :
    onboardRecoverySetup() && d.qualified && (d.reason || d.active !== d.preference) ?
      "Both cold boots are verified. Unplug and reconnect with both keys released to use your saved USB preference." :
    !d.progress ? "Enter and save your thresholds." : !d.preference ? "Save a transport preference." :
    d.qualified ? "Both cold boots are verified." : d.confirmable ? "Confirm the startup recorded by the keyboard." :
    d.progress === 1 ? "Next, reconnect with both keys released." : "Next, reconnect while holding Esc + Space.";
}

function recoveryEditor(d) {
  return `${transportFacts(d)}
    <div class="recovery-scroll">
      <table aria-label="Live recovery sensors">
        <thead><tr>${["Key", "Raw", "Min", "Max", "Pressed ≤", "Released ≥", "State", "Sensor"].map(s => `<th scope="col">${s}</th>`).join("")}</tr></thead>
        <tbody>${["Esc", "Space"].map(key => `<tr data-sensor="${key.toLowerCase()}"><th scope="row">${key}</th>${"<td>—</td>".repeat(7)}</tr>`).join("")}</tbody>
      </table>
    </div>
    <button class="button ghost small" type="button" data-clear-range>Reset observed range</button>
    <form class="recovery-form">
      <p>Esc and Space share both thresholds. The table tests your entries as you type. Changing saved thresholds clears verification.</p>
      <div class="qol-thresholds">
        <label class="field"><span>Pressed maximum</span><input name="pressedMax" type="number" min="1" max="64510" required placeholder="Unconfigured" value="${d.progress ? d.pressedMax : ""}" ${d.slot ? "disabled" : ""}></label>
        <label class="field"><span>Released minimum</span><input name="releasedMin" type="number" min="1025" max="65534" required placeholder="Unconfigured" value="${d.progress ? d.releasedMin : ""}" ${d.slot ? "disabled" : ""}></label>
      </div>
      <p>Keep the pressed value at least 1,024 below the released value.</p>
      <button class="button primary" ${d.slot ? "disabled" : ""}>Save thresholds</button>
    </form>
    ${transportForm(d)}
    <div class="recovery-step"><strong>${recoveryStep(d)}</strong>
      ${d.confirmable && canConfirmRecovery() ? `<button class="button primary" type="button" data-confirm-boot ${d.slot || d.esc === null || d.space === null ? "disabled" : ""}>Confirm ${d.confirmable === 1 ? "normal" : "Esc + Space recovery"} boot</button>` : ""}
      ${d.progress >= 2 || d.needsRearm ? `<button class="button ghost" type="button" data-clear-proof ${d.slot ? "disabled" : ""}>${d.needsRearm ? "Restart verification" : "Clear verification"}</button>` : ""}
    </div>`;
}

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
      const values = [valid ? raw : "—", min, max, pressedMax.value || "Unconfigured", releasedMin.value || "Unconfigured", status,
        valid ? "Valid" : "Unavailable"];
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
      if (!current()) throw new Error("Recovery read interrupted.");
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
      if (current()) feedback.textContent = "Unable to read recovery settings. Reconnect the keyboard.";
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
    if (thresholdsDirty()) feedback.textContent = "Save or discard the threshold edits first.";
    else save({ preference: Number(choice.elements.preference.value) });
  };
  const confirm = panel.querySelector("[data-confirm-boot]"), clear = panel.querySelector("[data-clear-proof]");
  if (confirm) confirm.onclick = () => save({ op: saved.confirmable });
  if (clear) clear.onclick = () => save({ op: 3 });
  panel.querySelector("[data-restart]").onclick = () => {
    if (thresholdsDirty() || preferenceDirty()) feedback.textContent = "Save your edits before restarting.";
    else guideRecoveryRestart(saved, feedback);
  };

  async function save(changes) {
    if (!current() || toolOperationBusy() || state.calibrationBusy || state.calibrationActive) return;
    if (changes.op && (thresholdsDirty() || preferenceDirty())) {
      feedback.textContent = "Save your edits before updating verification.";
      return;
    }
    state.writeInFlight = true;
    renderStatus();
    try {
      const data = await window.AE64GamepadProtocol.saveRecovery(transport, info, saved, changes, () => {
        if (!current()) throw new Error("The keyboard changed.");
      });
      if (!current()) return;
      state.hardware.recovery = data;
      render();
      showToast(data.revision === saved.revision ? "Settings already match the keyboard." : "Saved and read back from the keyboard.");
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
    <h2 id="restartGuideTitle">Restart keyboard</h2>
    <p>${automatic ? "Release all keys. Restarting briefly disconnects the keyboard and applies your saved preference if startup checks pass." :
      "Recovery verification requires a physical power cycle. Follow the current step in Diagnostics before reconnecting USB."}</p>
    <p>For one Factory USB recovery boot, unplug USB and hold Esc + Space fully down while reconnecting. The driver will check the active transport after reconnection.</p>
  </div><div class="dialog-actions"><button value="cancel" class="button ghost" autofocus>Cancel</button>
    ${automatic ? '<button value="restart" class="button primary">Restart keyboard</button>' : ""}</div></form>`;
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
      throw new Error("Keyboard identity changed before restart.");
    const transport = { raw: (p, options) => lease.request(p, { ...options, beforeSend: () => {
      options.beforeSend();
      if (p[9] === 12 && p[21] === 4) sent = true;
    } }) };
    try {
      await window.AE64GamepadProtocol.requestRecoveryRestart(transport, id, saved, () => {
        if (connection !== state.transport || !connection.connected || state.writeInFlight || state.firmwareBusy ||
            state.profileRestoreInFlight || state.profileSyncInFlight || state.calibrationBusy || state.calibrationActive ||
            state.gamepadBusy || state.usbSwitchBusy || state.fnLightingBusy || pendingChangeCount())
          throw new Error("Keyboard unavailable or busy. Restart canceled.");
      });
    } catch (error) {
      if (!sent || error.rejected || error.name === "UnsupportedFirmwareError") throw error;
    }
    if (!await Promise.race([unplugged, new Promise(resolve => { timer = setTimeout(resolve, 3500, false); })]))
      throw new Error("No USB disconnect observed. Restart unconfirmed. Reconnect manually and check Device Settings.");
  } finally {
    clearTimeout(timer);
    navigator.hid.removeEventListener("disconnect", onUnplug);
    await lease.release();
  }
}

async function guideRecoveryRestart(saved, feedback) {
  const connection = state.transport, info = state.hardware.info;
  if (!recoveryAvailable() || toolOperationBusy() || pendingChangeCount() || state.calibrationActive || state.calibrationBusy || state.profileNeedsReload) {
    feedback.textContent = "Finish current operations and apply or discard pending edits before restarting.";
    return;
  }
  state.recoveryBusy = true;
  renderStatus();
  let disconnected = false;
  try {
    const original = window.AE64Firmware.decodeInfo(await connection.raw([1, 2]));
    window.AE64Firmware.checkIdentity(original, 0);
    if (!original.serial || original.customFirmware !== info.customFirmware) throw new Error("Cannot verify this keyboard’s identity.");
    const current = await window.AE64GamepadProtocol.readRecovery(connection, info);
    if (connection !== state.transport || current.revision !== saved.revision || current.preference !== saved.preference)
      throw new Error("Settings changed. Check the saved preference before restarting.");
    const action = await restartDialog(current.qualified, connection.device);
    if (action === "restart" && current.qualified) {
      showProgress("Restarting keyboard", "Waiting for the keyboard to disconnect.");
      await resetAndWait(connection, info, saved, original);
    } else if (action !== "disconnected") return;
    disconnected = true;
    showProgress("Waiting for the keyboard", "Reconnect USB to check the active transport.");
    const reconnect = new window.AE64FirmwareReconnect.Reconnector({
      getDevices: () => navigator.hid.getDevices(), inspect: inspectFirmwareDevice,
      checkIdentity: window.AE64Firmware.checkIdentity, timeout: 15000,
    });
    const found = await reconnect.wait({ mode: 0, original });
    const device = found.transport.device;
    await found.transport.close();
    if (!await connectKeyboard(device, { silent: true })) throw new Error("Reconnect to verify the active transport.");
    const data = state.hardware.recovery;
    const reconnected = window.AE64Firmware.decodeInfo(await state.transport.raw([1, 2]));
    if (!data || !recoveryAvailable() || original.serial !== reconnected.serial ||
        original.customFirmware !== reconnected.customFirmware || data.preference !== saved.preference ||
        data.revision !== saved.revision)
      throw new Error("Startup could not be verified. Check Device Settings.");
    const applied = data.active === saved.preference && data.bootPreference === saved.preference && data.reason === 0;
    showToast(`${transportLabel[data.active]} active. ${applied ? "Saved preference confirmed." : recoveryReason(data)}`);
  } catch (error) {
    const message = disconnected ? "Automatic verification failed. Click Connect keyboard and check USB transport in Device Settings." : error.message;
    if (feedback.isConnected) feedback.textContent = message;
    showToast(message, true);
  } finally {
    state.recoveryBusy = false;
    hideProgress();
    renderStatus();
  }
}
