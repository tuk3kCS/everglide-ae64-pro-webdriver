"use strict";

// The original AE64 higher-key editor uses one family-06 record for each of
// these modes.  The shared editor below intentionally keeps the controls
// small: a physical host, captured output key values, and the firmware delay.
const SIMPLE_ADVANCED_FEATURES = Object.freeze({
  MT: { title: "Mod-Tap", mode: ADVANCED_MODE.MT, outputs: 2, labels: ["⟦mt-end-toggle.TapKey⟧", "⟦mt-end-toggle.HoldKey⟧"], delayLabel: "⟦mt-end-toggle.HoldThreshold⟧", defaultDelay: 200, video: "assets/tutorial-videos/modtap.webm" },
  TGL: { title: "⟦mt-end-toggle.ToggleKey⟧", mode: ADVANCED_MODE.TGL, outputs: 1, labels: ["⟦mt-end-toggle.ToggleOutput⟧"], delayLabel: "⟦mt-end-toggle.ToggleDelay⟧", defaultDelay: 200, video: "assets/tutorial-videos/toggle.webm" },
  END: { title: "⟦endKey⟧", mode: ADVANCED_MODE.END, outputs: 2, labels: ["⟦mt-end-toggle.PressKey⟧", "⟦mt-end-toggle.ReleaseKey⟧"], delayLabel: "⟦mt-end-toggle.ReleaseDelay⟧", defaultDelay: 0, video: "assets/tutorial-videos/end_key.webm" },
});
// English tutorial copy transcribed from the original driver's advanced-key
// dialog strings in xsyd.top.har (advancedKeyDialogMt/Tgl/End*).
const SIMPLE_ADVANCED_TUTORIALS = Object.freeze({
  MT: {
    title: "⟦mt-end-toggle.MultiTapMt⟧",
    description: "⟦mt-end-toggle.TriggerTwoIndependentFunctionsThroughClickLongPress⟧",
    features: [
      "⟦mt-end-toggle.ClickTriggersTheMainFunctionForExampleShooting⟧",
      "⟦mt-end-toggle.LongPressTriggersTheSecondaryFunctionForExample⟧",
    ],
    tip: "⟦mt-end-toggle.MobaGamesCanUseThisForSmartCasting⟧",
  },
  TGL: {
    title: "⟦mt-end-toggle.ToggleTgl⟧",
    description: "⟦mt-end-toggle.PersistentKeyState⟧",
    features: [
      "⟦mt-end-toggle.ClickOnceToLockTheStateClickAgain⟧",
      "⟦mt-end-toggle.UsefulForAutoShootingAndAutoMovementIn⟧",
    ],
    tip: "⟦mt-end-toggle.ToggleFunctionalityMayViolateNoMacroRulesTurn⟧",
  },
  END: {
    title: "⟦mt-end-toggle.EndTriggerEnd⟧",
    description: "⟦endKeyDescription⟧",
    features: [
      "⟦mt-end-toggle.AdjustableTriggerPointFromToOfReboundTravel⟧",
      "⟦mt-end-toggle.ZeroTravelModeTreatsPhysicalBottomOutAs⟧",
      "⟦mt-end-toggle.DoubleResetCanTriggerTwiceInQuickSuccession⟧",
      "⟦mt-end-toggle.TheOriginalDriverAdvertisesATheoreticalApmIncrease⟧",
    ],
    tip: "⟦mt-end-toggle.TheOriginalExampleTargetsATheoreticalLimitIn⟧",
  },
});
Object.assign(state, { simpleAdvancedKeyPicker: 0 });

