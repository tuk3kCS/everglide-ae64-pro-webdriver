"use strict";

/**
 * AE64 Pro Control — application bootstrap.
 *
 * Loaded as an ordered classic script. Top-level declarations are shared
 * with the other application files; keep the order in index.html intact.
 * Binds permanent shell controls and starts language/device discovery.
 */

function mountHero() {
  document.querySelector("#heroKeyboard").innerHTML = keyboardHtml({
    hero: true,
  });
}

const FIRMWARE_SHOWCASE_RELEASE_KEY = "ae64-control-firmware-showcase-last-release";
const FIRMWARE_SHOWCASE_OPT_OUT_KEY = "ae64-control-firmware-showcase-opt-out";
let firmwareShowcaseSeen = false;

function showConnectionRecommendations() {
  if (!connected() || state.writeInFlight || document.querySelector("#firmwareShowcaseDialog")?.open ||
      document.querySelector("#firmwareUpdateRecommendationDialog")?.open) return;
  if (!maybeShowFirmwareShowcase() && !maybeShowFirmwareUpdateRecommendation())
    maybeShowCalibrationRecommendation();
}

function maybeShowFirmwareShowcase() {
  if (firmwareShowcaseSeen) return false;
  const release = globalThis.AE64_PAGES_RELEASE?.id ?? "local";
  try {
    if (localStorage.getItem(FIRMWARE_SHOWCASE_OPT_OUT_KEY) === "true" ||
        localStorage.getItem(FIRMWARE_SHOWCASE_RELEASE_KEY) === release) return false;
  } catch {
    // Keep the in-page preference if browser storage is unavailable.
  }

  const dialog = document.createElement("dialog");
  dialog.id = "firmwareShowcaseDialog";
  dialog.className = "app-dialog firmware-showcase-dialog";
  dialog.setAttribute("aria-labelledby", "firmwareShowcaseTitle");
  dialog.setAttribute("data-keyboard-input", "allow");
  dialog.innerHTML = `
    <form method="dialog">
      <div class="dialog-heading-row">
        <div class="dialog-copy">
          <h2 id="firmwareShowcaseTitle">⟦app.UnleashingAe64ProSFullPotentialUsingCustom⟧</h2>
        </div>
        <button class="dialog-close-button" type="submit" value="close" aria-label="⟦app.CloseFirmwareShowcase⟧" autofocus>×</button>
      </div>
      <div class="firmware-showcase-content">
        <p class="form-hint">${STABLE_FIRMWARE_NOTE}</p>
        <section>
          <h3>⟦app.PerLedRgb⟧</h3>
          <p>⟦perLedShowcase⟧</p>
          <img src="assets/showcase/per-led-rgb.svg" width="1025" height="335" alt="⟦app.EscAndTabEachShowTwoDifferentLed⟧">
        </section>
        <section>
          <h3>⟦app.ControllerEmulationMode⟧</h3>
          <img src="assets/showcase/gamepad.gif" width="664" height="412" alt="⟦app.AssigningKeyboardKeysToControllerInputsInThe⟧">
        </section>
        <section>
          <h3>⟦app.PerKeyFnLayerRgbEffectFromWooting⟧</h3>
          <img src="assets/showcase/fn_rgb1.png" width="1909" height="643" loading="lazy" alt="⟦app.TheKeyboardPreviewWithCustomColorsAssignedOn⟧">
          <img src="assets/showcase/fn_rgb2.gif" width="800" height="349" loading="lazy" alt="⟦app.LightingChangesWhenAnFnLayerIsActive⟧">
        </section>
        <section>
          <h3>⟦app.IndependentPerKeyLedEffectForEachProfile⟧</h3>
          <img src="assets/showcase/profile_rgb.gif" width="600" height="447" loading="lazy" alt="⟦app.SwitchingOnboardProfilesRestoresEachProfileSPer⟧">
        </section>
      </div>
      <div class="dialog-actions">
        <button class="button ghost" type="submit" value="opt-out">⟦app.UnderstandAndDoNotShowAgain⟧</button>
        <button class="button ghost" type="submit" value="close">⟦app.ContinueToDriver⟧</button>
        <button class="button primary" type="submit" value="firmware">⟦app.ViewFirmware⟧</button>
      </div>
    </form>`;
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (dialog.returnValue === "opt-out") {
      try {
        localStorage.setItem(FIRMWARE_SHOWCASE_OPT_OUT_KEY, "true");
      } catch {
        showToast("⟦app.ThisBrowserCouldNotSaveYourPreference⟧", true);
      }
    }
    if (connected() && dialog.returnValue === "firmware")
      document.querySelector('#sideNav button[data-page="firmware"]')?.click();
    showConnectionRecommendations();
  });
  document.body.append(dialog);
  openDialog(dialog);
  firmwareShowcaseSeen = true;
  try {
    localStorage.setItem(FIRMWARE_SHOWCASE_RELEASE_KEY, release);
  } catch {
    // The prompt has already been shown in this page.
  }
  return true;
}

