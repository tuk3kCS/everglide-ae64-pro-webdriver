"use strict";

const saveUI = {
  hold: false, background: false, progress: "", issue: null, undo: null,
  parked: null, detached: null, restored: false, saved: false, home: false, uploadingGamepad: false
};
const AUTO_APPLY_DELAY = 750;
const saveEqual = (a,b) => JSON.stringify(a) === JSON.stringify(b);
function copyDirty(dirty) {
  return Object.fromEntries(Object.entries(dirty).map(([key,value]) =>
    [key, value instanceof Set ? new Set(value) : value]));
}

// Keep coupled edits together. A safe-mode assignment, switch replacement,
// import, macro, bulk tuning or OS change needs review before any part is sent.
function automaticBlocked() {
  return saveUI.hold || saveUI.issue || saveUI.parked || saveUI.home || state.profileTransfer ||
    state.dirty.settings.has("systemMode") || state.dirty.macro || state.dirty.advanced ||
    state.dirty.advancedRemovals.size || state.switchAssignmentKeys.size ||
    state.dirty.performance.size >= keys.length || state.dirty.mapping.size >= keys.length ||
    [...state.dirty.mapping].some(token => {
      const [layer,id] = token.split(":");
      return [state.hardware.keycodes.get(token), state.profile.keycodes[layer][id]]
        .some(code => code === POWER_ON_SAFE_MODE_KEYCODE || macroSlotFromKeycode(code) !== null);
    });
}
function automaticGamepadReady() {
  return Boolean(pendingGamepad?.auto && canApplyGamepadChange());
}
function automaticDirty() {
  const dirty = copyDirty(state.dirty);
  dirty.settings.delete("reportRate");
  return dirty;
}
function autoApplyReady() {
  return state.autoApply && connected() && !toolOperationBusy() && !state.calibrationActive &&
    !state.calibrationBusy && !state.profileNeedsReload && autoApplyPointer === null &&
    !document.activeElement?.matches?.('#pageContent input[type="number"]') &&
    !document.querySelector("dialog[open]")?.open && pendingChangeCount({writable:true, automatic:true}) > 0;
}
function pauseAutoApply() {
  clearTimeout(state.timers.autoApply);
  state.timers.autoApply = null;
}
function scheduleAutoApply() {
  pauseAutoApply();
  if (!autoApplyReady()) return;
  const transport = state.transport, profile = state.profile, slot = profile.profileIndex;
  state.timers.autoApply = setTimeout(() => {
    state.timers.autoApply = null;
    if (transport === state.transport && profile === state.profile && slot === profile.profileIndex)
      flushAutoApply();
  }, AUTO_APPLY_DELAY);
}
async function flushAutoApply() {
  pauseAutoApply();
  return autoApplyReady() ? applyChanges({automatic:true}) : false;
}
function setAutoApply(enabled) {
  pauseAutoApply();
  if (enabled && pendingChangeCount()) saveUI.hold = true;
  state.autoApply = Boolean(enabled);
  driverStorage.setItem(AUTO_APPLY_KEY, String(state.autoApply));
  renderStatus();
  showToast(!enabled ? "⟦profiles.AutoApplyDisabledChangesWillRemainStagedUntil⟧"
    : saveUI.hold ? "⟦save.held⟧" : !connected() ? "⟦profiles.AutoApplyEnabledConnectTheKeyboardToSave⟧" : "⟦save.hint⟧");
}

