"use strict";

const gamepadOverview = { transport: null, profileIndex: null, config: null, pending: false, generation: 0, error: "" };
const gamepadDraftKey = (globalThis.AE64_STORAGE_PREFIX || "") + "ae64-gamepad-studio-v1";
let pendingGamepad = null;

function stageGamepadChange(config, previous, { automatic = true } = {}) {
  // The device writes a whole profile. A later slider or binding edit must
  // never promote a pending import (or a restored draft) to automatic.
  if (pendingGamepad && !automatic) pendingGamepad.auto = false;
  if (gamepadConfigurationEqual(config, previous)) return;
  const current = gamepadOverview.transport === state.transport && gamepadOverview.profileIndex === Number(state.profile.profileIndex) ? gamepadOverview.config : null;
  if (!pendingGamepad) {
    pendingGamepad = { original: current || previous, profile: connected() ? Number(state.profile.profileIndex) : null,
      serial: connected() ? state.hardware.info?.serial || null : null, device: state.transport?.device, auto: automatic };
  }
  if (!saveUI.uploadingGamepad && !saveUI.issue?.sent?.gamepad &&
      gamepadConfigurationEqual(config, current || pendingGamepad.original)) pendingGamepad = null;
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

async function applyGamepadChange(transport, profile, snapshot = null) {
  if (!canApplyGamepadChange()) return;
  const config = snapshot || gamepadDraft();
  if (!config) throw new Error("⟦gamepad-overview.TheStagedGamepadProfileIsUnavailable⟧");
  const result = await window.AE64GamepadProtocol.upload(transport, config, {
    profileIndex: profile, resolvePosition: (key) => position(gamepadPhysicalKey(key)),
  });
  if (!result?.verified || transport !== state.transport) throw new Error("⟦gamepad-overview.TheGamepadSaveCouldNotBeVerified⟧");
  if (state.profileTransfer && !result.persistent) throw new Error("⟦gamepad-overview.TheImportedGamepadProfileCouldNotBeVerified⟧");
  rememberGamepadProfile(config, transport);
  if (snapshot) {
    activeGamepadStudio?.acceptBackgroundSave?.(config, transport);
    const next = gamepadDraft();
    if (next && !gamepadConfigurationEqual(config, next)) {
      // The user may even have returned to the old baseline during upload.
      stageGamepadChange(next, config);
      return;
    }
  }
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
    draft = gamepadDraft(), config = active && !matchesGamepadDraftTarget() && !gamepadDraftHasChanges(draft) ? active : draft || active,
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
  const hadDraft = Boolean(pendingGamepad);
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
      else if ((hadDraft || pendingGamepad) && transport === state.transport) renderStatus();
    }
  }
}
function overviewGamepadKeyBadge(key, snapshot = gamepadOverviewSnapshot()) {
  const model = window.AE64GamepadModel,
    physical = model.KEYS.find((item) => item.uiRow === key.uiRow && item.col === key.col),
    binding = snapshot.config?.bindings.find((item) => item.key === physical?.id);
  if (!binding) return "";
  const label = `${model.CONTROL.get(binding.control).label} · ${snapshot.disabled ? "⟦gamepad-overview.GamepadOff⟧" : snapshot.source === "active" ? "⟦gamepad-overview.ActiveControllerAssignment⟧" : "⟦gamepad-overview.LocalControllerDraft⟧"}`;
  return `<span class="overview-controller-badge ${snapshot.disabled ? "inactive" : ""}" title="${esc(label)}">${window.AE64ControllerIcons.html(binding.control)}<span class="sr-only">${esc(label)}</span></span>`;
}
function overviewGamepadSelectedKey(key, snapshot = gamepadOverviewSnapshot()) {
  const model = window.AE64GamepadModel,
    physical = model.KEYS.find((item) => item.uiRow === key.uiRow && item.col === key.col),
    bindings = snapshot.config?.bindings.filter((item) => item.key === physical?.id) || [];
  if (!bindings.length) return "";
  const mode = { controller: "⟦gamepad-overview.ControllerAssignmentsOnly⟧", mixed: "⟦gamepad-overview.KeyboardController⟧", off: "⟦gamepad-overview.GamepadOff2⟧" }[snapshot.config.mode],
    source = snapshot.source === "active" ? "⟦gamepad-overview.ReadFromKeyboard⟧" : "⟦gamepad-overview.LocalDraftApplyToActivate⟧";
  return `<div class="selected-controller-info ${snapshot.disabled ? "inactive" : ""}"><span class="eyebrow">⟦gamepad-overview.ControllerAssignment⟧</span>${bindings.map((binding) => {
    const control = model.CONTROL.get(binding.control), details = control.kind === "button"
      ? "⟦gamepad-overview.FollowsKeyboardActuationAndRapidTrigger⟧"
      : `⟦gamepad-overview.MmResponseMmSwitchTravel¦${binding.startMm.toFixed(2)}¦${binding.endMm.toFixed(2)}¦${model.curvePreset(binding.curve)?.label || "⟦gamepad-overview.Custom⟧"}¦${binding.maxTravelMm.toFixed(2)}⟧`;
    return `<div class="selected-controller-action">${window.AE64ControllerIcons.html(binding.control)}<div><strong>${esc(control.label)}</strong><small>${esc(details)}</small></div></div>`;
  }).join("")}<p>${esc(mode)} · ${esc(source)}${snapshot.disabled ? " ⟦gamepad-overview.OutputDisabled⟧" : ""}</p></div>`;
}
function gamepadOverviewPanel() {
  const snapshot = gamepadOverviewSnapshot(), config = snapshot.config,
    modes = { controller: "⟦gamepad-overview.ControllerAssignmentOnly⟧", mixed: "⟦gamepad-overview.KeyboardController2⟧", off: "⟦gamepad-overview.GamepadOff2⟧" },
    label = snapshot.source === "active" ? "⟦fn-lighting.ReadFromKeyboard⟧" : snapshot.source === "draft" ? "⟦gamepad-overview.LocalDraft⟧" : gamepadOverview.pending ? "⟦gamepad-overview.ReadingKeyboard⟧" : "⟦gamepad-overview.NoControllerProfile⟧",
    explanation = snapshot.source === "active" ? "⟦gamepad-overview.TheseControllerAssignmentsWereReadOrConfirmedOn⟧" : snapshot.source === "draft" ? "⟦gamepad-overview.IconsShowYourSavedLocalDraftOpenGamepad⟧" : "⟦gamepad-overview.ConnectCompatibleCustomFirmwareOrCreateAController⟧",
    assigned = config?.bindings.filter((b) => b.key !== null) || [];
  return `<section class="panel full-span gamepad-overview hidden"><div class="panel-head"><div><h2>⟦gamepad-overview.ControllerKeymaps⟧</h2><p>${explanation}</p></div><span class="badge ${snapshot.source === "active" ? "ready" : ""}">${label}</span></div>${config ? `<div class="gamepad-overview-mode"><strong>${modes[config.mode]}</strong><span>⟦gamepad-overview.Assignments¦${assigned.length}¦${snapshot.disabled ? " ⟦gamepad-overview.OutputDisabled⟧" : ""}⟧</span></div><div class="gamepad-overview-assignments ${snapshot.disabled ? "inactive" : ""}">${assigned.map((binding) => `<span title="${esc(window.AE64GamepadModel.CONTROL.get(binding.control).label)}">${window.AE64ControllerIcons.html(binding.control)}<b>${esc(window.AE64GamepadModel.KEYS[binding.key].label)}</b><small>${esc(binding.control)}</small></span>`).join("") || '<span>⟦gamepad-overview.NoKeysAssigned⟧</span>'}</div>` : ""}<div class="apply-row"><button class="button ghost" data-goto="gamepad" type="button">⟦gamepad-overview.ConfigureGamepad⟧</button>${connected() ? `<button class="button ghost" data-gamepad-overview-refresh type="button" ${gamepadOverview.pending ? "disabled" : ""}>⟦gamepad-overview.ReadControllerAssignments⟧</button>` : ""}</div></section>`;
}
function bindGamepadOverview() {
  if (state.page !== "overview") return;
  document.querySelector("[data-gamepad-overview-refresh]")?.addEventListener("click", () => refreshGamepadOverview(true));
  if (connected() && (gamepadOverview.transport !== state.transport || gamepadOverview.profileIndex !== Number(state.profile?.profileIndex || 0))) refreshGamepadOverview();
}
