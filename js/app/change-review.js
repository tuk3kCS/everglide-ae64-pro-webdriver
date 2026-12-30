"use strict";

// Review works on a selection of staged edits. Cancel leaves the draft intact.
// Only confirmation restores excluded fields, before the normal writer takes its snapshot.
function reviewPerformance(rows, id) {
  const before = state.original.performance[id], after = state.profile.performance[id];
  const name = keys[id].n, start = rows.length;
  const changed = field => !Object.is(Number(before[field]), Number(after[field]));
  const enabled = value => [1, 2].includes(Number(value.mode));
  const enabling = !enabled(before) && enabled(after);
  const linked = enabling ? 'rt-' + id : null;
  const add = (fields, label, parent = null, group = null) => {
    rows.push({ label: name + ' · ' + label, parent, group, remove() {
      for (const field of fields) after[field] = before[field];
      if (fields.includes('axisV2Id')) state.switchAssignmentKeys.delete(id);
      if (!state.switchAssignmentKeys.has(id) && !tuning.some(changed))
        state.dirty.performance.delete(id);
    }});
  };
  const tuning = ['mode', 'normalPress', 'normalRelease', 'rtFirstTouch', 'rtPress', 'rtRelease', 'pressDeadStroke', 'releaseDeadStroke'];
  const distance = (field, label, parent = null) => {
    if (changed(field)) add([field], label + ' · ' + before[field] + ' → ' + after[field] + ' mm', parent);
  };
  distance('normalPress', '⟦actuationDistance⟧');
  distance('normalRelease', '⟦normalRelease⟧');
  if (changed('mode')) {
    const mode = value => !enabled(value) ? '⟦status.off⟧' :
      Number(value.mode) === 1 && continuousRtControl(value.mode)
        ? '⟦firmware-page.ContinuousRapidTrigger⟧' : '⟦status.on⟧';
    const continuousOnly = enabled(before) && enabled(after);
    const title = continuousOnly ? '⟦firmware-page.ContinuousRapidTrigger⟧' : '⟦rapidTrigger⟧';
    const stateLabel = value => continuousOnly ? Number(value.mode) === 1 ? '⟦status.on⟧' : '⟦status.off⟧' : mode(value);
    add(['mode'], title + ' · ' + stateLabel(before) + ' → ' + stateLabel(after), null, linked);
  }
  distance('rtFirstTouch', 'RT · ⟦actuationDistance⟧', linked);
  if (!rtIndependentForKey(id) && changed('rtPress') && changed('rtRelease')) {
    add(['rtPress', 'rtRelease'], '⟦rtPress⟧ / ⟦rtRelease⟧ · ' +
      before.rtPress + ' / ' + before.rtRelease + ' → ' + after.rtPress + ' mm', linked);
  } else {
    distance('rtPress', '⟦rtPress⟧', linked);
    distance('rtRelease', '⟦rtRelease⟧', linked);
  }
  distance('pressDeadStroke', '⟦topDeadZone⟧');
  distance('releaseDeadStroke', '⟦bottomDeadZone⟧');
  if (state.switchAssignmentKeys.has(id)) {
    const entry = switchCatalogEntry(after.axisV2Id, after);
    add(['axisV2Id', 'axisRangeMax', 'axisCoefficient'], '⟦profiles.MagneticSwitch¦' +
      (entry?.name || '#' + after.axisV2Id) + (entry?.origin ? ' · ' + switchSourceNote(entry) : '') + '⟧');
  }
  // A bulk copy can explicitly stage an unchanged record.
  if (rows.length === start) add(tuning, '⟦performance⟧');
}

