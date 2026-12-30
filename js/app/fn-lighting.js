"use strict";

/* Static Fn profiles use a separate capability-checked extension. Factory RGB
 * state is deliberately not reused: its custom colors belong to the main layer.
 */
function fnLayerFromKeycode(keycode) {
  const code = Number(keycode);
  return code >= 0xf100 && code <= 0xf103 ? code - 0xf100 : null;
}
function resolvedLayerKeycode(key, layer) {
  for (let current = Math.max(0, Number(layer)); current >= 0; current -= 1) {
    const code = displayedKeycode(key, current);
    if (code !== 1) return code;
  }
  return 0;
}
function fnLightingKeyMeta(key, targetLayer) {
  const layer = Math.max(1, Math.min(3, Number(targetLayer))),
    raw = displayedKeycode(key, layer),
    inherited = resolvedLayerKeycode(key, layer - 1),
    resolved = raw === 1 ? inherited : raw;
  return {
    raw,
    inherited,
    resolved,
    override: raw > 1 && raw !== inherited,
  };
}
function fnTargetLayer() {
  if (state.hardware.fnPressed && Number(state.hardware.fnLayer) > 0)
    return Number(state.hardware.fnLayer);
  const fn = keys.find((key) => key.n === "Fn"),
    layer = fnLayerFromKeycode(fn ? resolvedLayerKeycode(fn, 0) : 0);
  return layer ?? 0;
}
const fnLightingView = {
  transport: null, client: null, caps: null, mainCaps: null, generation: 0, busy: false,
  selected: new Set([0]), color: "#73f0c0", selectionScope: "",
  drafts: new Map(), errors: new Map(), suspended: null,
};
function isFnLightingTab(tab = state.lightingTab) { return /^fn[123]$/.test(tab); }
function fnLightingLayer() { return isFnLightingTab() ? Number(state.lightingTab.slice(2)) : 1; }
function fnLightingProfile() { return Number(state.profile.profileIndex); }
function fnLightingEditing() { return isFnLightingTab() && fnLightingAvailable(); }
function validFnLightingCaps(caps) {
  return caps?.verified && caps.profiles === 4 && caps.layers === 3 && caps.rows === 6 &&
    (caps.encoding === 1 ? caps.cols === 15 : caps.cols === 21);
}
function fnLightingAvailable() {
  return Boolean(connected() && fnLightingView.transport === state.transport && validFnLightingCaps(fnLightingView.caps));
}
function expectsProfileMainRgb() {
  const [major, minor] = String(state.hardware.info?.customFirmware || "").split(".").map(Number);
  return major > 0 || minor >= 9;
}
function profileMainRgbAvailable() {
  return Boolean(connected() && fnLightingView.transport === state.transport && fnLightingView.mainCaps?.verified);
}
function requireProfileMainRgb() {
  if (!profileMainRgbAvailable()) throw new Error("⟦fn-lighting.PerProfileRgbSupportCouldNotBeVerified⟧");
  return fnLightingView.client;
}
async function readMainRgbMatrix(transport) {
  if (expectsProfileMainRgb()) return (await requireProfileMainRgb().read(fnLightingProfile(), 0)).matrix;
  return transport.readCustomLighting(MATRIX_ROWS, MATRIX_COLS, 0);
}
function resetFnLightingCapability() {
  if ([...fnLightingView.drafts.values()].some((draft) => draft.dirty)) {
    fnLightingView.suspended = { device: fnLightingView.transport?.device, serial: state.hardware.info?.serial,
      drafts: new Map([...fnLightingView.drafts].filter(([, draft]) => draft.dirty)) };
  }
  fnLightingView.generation++;
  fnLightingView.transport = null; fnLightingView.client = null; fnLightingView.caps = null; fnLightingView.mainCaps = null;
  fnLightingView.drafts.clear(); fnLightingView.errors.clear();
  if (isFnLightingTab() || state.lightingTab === "fn") state.lightingTab = "main";
}
async function probeFnLighting(transport) {
  resetFnLightingCapability();
  const generation = fnLightingView.generation;
  if (!transport || !window.AE64FnRgb?.Client) return false;
  try {
    const client = new window.AE64FnRgb.Client(transport), caps = await client.capabilities();
    if (generation !== fnLightingView.generation || state.transport !== transport) return false;
    if (!validFnLightingCaps(caps)) return false;
    fnLightingView.transport = transport; fnLightingView.client = client; fnLightingView.caps = caps;
    const suspended = fnLightingView.suspended;
    if (suspended && (suspended.serial ? suspended.serial === state.hardware.info?.serial : suspended.device && suspended.device === transport.device)) {
      fnLightingView.drafts = suspended.drafts;
      fnLightingView.suspended = null;
    }
    if (expectsProfileMainRgb()) {
      try {
        const mainCaps = await client.capabilities(fnLightingProfile(), 0);
        if (generation === fnLightingView.generation && state.transport === transport &&
            mainCaps?.verified && mainCaps.persistent && mainCaps.profiles === 4 && mainCaps.rows === 6 && mainCaps.cols === 15)
          fnLightingView.mainCaps = mainCaps;
      } catch (error) { log("Per-profile Main RGB unavailable", error.message); }
    }
    return true;
  } catch (_) { return false; }
}
function fnLightingDraftKey() { return `${fnLightingProfile()}:${fnLightingLayer()}`; }
function fnLightingDraft() { return fnLightingView.drafts.get(fnLightingDraftKey()); }
function canonicalFnColors(colors) {
  const api = window.AE64FnRgb;
  return fnLightingView.caps?.encoding === 1 ? api.decodeFn565(api.encodeFn565(colors)) : colors;
}
function fnLightingNormalizeProfile(value) {
  if (!value || typeof value.enabled !== "boolean" || !Array.isArray(value.colors) || value.colors.length !== 126)
    throw new Error("⟦fn-lighting.ThisFnProfileMustContainAnEnabledSetting⟧");
  const colors = value.colors.map((color) => {
    const normalized = normalizeHex(color);
    if (!normalized) throw new Error("⟦fn-lighting.EveryFnColorMustUseASixDigit⟧");
    return normalized;
  });
  return { enabled: value.enabled, originalEnabled: value.enabled, colors, originalColors: [...colors], revision: Number(value.revision) >>> 0, dirty: false };
}

