"use strict";

// One transport writer. A background save owns a copy of the requested values.
// Acknowledgements advance only the groups which passed their commit/readback.
function beginSaveBatch(automatic) {
  const transport = state.transport, slot = state.profile.profileIndex;
  const requested = clone(state.profile);
  const work = automatic ? {
    profile: clone(requested), dirty: automaticDirty(),
    switchAssignmentKeys: new Set(), profileTransfer: null,
  } : state;
  const layers = pendingFnLighting().map(layer => ({
    layer, value: clone(fnLightingView.drafts.get(slot + ":" + layer))
  }));
  const gamepad = automatic && automaticGamepadReady() ? gamepadDraft() : null;
  const batch = { work, layers, gamepad, confirmed: 0, attempting: "", setting: null,
    transfer: state.profileTransfer, sent: {} };
  const current = () => state.transport === transport && slot === state.profile.profileIndex;
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  function check() {
    if (!current()) throw new Error("⟦review.changed⟧");
  }
  batch.start = (name, setting = null) => {
    check();
    batch.attempting = name;
    batch.setting = setting;
    saveUI.progress = name;
    renderSaveControls();
  };
  batch.done = () => {
    check();
    batch.confirmed++;
    batch.sent = {};
    batch.attempting = "";
    batch.setting = null;
  };
  batch.performance = ids => {
    check();
    for (const id of ids) {
      const verified = work.profile.performance[id];
      const live = state.profile.performance[id];
      state.original.performance[id] = clone(verified);
      state.hardware.performance.set(id, clone(verified));
      if (automatic) {
        // Preserve fields edited while the previous values were being verified.
        for (const field of Object.keys(verified))
          if (live[field] === requested.performance[id][field]) live[field] = verified[field];
      }
      if (!automatic || (same(live, verified) && !state.switchAssignmentKeys.has(id))) {
        state.dirty.performance.delete(id);
        state.switchAssignmentKeys.delete(id);
      }
    }
    batch.done();
  };
  batch.mapping = tokens => {
    check();
    for (const token of tokens) {
      const [layer,id] = token.split(":").map(Number), value = requested.keycodes[layer][id];
      state.original.keycodes[layer][id] = value;
      state.hardware.keycodes.set(token, value);
      const key = combinationBaseToken(layer, id);
      for (const field of ["macroBases","combinationBases"]) {
        const previous = requested[field]?.[key];
        if (previous === undefined) delete state.original[field]?.[key];
        else (state.original[field] ??= {})[key] = previous;
      }
      if (state.profile.keycodes[layer][id] === value) state.dirty.mapping.delete(token);
    }
    batch.done();
  };
  batch.lighting = (strip, colors) => {
    check();
    const area = profile => strip ? profile.lighting.decorative : profile.lighting;
    const before = area(requested), saved = area(work.profile);
    const live = area(state.profile), base = area(state.original);
    if (colors) {
      const key = strip ? "decorativeLighting" : "customLighting", values = strip ? "perLed" : "perKey";
      for (const id of work.dirty[key]) {
        base[values][id] = saved[values][id];
        base.customEnabled[id] = saved.customEnabled[id];
        if (live[values][id] === before[values][id] && live.customEnabled[id] === before.customEnabled[id])
          state.dirty[key].delete(id);
      }
    } else {
      for (const [field, flag] of [["base", strip ? "decorativeBase" : "lightingBase"],
        ["palette", strip ? "decorativePalette" : "lightingPalette"]]) {
        if (!work.dirty[flag]) continue;
        base[field] = clone(saved[field]);
        if (!automatic || same(live[field], before[field])) {
          // Existing controls close over these objects.
          if (automatic) Object.assign(live[field], saved[field]);
          state.dirty[flag] = false;
        }
      }
    }
    batch.done();
  };
  batch.acceptSetting = field => {
    check();
    state.original.settings[field] = requested.settings[field];
    if (state.profile.settings[field] === requested.settings[field]) state.dirty.settings.delete(field);
    batch.done();
  };
  batch.failed = async error => {
    // A timeout can occur after a setting reached the board. Check it before
    // deciding whether to retry. Never replay uncertain writes automatically.
    if (batch.setting && current() && transport.connected) {
      const {field, read, normalize} = batch.setting;
      try {
        if (await transport.getCurrentConfig() === slot && current()) {
          const observed = normalize(await transport[read]());
          check();
          if (observed === normalize(requested.settings[field]) && field !== "systemMode") {
            batch.acceptSetting(field);
          } else if (observed === normalize(state.original.settings[field])) {
            batch.attempting = "";
          }
        }
      } catch (_) { /* The next successful connection must read it again. */ }
    }
    if (!batch.attempting && !pendingChangeCount() && batch.confirmed > 0) {
      Object.assign(saveUI, {issue:null, saved:true, hold:false});
      return;
    }
    // Keep only the unacknowledged group. A user may have changed a value
    // back to its old baseline while this request was in flight.
    saveUI.issue = { message: error.message, confirmed: batch.confirmed, sent: batch.sent,
      uncertain: batch.attempting || (batch.transfer ? "⟦import⟧" : ""), transfer: Boolean(batch.transfer) };
    saveUI.hold = true;
  };
  return batch;
}
