"use strict";

/**
 * Shared key-value picker for advanced features.
 *
 * Key Combination, MPT, Mod-Tap, Toggle and End Trigger all choose one
 * 16-bit output value. Their allowed catalogs differ, but their interaction
 * should not. Callers provide grouped entries and a small completion callback.
 */
Object.assign(state, {
  advancedKeyPicker: null,
  advancedKeyPickerGroup: "basic",
  advancedKeyPickerSearch: "",
});

// A dialog may replace its working copy many times before the user presses Stage.
function stageAdvancedDraft() {
  state.stagedAdvancedDraft = clone(state.advancedDraft);
  state.dirty.advanced = true;
}
function advancedEditorStaged(draft) {
  return state.dirty.advanced && JSON.stringify(state.stagedAdvancedDraft) === JSON.stringify(draft);
}
function restoreStagedAdvanced(feature) {
  if (!state.dirty.advanced || state.stagedAdvancedDraft?.feature !== feature) return false;
  state.advancedDraft = clone(state.stagedAdvancedDraft);
  return true;
}

// Number pairs by physical position so USB read order and A/B order cannot change their identity.
function advancedPairStyles() {
  const pairs = new Map();
  function addPair(code, first, second) {
    if (!keys[first] || !keys[second] || first === second) return;
    const a = Math.min(first, second), b = Math.max(first, second);
    const token = [code, a, b].join(":");
    if (!pairs.has(token)) pairs.set(token, { code, a, b });
    return pairs.get(token);
  }
  for (const [id, record] of state.hardware.advancedByKey) {
    const mode = Number(record.mode);
    if (mode !== ADVANCED_MODE.SOCD && mode !== ADVANCED_MODE.RS) continue;
    const partner = keyAtFirmwarePosition(record.pairedRow, record.pairedCol);
    if (partner) addPair(mode === ADVANCED_MODE.SOCD ? "SOCD" : "RS", id, partner.id);
  }
  const draft = state.stagedAdvancedDraft ?? state.advancedDraft;
  const feature = advancedDraftFeatureCode(draft);
  const staged = state.dirty.advanced && (feature === "SOCD" || feature === "RS")
    ? addPair(feature, Number(draft.keyAId), Number(draft.keyBId)) : null;

  const counts = { SOCD: 0, RS: 0 };
  const accents = ["#54d7b6", "#ffb75c", "#61c7ff", "#ff8589", "#badd67", "#d6a2ff"];
  const byKey = new Map();
  let extra = 0;
  const sorted = [...pairs.values()].sort((left, right) => left.a - right.a || left.b - right.b);
  for (const pair of sorted) {
    const index = ++counts[pair.code];
    const base = ADVANCED_FEATURES.find((item) => item.code === pair.code);
    pair.color = index === 1 ? base.color : accents[extra] ?? `hsl(${(extra * 137) % 360} 80% 72%)`;
    if (index > 1) extra++;
    pair.label = (pair.code === "SOCD" ? "S" : "R") + index;
    pair.title = `${base.title} ${index} · ${keys[pair.a].n} + ${keys[pair.b].n}`;
    byKey.set(pair.a, pair);
    byKey.set(pair.b, pair);
  }
  if (staged) {
    byKey.set(staged.a, staged);
    byKey.set(staged.b, staged);
  }
  return { pairs, byKey };
}

function pairSlotOutput(key, code) {
  return Number(code) === defaultKeycode(key) ? "" : "<small>→ " + esc(keycodeLabel(code)) + "</small>";
}

function pairBadge(pair) {
  return '<span class="advanced-pair-label" style="--advanced-color:' + pair.color + '" title="' + esc(pair.title) + '">' + pair.label + '</span>';
}

