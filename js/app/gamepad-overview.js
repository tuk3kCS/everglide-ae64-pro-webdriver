"use strict";

const gamepadOverview = { transport: null, profileIndex: null, config: null, pending: false, generation: 0, error: "" };
const gamepadDraftKey = (globalThis.AE64_STORAGE_PREFIX || "") + "ae64-gamepad-studio-v1";
let pendingGamepad = null;

function stageGamepadChange(config, previous, { automatic = true } = {}) {
  if (gamepadConfigurationEqual(config, previous)) return;
  const current = gamepadOverview.transport === state.transport && gamepadOverview.profileIndex === Number(state.profile.profileIndex) ? gamepadOverview.config : null;
  if (!pendingGamepad) {
    pendingGamepad = { original: current || previous, profile: connected() ? Number(state.profile.profileIndex) : null,
      serial: connected() ? state.hardware.info?.serial || null : null, device: state.transport?.device, auto: false };
  }
  pendingGamepad.auto ||= automatic;
  if (gamepadConfigurationEqual(config, current || pendingGamepad.original)) pendingGamepad = null;
  renderStatus();
}

function matchesGamepadDraftTarget() {
  return Boolean(pendingGamepad && connected() &&
    (pendingGamepad.profile === null || pendingGamepad.profile === Number(state.profile.profileIndex)) &&
    (pendingGamepad.serial ? pendingGamepad.serial === state.hardware.info?.serial :
      !pendingGamepad.device || pendingGamepad.device === state.transport.device));
}

function canApplyGamepadChange() {
  return Boolean(matchesGamepadDraftTarget() && gamepadOverview.transport === state.transport && gamepadOverview.config &&
    gamepadOverview.profileIndex === Number(state.profile.profileIndex) &&
    !gamepadOverview.pending);
}

function saveGamepadBaseline(config) {
  try {
    const saved = JSON.parse(driverStorage.getItem(gamepadDraftKey));
    driverStorage.setItem(gamepadDraftKey, JSON.stringify({ ...saved, ...config, keyboardFingerprint: JSON.stringify([config.mode, config.transport, config.bindings, config.sticks]) }));
  } catch (error) { log("Gamepad draft storage unavailable", error.message); }
  pendingGamepad = null;
}

function revertGamepadChange() {
  if (pendingGamepad) saveGamepadBaseline(canApplyGamepadChange() ? gamepadOverview.config : pendingGamepad.original);
}

function offerSavedGamepadDraft() {
  if (pendingGamepad) return;
  const draft = gamepadDraft();
  if (gamepadDraftHasChanges(draft) && !gamepadConfigurationEqual(draft, window.AE64GamepadModel.emptyProfile()))
    pendingGamepad = { original: window.AE64GamepadModel.emptyProfile(), profile: null, serial: null, device: null, auto: false };
}

function gamepadDraftCanBeEdited() {
  return !pendingGamepad || !connected() || matchesGamepadDraftTarget();
}

async function applyGamepadChange(transport, profile) {
  if (!canApplyGamepadChange()) return;
  const config = gamepadDraft();
  if (!config) throw new Error("The staged gamepad profile is unavailable.");
  const result = await window.AE64GamepadProtocol.upload(transport, config, {
    profileIndex: profile, resolvePosition: (key) => position(gamepadPhysicalKey(key)),
  });
  if (!result?.verified || transport !== state.transport) throw new Error("The gamepad save could not be verified.");
  if (state.profileTransfer && !result.persistent) throw new Error("The imported gamepad profile could not be verified in persistent storage.");
  rememberGamepadProfile(config, transport);
  saveGamepadBaseline(config);
}

