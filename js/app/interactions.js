"use strict"; /**
 * AE64 Pro Control — page interactions.
 *
 * Loaded as an ordered classic script. Top-level declarations are shared
 * with the other application files; keep the order in index.html intact.
 * Stages form edits and binds controls created by the active page renderer.
 */
function stagePerformance(field, value) {
  stagePerformanceFields({ [field]: value });
}
function stagePerformanceFields(values) {
  const updateIndicators = ["mode", "normalPress", "rtFirstTouch", "pressDeadStroke", "releaseDeadStroke"]
    .some((field) => Object.hasOwn(values, field));
  selectedKeyIds().forEach((id) => {
    const performance = Object.assign(state.profile.performance[id], values);
    state.dirty.performance.add(id);
    if (updateIndicators) {
      const indicators = document.querySelector(`.performance-board [data-key="${id}"] .performance-indicators`);
      if (indicators) indicators.innerHTML = performanceIndicators(performance);
    }
  });
  renderStatus();
}
function stageSetting(field, value) {
  state.profile.settings[field] = value;
  state.dirty.settings.add(field);
  renderStatus();
}
function stageSocdPair() {
  const draft = state.advancedDraft,
    keyA = keys[Number(draft.keyAId)],
    keyB = keys[Number(draft.keyBId)];
  if (!keyA || !keyB) return showToast("⟦interactions.ChooseTwoValidPhysicalKeysForSocd⟧", true);
  if (keyA.id === keyB.id) return showToast("⟦interactions.SocdKeyAAndKeyBMustBe⟧", true);
  draft.feature = "SOCD";
  draft.delay = Math.round(clamp(draft.delay, 0, 50));
  draft.socdMode = clamp(draft.socdMode, SOCD_MODE.LAST_OVERRIDE, SOCD_MODE.NEUTRAL);
  draft.keycodes = [displayedKeycode(keyA, 0), displayedKeycode(keyB, 0)];
  const recordA = state.hardware.advancedByKey.get(keyA.id),
    partnerA = recordA
      ? keyAtFirmwarePosition(recordA.pairedRow, recordA.pairedCol)
      : null;
  if (Number(recordA?.mode) === ADVANCED_MODE.SOCD && partnerA?.id === keyB.id) {
    state.dirty.advancedRemovals.delete(keyA.id);
    state.dirty.advancedRemovals.delete(keyB.id);
  }
  stageAdvancedDraft();
  render();
  renderSocdConfiguration();
  showToast(`⟦interactions.StagedFor¦${SOCD_MODES[draft.socdMode].name}¦${keyA.n}¦${keyB.n}⟧`);
}
function openAdvancedFeatureInfo(code) {
  const content = advancedFeatureInfoMarkup(code),
    dialog = document.querySelector("#advancedInfoDialog"),
    title = document.querySelector("#advancedInfoTitle"),
    body = document.querySelector("#advancedInfoBody");
  title.textContent = content.title;
  body.innerHTML = content.body;
  openDialog(dialog);
}
function renderSocdConfiguration() {
  const body = document.querySelector("#socdConfigBody");
  if (!body) return;
  document.querySelector("#socdConfigTitle").textContent = "⟦configureSocd⟧";
  renderAdvancedEditor(body, socdEditor());
  bindSocdConfiguration();
}
function openSocdConfiguration() {
  if (!restoreStagedAdvanced("SOCD") && state.advancedDraft.feature !== "SOCD")
    state.advancedDraft = defaultSocdDraft();
  state.socdPickerSlot = 0;
  renderSocdConfiguration();
  openDialog(document.querySelector("#socdConfigDialog"));
}
function selectSocdPickerKey(id) {
  const keyId = Number(id),
    key = keys.find((candidate) => candidate.id === keyId),
    slot = Number(state.socdPickerSlot) === 1 ? 1 : 0,
    otherSlot = slot === 0 ? 1 : 0,
    fields = ["keyAId", "keyBId"];
  if (!key) return;
  if (Number(state.advancedDraft[fields[otherSlot]]) === keyId)
    state.advancedDraft[fields[otherSlot]] = Number(
      state.advancedDraft[fields[slot]],
    );
  state.advancedDraft[fields[slot]] = keyId;
  state.advancedDraft.keycodes = null;
  if (slot === 0) state.socdPickerSlot = 1;
  renderSocdConfiguration();
}
function bindSocdConfiguration() {
  document.querySelectorAll("[data-socd-picker-slot]").forEach((button) =>
    button.addEventListener("click", () => {
      state.socdPickerSlot = Number(button.dataset.socdPickerSlot) === 1 ? 1 : 0;
      renderSocdConfiguration();
    }),
  );
  document.querySelectorAll("[data-socd-picker-key]").forEach((button) =>
    button.addEventListener("click", () =>
      selectSocdPickerKey(button.dataset.socdPickerKey),
    ),
  );
  document.querySelectorAll("[data-socd-mode]").forEach((button) =>
    button.addEventListener("click", () => {
      state.advancedDraft.socdMode = Number(button.dataset.socdMode);
      renderSocdConfiguration();
    }),
  );
  document.querySelector("#socdDelay")?.addEventListener("change", (event) => {
    state.advancedDraft.delay = Math.round(clamp(event.target.value, 0, 50));
    event.target.value = state.advancedDraft.delay;
  });
  document.querySelector("#stageSocd")?.addEventListener("click", stageSocdPair);
  document.querySelector("#readAdvanced")?.addEventListener("click", readAdvanced);
}
function bindNumberPair(id, fields) {
  const number = document.querySelector(`#${id}`),
    range = document.querySelector(`[data-range-for="${id}"]`);
  if (!number || !range) return;
  const update = (source, other) => {
    const value = clamp(source.value, Number(source.min), Number(source.max));
    other.value = value;
    stagePerformanceFields(
      Object.fromEntries(
        (Array.isArray(fields) ? fields : [fields]).map((field) => [field, value]),
      ),
    );
  };
  number.addEventListener("input", () => update(number, range));
  range.addEventListener("input", () => update(range, number));
}
function setRapidTriggerForSelection(enabled) {
  stagePerformance("mode", enabled ? 1 : 0);
  render();
}
function setRtIndependenceForSelection(enabled) {
  selectedKeyIds().forEach((id) => {
    const token = rtIndependenceToken(id);
    if (enabled) {
      state.rtIndependentKeys.add(token);
    } else {
      state.rtIndependentKeys.delete(token);
      const item = state.profile.performance[id];
      if (Number(item.rtRelease) !== Number(item.rtPress)) {
        item.rtRelease = item.rtPress;
        state.dirty.performance.add(id);
      }
    }
  });
  render();
}
function deadZoneMemoryToken(id) {
  return `${Number(state.profile.profileIndex)}:${Number(id)}`;
}
function setDeadZonesForSelection(enabled) {
  selectedKeyIds().forEach((id) => {
    const item = state.profile.performance[id],
      token = deadZoneMemoryToken(id);
    if (enabled) {
      const saved = state.deadZoneMemory.get(token) || {
        pressDeadStroke: 0.1,
        releaseDeadStroke: 0.1,
      },
        press = clamp(saved.pressDeadStroke, 0, 1),
        release = clamp(saved.releaseDeadStroke, 0, 1),
        hasEnabledValue = press > 0 || release > 0;
      item.pressDeadStroke = hasEnabledValue ? press : 0.1;
      item.releaseDeadStroke = hasEnabledValue ? release : 0.1;
    } else {
      if (deadZonesEnabled(item)) {
        state.deadZoneMemory.set(token, {
          pressDeadStroke: Number(item.pressDeadStroke) || 0,
          releaseDeadStroke: Number(item.releaseDeadStroke) || 0,
        });
      }
      item.pressDeadStroke = 0;
      item.releaseDeadStroke = 0;
    }
    state.dirty.performance.add(id);
  });
  render();
}
function assignSwitchProfile(axisV2Id) {
  const profile = switchCatalogEntry(axisV2Id);
  if (!profile) return showToast("⟦interactions.ThatSwitchProfileIsNoLongerAvailable⟧", true);
  selectedKeyIds().forEach((id) => {
    Object.assign(state.profile.performance[id], {
      axisV2Id: profile.axisV2Id,
      axisRangeMax: profile.axisRangeMax,
      axisCoefficient: profile.axisCoefficient,
    });
    state.switchAssignmentKeys.add(id);
    state.dirty.performance.add(id);
  });
  render();
  showToast(
    `⟦interactions.StagedForKeyRecalibrateAfterApplying¦${profile.name}¦${selectedKeyIds().length}¦${selectedKeyIds().length === 1 ? "" : "⟦grammar.pluralSuffix⟧"}⟧`,
  );
}
async function selectMappingLayer(layer) {
  const resolvedLayer = Number(layer);
  if (!Number.isInteger(resolvedLayer) || resolvedLayer < 0 || resolvedLayer > 3)
    return;
  state.profile.layer = resolvedLayer;
  if (connected()) {
    showProgress(
      `⟦interactions.Reading¦${resolvedLayer ? `⟦interactions.Fn¦${resolvedLayer}⟧` : "⟦mainLayer⟧"}⟧`,
      "⟦interactions.LoadingAllPhysicalKeyAssignmentsFromTheKeyboard⟧",
    );
    try {
      await readKeymapLayer(resolvedLayer);
    } catch (error) {
      showToast(error.message, true);
    } finally {
      hideProgress();
    }
  }
  syncCombinationEditor();
  render();
}