function reviewMappings(rows) {
  const tokens = new Set([...state.dirty.mapping].sort());
  const macro = state.dirty.macro && state.macroDraft;
  const restore = token => {
    const [layer, id] = token.split(':').map(Number);
    const base = combinationBaseToken(layer, id);
    state.profile.keycodes[layer][id] = state.hardware.keycodes.get(token) ?? state.original.keycodes[layer][id];
    for (const field of ['combinationBases', 'macroBases']) {
      const value = state.original[field]?.[base];
      if (value === undefined) delete state.profile[field]?.[base];
      else (state.profile[field] ??= {})[base] = value;
    }
    state.dirty.mapping.delete(token);
  };
  for (const token of tokens) {
    const [layer, id] = token.split(':').map(Number), value = state.profile.keycodes[layer][id];
    const previous = state.hardware.keycodes.get(token) ?? state.original.keycodes[layer][id];
    const linked = [token];
    // A Fn trigger and its forced transparent release layers must travel together.
    if (value >= 0xf100 && value <= 0xf103) {
      for (let i = layer + 1; i < 4; i++)
        if (tokens.delete(i + ':' + id)) linked.push(i + ':' + id);
    }
    const layers = linked.map(t => COMBINATION_LAYER_NAMES[Number(t.split(':')[0])]).join(' / ');
    const activation = macro && !macro.removeSlot && macroSlotFromKeycode(value) === Number(macro.slot);
    rows.push({ label: keys[id].n + ' · ' + layers + ' · ' + keycodeLabel(previous) + ' → ' + keycodeLabel(value)
      + (linked.length > 1 ? ' / ' + keycodeLabel(1) : ''), parent: activation ? 'macro' : null,
      remove: () => linked.forEach(restore) });
  }
}

function reviewLighting(rows, strip) {
  const current = strip ? state.profile.lighting.decorative : state.profile.lighting;
  const original = strip ? state.original.lighting.decorative : state.original.lighting;
  const section = strip ? '⟦lightingDecorative⟧' : '⟦lightingMainKeyboard⟧';
  const base = strip ? 'decorativeBase' : 'lightingBase';
  const palette = strip ? 'decorativePalette' : 'lightingPalette';
  const overrides = strip ? state.dirty.decorativeLighting : state.dirty.customLighting;
  if (state.dirty[base]) {
    const fields = {mode:'⟦lightingMode⟧', brightness:'⟦lightingBrightness⟧', speed:'⟦lightingSpeed⟧',
      direction:'⟦lightingDirection⟧', paletteIndex:'⟦lightingActiveColor⟧', openMode:'⟦lightingPower⟧'};
    const changed = Object.keys(fields).filter(k => original.base[k] !== current.base[k]);
    for (const key of changed) {
      const format = v => key === 'mode' ? 'L' + (Number(v) + 1) +
        (Number(v) >= lightingModeCount(strip ? 1 : 0, strip ? AE64_DECORATIVE_MODE_COUNT : AE64_MAIN_MODE_COUNT) ? ' ⟦profiles.Experimental⟧' : '') : v;
      rows.push({label: section + ' · ' + fields[key] + ' · ' + format(original.base[key]) + ' → ' + format(current.base[key]),
        remove() {
          current.base[key] = original.base[key];
          if (key === 'openMode') current.base.open = original.base.open;
          state.dirty[base] = changed.some(k => current.base[k] !== original.base[k]);
        }});
    }
    if (!changed.length) rows.push({label: section + ' · ⟦lighting⟧', remove() {
      current.base = clone(original.base); state.dirty[base] = false;
    }});
  }
  if (state.dirty[palette]) {
    const changed = current.palette.map((color,i) => color !== original.palette[i] ? i : -1).filter(i => i >= 0);
    for (const i of changed.length ? changed : [-1]) {
      rows.push({label: section + ' · ⟦lightingPalette⟧' + (i < 0 ? '' : ' #' + i + ' · ' + original.palette[i] + ' → ' + current.palette[i]),
        remove() {
          if (i >= 0) current.palette[i] = original.palette[i];
          state.dirty[palette] = changed.some(index => current.palette[index] !== original.palette[index]);
        }});
    }
  }
  const colors = strip ? 'perLed' : 'perKey';
  for (const id of overrides) {
    const color = value => value.customEnabled[id] ? value[colors][id] : '⟦status.off⟧';
    rows.push({label: (strip ? '⟦lightingLed⟧ ' + (id + 1) : keys[id].n + ' · RGB') + ' · ' + color(original) + ' → ' + color(current),
      remove() {
        current[colors][id] = original[colors][id];
        current.customEnabled[id] = original.customEnabled[id];
        overrides.delete(id);
      }});
  }
}

