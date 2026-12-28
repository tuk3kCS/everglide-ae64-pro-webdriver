"use strict";

let reloadedLivePressPosition = null;
let reloadedLivePressSize = null;
const livePressArrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function positionReloadedLivePress(panel, left, top, { remember = true } = {}) {
  const inset = 8;
  const position = {
    left: clamp(left, inset, Math.max(inset, document.documentElement.clientWidth - panel.offsetWidth - inset)),
    top: clamp(top, inset, Math.max(inset, document.documentElement.clientHeight - panel.offsetHeight - inset)),
  };
  panel.style.inset = `${position.top}px auto auto ${position.left}px`;
  if (remember) reloadedLivePressPosition = position;
}

function applyReloadedLivePressSize(panel) {
  if (!reloadedLivePressSize) return;
  const { width, height } = reloadedLivePressSize;
  panel.style.width = `${width}px`;
  panel.style.height = `${height}px`;
  panel.classList.add("resized");
}

function resizeReloadedLivePress(panel, origin, dx, dy) {
  const maxWidth = document.documentElement.clientWidth - 16;
  const maxHeight = document.documentElement.clientHeight - 16;
  reloadedLivePressSize = {
    width: clamp(origin.width - dx, Math.min(248, maxWidth), maxWidth),
    height: clamp(origin.height - dy, Math.min(180, maxHeight), maxHeight),
  };
  applyReloadedLivePressSize(panel);
  positionReloadedLivePress(panel, origin.right - panel.offsetWidth, origin.bottom - panel.offsetHeight);
}

function bindLivePressPointer(handle, start, move) {
  let drag = null;
  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || drag) return;
    const origin = start(event);
    if (!origin) return;
    drag = { pointer: event.pointerId, x: event.clientX, y: event.clientY, origin };
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener("pointermove", (event) => {
    if (event.pointerId === drag?.pointer)
      move(drag.origin, event.clientX - drag.x, event.clientY - drag.y);
  });
  handle.addEventListener("lostpointercapture", () => { drag = null; });
}

function bindLivePressArrows(handle, adjust) {
  handle.addEventListener("keydown", (event) => {
    const direction = livePressArrows[event.key];
    if (!direction) return;
    event.preventDefault();
    const step = event.shiftKey ? 40 : 12;
    adjust(direction[0] * step, direction[1] * step);
  });
}

window.addEventListener("resize", () => {
  const panel = document.querySelector(".reloaded-live-press");
  if (panel?.offsetWidth && reloadedLivePressPosition)
    positionReloadedLivePress(panel, reloadedLivePressPosition.left, reloadedLivePressPosition.top, { remember: false });
});

function paintReloadedLivePress(page) {
  const panel = page.querySelector("#livePressPanel");
  if (!panel) return;
  panel.parentElement.classList.remove("with-live-monitor");
  panel.classList.add("reloaded-live-press");
  panel.setAttribute("aria-label", "⟦livePressDistance⟧");
  page.append(panel);

  const header = panel.querySelector(".panel-head");
  const title = header.querySelector("h2");
  title.innerHTML = '<button type="button" class="live-press-handle" data-keyboard-input="allow" aria-label="⟦panels.MoveLivePressDistancePanelWithArrowKeys⟧" title="⟦panels.DragToMove⟧"><span aria-hidden="true">⠿</span> ⟦livePressDistance⟧</button>';
  const handle = title.firstElementChild;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "button ghost small live-press-close";
  close.dataset.keyboardInput = "allow";
  close.setAttribute("aria-label", "⟦panels.CloseLivePressDistance⟧");
  close.textContent = "×";
  header.append(close);

  const scope = panel.querySelector(".live-press-scope");
  const readout = panel.querySelector(".live-press-readout");
  const valueRow = document.createElement("div");
  valueRow.className = "live-press-value-row";
  valueRow.append(readout.firstElementChild, panel.querySelector("#livePressValue"));
  readout.prepend(valueRow, panel.querySelector(".axis-visual"));
  panel.querySelector("#pressedKeyList").parentElement.classList.add("live-press-pressed");
  panel.append(scope);
  const resize = document.createElement("button");
  resize.type = "button";
  resize.className = "live-press-resize";
  resize.dataset.keyboardInput = "allow";
  resize.setAttribute("aria-label", "⟦panels.ResizeLivePressDistancePanelWithArrowKeys⟧");
  resize.title = "⟦panels.DragToResize⟧";
  panel.prepend(resize);

  applyReloadedLivePressSize(panel);
  if (reloadedLivePressPosition)
    positionReloadedLivePress(panel, reloadedLivePressPosition.left, reloadedLivePressPosition.top, { remember: false });

  const bounds = () => panel.getBoundingClientRect();
  const move = ({ left, top }, dx, dy) => positionReloadedLivePress(panel, left + dx, top + dy);
  bindLivePressPointer(header, (event) => {
    if (close.contains(event.target)) return null;
    panel.classList.add("moving");
    return bounds();
  }, move);
  header.addEventListener("lostpointercapture", () => panel.classList.remove("moving"));
  bindLivePressArrows(handle, (dx, dy) => move(bounds(), dx, dy));
  bindLivePressPointer(resize, bounds, (origin, dx, dy) => resizeReloadedLivePress(panel, origin, dx, dy));
  bindLivePressArrows(resize, (dx, dy) => resizeReloadedLivePress(panel, bounds(), dx, dy));
  close.addEventListener("click", () => {
    page.querySelector("#livePressDistanceToggle").click();
    page.querySelector("#livePressDistanceToggle").focus();
  });
}

const reloadedProfileOrderKey = globalThis.AE64_STORAGE_PREFIX + "onboard-profile-order-v1";
const reloadedProfileDragType = "application/x-ae64-onboard-profile";
let reloadedProfileOrder = [];
try {
  const savedOrder = JSON.parse(driverStorage.getItem(reloadedProfileOrderKey));
  if (Array.isArray(savedOrder)) reloadedProfileOrder = savedOrder;
} catch {
  // The default slot order also works if saved preferences cannot be read.
}

function reloadedProfileSlots() {
  const slots = state.hardware.configIndexes;
  return [...new Set([...reloadedProfileOrder, ...slots])].filter((slot) => slots.includes(slot));
}