// Suppress no-op writes, except explicit bulk operations and potentially
// unconfirmed writes, where equal local data does not establish a baseline.
function pruneCleanEdits() {
  if (state.writeInFlight || state.connecting || state.profileTransfer || saveUI.issue || state.profileRestoreInFlight) return;
  const dirty = state.dirty, draft = state.profile, before = state.original;
  for (const field of dirty.settings)
    if (draft.settings[field] === before.settings[field]) dirty.settings.delete(field);
  // Only compare lighting against a completed read for this slot. Full imports
  // deliberately stage whole lighting tables, including unchanged records.
  if (connected() && lightingReadState.transport === state.transport &&
      lightingReadState.profile === draft.profileIndex && lightingReadState.loaded &&
      !lightingReadState.errors.length && dirty.customLighting.size < keys.length &&
      dirty.decorativeLighting.size < DECORATIVE_COLS) {
    for (const strip of [false, true]) {
      const current = strip ? draft.lighting.decorative : draft.lighting;
      const original = strip ? before.lighting.decorative : before.lighting;
      const base = strip ? "decorativeBase" : "lightingBase";
      const palette = strip ? "decorativePalette" : "lightingPalette";
      if (dirty[base] && saveEqual(current.base, original.base)) dirty[base] = false;
      if (dirty[palette] && saveEqual(current.palette, original.palette)) dirty[palette] = false;
    }
  }
  if (!dirty.macro && dirty.mapping.size < keys.length) {
    for (const token of dirty.mapping) {
      const [layer,id] = token.split(":").map(Number);
      if (state.hardware.keycodes.has(token) &&
          state.hardware.keycodes.get(token) === draft.keycodes[layer][id]) dirty.mapping.delete(token);
    }
  }
  if (dirty.performance.size < keys.length) {
    for (const id of dirty.performance)
      if (!state.switchAssignmentKeys.has(id) && saveEqual(draft.performance[id], before.performance[id])) dirty.performance.delete(id);
  }
}
function renderSaveControls() {
  pruneCleanEdits();
  const busy = toolOperationBusy(), writing = state.writeInFlight;
  const count = pendingChangeCount();
  if (!count && !busy && !saveUI.parked && !saveUI.issue) {
    saveUI.hold = false;
    saveUI.restored = false;
  }
  if (count && !busy) { saveUI.saved = false; saveUI.undo = null; }
  const canUndo = validDiscardUndo();
  const blocked = busy || state.calibrationActive || state.calibrationBusy || state.profileNeedsReload;
  const auto = state.autoApply, online = connected();
  const available = count && !writing && !state.connecting ? buildReviewRows() : [];
  const total = available.length;
  const eligible = auto && online && !blocked && autoApplyPointer === null && !automaticBlocked()
    ? available.filter(row => !row.manual).length : 0;
  const status = document.querySelector("#dirtyStatus");
  const issue = saveUI.issue;
  let message;
  if (state.profileSyncInFlight || state.connecting) message = "⟦pages.ReadingOnboardProfile⟧";
  else if (state.profileNeedsReload && online) message = "⟦pages.WaitingForTheOnboardProfileToFinishLoading⟧";
  else if (writing) message = "⟦pages.WritingToKeyboard⟧ " + saveUI.progress;
  else if (saveUI.parked) message = saveUI.parked.reason || "⟦save.parked⟧";
  else if (issue) message = "⟦save.incomplete¦" + issue.confirmed + "⟧ " +
    (issue.uncertain ? "⟦save.check⟧ " + issue.uncertain + " · " : "") + issue.message;
  else if (canUndo) message = "⟦save.discarded⟧";
  else if (!online) message = count ? "⟦save.offline¦" + (total || count) + "⟧" : "⟦noPendingChanges⟧";
  else if (count && !total) message = "⟦save.unavailable⟧";
  else if (total && saveUI.restored) message = "⟦save.restored¦" + total + "⟧";
  else if (total && eligible) message = "⟦save.queued¦" + eligible + "⟧" +
    (total > eligible ? " · ⟦save.manual¦" + (total-eligible) + "⟧" : "");
  else if (total) message = "⟦save.manual¦" + total + "⟧" + (auto && saveUI.hold ? " · ⟦save.held⟧" : "");
  else if (saveUI.saved) message = state.transport?.nativeAutosave
    ? "⟦profiles.SettingsReadBackTheKeyboardSavesAutomatically⟧" : "⟦save.verified⟧";
  else message = "⟦noPendingChanges⟧";
  status.textContent = message;
  status.classList.toggle("save-error", Boolean(issue || saveUI.parked));
  const review = document.querySelector("#applyButton");
  review.disabled = Boolean(blocked || !total || saveUI.parked || issue?.uncertain);
  review.textContent = writing ? "⟦save.saving⟧" : (issue ? "⟦save.retry⟧" : "⟦save.review⟧") + (total ? " (" + total + ")" : "");
  const discard = document.querySelector("#revertButton");
  discard.disabled = busy || !(count || saveUI.parked || issue);
  discard.textContent = "⟦save.discard⟧";
  const undo = document.querySelector("#undoDiscard");
  undo.hidden = !canUndo;
  undo.disabled = busy;
  const check = document.querySelector("#checkSave");
  check.hidden = !(issue?.uncertain || saveUI.parked) || !online;
  check.disabled = busy;
  const toggle = document.querySelector("#autoApplyToggle");
  toggle.checked = auto;
  toggle.disabled = Boolean(busy && !saveUI.background);
  document.querySelector("#stagedEditsBody").textContent = auto ? "⟦save.hint⟧" : "⟦save.manualHint⟧";
}