function maybeShowFirmwareUpdateRecommendation() {
  const info = state.hardware.info;
  // The factory version is also reported by custom builds, so require a custom marker.
  const version = info?.customFirmware || (info?.basePerformanceFirmware && info.firmware);
  const parts = /^(\d+)\.(\d+)(?:\.\d+){0,2}$/.exec(version);
  if (!parts || Number(parts[1]) !== 0 || Number(parts[2]) >= 16) return false;

  const transport = state.transport;
  const dialog = document.createElement("dialog");
  dialog.id = "firmwareUpdateRecommendationDialog";
  dialog.className = "app-dialog";
  dialog.setAttribute("aria-labelledby", "firmwareUpdateRecommendationTitle");
  dialog.setAttribute("aria-describedby", "firmwareUpdateRecommendationDetail");
  dialog.setAttribute("data-keyboard-input", "allow");
  dialog.innerHTML = `
    <form method="dialog">
      <div class="dialog-copy">
        <h2 id="firmwareUpdateRecommendationTitle">⟦app.UpdateRecommended⟧</h2>
        <p id="firmwareUpdateRecommendationDetail">⟦app.YourKeyboardIsRunningWeRecommendV0Or¦${esc(info.firmwareDisplay || `⟦app.CustomFirmwareV¦${version}⟧`)}⟧</p>
      </div>
      <div class="dialog-actions">
        <button class="button ghost" type="submit" value="later" autofocus>⟦app.Later⟧</button>
        <button class="button primary" type="submit" value="firmware">⟦app.ChooseFirmware⟧</button>
      </div>
    </form>`;
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (!connected() || transport !== state.transport) return;
    if (dialog.returnValue === "firmware")
      document.querySelector('#sideNav button[data-page="firmware"]')?.click();
    maybeShowCalibrationRecommendation();
  });
  document.body.append(dialog);
  openDialog(dialog);
  return true;
}

function openActuationTuning() {
  const quickSettings = document.querySelector('#sideNav .sidebar [data-view="quick"]');
  if (quickSettings) quickSettings.click();
  else {
    state.page = "performance";
    state.performanceWorkspace = "tuning";
    render();
  }
}

function keyboardInputAllowed(target) {
  return Boolean(
    target?.closest?.('input[type="search"], [data-keyboard-input="allow"]'),
  );
}

function suppressPageKeyboardInput(event) {
  // Allow navigation and dismissal without letting test keystrokes confirm a write.
  if (["Escape", "Tab"].includes(event.key) && event.target?.closest?.("#applyReviewDialog[open], #discardDialog[open], .work-actions, #statusStrip")) return;
  if (keyboardInputAllowed(event.target)) return;
  event.preventDefault();
  if (typeof event.stopImmediatePropagation === "function")
    event.stopImmediatePropagation();
  else event.stopPropagation?.();
}

// The physical keyboard is the device under test. Do not let its reports
// activate focused controls, scroll the page, or trigger page shortcuts.
["keydown", "keypress", "keyup"].forEach((type) =>
  document.addEventListener(type, suppressPageKeyboardInput, true),
);