function paintReloadedProfiles(page) {
  const panel = page.querySelector(".settings-profile");
  panel.querySelector("#profileName")?.closest("label").remove();
  panel.querySelector("#saveProfileName")?.closest(".apply-row").remove();
  const list = panel.querySelector(".profile-slot-row");
  const slots = reloadedProfileSlots();
  const active = Number(state.profile.profileIndex);
  const name = (slot) => localeLiteral(state.hardware.configNames[slot]) || `⟦profileNumber¦${slot + 1}⟧`;
  panel.querySelector("h2").textContent = "⟦panels.OnboardProfiles⟧";
  panel.querySelector(".panel-head p").textContent =
    "⟦panels.ClickToActivateAProfileDragCardsTo⟧";
  page.querySelector("#exportProfile small").textContent = connected() ? "⟦panels.ActiveProfileOrFullKeyboard⟧" : "⟦downloadWorkspace⟧";
  page.querySelector("#importProfile small").textContent = "⟦panels.OpenAProfileOrFullKeyboardBackup⟧";
  panel.querySelector(".panel-head").after(list);
  list.setAttribute("aria-label", "⟦panels.OnboardProfiles⟧");
  list.innerHTML = slots.map((slot, index) => `
    <div class="reloaded-profile-card${slot === active ? " active" : ""}" data-reloaded-slot="${slot}" draggable="true">
      <button class="reloaded-profile-load" type="button" data-load-profile="${slot}" aria-pressed="${slot === active}"
        data-keyboard-input="allow" aria-label="⟦panels.ActivateOnboardSlot¦${esc(name(slot))}¦${slot + 1}⟧">
        <span class="reloaded-profile-icon" aria-hidden="true">⌨</span>
        <span class="reloaded-profile-label"><b>${esc(name(slot))}</b><small>⟦panels.Slot¦${slot + 1}¦${slot === active ? " ⟦panels.Active⟧" : ""}⟧</small></span>
      </button>
      <div class="reloaded-profile-move">
        <button type="button" data-swap-profile="${slots[index - 1] ?? ""}" ${index === 0 ? "disabled" : ""}
          data-keyboard-input="allow" aria-label="⟦panels.MoveEarlier¦${esc(name(slot))}⟧" title="⟦panels.MoveEarlier2⟧">↑</button>
        <button type="button" data-swap-profile="${slots[index + 1] ?? ""}" ${index === slots.length - 1 ? "disabled" : ""}
          data-keyboard-input="allow" aria-label="⟦panels.MoveLater¦${esc(name(slot))}⟧" title="⟦panels.MoveLater2⟧">↓</button>
      </div>
      <span class="reloaded-profile-grip" aria-hidden="true" title="⟦panels.DragToReorderOrSaveACopy⟧">⠿</span>
    </div>`).join("");

  function swap(source, target, restoreFocus = false) {
    if (toolOperationBusy() || source === target || !slots.includes(source) || !slots.includes(target)) return;
    const order = [...slots];
    const from = order.indexOf(source), to = order.indexOf(target);
    [order[from], order[to]] = [order[to], order[from]];
    reloadedProfileOrder = order;
    try {
      driverStorage.setItem(reloadedProfileOrderKey, JSON.stringify(order));
      showToast(`⟦panels.SwappedAndInMyProfiles¦${name(source)}¦${name(target)}⟧`);
    } catch {
      showToast("⟦panels.ProfileOrderChangedForThisSessionBrowserStorage⟧", true);
    }
    render();
    if (restoreFocus) page.querySelector(`[data-load-profile="${source}"]`)?.focus();
  }

  let dragged = null;
  function clearDrag() {
    page.querySelector(".reloaded-inactive-profiles")?.classList.remove("drop-target");
    list.querySelector(".dragging")?.classList.remove("dragging");
    list.querySelector(".drop-target")?.classList.remove("drop-target");
    dragged = null;
  }
  for (const card of list.querySelectorAll("[data-reloaded-slot]")) {
    const slot = Number(card.dataset.reloadedSlot);
    card.querySelector("[data-load-profile]").addEventListener("click", () => {
      if (slot !== Number(state.profile.profileIndex)) switchProfile(slot);
    });
    for (const button of card.querySelectorAll("[data-swap-profile]:enabled"))
      button.addEventListener("click", () => swap(slot, Number(button.dataset.swapProfile), true));
    card.addEventListener("dragstart", (event) => {
      if (toolOperationBusy() || event.target.closest("[data-swap-profile]")) return event.preventDefault();
      event.dataTransfer.setData(reloadedProfileDragType, String(slot));
      event.dataTransfer.effectAllowed = "copyMove";
      dragged = slot;
      card.classList.add("dragging");
    });
    card.addEventListener("dragover", (event) => {
      const onboard = dragged !== null && dragged !== slot && event.dataTransfer.types.includes(reloadedProfileDragType);
      const inactive = event.dataTransfer.types.includes(inactiveProfileDragType) && connected() && !pendingChangeCount();
      if (toolOperationBusy() || (!onboard && !inactive)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      card.classList.add("drop-target");
    });
    card.addEventListener("dragleave", (event) => {
      if (!card.contains(event.relatedTarget)) card.classList.remove("drop-target");
    });
    card.addEventListener("drop", (event) => {
      const inactive = event.dataTransfer.getData(inactiveProfileDragType);
      if (inactive) {
        event.preventDefault();
        clearDrag();
        swapInactiveProfile(inactive, slot);
        return;
      }
      if (dragged === null || event.dataTransfer.getData(reloadedProfileDragType) !== String(dragged)) return;
      event.preventDefault();
      const source = dragged;
      clearDrag();
      swap(source, slot);
    });
    card.addEventListener("dragend", clearDrag);
  }
  paintInactiveProfiles(panel, () => dragged);
  globalThis.AE64Cloud?.paint(panel, () => dragged);
}

function paintReloadedFirmware(page) {
  const grid = page.querySelector(".firmware-page .page-grid");
  const [image, flash] = grid.children;
  image.querySelector("h2").textContent = "⟦panels.ChooseFirmware⟧";
  flash.querySelector("h2").textContent = "⟦panels.ReviewAndFlash⟧";
  const connect = document.createElement("section");
  connect.className = "panel reloaded-firmware-connect";
  connect.innerHTML = '<div class="panel-head"><div><h2>⟦panels.ConnectTheKeyboard⟧</h2><p>⟦panels.SelectYourAe64ProInNormalOrRecovery⟧</p></div></div>';
  const device = flash.querySelector(".firmware-device");
  const button = device.querySelector("#firmwareConnect");
  if (!state.transport?.connected) {
    button.textContent = state.bootloaderConnected ? "⟦panels.ReconnectRecoveryKeyboard⟧" : "⟦connectKeyboard⟧";
    device.querySelector("p").textContent = "⟦panels.UseAUsbDataCableAndChooseThe⟧";
  }
  connect.append(device);
  grid.before(connect);
}

function paintReloadedRecovery(page) {
  paintReloadedFirmware(page);
  const recovery = page.querySelector(".firmware-page");
  const back = document.createElement("button");
  back.id = "exitRecovery";
  back.type = "button";
  back.className = "button ghost";
  back.textContent = "⟦panels.BackToWelcome⟧";
  back.addEventListener("click", returnHome);
  recovery.prepend(back);
}

let reloadedGamepadView = "setup";

function paintReloadedGamepad(page) {
  const studio = page.querySelector("#gamepadHardware");
  const component = activeGamepadStudio;
  const mapping = studio.querySelector(".mapping-card");
  const keyboard = mapping.querySelector(".keyboard-wrap");
  const picker = mapping.querySelector("#controlPicker");
  const grid = studio.querySelector(".workspace-grid");
  const tuning = grid.querySelector(".tuning-card");
  const behavior = grid.querySelector(".behavior-card");
  const diagnostics = studio.querySelector(".reloaded-gamepad-diagnostics");
  const profile = studio.querySelector(".profilebar");
  const status = studio.querySelector(".gp-device-bar");
  studio.classList.add("reloaded-gamepad");
  const fallback = document.createElement("details");
  fallback.className = "panel reloaded-gamepad-options";
  fallback.innerHTML = '<summary data-keyboard-input="allow">⟦panels.FirmwareAndSoftwareOptions⟧</summary>';
  fallback.append(page.querySelector(".hardware-solution-info"), page.querySelector(".solution-grid"));
  page.querySelector(".solution-intro").remove();

  keyboard.classList.add("reloaded-gamepad-board");
  keyboard.tabIndex = 0;
  keyboard.setAttribute("role", "region");
  keyboard.setAttribute("aria-label", "⟦panels.PhysicalKeyboard⟧");
  keyboard.setAttribute("data-keyboard-input", "allow");
  const keyboardPanel = document.createElement("section");
  keyboardPanel.className = "reloaded-gamepad-keyboard";
  const boardHeading = document.createElement("div");
  boardHeading.className = "reloaded-gamepad-keyboard-heading";
  boardHeading.innerHTML = "<h3>⟦panels.PhysicalKeyboard⟧</h3>";
  boardHeading.append(mapping.querySelector(".keyboard-legend"));
  keyboardPanel.append(boardHeading, keyboard);
  const heading = document.createElement("div");
  heading.className = "reloaded-panel-heading";
  heading.innerHTML = `<h2>⟦diagnostics.Gamepad⟧</h2><div class="reloaded-segments" role="group" aria-label="⟦panels.GamepadViews⟧">
    <button type="button" data-gamepad-view="setup" data-keyboard-input="allow" aria-controls="gamepadSetup">⟦panels.SetupMapping⟧</button>
    <button type="button" data-gamepad-view="configuration" data-keyboard-input="allow" aria-controls="gamepadTuning">⟦template.AnalogTuning⟧</button>
    <button type="button" data-gamepad-view="tester" data-keyboard-input="allow" aria-controls="gamepadTester">⟦panels.Tester⟧</button>
  </div>`;
  studio.prepend(heading);
  status.after(keyboardPanel);
  mapping.querySelector(".card-head div > p:last-child").textContent =
    "⟦panels.SelectAPhysicalKeyThenChooseItsController⟧";
  const travel = studio.querySelector("#deviceTravel");
  travel.classList.add("gamepad-travel-note");
  tuning.querySelector("#analogEditor").prepend(travel);

  const setup = document.createElement("div");
  setup.className = "reloaded-gamepad-setup";
  setup.id = "gamepadSetup";
  const enable = document.createElement("section");
  enable.className = "card reloaded-enable-gamepad";
  enable.innerHTML = "<h2>⟦template.ProfileSettings⟧</h2>";
  enable.append(profile, diagnostics);
  setup.append(mapping, enable, fallback);
  grid.before(setup);
  grid.className = "reloaded-gamepad-configuration";
  grid.id = "gamepadTuning";
  grid.append(tuning, behavior);
  const tester = document.createElement("section");
  tester.className = "card reloaded-gamepad-tester";
  tester.id = "gamepadTester";
  tester.innerHTML = '<h2>⟦panels.ControllerTester⟧</h2><p role="status">⟦panels.PressAButtonOnYourControllerToBegin⟧</p><div class="tester-signals"></div>';
  grid.after(tester);

  let frame = 0;
  const testerStatus = tester.querySelector("p");
  const signals = tester.querySelector(".tester-signals");
  let lastSignals = "";
  function readGamepads() {
    if (!tester.isConnected || tester.hidden || tester.closest("#workspace").classList.contains("hidden")) return;
    let gamepads;
    try { gamepads = Array.from(navigator.getGamepads()).filter(Boolean); }
    catch (_) {
      testerStatus.textContent = "⟦panels.TheBrowserDoesNotExposeControllerInputOn⟧";
      signals.replaceChildren();
      return;
    }
    const signature = JSON.stringify(gamepads.map((pad) => [pad.id, pad.axes.map((axis) => axis.toFixed(2)),
      pad.buttons.map((button) => [button.value.toFixed(2), button.pressed])]));
    if (signature !== lastSignals) {
      lastSignals = signature;
      const notice = gamepads.length
        ? "⟦panels.ControllerInputReportedByTheBrowser⟧"
        : "⟦panels.PressAButtonOnAConnectedControllerTo⟧";
      if (testerStatus.textContent !== displayText(notice)) testerStatus.textContent = notice;
      signals.innerHTML = gamepads.map((pad) => `<section class="tester-device"><strong>${esc(pad.id || "⟦diagnostics.Gamepad⟧")}</strong>
        <div class="tester-axes">${pad.axes.map((axis, index) => `<label>⟦mpt.Axis¦${index + 1}⟧<meter min="-1" max="1" value="${axis}"></meter><span>${axis.toFixed(2)}</span></label>`).join("")}</div>
        <div class="tester-buttons">${pad.buttons.map((button, index) => `<span class="${button.pressed ? "pressed" : ""}">B${index + 1} · ${button.value.toFixed(2)}</span>`).join("")}</div>
      </section>`).join("");
    }
    frame = requestAnimationFrame(readGamepads);
  }
  function showView() {
    setup.hidden = reloadedGamepadView !== "setup";
    grid.hidden = reloadedGamepadView !== "configuration";
    tester.hidden = reloadedGamepadView !== "tester";
    keyboardPanel.hidden = status.hidden = !tester.hidden;
    heading.querySelectorAll("[data-gamepad-view]").forEach((button) =>
      button.setAttribute("aria-pressed", String(button.dataset.gamepadView === reloadedGamepadView)));
    cancelAnimationFrame(frame);
    if (!tester.hidden) readGamepads();
  }
  heading.addEventListener("click", (event) => {
    const view = event.target.closest("[data-gamepad-view]")?.dataset.gamepadView;
    if (view) { reloadedGamepadView = view; showView(); }
  });

  const dragType = "application/x-ae64-gamepad-control";
  picker.addEventListener("pointerdown", (event) => {
    const action = event.target.closest("[data-control]");
    if (action) action.draggable = true;
  });
  picker.addEventListener("dragstart", (event) => {
    const action = event.target.closest("[data-control]");
    if (action) event.dataTransfer.setData(dragType, action.dataset.control);
  });
  keyboard.addEventListener("dragover", (event) => {
    if (event.dataTransfer.types.includes(dragType) && event.target.closest("[data-key]")) event.preventDefault();
  });
  keyboard.addEventListener("drop", (event) => {
    const key = event.target.closest("[data-key]");
    if (!key || !event.dataTransfer.types.includes(dragType)) return;
    event.preventDefault();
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

function bindReloadedColorPlane(container, native, eventType = "change") {
  if (!native) return;
  const hsv = rgbToHsv(hexToRgb(native.value));
  const picker = document.createElement("div");
  picker.className = "reloaded-palette-picker";
  picker.dataset.colorSource = native.id;
  picker.innerHTML = `<div class="reloaded-color-plane" role="slider" tabindex="${native.disabled ? -1 : 0}"
    aria-label="⟦panels.ColourBrightnessAndSaturation⟧" aria-valuemin="0" aria-valuemax="100" aria-disabled="${native.disabled}"
    data-keyboard-input="allow"><i></i></div>
    <label class="custom-hue-row"><span>⟦hue⟧</span><input type="range" class="reloaded-hue" min="0" max="360" step="1"
    value="${Math.round(hsv.h)}" data-keyboard-input="allow" ${native.disabled ? "disabled" : ""}></label>`;
  container.prepend(picker);
  const surface = picker.querySelector(".reloaded-color-plane");
  const hue = picker.querySelector(".reloaded-hue");
  function preview() {
    surface.style.setProperty("--hue", hue.value);
    surface.style.setProperty("--saturation", `${hsv.s * 100}%`);
    surface.style.setProperty("--value", `${(1 - hsv.v) * 100}%`);
    surface.setAttribute("aria-valuenow", String(Math.round(hsv.v * 100)));
    surface.setAttribute("aria-valuetext", `⟦panels.SaturationBrightness¦${Math.round(hsv.s * 100)}¦${Math.round(hsv.v * 100)}⟧`);
  }
  function commit() {
    native.value = hsvToHex(Number(hue.value), hsv.s, hsv.v);
    native.dispatchEvent(new Event(eventType, { bubbles: true }));
  }
  preview();
  if (native.disabled) return;
  function updatePointer(event) {
    const rect = surface.getBoundingClientRect();
    hsv.s = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    hsv.v = 1 - clamp((event.clientY - rect.top) / rect.height, 0, 1);
    preview();
  }
  surface.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || native.disabled) return;
    surface.setPointerCapture(event.pointerId);
    updatePointer(event);
  });
  surface.addEventListener("pointermove", (event) => {
    if (surface.hasPointerCapture(event.pointerId)) updatePointer(event);
  });
  surface.addEventListener("pointerup", (event) => {
    if (!surface.hasPointerCapture(event.pointerId)) return;
    updatePointer(event);
    commit();
  });
  surface.addEventListener("keydown", (event) => {
    const directions = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowRight: [1, 0], ArrowLeft: [-1, 0] };
    const direction = directions[event.key];
    if (!direction || native.disabled) return;
    event.preventDefault();
    hsv.s = clamp(hsv.s + direction[0] * 0.05, 0, 1);
    hsv.v = clamp(hsv.v + direction[1] * 0.05, 0, 1);
    commit();
    document.querySelector(`[data-color-source="${native.id}"] .reloaded-color-plane`)?.focus();
  });
  hue.addEventListener("input", preview);
  hue.addEventListener("change", commit);
  return () => {
    Object.assign(hsv, rgbToHsv(hexToRgb(native.value)));
    hue.value = Math.round(hsv.h);
    preview();
  };
}

