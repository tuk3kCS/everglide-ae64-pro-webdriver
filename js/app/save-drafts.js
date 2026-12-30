"use strict";

// Drafts live in this tab. Keep data only, never a copied transport or a USB client.
function saveTarget() {
  const info = state.hardware.info;
  const rawId = info?.uidHex || info?.serialHex;
  const id = rawId ? (/^(?:0+|f+)$/i.test(rawId) ? null : rawId) : info?.serial;
  return {device: state.transport?.device, id,
    firmware: [info?.firmware, info?.customFirmware].join("/"),
    slot: Number(state.profile.profileIndex), os: Number(state.original.settings.systemMode)};
}
function matchesSaveTarget(target) {
  const now = saveTarget();
  return target.slot === now.slot && target.os === now.os &&
    (!target.id && !target.device || target.firmware === now.firmware &&
      (target.id ? target.id === now.id : target.device === now.device));
}
function snapshotDraft() {
  // On unplug, HIDDevice.opened may already be false when disconnect fires.
  const led = nsLedSession?.transport === state.transport && nsLedSession?.profile === state.profile.profileIndex
    ? nsLedSession : null;
  const fn = pendingFnLighting().map(layer => {
    const key = fnLightingProfile() + ":" + layer;
    return [key, clone(fnLightingView.drafts.get(key))];
  });
  return {
    target: saveUI.detached?.target || saveTarget(), transport: state.transport, detached: saveUI.detached,
    original: state.original, before: clone(state.original), profile: clone(state.profile),
    dirty: copyDirty(state.dirty), switches: new Set(state.switchAssignmentKeys),
    advanced: clone(state.stagedAdvancedDraft ?? state.advancedDraft), macro: clone(state.macroDraft ?? null),
    transfer: state.profileTransfer, issue: saveUI.issue,
    led: led?.draft && led.saved && !saveEqual(led.draft, led.saved) ? {draft:clone(led.draft), saved:clone(led.saved)} : saveUI.detached?.led,
    fn: fn.length ? fn : saveUI.detached?.fn || [],
    gamepad: pendingGamepad && {meta:{...pendingGamepad}, config:driverStorage.getItem(gamepadDraftKey)}
  };
}
function validDiscardUndo() {
  const d = saveUI.undo;
  return Boolean(d && d.transport === state.transport && d.original === state.original &&
    matchesSaveTarget(d.target) && !pendingChangeCount());
}
function discardAll() {
  if (toolOperationBusy()) return;
  pauseAutoApply();
  const parked = saveUI.parked;
  const undo = snapshotDraft();
  Object.assign(saveUI, {parked:null, detached:null, issue:null, restored:false, hold:false, saved:false, undo:null});
  revertChanges();
  saveUI.undo = Object.assign(undo, {parked});
  renderStatus();
}
function requestDiscard() {
  if (toolOperationBusy()) return;
  pauseAutoApply();
  if (pendingChangeCount() <= 1 && !state.profileTransfer && !saveUI.issue && !saveUI.parked &&
      buildReviewRows().length <= 1) return discardAll();
  const dialog = document.querySelector("#discardDialog");
  const transport = state.transport, profile = state.profile, target = saveTarget();
  dialog.returnValue = "";
  dialog.onclose = () => {
    dialog.onclose = null;
    if (dialog.returnValue !== "discard") return;
    if (transport !== state.transport || profile !== state.profile || !matchesSaveTarget(target))
      return showToast("⟦review.changed⟧", true);
    discardAll();
  };
  openDialog(dialog);
}
function restoreDraftObjects(d) {
  state.switchAssignmentKeys = new Set(d.switches);
  if (d.dirty.advanced) {
    state.stagedAdvancedDraft = clone(d.advanced);
    state.advancedDraft = clone(d.advanced);
  }
  if (d.dirty.macro) state.macroDraft = clone(d.macro);
  if (d.gamepad) {
    pendingGamepad = {...d.gamepad.meta, auto:false};
    if (d.gamepad.config) driverStorage.setItem(gamepadDraftKey, d.gamepad.config);
  }
}
function undoDiscard() {
  if (!validDiscardUndo() || toolOperationBusy()) return;
  const d = saveUI.undo;
  Object.assign(saveUI, {hold:true, restored:true, issue:d.issue, undo:null, parked:d.parked, detached:d.detached});
  state.profile = {...d.profile, selected:state.profile.selected, layer:state.profile.layer};
  state.profileTransfer = d.transfer;
  state.dirty = copyDirty(d.dirty);
  restoreDraftObjects(d);
  if (d.led && nsLedCurrent()) nsLedCurrent().draft = clone(d.led.draft);
  if (connected()) for (const [key, draft] of d.fn) fnLightingView.drafts.set(key, draft);
  render();
}
function detachSaveDraft() {
  pauseAutoApply();
  if (saveUI.parked || state.bootloaderConnected) return;
  const draft = snapshotDraft();
  if (!pendingChangeCount() && !draft.led && !draft.fn.length) {
    saveUI.detached = null;
    return;
  }
  saveUI.detached = {target:draft.target, led:draft.led, fn:draft.fn};
  saveUI.hold = true;
}
function parkBeforeConnect() {
  pauseAutoApply();
  saveUI.undo = null;
  saveUI.saved = false;
  if (!saveUI.parked && (pendingChangeCount() || saveUI.detached?.led || saveUI.detached?.fn.length)) {
    saveUI.parked = snapshotDraft();
    saveUI.hold = true;
  }
  // Start reads with a clean working copy. The read routines skip dirty keys.
  if (saveUI.parked) {
    state.profile = clone(state.original);
    state.original = clone(state.profile);
    clearDirty();
    state.profileTransfer = null;
    state.macroDraft = null;
    fnLightingView.drafts.clear();
    fnLightingView.suspended = null;
    pendingGamepad = null;
  }
  saveUI.detached = null;
}