document.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || !event.target.closest('#pageContent input[type="range"], #keyColorSurface, #curveGraph [data-curve-point]')) return;
  autoApplyPointer = event.pointerId;
  scheduleAutoApply();
}, true);
for (const type of ["pointerup", "pointercancel"]) {
  document.addEventListener(type, (event) => {
    if (autoApplyPointer !== event.pointerId) return;
    autoApplyPointer = null;
    scheduleAutoApply();
  }, true);
}
document.addEventListener("close", () => scheduleAutoApply(), true);
document.addEventListener("focusout", event => {
  if (event.target?.matches?.('#pageContent input[type="number"]')) queueMicrotask(scheduleAutoApply);
});

document
  .querySelectorAll("#connectButton,#heroConnect")
  .forEach((button) =>
    button.addEventListener("click", () => connectKeyboard()),
  );
document.querySelector("#backHomeButton").addEventListener("click", () => returnHome());
document
  .querySelector("#applyButton")
  .addEventListener("click", requestApplyChanges);
document
  .querySelector("#revertButton")
  .addEventListener("click", () => requestDiscard());
document.querySelector("#undoDiscard")?.addEventListener("click", () => undoDiscard());
document.querySelector("#checkSave")?.addEventListener("click", () => checkSavedChanges());
document
  .querySelector("#autoApplyToggle")
  .addEventListener("change", (event) => setAutoApply(event.target.checked));
// Only animate explicit navigation. The same section also re-renders on
// selection changes, HID reads and saves, which should stay still.
let sectionEntrance = null;
function animateWorkArea(content) {
  sectionEntrance?.cancel();
  if (!content.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  sectionEntrance = content.animate([
    { opacity: 0.25, transform: "translateY(8px)" },
    { opacity: 1, transform: "translateY(0)" }
  ], { id: "section-enter", duration: 190, easing: "cubic-bezier(.2,.75,.25,1)" });
}
document.querySelector("#sideNav").addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-page]");
  if (button) {
    if (toolOperationBusy()) return;
    if (state.calibrationActive && button.dataset.page !== "performance") await stopCalibration(true);
    const content = document.querySelector("#pageContent");
    const previousPage = state.page, previousView = content.dataset.view;
    state.page = button.dataset.page;
    if (state.page === "lighting" && typeof nsLedActive === "function" && nsLedActive()) state.lightingTab = "perKey";
    render();
    // Reloaded shares a page between Quick Settings and Magnetic Switches,
    // and another between My Profiles and Settings.
    if (previousPage !== state.page || previousView !== content.dataset.view) animateWorkArea(content);
  }
});
document
  .querySelector("#quickProfileSelect")
  .addEventListener("change", (event) =>
    switchProfile(Number(event.target.value)),
  );
document
  .querySelector("#quickProfileRename")
  .addEventListener("click", openProfileRename);
document.querySelector("#confirmApplyButton").addEventListener("click", () => {
  confirmApplyReview();
});
document
  .querySelector("#advancedInfoDialog")
  .addEventListener("close", (event) => {
    event.currentTarget.querySelectorAll?.("video").forEach((video) => video.pause());
  });
document
  .querySelector("#confirmCalibrationRecommendation")
  .addEventListener("click", () => {
    closeDialog(document.querySelector("#calibrationRecommendationDialog"));
    openActuationTuning();
    document.querySelector("#calibrationToggle")?.focus();
  });
document
  .querySelector("#profileRenameForm")
  .addEventListener("submit", async (event) => {
    if (event.submitter?.value === "cancel") return;
    event.preventDefault();
    if (await renameProfile(document.querySelector("#quickProfileName").value))
      closeDialog(document.querySelector("#profileRenameDialog"));
  });
document
  .querySelectorAll(".language-select")
  .forEach((select) =>
    select.addEventListener("change", (event) =>
      setLanguage(event.target.value),
    ),
  );
document
  .querySelector("#sidebarThemeSelect")
  .addEventListener("change", (event) => setTheme(event.target.value));
document
  .querySelector("#profileFileInput")
  .addEventListener("change", (event) => {
    const [file] = event.target.files;
    if (file) importProfile(file);
    event.target.value = "";
  });