let stripColorWindowOpen = false;
let stripColorWindowPosition = null;

function positionStripColorWindow(panel, left, top) {
  const viewport = document.documentElement;
  stripColorWindowPosition = {
    left: clamp(left, 8, Math.max(8, viewport.clientWidth - panel.offsetWidth - 8)),
    top: clamp(top, 8, Math.max(8, viewport.clientHeight - panel.offsetHeight - 8)),
  };
  panel.style.inset = `${stripColorWindowPosition.top}px auto auto ${stripColorWindowPosition.left}px`;
}

window.addEventListener("resize", () => {
  const panel = document.querySelector("#stripColorWindow:not([hidden])");
  if (panel && stripColorWindowPosition)
    positionStripColorWindow(panel, stripColorWindowPosition.left, stripColorWindowPosition.top);
});

function paintStripColorWindow(layout) {
  const editor = layout.querySelector(".strip-editor");
  const colors = editor.querySelector(".strip-color-editor");
  const native = colors.querySelector("#stripColor");
  const windowPanel = document.createElement("section");
  windowPanel.id = "stripColorWindow";
  windowPanel.className = "panel strip-color-window";
  windowPanel.setAttribute("aria-label", "⟦panels.LightStripColorPicker⟧");
  windowPanel.setAttribute("data-keyboard-input", "allow");
  windowPanel.hidden = true;
  windowPanel.innerHTML = `<header>
    <button type="button" class="live-press-handle" data-keyboard-input="allow" title="⟦panels.DragOrUseArrowKeysToMove⟧">⟦panels.LightStripColor⟧</button>
    <button type="button" class="dialog-close-button" aria-label="⟦panels.CloseLightStripColorPicker⟧" data-keyboard-input="allow">×</button>
  </header>`;
  const header = windowPanel.firstElementChild;
  const [handle, close] = header.children;
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "button ghost strip-color-toggle";
  toggle.innerHTML = '<span class="rgb-current-swatch" aria-hidden="true"></span> ⟦max-led.LedColor⟧';
  toggle.setAttribute("aria-controls", windowPanel.id);
  toggle.setAttribute("data-keyboard-input", "allow");
  toggle.disabled = native.disabled;
  colors.before(toggle);
  rgbPickerLayout(colors, colors.querySelector(".strip-color-fields"));
  windowPanel.append(colors);
  const apply = document.createElement("button");
  apply.type = "button";
  apply.className = "button primary strip-color-apply";
  apply.textContent = "⟦applyChanges⟧";
  apply.disabled = document.querySelector("#applyButton").disabled;
  apply.setAttribute("data-keyboard-input", "allow");
  apply.addEventListener("click", () => {
    if (!toolOperationBusy()) requestApplyChanges();
  });
  windowPanel.append(apply);
  layout.append(windowPanel);

  const move = ({ left, top }, dx, dy) => positionStripColorWindow(windowPanel, left + dx, top + dy);
  bindLivePressPointer(header, (event) => close.contains(event.target) ? null : windowPanel.getBoundingClientRect(), move);
  bindLivePressArrows(handle, (dx, dy) => move(windowPanel.getBoundingClientRect(), dx, dy));
  const syncPlane = bindReloadedColorPlane(colors, native, "input");
  const syncColor = () => {
    syncPlane?.();
    toggle.style.setProperty("--rgb-swatch", native.value);
  };
  toggle.style.setProperty("--rgb-swatch", native.value);
  colors.addEventListener("change", syncColor);
  native.addEventListener("input", () => toggle.style.setProperty("--rgb-swatch", native.value));
  colors.addEventListener("click", (event) => {
    if (event.target.closest("[data-strip-color-preset]")) syncColor();
  });
  function show(open, focus = false) {
    stripColorWindowOpen = open && !native.disabled;
    windowPanel.hidden = !stripColorWindowOpen;
    toggle.setAttribute("aria-expanded", String(stripColorWindowOpen));
    if (stripColorWindowOpen) {
      const position = stripColorWindowPosition || { left: innerWidth - windowPanel.offsetWidth - 24, top: 90 };
      positionStripColorWindow(windowPanel, position.left, position.top);
      if (focus) handle.focus();
    } else if (focus) toggle.focus();
  }
  toggle.addEventListener("click", () => show(!stripColorWindowOpen, true));
  close.addEventListener("click", () => show(false, true));
  windowPanel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") show(false, true);
  });
  show(stripColorWindowOpen);
}