function reviewPerLed(rows) {
  const {draft, saved} = nsLedCurrent();
  const parent = !saved.enabled && draft.enabled ? 'per-led' : null;
  const fields = {enabled:'⟦app.PerLedRgb⟧', effect:'⟦lightingMode⟧', brightness:'⟦lightingBrightness⟧',
    speed:'⟦lightingSpeed⟧', paint:'⟦max-led.MyLedColors⟧', fps:'⟦max-led.RefreshPerSide⟧'};
  const format = value => typeof value === 'boolean' ? value ? '⟦status.on⟧' : '⟦status.off⟧' : value;
  for (const [key, name] of Object.entries(fields)) {
    if (draft[key] === saved[key]) continue;
    const root = key === 'enabled';
    rows.push({label: (root ? '' : '⟦app.PerLedRgb⟧ · ') + name + ' · ' + format(saved[key]) + ' → ' + format(draft[key])
      + (key === 'fps' ? ' Hz' : ''), group: root ? parent : null, parent: root ? null : parent,
      remove() {
        draft[key] = saved[key];
        if (root && saved.enabled) state.lightingTab = 'perKey';
      }});
  }
  const names = keys.flatMap(key => key.n === 'Space' ? [1,2,3,4,5].map(i => 'Space ' + i) : [key.n]);
  draft.colors.forEach((color, index) => {
    const side = index < names.length ? '⟦ns-led.North⟧' : '⟦ns-led.South⟧';
    if (color !== saved.colors[index]) rows.push({label: names[index % names.length] + ' · ' + side + ' · ' + saved.colors[index] + ' → ' + color,
      parent, remove: () => { draft.colors[index] = saved.colors[index]; }});
  });
  for (const [bit, name] of [[1, '⟦firmware-page.KeepEffectOnFn⟧'], [2, pcOffLightingLabel]]) {
    if ((draft.lightingFlags ^ saved.lightingFlags) & bit)
      rows.push({label: name + ' · ' + format(Boolean(draft.lightingFlags & bit)),
        remove: () => { draft.lightingFlags = (draft.lightingFlags & ~bit) | (saved.lightingFlags & bit); }});
  }
}

function reviewFnLighting(rows, layer) {
  const draft = fnLightingView.drafts.get(fnLightingProfile() + ':' + layer);
  const label = '⟦profiles.FnPerKeyRgb¦' + layer + '⟧';
  // A failed write must be reconciled or discarded as a whole layer.
  if (draft.needsRecheck || draft.originalColors.length !== draft.colors.length) {
    rows.push({label, remove: () => revertFnLighting([layer])});
    return;
  }
  const start = rows.length;
  const group = !draft.originalEnabled && draft.enabled ? 'fn-' + layer : null;
  function refresh() {
    if (draft.enabled === draft.originalEnabled && draft.colors.every((c,i) => c === draft.originalColors[i]))
      revertFnLighting([layer]);
  }
  if (draft.enabled !== draft.originalEnabled) {
    rows.push({label: label + ' · ' + (draft.enabled ? '⟦status.on⟧' : '⟦status.off⟧'), group,
      remove() { draft.enabled = draft.originalEnabled; refresh(); }});
  }
  const names = new Map();
  for (const key of keys) fnLightingCellIndexes(key).forEach((i,j,cells) => {
    names.set(i, key.n + (cells.length > 1 ? ' ' + (j+1) : ''));
  });
  draft.colors.forEach((color,i) => {
    if (color !== draft.originalColors[i]) rows.push({
      label: 'Fn' + layer + ' · ' + (names.get(i) ?? '#' + i) + ' · ' + draft.originalColors[i] + ' → ' + color,
      parent: group, remove() { draft.colors[i] = draft.originalColors[i]; refresh(); }
    });
  });
  if (start === rows.length) rows.push({label, remove: () => revertFnLighting([layer])});
}