function simpleAdvancedSpec(feature) { return SIMPLE_ADVANCED_FEATURES[String(feature).toUpperCase()] || SIMPLE_ADVANCED_FEATURES.MT; }
function simpleAdvancedOutputCodes(feature) {
  const spec = simpleAdvancedSpec(feature);
  if (spec.mode === ADVANCED_MODE.END && typeof dksSupportsExpandedOutputs === "function" && !dksSupportsExpandedOutputs()) return [...MPT_CAPTURED_BASIC_CODES, ...DKS_CAPTURED_LEGACY_EXTENDED_CODES];
  return [...MPT_CAPTURED_BASIC_CODES, ...MPT_CAPTURED_EXTENDED_CODES];
}
function simpleAdvancedOutputAllowed(feature, code) { return Number(code) === 0 || simpleAdvancedOutputCodes(feature).includes(Number(code)); }
function simpleAdvancedHost(host) { return typeof dksHostEligible === "function" ? dksHostEligible(host) : multipointHostEligible(host); }
function simpleAdvancedDefaultDraft(feature, hostId = state.profile.selected) {
  const spec = simpleAdvancedSpec(feature), requested = keys[Number(hostId)], host = simpleAdvancedHost(requested) ? requested : keys.find(simpleAdvancedHost) || keys[0];
  return { feature: Object.keys(SIMPLE_ADVANCED_FEATURES).find((key) => SIMPLE_ADVANCED_FEATURES[key].mode === spec.mode), hostId: host.id, keycodes: Array(spec.outputs).fill(0), delay: spec.defaultDelay };
}
function simpleAdvancedDraftFromRecord(host, record) {
  const mode = Number(record?.mode), feature = Object.keys(SIMPLE_ADVANCED_FEATURES).find((key) => SIMPLE_ADVANCED_FEATURES[key].mode === mode) || "MT", spec = simpleAdvancedSpec(feature);
  return { ...simpleAdvancedDefaultDraft(feature, host.id), keycodes: Array.from({ length: spec.outputs }, (_, index) => Number(record?.keycodes?.[index] ?? (index === 0 ? record?.keycode : 0)) || 0), delay: Number(record?.time ?? record?.delay) || 0 };
}
function normalizeSimpleAdvancedDraft(draft = state.advancedDraft) {
  const feature = Object.prototype.hasOwnProperty.call(SIMPLE_ADVANCED_FEATURES, draft?.feature) ? draft.feature : "MT", spec = simpleAdvancedSpec(feature), requested = keys[Number(draft?.hostId)], host = simpleAdvancedHost(requested) ? requested : keys.find(simpleAdvancedHost) || keys[0];
  return { feature, hostId: host.id, keycodes: Array.from({ length: spec.outputs }, (_, index) => simpleAdvancedOutputAllowed(feature, draft?.keycodes?.[index]) ? Number(draft.keycodes[index]) || 0 : 0), delay: Math.round(clamp(draft?.delay ?? spec.defaultDelay, 0, 1000)) };
}
function simpleAdvancedDraftDetails(draft = state.advancedDraft) {
  const normalized = normalizeSimpleAdvancedDraft(draft), spec = simpleAdvancedSpec(normalized.feature);
  return spec.labels.map((label, index) => normalized.keycodes[index] ? `${label}: ${keycodeLabel(normalized.keycodes[index])}` : `⟦mt-end-toggle.NotAssigned¦${label}⟧`).join(" · ") + ` ⟦mt-end-toggle.Ms¦${spec.delayLabel}¦${normalized.delay}⟧`;
}
function simpleAdvancedRecordDetails(record) {
  const feature = Object.keys(SIMPLE_ADVANCED_FEATURES).find((key) => SIMPLE_ADVANCED_FEATURES[key].mode === Number(record?.mode));
  return feature ? simpleAdvancedDraftDetails({ feature, hostId: 0, keycodes: record.keycodes || [record.keycode], delay: record.time ?? record.delay }) : `⟦mt-end-toggle.FirmwareMode¦${record?.mode}⟧`;
}
function simpleAdvancedHostKeyboardHtml(hostId) {
  return advancedKeyboard({
    attribute: "simple-host", label: "⟦activationKey⟧",
    selected: [Number(hostId)], eligible: simpleAdvancedHost,
  });
}
function simpleAdvancedPickerGroups(feature) {
  const allowed = new Set(simpleAdvancedOutputCodes(feature));
  return MPT_KEY_GROUPS.map((group) => ({
    ...group,
    codes: group.codes.filter((code) => allowed.has(code)),
  })).filter((group) => group.codes.length);
}
function simpleAdvancedOutputControl(feature, index, value) {
  const label = simpleAdvancedSpec(feature).labels[index], assigned = Number(value) > 0;
  return `<div class="field simple-output-field"><span>${esc(label)}</span><button type="button" class="advanced-key-value ${assigned ? "assigned" : ""}" data-simple-output-picker="${index}"><b>${esc(assigned ? keycodeLabel(value) : "⟦chooseKey⟧")}</b><i aria-hidden="true">›</i></button></div>`;
}
function simpleAdvancedEditor() {
  const draft = state.advancedDraft = normalizeSimpleAdvancedDraft(state.advancedDraft), spec = simpleAdvancedSpec(draft.feature), host = keys[draft.hostId] || keys[0], active = draft.keycodes.filter(Number).length;
  return `<div class="simple-advanced-editor socd-editor ${draft.feature.toLowerCase()}-editor"><div class="advanced-intro"><p>${draft.feature === "MT" ? "⟦mt-end-toggle.TapTheActivationKeyForOneActionOr⟧" : draft.feature === "TGL" ? "⟦mt-end-toggle.PressOnceToLatchTheOutputThenPress⟧" : "⟦mt-end-toggle.ChooseSeparateActionsForPressingAndReleasingThe⟧"}</p><span class="badge ${active === spec.outputs ? "ready" : "experimental"}">⟦outputCount¦${active}¦${spec.outputs}⟧</span></div><div class="mpt-host-heading simple-advanced-host-heading"><h3>⟦activationKey⟧</h3><strong>${esc(host.n)}</strong></div>${simpleAdvancedHostKeyboardHtml(draft.hostId)}<div class="simple-advanced-fields">${Array.from({ length: spec.outputs }, (_, index) => simpleAdvancedOutputControl(draft.feature, index, draft.keycodes[index])).join("")}<label class="field simple-delay-field"><span>${esc(spec.delayLabel)}</span><div class="input-with-unit"><input id="simpleAdvancedDelay" type="number" min="0" max="1000" step="1" value="${draft.delay}"><span>ms</span></div><small>${draft.feature === "MT" ? "⟦mt-end-toggle.HoldThisLongToChooseTheHoldOutput⟧" : "⟦mt-end-toggle.SetADelayFromToMs⟧"}</small></label></div><div class="mpt-footer simple-advanced-footer"><p>⟦mt-end-toggle.UseApplyChangesToSaveTheStagedAssignment⟧</p><div class="apply-row"><button class="button ghost" id="readSimpleAdvanced" type="button" ${connected() ? "" : "disabled"}>⟦readSelectedRecord⟧</button><button class="button primary" id="stageSimpleAdvanced" type="button" ${active === spec.outputs ? "" : "disabled"}>⟦mt-end-toggle.Stage¦${spec.title}⟧</button></div></div>${advancedEditorStaged(draft) ? '<p class="socd-stage-note">⟦mt-end-toggle.AssignmentStagedUseApplyChangesToSaveIt⟧</p>' : ""}</div>`;
}
function openSimpleAdvancedOutputPicker(index) {
  const draft = state.advancedDraft,
    spec = simpleAdvancedSpec(draft.feature),
    slot = clamp(index, 0, spec.outputs - 1);
  openAdvancedKeyPicker({
    title: `⟦mt-end-toggle.Choose¦${spec.labels[slot]}⟧`,
    eyebrow: `⟦mt-end-toggle.Output¦${spec.title}⟧`,
    context: `⟦mt-end-toggle.Output2¦${draft.feature}¦${slot + 1}⟧`,
    description: `⟦mt-end-toggle.ChooseTheEmittedBy¦${spec.labels[slot]}¦${spec.title}⟧`,
    groups: simpleAdvancedPickerGroups(draft.feature),
    current: Number(draft.keycodes[slot]) || 0,
    allowClear: true,
    clearLabel: `⟦mt-end-toggle.Clear¦${spec.labels[slot]}⟧`,
    accent: draft.feature === "MT" ? "#0035f5" : draft.feature === "TGL" ? "#52c7ff" : "#44d6a3",
    exclusion: "⟦mt-end-toggle.OnlyStandardKeyValuesAcceptedByThisCaptured⟧",
    onSelect: (code) => {
      state.advancedDraft.keycodes[slot] = code;
      renderSimpleAdvancedConfiguration();
    },
    onClear: () => {
      state.advancedDraft.keycodes[slot] = 0;
      renderSimpleAdvancedConfiguration();
    },
  });
}
function renderSimpleAdvancedConfiguration() {
  const body = document.querySelector("#socdConfigBody"), title = document.querySelector("#socdConfigTitle");
  if (!body) return;
  const spec = simpleAdvancedSpec(state.advancedDraft.feature);
  if (title) title.textContent = `⟦mt-end-toggle.Configure¦${spec.title}⟧`;
  renderAdvancedEditor(body, simpleAdvancedEditor()); bindSimpleAdvancedConfiguration();
}
function openSimpleAdvancedConfiguration(feature) {
  if (restoreStagedAdvanced(feature)) {
    renderSimpleAdvancedConfiguration();
    openDialog(document.querySelector("#socdConfigDialog"));
    return;
  }
  const selected = selectedKey(), record = state.hardware.advancedByKey.get(selected.id), spec = simpleAdvancedSpec(feature);
  state.advancedDraft = Number(record?.mode) === spec.mode ? simpleAdvancedDraftFromRecord(selected, record) : simpleAdvancedDefaultDraft(feature, selected.id);
  state.profile.selected = selected.id; state.selectedKeys = new Set([selected.id]); renderSimpleAdvancedConfiguration(); openDialog(document.querySelector("#socdConfigDialog"));
}
function selectSimpleAdvancedHost(id) {
  const host = keys[Number(id)];
  if (!simpleAdvancedHost(host)) return;
  const feature = state.advancedDraft.feature, record = state.hardware.advancedByKey.get(host.id);
  state.advancedDraft = Number(record?.mode) === simpleAdvancedSpec(feature).mode ? simpleAdvancedDraftFromRecord(host, record) : simpleAdvancedDefaultDraft(feature, host.id);
  state.profile.selected = host.id; state.selectedKeys = new Set([host.id]); renderSimpleAdvancedConfiguration();
}
function stageSimpleAdvanced() {
  const draft = state.advancedDraft = normalizeSimpleAdvancedDraft(state.advancedDraft), spec = simpleAdvancedSpec(draft.feature), host = keys[draft.hostId];
  if (!host || !simpleAdvancedHost(host)) return showToast("⟦mt-end-toggle.ChooseAStandardKeyboardHostKey⟧", true);
  if (draft.keycodes.some((code) => !code)) return showToast(`⟦mt-end-toggle.AssignAllOutputsBeforeStaging¦${spec.outputs}¦${spec.title}⟧`, true);
  const existing = state.hardware.advancedByKey.get(host.id);
  if (Number(existing?.mode) === spec.mode) state.dirty.advancedRemovals.delete(host.id);
  stageAdvancedDraft(); state.profile.selected = host.id; state.selectedKeys = new Set([host.id]); render(); renderSimpleAdvancedConfiguration(); showToast(`⟦mt-end-toggle.StagedOn¦${spec.title}¦${host.n}⟧`);
}
function bindSimpleAdvancedConfiguration() {
  document.querySelectorAll("[data-simple-host]").forEach((button) => button.addEventListener("click", () => selectSimpleAdvancedHost(button.dataset.simpleHost)));
  document.querySelectorAll("[data-simple-output-picker]").forEach((button) => button.addEventListener("click", () => openSimpleAdvancedOutputPicker(Number(button.dataset.simpleOutputPicker))));
  document.querySelector("#simpleAdvancedDelay")?.addEventListener("change", (event) => { state.advancedDraft.delay = Math.round(clamp(event.target.value, 0, 1000)); renderSimpleAdvancedConfiguration(); });
  document.querySelector("#stageSimpleAdvanced")?.addEventListener("click", stageSimpleAdvanced);
  document.querySelector("#readSimpleAdvanced")?.addEventListener("click", async () => { state.profile.selected = Number(state.advancedDraft.hostId); await readAdvanced(); if (SIMPLE_ADVANCED_FEATURES[state.advancedDraft.feature]) renderSimpleAdvancedConfiguration(); });
}
async function applySimpleAdvancedDraft(draft, performanceNormalizations) {
  const normalized = normalizeSimpleAdvancedDraft(draft), spec = simpleAdvancedSpec(normalized.feature), host = keys[normalized.hostId], address = position(host);
  if (!host || !simpleAdvancedHost(host)) throw new Error(`⟦mt-end-toggle.RequiresAStandardKeyboardHostKey¦${spec.title}⟧`);
  document.querySelector("#progressDetail").textContent = `⟦mt-end-toggle.Checking¦${spec.title}¦${host.n}⟧`;
  const [currentRecord, tuning] = await Promise.all([state.transport.getAdvancedKey(address), state.transport.getPerformance(address)]);
  if (![ADVANCED_MODE.NONE, spec.mode].includes(Number(currentRecord.mode))) throw new Error(`⟦mt-end-toggle.AlreadyHasAnotherAdvancedAssignmentClearItBefore¦${host.n}¦${spec.title}⟧`);
  let verified;
  if (spec.mode === ADVANCED_MODE.MT) verified = await state.transport.setModTap({ position: address, keycodes: normalized.keycodes, delay: normalized.delay });
  else if (spec.mode === ADVANCED_MODE.TGL) verified = await state.transport.setToggleKey({ position: address, keycode: normalized.keycodes[0], delay: normalized.delay });
  else verified = await state.transport.setEndKey({ position: address, keycodes: normalized.keycodes, delay: normalized.delay });
  await state.transport.saveParameters(SAVE_GROUP.ADVANCED);
  const sameOutputs = spec.mode === ADVANCED_MODE.TGL ? Number(verified.keycode) === normalized.keycodes[0] : normalized.keycodes.every((code, index) => Number(verified.keycodes[index]) === code), sameDelay = Number(verified.time ?? verified.delay) === normalized.delay;
  if (Number(verified.mode) !== spec.mode || !sameOutputs || !sameDelay) throw new Error(`⟦mt-end-toggle.ReadBackVerificationFailed¦${spec.title}⟧`);
  state.hardware.advanced = verified; state.hardware.advancedByKey.set(host.id, verified); state.advancedDraft = { ...normalized };
  document.querySelector("#progressDetail").textContent = `⟦mt-end-toggle.RestoringHallTuningFor¦${spec.title}¦${host.n}⟧`;
  const current = await state.transport.getPerformance(address), desired = { ...current, ...tuning, axis: current.axis, calibrate: current.calibrate };
  await state.transport.setPerformance(address, desired);
  const restored = await state.transport.getPerformance(address), comparison = performanceReadbackComparison(desired, restored, true);
  if (!comparison.valid) throw new Error(`⟦mt-end-toggle.WasSavedButTuningCouldNotBeRestored¦${spec.title}¦${host.n}¦${comparison.hard.join(", ")}⟧`);
  if (comparison.normalized.length) { const warning = `${host.n}: ${comparison.normalized.join(", ")}`; performanceNormalizations.push(warning); log(`Firmware normalized ${spec.title} Hall read-back`, warning); }
  state.profile.performance[host.id] = restored; state.hardware.performance.set(host.id, restored); await state.transport.saveParameters(SAVE_GROUP.PERFORMANCE);
}
function simpleAdvancedFeatureInfo(feature) {
  const spec = simpleAdvancedSpec(feature), tutorial = SIMPLE_ADVANCED_TUTORIALS[feature] || SIMPLE_ADVANCED_TUTORIALS.MT;
  return { title: tutorial.title, body: `<div class="feature-info-lead"><p><strong>${tutorial.description}</strong></p><h3>⟦mt-end-toggle.FunctionPrinciple⟧</h3><p>${feature === "MT" ? "⟦mt-end-toggle.AShortPressSelectsTheTapOutputHolding⟧" : feature === "TGL" ? "⟦mt-end-toggle.TheFirstPressLatchesTheOutputAndThe⟧" : "⟦mt-end-toggle.ThePressOutputFiresAtTheLeadingEdge⟧"}</p><h3>⟦mt-end-toggle.CoreFeatures⟧</h3><ul>${tutorial.features.map((item) => `<li>${item}</li>`).join("")}</ul><p><b>⟦mt-end-toggle.Tip⟧</b> ${tutorial.tip}</p></div><div class="feature-info-lead"><h3>⟦mt-end-toggle.ConfigureThisMode⟧</h3><ol><li>⟦mt-end-toggle.ChooseAPhysicalHostKey⟧</li><li>⟦mt-end-toggle.AssignTheCapturedOutputKeyValues⟧</li><li>⟦mt-end-toggle.SetTheFirmwareDelayInMillisecondsThenApply⟧</li></ol></div><div class="socd-tutorial-grid"><article><video controls preload="metadata" playsinline src="${spec.video}" aria-label="⟦mt-end-toggle.OriginalAe64Tutorial¦${tutorial.title}⟧"></video><div><strong>⟦dks.OriginalAe64Tutorial⟧</strong><p>${tutorial.description}</p></div></article></div>` };
}