function paintReloadedLighting(page) {
  const layout = page.querySelector(".lighting-page");
  layout.classList.add("rgb-workspace");
  if (state.lightingTab !== "strip") stripColorWindowOpen = false;
  const preview = layout.querySelector(".unified-lighting-preview");
  const command = layout.querySelector(".lighting-command");
  const nav = layout.querySelector(".lighting-section-nav");
  const top = document.createElement("div");
  top.className = "reloaded-lighting-board";
  const tabs = nav.querySelector(".lighting-tabs");
  const labels = { main: "⟦panels.MainEffects⟧", perKey: "⟦cloud-configs.PerKeyRgb⟧", strip: "⟦lightingDecorative⟧", fn1: "⟦panels.Fn⟧", fn2: "⟦panels.Fn2⟧", fn3: "⟦panels.Fn3⟧" };
  tabs.querySelectorAll("[data-lighting-tab]").forEach((button) => {
    button.textContent = labels[button.dataset.lightingTab] || button.textContent;
    button.setAttribute("data-keyboard-input", "allow");
  });
  const previewHead = preview.querySelector(".panel-head");
  previewHead.firstElementChild.replaceWith(tabs);
  previewHead.classList.add("rgb-preview-toolbar");
  const footer = preview.querySelector(".board-footer");
  if (state.lightingTab === "main") footer.remove();
  else footer.firstElementChild.textContent = state.lightingTab === "strip"
    ? "⟦panels.DragToSelectStripLedsCtrlTogglesSelection⟧"
    : typeof nsLedEditing === "function" && nsLedEditing() && nsLedCurrent().draft.effect ? (nsLedCurrent().draft.effect === 20 ? "⟦panels.ClickAKeyToPreviewARipple⟧" : "⟦panels.LocalPreviewApplyChangesToRunOnThe⟧")
    : typeof nsLedEditing === "function" && nsLedEditing() ? "⟦panels.DragAcrossLedHalvesCtrlTogglesSelection⟧" : "⟦panels.DragToSelectKeysCtrlTogglesSelection⟧";
  top.append(preview);
  layout.prepend(top);
  const title = document.createElement("h2");
  title.className = "reloaded-rgb-title";
  title.textContent = "⟦panels.RgbSettings⟧";
  top.before(title, command);
  layout.append(nav);
  nav.classList.remove("panel");
  nav.classList.add("rgb-sync");
  const fn = layout.querySelector(".fn-lighting-editor");
  if (fn) {
    command.remove();
    previewHead.querySelector(".badge").remove();
    paintReloadedFnColors(fn);
    return;
  }
  if (state.lightingTab !== "strip") paintLightingCommand(command);
  if (layout.querySelector(".ns-led-editor")) {
    const picker = layout.querySelector("#perKeyColorPicker");
    if (picker) rgbPickerLayout(picker, picker.querySelector(".custom-color-details"));
    return;
  }
  const perKey = layout.querySelector(".per-key-editor");
  if (perKey) {
    paintReloadedKeyColors(perKey, layout.querySelector(".matrix-card"));
    return;
  }
  const strip = layout.querySelector(".strip-editor");
  if (strip) {
    top.after(strip);
    strip.classList.add("rgb-editor-panel");
    const stripHeader = strip.querySelector(".panel-head");
    stripHeader.querySelector("h2").textContent = "⟦panels.LedOverrides⟧";
    stripHeader.querySelector("p").remove();
    stripHeader.querySelector(".badge").remove();
    paintStripColorWindow(layout);
    strip.querySelector(".strip-editor-grid").append(strip.querySelector(".apply-row"));
    strip.querySelector("#loadStripLighting").textContent = "⟦panels.ReadOverrides⟧";
    strip.querySelector("#clearStripColor").textContent = "⟦panels.ClearSelected⟧";
    strip.querySelector("#clearAllStripColors").textContent = "⟦panels.ClearAll⟧";
    strip.querySelector("#copyStripColor").textContent = "⟦panels.UseColorOnAllLeds⟧";
    rgbQuietButton(strip.querySelector("#copyStripColor"));
    const stripPower = layout.querySelector(".area-power-panel");
    const stripToggle = stripPower.querySelector(".lighting-power");
    stripToggle.querySelector("b").textContent = "⟦panels.LightStripPower⟧";
    command.querySelector(".lighting-command-controls").append(stripToggle);
    stripPower.remove();
    paintLightingCommand(command);
  }
  paintReloadedRgbEffects(layout);
}