function buildReviewRows() {
  const rows = [], dirty = state.dirty;
  // An import can replace whole native tables, names and palettes with shared version
  // checks. Never split that transaction or drop its transport/slot guard.
  if (state.profileTransfer) return [{label: '⟦import⟧ · ' + summarizeChanges().join(' · '), remove: revertChanges}];
  for (const id of dirty.performance) reviewPerformance(rows, id);
  const summary = subset => {
    const labels = [];
    summarizeAssignments(labels, {settings: [], advancedRemovals: new Set(), ...subset});
    return labels.join(' · ');
  };
  if (dirty.macro) rows.push({label: summary({macro:true}), group:'macro', remove() {
    dirty.macro = false;
    state.macroDraft = null;
  }});
  const mappings = [];
  reviewMappings(mappings);
  // Keep macro triggers adjacent to the parent that will remove them.
  rows.push(...mappings.filter(row => row.parent), ...mappings.filter(row => !row.parent));
  reviewLighting(rows, false);
  reviewLighting(rows, true);
  // Removing the old assignment is a prerequisite for replacing it. Treat
  // overlapping groups as a single edit so neither half is applied on its own.
  const replacement = dirty.advanced ? advancedDraftKeyIds(state.stagedAdvancedDraft ?? state.advancedDraft) : [];
  const related = new Set();
  if (dirty.advancedRemovals.size) {
    const remaining = new Set(dirty.advancedRemovals);
    const group = ids => {
      const members = new Set(ids.filter(id => remaining.delete(id)));
      if (ids.some(id => replacement.includes(id))) {
        members.forEach(id => related.add(id));
        return;
      }
      if (members.size) rows.push({label: summary({advancedRemovals:members}),
        remove: () => members.forEach(id => dirty.advancedRemovals.delete(id))});
    };
    for (const entry of advancedAssignmentEntries()) if (entry.removing) group(entry.ids);
    for (const id of remaining) group([id]);
  }
  if (dirty.advanced) rows.push({label: summary({advanced:true, advancedRemovals:related}), remove() {
    related.forEach(id => dirty.advancedRemovals.delete(id));
    clearStagedAdvanced();
  }});
  for (const field of dirty.settings) rows.push({manual: ["systemMode","reportRate"].includes(field), label: summary({settings:[field]}), remove() {
    state.profile.settings[field] = state.original.settings[field];
    dirty.settings.delete(field);
  }});
  if (nsLedPending()) {
    const led = [];
    reviewPerLed(led);
    for (const row of led) rows.push({...row, manual:true});
  }
  for (const layer of pendingFnLighting()) reviewFnLighting(rows, layer);
  if (pendingGamepad) rows.push({manual:!automaticGamepadReady(), label:'⟦profiles.GamepadAssignmentsAndTuning⟧', remove:revertGamepadChange});
  return rows;
}

// Labels may omit details (for example gamepad curves or macro events).
// Compare the actual staged values too before committing the selection.
function reviewSnapshot(rows) {
  const {dirty, profile, profileTransfer} = state;
  const led = nsLedCurrent();
  return JSON.stringify({
    rows,
    performance: [...dirty.performance].map(id => [id, profile.performance[id]]),
    mapping: [...dirty.mapping].map(token => {
      const [layer, id] = token.split(':');
      return [token, profile.keycodes[layer][id]];
    }),
    settings: [...dirty.settings].map(k => [k, profile.settings[k]]),
    advanced: dirty.advanced && (state.stagedAdvancedDraft ?? state.advancedDraft),
    removals: [...dirty.advancedRemovals],
    macro: dirty.macro && state.macroDraft,
    lighting: profile.lighting,
    perLed: led?.draft,
    fn: pendingFnLighting().map(layer => fnLightingView.drafts.get(fnLightingProfile() + ':' + layer)),
    gamepad: canApplyGamepadChange() && gamepadDraft(),
    transfer: profileTransfer && {...profileTransfer, transport:undefined},
  });
}