// Every editor uses the board's physical order, even when the active layer is remapped.
function advancedKeyboard({ attribute, label, selected, layer = 0, eligible }) {
  const { byKey } = advancedPairStyles();
  const pair = selected.length === 2 || selected.length === 3;
  const rows = layout.map((_, row) => {
    const buttons = keys.filter((key) => key.uiRow === row).map((key) => {
      const slot = selected.indexOf(key.id);
      const marker = pair && slot >= 0 ? "ABC"[slot] : "";
      const mapped = displayedKeycode(key, layer) !== defaultKeycode(key)
        ? combinationMappingLabel(key, layer) : "";
      const name = mapped ? `${key.n} · ${mapped}` : key.n;
      const action = pair ? `⟦key-picker.SetKeyTo¦${"ABC"[state.socdPickerSlot] || "A"}⟧ ` : "⟦key-picker.Select⟧ ";
      const disabled = eligible && !eligible(key);
      const assignedPair = byKey.get(key.id);
      const prompt = disabled ? `⟦key-picker.IsUnavailableForThisAction¦${name}⟧` : action + name;
      const title = assignedPair ? `${prompt} · ${assignedPair.title}` : prompt;
      return `<button class="key${slot >= 0 ? " selected" : ""}${marker ? " pair-" + marker : ""}"
          type="button" style="--u:${key.u}${assignedPair ? ";--pair-edge:" + assignedPair.color : ""}" data-${attribute}="${key.id}" data-physical-key="${key.id}"
          title="${esc(title)}" aria-label="${esc(title)}" aria-pressed="${slot >= 0}" ${disabled ? "disabled" : ""}>
        <span class="mapped">${esc(key.n)}</span>
        ${mapped ? `<b>${esc(mapped)}</b>` : ""}
        ${assignedPair ? pairBadge(assignedPair) : ""}
        ${marker ? `<i aria-hidden="true">${marker}</i>` : ""}
      </button>`;
    });
    return `<div class="keyboard-row">${buttons.join("")}</div>`;
  });
  return `<div class="advanced-board"><div class="keyboard" role="group" aria-label="${esc(label)}">${rows.join("")}</div></div>`;
}

// Replacing a draft recreates the board. Keep the selected area in view on narrow screens.
function renderAdvancedEditor(body, markup) {
  const board = body.querySelector?.(".advanced-board");
  const offset = board?.scrollLeft || 0;
  const active = document.activeElement;
  const focused = body.contains?.(active) && active !== body;
  const attribute = focused && active.getAttributeNames().find((name) => name.startsWith("data-"));
  const selector = attribute ? "[" + attribute + '="' + CSS.escape(active.getAttribute(attribute)) + '"]' : null;
  body.innerHTML = markup;
  if (offset && body.closest("dialog")?.open) body.querySelector(".advanced-board").scrollLeft = offset;
  if (focused) {
    const replacement = active.id ? document.getElementById(active.id) : selector && body.querySelector(selector);
    const target = replacement && !replacement.disabled ? replacement : body.closest("dialog").querySelector(".dialog-close-button");
    target.focus({ preventScroll: true });
  }
}

function advancedKeyPickerEntries(codes, disabled = new Set()) {
  return [...new Set(codes.map(Number))].map((code) => ({
    code,
    label: keycodeLabel(code),
    disabled: disabled.has(code),
  }));
}

function advancedKeyPickerGroups(groups, disabled = new Set()) {
  return groups
    .map((group) => ({
      id: String(group.id),
      label: String(group.label),
      entries: Array.isArray(group.entries)
        ? group.entries.map((entry) => ({
            code: Number(entry.code),
            label: String(entry.label || keycodeLabel(entry.code)),
            disabled: Boolean(entry.disabled || disabled.has(Number(entry.code))),
          }))
        : advancedKeyPickerEntries(group.codes || [], disabled),
    }))
    .filter((group) => group.entries.length);
}

function openAdvancedKeyPicker(options) {
  const disabled = new Set((options.disabledCodes || []).map(Number)),
    groups = advancedKeyPickerGroups(options.groups || [], disabled),
    current = Number(options.current) || 0,
    containing = groups.find((group) =>
      group.entries.some((entry) => entry.code === current),
    );
  if (!groups.length) return showToast("⟦key-picker.NoCompatibleKeyValuesAreAvailable⟧", true);
  state.advancedKeyPicker = {
    title: options.title || "⟦chooseKeyValue⟧",
    eyebrow: options.eyebrow || "⟦sharedAdvancedPicker⟧",
    context: options.context || "⟦key-picker.AdvancedFeature⟧",
    description: options.description || "⟦chooseCompatibleKeyValue⟧",
    current,
    groups,
    exclusion: options.exclusion || "⟦key-picker.OnlyValuesSupportedByThisFeatureAreShown⟧",
    allowClear: Boolean(options.allowClear),
    clearLabel: options.clearLabel || "⟦key-picker.ClearValue⟧",
    accent: options.accent || "var(--mint)",
    onSelect: options.onSelect,
    onClear: options.onClear,
  };
  state.advancedKeyPickerGroup = containing?.id || groups[0].id;
  state.advancedKeyPickerSearch = "";
  renderAdvancedKeyPicker();
  const dialog = document.querySelector("#advancedKeyPickerDialog");
  if (!dialog?.open) openDialog(dialog);
  queueMicrotask(() => document.querySelector("#advancedKeyPickerSearch")?.focus());
}