function refreshLightingSelection() {
  document
    .querySelectorAll(".unified-lighting-preview [data-key],.unified-lighting-preview [data-fn-lighting-key]")
    .forEach((node) => {
      const selected =
        state.lightingTab === "perKey" &&
        state.lightingSelectedKeys.has(Number(node.dataset.key)) || fnLightingEditing() && fnLightingView.selected.has(Number(node.dataset.fnLightingKey));
      node.classList.toggle("selected", selected);
      node.setAttribute("aria-pressed", String(selected));
    });
  document
    .querySelectorAll(".unified-lighting-preview [data-strip-led]")
    .forEach((node) => {
      const selected =
        state.lightingTab === "strip" &&
        state.stripSelection.has(Number(node.dataset.stripLed));
      node.classList.toggle("selected", selected);
      node.setAttribute("aria-pressed", String(selected));
    });
  const summary = document.querySelector("#lightingSelectionSummary");
  if (summary) {
    const count =
        fnLightingEditing() ? fnLightingView.selected.size : state.lightingTab === "perKey"
          ? lightingKeyIds().length
          : stripLedIds().length,
      label =
        fnLightingEditing() || state.lightingTab === "perKey"
          ? "⟦grammar.key⟧" + (count === 1 ? "" : "⟦grammar.pluralSuffix⟧")
          : `⟦interactions.Led¦${count === 1 ? "" : "⟦grammar.pluralSuffix⟧"}⟧`;
    summary.innerHTML = fnLightingEditing() ? `⟦fn-lighting.Selected⟧ <b>${count}</b> ${label}` : `⟦fn-lighting.Selected⟧ <b>${count} ${label}</b>`;
  }
}
function stageLightingMode(mode, target) {
  const strip = target === "strip", lighting = state.profile.lighting;
  (strip ? lighting.decorative.base : lighting.base).mode = Number(mode);
  state.dirty[strip ? "decorativeBase" : "lightingBase"] = true;
  render();
}
function refreshKeySelection() {
  document.querySelectorAll(".layout-board [data-key]").forEach((node) => {
    const selected = state.selectedKeys.has(Number(node.dataset.key));
    node.classList.toggle("selected", selected);
    node.setAttribute("aria-pressed", String(selected));
  });
}
function commitKeySelection(selection, primary) {
  if (!selection.size && Number.isInteger(primary)) selection.add(primary);
  state.selectedKeys = selection;
  if (selection.size)
    state.profile.selected = selection.has(primary)
      ? primary
      : [...selection].at(-1);
  refreshKeySelection();
}
function updateKeyMarquee(event) {
  const drag = state.keySelectionDrag;
  if (!drag || event.pointerId !== drag.pointerId) return;
  const left = Math.min(drag.startX, event.clientX),
    top = Math.min(drag.startY, event.clientY),
    width = Math.abs(event.clientX - drag.startX),
    height = Math.abs(event.clientY - drag.startY),
    bounds = drag.surface.getBoundingClientRect();
  if (!drag.moved && width < 4 && height < 4) return;
  drag.moved = true;
  Object.assign(drag.marquee.style, {
    left: `${left - bounds.left}px`,
    top: `${top - bounds.top}px`,
    width: `${Math.max(1, width)}px`,
    height: `${Math.max(1, height)}px`,
  });
  drag.marquee.classList.add("active");
  const inside = [...drag.surface.querySelectorAll("[data-key]")]
    .filter((node) => {
      const rect = node.getBoundingClientRect(),
        centerX = rect.left + rect.width / 2,
        centerY = rect.top + rect.height / 2;
      // Include both endpoints, even for a straight drag along a row.
      if (drag.remap) return rect.left <= left + width && rect.right >= left &&
        rect.top <= top + height && rect.bottom >= top;
      return centerX >= left && centerX <= left + width && centerY >= top && centerY <= top + height;
    })
    .map((node) => Number(node.dataset.key));
  const next = new Set(drag.ctrl ? [...drag.initial, ...inside] : inside);
  if (drag.remap && !next.size) commitKeySelection(drag.initial, drag.primary);
  else commitKeySelection(next, drag.startKey);
}
function stopKeySelection(event) {
  const drag = state.keySelectionDrag;
  if (!drag || (event?.pointerId != null && event.pointerId !== drag.pointerId)) return;
  if (drag.remap && event?.type === "pointerup") updateKeyMarquee(event);
  window.removeEventListener("blur", stopKeySelection);
  document.removeEventListener("pointermove", updateKeyMarquee);
  document.removeEventListener("pointerup", stopKeySelection);
  document.removeEventListener("pointercancel", stopKeySelection);
  state.keySelectionDrag = null;
  drag.marquee.classList.remove("active");
  if (drag.remap) {
    if (event?.type !== "pointerup") {
      commitKeySelection(drag.initial, drag.primary);
      return;
    }
    // Use the normal click handler for taps, modifiers and keyboard activation.
    if (!drag.moved) return;
  }
  if (!drag.moved) {
    if (Number.isInteger(drag.startKey)) {
      const selection = new Set(drag.initial);
      if (drag.ctrl && selection.has(drag.startKey) && selection.size > 1) {
        selection.delete(drag.startKey);
      } else {
        if (!drag.ctrl) selection.clear();
        selection.add(drag.startKey);
      }
      commitKeySelection(selection, drag.startKey);
    } else if (!drag.ctrl) {
      state.selectedKeys.clear();
      refreshKeySelection();
    }
  }
  render();
  if (connected())
    readSelectedKey()
      .then(() => { if (!state.keySelectionDrag) render(); })
      .catch((error) => showToast(error.message, true));
}
function beginKeySelection(event) {
  const remap = state.page === "keymap";
  if (event.button !== 0 || state.calibrationActive || state.keySelectionDrag || (remap && toolOperationBusy())) return;
  const keyboardSurface = event.target.closest(".keyboard-wrap");
  if (!keyboardSurface || !event.currentTarget.contains(keyboardSurface)) return;
  event.preventDefault();
  const surface = event.currentTarget,
    startKey = Number(event.target.closest("[data-key]")?.dataset.key);
  state.keySelectionDrag = {
    surface, remap, pointerId: event.pointerId, primary: state.profile.selected,
    marquee: surface.querySelector(".key-selection-marquee"),
    startX: event.clientX,
    startY: event.clientY,
    startKey: Number.isInteger(startKey) ? startKey : null,
    initial: new Set(state.selectedKeys),
    ctrl: event.ctrlKey || (remap && (event.metaKey || event.shiftKey)),
    moved: false,
  };
  if (remap) window.addEventListener("blur", stopKeySelection);
  document.addEventListener("pointermove", updateKeyMarquee);
  document.addEventListener("pointerup", stopKeySelection);
  document.addEventListener("pointercancel", stopKeySelection);
}
function bindKeySelection() {
  document
    .querySelectorAll(".layout-board")
    .forEach((node) => node.addEventListener("pointerdown", beginKeySelection));
}
function marqueeSelection(initial, inside, ctrl) {
  if (!ctrl) return new Set(inside);
  const selection = new Set(initial);
  inside.forEach((index) => {
    if (selection.has(index)) selection.delete(index);
    else selection.add(index);
  });
  return selection;
}
function commitLightingSelection(kind, selection, primary) {
  if (kind === "ns") return markNsLed(selection);
  if (kind === "fn") {
    commitFnLightingSelection(selection, primary);
  } else if (kind === "key") {
    state.lightingSelectedKeys = selection;
    if (selection.size) {
      state.profile.selected = selection.has(primary)
        ? primary
        : [...selection].at(-1);
      state.selectedKeys = new Set([state.profile.selected]);
    }
  } else {
    state.stripSelection = selection;
    if (selection.size)
      state.stripSelected = selection.has(primary)
        ? primary
        : [...selection].at(-1);
  }
  refreshLightingSelection();
}
function updateLightingMarquee(event) {
  const drag = state.selectionDrag;
  if (!drag) return;
  if (drag.kind === "ns" && (!nsLedEditing() || drag.scope !== nsLedCurrent())) { cancelLightingSelection(); return; }
  if (drag.kind === "fn" && (!fnLightingEditing() || drag.scope !== fnLightingDraftKey())) { cancelLightingSelection(); return; }
  const left = Math.min(drag.startX, event.clientX),
    top = Math.min(drag.startY, event.clientY),
    width = Math.abs(event.clientX - drag.startX),
    height = Math.abs(event.clientY - drag.startY),
    bounds = drag.surface.getBoundingClientRect();
  if (width < 4 && height < 4) return;
  drag.moved = true;
  Object.assign(drag.marquee.style, {
    left: `${left - bounds.left + drag.surface.scrollLeft}px`,
    top: `${top - bounds.top + drag.surface.scrollTop}px`,
    width: `${width}px`,
    height: `${height}px`,
  });
  drag.marquee.classList.add("active");
  const inside = [...drag.surface.querySelectorAll(drag.selector)]
    .filter((node) => {
      const rect = node.getBoundingClientRect(),
        centerX = rect.left + rect.width / 2,
        centerY = rect.top + rect.height / 2;
      return (
        centerX >= left &&
        centerX <= left + width &&
        centerY >= top &&
        centerY <= top + height
      );
    })
    .map((node) =>
      Number(drag.kind === "ns" ? node.dataset.nsLed : drag.kind === "fn" ? node.dataset.fnLightingKey : drag.kind === "key" ? node.dataset.key : node.dataset.stripLed),
    );
  commitLightingSelection(
    drag.kind,
    marqueeSelection(drag.initial, inside, drag.ctrl),
    drag.startIndex,
  );
}
function cancelLightingSelection() {
  const drag = state.selectionDrag;
  if (!drag) return;
  document.removeEventListener("pointermove", updateLightingMarquee);
  document.removeEventListener("pointerup", stopLightingSelection);
  document.removeEventListener("pointercancel", stopLightingSelection);
  state.selectionDrag = null;
  drag.marquee.classList.remove("active");
}
function stopLightingSelection(event) {
  const drag = state.selectionDrag;
  if (!drag) return;
  cancelLightingSelection();
  if (drag.kind === "ns" && (event?.type === "pointercancel" || !nsLedEditing() || drag.scope !== nsLedCurrent())) {
    if (drag.scope === nsLedCurrent()) markNsLed(drag.initial);
    render(); return;
  }
  if (drag.kind === "fn" && (event?.type === "pointercancel" || drag.scope !== fnLightingDraftKey())) {
    if (drag.scope === fnLightingDraftKey()) commitFnLightingSelection(drag.initial, drag.startIndex);
    render(); return;
  }
  if (!drag.moved) {
    const inside = Number.isInteger(drag.startIndex) ? [drag.startIndex] : [];
    commitLightingSelection(
      drag.kind,
      marqueeSelection(drag.initial, inside, drag.ctrl),
      drag.startIndex,
    );
  }
  render();
}
function beginLightingSelection(event) {
  if (typeof nsLedEditing === "function" && nsLedEditing() && nsLedCurrent().draft.effect) return;
  if (event.button !== 0 || !["perKey", "strip"].includes(state.lightingTab) && !fnLightingEditing())
    return;
  if (fnLightingEditing() && (fnLightingView.busy || !fnLightingDraft())) return;
  event.preventDefault();
  const surface = event.currentTarget,
    kind = typeof nsLedEditing === "function" && nsLedEditing() ? "ns" : fnLightingEditing() ? "fn" : state.lightingTab === "perKey" ? "key" : "strip",
    selector = kind === "ns" ? "[data-ns-led]" : kind === "fn" ? "[data-fn-lighting-key]" : kind === "key" ? "[data-key]" : "[data-strip-led]",
    startNode = event.target.closest(selector),
    startIndex = startNode
      ? Number(kind === "ns" ? startNode.dataset.nsLed : kind === "fn" ? startNode.dataset.fnLightingKey : kind === "key" ? startNode.dataset.key : startNode.dataset.stripLed)
      : null,
    initial = new Set(
      kind === "ns" ? nsLedCurrent().selection : kind === "fn" ? fnLightingView.selected : kind === "key" ? state.lightingSelectedKeys : state.stripSelection,
    );
  state.selectionDrag = {
    surface,
    marquee: surface.querySelector(".lighting-selection-marquee"),
    kind,
    selector,
    startX: event.clientX,
    startY: event.clientY,
    startIndex: Number.isInteger(startIndex) ? startIndex : null,
    initial,
    ctrl: event.ctrlKey || event.metaKey,
    scope: kind === "ns" ? nsLedCurrent() : kind === "fn" ? fnLightingDraftKey() : null,
    moved: false,
  };
  document.addEventListener("pointermove", updateLightingMarquee);
  document.addEventListener("pointerup", stopLightingSelection);
  document.addEventListener("pointercancel", stopLightingSelection);
}
function bindLightingSelection() {
  if (!["perKey", "strip"].includes(state.lightingTab) && !fnLightingEditing()) return;
  document
    .querySelector(".unified-preview-scroll")
    ?.addEventListener("pointerdown", beginLightingSelection);
}