let activeReview = null;
function renderChangeReview(focusIndex = null) {
  const {rows, excluded, history} = activeReview;
  const list = document.querySelector('#applyReviewList');
  const remaining = rows.length - excluded.size;
  const action = document.querySelector('#confirmApplyButton');
  const undo = document.querySelector('#undoReviewRemoval');
  undo.hidden = !history.length;
  const offline = !connected();
  action.disabled = Boolean(remaining && (offline || (pendingGamepad && !canApplyGamepadChange() &&
    (state.profileTransfer || !excluded.has(rows.length-1)))));
  action.textContent = remaining ? '⟦applyChanges⟧ (' + remaining + ')' : '⟦discard⟧ (' + excluded.size + ')';
  action.classList.toggle('primary', Boolean(remaining));
  document.querySelector('#applyReviewDialog [data-i18n="applyReviewWarning"]').hidden = !remaining || offline;
  document.querySelector('#reviewOffline').hidden = !offline;
  document.querySelector('#applyReviewDialog .eyebrow').textContent =
    (offline ? '⟦offlineWorkspace⟧' : remaining ? '⟦writeToKeyboard⟧' : '⟦discard⟧') + ' · ⟦profileNumber¦' + (Number(activeReview.slot) + 1) + '⟧';
  document.querySelector('#reviewStatus').textContent = '⟦review.selection¦' + remaining + '¦' + excluded.size + '⟧';
  list.innerHTML = rows.map(({label, parent, group}, index) => {
    if (excluded.has(index)) return '';
    const count = group ? rows.filter((row, i) => row.parent === group && !excluded.has(i)).length : 0;
    const extra = count ? '⟦review.linked¦' + count + '⟧' : '';
    const title = esc('⟦remove⟧ · ' + label + (extra ? ' · ' + extra : ''));
    return '<li' + (parent ? ' class="review-child"' : '') + '><span>' + esc(label) +
      (extra ? '<small>' + extra + '</small>' : '') + '</span><button type="button" data-remove-edit="' + index +
      '" aria-label="' + title + '" title="' + title + '">×</button></li>';
  }).join('') || '<li>⟦noPendingChanges⟧</li>';
  if (focusIndex !== null) {
    const buttons = [...list.querySelectorAll('button')];
    (buttons.find(b => Number(b.dataset.removeEdit) >= focusIndex) || buttons.at(-1) || undo).focus();
  }
}

function openChangeReview() {
  const dialog = document.querySelector('#applyReviewDialog');
  const rows = buildReviewRows();
  if (!rows.length) return;
  // Acquire the hold before opening. The capturing dialog-close listener
  // runs before onclose for both Escape and Cancel.
  pauseAutoApply();
  saveUI.hold = true;
  renderSaveControls();
  const excluded = new Set(), history = [];
  activeReview = {rows, snapshot: reviewSnapshot(rows), excluded, history, transport:state.transport, profile:state.profile,
    slot:state.profile.profileIndex, original:state.original, transfer:state.profileTransfer};
  document.querySelector('#applyReviewList').onclick = event => {
    const button = event.target.closest('button[data-remove-edit]');
    if (!button || !dialog.open) return;
    const index = Number(button.dataset.removeEdit), group = rows[index].group;
    const removed = [index];
    if (group) rows.forEach((row, i) => {
      if (row.parent === group && !excluded.has(i)) removed.push(i);
    });
    history.push(removed);
    removed.forEach(i => excluded.add(i));
    renderChangeReview(index);
  };
  document.querySelector('#undoReviewRemoval').onclick = () => {
    const removed = history.pop();
    if (!removed) return;
    removed.forEach(i => excluded.delete(i));
    renderChangeReview(removed[0]);
  };
  dialog.onclose = () => {
    // A previous close event may arrive after an immediate reopen.
    if (dialog.open) return;
    activeReview = null;
    dialog.onclose = null;
    document.querySelector('#applyReviewList').onclick = null;
    document.querySelector('#undoReviewRemoval').onclick = null;
  };
  renderChangeReview();
  openDialog(dialog);
  dialog.querySelector('[value="cancel"]').focus({preventScroll:true});
  document.querySelector('#applyReviewList').scrollTop = 0;
}

function confirmApplyReview() {
  const review = activeReview;
  if (!review || toolOperationBusy() || state.profileNeedsReload || state.calibrationActive || state.calibrationBusy) return;
  const dialog = document.querySelector('#applyReviewDialog');
  if (!dialog.open) return;
  closeDialog(dialog);
  activeReview = null;
  // Rebuild closures against the current draft. Do not use old session references
  // after reconnect, slot switch, a new import or an asynchronous profile read.
  const rows = (connected() || review.excluded.size === review.rows.length) && state.transport === review.transport && state.profile === review.profile &&
    state.original === review.original && state.profile.profileIndex === review.slot &&
    state.profileTransfer === review.transfer && buildReviewRows();
  if (!rows || reviewSnapshot(rows) !== review.snapshot) {
    if (state.autoApply) setAutoApply(false);
    showToast('⟦review.changed⟧', true);
    return;
  }
  if (review.excluded.size === rows.length) return discardAll();
  for (const index of review.excluded) rows[index].remove();
  applyChanges();
}