if (navigator.hid) {
  navigator.hid.addEventListener("disconnect", (event) => {
    if (state.usbSwitchBusy) { log("USB reconnect during Xbox device change"); return; }
    if (event.device === state.knownDevice) state.knownDevice = null;
    if (event.device === state.transport?.device) {
      const disconnected = state.transport;
      if (!state.firmwareBusy && !state.recoveryBusy) detachSaveDraft();
      globalThis.AE64Cloud?.disconnect();
      state.transport = null;
      state.hardware.recovery = null;
      for (const id of ["firmwareUpdateRecommendationDialog", "calibrationRecommendationDialog"]) {
        const dialog = document.querySelector("#" + id);
        if (dialog?.open) closeDialog(dialog);
      }
      syncScanRatePolling();
      disconnected.close().catch(() => {});
      resetFnLightingCapability();
      if (typeof nsLedSession !== "undefined") nsLedSession = null;
      state.livePressDistance = false;
      stopTravelPolling(true);
      stopLightingPolling();
      stopProfilePolling();
      resetCalibrationSession();
      if (state.firmwareBusy) { log("Keyboard USB transition during firmware update"); return; }
      if (state.bootloaderConnected) noteFirmwareRecoveryDisconnect();
      log("Keyboard disconnected");
      render();
      if (!state.recoveryBusy) showToast(state.bootloaderConnected ? "⟦app.RecoveryKeyboardDisconnectedReconnectItToFinishThe⟧" : "⟦app.Ae64ProDisconnected⟧", true);
    }
  });
  navigator.hid.addEventListener("connect", (event) => {
    if (state.usbSwitchBusy || state.recoveryBusy) return;
    if (window.AE64FirmwareReconnect.eligible(event.device)) {
      state.knownDevice = event.device;
      log("Authorized keyboard detected");
      if (!state.firmwareBusy) detectFirmwareRecovery(event.device);
    }
  });
}
mountHero();
Promise.allSettled([loadLanguages(), loadSwitchCatalog()]).finally(
  detectKnownKeyboard,
);

document.querySelector("#openFirmwareTools")?.addEventListener("click", () => { state.page = "firmware"; openWorkspace(); });
window.addEventListener("beforeunload", (event) => { if (state.firmwareBusy || state.fnLightingBusy || state.writeInFlight || state.profileRestoreInFlight || pendingChangeCount()) { event.preventDefault(); event.returnValue = ""; } });
const toolRoute = window.location?.hash?.slice(1);
if (["overview", "keymap", "performance", "advanced", "lighting", "settings", "diagnostics", "about", "gamepad", "firmware"].includes(toolRoute)) { state.page = toolRoute; openWorkspace(); }

function watchPagesRelease(current) {
  let checking = false;
  let warnedAboutDraft = false;
  async function check() {
    if (document.hidden || checking) return;
    checking = true;
    try {
      const manifest = new URL(current.manifest);
      manifest.searchParams.set("check", Date.now().toString(36));
      const response = await fetch(manifest, { cache: "no-store", signal: AbortSignal.timeout(10000) });
      if (!response.ok) return;
      const { release } = await response.json();
      if (typeof release !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,95}$/.test(release) || release === current.id) return;
      const hasDraft = pendingChangeCount();
      if (hasDraft || toolOperationBusy() || state.calibrationActive || state.calibrationBusy || document.querySelector("dialog[open]")) {
        if (hasDraft && !warnedAboutDraft) {
          showToast("⟦app.ADriverUpdateIsReadyApplyOrExport⟧");
          warnedAboutDraft = true;
        }
        return;
      }
      window.location.reload();
    } catch {
      // Keep the running release available if the update check fails.
    } finally {
      checking = false;
    }
  }
  window.addEventListener("pageshow", (event) => { if (event.persisted) check(); });
  document.addEventListener("visibilitychange", check);
  setInterval(check, 60_000);
}
if (globalThis.AE64_PAGES_RELEASE) watchPagesRelease(globalThis.AE64_PAGES_RELEASE);