function bindPage() {
  if (state.page === "overview") { bindGamepadOverview(); bindMappingKeySelection(); }
  if (state.page === "performance") bindKeySelection();
  if (state.page === "keymap") bindMappingKeySelection();
  if (state.page === "advanced") bindMappingKeySelection();
  document.querySelectorAll("[data-goto]").forEach((button) =>
    button.addEventListener("click", () => {
      if (button.dataset.goto === "performance") {
        state.selectedKeys = new Set([selectedKey().id]);
        openActuationTuning();
        return;
      }
      state.page = button.dataset.goto;
      render();
    }),
  );
  if (state.page === "performance") {
    const performance = state.profile.performance[selectedKey().id],
      rapidTrigger = [1,2].includes(Number(performance.mode)),
      independentRt = rtIndependentForKey(selectedKey().id, performance);
    document.querySelectorAll("[data-performance-workspace]").forEach((button) =>
      button.addEventListener("click", async () => {
        state.performanceWorkspace = button.dataset.performanceWorkspace;
        if (
          state.performanceWorkspace === "switches" &&
          state.switchAssignmentsStatus === "error"
        ) state.switchAssignmentsStatus = "idle";
        render();
        if (
          state.performanceWorkspace === "switches" &&
          connected() &&
          state.switchAssignmentsStatus === "idle"
        ) {
          try {
            await readAllPerformanceRecords();
          } catch (error) {
            showToast(error.message, true);
          }
        }
      }),
    );
    document
      .querySelector("#performanceMode")
      ?.addEventListener("change", (event) =>
        setRapidTriggerForSelection(event.target.checked),
      );
    document.querySelector("#continuousRt")?.addEventListener("change", e => { stagePerformance("mode",e.target.checked ? 1 : 2); render(); });
    document.querySelector("#syncRt")
      ?.addEventListener("change", (event) =>
        setRtIndependenceForSelection(!event.target.checked),
      );
    document
      .querySelector("#normalReleaseExperiment")
      ?.addEventListener("change", (event) => {
        state.showNormalReleaseExperimental = event.target.checked;
        render();
      });
    document
      .querySelector("#deadZoneToggle")
      ?.addEventListener("change", (event) =>
        setDeadZonesForSelection(event.target.checked),
      );
    bindNumberPair(
      "actuationDistance",
      rapidTrigger ? "rtFirstTouch" : "normalPress",
    );
    if (!rapidTrigger && state.showNormalReleaseExperimental)
      bindNumberPair("normalRelease", "normalRelease");
    if (rapidTrigger) {
      bindNumberPair("rtPress", independentRt ? "rtPress" : ["rtPress", "rtRelease"]);
      bindNumberPair("rtRelease", "rtRelease");
    }
    ["pressDeadStroke", "releaseDeadStroke"].forEach((field) =>
      bindNumberPair(field, field),
    );
    document
      .querySelector("[data-copy-performance]")
      ?.addEventListener("click", () => {
        const source = state.profile.performance[selectedKey().id],
          tuningFields = [
            "mode",
            "normalPress",
            "normalRelease",
            "rtFirstTouch",
            "rtPress",
            "rtRelease",
            "pressDeadStroke",
            "releaseDeadStroke",
          ];
        keys.forEach((key) => {
          tuningFields.forEach((field) => {
            state.profile.performance[key.id][field] = source[field];
          });
          state.dirty.performance.add(key.id);
        });
        render();
        showToast("⟦interactions.PerformanceSettingsStagedForAllKeys⟧");
      });
    if (state.performanceWorkspace === "switches") bindSwitchReference();
    document
      .querySelector("#switchSearch")
      ?.addEventListener("input", (event) => {
        state.switchSearch = event.target.value;
        render();
        const search = document.querySelector("#switchSearch");
        search?.focus();
        search?.setSelectionRange(search.value.length, search.value.length);
      });
    document.querySelectorAll("[data-switch-brand]").forEach((button) =>
      button.addEventListener("click", () => {
        state.switchBrand = button.dataset.switchBrand;
        render();
      }),
    );
    document.querySelectorAll("[data-axis-v2-id]").forEach((button) =>
      button.addEventListener("click", () =>
        assignSwitchProfile(Number(button.dataset.axisV2Id)),
      ),
    );
    document.querySelectorAll("[data-switch-image]").forEach((image) => {
      const showPlaceholder = () => {
        image.hidden = true;
        const placeholder = image.parentElement?.querySelector(
          "[data-switch-image-placeholder]",
        );
        if (placeholder) placeholder.hidden = false;
      };
      image.addEventListener("error", showPlaceholder, { once: true });
      if (image.complete && !image.naturalWidth) showPlaceholder();
    });
    document.querySelector("#calibrationToggle")?.addEventListener("click", () =>
      state.calibrationActive ? stopCalibration(true) : startCalibration(),
    );
    document
      .querySelector("#livePressDistanceToggle")
      ?.addEventListener("change", (event) => {
        state.livePressDistance = event.target.checked;
        if (!state.livePressDistance) stopTravelPolling(true);
        render();
      });
    document.querySelector("#livePressSelectionOnly")?.addEventListener("change", (event) => {
      state.livePressSelectionOnly = event.target.checked;
      render();
    });
    if (state.livePressDistance) startTravel();
    if (
      state.performanceWorkspace === "switches" &&
      connected() &&
      state.switchAssignmentsStatus === "idle"
    )
      queueMicrotask(() =>
        readAllPerformanceRecords().catch((error) => showToast(error.message, true)),
      );
  }
  if (["overview", "keymap", "advanced"].includes(state.page)) {
    document.querySelectorAll("[data-layer]").forEach((button) =>
      button.addEventListener("click", () => selectMappingLayer(button.dataset.layer)),
    );
  }
  if (state.page === "keymap") {
    document.querySelector("#openMappingPicker")?.addEventListener("click", openMappingPicker);
    document.querySelectorAll("[data-mapping-group]").forEach((button) =>
      button.addEventListener("click", () => {
        state.mappingGroup = button.dataset.mappingGroup;
        state.mappingSearch = "";
        state.mappingPickerGroup = state.mappingGroup;
        openMappingPicker();
      }),
    );
    document.querySelector("#resetKeycode")?.addEventListener("click", () => {
      selectedKeyIds().forEach((id) => {
        state.profile.keycodes[state.profile.layer][id] = defaultKeycode(keys[id]);
        state.dirty.mapping.add(`${state.profile.layer}:${id}`);
      });
      render();
    });
  }
  if (state.page === "lighting") {
    const lighting = state.profile.lighting,
      stripLighting = lighting.decorative,
      activeBase =
        state.lightingTab === "strip" ? stripLighting.base : lighting.base;
    bindLightingSelection();
    if (typeof bindNsLed === "function") bindNsLed();
    document.querySelectorAll("[data-lighting-tab]").forEach((button) =>
      button.addEventListener("click", () => {
        state.lightingTab = button.dataset.lightingTab;
        render();
      }),
    );
    document
      .querySelector("#lightingOpen")
      ?.addEventListener("change", (event) => {
        activeBase.open = event.target.checked;
        activeBase.openMode = activeBase.open
          ? state.lightingTab === "strip"
            ? LIGHTING_OPEN_MODE.LOWER
            : LIGHTING_OPEN_MODE.BOTH
          : LIGHTING_OPEN_MODE.OFF;
        if (state.lightingTab === "strip") state.dirty.decorativeBase = true;
        else state.dirty.lightingBase = true;
        render();
      });
    document
      .querySelector("#lightingLive")
      ?.addEventListener("change", (event) => {
        state.liveLighting = event.target.checked;
        if (!state.liveLighting) {
          state.hardware.fnPressed = false;
          state.hardware.fnStatus = 0;
          state.hardware.fnLayer = 0;
          state.hardware.fnTriggerId = null;
        }
        render();
      });
    const stageDoubleLighting = (mask, enabled) => {
      let mode = Number(lighting.base.openMode) || LIGHTING_OPEN_MODE.OFF;
      mode = enabled ? mode | mask : mode & ~mask;
      lighting.base.openMode = mode;
      lighting.base.open = mode !== LIGHTING_OPEN_MODE.OFF;
      state.dirty.lightingBase = true;
      render();
    };
    document
      .querySelector("#upperLighting")
      ?.addEventListener("change", (event) =>
        stageDoubleLighting(LIGHTING_OPEN_MODE.UPPER, event.target.checked),
      );
    document
      .querySelector("#lowerLighting")
      ?.addEventListener("change", (event) =>
        stageDoubleLighting(LIGHTING_OPEN_MODE.LOWER, event.target.checked),
      );
    document.querySelectorAll("[data-lighting-mode]").forEach((button) =>
      button.addEventListener("click", () => stageLightingMode(button.dataset.lightingMode, button.dataset.lightingTarget)),
    );
    [
      ["lightingBrightness", "brightness", lighting.base, "main"],
      ["lightingSpeed", "speed", lighting.base, "main"],
      ["stripBrightness", "brightness", stripLighting.base, "strip"],
      ["stripSpeed", "speed", stripLighting.base, "strip"],
    ].forEach(([id, field, base, target]) =>
      document.querySelector(`#${id}`)?.addEventListener("input", (event) => {
        base[field] = clamp(event.target.value, 0, 100);
        document.querySelector(`#${id}Value`).textContent = String(base[field]);
        if (target === "strip") state.dirty.decorativeBase = true;
        else state.dirty.lightingBase = true;
        syncLightingEffectPreviewStatus();
        renderStatus();
      }),
    );
    document.querySelectorAll("[data-lighting-direction]").forEach((button) =>
      button.addEventListener("click", () => {
        const strip = button.dataset.lightingTarget === "strip",
          base = strip ? stripLighting.base : lighting.base;
        base.direction = Number(button.dataset.lightingDirection);
        if (strip) state.dirty.decorativeBase = true;
        else state.dirty.lightingBase = true;
        render();
      }),
    );
    document.querySelectorAll("[data-palette]").forEach((button) =>
      button.addEventListener("click", () => {
        const strip = button.dataset.lightingTarget === "strip",
          base = strip ? stripLighting.base : lighting.base;
        base.paletteIndex = Number(button.dataset.palette);
        if (strip) state.dirty.decorativeBase = true;
        else state.dirty.lightingBase = true;
        render();
      }),
    );
    const stagePaletteColor = (value, target = "main") => {
      const color = normalizeHex(value);
      if (!color)
        return showToast(
          "⟦fn-lighting.UseASixDigitHexColorForExample⟧",
          true,
        );
      const strip = target === "strip",
        base = strip ? stripLighting.base : lighting.base,
        palette = strip ? stripLighting.palette : lighting.palette;
      if (Number(base.paletteIndex) === 0)
        return showToast("⟦interactions.RainbowIsFirmwarePaletteIndexAndIsNot⟧", true);
      palette[Number(base.paletteIndex)] = color;
      if (strip) state.dirty.decorativePalette = true;
      else state.dirty.lightingPalette = true;
      render();
    };
    document.querySelectorAll("[data-palette-preset]").forEach((button) =>
      button.addEventListener("click", () => stagePaletteColor(button.dataset.palettePreset, button.dataset.lightingTarget || "main")),
    );
    document.querySelector("#paletteColor")
      ?.addEventListener("change", (event) =>
        stagePaletteColor(event.target.value),
      );
    document.querySelector("#paletteHex")
      ?.addEventListener("change", (event) =>
        stagePaletteColor(event.target.value),
      );
    document.querySelector("#stripPaletteColor")
      ?.addEventListener("change", (event) =>
        stagePaletteColor(event.target.value, "strip"),
      );
    document
      .querySelector("#stripPaletteHex")
      ?.addEventListener("change", (event) =>
        stagePaletteColor(event.target.value, "strip"),
      );
    bindRgbColorInputs("paletteRgb", (color) => stagePaletteColor(color, "main"), () => lighting.palette[Number(lighting.base.paletteIndex)] || "#000000");
    bindRgbColorInputs("stripPaletteRgb", (color) => stagePaletteColor(color, "strip"), () => stripLighting.palette[Number(stripLighting.base.paletteIndex)] || "#000000");
    document
      .querySelector("#keyCustomEnabled")
      ?.addEventListener("change", (event) => {
        for (const id of lightingKeyIds()) {
          lighting.customEnabled[id] = event.target.checked;
          state.dirty.customLighting.add(id);
        }
        render();
      });
    bindPerKeyColorPicker();
    document
      .querySelector("#loadCustomLighting")
      ?.addEventListener("click", loadCustomLighting);
    document.querySelector("#copyKeyColor")?.addEventListener("click", () => {
      const color = lighting.perKey[lightingAnchorKey().id];
      keys.forEach((key) => {
        lighting.perKey[key.id] = color;
        lighting.customEnabled[key.id] = true;
        state.dirty.customLighting.add(key.id);
      });
      render();
      showToast("⟦interactions.CustomColorStagedForAllKeys⟧");
    });
    document.querySelector("#clearKeyColor")?.addEventListener("click", () => {
      for (const id of lightingKeyIds()) {
        lighting.customEnabled[id] = false;
        state.dirty.customLighting.add(id);
      }
      render();
    });
    document
      .querySelector("#clearAllKeyColors")
      ?.addEventListener("click", () => {
        keys.forEach((key) => {
          lighting.customEnabled[key.id] = false;
          state.dirty.customLighting.add(key.id);
        });
        render();
        showToast("⟦interactions.AllCustomOverridesStagedForClearing⟧");
      });
    document
      .querySelector("#stripCustomEnabled")
      ?.addEventListener("change", (event) => {
        for (const index of stripLedIds()) {
          stripLighting.customEnabled[index] = event.target.checked;
          state.dirty.decorativeLighting.add(index);
        }
        render();
      });
    bindStripColorInputs();
    document
      .querySelector("#loadStripLighting")
      ?.addEventListener("click", loadDecorativeLighting);
    document.querySelector("#copyStripColor")?.addEventListener("click", () => {
      const color = stripLighting.perLed[state.stripSelected];
      for (let index = 0; index < DECORATIVE_COLS; index += 1) {
        stripLighting.perLed[index] = color;
        stripLighting.customEnabled[index] = true;
        state.dirty.decorativeLighting.add(index);
      }
      render();
      showToast("⟦interactions.CustomColorStagedForAllStripLeds⟧");
    });
    document
      .querySelector("#clearStripColor")
      ?.addEventListener("click", () => {
        for (const index of stripLedIds()) {
          stripLighting.customEnabled[index] = false;
          state.dirty.decorativeLighting.add(index);
        }
        render();
      });
    document
      .querySelector("#clearAllStripColors")
      ?.addEventListener("click", () => {
        for (let index = 0; index < DECORATIVE_COLS; index += 1) {
          stripLighting.customEnabled[index] = false;
          state.dirty.decorativeLighting.add(index);
        }
        render();
        showToast("⟦interactions.AllDecorative1OverridesStagedForClearing⟧");
      });
    if (state.liveLighting && connected() && !isFnLightingTab() && !state.fnLightingBusy) startLightingLive();
    bindFnLightingPage();
    document.querySelector("#refreshLightingProfiles")?.addEventListener("click", () => readLightingProfiles({ force: true }));
    readLightingProfiles();
  }
  if (state.page === "settings") {
    document.querySelector("#restoreTypingProfile")?.addEventListener("click", () => openTypingRestoreDialog());
    document.querySelector("#settingsRefreshInterval")?.addEventListener("change", (event) => setSettingsRefreshInterval(event.target.value));
    document.querySelectorAll("[data-profile-slot]").forEach((button) =>
      button.addEventListener("click", () =>
        switchProfile(Number(button.dataset.profileSlot)),
      ),
    );
    document.querySelectorAll("[data-theme-choice]").forEach((button) =>
      button.addEventListener("click", () => setTheme(button.dataset.themeChoice)),
    );
    document
      .querySelector("#systemMode")
      ?.addEventListener("change", (event) =>
        stageSetting("systemMode", Number(event.target.value)),
      );
    document
      .querySelector("#reportRate")
      ?.addEventListener("change", (event) =>
        stageSetting("reportRate", Number(event.target.value)),
      );
    document
      .querySelector("#reconnectKeyboard")
      ?.addEventListener("click", () => connectKeyboard());
    document
      .querySelector("#sleepTime")
      ?.addEventListener("change", (event) =>
        stageSetting("sleepTime", clamp(event.target.value, 0, 65535)),
      );
    document
      .querySelector("#shake")
      ?.addEventListener("change", (event) =>
        stageSetting("shake", event.target.checked),
      );
    document
      .querySelector("#saveProfileName")
      ?.addEventListener("click", saveProfileName);
    document
      .querySelector("#exportProfile")
      ?.addEventListener("click", exportProfile);
    document
      .querySelector("#importProfile")
      ?.addEventListener("click", () =>
        document.querySelector("#profileFileInput").click(),
      );
  }
  if (state.page === "advanced") {
    if (typeof bindTripleEditor === "function") bindTripleEditor();
    document.querySelectorAll("[data-feature-info]").forEach((button) =>
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        openAdvancedFeatureInfo(button.dataset.featureInfo);
      }),
    );
    document.querySelectorAll("[data-advanced-config]").forEach((card) =>
      card.addEventListener("click", () => {
        ({ DKS: openDksConfiguration, MPT: openMultipointConfiguration, MT: () => openSimpleAdvancedConfiguration("MT"), TGL: () => openSimpleAdvancedConfiguration("TGL"), END: () => openSimpleAdvancedConfiguration("END"), SOCD: openSocdConfiguration, RS: openRappySnappyConfiguration, MACRO: openMacroConfiguration, COMBO: openCombinationConfiguration })[card.dataset.advancedConfig]?.();
      }),
    );
    document.querySelectorAll("[data-remove-advanced]").forEach((button) =>
      button.addEventListener("click", () =>
        toggleAdvancedRemoval(button.dataset.removeAdvanced),
      ),
    );
    document.querySelectorAll("[data-remove-combination]").forEach((button) =>
      button.addEventListener("click", () => removeCombinationAssignment(button.dataset.removeCombination)),
    );
    document.querySelectorAll("[data-remove-macro]").forEach((button) =>
      button.addEventListener("click", () => removeMacroAssignment(button.dataset.removeMacro)),
    );
  }
  if (state.page === "diagnostics") bindDiagnostics();
  if (state.page === "diagnostics" || state.page === "keymap") bindQolControls();
}