function reviewKeyNames(ids) {
  const labels = [...ids]
    .map((id) => keys[Number(String(id).split(":").at(-1))]?.n)
    .filter(Boolean);
  return labels.length <= 5
    ? labels.join(", ")
    : `⟦profiles.More¦${labels.slice(0, 5).join(", ")}¦${labels.length - 5}⟧`;
}

function summarizeAssignments(changes, dirty) {
  if (dirty.advanced) {
    const draft = state.stagedAdvancedDraft ?? state.advancedDraft;
    if (draft.feature === "SOCD3") changes.push("⟦profiles.ThreeKeySocd⟧ "+tripleDetails(draft));
    else if (draft.feature === "MPT") changes.push(`⟦profiles.Mpt¦${keys[Number(draft.hostId)]?.n || "⟦profiles.HostKey⟧"}¦${multipointDraftDetails(draft)}⟧`);
    else if (draft.feature === "DKS") changes.push(`⟦profiles.Dks¦${keys[Number(draft.hostId)]?.n || "⟦profiles.HostKey⟧"}¦${dksDraftDetails(draft)}⟧`);
    else if (["MT", "TGL", "END"].includes(draft.feature)) changes.push(`${simpleAdvancedSpec(draft.feature).title}: ${keys[Number(draft.hostId)]?.n || "⟦profiles.HostKey⟧"}, ${simpleAdvancedDraftDetails(draft)}`);
    else {
      const keyA = keys[draft.keyAId],
      keyB = keys[draft.keyBId],
      feature = draft.feature === "RS" ? "RS" : "SOCD",
      behavior = feature === "RS" ? "⟦profiles.deeperKeyWins⟧" : SOCD_MODES[Number(draft.socdMode)]?.name || `⟦profiles.Mode¦${draft.socdMode}⟧`;
      changes.push(`⟦profiles.MsDelay¦${feature}¦${keyA?.n || "⟦keyA⟧"}¦${keyB?.n || "⟦keyB⟧"}¦${behavior}¦${Number(draft.delay) || 0}⟧`);
    }
  }
  if (dirty.macro && state.macroDraft)
    changes.push(state.macroDraft.removeSlot
      ? `⟦profiles.MacroClearOnboardSequenceBindingsRemain¦${Number(state.macroDraft.slot)}⟧`
      : `⟦profiles.Macro¦${keys[Number(state.macroDraft.hostId)]?.n || "⟦profiles.HostKey⟧"}¦${macroDraftDetails(state.macroDraft)}⟧`);
  if (dirty.advancedRemovals.size)
    changes.push(
      `⟦profiles.RemoveAdvancedAssignmentsFromKey¦${dirty.advancedRemovals.size}¦${dirty.advancedRemovals.size === 1 ? "" : "⟦grammar.pluralSuffix⟧"}¦${reviewKeyNames(dirty.advancedRemovals)}⟧`,
    );
  for (const field of dirty.settings) {
    const value = state.profile.settings[field];
    if (field === "systemMode")
      changes.push(
        `⟦profiles.SystemMode¦${SYSTEM_MODE_OPTIONS.find((option) => option.value === Number(value))?.label || `⟦profiles.Value¦${value}⟧`}⟧`,
      );
    if (field === "reportRate")
      changes.push(
        `⟦profiles.PollingRateHzKeyboardReconnectRequired¦${(POLLING_RATE_OPTIONS.find((option) => option.value === Number(value))?.hz || value).toLocaleString()}⟧`,
      );
    if (field === "sleepTime")
      changes.push(
        `⟦profiles.RgbSleepMinute¦${value}¦${Number(value) === 1 ? "" : "⟦grammar.pluralSuffix⟧"}⟧`,
      );
    if (field === "shake")
      changes.push(`⟦profiles.ShakeOptimization¦${value ? "⟦status.on⟧" : "⟦status.off⟧"}⟧`);
  }
}

