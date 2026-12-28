"use strict";

/**
 * AE64 Pro Control — page rendering.
 *
 * Loaded as an ordered classic script. Top-level declarations are shared
 * with the other application files; keep the order in index.html intact.
 * Contains keyboard markup, every page renderer, and shared status rendering.
 */

const RAINBOW_PREVIEW = Object.freeze(["#ff334f", "#ff9d2e", "#ffe73d", "#37df75", "#30c8f2", "#5378ff", "#a75cff", "#f04dc1"]);
function calibrationStatusMeta(value) {
  return Number(value) === 2
    ? { label: "⟦pages.New⟧", className: "new" }
    : Number(value) === 1
      ? { label: "⟦calibrated⟧", className: "calibrated" }
      : { label: "⟦uncalibrated⟧", className: "uncalibrated" };
}
function activeActuationDistance(performance) {
  return [1,2].includes(Number(performance?.mode))
    ? Number(performance?.rtFirstTouch) || 0
    : Number(performance?.normalPress) || 0;
}
function performanceIndicators(performance) {
  const actuation = activeActuationDistance(performance).toFixed(3);
  const rapid = [1,2].includes(Number(performance?.mode));
  const deadZones = deadZonesEnabled(performance);
  return `<span class="performance-actuation"><strong>${actuation}</strong><small>mm</small></span>${
    rapid ? '<i class="performance-flag rt" title="⟦pages.RapidTriggerEnabled⟧">RT</i>' : ""}${
    deadZones ? '<i class="performance-flag dz" title="⟦pages.DeadZoneEnabled⟧">DZ</i>' : ""}`;
}
function rtIndependenceToken(id) {
  return `${Number(state.profile.profileIndex)}:${Number(id)}`;
}
function rtIndependentForKey(id, performance = state.profile.performance[id]) {
  return (
    state.rtIndependentKeys.has(rtIndependenceToken(id)) ||
    Math.abs(Number(performance?.rtPress || 0) - Number(performance?.rtRelease || 0)) > 0.0005
  );
}
function deadZonesEnabled(performance) {
  return (
    Number(performance?.pressDeadStroke) > 0 ||
    Number(performance?.releaseDeadStroke) > 0
  );
}
function switchCatalogEntry(axisV2Id, settings) {
  const match = state.switchCatalog.find(
    (entry) => Number(entry.axisV2Id) === Number(axisV2Id),
  );
  return match?.origin ? switchForSettings(match, settings) : match;
}
function advancedKeyMeta(key) {
  const draft = state.stagedAdvancedDraft ?? state.advancedDraft;
  if (
    state.dirty.advanced &&
    advancedDraftKeyIds(draft).includes(key.id)
  ) {
    const stagedIds = advancedDraftKeyIds(draft), partnerId = stagedIds.find((id) => id !== key.id);
    return {
      feature: draft.feature==='SOCD3' ? tripleFeature : ADVANCED_FEATURES.find((item) => item.code === advancedDraftFeatureCode(draft)),
      staged: true,
      removing: false,
      partner: partnerId === undefined ? "" : keys[partnerId]?.n || "⟦pages.pairedKey⟧",
    };
  }
  const record = state.hardware.advancedByKey.get(key.id);
  if (record?.mode===10 && typeof canReadTriple==="function" && canReadTriple())
    return {feature:tripleFeature,staged:false,removing:state.dirty.advancedRemovals.has(key.id),
      partner:tripleIds(key.id,record).slice(1).map(id=>keys[id]?.n||"?").join(" / ")};
  const feature = ADVANCED_FEATURES.find(
    (item) => Number(item.mode) === Number(record?.mode),
  );
  if (!feature) {
    const combination = decodeCombinationKeycode(
      displayedKeycode(key, state.profile.layer),
      combinationTokenKnown(combinationBaseToken(state.profile.layer, key.id)),
    );
    const macro = macroAdvancedMeta(key);
    if (macro) return macro;
    if (!combination) return null;
    return {
      feature: ADVANCED_FEATURES.find((item) => item.code === "COMBO"),
      staged: state.dirty.mapping.has(`${state.profile.layer}:${key.id}`),
      removing: false,
      partner: "",
    };
  }
  const paired = [ADVANCED_MODE.SOCD, ADVANCED_MODE.RS].includes(
      Number(record.mode),
    ),
    partner = paired
      ? keys.find((candidate) => {
          const address = position(candidate);
          return (
            Number(address.row) === Number(record.pairedRow) &&
            Number(address.col) === Number(record.pairedCol)
          );
        })
      : null;
  return {
    feature,
    staged: false,
    removing: state.dirty.advancedRemovals.has(key.id),
    partner: partner?.n || "",
  };
}
function spacebarLightingDots(key, live, light, paletteIndex, baseColor) {
  if (key?.n !== "Space") return "";
  const custom = Boolean(light.customEnabled?.[key.id]), staged = state.dirty.customLighting.has(key.id);
  return `<span class="spacebar-lighting-leds" aria-hidden="true">${lightingMatrixIndexes(key).map((matrixIndex, led) => {
    const record = live && !staged ? state.hardware.liveMatrix[matrixIndex] : null,
      color = record ? rgbToHex(record) : custom ? light.perKey[key.id] : (paletteIndex === 0 ? RAINBOW_PREVIEW[led % RAINBOW_PREVIEW.length] : baseColor);
    return `<i data-spacebar-led-index="${matrixIndex}" style="--space-led-color:${esc(color)}"></i>`;
  }).join("")}</span>`;
}
function keyboardHtml({ hero = false, lighting = false } = {}) {
  const pairStyles = !hero && !lighting ? advancedPairStyles().byKey : null;
  const layer = Number(lighting ? state.hardware.fnPressed ? fnTargetLayer() : 0 : state.profile.layer),
    light = state.profile.lighting,
    paletteIndex = Number(light.base.paletteIndex),
    baseColor = light.palette[paletteIndex] || light.palette[0] || "#000000",
    live =
      lighting &&
      state.liveLighting &&
      connected() &&
      lightingEffectPreviewSource().kind === "live" &&
      Array.isArray(state.hardware.liveMatrix),
    showCalibration = !hero && state.page === "performance" && state.calibrationActive,
    showSwitchProfiles =
      !hero &&
      !lighting &&
      state.page === "performance" &&
      !showCalibration &&
      state.performanceWorkspace === "switches",
    showPerformance =
      !hero &&
      !lighting &&
      state.page === "performance" &&
      !showCalibration &&
      !showSwitchProfiles,
    showPressDistance =
      !showCalibration &&
      !showSwitchProfiles &&
      !hero &&
      state.page === "performance" &&
      state.livePressDistance;
  return `<div class="keyboard" aria-label="⟦pages.Ae64ProKeyboard⟧">${layout
    .map(
      (row, uiRow) =>
        `<div class="keyboard-row">${row
          .map((_, col) => {
            const key = keys.find(
              (candidate) => candidate.uiRow === uiRow && candidate.col === col,
            );
            const fnMeta = lighting && state.hardware.fnPressed
              ? fnLightingKeyMeta(key, layer)
              : null,
              code = fnMeta ? fnMeta.resolved : displayedKeycode(key, layer);
            const mapped = keycodeLabel(code), compactMapped = virtualKeycodeLabel(code, combinationTokenKnown(combinationBaseToken(layer, key.id)));
            const custom = Boolean(light.customEnabled?.[key.id]),
              stagedLighting = state.dirty.customLighting.has(key.id),
              liveIndex = lightingMatrixIndex(key),
              liveColor = live && !stagedLighting
                ? state.hardware.liveMatrix[liveIndex]
                : null,
              previewColor = liveColor
                ? rgbToHex(liveColor)
                : lighting
                  ? custom
                    ? light.perKey[key.id]
                    : paletteIndex === 0
                      ? RAINBOW_PREVIEW[key.id % RAINBOW_PREVIEW.length]
                      : baseColor
                  : light.perKey[key.id],
              lightingSelected =
                lighting &&
                state.page === "lighting" &&
                state.lightingTab === "perKey" &&
                state.lightingSelectedKeys.has(key.id),
              keySelected =
                !lighting && !hero && state.selectedKeys.has(key.id),
              selected =
                !hero &&
                (lighting ? lightingSelected : keySelected),
              pressMax = keySwitchTravel(key),
              pressMm = Math.min(
                pressMax,
                Number(state.hardware.travelValues.get(key.id) || 0) / 1000,
              ),
              pressPercent = Math.max(0, (pressMm / pressMax) * 100),
              calibrationAdc = Number(state.hardware.calibrationAdc.get(key.id) || 0),
              calibrationRoute = Number(state.hardware.calibrationRoute.get(key.id) || 0),
              calibrationState = calibrationStatusMeta(state.hardware.calibrationStatus.get(key.id)),
              calibrationRange = Number(state.profile.performance[key.id]?.axisRangeMax) || 4000,
              calibrationPercent = calibrationState.className === "new" ? 100 : Math.min(100, Math.max(0, calibrationRoute / calibrationRange * 100)),
              performance = state.profile.performance[key.id],
              switchProfile = switchCatalogEntry(performance?.axisV2Id, performance),
              switchRecordPending =
                showSwitchProfiles &&
                connected() &&
                ["idle", "loading"].includes(state.switchAssignmentsStatus) &&
                !state.hardware.performance.has(key.id) &&
                !state.dirty.performance.has(key.id),
              switchName = switchRecordPending
                ? "⟦pages.Reading⟧"
                : switchProfile?.name ||
                  (Number(performance?.axisV2Id)
                    ? `⟦mpt.Axis¦${Number(performance.axisV2Id)}⟧`
                    : "⟦pages.Unassigned⟧"),
              switchColor = switchRecordPending
                ? "var(--key-muted)"
                : switchProfile?.color || "var(--mint)",
              advanced =
                !hero &&
                !lighting &&
                !showCalibration &&
                !showSwitchProfiles
                  ? advancedKeyMeta(key)
                  : null,
              spacebarDots = lighting ? spacebarLightingDots(key, live, light, paletteIndex, baseColor) : "", controllerBadge = !hero && !lighting && state.page === "overview" ? overviewGamepadKeyBadge(key) : "";
            const dirty =
              state.dirty.performance.has(key.id) ||
              [...state.dirty.mapping].some((token) =>
                token.endsWith(`:${key.id}`),
              ) ||
              state.dirty.customLighting.has(key.id);
            const pair = advanced && pairStyles?.get(key.id);
            const advancedTitle = advanced
              ? `${advanced.feature.title} ${advanced.removing ? "⟦pages.RemovalStaged⟧" : advanced.staged ? "staged" : "enabled"}${advanced.partner ? ` ⟦pages.With¦${advanced.partner}⟧` : ""}`
              : "";
            return `<button class="key ${controllerBadge ? "overview-gamepad-key" : ""} ${selected ? "selected" : ""} ${dirty ? "dirty" : ""} ${advanced ? "advanced-key" : ""} ${advanced?.removing ? "advanced-removing" : ""} ${lighting && custom ? "custom-light" : ""} ${fnMeta ? fnMeta.override ? "fn-layer-override" : "fn-layer-inherited" : ""} ${fnMeta && key.id === state.hardware.fnTriggerId ? "fn-held" : ""} ${showPerformance ? "performance-key" : ""} ${showSwitchProfiles ? "switch-profile-key" : ""} ${showPressDistance ? "live-press-key" : ""} ${showCalibration ? `calibration-key calibration-${calibrationState.className}` : ""}" style="--u:${key.u};--key-color:${esc(previewColor)};--switch-color:${esc(switchColor)};--advanced-color:${esc(pair?.color || advanced?.feature.color || "transparent")};--press-depth:${pressPercent.toFixed(2)}%;--calibration-depth:${calibrationPercent.toFixed(2)}%" type="button" title="${esc(`${key.n} · ${mapped}`)}" ${hero ? 'tabindex="-1"' : `data-key="${key.id}" aria-pressed="${lighting ? lightingSelected : keySelected}"`}>
              ${showPressDistance ? '<i class="press-distance-fill" aria-hidden="true"></i>' : ""}${showCalibration ? `<i class="calibration-fill" aria-hidden="true"></i><span class="calibration-adc" title="⟦pages.RawHallAdc⟧">${calibrationAdc}</span>` : ""}${advanced ? `<i class="advanced-indicator" data-advanced-indicator="${advanced.feature.code}" title="${esc(advancedTitle)}"${pair ? ` data-pair="${pair.label}"` : ""}>${pair?.label || advanced.feature.code}</i>` : ""}${showSwitchProfiles ? `<span class="switch-key-name" title="${esc(switchName)}">${esc(switchName)}</span>` : showPerformance ? `<span class="performance-indicators">${performanceIndicators(performance)}</span>` : hero ? "" : `<span class="mapped">${esc(compactMapped)}</span>`}${controllerBadge}<b>${esc(key.n)}</b>${lighting ? `<i class="color-dot ${custom ? "custom" : ""}" title="${live ? "⟦pages.LiveHardwareColor⟧" : custom ? "⟦lightingCustomOverride⟧" : paletteIndex === 0 ? "⟦pages.FirmwareRainbowPalette⟧" : "⟦pages.MainPalette⟧"}"></i>${spacebarDots}` : ""}</button>`;
          })
          .join("")}</div>`,
    )
    .join("")}</div>`;
}
function boardPanel(options = {}) {
  const address = position(selectedKey()),
    selected = selectedKeyIds(),
    selectionLabel =
      selected.length === 0
        ? "⟦pages.NoKeysSelected⟧"
        : selected.length === 1
          ? `⟦pages.RowCol¦${selectedKey().n}¦${address.row}¦${address.col}⟧`
          : `⟦pages.KeysSelectedPrimary¦${selected.length}¦${selectedKey().n}⟧`,
    calibration = Boolean(options.performance && state.calibrationActive),
    calibrationBusy = Boolean(options.performance && state.calibrationBusy),
    statuses = options.performance
      ? keys.map((key) => Number(state.hardware.calibrationStatus.get(key.id) || 0))
      : [],
    calibrated = statuses.filter((status) => status === 1).length,
    fresh = statuses.filter((status) => status === 2).length,
    maxRoute = options.performance
      ? Math.max(0, ...keys.map((key) => Number(state.hardware.calibrationRoute.get(key.id) || 0)))
      : 0,
    title = options.performance
      ? calibration ? "⟦pages.LiveCalibrationMatrix⟧" : "⟦pages.Ae64ProPerformanceMap⟧"
      : options.title || "AE64 Pro",
    description = options.performance
      ? calibration
        ? "⟦pages.EachKeyIsColoredByFirmwareStatusThe⟧"
        : "⟦performanceIntro⟧"
      : options.description || "⟦selectKeyInspect⟧",
    headAction = options.performance
      ? `<div class="calibration-board-action"><span id="calibrationStatusBadge" class="badge ${calibration ? "ready" : "experimental"}">${calibration ? "CALIBRATING" : "⟦calibrationReady⟧"}</span><button class="button ${calibration ? "ghost" : "primary"} small" id="calibrationToggle" type="button" ${!connected() || calibrationBusy ? "disabled" : ""}>${calibrationBusy ? "⟦working⟧" : calibration ? "⟦pages.StopSave⟧" : "⟦startCalibration⟧"}</button></div>`
      : `<span class="badge ${connected() ? "ready" : ""}">${connected() ? "⟦badge.hardware⟧" : "⟦badge.offline⟧"}</span>`,
    calibrationGuide = options.performance && calibration
      ? `<div class="calibration-board-guide"><div class="calibration-legend" aria-label="⟦pages.CalibrationStatusColors⟧"><span><i class="uncalibrated"></i>⟦uncalibrated⟧</span><span><i class="calibrated"></i>⟦calibrated⟧</span><span><i class="new"></i>⟦newCalibration⟧</span></div><div class="calibration-board-stats"><span><small>⟦calibrated⟧</small><b id="calibrationKnown">${calibrated}</b></span><span><small>⟦pages.New⟧</small><b id="calibrationFresh">${fresh}</b></span><span><small>⟦maxRoute⟧</small><b id="calibrationMaxRoute">${maxRoute}</b></span></div></div>`
      : "";
  return `<section class="panel layout-board ${options.full ? "full-span" : ""} ${options.performance ? "performance-board" : ""} ${calibration ? "calibration-active" : ""}"><i class="key-selection-marquee" aria-hidden="true"></i><div class="panel-head"><div><h2>${title}</h2><p>${description}</p></div>${headAction}</div><div class="keyboard-wrap ${options.lighting ? "lighting-preview" : ""}">${keyboardHtml({ lighting: options.lighting })}</div>${calibrationGuide}<div class="board-footer"><span>⟦layerNumber¦${Number(state.profile.layer) + 1}⟧</span><span>⟦fn-lighting.Selected⟧ <b class="selected-name">${esc(selectionLabel)}</b></span></div></section>`;
}
function selectedCard() {
  const key = selectedKey(),
    performance = state.profile.performance[key.id],
    code = displayedKeycode(key),
    address = position(key);
  return `<div class="selected-key-card"><b>${esc(key.n)}</b><div><span>⟦pages.SelectedKey¦${address.row}¦${address.col}⟧</span><strong>⟦pages.Mm¦${esc(keycodeLabel(code))}¦${activeActuationDistance(performance).toFixed(3)}¦${performance.mode ? " ⟦pages.RtOn⟧" : ""}⟧</strong></div></div>`;
}
function pageCopy() {
  return {
    overview: [
      t("overview"),
      "⟦overviewDescription⟧",
    ],
    performance: [
      t("performance"),
      "⟦performanceDescription⟧",
    ],
    keymap: [t("keymap"), "⟦keymapDescription⟧"],
    lighting: [t("lighting"), t("lightingDescription")],
    settings: [
      t("settings"),
      "⟦settingsDescription⟧",
    ],
    advanced: [
      t("featureLab"),
      "⟦advancedDescription⟧",
    ],
    diagnostics: [
      t("diagnostics"),
      "⟦diagnosticsDescription⟧",
    ],
    gamepad: [t("gamepadMode"), "⟦pages.NativeControllerFirmwareOrAWindowsSoftwareMapper⟧"],
    firmware: [t("firmwareUpdate"), "⟦pages.ChooseAndFlashALocalFirmwareImage⟧"],
    recovery: ["⟦pages.FirmwareRecovery⟧", "⟦pages.FlashOrRecoverAnAe64Pro⟧"],
    about: [
      t("about"),
      "⟦aboutDescription⟧",
    ],
  }[state.page];
}

