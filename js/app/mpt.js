"use strict";

/** Multi-Point Trigger (mode 2), decoded from the captured manufacturer app. */
const MPT_CAPTURED_BASIC_CODES = Object.freeze([
  ...Array.from({ length: 36 }, (_, index) => index + 4),
  ...Array.from({ length: 13 }, (_, index) => index + 44),
]);
const MPT_CAPTURED_EXTENDED_CODES = Object.freeze([
  41,
  ...Array.from({ length: 12 }, (_, index) => index + 58),
  ...Array.from({ length: 12 }, (_, index) => index + 104),
  ...Array.from({ length: 9 }, (_, index) => index + 70),
  83,
  ...Array.from({ length: 11 }, (_, index) => index + 88),
  ...Array.from({ length: 4 }, (_, index) => index + 84),
  ...Array.from({ length: 7 }, (_, index) => index + 224),
]);
const MPT_KEY_GROUPS = Object.freeze([
  { id: "basic", label: "⟦basicKeys⟧", codes: MPT_CAPTURED_BASIC_CODES },
  { id: "extended", label: "⟦dks.ExtendedKeys⟧", codes: MPT_CAPTURED_EXTENDED_CODES },
]);
const MPT_ALLOWED_CODES = new Set(MPT_KEY_GROUPS.flatMap(({ codes }) => codes));
Object.assign(state, { mptKeyPickerStage: 0, mptKeyPickerGroup: "basic" });