function rgbQuietButton(button) {
  button.classList.remove("primary");
  button.classList.add("ghost");
  button.setAttribute("data-keyboard-input", "allow");
}

function rgbColorCard(title) {
  const card = document.createElement("section");
  card.className = "panel rgb-editor-panel rgb-color-panel";
  const heading = document.createElement("h2");
  heading.textContent = title;
  card.append(heading);
  return card;
}

function rgbPickerLayout(picker, fields) {
  picker.classList.add("rgb-picker-layout");
  fields.classList.add("rgb-entry-fields");
  picker.append(fields.querySelector(".recent-lighting-colors"));
}

function paintReloadedKeyColors(inspector, matrix) {
  inspector.parentElement.classList.add("reloaded-rgb-editors");
  inspector.classList.add("rgb-editor-panel", "rgb-inspector");
  const color = rgbColorCard("⟦panels.KeyColor⟧");
  const picker = inspector.querySelector("#perKeyColorPicker");
  rgbPickerLayout(picker, picker.querySelector(".custom-color-details"));
  picker.querySelector(".custom-color-details > small").remove();
  picker.querySelector("#keyColorSurface").setAttribute("data-keyboard-input", "allow");
  picker.querySelector("#keyColorHue").setAttribute("data-keyboard-input", "allow");
  color.append(picker);
  inspector.before(color);

  const header = inspector.querySelector(".panel-head");
  header.querySelector("h2").textContent = "⟦panels.KeyOverrides⟧";
  header.querySelector("p:not(.per-key-storage-scope)").remove();
  header.querySelector(".badge").remove();
  const slider = inspector.querySelector(".switch-row");
  const label = document.createElement("label");
  label.htmlFor = "keyCustomEnabled";
  label.textContent = "⟦lightingCustomOverride⟧";
  slider.firstElementChild.replaceWith(label);
  const selectedActions = inspector.querySelector(".per-key-color-meta .apply-row");
  inspector.querySelector(".per-key-color-meta").replaceWith(selectedActions);
  inspector.querySelector("#clearKeyColor").textContent = "⟦panels.ClearSelected⟧";
  inspector.querySelector("#copyKeyColor").textContent = "⟦panels.UseColorOnAllKeys⟧";
  const allActions = matrix.querySelector(".apply-row");
  allActions.classList.add("rgb-secondary-actions");
  allActions.querySelector("#loadCustomLighting").textContent = "⟦panels.ReadOverrides⟧";
  allActions.querySelector("#clearAllKeyColors").textContent = "⟦panels.ClearAll⟧";
  inspector.append(allActions);
  matrix.remove();
  inspector.querySelectorAll("button").forEach(rgbQuietButton);
}