function overviewPage() {
  const perf = state.profile.performance[selectedKey().id],
    info = state.hardware.info,
    rtCount = Object.values(state.profile.performance).filter(
      (item) => [1,2].includes(item.mode),
    ).length;
  const boot = connected() ? state.hardware.powerOnSafeMode : null;
  const safeNotice = boot?.safe && boot.reason !== "indeterminate"
    ? `<div class="panel full-span capture-note" role="status"><strong>${powerOnSafeModeSummary(boot)}</strong><span>⟦pages.ReconnectUsbWithoutHoldingARecoveryKeyTo⟧</span></div>` : "";
  return `<div class="page-grid">${safeNotice}<section class="panel full-span"><div class="summary-grid"><article class="summary-card"><span>⟦connection⟧</span><strong>${connected() ? "⟦connected⟧" : "⟦offline⟧"}</strong><small>${connected() ? `⟦pages.Fw¦${info?.serial ? `S/N ${esc(info.serial)}` : "AE64 Pro"}¦${esc(info?.firmwareDisplay || info?.firmware || "?")}⟧` : "⟦demoDataNoWrites⟧"}</small></article><article class="summary-card"><span>⟦currentProfile⟧</span><strong>${esc(localeLiteral(state.hardware.configNames[state.profile.profileIndex]) || `⟦profileNumber¦${state.profile.profileIndex + 1}⟧`)}</strong><small>⟦hardwareConfigurationNumber¦${state.profile.profileIndex + 1}⟧</small></article><article class="summary-card"><span>⟦rapidTrigger⟧</span><strong>⟦keyCount¦${rtCount}⟧</strong><small>⟦selectedMode¦${perf.mode ? "⟦state.enabled⟧" : "⟦state.normal⟧"}⟧</small></article><article class="summary-card"><span>⟦pendingChanges⟧</span><strong>${dirtyCount()}</strong><small>${state.autoApply ? "⟦autoApplyWritesCompleted⟧" : "⟦writtenWhenApply⟧"}</small></article></div></section>${gamepadOverviewPanel()}${layerBar("⟦chooseLayerOverview⟧")}${boardPanel()}<section class="panel"><div class="panel-head"><div><h2>⟦selectedKey⟧</h2><p>⟦currentWorkingCopy⟧</p></div></div>${selectedCard()}${overviewGamepadSelectedKey(selectedKey())}<ul class="fact-list"><li><span>⟦actuation⟧</span><strong>⟦diagnostics.Mm¦${activeActuationDistance(perf).toFixed(3)}⟧</strong></li><li><span>⟦rapidTrigger⟧</span><strong>${perf.mode ? `⟦pages.Mm2¦${perf.rtPress.toFixed(3)}¦${perf.rtRelease.toFixed(3)}⟧` : "⟦pages.Off⟧"}</strong></li><li><span>⟦deadZones⟧</span><strong>⟦pages.Mm2¦${perf.pressDeadStroke.toFixed(2)}¦${perf.releaseDeadStroke.toFixed(2)}⟧</strong></li><li><span>⟦hardwareAddress⟧</span><strong>${position(selectedKey()).row}:${position(selectedKey()).col}</strong></li></ul><div class="apply-row"><button class="button primary" data-goto="performance" type="button">⟦tuneThisKey⟧</button></div></section></div>`;
}
function numberField(id, label, value, min, max, step, hint = "", disabled = false) {
  const inactive = disabled ? " disabled" : "";
  return `<label class="field ${disabled ? "disabled-field" : ""}"><span>${label}</span><div class="range-pair"><input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-range-for="${id}"${inactive}><input id="${id}" type="number" inputmode="decimal" min="${min}" max="${max}" step="${step}" value="${value}" data-keyboard-input="allow"${inactive}></div>${hint ? `<small>${hint}</small>` : ""}</label>`;
}
function performanceControls() {
  const key = selectedKey(),
    value = state.profile.performance[key.id],
    rapidTrigger = [1,2].includes(Number(value.mode)),
    independentRt = rtIndependentForKey(key.id, value),
    syncRt = !independentRt,
    deadZoneOn = deadZonesEnabled(value),
    actuationHint = rapidTrigger
      ? "⟦pages.TheFirmwareSFirstTriggerTravelRtStarts⟧"
      : "⟦fixedActuationDescription⟧";
  const standardRelease = !rapidTrigger
    ? `<label class="switch-row experimental-performance-toggle"><span><b>⟦exposeNormalRelease⟧</b><small>⟦exposeNormalReleaseHint⟧</small></span><input id="normalReleaseExperiment" class="toggle" type="checkbox" ${state.showNormalReleaseExperimental ? "checked" : ""}></label>${state.showNormalReleaseExperimental ? `<div class="tuning-fields experimental-performance-field">${numberField("normalRelease", "⟦normalRelease⟧", value.normalRelease, 0, 4, 0.01, "⟦pages.ExperimentalFixedModeReleaseValueCapturedInThe⟧")}</div>` : ""}`
    : "";
  const rapidSettings = rapidTrigger
    ? `<div class="rt-settings">${typeof continuousRtControl === "function" ? continuousRtControl(value.mode) : ""}<label class="switch-row independent-rt-toggle"><span><b>⟦syncRapidTrigger⟧</b><small>⟦syncRapidTriggerHint⟧</small></span><input id="syncRt" class="toggle" type="checkbox" ${syncRt ? "checked" : ""}></label><div class="tuning-fields">${numberField("rtPress", "⟦rtPress⟧", value.rtPress, 0.01, 2, 0.01, "⟦pages.DownstrokeMovementRequiredToReactuate⟧")}${numberField("rtRelease", "⟦rtRelease⟧", syncRt ? value.rtPress : value.rtRelease, 0.01, 2, 0.01, syncRt ? "⟦pages.SyncedToRtPress⟧" : "⟦pages.UpstrokeMovementRequiredToReset⟧", syncRt)}</div></div>`
    : "";
  return `${selectedCard()}
    <div class="actuation-tuning-columns">
      <section class="tuning-column" aria-labelledby="actuationPointTitle">
        <header class="tuning-column-head"><h3 id="actuationPointTitle">⟦pages.ActuationPoint⟧</h3><p>⟦pages.SetHowFarAKeyTravelsBeforeThe⟧</p></header>
        ${numberField("actuationDistance", "⟦actuationDistance⟧", activeActuationDistance(value), 0.001, 4, 0.001, actuationHint)}
        ${standardRelease}
      </section>
      <section class="tuning-column" aria-labelledby="rapidTriggerTitle">
        <header class="tuning-column-head"><h3 id="rapidTriggerTitle">⟦rapidTrigger⟧</h3><p>⟦pages.ResetAndReactuateBasedOnHowFarA⟧</p></header>
        <label class="switch-row"><span><b>⟦pages.EnableRapidTrigger⟧</b></span><input id="performanceMode" class="toggle" type="checkbox" ${rapidTrigger ? "checked" : ""}></label>
        ${rapidSettings}
      </section>
      <section class="tuning-column" aria-labelledby="deadZonesTitle">
        <header class="tuning-column-head"><h3 id="deadZonesTitle">⟦pages.Deadzones⟧</h3><p>⟦pages.IgnoreMovementAtTheTopAndBottomOf⟧</p></header>
        <label class="switch-row dead-zone-toggle-row"><span><b>⟦pages.EnableDeadzones⟧</b><small>⟦pages.TurningThisOffSavesMmForBothValues⟧</small></span><input id="deadZoneToggle" class="toggle" type="checkbox" ${deadZoneOn ? "checked" : ""}></label>
        <div class="tuning-fields">
          ${numberField("pressDeadStroke", "⟦topDeadZone⟧", deadZoneOn ? value.pressDeadStroke : 0, 0, 1, 0.01, "", !deadZoneOn)}
          ${numberField("releaseDeadStroke", "⟦bottomDeadZone⟧", deadZoneOn ? value.releaseDeadStroke : 0, 0, 1, 0.01, "", !deadZoneOn)}
        </div>
      </section>
    </div>
    <div class="apply-row"><button class="button ghost" data-copy-performance type="button">⟦copyTuning⟧</button></div>`;
}
function switchSelectorControls() {
  const selected = selectedKey(),
    performance = state.profile.performance[selected.id],
    current = switchCatalogEntry(performance.axisV2Id, performance),
    currentPending =
      connected() &&
      ["idle", "loading"].includes(state.switchAssignmentsStatus) &&
      !state.hardware.performance.has(selected.id) &&
      !state.dirty.performance.has(selected.id),
    query = state.switchSearch.trim().toLowerCase(),
    scope = state.switchScope || "ae64",
    rows = state.switchCatalog.filter(entry => scope === "ae64" ? entry.scope !== "converted" : entry.scope === scope)
      .map(entry => switchForBoard(entry, scope === "converted" ? state.switchDonor : "")).filter(Boolean),
    brands = [...new Set(rows.map((entry) => entry.brand))].sort(
      (a, b) => a.localeCompare(b),
    ),
    visible = rows.filter((entry) => {
      const inBrand = state.switchBrand === "all" || entry.brand === state.switchBrand,
        haystack = [entry.name, entry.originalName, entry.brand, ...entry.aliases,
          ...(entry.boards || []).flatMap(board => [board.label, board.usb])]
          .join(" ")
          .toLowerCase();
      return inBrand && (/^#?\d{4,5}$/.test(query)
        ? entry.axisV2Id === Number(query.replace("#", "")) : !query || haystack.includes(query));
    });
  if (state.switchCatalogStatus === "loading")
    return `${selectedCard()}<div class="switch-catalog-state"><span class="spinner"></span><b>⟦switchCatalogLoading⟧</b></div>`;
  if (state.switchCatalogStatus === "error")
    return `${selectedCard()}<div class="switch-catalog-state error"><b>⟦switchCatalogUnavailable⟧</b><small>${esc(state.switchCatalogError || "⟦switchCatalogLoadFailed⟧")}</small></div>`;
  const cards = visible
    .map((entry) => {
      const active = current?.axisV2Id === entry.axisV2Id && (!entry.origin ||
        (current.axisRangeMax === entry.axisRangeMax && current.axisCoefficient === entry.axisCoefficient)),
        photo = entry.image ? `<img src="${esc(entry.image)}" alt="${esc(entry.name)}" loading="lazy" decoding="async" data-switch-image>` : "",
        placeholder = `<i class="switch-placeholder" data-switch-image-placeholder ${photo ? "hidden" : ""}><span></span></i>`,
        original = entry.name !== entry.originalName
          ? `<small title="⟦pages.VendorName⟧">${esc(entry.originalName)}</small>`
          : "";
      const note = entry.origin ? esc(`⟦imports.warning⟧ ${switchSourceNote(entry)}`) : "";
      const warning = note ? `<span class="switch-warning" role="img" aria-label="${note}" data-tooltip="${note}">⚠️</span>` : "";
      return `<button class="switch-catalog-card ${active ? "active" : ""}" style="--switch-color:${esc(entry.color || "var(--mint)")}" type="button" data-axis-v2-id="${entry.axisV2Id}" aria-pressed="${active}"><span class="switch-card-media">${photo}${placeholder}</span><span class="switch-card-copy"><b>${esc(entry.name)}</b>${original}<em>⟦mpt.Mm2¦${entry.brand === "other" ? "⟦reference.other⟧" : esc(entry.brand)}¦${(entry.axisRangeMax / 1000).toFixed(3)}⟧</em></span>${warning}<span class="switch-card-status">${active ? "⟦reference.selected⟧" : `⟦pages.Id¦${entry.axisV2Id}⟧`}</span></button>`;
    })
    .join("");
  const readStatus = connected() && state.switchAssignmentsStatus !== "ready"
    ? `<div class="switch-assignment-read ${state.switchAssignmentsStatus}"><span class="spinner"></span><div><b>${state.switchAssignmentsStatus === "error" ? "⟦pages.SomeAssignmentsCouldNotBeRead⟧" : "⟦pages.ReadingAllSwitchAssignments⟧"}</b><small>${state.switchAssignmentsStatus === "error" ? esc(state.switchAssignmentsError) : "⟦pages.TheKeyboardMapWillUpdateOnceSelectingIndividual⟧"}</small></div></div>`
    : "";
  return `${selectedCard()}${readStatus}<div class="switch-selector-summary"><div><span>⟦pages.CurrentSwitchProfile⟧</span><b>${currentPending ? "⟦pages.Reading⟧" : current ? esc(current.name) : `⟦pages.UnknownAxis¦${Number(performance.axisV2Id) || 0}⟧`}</b><small>${currentPending ? "⟦pages.LoadingTheSelectedKeySSwitchRecordFrom⟧" : current ? `⟦pages.MmTravelCoefficient¦${esc(current.brand)}¦${(current.axisRangeMax / 1000).toFixed(3)}¦${current.axisCoefficient}⟧` : "⟦pages.TheKeyboardReportedAxisIdIsNotPresent⟧"}</small>${current?.origin ? `<small class="switch-source">${esc(switchSourceNote(current))}</small>` : ""}</div><span class="badge ${current ? "ready" : "experimental"}">⟦pages.Key¦${selectedKeyIds().length}¦${selectedKeyIds().length === 1 ? "" : "S"}⟧</span></div>${switchReferencePanel()}${switchSections(scope)}<div class="switch-catalog-toolbar"><input class="search-input" id="switchSearch" type="search" placeholder="⟦switchSearch⟧" value="${esc(state.switchSearch)}"><div class="switch-brand-tabs" role="tablist" aria-label="⟦pages.MagneticSwitchBrand⟧"><button type="button" data-switch-brand="all" class="${state.switchBrand === "all" ? "active" : ""}">⟦pages.All⟧ <span>${rows.length}</span></button>${brands.map((brand) => `<button type="button" data-switch-brand="${esc(brand)}" class="${state.switchBrand === brand ? "active" : ""}">${brand === "other" ? "⟦reference.other⟧" : esc(brand)} <span>${rows.filter((entry) => entry.brand === brand).length}</span></button>`).join("")}</div></div><div class="switch-catalog-grid">${cards || '<div class="switch-catalog-empty"><b>⟦switchNoMatches⟧</b><small>⟦tryBrandSearch⟧</small></div>'}</div><div id="switchOriginTip" role="tooltip" popover="auto"></div><div class="switch-selector-note"><b>⟦firmwareBehavior⟧</b><span>⟦pages.SelectingAProfileStagesItsDetailedAxisId⟧</span></div>`;
}
function performanceWorkspaceTabs() {
  const tabs = [
    ["tuning", "⟦actuationTuning⟧"],
    ["switches", "⟦magneticSwitchSelector⟧"],
  ];
  return `<div class="performance-workspace-tabs" role="tablist" aria-label="⟦pages.PerformanceSettingsMode⟧">${tabs.map(([value, label]) => `<button type="button" role="tab" data-performance-workspace="${value}" aria-selected="${state.performanceWorkspace === value}" class="${state.performanceWorkspace === value ? "active" : ""}">${label}</button>`).join("")}</div>`;
}
function keySwitchTravel(key) {
  const performance = state.profile.performance[key.id],
    catalog = switchCatalogEntry(performance?.axisV2Id, performance),
    rawRange = Number(catalog?.axisRangeMax || performance?.axisRangeMax || 4000);
  return rawRange > 0 ? rawRange / 1000 : 4;
}
function travelRangeLabel(distance) {
  return Number(distance).toFixed(3).replace(/0$/, "");
}
function travelGaugeTicks(maxTravel = 4) {
  const range = Math.max(0.1, Number(maxTravel) || 4),
    lastTenth = Math.floor((range + 0.0000001) * 10),
    distances = Array.from({ length: lastTenth + 1 }, (_, index) => index / 10);
  if (range - distances.at(-1) > 0.0005) distances.push(range);
  return distances.map((distance, index) => {
    const endpoint = Math.abs(distance - range) <= 0.0005,
      major = index === 0 || index % 5 === 0 || endpoint,
      label = endpoint ? travelRangeLabel(range) : distance.toFixed(1),
      position = Math.min(100, Math.max(0, distance / range * 100));
    return `<i class="${major ? "major" : ""} ${endpoint ? "endpoint" : ""}" data-travel-tick="${distance.toFixed(3)}" style="--tick-position:${position.toFixed(4)}%" title="⟦diagnostics.Mm¦${label}⟧">${major ? `<span>${label}</span>` : ""}</i>`;
  }).join("");
}
function liveTravelTarget() {
  const selectedIds = state.livePressSelectionOnly ? selectedKeyIds() : [],
    candidates = selectedIds.length ? selectedIds.map((id) => keys[id]) : keys,
    restingKey = candidates.find((candidate) => candidate.id === Number(state.profile.selected)) || candidates[0] || keys[0],
    key = candidates.reduce((furthest, candidate) => {
      const value = Number(state.hardware.travelValues.get(candidate.id) || 0),
        furthestValue = Number(state.hardware.travelValues.get(furthest.id) || 0);
      return value > furthestValue ? candidate : furthest;
    }, restingKey),
    raw = Number(state.hardware.travelValues.get(key.id) || 0),
    travelMax = keySwitchTravel(key),
    mm = Math.min(travelMax, Math.max(0, raw / 1000)),
    actuation = Math.min(travelMax, Math.max(0, activeActuationDistance(state.profile.performance[key.id])));
  return { key, raw, mm, actuation, travelMax, selectedCount: selectedIds.length };
}
function livePressDistancePanel() {
  const focus = liveTravelTarget(),
    { key, raw, mm, actuation, travelMax, selectedCount } = focus,
    percent = (mm / travelMax) * 100,
    actuationPercent = (actuation / travelMax) * 100,
    active = keys
      .map((key) => ({
        key,
        mm: Math.min(
          keySwitchTravel(key),
          Math.max(0, Number(state.hardware.travelValues.get(key.id) || 0) / 1000),
        ),
      }))
      .filter(({ mm: distance }) => distance >= 0.01)
      .sort((a, b) => b.mm - a.mm);
  return `<section class="panel live-press-panel compact" id="livePressPanel" style="--press-distance:${percent.toFixed(2)}%;--actuation-distance:${actuationPercent.toFixed(2)}%">
    <div class="panel-head"><div><h2>⟦livePressDistance⟧</h2><p>⟦pages.TheGaugeFollowsTheFurthestPressedKey¦${selectedCount ? "⟦pages.InsideTheCurrentSelection⟧" : "⟦pages.AcrossTheWholeKeyboard⟧"}⟧</p></div><span id="livePressStatus" class="badge ${connected() ? "ready" : "experimental"}">${connected() ? "LIVE" : "CONNECT"}</span></div>
    <label class="live-press-scope"><input id="livePressSelectionOnly" type="checkbox" data-keyboard-input="allow" ${state.livePressSelectionOnly ? "checked" : ""}>⟦pages.TrackSelectedKeysOnly⟧</label>
    <div class="live-press-layout">
      <div class="axis-visual" aria-label="⟦live.FocusedSwitchTravelAndActuationPointFromZero¦${travelRangeLabel(travelMax)}⟧">
        <img src="assets/images/axis.png" alt="⟦pages.MagneticSwitchAxisOutline⟧">
        <div class="axis-gauge-pole"><i class="axis-gauge-fill"></i></div>
        <div class="axis-gauge-scale" data-travel-max="${travelMax.toFixed(3)}">${travelGaugeTicks(travelMax)}<span class="axis-actuation-marker"><b id="liveActuationMarkerLabel">⟦live.Ap¦${actuation.toFixed(3)}⟧</b></span></div>
      </div>
      <div class="live-press-readout">
        <span>⟦pages.Tracking⟧ <b id="livePressKey">${esc(key.n)}</b></span>
        <strong id="livePressValue">${mm.toFixed(3)} <small>mm</small></strong>
        <div class="live-press-summary"><span><small>⟦rawRoute⟧</small><b id="livePressRaw">${raw}</b></span><span><small>⟦actuation⟧</small><b id="livePressActuation">⟦diagnostics.Mm¦${actuation.toFixed(3)}⟧</b></span><span><small>⟦scope⟧</small><b id="livePressScope">${selectedCount ? `⟦live.Selected¦${selectedCount}⟧` : "⟦allKeys⟧"}</b></span></div>
        <div><h3>⟦pressedKeys⟧</h3><p>⟦multipleSwitchesVisible⟧</p><div class="pressed-key-list" id="pressedKeyList">${active.length ? active.map(({ key, mm: distance }) => `<span><b>${esc(key.n)}</b>⟦diagnostics.Mm¦${distance.toFixed(3)}⟧</span>`).join("") : "<em>⟦pressAnyKey⟧</em>"}</div></div>
      </div>
    </div>
  </section>`;
}
function performancePage() {
  const switchMode = state.performanceWorkspace === "switches";
  return `<div class="performance-page"><div class="performance-primary ${state.livePressDistance ? "with-live-monitor" : ""}">${boardPanel({ performance: true })}${state.livePressDistance ? livePressDistancePanel() : ""}</div><section class="panel performance-tuning"><div class="panel-head"><div><span class="eyebrow">⟦perKeyHallSettings⟧</span><h2>${switchMode ? "⟦magneticSwitchSelector⟧" : "⟦actuationTuning⟧"}</h2><p>${switchMode ? "⟦pages.AssignCapturedAe64ProMagneticSwitchCalibrationMetadata⟧" : "⟦performanceEditTogether⟧"}</p></div><label class="switch-row live-press-toggle"><span><b>⟦livePressDistance⟧</b><small>⟦livePressHint⟧</small></span><input id="livePressDistanceToggle" class="toggle" type="checkbox" ${state.livePressDistance ? "checked" : ""} ${connected() && !state.calibrationActive && !state.calibrationBusy ? "" : "disabled"}></label></div>${performanceWorkspaceTabs()}${switchMode ? switchSelectorControls() : performanceControls()}</section></div>`;
}
function layerBar(description) {
  const layers = ["⟦label.main⟧", "Fn1", "Fn2", "Fn3"];
  return `<div class="layer-bar full-span"><div class="layer-tabs" role="tablist" aria-label="⟦pages.KeyboardLayer⟧">${layers.map((label, layer) => `<button type="button" role="tab" data-layer="${layer}" aria-selected="${layer === Number(state.profile.layer)}" class="${layer === Number(state.profile.layer) ? "active" : ""}"><span>0${layer + 1}</span>${label}</button>`).join("")}</div><span>${description}</span></div>`;
}
function lightingArea(index) {
  return (
    state.hardware.lightingAreas.find(
      (area) => Number(area.index) === Number(index),
    ) || null
  );
}
function mainLightingArea() {
  return lightingArea(0) || state.hardware.lightingAreas[0] || null;
}
function decorativeLightingArea() {
  return lightingArea(1) || null;
}
function lightingModeCount(index, fallback) {
  const count = Number(lightingArea(index)?.count);
  return Number.isInteger(count) && count > 0
    ? Math.min(count, LIGHTING_MODE_OPTIONS.length)
    : fallback;
}
function lightingRange(id, label, value, hint) {
  return `<label class="lighting-range" for="${id}"><span><b>${esc(label)}</b><output id="${id}Value">${Number(value)}</output></span><input id="${id}" type="range" min="0" max="100" step="1" value="${Number(value)}"><small>${esc(hint)}</small></label>`;
}
function lightingTabs() {
  return `<div class="lighting-tabs" role="tablist" aria-label="⟦pages.LightingSections⟧"><button type="button" role="tab" data-lighting-tab="main" ${typeof nsLedActive === "function" && nsLedActive() ? 'disabled title="⟦pages.TurnOffPerLedRgbToEditMain⟧"' : ""} aria-selected="${state.lightingTab === "main"}" class="${state.lightingTab === "main" ? "active" : ""}"><span>01</span>${t("lightingMainKeyboard")}</button><button type="button" role="tab" data-lighting-tab="perKey" aria-selected="${state.lightingTab === "perKey"}" class="${state.lightingTab === "perKey" ? "active" : ""}"><span>02</span>${t("lightingPerKey")}</button><button type="button" role="tab" data-lighting-tab="strip" aria-selected="${state.lightingTab === "strip"}" class="${state.lightingTab === "strip" ? "active" : ""}"><span>03</span>${t("lightingDecorative")}</button>${fnLightingTabButton()}</div>`;
}
function lightingPowerControls(base, includeLedBanks = false) {
  const upper = base.open && Boolean(Number(base.openMode) & LIGHTING_OPEN_MODE.UPPER),
    lower = base.open && Boolean(Number(base.openMode) & LIGHTING_OPEN_MODE.LOWER),
    ledBanks = includeLedBanks
      ? `<label class="lighting-power">
    <span>
        <b>${t("lightingUpper")}</b>
        <small>⟦pages.Bit⟧</small>
    </span>
    <input id="upperLighting" class="toggle" type="checkbox" ${upper ? "checked" : "" }>
</label>

<label class="lighting-power">
    <span>
        <b>${t("lightingLower")}</b>
        <small>⟦pages.Bit2⟧</small>
    </span>
    <input id="lowerLighting" class="toggle" type="checkbox" ${lower ? "checked" : "" }>
</label>`
      : "";
  return `<label class="lighting-power"><span><b>${t("lightingPower")}</b><small>⟦pages.FirmwareValue¦${base.open ? "⟦pages.On⟧" : "⟦pages.Off⟧"}¦${base.open ? base.openMode || 1 : 0}⟧</small></span><input id="lightingOpen" class="toggle" type="checkbox" ${base.open ? "checked" : ""}></label>${ledBanks}`;
}
function lightingPowerPanel(base, title, description) {
  return `<section class="panel full-span area-power-panel"><div class="area-power-summary"><div><h2>${esc(title)}</h2><p>${esc(description)}</p></div>${lightingPowerControls(base)}</div></section>`;
}
function lightingModePanel(base, count, target, area, reportedCount = count) {
  const modes = LIGHTING_MODE_OPTIONS.slice(0, count),
    showExperimental = target === "main" && Number(base.mode) >= reportedCount;
  return `<section class="panel lighting-mode-panel"><div class="panel-head"><div><h2>${t("lightingMode")}</h2><p>${t("lightingModeHint")}</p></div><span class="badge ready">⟦modeCount¦${count}⟧</span></div><div class="lighting-mode-grid">${modes
    .map((mode) => {
      const experimental = mode.value >= reportedCount;
      return `<button type="button" data-lighting-mode="${mode.value}" data-lighting-target="${target}" class="${mode.value === Number(base.mode) ? "active " : ""}${experimental ? "experimental" : ""}"><span>${mode.label}${experimental ? " *" : ""}</span><small>⟦pages.Value¦${experimental ? "⟦state.unadvertised⟧" : "⟦pages.Area⟧ " + area}¦${mode.value}⟧</small></button>`;
    })
    .join("")}</div>${showExperimental ? '<div class="capture-note experimental-note lighting-mode-warning"><strong>⟦pages.L21L23AreExperimental⟧</strong><span>⟦pages.Ae64AreaAdvertisesValuesCatalogValuesAreExposed⟧</span></div>' : ""}</section>`;
}
function lightingDirection(base, target) {
  return `<div class="lighting-direction"><span><b>${t("lightingDirection")}</b></span><div><button type="button" data-lighting-direction="0" data-lighting-target="${target}" class="${Number(base.direction) === 0 ? "active" : ""}">→ ${t("lightingForward")}</button><button type="button" data-lighting-direction="1" data-lighting-target="${target}" class="${Number(base.direction) === 1 ? "active" : ""}">← ${t("lightingBackward")}</button></div></div>`;
}
function lightingPalettePanel(base, palette, target) {
  const paletteIndex = Math.max(0, Math.min(7, Number(base.paletteIndex))),
    activeColor = palette[paletteIndex] || "#000000",
    rainbow = paletteIndex === 0,
    colorId = target === "main" ? "paletteColor" : "stripPaletteColor",
    hexId = target === "main" ? "paletteHex" : "stripPaletteHex",
    rgbPrefix = target === "main" ? "paletteRgb" : "stripPaletteRgb";
  return `<section class="panel full-span lighting-palette-panel"><div class="panel-head"><div><h2>${t("lightingPalette")}</h2><p>⟦pages.SelectRainbowOrEditOneOfSevenColors⟧</p></div><span class="badge ${rainbow ? "experimental" : "ready"}">${rainbow ? "⟦badge.rainbow⟧" : `⟦pages.Color¦${paletteIndex}⟧`}</span></div><div class="palette palette-large">${palette.map((swatch, index) => `<button type="button" data-palette="${index}" data-lighting-target="${target}" class="${index === paletteIndex ? "active " : ""}${index === 0 ? "rainbow" : ""}" style="--swatch:${esc(swatch)}" aria-label="${index === 0 ? "⟦pages.SelectFirmwareRainbowPalette⟧" : `⟦pages.SelectPaletteColor¦${index}⟧`}" title="${index === 0 ? "⟦pages.RainbowFirmwareIndex⟧" : esc(swatch)}"><span>${index === 0 ? "RGB" : String(index).padStart(2, "0")}</span></button>`).join("")}</div><div class="palette-editor enhanced-palette-editor ${rainbow ? "rainbow-selected" : ""}" style="--active-color:${esc(activeColor)}"><div class="color-preview-stack"><div class="${rainbow ? "rainbow-chip " : ""}color-preview ${rainbow ? "rainbow" : ""}" aria-hidden="true">${rainbow ? `<input id="${colorId}" type="color" value="${esc(activeColor)}" disabled>` : `<input id="${colorId}" type="color" value="${esc(activeColor)}" aria-label="${t("lightingActiveColor")}">`}</div><span>${rainbow ? "⟦firmwareSpectrum⟧" : esc(activeColor.toUpperCase())}</span></div><div class="palette-edit-fields"><label class="field"><span>${rainbow ? "⟦firmwarePalette⟧" : t("lightingActiveColor")}</span><input id="${hexId}" type="text" maxlength="7" pattern="#[0-9A-Fa-f]{6}" value="${rainbow ? "RAINBOW" : esc(activeColor.toUpperCase())}" data-keyboard-input="allow" ${rainbow ? "disabled" : ""}><small>${rainbow ? "⟦pages.SelectASolidSwatchToEditItsColor⟧" : `⟦pages.EnterHexOrRgbOrChooseASwatch⟧`}</small></label>${colorChannelInputs(rgbPrefix, activeColor, rainbow)}${recentColorSwatches("data-palette-preset", rainbow, target)}</div></div></section>`;
}
function mainLightingPage() {
  const lighting = state.profile.lighting,
    base = lighting.base,
    reportedCount = lightingModeCount(0, AE64_MAIN_MODE_COUNT),
    count = LIGHTING_MODE_OPTIONS.length;
  return `<div class="lighting-layout">${lightingModePanel(base, count, "main", 0, reportedCount)}${lightingTunePanel(base, "main", 0)}${lightingPalettePanel(base, lighting.palette, "main")}</div>`;
}
function perKeyLightingPage() {
  const lighting = state.profile.lighting,
    ids = lightingKeyIds(),
    key = lightingAnchorKey(),
    hasSelection = ids.length > 0,
    blocked = connected() && expectsProfileMainRgb() && !profileMainRgbAvailable(),
    editable = hasSelection && !blocked,
    scope = !connected() ? "⟦pages.ConnectToCheckWhereThisKeyboardStoresPer⟧"
      : blocked ? "⟦pages.PerProfileRgbCouldNotBeVerifiedReconnect⟧"
      : profileMainRgbAvailable() ? `⟦pages.PerKeyColorsAreSavedToOnboardSlot¦${Number(state.profile.profileIndex) + 1}⟧`
      : "⟦pages.ThisFirmwareSharesPerKeyColorsAcrossAll⟧",
    color = lighting.perKey[key.id] || "#73f0c0",
    enabled =
      hasSelection && ids.every((id) => Boolean(lighting.customEnabled?.[id])),
    mixed =
      hasSelection &&
      !enabled &&
      ids.some((id) => Boolean(lighting.customEnabled?.[id])),
    customCount = Object.values(lighting.customEnabled || {}).filter(
      Boolean,
    ).length,
    label = ids.length === 1 ? `${keys[ids[0]].n}${keys[ids[0]].n === "Space" ? " ⟦pages.Leds⟧" : ""}` : `⟦keyCount¦${ids.length}⟧`;
  return `<div class="lighting-layout"><section class="panel per-key-editor"><div class="panel-head"><div><h2>${hasSelection ? `${esc(label)} · ${t("lightingCustomOverride")}` : "⟦selectKeysPreview⟧"}</h2><p>⟦dragSelectKeys⟧</p><p class="per-key-storage-scope">⟦pages.MainLightingRgb888BitColor¦${scope}⟧</p></div><span class="badge ${enabled ? "ready" : mixed ? "experimental" : ""}">⟦pages.Selected¦${ids.length}⟧</span></div><div class="switch-row"><div><h3>${t("lightingCustomOverride")}</h3><p>⟦pages.TheSettingIsAppliedToEverySelectedKey⟧</p></div><input id="keyCustomEnabled" class="toggle" type="checkbox" ${enabled ? "checked" : ""} ${editable ? "" : "disabled"}></div>${perKeyColorPicker(color, !editable)}<div class="per-key-color-meta"><span><b>${esc(color.toUpperCase())}</b><small>⟦pages.OfKeyTargetsCurrentlyUseOverrides¦${customCount}⟧</small></span><div class="apply-row"><button class="button ghost" id="clearKeyColor" type="button" ${editable ? "" : "disabled"}>⟦clearSelectedOverrides⟧</button><button class="button primary" id="copyKeyColor" type="button" ${editable ? "" : "disabled"}>${t("lightingCopyAll")}</button></div></div></section><section class="panel matrix-card"><div class="panel-head"><div><h2>⟦keyboardFramebuffer⟧</h2><p>⟦pages.NinePacketsCoverTheFirmwareSAddressSpace⟧</p></div><span class="badge">⟦pages.Records⟧</span></div><ul class="fact-list"><li><span>⟦visibleKeys⟧</span><strong>64</strong></li><li><span>⟦spacebarRgbCells⟧</span><strong>5</strong></li><li><span>⟦selectedKeys⟧</span><strong>${ids.length}</strong></li><li><span>⟦liveRefresh⟧</span><strong>⟦pages.Fps⟧</strong></li></ul><div class="apply-row"><button class="button ghost" id="loadCustomLighting" type="button">${t("lightingReadMatrix")}</button><button class="button ghost" id="clearAllKeyColors" type="button" ${blocked ? "disabled" : ""}>${t("lightingClearAll")}</button></div></section></div>`;
}
function stripLedButton(index, side) {
  const lighting = state.profile.lighting.decorative,
    paletteIndex = Number(lighting.base.paletteIndex),
    baseColor =
      (paletteIndex === 0 ? RAINBOW_PREVIEW[index % RAINBOW_PREVIEW.length] : lighting.palette[paletteIndex]) ||
      lighting.palette[0] ||
      "#000000",
    live =
      state.liveLighting &&
      connected() &&
      lightingEffectPreviewSource().kind === "live" &&
      Array.isArray(state.hardware.liveStrip),
    custom = Boolean(lighting.customEnabled[index]),
    record = live && !state.dirty.decorativeLighting.has(index) ? state.hardware.liveStrip[index] : null,
    color = record
      ? rgbToHex(record)
      : custom
        ? lighting.perLed[index]
        : baseColor,
    selected =
      state.page === "lighting" &&
      state.lightingTab === "strip" &&
      state.stripSelection.has(index);
  return `<button type="button" ${fnLightingEditing() ? 'disabled aria-disabled="true"' : ""} data-strip-led="${index}" data-strip-side="${side}" class="${selected ? "selected" : ""} ${custom ? "custom" : ""}" style="--led-color:${esc(color)}" title="⟦live.Led¦${index}¦${esc(color.toUpperCase())}⟧" aria-pressed="${selected}"><span>${index}</span></button>`;
}
function stripHtml(keyboard = keyboardHtml({ lighting: true })) {
  const side = (name) =>
    DECORATIVE_LAYOUT[name]
      .map((index) => stripLedButton(index, name))
      .join("");
  return `<div class="decorative-frame" aria-label="⟦pages.LightStripPhysicalPerimeterWithLeds⟧"><div class="decorative-side decorative-top">${side("top")}</div><div class="decorative-side decorative-left">${side("left")}</div><div class="decorative-keyboard-core lighting-preview">${keyboard}</div><div class="decorative-side decorative-right">${side("right")}</div><div class="decorative-side decorative-bottom">${side("bottom")}</div></div>`;
}
function unifiedLightingPreview() {
  const keyCount = lightingKeyIds().length,
    stripCount = stripLedIds().length,
    hints = {
      main: "⟦pages.ChooseAnEffectBelowApplySendsYourStaged⟧",
      perKey:
        "⟦pages.DragARectangleOverKeyboardKeysCtrlDrag⟧",
      strip:
        "⟦pages.DragARectangleOverTheFourLightStrip⟧",
    };
  return `<section class="panel unified-lighting-preview"><div class="panel-head"><div><h2>⟦unifiedLiveLighting⟧</h2><p>⟦unifiedLiveLightingDescription⟧</p></div><span id="lightingEffectPreviewStatus" class="badge ${lightingEffectPreviewSource().kind === "live" ? "ready" : ""}">${lightingEffectPreviewLabel()}</span></div><div class="unified-preview-scroll"><i class="lighting-selection-marquee" aria-hidden="true"></i>${stripHtml(typeof nsLedActive === "function" && nsLedActive() ? nsLedBoard() : undefined)}</div><p id="lightingEffectPreviewNote" class="effect-preview-note"></p><div class="board-footer"><span>${hints[state.lightingTab]}</span><span id="lightingSelectionSummary">${state.lightingTab === "perKey" ? `⟦fn-lighting.Selected⟧ <b>⟦pages.Key2¦${keyCount}¦${keyCount === 1 ? "" : "⟦grammar.pluralSuffix⟧"}⟧</b>` : state.lightingTab === "strip" ? `⟦fn-lighting.Selected⟧ <b>⟦pages.Led¦${stripCount}¦${stripCount === 1 ? "" : "⟦grammar.pluralSuffix⟧"}⟧</b>` : "⟦previewMode⟧"}</span></div></section>`;
}
function decorativeLightingPage() {
  const lighting = state.profile.lighting.decorative,
    base = lighting.base,
    count = lightingModeCount(1, AE64_DECORATIVE_MODE_COUNT),
    ids = stripLedIds(),
    hasSelection = ids.length > 0,
    selected = Math.max(
      0,
      Math.min(DECORATIVE_COLS - 1, Number(state.stripSelected)),
    ),
    color = lighting.perLed[selected] || "#73f0c0",
    enabled =
      hasSelection &&
      ids.every((index) => Boolean(lighting.customEnabled[index])),
    mixed =
      hasSelection &&
      !enabled &&
      ids.some((index) => Boolean(lighting.customEnabled[index])),
    customCount = lighting.customEnabled.filter(Boolean).length;
  return `<div class="lighting-layout">${lightingPowerPanel(base, t("lightingDecorative"), "⟦pages.ControlsTheIndependentLedPerimeterArea⟧")}${lightingModePanel(base, count, "strip", 1)}${lightingTunePanel(base, "strip", 1)}${lightingPalettePanel(base, lighting.palette, "strip")}<section class="panel full-span strip-editor"><div class="panel-head"><div><h2>${hasSelection ? `⟦pages.LightStripLedSelected¦${ids.length}¦${ids.length === 1 ? "" : "⟦grammar.pluralSuffix⟧"}⟧` : "⟦selectLedsSides⟧"}</h2><p>⟦dragSelectStrip⟧</p></div><span class="badge ${enabled ? "ready" : mixed ? "experimental" : ""}">⟦pages.Selected¦${ids.length}⟧</span></div><div class="strip-editor-grid"><label class="switch-row"><span><b>${t("lightingCustomOverride")}</b><small>⟦pages.TheSettingIsAppliedToEverySelectedLight⟧</small></span><input id="stripCustomEnabled" class="toggle" type="checkbox" ${enabled ? "checked" : ""} ${hasSelection ? "" : "disabled"}></label><div class="key-color-editor strip-color-editor"><input id="stripColor" type="color" value="${esc(color)}" aria-label="⟦pages.SelectedStripLedColor⟧" ${hasSelection ? "" : "disabled"}><div class="strip-color-summary"><span>⟦selectedStripColor⟧</span><strong>${esc(color.toUpperCase())}</strong><small>⟦pages.OfOverridesEnabled¦${customCount}⟧</small></div><div class="strip-color-fields"><label class="field"><span>⟦fn-lighting.Hex⟧</span><input id="stripColorHex" type="text" maxlength="7" pattern="#[0-9A-Fa-f]{6}" value="${esc(color.toUpperCase())}" data-keyboard-input="allow" ${hasSelection ? "" : "disabled"}></label>${colorChannelInputs("stripColorChannel", color, !hasSelection)}${recentColorSwatches("data-strip-color-preset", !hasSelection)}</div></div></div><div class="apply-row"><button class="button ghost" id="loadStripLighting" type="button">${t("lightingReadMatrix")}</button><button class="button ghost" id="clearStripColor" type="button" ${hasSelection ? "" : "disabled"}>⟦clearSelectedOverrides⟧</button><button class="button ghost" id="clearAllStripColors" type="button">${t("lightingClearStrip")}</button><button class="button primary" id="copyStripColor" type="button" ${hasSelection ? "" : "disabled"}>${t("lightingCopyStrip")}</button></div></section></div>`;
}
function lightingPage() {
  if (fnLightingEditing()) return fnLightingLayout();
  const ns = typeof nsLedActive === "function" && nsLedActive();
  if (ns && state.lightingTab === "main") state.lightingTab = "perKey";
  const lighting = state.profile.lighting,
    keyboardOff = !ns && !lighting.base.open,
    stripOff = !lighting.decorative.base.open;
  return `<div class="lighting-page lighting-context-${state.lightingTab} ${keyboardOff ? "keyboard-off" : ""} ${stripOff ? "strip-off" : ""}"><section class="panel lighting-command"><div class="lighting-command-copy"><span class="eyebrow">⟦rgbLiveFramebuffer⟧</span><h2>⟦keyboardLightStrip⟧</h2><p>⟦pages.ApplyChangesAndCheckYourKeyboard⟧</p><span id="liveRgbStatus" class="badge ${state.liveLighting && connected() && !isFnLightingTab() ? "ready" : ""}">${state.liveLighting && connected() && !isFnLightingTab() ? "⟦pages.LiveReading⟧" : "⟦pages.LivePaused⟧"}</span></div><div class="lighting-command-controls"><label class="lighting-power live-rgb-toggle"><span><b>${t("lightingLive")}</b><small>${t("lightingLiveHint")}</small></span><input id="lightingLive" class="toggle" type="checkbox" ${state.liveLighting ? "checked" : ""}></label>${typeof nsLedToggle === "function" ? nsLedToggle() : ""}${state.lightingTab === "main" ? lightingPowerControls(lighting.base, true) : ""}</div></section>${unifiedLightingPreview()}<section class="panel lighting-section-nav">${lightingTabs()}${lightingReadStatus()}</section>${state.lightingTab === "main" ? mainLightingPage() : state.lightingTab === "perKey" ? (ns ? nsLedEditor() : perKeyLightingPage()) : decorativeLightingPage()}</div>`;
}
function mappedOptions(options, current, supportedValues, labelFor) {
  const supported = new Set(supportedValues.map(Number)),
    visible = supported.size
      ? options.filter((option) => supported.has(option.value))
      : options;
  const normalized = visible.some((option) => option.value === Number(current))
    ? visible
    : [{ value: Number(current), unknown: true }, ...visible];
  return normalized
    .map(
      (option) =>
        `<option value="${option.value}" ${option.value === Number(current) ? "selected" : ""}>${esc(option.unknown ? `⟦pages.UnknownDeviceValue¦${option.value}⟧` : labelFor(option))}</option>`,
    )
    .join("");
}
function settingsPage() {
  const settings = state.profile.settings,
    activeProfile = state.profile.profileIndex + 1,
    connectedLabel = connected() ? `⟦pages.Firmware¦${esc(state.hardware.info?.firmwareDisplay || state.hardware.info?.firmware || "?")}⟧` : "⟦offlineWorkspace⟧";
  const systemOptions = mappedOptions(
    SYSTEM_MODE_OPTIONS,
    settings.systemMode,
    [],
    (option) => option.label,
  );
  const pollingOptions = mappedOptions(
    POLLING_RATE_OPTIONS,
    settings.reportRate,
    state.hardware.reportRates,
    (option) => `⟦max-led.Hz¦${option.hz.toLocaleString()}⟧`,
  );
  const reconnect = connected()
    ? ""
    : `<button class="button primary" id="reconnectKeyboard" type="button">⟦reconnectKeyboard⟧</button>`;
  const themes = THEME_OPTIONS.map((theme) => `<button class="theme-choice ${state.theme === theme.value ? "active" : ""}" type="button" data-theme-choice="${theme.value}" aria-pressed="${state.theme === theme.value}" style="--theme-color:${theme.color}"><i><span></span></i><b>${theme.label}</b><small>${theme.hint}</small></button>`).join("");
  return `<div class="settings-page"><section class="panel settings-hero"><div class="settings-hero-copy"><h2>⟦ae64Settings⟧</h2></div><div class="settings-connection ${connected() ? "online" : ""}"><i></i><div><small>${connected() ? "⟦keyboardConnected⟧" : "⟦keyboardOffline⟧"}</small><b>${connectedLabel}</b></div>${reconnect}</div><div class="settings-hero-facts"><span><small>⟦activeProfile⟧</small><b>0${activeProfile}</b></span><span><small>⟦system⟧</small><b>${Number(settings.systemMode) === 1 ? "macOS" : "Windows"}</b></span><span><small>⟦polling⟧</small><b>⟦max-led.Hz¦${POLLING_RATE_OPTIONS.find((option) => option.value === Number(settings.reportRate))?.hz.toLocaleString() || "?"}⟧</b></span></div></section>${transportPanel()}<div class="settings-grid"><section class="panel settings-card settings-usb"><div class="settings-card-icon">↯</div><div class="panel-head"><div><h2>⟦systemUsb⟧</h2></div></div><div class="form-grid"><label class="field"><span>⟦systemMode⟧</span><select id="systemMode">${systemOptions}</select></label><label class="field"><span>⟦pollingRate⟧</span><select id="reportRate">${pollingOptions}</select><small>⟦pages.UsbReconnectsAutomaticallyAfterAChange⟧</small></label><label class="field"><span>⟦rgbSleepTimer⟧</span><div class="input-with-unit"><input id="sleepTime" type="number" min="0" max="65535" value="${settings.sleepTime}"><span>⟦minutes⟧</span></div><small>⟦pages.SetToToKeepLightingOn⟧</small></label>${typeof settingsRefreshControl === "function" ? settingsRefreshControl() : ""}</div><label class="switch-row setting-switch"><span><b>⟦shakeOptimization⟧</b><small>⟦pages.FilterSmallFluctuationsInKeyTravel⟧</small></span><input id="shake" class="toggle" type="checkbox" ${settings.shake ? "checked" : ""}></label></section><section class="panel settings-card settings-profile"><div class="settings-card-icon">P${activeProfile}</div><div class="panel-head"><div><h2>⟦onboardProfile⟧</h2><p>⟦onboardProfileDescription⟧</p></div><span class="badge">⟦slotCount¦${state.hardware.configIndexes.length}⟧</span></div><label class="field"><span>⟦profileNameNumber¦${activeProfile}⟧</span><input id="profileName" type="text" maxlength="32" data-keyboard-input="allow" value="${esc(state.hardware.configNames[state.profile.profileIndex] || `Profile ${activeProfile}`)}"><small>⟦quickSwitchLocationHint⟧</small></label><div class="profile-slot-row" role="group" aria-label="⟦onboardProfile⟧">${state.hardware.configIndexes.map((index) => `<button type="button" data-profile-slot="${index}" class="${index === state.profile.profileIndex ? "active" : ""}" aria-pressed="${index === state.profile.profileIndex}" title="⟦pages.SwitchToProfile¦${index + 1}⟧">${index + 1}</button>`).join("")}</div><div class="apply-row"><button class="button ghost" id="saveProfileName" type="button">⟦saveProfileName⟧</button></div></section><section class="panel settings-card settings-appearance"><div class="settings-card-icon">◐</div><div class="panel-head"><div><h2>⟦appearance⟧</h2><p>⟦pages.YourThemeIsSavedInThisBrowser⟧</p></div></div><div class="theme-grid" role="group" aria-label="⟦pages.DriverAppearance⟧">${themes}</div></section><section class="panel settings-card settings-files"><div class="settings-card-icon">⇅</div><div class="panel-head"><div><h2>⟦pages.Backup⟧</h2><p>⟦pages.ImportASavedProfileOrExportTheCurrent⟧</p></div></div><div class="file-actions"><button class="button ghost" id="importProfile" type="button"><span>⟦import⟧</span><small>⟦pages.OpenJson⟧</small></button><button class="button primary" id="exportProfile" type="button"><span>⟦export⟧</span><small>⟦pages.DownloadJson⟧</small></button></div></section><section class="panel settings-card settings-recovery"><div class="settings-card-icon danger">!</div><div class="panel-head"><div><h2>⟦recovery⟧</h2><p>⟦pages.ReplaceTheCurrentProfileOrAllFourProfiles⟧</p></div></div><div class="recovery-row"><button class="button danger" id="restoreTypingProfile" type="button" data-keyboard-input="allow" aria-haspopup="dialog" disabled>⟦pages.RestoreDefaults⟧</button></div></section></div></div>`;
}
const ADVANCED_FEATURES = [
  { code: "SOCD", title: "⟦socdResolution⟧", body: "⟦socdDescription⟧", mode: 6, color: "#8d86ff", ready: true },
  { code: "DKS", title: "⟦dynamicKeystroke⟧", body: "⟦dksDescription⟧", mode: 1, color: "#ff6f91", ready: true },
  { code: "MACRO", title: "⟦macros⟧", body: "⟦macroDescription⟧", color: "#d49a62", ready: true },
  { code: "RS", title: "⟦rappySnappy⟧", body: "⟦rappyCardDescription⟧", mode: 7, color: "#f27bd2", ready: true },
  { code: "MT", title: "Mod-Tap", body: "⟦modTapDescription⟧", mode: 3, color: "#0035f5", ready: true },
  { code: "TGL", title: "⟦mt-end-toggle.ToggleKey⟧", body: "⟦toggleDescription⟧", mode: 4, color: "#52c7ff", ready: true },
  { code: "MPT", title: "⟦multiPointTrigger⟧", body: "⟦mptDescription⟧", mode: 2, color: "#ffb454", ready: true },
  { code: "END", title: "⟦endKey⟧", body: "⟦endKeyCardDescription⟧", mode: 5, color: "#44d6a3", ready: true },
  { code: "COMBO", title: "⟦keyCombination⟧", body: "⟦combinationDescription⟧", color: "#58d1d6", ready: true },
];
const SOCD_MODES = [
  { value: SOCD_MODE.LAST_OVERRIDE, id: "last-override", name: "⟦lastOverride⟧", body: "⟦pages.TheMostRecentlyPressedDirectionReplacesTheEarlier⟧" },
  { value: SOCD_MODE.A_PRIORITY, id: "a-priority", name: "⟦aPriority⟧", body: "⟦pages.KeyARemainsActiveWheneverAAndB⟧" },
  { value: SOCD_MODE.B_PRIORITY, id: "b-priority", name: "⟦bPriority⟧", body: "⟦pages.KeyBRemainsActiveWheneverAAndB⟧" },
  { value: SOCD_MODE.NEUTRAL, id: "neutral", name: "⟦neutral⟧", body: "⟦pages.HoldingBothKeysCancelsBothOutputs⟧" },
];
const ADVANCED_FEATURE_INFO = Object.fromEntries(
  ADVANCED_FEATURES.map((feature) => [
    feature.code,
    {
      title: `${feature.title}${feature.code.length <= 5 ? ` (${feature.code})` : ""}`,
      body: `<p>⟦pages.DetailedGuidanceForThisFeatureWillBeAdded⟧</p>`,
    },
  ]),
);
ADVANCED_FEATURE_INFO.SOCD = {
  title: "⟦pages.SimultaneousOppositeCardinalDirectionsSocd⟧",
  body: `<div class="feature-info-lead"><p>⟦pages.SocdResolvesTwoOpposingInputsWhenBothAre⟧</p><ul><li>⟦pages.WhenPressingSimultaneouslyPrioritizeTheLastKey⟧</li><li>⟦pages.WhenPressingSimultaneouslyOutputANeutralCommand⟧</li><li>⟦pages.CustomizableConflictResolutionStrategy⟧</li><li>⟦pages.ESportsLevelAntiMisoperationAlgorithm⟧</li></ul><p>⟦pages.TheTwoKeysDelayAndStrategyAreStored⟧</p></div><div class="socd-tutorial-grid">${[
    ["⟦lastOverride⟧", "⟦pages.LastInputCommandCompletelyOverridesThePreviousCommand⟧", "assets/tutorial-videos/socd_last-override.webm"],
    ["⟦aPriority⟧", "⟦pages.OriginalTutorialWordingPrioritizeTheFirstPressedCommand⟧", "assets/tutorial-videos/socd_a-priority.webm"],
    ["⟦bPriority⟧", "⟦pages.OriginalTutorialWordingPrioritizeTheLastPressedCommand⟧", "assets/tutorial-videos/socd_b-priority.webm"],
    ["Neutral", "⟦pages.OppositeCommandsOutputANeutralValueWhileBoth⟧", "assets/tutorial-videos/socd_neutral.webm"],
  ].map(([name, text, video]) => `<article><video controls preload="metadata" playsinline src="${video}" aria-label="⟦pages.SocdTutorial¦${name}⟧"></video><div><strong>${name}</strong><p>${text}</p></div></article>`).join("")}</div>`,
};
ADVANCED_FEATURE_INFO.COMBO = combinationFeatureInfo();
ADVANCED_FEATURE_INFO.RS = rappySnappyFeatureInfo();
ADVANCED_FEATURE_INFO.MPT = multipointFeatureInfo();
ADVANCED_FEATURE_INFO.DKS = dksFeatureInfo();
ADVANCED_FEATURE_INFO.MACRO = macroFeatureInfo();
ADVANCED_FEATURE_INFO.MT = simpleAdvancedFeatureInfo("MT");
ADVANCED_FEATURE_INFO.TGL = simpleAdvancedFeatureInfo("TGL");
ADVANCED_FEATURE_INFO.END = simpleAdvancedFeatureInfo("END");
function advancedFeatureInfoMarkup(code) {
  return ADVANCED_FEATURE_INFO[code] || {
    title: "⟦key-picker.AdvancedFeature⟧",
    body: "<p>⟦pages.DocumentationWillBeAddedLater⟧</p>",
  };
}
function socdPickerKeyboardHtml() {
  const draft = state.advancedDraft;
  return advancedKeyboard({
    attribute: "socd-picker-key", label: "⟦pages.SocdKeyPair⟧",
    selected: [Number(draft.keyAId), Number(draft.keyBId)],
  });
}
function socdEditor() {
  const draft = state.advancedDraft,
    keyA = keys[draft.keyAId] || keys[0],
    keyB = keys[draft.keyBId] || keys[1],
    keycodes = Array.isArray(draft.keycodes) ? draft.keycodes : [displayedKeycode(keyA, 0), displayedKeycode(keyB, 0)],
    activeSlot = Number(state.socdPickerSlot) === 1 ? 1 : 0;
  return `<div class="socd-editor"><div class="advanced-intro"><p>⟦pages.ChooseTwoKeysAndDecideWhichInputTakes⟧</p><span class="badge ready">⟦pages.Modes⟧</span></div><div class="socd-picker-heading"><div><h3>⟦physicalKeyPair⟧</h3><p>⟦pages.SelectAThenBSelectASlotTo⟧</p></div><div class="socd-pair-slots" role="tablist" aria-label="⟦pages.SocdPairPosition⟧"><button type="button" role="tab" data-socd-picker-slot="0" class="${activeSlot === 0 ? "active" : ""}" aria-selected="${activeSlot === 0}"><i>A</i><span><b>⟦keyA⟧</b><strong>${esc(keyA.n)}</strong>${pairSlotOutput(keyA, keycodes[0])}</span></button><button type="button" role="tab" data-socd-picker-slot="1" class="${activeSlot === 1 ? "active" : ""}" aria-selected="${activeSlot === 1}"><i>B</i><span><b>⟦keyB⟧</b><strong>${esc(keyB.n)}</strong>${pairSlotOutput(keyB, keycodes[1])}</span></button></div></div>${socdPickerKeyboardHtml()}<div class="socd-mode-grid" role="group" aria-label="⟦pages.SocdResolutionMode⟧">${SOCD_MODES.map((mode) => `<button class="socd-mode ${Number(draft.socdMode) === mode.value ? "active" : ""}" type="button" data-socd-mode="${mode.value}" aria-pressed="${Number(draft.socdMode) === mode.value}"><b>${mode.name}</b><small>${mode.body}</small></button>`).join("")}</div><div class="socd-footer"><label class="field socd-delay"><span>⟦socdDelay⟧</span><div class="input-with-unit"><input id="socdDelay" type="number" min="0" max="50" step="1" value="${clamp(draft.delay, 0, 50)}"><span>ms</span></div></label><div class="apply-row"><button class="button ghost" id="readAdvanced" type="button" ${connected() ? "" : "disabled"}>⟦readSelectedRecord⟧</button><button class="button primary" id="stageSocd" type="button">⟦stageSocd⟧</button></div></div>${advancedEditorStaged(draft) ? '<p class="socd-stage-note">⟦pages.ThisCompleteSocdPairIsStagedUseApply⟧</p>' : ""}</div>`;
}
function keyAtFirmwarePosition(row, col) {
  return keys.find((key) => {
    const address = position(key);
    return Number(address.row) === Number(row) && Number(address.col) === Number(col);
  });
}
function advancedAssignmentEntries() {
  const entries = [],
    seen = new Set();
  keys.forEach((key) => {
    const record = state.hardware.advancedByKey.get(key.id),
      feature = ADVANCED_FEATURES.find(
        (item) => Number(item.mode) === Number(record?.mode),
      );
    if (record?.mode===10 && typeof canReadTriple==="function" && canReadTriple()) return appendTriple(key.id,seen,entries);
    if (!feature) return;
    const partner = [ADVANCED_MODE.SOCD, ADVANCED_MODE.RS].includes(
        Number(record.mode),
      )
        ? keyAtFirmwarePosition(record.pairedRow, record.pairedCol)
        : null,
      ids = partner ? [key.id, partner.id].sort((a, b) => a - b) : [key.id],
      token = `${feature.code}:${ids.join(":")}`;
    if (seen.has(token)) return;
    seen.add(token);
    const details = Number(record.mode) === ADVANCED_MODE.MPT
      ? multipointRecordDetails(record)
      : Number(record.mode) === ADVANCED_MODE.DKS
      ? dksDraftDetails(dksDraftFromRecord(key, record))
      : Number(record.mode) === ADVANCED_MODE.SOCD
      ? `⟦pages.MsDelay¦${SOCD_MODES[Number(record.socdMode)]?.name || "⟦pages.SocdMode⟧"}¦${Number(record.delay) || 0}⟧`
      : Number(record.mode) === ADVANCED_MODE.RS
        ? `⟦pages.DeeperKeyWinsMsDelay¦${Number(record.delay) || 0}⟧`
        : [ADVANCED_MODE.MT, ADVANCED_MODE.TGL, ADVANCED_MODE.END].includes(Number(record.mode))
          ? simpleAdvancedRecordDetails(record)
        : `⟦pages.FirmwareMode¦${record.mode}¦${partner ? " ⟦pages.PairedAction⟧" : ""}⟧`;
    entries.push({
      feature,
      ids,
      keys: ids.map((id) => keys[id]).filter(Boolean),
      details,
      staged: false,
      removing: ids.some((id) => state.dirty.advancedRemovals.has(id)),
    });
  });
  if (state.dirty.advanced) {
    const draft = state.stagedAdvancedDraft ?? state.advancedDraft,
      ids = draft.feature==='SOCD3' ? [...draft.ids] : advancedDraftKeyIds(draft).sort((a, b) => a - b),
      featureCode = advancedDraftFeatureCode(draft),
      feature = featureCode==='SOCD3' ? tripleFeature : ADVANCED_FEATURES.find((item) => item.code === featureCode),
      existing = entries.findIndex(
        (entry) => entry.feature.code === featureCode && (featureCode==='SOCD3' ? entry.ids.includes(draft.anchor) : entry.ids.join(":") === ids.join(":")),
      ),
      staged = {
        feature,
        ids,
        keys: ids.map((id) => keys[id]).filter(Boolean),
        details: featureCode === 'SOCD3' ? tripleDetails(draft) : featureCode === "MPT" ? multipointDraftDetails(draft) : featureCode === "DKS" ? dksDraftDetails(draft) : ["MT", "TGL", "END"].includes(featureCode) ? simpleAdvancedDraftDetails(draft) : featureCode === "RS" ? `⟦pages.DeeperKeyWinsMsDelay¦${Number(draft.delay) || 0}⟧` : `⟦pages.MsDelay¦${SOCD_MODES[Number(draft.socdMode)]?.name || "⟦pages.SocdMode⟧"}¦${Number(draft.delay) || 0}⟧`,
        staged: true,
        removing: false,
      };
    if (existing >= 0) entries.splice(existing, 1, staged);
    else entries.push(staged);
  }
  entries.push(...combinationAssignmentEntries(), ...macroAssignmentEntries());
  return entries;
}
function advancedAssignmentsPanel() {
  const entries = advancedAssignmentEntries();
  const { pairs } = advancedPairStyles();
  return `<section class="panel advanced-assignments" aria-labelledby="advancedAssignmentsTitle">
    <div class="panel-head"><h2 id="advancedAssignmentsTitle">⟦pages.Assignments⟧</h2><span class="badge">⟦pages.Assigned¦${entries.length}⟧</span></div>
    ${entries.length ? "<p class=\"advanced-assignment-hint\">⟦pages.UseApplyChangesToSaveStagedEdits⟧</p>" : ""}
    <div class="advanced-assignment-list">${entries.length ? entries.map((entry) => {
    const removeAttribute = entry.macro
      ? `data-remove-macro="${entry.layer}:${entry.ids[0]}"`
      : entry.combination
        ? `data-remove-combination="${entry.layer}:${entry.ids[0]}"`
        : `data-remove-advanced="${entry.ids.join(",")}"`;
    const action = entry.removing ? "⟦undoRemoval⟧" : entry.staged ? "⟦discard⟧" : "⟦remove⟧";
    const pair = pairs.get([entry.feature.code, ...entry.ids].join(":"));
    const keyNames = entry.keys.map((key) => key.n);
    return `<article class="advanced-assignment ${entry.removing ? "removing" : ""}" data-advanced-assignment="${entry.feature.code}" style="--advanced-color:${pair?.color || entry.feature.color}">
      <div class="advanced-assignment-copy">
        <div class="advanced-assignment-heading"><h3>${esc(entry.feature.title)}</h3><span>${entry.staged ? "⟦pages.Staged⟧" : entry.removing ? "⟦pages.RemovalStaged2⟧" : "⟦pages.Onboard⟧"}</span></div>
        <div class="advanced-assignment-keys">${pair ? pairBadge(pair) : ""}${keyNames.map((name) => `<kbd>${esc(name)}</kbd>`).join("")}</div>
        <p>${esc(entry.details)}</p>
      </div>
      ${entry.editable && !entry.removing ? `<button class="button ghost small" type="button" data-edit-triple="${entry.ids[0]}">⟦pages.Edit⟧</button>` : ""}
      <button class="button ${entry.removing ? "ghost" : "danger"} small" type="button" data-keyboard-input="allow" aria-label="${esc(`⟦pages.AssignmentOn¦${action}¦${entry.feature.title}¦${keyNames.join(" and ")}⟧`)}" ${removeAttribute}>${action}</button>
    </article>`;
  }).join("") : `<div class="advanced-assignment-empty"><b>⟦pages.NoAssignmentsFound⟧</b><p>${connected() ? "⟦pages.ChooseAFeatureToConfigureAnAction⟧" : "⟦pages.ConnectYourKeyboardToReadItsOnboardAssignments⟧"}</p></div>`}</div></section>`;
}
ADVANCED_FEATURE_INFO.SOCD3={title:"⟦firmware-page.ThreeKeySocd⟧",body:"<p>⟦pages.GroupThreePhysicalKeysLastOverrideFavorsThe⟧</p>"};
function advancedPage() {
  return `<div class="page-grid advanced-page">
    ${layerBar("⟦pages.ChooseALayerToInspectOrUseFor⟧")}
    ${boardPanel({ full: true, title: "⟦advancedMap⟧", description: "⟦pages.ColorMarkersIdentifyAssignedFeaturesOnTheVirtual⟧" })}
    <section class="panel advanced-feature-panel" aria-labelledby="advancedFeaturesTitle">
      <div class="panel-head"><h2 id="advancedFeaturesTitle">⟦advancedFeatures⟧</h2></div>
      <div class="advanced-grid">${(typeof supportsTriple==="function" && supportsTriple() ? [...ADVANCED_FEATURES,tripleFeature] : ADVANCED_FEATURES).map((feature) => `<article class="advanced-card" style="--advanced-color:${feature.color}">
        <svg class="advanced-card-symbol" aria-hidden="true" focusable="false"><use href="v2/advanced-icons.svg#${feature.code}"></use></svg>
        <div class="advanced-card-copy"><h3>${esc(feature.title)}</h3><p>${esc(feature.body)}</p></div>
        <div class="advanced-card-actions">
          ${feature.ready ? `<button class="button ghost advanced-configure-button" type="button" data-advanced-config="${feature.code}" data-keyboard-input="allow" aria-label="⟦mt-end-toggle.Configure¦${esc(feature.title)}⟧">⟦configure⟧</button>` : ""}
          <button class="button ghost advanced-info-button" type="button" data-feature-info="${feature.code}" data-keyboard-input="allow" aria-haspopup="dialog" aria-label="⟦pages.About¦${esc(feature.title)}⟧" title="⟦pages.HowWorks¦${esc(feature.title)}⟧">?</button>
        </div>
      </article>`).join("")}</div>
    </section>
    ${advancedAssignmentsPanel()}
  </div>`;
}
function aboutPage() {
  return `<section class="about-shell"><iframe class="about-frame" src="about.html" title="⟦pages.FatDogSWindowsXpDesktopAboutAe64⟧"></iframe></section>`;
}