function pendingFnLighting() {
  const profile = fnLightingProfile();
  return [1, 2, 3].filter((layer) => fnLightingView.drafts.get(`${profile}:${layer}`)?.dirty);
}

function revertFnLighting(layers = pendingFnLighting()) {
  let needsRead = false;
  fnLightingView.suspended = null;
  for (const layer of layers) {
    const key = `${fnLightingProfile()}:${layer}`, draft = fnLightingView.drafts.get(key);
    if (draft.originalColors.length === 126 && !draft.needsRecheck)
      fnLightingView.drafts.set(key, fnLightingNormalizeProfile({ ...draft, enabled: draft.originalEnabled, colors: draft.originalColors }));
    else { fnLightingView.drafts.delete(key); needsRead = true; }
    fnLightingView.errors.delete(key);
  }
  if (isFnLightingTab()) commitFnLightingSelection(fnLightingView.selected, [...fnLightingView.selected].at(-1));
  return needsRead;
}

function acceptFnLightingSave(profile, layer, value, previous) {
  const key = `${profile}:${layer}`, verified = fnLightingNormalizeProfile(value);
  if (previous?.dirty) {
    const cells = new Set(keys.flatMap(fnLightingCellIndexes));
    rememberAppliedColors([...cells].filter((index) => verified.colors[index] !== previous.originalColors[index])
      .map((index) => verified.colors[index]));
  }
  fnLightingView.drafts.set(key, verified);
  fnLightingView.errors.delete(key);
  // Fn 1–3 share a revision on the keyboard. Advance only drafts based on this save's revision.
  for (const [otherKey, draft] of fnLightingView.drafts)
    if (otherKey.startsWith(`${profile}:`) && draft.revision === previous?.revision) draft.revision = verified.revision;
  if (fnLightingDraftKey() === key)
    commitFnLightingSelection(fnLightingView.selected, [...fnLightingView.selected].at(-1));
}