function renderAdvancedKeyPicker() {
  const picker = state.advancedKeyPicker,
    body = document.querySelector("#advancedKeyPickerBody"),
    title = document.querySelector("#advancedKeyPickerTitle"),
    eyebrow = document.querySelector("#advancedKeyPickerEyebrow");
  if (!picker || !body) return;
  const group = picker.groups.find((entry) => entry.id === state.advancedKeyPickerGroup) || picker.groups[0],
    query = state.advancedKeyPickerSearch.trim().toLowerCase(),
    entries = group.entries.filter((entry) => displayText(entry.label).toLowerCase().includes(query)),
    currentLabel = picker.current ? keycodeLabel(picker.current) : "⟦dks.NotAssigned⟧";
  if (title) title.textContent = picker.title;
  if (eyebrow) eyebrow.textContent = picker.eyebrow;
  body.style.setProperty("--picker-accent", picker.accent);
  body.innerHTML = `<div class="advanced-picker-shell"><aside class="advanced-picker-sidebar"><div class="advanced-picker-context"><span>${esc(picker.context)}</span><strong>${esc(currentLabel)}</strong><small>${esc(picker.description)}</small></div><div class="advanced-picker-tabs" role="tablist" aria-label="⟦key-picker.CompatibleKeyGroups⟧">${picker.groups.map((entry) => `<button type="button" role="tab" data-advanced-picker-group="${esc(entry.id)}" class="${entry.id === group.id ? "active" : ""}" aria-selected="${entry.id === group.id}"><span>${esc(entry.label)}</span><b>${entry.entries.length}</b></button>`).join("")}</div>${picker.allowClear && picker.current ? `<button class="button ghost advanced-picker-clear" id="clearAdvancedPickerValue" type="button">${esc(picker.clearLabel)}</button>` : ""}</aside><section class="advanced-picker-catalog"><label class="advanced-picker-search"><span>⟦searchCompatibleValues⟧</span><input class="search-input" id="advancedKeyPickerSearch" type="search" autocomplete="off" placeholder="⟦typeKeyName⟧" value="${esc(state.advancedKeyPickerSearch)}"></label><div class="advanced-picker-grid">${entries.length ? entries.map((entry) => `<button type="button" data-advanced-picker-code="${entry.code}" data-advanced-picker-label="${esc(displayText(entry.label).toLowerCase())}" class="${entry.code === picker.current ? "active" : ""}" ${entry.disabled ? "disabled" : ""}><span>${entry.code === picker.current ? "CURRENT" : entry.disabled ? "⟦inUse⟧" : "⟦keyValue⟧"}</span><b>${esc(entry.label)}</b><small>0x${entry.code.toString(16).padStart(4, "0").toUpperCase()}</small></button>`).join("") : '<p class="advanced-picker-empty">⟦noMatchingKeyValues⟧</p>'}</div><p class="advanced-picker-exclusion">${esc(picker.exclusion)}</p></section></div>`;
  bindAdvancedKeyPicker();
}

function bindAdvancedKeyPicker() {
  document.querySelectorAll("[data-advanced-picker-group]").forEach((button) =>
    button.addEventListener("click", () => {
      state.advancedKeyPickerGroup = button.dataset.advancedPickerGroup;
      state.advancedKeyPickerSearch = "";
      renderAdvancedKeyPicker();
    }),
  );
  document.querySelector("#advancedKeyPickerSearch")?.addEventListener("input", (event) => {
    state.advancedKeyPickerSearch = event.target.value;
    renderAdvancedKeyPicker();
    const search = document.querySelector("#advancedKeyPickerSearch");
    search?.focus();
    search?.setSelectionRange(search.value.length, search.value.length);
  });
  document.querySelectorAll("[data-advanced-picker-code]").forEach((button) =>
    button.addEventListener("click", () => {
      const picker = state.advancedKeyPicker,
        code = Number(button.dataset.advancedPickerCode);
      picker.current = code;
      closeDialog(document.querySelector("#advancedKeyPickerDialog"));
      picker.onSelect?.(code);
    }),
  );
  document.querySelector("#clearAdvancedPickerValue")?.addEventListener("click", () => {
    const picker = state.advancedKeyPicker;
    closeDialog(document.querySelector("#advancedKeyPickerDialog"));
    picker.onClear?.();
  });
}