function render() {
  if (state.firmwareBusy || state.gamepadBusy || state.fnLightingBusy) return;
  if (state.bootloaderConnected && !isFirmwarePage()) state.page = "firmware";
  if (state.keySelectionDrag?.remap) stopKeySelection();
  if (state.page !== "keymap" && state.remapProfile) {
    state.remapProfile = null;
    state.selectedKeys = new Set([selectedKey().id]);
  }
  disposeGamepadPage();
  stopPolling();
  if (state.page !== "lighting" || !state.liveLighting) {
    state.hardware.fnPressed = false;
    state.hardware.fnStatus = 0;
    state.hardware.fnLayer = 0;
    state.hardware.fnTriggerId = null;
  }
  const [title] = pageCopy();
  document.querySelector("#pageTitle").textContent = title;
  document
    .querySelectorAll("#sideNav button")
    .forEach((button) =>
      button.classList.toggle("active", button.dataset.page === state.page),
    );
  const pages = {
    overview: overviewPage,
    performance: performancePage,
    keymap: keymapPage,
    lighting: lightingPage,
    settings: settingsPage,
    advanced: advancedPage,
    diagnostics: diagnosticsPage,
    about: aboutPage,
    gamepad: gamepadPage,
    firmware: firmwarePage,
    recovery: firmwarePage,
  };
  document.querySelector("#pageContent").innerHTML = pages[state.page]();
  renderToolbar();
  renderStatus();
  translateRenderedContent(document.querySelector("#pageContent"));
  bindPage();
  bindRecovery();
  if (state.page === "lighting" && !isFnLightingTab()) syncLightingEffectPreviewStatus();
  if (state.page === "gamepad") bindGamepadPage();
  if (isFirmwarePage()) bindFirmwarePage();
}
function renderToolbar() {
  const profiles = state.hardware.configIndexes
    .map(
      (index) =>
        `<option value="${index}" ${index === Number(state.profile.profileIndex) ? "selected" : ""}>${esc(localeLiteral(state.hardware.configNames[index]) || `⟦profileNumber¦${index + 1}⟧`)}</option>`,
    )
    .join("");
  const select = document.querySelector("#quickProfileSelect");
  if (select) select.innerHTML = profiles;
  const themeSelect = document.querySelector("#sidebarThemeSelect");
  if (themeSelect) themeSelect.value = state.theme;
  document.querySelectorAll(".language-select").forEach((select) => {
    select.value = state.language;
  });
}
function renderStatus() {
  recoveryBanner();
  const count = pendingChangeCount(),
    writable = pendingChangeCount({ writable: true }),
    queued = Boolean(state.autoApply && connected() && pendingChangeCount({ writable: true, automatic: true })),
    autoApply = Boolean(state.autoApply),
    writing = Boolean(state.writeInFlight);
  document.querySelector("#connectionStatus").textContent = state.bootloaderConnected ? (state.transport?.connected ? "⟦pages.RecoveryModeSelectFirmware⟧" : "⟦pages.RecoveryKeyboardDisconnected⟧") : connected()
    ? `⟦pages.ConnectedFw¦${state.hardware.info?.firmwareDisplay || state.hardware.info?.firmware || "?"}⟧`
    : t("offline");
  document.querySelector("#connectionDot").className = connected() || state.bootloaderConnected && state.transport?.connected
    ? ""
    : "offline";
  document.querySelector("#dirtyStatus").textContent = state.profileSyncInFlight
    ? "⟦pages.ReadingOnboardProfile⟧"
    : state.profileNeedsReload && connected()
      ? "⟦pages.WaitingForTheOnboardProfileToFinishLoading⟧"
      : writing
    ? "⟦pages.WritingToKeyboard⟧"
    : count
      ? `⟦pages.Change¦${count}¦${queued ? "⟦state.queued⟧" : "⟦state.staged⟧"}¦${count === 1 ? "" : "⟦grammar.pluralSuffix⟧"}⟧`
      : autoApply
        ? t("autoApplyActive")
        : t("noPendingChanges");
  document.querySelector("#applyButton").disabled = !writable || !connected() || queued || toolOperationBusy() || state.profileNeedsReload || state.calibrationActive || state.calibrationBusy;
  const pageContent = document.querySelector("#pageContent");
  if (pageContent) pageContent.inert = Boolean(writing || state.recoveryBusy || state.connecting || state.profileSyncInFlight || state.profileRestoreInFlight || state.profileNeedsReload && connected() && !isFirmwarePage());
  const restore = document.querySelector("#restoreTypingProfile");
  if (restore) restore.disabled = !connected() || toolOperationBusy() || state.profileNeedsReload || state.calibrationActive || state.calibrationBusy;
  document.querySelector("#revertButton").disabled = count === 0 || toolOperationBusy();
  const autoApplyToggle = document.querySelector("#autoApplyToggle");
  autoApplyToggle.checked = autoApply;
  autoApplyToggle.disabled = writing || state.fnLightingBusy;
  document.querySelector("#stagedEditsBody").textContent = autoApply
    ? t("autoApplyHint")
    : t("stagedEditsBody");
  document.querySelector("#connectionLabel").textContent = state.bootloaderConnected ? (state.transport?.connected ? "⟦pages.RecoveryModeFirmwareRequired⟧" : "⟦pages.RecoveryKeyboardDisconnected⟧") : connected()
    ? `⟦pages.ConnectedFw¦${state.hardware.info?.firmwareDisplay || state.hardware.info?.firmware || "?"}⟧`
    : t("offlineWorkspace");
  updateToolShell();
  scheduleAutoApply();
  syncScanRatePolling();
}