function paintReloadedFnColors(editor) {
  editor.classList.add("reloaded-rgb-editors");
  const inspector = editor.querySelector(".panel");
  inspector.classList.add("rgb-editor-panel", "rgb-inspector");
  const [header, selection] = inspector.querySelectorAll(".panel-head");
  const color = rgbColorCard("⟦panels.KeyColor⟧");
  const native = inspector.querySelector("#fnLightingColor");
  const picker = document.createElement("div");
  const fields = document.createElement("div");
  fields.innerHTML = colorChannelInputs("fnLayerRgb", native.value, native.disabled);
  fields.prepend(inspector.querySelector("#fnLightingHex").closest("label"));
  fields.append(inspector.querySelector(".recent-lighting-colors"));
  picker.append(fields);
  rgbPickerLayout(picker, fields);
  color.append(picker);
  inspector.before(color);

  native.hidden = true;
  picker.append(native);
  bindReloadedColorPlane(picker, native);
  bindRgbColorInputs("fnLayerRgb", (rgb) => {
    native.value = rgb;
    native.dispatchEvent(new Event("change", { bubbles: true }));
  }, () => fnLightingView.color);

  header.querySelector("p").remove();
  inspector.querySelector(".fn-lighting-storage").textContent = fnLightingView.caps.persistent
    ? "⟦panels.SavedToThisOnboardProfileWhenApplied⟧"
    : "⟦panels.ColorsLastForTheCurrentPoweredSession⟧";
  const actions = selection.querySelector(".apply-row");
  const black = inspector.querySelector("#fnLightingBlack");
  black.textContent = "⟦panels.TurnSelectedOff⟧";
  actions.append(black);
  selection.replaceWith(actions);
  inspector.querySelector(".fn-lighting-color-row").remove();
  inspector.querySelector(".fn-lighting-actions")?.classList.add("rgb-secondary-actions");
  inspector.querySelectorAll("button").forEach(rgbQuietButton);
}

