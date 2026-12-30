"use strict";

let activeGamepadStudio = null;
let gamepadStudioTarget = null;
let gamepadStudioSelection = null;
let inspectorGamepadKey = null;
let gamepadView = "setup";
let stopGamepadTester = null;
function disposeGamepadPage() {
  stopGamepadTester?.();
  stopGamepadTester = null;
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
function isGamepadDemo() {
  const firmware = state.hardware.info?.customFirmware;
  return !connected() || !firmware || !profileHasCurves(firmware);
}
function gamepadPage() {
  const demo = isGamepadDemo();
  return `<section class="gamepad-studio${demo ? " gp-demo" : ""}" id="gamepadHardware" aria-label="⟦gamepad-page.HardwareSolutionControllerConfiguration⟧">
    ${window.AE64GamepadTemplate}
    <details class="panel gp-help">
      <summary data-keyboard-input="allow">⟦panels.FirmwareAndSoftwareOptions⟧</summary>
      <div class="hardware-solution-info">
        <div><h3>⟦hardwareSolution⟧</h3><p>⟦gp.hardwareHelp⟧</p></div>
        <button class="button ghost small" type="button" id="openHardwareFirmware" data-keyboard-input="allow">⟦gamepad-page.ChooseHardwareFirmware⟧</button>
      </div>
      <div class="gp-alternative">
        <div><h3>⟦softwareSolution⟧</h3><p>⟦gamepad-page.UseHallAnalogMapperToTurnKeyboardTravel⟧</p></div>
        <a class="button ghost small" data-keyboard-input="allow" href="https://github.com/z750sasr/he-kb-analog-mapper" target="_blank" rel="noopener noreferrer">⟦gamepad-page.OpenTheGithubProject⟧ ↗</a>
      </div>
    </details>
  </section>`;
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
  const root = document.querySelector("#gamepadHardware");
  const demo = isGamepadDemo();
  root.querySelector("#gamepadDemo").hidden = !demo;
  if (demo) root.querySelector("#resetGamepadDemo").addEventListener("click", () => {
    gamepadView = "setup";
    render();
  });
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
  activeGamepadStudio = window.AE64GamepadStudio.mount(root, {
    demo,
    storage: driverStorage,
    sharedApply: true,
    // A reverted edit can match the old fingerprint after a lost acknowledgement.
    preserveDraft: typeof matchesGamepadDraftTarget === "function" && matchesGamepadDraftTarget(),
    onKeyboardRender: window.paintReloadedKeyPreview,
    selection: inspectorKey != null ? { key: inspectorKey } : sameTarget ? gamepadStudioSelection?.editor : null,
    onDraft: demo ? null : stageGamepadChange,
    canEdit: () => demo || ((!state.writeInFlight || saveUI.background) && gamepadDraftCanBeEdited()),
    canProbeGamepad: () => !demo,
    getTransport: () => state.firmwareBusy || state.bootloaderConnected || state.profileNeedsReload || state.profileSyncInFlight ? null : state.transport,
    getKeyTravel: gamepadSwitchTravel,
    onRead: rememberGamepadProfile, onApplied: rememberGamepadProfile,
    onUsbDeviceChange: changeGamepadUsbDevice,
    usbSwitchRestriction: powerOnSafeModeUsbRestriction,
    onCapabilities: updateHardwareSolutionInfo,
    readKeyTravel: async (key, transport) => gamepadSwitchTravel(key, await transport.getPerformance(position(gamepadPhysicalKey(key)))),
    getUploadOptions: () => ({ resolvePosition: (key) => position(gamepadPhysicalKey(key)), profileIndex: Number(state.profile.profileIndex) }),
    onConnect: () => connectKeyboard(),
    onNavigate: () => {
      if (toolOperationBusy()) return;
      const key = gamepadPhysicalKey(window.AE64GamepadModel.KEYS[activeGamepadStudio.getSelection().key]);
      commitKeySelection(new Set([key.id]), key.id);
      openActuationTuning();
    },
    notify: showToast,
    onBusy: (busy) => {
      state.gamepadBusy = busy;
      if (busy) { stopPolling(); stopProfilePolling(); clearTimeout(state.timers.autoApply); }
      else if (connected()) startProfilePolling();
      renderStatus();
    },
  });
  if (inspectorKey != null || !sameTarget) gamepadView = "setup";
  bindControllerWorkspace(document.querySelector("#gamepadHardware"), activeGamepadStudio);
}

function bindControllerWorkspace(studio, component) {
  const keyboard = studio.querySelector(".keyboard-wrap");
  const picker = studio.querySelector("#controlPicker");
  const expand = studio.querySelector("#gpExpand"), more = studio.querySelector("#gpMore");
  expand.addEventListener("click", () => {
    more.hidden = !more.hidden;
    expand.setAttribute("aria-expanded", String(!more.hidden));
  });
  const tester = studio.querySelector("#gamepadTester");
  let frame = 0;
  const testerStatus = tester.querySelector("p");
  const signals = tester.querySelector(".tester-signals");
  const standardButtons = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "BACK", "START",
    "L3", "R3", "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT"];
  let lastLayout = "", devices = [];
  function renderDevice(pad) {
    const buttons = pad.buttons.map((_, i) => {
      const id = pad.mapping === "standard" && standardButtons[i];
      const label = id ? window.AE64GamepadModel.CONTROL.get(id).label : `B${i + 1}`;
      return `<span title="${esc(label)}"><b aria-label="${esc(label)}">${id ? window.AE64ControllerIcons.html(id) : label}</b><output></output></span>`;
    });
    return `<section class="tester-device"><strong>${esc(localeLiteral(pad.id) || "⟦diagnostics.Gamepad⟧")}</strong>
      <div class="tester-axes">${pad.axes.map((_, i) => `<label>⟦mpt.Axis¦${i + 1}⟧<meter min="-1" max="1"></meter><output></output></label>`).join("")}</div>
      <div class="tester-buttons">${buttons.join("")}</div>
    </section>`;
  }
  function readGamepads() {
    if (!tester.isConnected || tester.hidden || tester.closest("#workspace").classList.contains("hidden")) return;
    let gamepads;
    try { gamepads = Array.from(navigator.getGamepads()).filter(Boolean); }
    catch (_) {
      testerStatus.textContent = "⟦panels.TheBrowserDoesNotExposeControllerInputOn⟧";
      lastLayout = "";
      devices = [];
      signals.replaceChildren();
      return;
    }
    // Keep the meters in place during motion. Rebuild only when the device list changes.
    const layout = JSON.stringify(gamepads.map(pad => [pad.index, pad.id, pad.mapping, pad.axes.length, pad.buttons.length]));
    if (layout !== lastLayout) {
      lastLayout = layout;
      testerStatus.textContent = gamepads.length
        ? "⟦panels.ControllerInputReportedByTheBrowser⟧"
        : "⟦panels.PressAButtonOnAConnectedControllerTo⟧";
      signals.innerHTML = gamepads.map(renderDevice).join("");
      devices = Array.from(signals.children, node => ({
        axes: node.querySelectorAll("meter"),
        buttons: node.querySelectorAll(".tester-buttons > span"),
      }));
    }
    gamepads.forEach((pad, index) => {
      const device = devices[index];
      pad.axes.forEach((axis, i) => {
        const meter = device.axes[i], value = axis.toFixed(2);
        if (meter.nextElementSibling.textContent !== value) {
          meter.value = axis;
          meter.nextElementSibling.textContent = value;
        }
      });
      pad.buttons.forEach((button, i) => {
        const tile = device.buttons[i], value = button.value.toFixed(2);
        tile.classList.toggle("pressed", button.pressed);
        if (tile.lastElementChild.textContent !== value) tile.lastElementChild.textContent = value;
      });
    });
    frame = requestAnimationFrame(readGamepads);
  }

  stopGamepadTester = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };
  function showView() {
    for (const button of studio.querySelectorAll("[data-gamepad-view]")) {
      const active = button.dataset.gamepadView === gamepadView;
      button.setAttribute("aria-pressed", String(active));
      studio.querySelector("#" + button.getAttribute("aria-controls")).hidden = !active;
    }
    studio.querySelector(".gp-board").hidden = studio.querySelector(".assignment-head").hidden = !tester.hidden;
    stopGamepadTester();
    if (!tester.hidden) readGamepads();
  }
  studio.querySelector(".gp-tabs").addEventListener("click", event => {
    const view = event.target.closest("[data-gamepad-view]")?.dataset.gamepadView;
    if (view && view !== gamepadView) { gamepadView = view; showView(); }
  });
  const dragType = "application/x-ae64-gamepad-control";
  let dropKey;
  function highlightDrop(key) {
    if (dropKey === key) return;
    dropKey?.classList.remove("gp-drop");
    dropKey = key;
    dropKey?.classList.add("gp-drop");
  }
  picker.addEventListener("dragend", () => highlightDrop(null));
  picker.addEventListener("dragstart", (event) => {
    const action = event.target.closest("[data-control]");
    if (action) event.dataTransfer.setData(dragType, action.dataset.control);
  });
  keyboard.addEventListener("dragover", (event) => {
    if (!event.dataTransfer.types.includes(dragType)) return;
    highlightDrop(event.target.closest("[data-key]"));
    if (dropKey) event.preventDefault();
  });
  keyboard.addEventListener("dragleave", event => {
    if (dropKey && !dropKey.contains(event.relatedTarget)) highlightDrop(null);
  });
  keyboard.addEventListener("drop", (event) => {
    const key = event.target.closest("[data-key]");
    if (!key || !event.dataTransfer.types.includes(dragType)) return;
    event.preventDefault();
    highlightDrop(null);
    component.assignControl(event.dataTransfer.getData(dragType), Number(key.dataset.key));
  });
  keyboard.addEventListener("contextmenu", (event) => {
    const key = event.target.closest("[data-key].bound");
    if (!key) return;
    event.preventDefault();
    component.removeAssignment(Number(key.dataset.key));
  });
  showView();
}