function summarizeChanges() {
  const changes = [];
  if (state.dirty.performance.size)
    changes.push(
      `⟦profiles.PerformanceSettingsKey¦${state.dirty.performance.size}¦${state.dirty.performance.size === 1 ? "" : "⟦grammar.pluralSuffix⟧"}¦${reviewKeyNames(state.dirty.performance)}⟧`,
    );
  if (state.switchAssignmentKeys.size) {
    const assignments = new Map();
    [...state.switchAssignmentKeys].forEach((id) => {
      const performance = state.profile.performance[id],
        profile = switchCatalogEntry(performance.axisV2Id, performance),
        label = profile?.origin
          ? `${profile.name} #${profile.axisV2Id} · ${switchSourceNote(profile)}`
          : profile?.name || `⟦mpt.Axis¦${performance.axisV2Id}⟧`;
      assignments.set(label, (assignments.get(label) || 0) + 1);
    });
    changes.push(
      `⟦profiles.MagneticSwitch¦${[...assignments].map(([label, count]) => `⟦profiles.Key¦${label}¦${count}¦${count === 1 ? "" : "⟦grammar.pluralSuffix⟧"}⟧`).join(", ")}⟧`,
    );
  }
  if (state.dirty.mapping.size)
    changes.push(
      `⟦profiles.KeyAssignmentsMapping¦${state.dirty.mapping.size}¦${state.dirty.mapping.size === 1 ? "" : "⟦grammar.pluralSuffix⟧"}¦${reviewKeyNames(state.dirty.mapping)}⟧`,
    );
  if (state.dirty.lightingBase) {
    const base = state.profile.lighting.base,
      reported = lightingModeCount(0, AE64_MAIN_MODE_COUNT),
      experimental = Number(base.mode) >= reported ? " ⟦profiles.Experimental⟧" : "";
    changes.push(
      `⟦profiles.MainRgbLBrightnessSpeedNorthSouth¦${Number(base.mode) + 1}¦${experimental}¦${base.brightness}¦${base.speed}¦${Number(base.openMode) & LIGHTING_OPEN_MODE.UPPER ? "⟦status.on⟧" : "⟦status.off⟧"}¦${Number(base.openMode) & LIGHTING_OPEN_MODE.LOWER ? "⟦status.on⟧" : "⟦status.off⟧"}⟧`,
    );
  }
  if (state.dirty.lightingPalette)
    changes.push("⟦profiles.MainRgbEightColorPalette⟧");
  if (state.dirty.customLighting.size)
    changes.push(
      `⟦profiles.PerKeyRgbLedOverride¦${state.dirty.customLighting.size}¦${state.dirty.customLighting.size === 1 ? "" : "⟦grammar.pluralSuffix⟧"}⟧`,
    );
  if (state.dirty.decorativeBase) {
    const base = state.profile.lighting.decorative.base;
    changes.push(
      `⟦profiles.Decorative1LBrightnessSpeed¦${Number(base.mode) + 1}¦${base.brightness}¦${base.speed}⟧`,
    );
  }
  if (state.dirty.decorativePalette)
    changes.push("⟦profiles.Decorative1EightColorPalette⟧");
  if (state.dirty.decorativeLighting.size)
    changes.push(
      `⟦profiles.Decorative1PerimeterLedOverride¦${state.dirty.decorativeLighting.size}¦${state.dirty.decorativeLighting.size === 1 ? "" : "⟦grammar.pluralSuffix⟧"}⟧`,
    );
  summarizeAssignments(changes, state.dirty);
  if (typeof nsLedPending === "function" && nsLedPending()) describeLedChanges(changes);
  if (typeof pendingFnLighting === "function")
    for (const layer of pendingFnLighting()) changes.push(`⟦profiles.FnPerKeyRgb¦${layer}⟧`);
  if (typeof canApplyGamepadChange === "function" && canApplyGamepadChange()) changes.push("⟦profiles.GamepadAssignmentsAndTuning⟧");
  const transfer = state.profileTransfer;
  if (transfer?.advanced) changes.push("⟦profiles.RestoreOnboardAdvancedKeys⟧");
  if (transfer?.macros) changes.push("⟦profiles.RestoreOnboardMacroSequences⟧");
  if (transfer?.mainRgb || transfer?.sharedMain) changes.push("⟦profiles.RestoreMainPerKeyRgb⟧");
  if (transfer?.name) changes.push(`⟦profiles.RenameTheOnboardProfileTo¦${localeLiteral(transfer.name)}⟧`);
  return changes;
}
