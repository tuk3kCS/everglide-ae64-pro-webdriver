"use strict";

let activeGamepadStudio = null;
let gamepadStudioTarget = null;
let gamepadStudioSelection = null;
let inspectorGamepadKey = null;
function disposeGamepadPage() {
  gamepadStudioSelection = state.page === "gamepad" && activeGamepadStudio
    ? { ...gamepadStudioTarget, editor: activeGamepadStudio.getSelection?.() }
    : null;
  activeGamepadStudio?.dispose(); activeGamepadStudio = null;
}
function toolOperationBusy({ allowProfileRestore = false } = {}) {
  return Boolean(state.recoveryBusy || state.firmwareBusy || state.gamepadBusy || state.usbSwitchBusy || state.fnLightingBusy ||
    state.writeInFlight || state.connecting || state.profileSyncInFlight || state.profileRestoreInFlight && !allowProfileRestore);
}
function updateToolShell() {
  const busy = toolOperationBusy();
  document.querySelectorAll("#sideNav button,#quickProfileSelect,#quickProfileRename,#backHomeButton,#sidebarThemeSelect,.language-select,#connectButton,#heroConnect").forEach((node) => { node.disabled = busy; });
  if (state.bootloaderConnected) document.querySelectorAll("#sideNav button,#quickProfileSelect,#quickProfileRename").forEach((node) => { node.disabled = busy || node.dataset?.page !== "firmware"; });
  document.querySelector(".work-actions")?.classList.toggle("hidden", ["recovery", "firmware"].includes(state.page));
  const route = window.AE64_ROUTE_FOR_PAGE?.(state.page) || state.page;
  if (!document.querySelector("#workspace")?.classList.contains?.("hidden") && window.location && window.location.hash !== `#${route}`)
    window.history?.replaceState(null, "", `${window.location.pathname || ""}${window.location.search || ""}#${route}`);
}
function gamepadPage() {
  return `<div class="gamepad-mode-page">
    <section class="solution-intro"><span class="eyebrow">⟦gamepad-page.PlayYourWay⟧</span><h2>⟦gamepad-page.ChooseHowYourKeyboardBecomesAController⟧</h2><p>⟦gamepad-page.UseNativeControllerOutputFromCustomFirmwareOr⟧</p></section>
    <div class="solution-grid">
      <button type="button" class="solution-card selected" data-gamepad-hardware aria-pressed="true"><span class="solution-icon">⌨</span><span class="badge experimental">⟦firmware-page.CustomFirmware2⟧</span><h3 data-i18n="hardwareSolution">⟦hardwareSolution⟧</h3><p>⟦gamepad-page.NativeXboxXinputFromTheKeyboardConfigureAnalog⟧</p><strong>⟦gamepad-page.ConfigureHardware⟧</strong></button>
      <a class="solution-card" href="https://github.com/z750sasr/he-kb-analog-mapper" target="_blank" rel="noopener noreferrer"><span class="solution-icon">◈</span><span class="badge">⟦gamepad-page.WindowsApp⟧</span><h3 data-i18n="softwareSolution">⟦softwareSolution⟧</h3><p>⟦gamepad-page.UseHallAnalogMapperToTurnKeyboardTravel⟧</p><strong>⟦gamepad-page.OpenTheGithubProject⟧</strong></a>
    </div>
    <section class="panel hardware-solution-info"><div><h2>⟦hardwareSolution⟧</h2><p>⟦gamepad-page.FourPointCurvesRequireCustomFirmwareV0Gamepad⟧</p></div><button class="button ghost" type="button" id="openHardwareFirmware">⟦gamepad-page.ChooseHardwareFirmware⟧</button></section>
    <section class="gamepad-studio" id="gamepadHardware" aria-label="⟦gamepad-page.HardwareSolutionControllerConfiguration⟧">${window.AE64GamepadTemplate}</section>
  </div>`;
}
function gamepadPhysicalKey(key) {
  return keys.find((physical) => physical.uiRow === key.uiRow && physical.col === key.col);
}
function gamepadSwitchTravel(key, reported = null) {
  const physical = gamepadPhysicalKey(key); if (!physical) return null;
  const configured = state.profile.performance[physical.id], actual = reported || state.hardware.performance.get(physical.id),
    candidate = state.switchCatalog.find((item) => Number(item.axisV2Id) === Number(configured?.axisV2Id || actual?.axisV2Id)),
    entry = candidate?.origin ? switchForSettings(candidate, configured?.axisV2Id ? configured : actual) : candidate,
    usable = (value) => Number.isInteger(value) && value >= 10 && value <= 10000,
    selected = Number(entry?.axisRangeMax || configured?.axisRangeMax), device = Number(actual?.axisRangeMax),
    maximum = usable(selected) ? (usable(device) ? Math.min(selected, device) : selected) : device;
  return usable(maximum) ? { key: key.id, maxTravelUm: maximum, switchName: entry?.name || "" } : null;
}
function updateHardwareSolutionInfo(capabilities) {
  const supported = Boolean(state.transport?.connected && capabilities?.verified === true && capabilities.curvePoints === true && capabilities.protocolVersion === 1 && capabilities.boardId === 0x0030000a && capabilities.transports?.xinput === true);
  const panel = document.querySelector(".hardware-solution-info");
  if (panel) { panel.hidden = supported; panel.classList.toggle("hidden", supported); }
}
function bindGamepadPage() {
  if (typeof offerSavedGamepadDraft === "function") offerSavedGamepadDraft();
  document.querySelector("[data-gamepad-hardware]")?.addEventListener("click", () => document.querySelector("#gamepadHardware")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  document.querySelector("#openHardwareFirmware")?.addEventListener("click", () => {
    firmwareView.selectedId = "v0.16.2-Safe-Mode";
    firmwareView.loadGeneration++; firmwareView.loading = false; firmwareView.prepared = null; firmwareView.selectionError = "";
    state.page = "firmware"; render();
  });
  gamepadStudioTarget = { transport: state.transport, profile: state.profile?.profileIndex };
  const sameTarget = gamepadStudioSelection?.transport === gamepadStudioTarget.transport &&
    gamepadStudioSelection?.profile === gamepadStudioTarget.profile;
  const inspectorKey = inspectorGamepadKey;
  inspectorGamepadKey = null;
  activeGamepadStudio = window.AE64GamepadStudio.mount(document.querySelector("#gamepadHardware"), {
    storage: driverStorage,
    sharedApply: true,
    // A reverted edit can match the old fingerprint after a lost acknowledgement.
    preserveDraft: typeof matchesGamepadDraftTarget === "function" && matchesGamepadDraftTarget(),
    onKeyboardRender: window.paintReloadedKeyPreview,
    selection: inspectorKey != null ? { key: inspectorKey } : sameTarget ? gamepadStudioSelection?.editor : null,
    onDraft: (config, previous, options) => stageGamepadChange(config, previous, options),
    canEdit: () => (!state.writeInFlight || saveUI.background) && gamepadDraftCanBeEdited(),
    canProbeGamepad: () => Boolean(state.hardware?.info?.customFirmware),
    getTransport: () => state.firmwareBusy || state.bootloaderConnected || state.profileNeedsReload || state.profileSyncInFlight ? null : state.transport,
    getKeyTravel: gamepadSwitchTravel,
    onRead: rememberGamepadProfile, onApplied: rememberGamepadProfile,
    onUsbDeviceChange: changeGamepadUsbDevice,
    usbSwitchRestriction: powerOnSafeModeUsbRestriction,
    onCapabilities: updateHardwareSolutionInfo,
    readKeyTravel: async (key, transport) => gamepadSwitchTravel(key, await transport.getPerformance(position(gamepadPhysicalKey(key)))),
    getUploadOptions: () => ({ resolvePosition: (key) => position(gamepadPhysicalKey(key)), profileIndex: Number(state.profile.profileIndex) }),
    onConnect: () => connectKeyboard(),
    onNavigate: (page) => { if (!toolOperationBusy()) { state.page = page; render(); } },
    notify: showToast,
    onBusy: (busy) => {
      state.gamepadBusy = busy;
      if (busy) { stopPolling(); stopProfilePolling(); clearTimeout(state.timers.autoApply); }
      else if (connected()) startProfilePolling();
      renderStatus();
    },
  });
}