function rgbSymbol(path) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
}

function bindRgbHint(command, label, input) {
  const tips = {
    lightingOpen: state.lightingTab === "strip"
      ? "⟦panels.TurnTheLightStripAroundTheKeyboardOn⟧"
      : "⟦panels.TurnAllKeyLightsOnOrOffTurning⟧",
    lightingLive: "⟦panels.ShowTheColorsCurrentlyPlayingOnTheKeyboard⟧",
    nsLedEnabled: "⟦panels.SetSeparateColorsForTheTopAndBottom⟧",
    upperLighting: "⟦panels.TurnTheLedsAboveEachSwitchOnOr⟧",
    lowerLighting: "⟦panels.TurnTheLedsBelowEachSwitchOnOr⟧",
  };
  const hint = document.createElement("div");
  hint.className = "rgb-switch-hint";
  hint.id = "rgbHint-" + (input.id || input.dataset.lightOption);
  hint.setAttribute("role", "tooltip");
  hint.textContent = tips[input.id] || label.title;
  hint.hidden = true;
  command.append(hint);
  input.setAttribute("aria-describedby", hint.id);
  label.removeAttribute("title");
  const hide = () => { hint.hidden = true; };
  const show = () => {
    command.querySelectorAll(".rgb-switch-hint").forEach(node => { node.hidden = true; });
    hint.hidden = false;
    const button = label.getBoundingClientRect(), box = command.getBoundingClientRect();
    const center = button.left - box.left + (button.width - hint.offsetWidth) / 2;
    hint.style.left = Math.max(0, Math.min(center, command.clientWidth - hint.offsetWidth)) + "px";
    hint.style.top = (button.bottom - box.top + 5) + "px";
  };
  label.addEventListener("pointerenter", event => { if (event.pointerType === "mouse") show(); });
  label.addEventListener("pointerleave", hide);
  input.addEventListener("focus", () => { if (input.matches(":focus-visible")) show(); });
  input.addEventListener("blur", hide);
  // Switches rebuild the page synchronously. Keep keyboard focus on the
  // replacement control so the next Tab moves to the next setting.
  input.addEventListener("change", () => {
    document.querySelector(`[aria-describedby="${hint.id}"]`)?.focus({ preventScroll: true });
  });
}

let rgbMoreOpen = false;
function paintLightingCommand(command) {
  command.setAttribute("aria-label", "⟦panels.LightingControls⟧");
  command.addEventListener("keydown", event => {
    if (event.key === "Escape") command.querySelectorAll(".rgb-switch-hint").forEach(hint => { hint.hidden = true; });
  });
  const controls = command.querySelector(".lighting-command-controls");
  const symbols = {
    lightingLive: "M2 12h5l3-9 4 18 3-9h5",
    nsLedEnabled: "M4 3h16v7H4zM4 14h16v7H4z",
    1: "M4 20V4h9M4 11h7M13 20v-8m0 3c0-5 7-5 7 0v5",
    2: "M9 17h6m-6 3h6M9 14C9 12 5 11 5 8a7 6 0 0 1 14 0c0 3-4 4-4 6z",
    lightingOpen: "M12 2v10M6 5a9 9 0 1 0 12 0",
    upperLighting: "M4 19h16M12 15V4m-6 6 6-6 6 6",
    lowerLighting: "M4 5h16M12 9v11m-6-6 6 6 6-6",
  };
  const primary = document.createElement("div");
  primary.className = "rgb-switches";
  const extra = document.createElement("div");
  extra.id = "rgbMoreSettings";
  extra.className = "rgb-switches rgb-extra";
  // Move only the controls supplied by the current tab and firmware.
  for (const label of controls.querySelectorAll(".lighting-power")) {
    const input = label.querySelector("input");
    const path = symbols[input.id || input.dataset.lightOption];
    if (path) label.insertAdjacentHTML("afterbegin", rgbSymbol(path));
    input.setAttribute("data-keyboard-input", "allow");
    bindRgbHint(command, label, input);
    if (input.matches("#upperLighting, #lowerLighting, [data-light-option]")) extra.append(label);
    else if (input.id === "lightingOpen") primary.prepend(label);
    else primary.append(label);
  }
  controls.prepend(primary);
  if (!extra.childElementCount) return;

  const more = document.createElement("button");
  more.type = "button";
  more.className = "rgb-more";
  more.setAttribute("data-keyboard-input", "allow");
  more.setAttribute("aria-controls", extra.id);
  more.innerHTML = rgbSymbol("M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z") + "⟦panels.MoreSettings⟧";
  primary.append(more);
  const note = controls.querySelector(".lamp-note");
  if (note) extra.append(note);
  primary.after(extra);
  // Changing a switch renders the whole page again. Keep the drawer open
  // without saving a UI preference into the keyboard profile.
  const show = open => {
    extra.hidden = !open;
    more.setAttribute("aria-expanded", String(open));
  };
  more.addEventListener("click", () => {
    rgbMoreOpen = extra.hidden;
    show(rgbMoreOpen);
  });
  show(rgbMoreOpen);
}