async function applyFnLighting(transport, profile, layers, snapshot = null) {
  if (!layers.length) return;
  if (!fnLightingAvailable() || transport !== fnLightingView.transport)
    throw new Error("⟦fn-lighting.ReconnectAKeyboardWithCompatibleFnLightingFirmware⟧");
  for (const layer of layers) {
    if (transport !== state.transport || await transport.getCurrentConfig() !== profile)
      throw new Error("⟦fn-lighting.TheOnboardProfileChangedBeforeSavingFnColors⟧");
    const live = fnLightingView.drafts.get(`${profile}:${layer}`);
    const draft = snapshot ? {...snapshot, revision:live.revision} : live;
    if (draft.needsRecheck) {
      const observed = fnLightingNormalizeProfile(await fnLightingView.client.read(profile, layer));
      if (observed.enabled === draft.enabled && observed.colors.every((color, index) => color === draft.colors[index])) {
        acceptFnLightingSave(profile, layer, observed, draft);
        continue;
      }
      if (observed.enabled !== draft.originalEnabled || !observed.colors.every((color, index) => color === draft.originalColors[index]))
        throw new Error(`⟦fn-lighting.FnColorsChangedOnTheKeyboardRevertThe¦${layer}⟧`);
      draft.revision = observed.revision;
      draft.needsRecheck = false;
    }
    live.needsRecheck = true;
    const saved = await fnLightingView.client.write(profile, layer, draft);
    if (transport !== state.transport) throw new Error("⟦fn-lighting.TheKeyboardDisconnectedWhileSavingFnColors⟧");
    acceptFnLightingSave(profile, layer, saved, draft);
    if (snapshot) {
      const next = fnLightingView.drafts.get(`${profile}:${layer}`);
      if (draft.enabled !== live.enabled) next.enabled = live.enabled;
      live.colors.forEach((color,i) => { if (color !== draft.colors[i]) next.colors[i] = color; });
      next.dirty = next.enabled !== next.originalEnabled || next.colors.some((c,i) => c !== next.originalColors[i]);
    }
  }
}
function fnLightingTabButton() {
  return fnLightingAvailable() ? [1, 2, 3].map((layer) => `<button type="button" role="tab" data-lighting-tab="fn${layer}" aria-selected="${state.lightingTab === `fn${layer}`}" class="${state.lightingTab === `fn${layer}` ? "active" : ""}"><span>0${layer + 3}</span>⟦fn-lighting.Fn¦${layer}⟧</button>`).join("") : "";
}
function fnLightingCellIndexes(key) {
  return lightingMatrixIndexes(key).filter((index) => Number.isInteger(index) && index >= 0 && index < 126);
}
function fnLightingPreview() {
  const draft = fnLightingDraft();
  return `<div class="keyboard fn-lighting-keyboard" aria-label="⟦fn-lighting.FnStaticColorPreview¦${fnLightingLayer()}⟧">${layout.map((row, uiRow) => `<div class="keyboard-row">${row.map((_, col) => {
    const key = keys.find((candidate) => candidate.uiRow === uiRow && candidate.col === col),
      cells = fnLightingCellIndexes(key), colors = cells.map((index) => draft?.colors[index] || "#000000"),
      color = colors[0] || "#000000", selected = fnLightingView.selected.has(key.id),
      mapped = keycodeLabel(resolvedLayerKeycode(key, fnLightingLayer()));
    return `<button type="button" class="key custom-light ${selected ? "selected" : ""}" data-fn-lighting-key="${key.id}" style="--u:${key.u};--key-color:${esc(color)}" aria-pressed="${selected}" title="${esc(`${key.n} · ${color.toUpperCase()}`)}" ${!draft || fnLightingView.busy ? "disabled" : ""}><span class="mapped">${esc(mapped)}</span><b>${esc(key.n)}</b><i class="color-dot custom"></i>${colors.length > 1 ? `<span class="spacebar-lighting-leds" aria-hidden="true">${colors.map((value) => `<i style="--space-led-color:${value}"></i>`).join("")}</span>` : ""}</button>`;
  }).join("")}</div>`).join("")}</div>`;
}
function fnLightingUnifiedPreview() {
  return `<section class="panel unified-lighting-preview fn-unified-preview"><div class="panel-head"><div><h2>⟦fn-lighting.FnLightingPreview¦${fnLightingLayer()}⟧</h2><p>⟦fn-lighting.DragOverKeysToSelectThemCtrlDrag⟧</p></div><span class="badge">⟦fn-lighting.FnColorDraft¦${fnLightingLayer()}⟧</span></div><div class="unified-preview-scroll"><i class="lighting-selection-marquee" aria-hidden="true"></i>${stripHtml(fnLightingPreview())}</div><div class="board-footer"><span>⟦fn-lighting.SpaceSetsAllFiveLedsPreviewChangesStay⟧</span><span id="lightingSelectionSummary">⟦fn-lighting.Selected⟧ <b>${fnLightingView.selected.size}</b> ⟦fn-lighting.Key¦${fnLightingView.selected.size === 1 ? "" : "⟦grammar.pluralSuffix⟧"}⟧</span></div></section>`;
}
function fnLightingLayout() {
  if (fnLightingView.selectionScope !== fnLightingDraftKey()) { fnLightingView.selectionScope = fnLightingDraftKey(); commitFnLightingSelection(fnLightingView.selected, [...fnLightingView.selected].at(-1)); }
  return `<div class="lighting-page lighting-context-${state.lightingTab} fn-lighting-context ${state.profile.lighting?.decorative?.base?.open === false ? "strip-off" : ""}"><section class="panel lighting-command"><div class="lighting-command-copy"><span class="eyebrow">⟦fn-lighting.FnLayerColors⟧</span><h2>⟦fn-lighting.FnStaticKeyLighting¦${fnLightingLayer()}⟧</h2><p>⟦fn-lighting.EditingTheActiveOnboardProfile¦${esc(localeLiteral(state.hardware.configNames[fnLightingProfile()]) || `⟦profileNumber¦${fnLightingProfile() + 1}⟧`)}⟧</p></div><span class="badge ready">⟦firmware-page.CustomFirmware2⟧</span></section>${typeof nsLedCurrent === "function" && (nsLedCurrent()?.draft?.lightingFlags & 1) ? '<p class="fn-keep-note">⟦fn-lighting.KeepEffectOnFnIsOnTurnIt⟧</p>' : ""}${fnLightingUnifiedPreview()}<section class="panel lighting-section-nav">${lightingTabs()}${lightingReadStatus()}</section>${fnLightingPage()}</div>`;
}
function commitFnLightingSelection(selection, primary) {
  fnLightingView.selected = new Set([...selection].filter((id) => keys.some((key) => key.id === id)));
  const id = fnLightingView.selected.has(primary) ? primary : [...fnLightingView.selected].at(-1), key = keys.find((item) => item.id === id);
  if (key) fnLightingView.color = fnLightingDraft()?.colors[fnLightingCellIndexes(key)[0]] || "#000000";
}
function fnLightingPage() {
  if (!fnLightingEditing()) return "";
  const draft = fnLightingDraft(), error = fnLightingView.errors.get(fnLightingDraftKey()),
    disabled = !draft || fnLightingView.busy, selected = fnLightingView.selected.size,
    persistent = Boolean(fnLightingView.caps.persistent), layer = fnLightingLayer(),
    profileName = localeLiteral(state.hardware.configNames[fnLightingProfile()]) || `⟦profileNumber¦${fnLightingProfile() + 1}⟧`,
    standaloneBackup = !persistent || !state.hardware.info?.customFirmware;
  return `<div class="fn-lighting-editor"><section class="panel">
    <div class="panel-head"><div><h2>⟦fn-lighting.FnColors¦${layer}¦${esc(profileName)}⟧</h2><p>⟦fn-lighting.SelectKeysInTheKeyboardPreviewAboveThen⟧</p></div><span class="badge ${draft?.dirty ? "experimental" : ""}">${fnLightingView.busy ? "⟦fn-lighting.Working⟧" : draft?.dirty ? "⟦fn-lighting.UnsavedChanges⟧" : draft ? "⟦fn-lighting.ReadFromKeyboard⟧" : "⟦fn-lighting.NotRead⟧"}</span></div>
    <p class="fn-lighting-storage">⟦fn-lighting.UseTheSidebarToSwitchTheActiveProfile¦${persistent ? "⟦fn-lighting.AppliedColorsAreSavedOnTheKeyboardAnd⟧" : "⟦fn-lighting.AppliedColorsLastForTheCurrentPoweredSession⟧"}⟧</p>
    <p class="fn-lighting-storage">⟦fn-lighting.FnLighting¦${fnLightingView.caps?.encoding === 1 ? "⟦fn-lighting.Rgb565BitColor⟧" : "⟦fn-lighting.Rgb888BitColor⟧"}⟧</p>
    ${error ? `<p class="fn-lighting-error" role="alert">${esc(error)}</p>` : ""}
    <label class="switch-row"><span><b>⟦fn-lighting.UseCustomColorsForFn¦${layer}⟧</b><small>⟦fn-lighting.WhenDisabledThisLayerUsesTheFactoryAction⟧</small></span><input id="fnLightingEnabled" class="toggle" type="checkbox" ${draft?.enabled ? "checked" : ""} ${disabled ? "disabled" : ""}></label>
    <div class="panel-head"><div><h2>⟦fn-lighting.SelectedKeyColors⟧</h2><p>⟦fn-lighting.KeySelectedInThePreviewApplyWritesThis¦${selected}¦${selected === 1 ? "" : "⟦grammar.pluralSuffix⟧"}⟧</p></div><div class="apply-row"><button class="button ghost" id="fnLightingSelectAll" ${disabled ? "disabled" : ""}>⟦fn-lighting.SelectAllKeys⟧</button><button class="button ghost" id="fnLightingClearSelection" ${disabled ? "disabled" : ""}>⟦fn-lighting.ClearSelection⟧</button></div></div>
    <div class="fn-lighting-color-row"><label class="field"><span>⟦fn-lighting.Color⟧</span><input id="fnLightingColor" type="color" value="${fnLightingView.color}" ${disabled || !selected ? "disabled" : ""}></label><label class="field"><span>⟦fn-lighting.Hex⟧</span><input id="fnLightingHex" type="text" value="${fnLightingView.color.toUpperCase()}" maxlength="7" data-keyboard-input="allow" ${disabled || !selected ? "disabled" : ""}></label><button class="button ghost" id="fnLightingBlack" ${disabled || !selected ? "disabled" : ""}>⟦fn-lighting.TurnSelectedKeysOff⟧</button></div>
    ${recentColorSwatches("data-fn-lighting-color", disabled || !selected)}
    ${standaloneBackup ? `<div class="apply-row fn-lighting-actions"><button class="button ghost" id="fnLightingExport" ${disabled ? "disabled" : ""}>⟦fn-lighting.ExportFnColors¦${layer}⟧</button><button class="button ghost" id="fnLightingImport" ${disabled ? "disabled" : ""}>⟦fn-lighting.ImportFnColors⟧</button><input type="file" id="fnLightingImportFile" accept=".json,application/json" hidden></div>` : ""}
  </section></div>`;
}
function fnLightingStageColor(value) {
  let color = normalizeHex(value);
  const draft = fnLightingDraft();
  if (!color || !draft || fnLightingView.busy) return false;
  if (fnLightingView.caps?.encoding === 1) color = window.AE64FnRgb.quantizeFn565Color(color);
  fnLightingView.color = color;
  for (const id of fnLightingView.selected) {
    const key = keys.find((candidate) => candidate.id === id);
    if (key) for (const index of fnLightingCellIndexes(key)) draft.colors[index] = color;
  }
  if (fnLightingView.selected.size) draft.dirty = true;
  return true;
}
function stageFnLightingBackup(value, layer) {
  if (!fnLightingAvailable() || fnLightingView.busy) throw new Error("⟦fn-lighting.ConnectAKeyboardWithCustomFnLightingFirst⟧");
  if (value.format !== "ae64-fn-rgb" || value.version !== 1 || value.rows !== 6 || value.cols !== 21 || ![1, 2, 3].includes(layer))
    throw new Error("⟦fn-lighting.ChooseAnAe64FnColorProfileExportedBy⟧");
  const key = `${fnLightingProfile()}:${layer}`, previous = fnLightingView.drafts.get(key);
  if (!previous) throw new Error(`⟦fn-lighting.WaitForFnColorsToLoadFromThe¦${layer}⟧`);
  const draft = fnLightingNormalizeProfile(value);
  draft.colors = canonicalFnColors(draft.colors);
  draft.originalColors = previous.originalColors;
  draft.originalEnabled = previous.originalEnabled;
  draft.revision = previous.revision;
  draft.dirty = true;
  if (typeof saveUI !== "undefined") saveUI.hold = true;
  fnLightingView.drafts.set(key, draft);
  fnLightingView.errors.delete(key);
  if (fnLightingDraftKey() === key) commitFnLightingSelection(fnLightingView.selected, [...fnLightingView.selected].at(-1));
  render();
}
function bindFnLightingPage() {
  if (state.page !== "lighting" || !fnLightingEditing()) return;
  const on = (selector, event, handler) => document.querySelector(selector)?.addEventListener(event, handler);
  on("#fnLightingEnabled", "change", (event) => {
    const draft = fnLightingDraft(); if (draft) { draft.enabled = event.target.checked; draft.dirty = true; render(); }
  });
  on("#fnLightingSelectAll", "click", () => { fnLightingView.selected = new Set(keys.map((key) => key.id)); render(); });
  on("#fnLightingClearSelection", "click", () => { fnLightingView.selected.clear(); render(); });
  on("#fnLightingColor", "change", (event) => { fnLightingStageColor(event.target.value); render(); });
  on("#fnLightingHex", "change", (event) => {
    if (!fnLightingStageColor(event.target.value)) showToast("⟦fn-lighting.UseASixDigitHexColorForExample⟧", true);
    render();
  });
  on("#fnLightingBlack", "click", () => { fnLightingStageColor("#000000"); render(); });
  document.querySelectorAll("[data-fn-lighting-color]").forEach((button) => button.addEventListener("click", () => { fnLightingStageColor(button.dataset.fnLightingColor); render(); }));
  on("#fnLightingExport", "click", () => {
    const draft = fnLightingDraft(); if (!draft) return;
    downloadJson(`ae64-profile-${fnLightingProfile() + 1}-fn-${fnLightingLayer()}.json`, {
      format: "ae64-fn-rgb", version: 1, rows: 6, cols: 21,
      profile: fnLightingProfile(), layer: fnLightingLayer(),
      enabled: draft.enabled, colors: canonicalFnColors(draft.colors),
    });
  });
  on("#fnLightingImport", "click", () => document.querySelector("#fnLightingImportFile")?.click());
  on("#fnLightingImportFile", "change", async (event) => {
    const file = event.target.files?.[0], generation = fnLightingView.generation, key = fnLightingDraftKey();
    if (!file) return;
    try {
      if (file.size > 32768) throw new Error("⟦fn-lighting.ThisFileIsTooLargeForAnFn⟧");
      const value = JSON.parse(await file.text());
      if (generation !== fnLightingView.generation || key !== fnLightingDraftKey() || state.writeInFlight || fnLightingView.busy) return;
      stageFnLightingBackup(value, fnLightingLayer());
    } catch (error) { showToast(error.message || String(error), true); }
  });
}