async function compareParkedDraft() {
  const d = saveUI.parked;
  if (!d) { saveUI.issue = null; return; }
  const transport = state.transport;
  const hold = reason => { d.reason = reason; saveUI.hold = true; };
  if (d.issue?.uncertain && d.dirty.settings.has("systemMode") &&
      Number(d.profile.settings.systemMode) === Number(state.original.settings.systemMode) &&
      !d.dirty.mapping.size && matchesSaveTarget({...d.target,os:Number(state.original.settings.systemMode)}))
    d.target.os = Number(state.original.settings.systemMode);
  if (!matchesSaveTarget(d.target)) return hold("⟦save.wrongTarget¦" + (d.target.slot+1) + "⟧");
  if (d.transfer) return hold("⟦save.reimport⟧");
  const dirty = copyDirty(d.dirty);
  const layers = new Set([...dirty.mapping].map(token => Number(token.split(":")[0])));
  for (const layer of layers) {
    if (await readKeymapLayer(layer) !== keys.length) return hold("⟦save.unread⟧");
    state.original.keycodes[layer] = clone(state.profile.keycodes[layer]);
  }
  if (transport !== state.transport || [...dirty.performance].some(id => !state.hardware.performance.has(id)) ||
      d.led && !nsLedCurrent()?.saved || d.fn.some(([k]) => !fnLightingView.drafts.has(k)) ||
      (dirty.lightingBase || dirty.lightingPalette || dirty.decorativeBase || dirty.decorativePalette ||
        dirty.customLighting.size || dirty.decorativeLighting.size) && lightingReadState.errors.length)
    return hold("⟦save.unread⟧");
  if (await transport.getCurrentConfig() !== d.target.slot || await transport.getSystemMode() !== d.target.os ||
      transport !== state.transport) return hold("⟦save.unread⟧");
  for (const field of dirty.settings) {
    const read = {systemMode:"getSystemMode", sleepTime:"getLightingSleepTime", shake:"getShakeOptimization", reportRate:"getReportRate"}[field];
    if (!read) return hold("⟦save.unread⟧");
    const value = await transport[read]();
    if (transport !== state.transport || value !== state.original.settings[field]) return hold("⟦save.unread⟧");
  }
  const profile = state.profile, source = d.profile, before = d.before;
  // Only replay fields the user edited. For example, an offline actuation edit
  // must not replace the switch, calibration or the device's other thresholds.
  const sent = d.issue?.sent;
  function merge(target, old, edited, fields = Object.keys(edited), attempted) {
    let changed = false;
    for (const key of fields) {
      if (saveEqual(target[key],edited[key])) continue;
      // An explicit reversion differs from the attempted write even when
      // it matches the last acknowledged state. Leave unrelated fields alone.
      if (saveEqual(edited[key],old[key]) &&
          (!attempted || !Object.hasOwn(attempted,key) || saveEqual(attempted[key],old[key]))) continue;
      target[key] = clone(edited[key]);
      changed = true;
    }
    return changed;
  }
  for (const id of dirty.performance) {
    const fields = ["mode","normalPress","normalRelease","rtFirstTouch","rtPress","rtRelease","pressDeadStroke","releaseDeadStroke"];
    if (d.switches.has(id)) fields.push("axisV2Id","axisRangeMax","axisCoefficient");
    if (!merge(profile.performance[id], before.performance[id], source.performance[id], fields, sent?.performance?.[id])) {
      dirty.performance.delete(id); d.switches.delete(id);
    }
  }
  for (const token of dirty.mapping) {
    const [layer,id] = token.split(":");
    if (profile.keycodes[layer][id] === source.keycodes[layer][id]) dirty.mapping.delete(token);
    else profile.keycodes[layer][id] = source.keycodes[layer][id];
    const key = combinationBaseToken(layer,id);
    for (const field of ["macroBases","combinationBases"]) {
      if (source[field]?.[key] == null) delete profile[field][key];
      else profile[field][key] = source[field][key];
    }
  }
  for (const key of dirty.settings) {
    if (profile.settings[key] === source.settings[key]) dirty.settings.delete(key);
    else profile.settings[key] = source.settings[key];
  }
  for (const strip of [false,true]) {
    const area = p => strip ? p.lighting.decorative : p.lighting;
    const live = area(profile), was = area(before), edited = area(source);
    for (const field of ["base","palette"]) {
      const flag = (strip ? "decorative" : "lighting") + (field === "base" ? "Base" : "Palette");
      if (dirty[flag]) dirty[flag] = merge(live[field],was[field],edited[field],undefined,sent?.[flag]);
    }
    const colors = strip ? "perLed" : "perKey";
    const ids = strip ? dirty.decorativeLighting : dirty.customLighting;
    for (const id of ids) {
      if (live.customEnabled[id] === edited.customEnabled[id] && live[colors][id] === edited[colors][id]) ids.delete(id);
      live.customEnabled[id] = edited.customEnabled[id]; live[colors][id] = edited[colors][id];
    }
  }
  if (d.led) {
    const live = nsLedCurrent().draft;
    merge(live, d.led.saved, d.led.draft, ["enabled","effect","brightness","speed","paint","fps","lightingFlags"]
      .filter(k => Object.hasOwn(d.led.draft, k)));
    merge(live.colors, d.led.saved.colors, d.led.draft.colors);
  }
  for (const [key,fn] of d.fn) {
    const live = fnLightingView.drafts.get(key);
    const attempted = sent?.fn && key === d.target.slot + ":" + sent.fn.layer ? sent.fn.value : null;
    if (fn.enabled !== fn.originalEnabled || (attempted && attempted.enabled !== fn.enabled)) live.enabled = fn.enabled;
    live.dirty = merge(live.colors, fn.originalColors, fn.colors, undefined, attempted?.colors) || live.enabled !== live.originalEnabled;
  }
  state.dirty = dirty;
  restoreDraftObjects(d);
  stageFnReleaseMappings();
  Object.assign(saveUI, {parked:null, hold:true, restored:true, issue:null});
}
async function checkSavedChanges() {
  if (toolOperationBusy() || !connected()) return;
  const device = state.transport.device;
  if (!device) return showToast("⟦save.unread⟧", true);
  await connectKeyboard(device);
}