function gamepadDraft() {
  try { const value = driverStorage.getItem(gamepadDraftKey);return value ? window.AE64GamepadModel.validate(JSON.parse(value)) : null; }
  catch (_) { return null; }
}
function gamepadConfigurationEqual(a, b) {
  if (!a || !b) return false;
  const fields = (c) => [c.mode, c.transport, c.bindings, c.sticks];
  return JSON.stringify(fields(a)) === JSON.stringify(fields(b));
}
function gamepadDraftHasChanges(draft) {
  if (!draft) return false;
  try {
    const saved = JSON.parse(driverStorage.getItem(gamepadDraftKey));
    return saved.keyboardFingerprint !== JSON.stringify([draft.mode, draft.transport, draft.bindings, draft.sticks]);
  } catch (_) { return true; }
}
function gamepadOverviewSnapshot() {
  const active = connected() && gamepadOverview.transport === state.transport && gamepadOverview.profileIndex === Number(state.profile?.profileIndex || 0) ? gamepadOverview.config : null,
    draft = gamepadDraft(), config = active && !gamepadDraftHasChanges(draft) ? active : draft || active,
    source = active && gamepadConfigurationEqual(config, active) ? "active" : draft ? "draft" : "none";
  return { config, source, disabled: config?.mode === "off" };
}
function rememberGamepadProfile(config, transport) {
  if (transport !== state.transport || !transport?.connected) return;
  gamepadOverview.generation++;gamepadOverview.pending = false;gamepadOverview.transport = transport;
  gamepadOverview.profileIndex = Number(state.profile?.profileIndex || 0);
  gamepadOverview.config = window.AE64GamepadModel.validate(config);gamepadOverview.error = "";
  bindGamepadDraftTarget(transport);
}
function bindGamepadDraftTarget(transport) {
  if (pendingGamepad?.profile === null) {
    pendingGamepad.profile = gamepadOverview.profileIndex;
    pendingGamepad.serial = state.hardware.info?.serial || null;
    pendingGamepad.device = transport.device;
  }
  if (matchesGamepadDraftTarget() && gamepadConfigurationEqual(gamepadDraft(), gamepadOverview.config))
    pendingGamepad = null;
}
async function refreshGamepadOverview(force = false) {
  const transport = state.transport, profileIndex = Number(state.profile?.profileIndex || 0);
  if (!connected() || state.hardware?.info && !state.hardware.info.customFirmware || state.firmwareBusy || state.gamepadBusy || state.fnLightingBusy || state.writeInFlight || state.profileSyncInFlight || state.profileNeedsReload || gamepadOverview.pending || !force && gamepadOverview.transport === transport && gamepadOverview.profileIndex === profileIndex) return;
  const generation = ++gamepadOverview.generation;
  gamepadOverview.pending = true;gamepadOverview.transport = transport;gamepadOverview.config = null;gamepadOverview.error = "";
  gamepadOverview.profileIndex = profileIndex;
  try {
    const result = await window.AE64GamepadProtocol.read(transport);
    if (generation === gamepadOverview.generation && transport === state.transport && transport.connected && profileIndex === Number(state.profile?.profileIndex || 0)) {
      gamepadOverview.config = window.AE64GamepadModel.validate(result.config);
      bindGamepadDraftTarget(transport);
    }
  } catch (error) { if (generation === gamepadOverview.generation) gamepadOverview.error = error.message; }
  finally {
    if (generation === gamepadOverview.generation) {
      gamepadOverview.pending = false;
      if (state.page === "overview" && transport === state.transport) render();
      else if (pendingGamepad && transport === state.transport) renderStatus();
    }
  }
}
function overviewGamepadKeyBadge(key) {
  const snapshot = gamepadOverviewSnapshot(), model = window.AE64GamepadModel,
    physical = model.KEYS.find((item) => item.uiRow === key.uiRow && item.col === key.col),
    binding = snapshot.config?.bindings.find((item) => item.key === physical?.id);
  if (!binding) return "";
  const label = `${model.CONTROL.get(binding.control).label} · ${snapshot.disabled ? "gamepad off" : snapshot.source === "active" ? "active controller assignment" : "local controller draft"}`;
  return `<span class="overview-controller-badge ${snapshot.disabled ? "inactive" : ""}" title="${esc(label)}">${window.AE64ControllerIcons.html(binding.control)}<span class="sr-only">${esc(label)}</span></span>`;
}
function overviewGamepadSelectedKey(key) {
  const snapshot = gamepadOverviewSnapshot(), model = window.AE64GamepadModel,
    physical = model.KEYS.find((item) => item.uiRow === key.uiRow && item.col === key.col),
    bindings = snapshot.config?.bindings.filter((item) => item.key === physical?.id) || [];
  if (!bindings.length) return "";
  const mode = { controller: "Controller assignments only", mixed: "Keyboard + controller", off: "Gamepad off" }[snapshot.config.mode],
    source = snapshot.source === "active" ? "Read from keyboard" : "Local draft · Apply to activate";
  return `<div class="selected-controller-info ${snapshot.disabled ? "inactive" : ""}"><span class="eyebrow">CONTROLLER ASSIGNMENT</span>${bindings.map((binding) => {
    const control = model.CONTROL.get(binding.control), details = control.kind === "button"
      ? "Follows keyboard actuation and Rapid Trigger"
      : `${binding.startMm.toFixed(2)}–${binding.endMm.toFixed(2)} mm · ${model.curvePreset(binding.curve)?.label || "Custom"} response · ${binding.maxTravelMm.toFixed(2)} mm switch travel`;
    return `<div class="selected-controller-action">${window.AE64ControllerIcons.html(binding.control)}<div><strong>${esc(control.label)}</strong><small>${esc(details)}</small></div></div>`;
  }).join("")}<p>${esc(mode)} · ${esc(source)}${snapshot.disabled ? " · output disabled" : ""}</p></div>`;
}
function gamepadOverviewPanel() {
  const snapshot = gamepadOverviewSnapshot(), config = snapshot.config,
    modes = { controller: "Controller assignment only", mixed: "Keyboard + Controller", off: "Gamepad off" },
    label = snapshot.source === "active" ? "READ FROM KEYBOARD" : snapshot.source === "draft" ? "LOCAL DRAFT" : gamepadOverview.pending ? "READING KEYBOARD" : "NO CONTROLLER PROFILE",
    explanation = snapshot.source === "active" ? "These controller assignments were read or confirmed on the connected keyboard." : snapshot.source === "draft" ? "Icons show your saved local draft. Open Gamepad mode and Apply to activate it on the keyboard." : "Connect compatible custom firmware or create a controller profile in Gamepad mode.",
    assigned = config?.bindings.filter((b) => b.key !== null) || [];
  return `<section class="panel full-span gamepad-overview hidden"><div class="panel-head"><div><h2>Controller keymaps</h2><p>${explanation}</p></div><span class="badge ${snapshot.source === "active" ? "ready" : ""}">${label}</span></div>${config ? `<div class="gamepad-overview-mode"><strong>${modes[config.mode]}</strong><span>${assigned.length} assignments${snapshot.disabled ? " · output disabled" : ""}</span></div><div class="gamepad-overview-assignments ${snapshot.disabled ? "inactive" : ""}">${assigned.map((binding) => `<span title="${esc(window.AE64GamepadModel.CONTROL.get(binding.control).label)}">${window.AE64ControllerIcons.html(binding.control)}<b>${esc(window.AE64GamepadModel.KEYS[binding.key].label)}</b><small>${esc(binding.control)}</small></span>`).join("") || '<span>No keys assigned</span>'}</div>` : ""}<div class="apply-row"><button class="button ghost" data-goto="gamepad" type="button">Configure gamepad</button>${connected() ? `<button class="button ghost" data-gamepad-overview-refresh type="button" ${gamepadOverview.pending ? "disabled" : ""}>Read controller assignments</button>` : ""}</div></section>`;
}
function bindGamepadOverview() {
  if (state.page !== "overview") return;
  document.querySelector("[data-gamepad-overview-refresh]")?.addEventListener("click", () => refreshGamepadOverview(true));
  if (connected() && (gamepadOverview.transport !== state.transport || gamepadOverview.profileIndex !== Number(state.profile?.profileIndex || 0))) refreshGamepadOverview();
}