function advancedDraftFeatureCode(draft = state.advancedDraft) {
  return ["DKS", "MPT", "RS", "SOCD3", "MACRO", "MT", "TGL", "END"].includes(draft?.feature) ? draft.feature : "SOCD";
}
function advancedDraftKeyIds(draft = state.advancedDraft) {
  if (draft?.feature === "SOCD3") return [...draft.ids];
  return ["DKS", "MPT", "MACRO", "MT", "TGL", "END"].includes(advancedDraftFeatureCode(draft))
    ? [Number(draft.hostId)]
    : [Number(draft.keyAId), Number(draft.keyBId)];
}
function multipointHostEligible(key) {
  const code = Number(key ? displayedKeycode(key, 0) : 0);
  return KEYCODE_GROUPS.keyboard.some((entry) => entry.code === code && code > 1);
}
function multipointTravelLimit(key) {
  const performance = state.profile.performance[key.id],
    candidate = state.switchCatalog.find((entry) => Number(entry.axisV2Id) === Number(performance?.axisV2Id)),
    catalog = candidate?.origin ? switchForSettings(candidate, performance) : candidate,
    millimeters = Number(catalog?.axisRangeMax || performance?.axisRangeMax || 4000) / 1000;
  return Math.max(0.3, Math.floor((millimeters + 0.0000001) * 10) / 10);
}
function normalizeMultipointDepths(depths, maxTravel) {
  const maxStep = Math.max(3, Math.floor(Number(maxTravel) * 10 + 0.0000001)),
    source = [0.5, 1, 1.5].map((fallback, index) => Math.round((Number(depths?.[index]) || fallback) * 10)),
    third = Math.max(3, Math.min(maxStep, source[2])),
    second = Math.max(2, Math.min(third - 1, source[1])),
    first = Math.max(1, Math.min(second - 1, source[0]));
  return [first, second, third].map((step) => step / 10);
}
function defaultMultipointDraft(hostId = state.profile.selected) {
  const requested = keys[Number(hostId)],
    host = multipointHostEligible(requested) ? requested : keys.find(multipointHostEligible) || keys[0],
    firstCode = MPT_ALLOWED_CODES.has(Number(displayedKeycode(host, 0))) ? Number(displayedKeycode(host, 0)) : 4;
  return { feature: "MPT", hostId: host.id, keycodes: [firstCode, 0, 0], depths: normalizeMultipointDepths(null, multipointTravelLimit(host)) };
}
function multipointDraftFromRecord(host, record) {
  const draft = defaultMultipointDraft(host.id);
  return {
    ...draft,
    keycodes: Array.from({ length: 3 }, (_, index) => Number(record?.keycodes?.[index]) || 0),
    depths: normalizeMultipointDepths(record?.depths, multipointTravelLimit(host)),
  };
}
function multipointDepthBounds(index, draft = state.advancedDraft) {
  const host = keys[Number(draft.hostId)] || keys[0],
    depths = normalizeMultipointDepths(draft.depths, multipointTravelLimit(host)),
    maxTravel = multipointTravelLimit(host);
  if (index === 0) return { min: 0.1, max: Number((depths[1] - 0.1).toFixed(1)) };
  if (index === 1) return { min: Number((depths[0] + 0.1).toFixed(1)), max: Number((depths[2] - 0.1).toFixed(1)) };
  return { min: Number((depths[1] + 0.1).toFixed(1)), max: maxTravel };
}
function multipointKeyLabel(code) {
  return Number(code) ? keycodeLabel(Number(code)) : "⟦dks.NotAssigned⟧";
}
function multipointRecordDetails(record) {
  return record.keycodes.map((code, index) => Number(code) ? `⟦mpt.Mm¦${multipointKeyLabel(code)}¦${Number(record.depths[index]).toFixed(1)}⟧` : "").filter(Boolean).join(" · ");
}
function multipointDraftDetails(draft = state.advancedDraft) {
  return multipointRecordDetails({ keycodes: draft.keycodes, depths: draft.depths });
}
function multipointHostKeyboardHtml() {
  return advancedKeyboard({
    attribute: "mpt-host", label: "⟦mpt.MultiPointTriggerActivationKey⟧",
    selected: [Number(state.advancedDraft.hostId)], eligible: multipointHostEligible,
  });
}
function multipointEditor() {
  const draft = state.advancedDraft, host = keys[Number(draft.hostId)] || keys[0],
    maxTravel = multipointTravelLimit(host), depths = normalizeMultipointDepths(draft.depths, maxTravel),
    keycodes = Array.from({ length: 3 }, (_, index) => Number(draft.keycodes?.[index]) || 0),
    activeStages = keycodes.filter((code) => code > 0).length;
  draft.depths = depths; draft.keycodes = keycodes;
  return `<div class="mpt-editor"><div class="advanced-intro"><p>⟦mpt.AssignTwoOrThreeOutputsAtIncreasingDepths⟧</p><span class="badge ${activeStages >= 2 ? "ready" : "experimental"}">⟦mpt.Outputs¦${activeStages}⟧</span></div><div class="mpt-host-heading"><h3>⟦activationKey⟧</h3><strong>⟦mpt.Mm2¦${esc(host.n)}¦${maxTravel.toFixed(1)}⟧</strong></div>${multipointHostKeyboardHtml()}<div class="mpt-stage-stack">${depths.map((depth, index) => {
    const bounds = multipointDepthBounds(index, draft), assigned = keycodes[index] > 0, optional = index === 2;
    return `<article class="mpt-stage ${assigned ? "assigned" : "empty"}" style="--mpt-stage:${index + 1}"><div class="mpt-stage-index"><span>0${index + 1}</span><i></i></div><div class="mpt-stage-copy"><small>${optional ? "⟦mpt.Optional⟧" : "⟦mpt.Required⟧"}</small><button type="button" data-mpt-bind-stage="${index}" class="mpt-key-value ${assigned ? "assigned" : ""}"><span>${assigned ? "⟦mpt.Output⟧" : "⟦chooseKey⟧"}</span><b>${esc(multipointKeyLabel(keycodes[index]))}</b></button>${optional && assigned ? `<button class="mpt-clear-stage" type="button" data-mpt-clear-stage="2">⟦mpt.ClearOptionalStage⟧</button>` : ""}</div><label class="mpt-depth-control"><span><b>⟦mpt.ActuationPoint⟧</b><output data-mpt-depth-output="${index}">⟦diagnostics.Mm¦${depth.toFixed(1)}⟧</output></span><input type="range" data-mpt-depth="${index}" min="${bounds.min.toFixed(1)}" max="${bounds.max.toFixed(1)}" step="0.1" value="${depth.toFixed(1)}"><small><i>${bounds.min.toFixed(1)}</i><i>⟦diagnostics.Mm¦${bounds.max.toFixed(1)}⟧</i></small></label></article>`;
  }).join("")}</div><div class="mpt-order-note"><p>⟦mpt.EachDepthMustExceedTheOneBeforeIt⟧</p></div><div class="mpt-footer"><div><span>⟦mpt.SwitchLimitedRange⟧</span><strong>⟦dks.MmMmSteps¦${maxTravel.toFixed(1)}⟧</strong><small>${esc(state.switchCatalog.find((entry) => Number(entry.axisV2Id) === Number(state.profile.performance[host.id]?.axisV2Id))?.name || `⟦mpt.Axis¦${Number(state.profile.performance[host.id]?.axisV2Id) || 0}⟧`)}</small></div><div class="apply-row"><button class="button ghost" id="readMptAdvanced" type="button" ${connected() ? "" : "disabled"}>⟦readSelectedRecord⟧</button><button class="button primary" id="stageMpt" type="button" ${activeStages >= 2 ? "" : "disabled"}>⟦stageMpt⟧</button></div></div>${advancedEditorStaged(draft) ? '<p class="socd-stage-note">⟦mpt.ThisMultiPointTriggerRecordIsStagedApply⟧</p>' : ""}</div>`;
}
function renderMultipointConfiguration() {
  const body = document.querySelector("#mptConfigBody");
  if (!body) return;
  renderAdvancedEditor(body, multipointEditor());
  bindMultipointConfiguration();
}
function selectMultipointHost(id) {
  const host = keys[Number(id)];
  if (!multipointHostEligible(host)) return showToast("⟦mpt.TheOriginalDriverOnlyAllowsABasicKeyboard⟧", true);
  const record = state.hardware.advancedByKey.get(host.id);
  state.advancedDraft = Number(record?.mode) === ADVANCED_MODE.MPT ? multipointDraftFromRecord(host, record) : defaultMultipointDraft(host.id);
  state.profile.selected = host.id; state.selectedKeys = new Set([host.id]);
  renderMultipointConfiguration();
}
function openMultipointConfiguration() {
  if (!restoreStagedAdvanced("MPT")) {
    const selected = selectedKey(), host = multipointHostEligible(selected) ? selected : keys.find(multipointHostEligible);
    selectMultipointHost(host.id);
  }
  else renderMultipointConfiguration();
  openDialog(document.querySelector("#mptConfigDialog"));
}
function syncMultipointDepthControls() {
  document.querySelectorAll("[data-mpt-depth]").forEach((input) => {
    const index = Number(input.dataset.mptDepth), bounds = multipointDepthBounds(index);
    input.min = bounds.min.toFixed(1); input.max = bounds.max.toFixed(1);
    input.value = Number(state.advancedDraft.depths[index]).toFixed(1);
    const output = document.querySelector(`[data-mpt-depth-output="${index}"]`);
    if (output) output.textContent = `⟦diagnostics.Mm¦${input.value}⟧`;
    const labels = input.parentElement?.querySelectorAll("small i") || [];
    if (labels[0]) labels[0].textContent = input.min;
    if (labels[1]) labels[1].textContent = `⟦diagnostics.Mm¦${input.max}⟧`;
  });
}
function setMultipointDepth(index, value) {
  const bounds = multipointDepthBounds(index), rounded = Math.round(clamp(value, bounds.min, bounds.max) * 10) / 10;
  state.advancedDraft.depths[index] = rounded;
  syncMultipointDepthControls();
}
function openMultipointKeyPicker(stage) {
  state.mptKeyPickerStage = clamp(stage, 0, 2);
  const current = Number(state.advancedDraft.keycodes[state.mptKeyPickerStage]) || 0,
    used = state.advancedDraft.keycodes.map(Number).filter((code, index) => code > 0 && index !== state.mptKeyPickerStage);
  openAdvancedKeyPicker({
    title: `⟦mpt.ChooseMptStage¦${state.mptKeyPickerStage + 1}⟧`,
    eyebrow: "⟦mpt.MultiPointTriggerOutput⟧",
    context: `⟦mpt.MptStage¦${state.mptKeyPickerStage + 1}⟧`,
    description: "⟦mpt.ChooseOneOutputFromTheExactPaletteExposed⟧",
    groups: MPT_KEY_GROUPS,
    current,
    disabledCodes: used,
    allowClear: state.mptKeyPickerStage === 2,
    clearLabel: "⟦mpt.ClearOptionalStage⟧",
    accent: "#ffb454",
    exclusion: "⟦mpt.EmptyTransparentMediaMouseLightingFirmwareControlMacro⟧",
    onSelect: (code) => {
      state.advancedDraft.keycodes[state.mptKeyPickerStage] = code;
      renderMultipointConfiguration();
    },
    onClear: () => {
      state.advancedDraft.keycodes[2] = 0;
      renderMultipointConfiguration();
    },
  });
}
function stageMultipointTrigger() {
  const draft = state.advancedDraft, host = keys[Number(draft.hostId)], keycodes = draft.keycodes.map(Number),
    maxTravel = host ? multipointTravelLimit(host) : 0, depths = normalizeMultipointDepths(draft.depths, maxTravel), active = keycodes.filter((code) => code > 0);
  if (!multipointHostEligible(host)) return showToast("⟦dks.ChooseAPhysicalKeyWithABasicKeyboard⟧", true);
  if (keycodes[0] <= 0 || keycodes[1] <= 0 || active.length < 2) return showToast("⟦mpt.AssignKeyValuesToAtLeastStagesAnd⟧", true);
  if (new Set(active).size !== active.length) return showToast("⟦mpt.EachMptStageMustUseADifferentKey⟧", true);
  if (keycodes.some((code) => code > 0 && !MPT_ALLOWED_CODES.has(code))) return showToast("⟦mpt.OneOrMoreMptKeyValuesAreNot⟧", true);
  if (!(depths[0] < depths[1] && depths[1] < depths[2]) || depths[2] > maxTravel) return showToast("⟦mpt.MptDepthsMustIncreaseInMmStepsInside⟧", true);
  draft.feature = "MPT"; draft.keycodes = keycodes; draft.depths = depths;
  if (Number(state.hardware.advancedByKey.get(host.id)?.mode) === ADVANCED_MODE.MPT) state.dirty.advancedRemovals.delete(host.id);
  stageAdvancedDraft(); state.profile.selected = host.id; state.selectedKeys = new Set([host.id]);
  render(); renderMultipointConfiguration(); showToast(`⟦mpt.MptStagedOnWithOutputs¦${host.n}¦${active.length}⟧`);
}
function bindMultipointConfiguration() {
  document.querySelectorAll("[data-mpt-host]").forEach((button) => button.addEventListener("click", () => selectMultipointHost(button.dataset.mptHost)));
  document.querySelectorAll("[data-mpt-depth]").forEach((input) => input.addEventListener("input", () => setMultipointDepth(Number(input.dataset.mptDepth), input.value)));
  document.querySelectorAll("[data-mpt-bind-stage]").forEach((button) => button.addEventListener("click", () => openMultipointKeyPicker(Number(button.dataset.mptBindStage))));
  document.querySelector("[data-mpt-clear-stage]")?.addEventListener("click", () => { state.advancedDraft.keycodes[2] = 0; renderMultipointConfiguration(); });
  document.querySelector("#stageMpt")?.addEventListener("click", stageMultipointTrigger);
  document.querySelector("#readMptAdvanced")?.addEventListener("click", async () => { state.profile.selected = Number(state.advancedDraft.hostId); await readAdvanced(); if (state.advancedDraft.feature === "MPT") renderMultipointConfiguration(); });
}
async function applyMultipointDraft(draft, performanceNormalizations) {
  const host = keys[Number(draft.hostId)];
  if (!multipointHostEligible(host)) throw new Error("⟦mpt.MptRequiresAPhysicalKeyWithABasic⟧");
  const maxTravel = multipointTravelLimit(host), depths = normalizeMultipointDepths(draft.depths, maxTravel), keycodes = draft.keycodes.map(Number), address = position(host);
  document.querySelector("#progressDetail").textContent = `⟦mpt.MptChecking¦${host.n}⟧`;
  const [currentRecord, tuning] = await Promise.all([state.transport.getAdvancedKey(address), state.transport.getPerformance(address)]);
  if (![ADVANCED_MODE.NONE, ADVANCED_MODE.MPT].includes(Number(currentRecord.mode))) throw new Error(`⟦mpt.AlreadyHasAnotherAdvancedAssignmentClearItBefore¦${host.n}⟧`);
  await state.transport.setMultipointTrigger({ position: address, keycodes, depths });
  await state.transport.saveParameters(SAVE_GROUP.ADVANCED);
  const verified = await state.transport.getAdvancedKey(address), valid = Number(verified.mode) === ADVANCED_MODE.MPT && keycodes.every((code, index) => Number(verified.keycodes[index]) === code) && depths.every((depth, index) => closeEnough(verified.depths[index], depth));
  if (!valid) throw new Error("⟦mpt.MptReadBackVerificationFailed⟧");
  state.hardware.advanced = verified; state.hardware.advancedByKey.set(host.id, verified); state.advancedDraft = { feature: "MPT", hostId: host.id, keycodes: [...keycodes], depths: [...depths] };
  document.querySelector("#progressDetail").textContent = `⟦mpt.MptRestoringHallTuningFor¦${host.n}⟧`;
  const current = await state.transport.getPerformance(address), desired = { ...current, ...tuning, axis: current.axis, calibrate: current.calibrate };
  await state.transport.setPerformance(address, desired);
  const restored = await state.transport.getPerformance(address), comparison = performanceReadbackComparison(desired, restored, true);
  if (!comparison.valid) throw new Error(`⟦mpt.MptWasSavedButTuningCouldNotBe¦${host.n}¦${comparison.hard.join(", ")}⟧`);
  if (comparison.normalized.length) { const warning = `${host.n}: ${comparison.normalized.join(", ")}`; performanceNormalizations.push(warning); log("Firmware normalized MPT Hall read-back", warning); }
  state.profile.performance[host.id] = restored; state.hardware.performance.set(host.id, restored);
  await state.transport.saveParameters(SAVE_GROUP.PERFORMANCE);
}
function multipointFeatureInfo() {
  return {
    title: "⟦mpt.MultiPointTriggerMpt⟧",
    body: `<div class="feature-info-lead"><p>⟦mpt.TheCapturedManufacturerDriverDescribesMptAsTriggering⟧</p><ul><li>⟦mpt.ThreeIndependentTriggerDepths⟧</li><li>⟦mpt.EachStageCanBindADifferentKeyValue⟧</li><li>⟦mpt.ManufacturerClaimStageSwitchingLatencyBelowMs⟧</li></ul><p>⟦mpt.ItsExampleIsProjectCarsALightPress⟧</p></div><div class="socd-tutorial-grid"><article><video controls preload="metadata" playsinline src="assets/tutorial-videos/multipoint_trigger.webm" aria-label="⟦mpt.ManufacturerMultiPointTriggerTutorial⟧"></video><div><strong>⟦mpt.OnePressUpToThreeStages⟧</strong><p>⟦mpt.WatchTheOriginalDemonstrationThenChooseTwoRequired⟧</p></div></article></div>`,
  };
}