// Static symbols identify the presets without running a second RGB renderer.
const rgbEffectSymbols = [
  ["⟦rgbSymbol.Static⟧", "M12 6a6 6 0 1 0 .01 0M12 2v1m0 18v1M2 12h1m18 0h1M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"],
  ["⟦rgbSymbol.Sweep⟧", "M4 5v14M8 5v14M12 12h10m-4-4 4 4-4 4"],
  ["⟦rgbSymbol.Rows⟧", "M3 4h18M3 8h18M12 12v10m-4-4 4 4 4-4"],
  ["⟦rgbSymbol.Pulse⟧", "M12 9a3 3 0 1 0 .01 0M12 3a9 9 0 1 0 .01 0"],
  ["⟦rgbSymbol.Swirl⟧", "M12 12c2-5 8 0 4 4s-12 0-10-7 14-9 16 2M2 12c0 6 6 10 11 10"],
  ["⟦rgbSymbol.Diagonal⟧", "M3 12l9-9M4 20 20 4m-8 17 9-9"],
  ["⟦rgbSymbol.Curves⟧", "M3 19Q5 6 18 3M9 21Q11 11 21 9m-6 12q1-5 6-6"],
  ["⟦rgbSymbol.Breathe⟧", "M2 12h4l3-8 5 16 3-8h5"],
  ["⟦rgbSymbol.Blocks⟧", "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM15 17h6m-3-3 3 3-3 3"],
  ["⟦rgbSymbol.Fill⟧", "M3 5v14M7 5v14M11 5v14M16 5h5v14h-5z"],
  ["⟦rgbSymbol.Wave⟧", "M2 12Q7 1 12 12t10 0"],
  ["⟦rgbSymbol.Dualwave⟧", "M2 8q5-8 10 0t10 0M2 16q5-8 10 0t10 0"],
  ["⟦rgbSymbol.Shimmer⟧", "M9 4q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8M18 2v6m-3-3h6m-2 10v6m-3-3h6"],
  ["⟦rgbSymbol.Flash⟧", "M14 2 4 14h7l-1 8 10-12h-7z"],
  ["⟦rgbSymbol.Streaks⟧", "M5 3v11m7-7v14m7-18v8M5 18v1m14-4v1"],
  ["⟦rgbSymbol.Spot⟧", "M3 12h6m-4-4h4m-4 8h4m7-9a5 5 0 1 0 .01 0"],
  ["⟦rgbSymbol.Reactive⟧", "M4 11h16v10H4zM12 3v4m-6-3 2 3m10-3-2 3"],
  ["⟦rgbSymbol.Ripple⟧", "M12 10a2 2 0 1 0 .01 0M7 7a7 7 0 0 0 0 10M17 7a7 7 0 0 1 0 10M4 4q-7 8 0 16M20 4q7 8 0 16"],
  ["⟦rgbSymbol.Split⟧", "M2 12h7m-3-4-4 4 4 4m16-4h-7m3-4 4 4-4 4"],
  ["⟦rgbSymbol.Diamond⟧", "M12 2 22 12 12 22 2 12zM12 8l4 4-4 4-4-4z"],
];

function paintEffectGrid(modes, tune) {
  const grid = modes.querySelector(".lighting-mode-grid");
  const buttons = Array.from(grid.querySelectorAll("[data-lighting-mode]"));
  const active = grid.querySelector(".active");
  const strip = state.lightingTab === "strip";
  modes.classList.add("rgb-editor-panel", "reloaded-effects");
  grid.setAttribute("role", "group");
  grid.setAttribute("aria-label", "⟦max-led.EffectPreset⟧");
  modes.querySelector(".panel-head").innerHTML = "<h2>⟦panels.Effects⟧</h2>";
  const description = tune.querySelector(".effect-description");
  if (!active) description.textContent = "⟦panels.CurrentFirmwareEffect⟧";
  grid.before(description);
  for (const [i, button] of buttons.entries()) {
    const { lightingMode: id, lightingTarget: target } = button.dataset;
    const symbol = rgbEffectSymbols[strip ? [0, 1, 7, 18, 4][id] : id];
    const [name, path] = symbol || ["⟦panels.Unlisted⟧", "M7 8a5 5 0 1 1 7 5q-2 1-2 3m0 4v.2"];
    const label = button.querySelector("span").textContent;
    button.title = label + " · " + lightingPreset(target, id).description;
    button.setAttribute("aria-label", label.replace(" *", " experimental") + " " + name);
    button.setAttribute("aria-pressed", String(button === active));
    button.setAttribute("data-keyboard-input", "allow");
    button.innerHTML = `<span>${label}</span>${rgbSymbol(path)}<b>${name}</b>`;
    button.addEventListener("keydown", (event) => {
      const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 }[event.key];
      if (!delta) return;
      event.preventDefault();
      buttons[i + delta]?.focus();
    });
    // Staging an effect synchronously replaces the lighting page.
    button.addEventListener("click", () => {
      document.querySelector(".reloaded-effects [aria-pressed=true]")?.focus({ preventScroll: true });
    });
  }
  if (!strip && grid.querySelector(".experimental")) {
    grid.insertAdjacentHTML("beforeend", '<small class="rgb-effect-key">⟦panels.Experimental⟧</small>');
  }
}

function paintReloadedRgbEffects(layout) {
  const palette = layout.querySelector(".lighting-palette-panel");
  const modes = layout.querySelector(".lighting-mode-panel");
  const tune = layout.querySelector(".lighting-tune-panel");
  const editor = palette.parentElement;
  editor.classList.add("reloaded-rgb-editors");
  palette.classList.add("rgb-editor-panel", "rgb-color-panel");
  palette.querySelector("h2").textContent = "⟦max-led.EffectColor⟧";
  palette.querySelectorAll("[data-palette]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.classList.contains("active")));
    button.setAttribute("data-keyboard-input", "allow");
  });
  const picker = palette.querySelector(".palette-editor");
  rgbPickerLayout(picker, picker.querySelector(".palette-edit-fields"));
  const native = picker.querySelector('input[type="color"]');
  if (native.disabled) {
    const rainbow = document.createElement("p");
    rainbow.className = "rgb-rainbow-note";
    rainbow.innerHTML = '<span class="rgb-current-swatch" aria-hidden="true"></span> ⟦panels.RainbowUsesTheBuiltInSpectrumChooseA⟧';
    picker.prepend(rainbow);
  } else bindReloadedColorPlane(picker, native);
  paintEffectGrid(modes, tune);
  tune.classList.add("reloaded-effect-parameters");
  tune.querySelector(".panel-head").remove();
  if (state.lightingTab === "strip") {
    palette.after(modes);
    modes.append(tune);
  } else {
    palette.append(tune);
  }
}
