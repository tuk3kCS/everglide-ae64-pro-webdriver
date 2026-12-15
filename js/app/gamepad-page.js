"use strict";

let activeGamepadStudio = null;
let gamepadStudioTarget = null;
let gamepadStudioSelection = null;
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
    <section class="solution-intro"><span class="eyebrow">PLAY YOUR WAY</span><h2>Choose how your keyboard becomes a controller</h2><p>Use native controller output from custom firmware, or keep factory firmware and run a Windows mapper.</p></section>
    <div class="solution-grid">
      <button type="button" class="solution-card selected" data-gamepad-hardware aria-pressed="true"><span class="solution-icon">⌨</span><span class="badge experimental">CUSTOM FIRMWARE</span><h3 data-i18n="hardwareSolution">Hardware Solution</h3><p>Native Xbox / XInput from the keyboard. Configure analog travel and controller assignments below.</p><strong>Configure hardware →</strong></button>
      <a class="solution-card" href="https://github.com/z750sasr/he-kb-analog-mapper" target="_blank" rel="noopener noreferrer"><span class="solution-icon">◈</span><span class="badge">WINDOWS APP</span><h3 data-i18n="softwareSolution">Software Solution</h3><p>Use Hall Analog Mapper to turn keyboard travel into a virtual Xbox 360 controller while keeping factory firmware.</p><strong>Open the GitHub project ↗</strong></a>
    </div>
    <section class="panel hardware-solution-info"><div><h2>Hardware Solution</h2><p>Four-point curves require custom firmware v0.10. Gamepad changes save to the active onboard profile. Export earlier onboard mappings using the previous driver before upgrading.</p></div><button class="button ghost" type="button" id="openHardwareFirmware">Choose hardware firmware</button></section>
    <section class="gamepad-studio" id="gamepadHardware" aria-label="Hardware Solution controller configuration">${window.AE64GamepadTemplate}</section>
  </div>`;
}
function gamepadPhysicalKey(key) {
  return keys.find((physical) => physical.uiRow === key.uiRow && physical.col === key.col);
}
function gamepadSwitchTravel(key, reported = null) {
  const physical = gamepadPhysicalKey(key); if (!physical) return null;
  const configured = state.profile.performance[physical.id], actual = reported || state.hardware.performance.get(physical.id),
    entry = state.switchCatalog.find((item) => Number(item.axisV2Id) === Number(configured?.axisV2Id || actual?.axisV2Id)),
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
  activeGamepadStudio = window.AE64GamepadStudio.mount(document.querySelector("#gamepadHardware"), {
    storage: driverStorage,
    sharedApply: true,
    selection: sameTarget ? gamepadStudioSelection?.editor : null,
    onDraft: (config, previous, options) => stageGamepadChange(config, previous, options),
    canEdit: () => !state.writeInFlight && gamepadDraftCanBeEdited(),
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
