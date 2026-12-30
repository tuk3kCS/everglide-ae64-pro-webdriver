"use strict";

const firmwareView = {
  catalog: null, catalogLoading: false, catalogError: "", selectedId: "", prepared: null,
  loading: false, loadGeneration: 0, selectionError: "", phase: "idle", percent: 0, detail: "",
  written: 0, total: 0, waiting: null, updater: null, recoveryRequired: false, recoveryMessage: "", detecting: false,
};
const FIRMWARE_FILTERS = [{ vendorId: 0x1ca6, usagePage: 0xffb0, usage: 1 }, { vendorId: 0x1ca6, usagePage: 0xff80 }];
const isFirmwarePage = () => state.page === "firmware" || state.page === "recovery";
const firmwareHasPendingChanges = () => typeof pendingChangeCount === "function" ? pendingChangeCount() : dirtyCount();
const isFactoryFirmware = (entry) => entry.kind === "stock" && !entry.experimental;
const SAFE_MODE_PREPARATION_VERSION = "0.16.2.0";
const STABLE_FIRMWARE_NOTE = "⟦firmware-page.TheCurrentStableReleaseIsV0TheV0⟧";
const needsRecovery = (entry) => Boolean(window.AE64Firmware?.requiresRecovery?.(entry));
const experimentalEntries = () => window.AE64Firmware?.testFirmwares?.().filter(
  entry => window.AE64Firmware.experimentalBuilds.includes(entry)
) || [];
const firmwareCatalogEntries = () => [...(firmwareView.catalog?.firmwares || []), ...(firmwareView.catalog?.factoryReleases || []), ...experimentalEntries()];
// Only localize the rendered notes. Keep image data and selection IDs intact.
function releaseText(entry, field, original) {
  const key = "release." + entry.id + "." + field;
  return typeof AE64Locale !== "undefined" && AE64Locale.has(key) ? "⟦" + key + "⟧" : original;
}
function firmwareFileUrl(file) {
  if (typeof file !== "string" || (!file.toLowerCase().endsWith(".bin") && file !== window.AE64Firmware.endgame194?.file && !experimentalEntries().some(entry=>entry.file===file)) || file.split(/[\\/]/).some((part) => !part || part === "." || part === "..") || /[:?#]/.test(file)) throw new Error("⟦firmware-page.TheCatalogContainsAnInvalidFirmwarePath⟧");
  return new URL("firmware/" + file.split("/").map(encodeURIComponent).join("/"), document.baseURI).href;
}
function factory013Caution(entry) {
  if (!entry || !isFactoryFirmware(entry) || entry.appVersion !== "0.1.3.0") return "";
  return `<section class="firmware-review-caution" data-factory-013-caution role="note">
    <span class="firmware-review-icon" aria-hidden="true">!</span>
    <div><h3>⟦firmware-page.FactoryV0CanLeaveKeysStuckOrRelease⟧</h3>
      <p>⟦firmware-page.InOfflineTestsChangingAHeldKeyS⟧</p>
    </div>
  </section>`;
}
function firmwareReviewDialog(prepared) {
  if (!prepared) return "";
  const { entry, name } = prepared, file = entry.file || name;
  const factory = isFactoryFirmware(entry);
  const test = entry.kind === "development";
  const testVersion = esc(entry.releaseName);
  const kind = factory ? "⟦firmware-page.FactoryFirmware⟧" : test ? "⟦firmware-page.DevelopmentFirmware⟧" : entry.specialized ? "⟦firmware-page.SpecializedFirmware⟧" : "⟦firmware-page.CustomFirmware⟧";
  return `<dialog class="app-dialog firmware-review-dialog" id="firmwareReviewDialog" aria-labelledby="firmwareReviewTitle" aria-describedby="firmwareReviewDescription" data-keyboard-input="allow">
    <div class="firmware-review-content">
      <header class="firmware-review-header">
        <span class="badge ${factory ? "ready" : "experimental"}">${kind}</span>
        <h2 id="firmwareReviewTitle">⟦firmware-page.FlashThisFirmware⟧</h2>
        <p id="firmwareReviewDescription">⟦firmware-page.TheSelectedImageWillBeWrittenToThe⟧</p>
      </header>
      <dl class="firmware-review-image">
        <div><dt>⟦firmware-page.SelectedFirmware⟧</dt><dd>${esc(name)}</dd></div>
        ${file !== name ? `<div><dt>⟦firmware-page.File⟧</dt><dd class="firmware-review-file">${esc(file)}</dd></div>` : ""}
      </dl>
      ${entry.appVersion === "0.1.3.0" || state.hardware.info?.firmware === "0.1.3.0" ? `<div class="firmware-review-caution"><div>
        <strong>⟦firmware-page.BackUpYourProfilesFirst⟧</strong> ⟦firmware-page.SwitchingFirmwareBasesCanResetKeymapsLightingAnd⟧
        ${state.bootloaderConnected ? "⟦firmware-page.RecoveryModeCannotReadProfilesUseAPreviously⟧" :
          '<p>⟦firmware-page.SaveAllFourProfilesForThisOsLayout⟧</p><button class="button ghost" id="backupBeforeFlash" type="button">⟦firmware-page.BackUpFourProfiles⟧</button>'}
      </div></div>` : ""}
      ${entry.customFirmware === SAFE_MODE_PREPARATION_VERSION ? `<p class="firmware-review-caution"><strong>⟦firmware-page.RecoverySetupWillBeCleared⟧</strong> ⟦firmware-page.EveryInstallationResetsBothEscSpaceThresholdsAnd⟧</p>` : ""}
      ${needsRecovery(entry) ? `<section id="firmwareUpgradeAdvice" class="firmware-review-caution hidden" aria-labelledby="firmwareUpgradeTitle">
        <span class="firmware-review-icon" aria-hidden="true">!</span>
        <div><h3 id="firmwareUpgradeTitle">⟦firmware-page.UpgradeRequirements⟧</h3>
        <p id="firmwareQualificationError">⟦firmware-page.ConnectTheKeyboardInApplicationModeToCheck⟧</p>
        ${firmwareCatalogEntries().some((e) => e.customFirmware === SAFE_MODE_PREPARATION_VERSION) ? '<div class="apply-row"><button class="button ghost" id="selectSafeModeFirmware" type="button">⟦firmware-page.ChooseV0⟧</button></div>' : '<p>⟦firmware-page.ReloadTheFirmwareListToSelectV0⟧</p>'}</div>
      </section>` : ""}
      ${factory013Caution(entry)}
      ${factory ? "" : `<section class="firmware-review-caution" aria-labelledby="firmwareReviewRisk">
        <span class="firmware-review-icon" aria-hidden="true">!</span>
        <div>
          <h3 id="firmwareReviewRisk">${test ? `⟦firmware-page.HardwareTestFor¦${testVersion}⟧` : "⟦firmware-page.ExperimentalFirmwareCanStopTheKeyboardFromWorking⟧"}</h3>
          <p>⟦firmware-page.RecoveryMayRequireReflashingAFactoryImageIf¦${test ? "⟦firmware-page.IfThisBuildFailsToStartOrConnect⟧ " : ""}⟧</p>
        </div>
      </section>`}
      <div class="firmware-review-preparation">
        <h3>⟦firmware-page.BeforeFlashing⟧</h3>
        <ul>
          ${factory ? "" : "<li>⟦firmware-page.ExportYourSettingsAndKeepAFactoryFirmware⟧</li>"}
          ${["0.19.4.0","0.19.4.1"].includes(entry.customFirmware) ? "<li>⟦firmware-page.DirectUpgradesSkipBothRecoveryTestsTheInstalled⟧</li>" : ""}
              ${needsRecovery(entry) ? "<li>⟦firmware-page.SafeModeNeedsTheApplicationToRunEsc⟧</li><li>⟦firmware-page.DisconnectOtherAe64ProKeyboardsABlankBootloader⟧</li>" : ""}
          <li>⟦firmware-page.KeepTheUsbCableConnectedUntilTheUpdate⟧</li>
          <li>⟦firmware-page.CloseOtherKeyboardDriverTabsAndMappingApps⟧</li>
        </ul>
      </div>
      ${factory ? "" : `<label class="firmware-review-ack">
        <input type="checkbox" id="firmwareRiskAcknowledgment">
        <span>⟦firmware-page.IUnderstandTheRiskAndWantToFlash⟧</span>
      </label>`}
      <div class="dialog-actions">
        <button class="button ghost" type="button" id="cancelFirmwareReview" autofocus>⟦cancel⟧</button>
        <button class="button ${factory ? "primary" : "firmware-risk-action"}" type="button" id="startFirmwareUpdate" ${factory ? "" : "disabled"}>${factory ? "⟦firmware-page.FlashFactoryFirmware⟧" : test ? `⟦firmware-page.FlashTestFirmware¦${testVersion}⟧` : "⟦firmware-page.FlashCustomFirmware⟧"}</button>
      </div>
    </div>
  </dialog>`;
}
function firmwareComparisonTable(title, versions, rows) {
  return `<div class="firmware-comparison-scroll" role="region" aria-label="${esc(title)}" tabindex="0">
    <table class="firmware-comparison-table">
      <caption>${esc(title)}</caption>
      <thead><tr><th scope="col">⟦firmware-page.Item⟧</th>${versions.map((version) => `<th scope="col">${esc(version)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(([label, ...cells]) => `<tr><th scope="row">${esc(label)}</th>${cells.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`).join("")}</tbody>
    </table>
  </div>`;
}
function firmwareHelpDialog(performance, scanner, replay20) {
  const current = [
    ["⟦firmware-page.ContinuousRapidTrigger⟧", "⟦diagnostics.Yes⟧", "⟦diagnostics.Yes⟧", "⟦diagnostics.Yes⟧"],
    ["⟦firmware-page.ThreeKeySocd⟧", "⟦diagnostics.No⟧", "⟦firmware-page.FourRules⟧", "⟦firmware-page.FourRules⟧"],
    ["⟦firmware-page.HoldWThroughFnF1⟧", "⟦firmware-page.WCanDrop⟧", "⟦firmware-page.WStaysDown⟧", "⟦firmware-page.WStaysDown⟧"],
    ["⟦firmware-page.XboxXinput⟧", "⟦diagnostics.No⟧", "⟦diagnostics.No⟧", "⟦diagnostics.Yes⟧"],
    ["⟦firmware-page.UsbTransport⟧", "⟦diagnostics.Factory⟧", "⟦diagnostics.Factory⟧", "⟦firmware-page.Selectable⟧"],
    ["⟦firmware-page.CustomFnLighting⟧", "⟦diagnostics.No⟧", "⟦diagnostics.No⟧", "⟦firmware-page.Fn1Fn3⟧"],
    ["⟦app.PerLedRgb⟧", "⟦diagnostics.No⟧", "⟦diagnostics.No⟧", "⟦firmware-page.HzPerSide⟧"],
    ["⟦firmware-page.OnboardMouseSpeed⟧", "⟦firmware-page.Fixed⟧", "⟦firmware-page.Fixed⟧", "⟦firmware-page.Adjustable⟧"],
    ["⟦firmware-page.PhysicalKeySnapshotsAndStageTiming⟧", "⟦diagnostics.No⟧", "⟦diagnostics.No⟧", "⟦diagnostics.Yes⟧"],
    ["⟦firmware-page.VerifyEscSpaceOnThisBuild⟧", "⟦diagnostics.No⟧", "⟦diagnostics.No⟧", "⟦diagnostics.Yes⟧"],
    ["⟦firmware-page.ExplicitPhysicalOwnerOnOrdinaryInputs⟧", "⟦diagnostics.No⟧", "⟦diagnostics.No⟧", "⟦diagnostics.Yes⟧"],
  ];
  const versions = ["0.16", "0.16.2"], labels = versions.map((version) => `v${version}`);
  const factoryComparison = [
    ["⟦firmware-page.KeyboardTuning⟧", "⟦firmware-page.PerKeyActuationRapidTriggerDeadzonesAndHall⟧", "⟦firmware-page.SameTuningControls⟧"],
    ["⟦firmware-page.RemapAndAdvancedKeys⟧", "⟦firmware-page.FourKeymapLayersPerProfileNativeAdvancedActions⟧", "⟦firmware-page.SameEditorsWithImprovedHeldKeyContinuityAcross⟧"],
    ["⟦firmware-page.MouseMode⟧", "⟦firmware-page.FixedCursorSpeed⟧", "⟦firmware-page.AdjustCursorSpeedInRemapFromToCounts⟧"],
    ["⟦firmware-page.XboxXinputController⟧", "⟦firmware-page.NoNativeControllerInterface⟧", "⟦firmware-page.NativeXboxOutputOnWindowsPerKeyAssignments⟧"],
    ["⟦firmware-page.FnLayerLighting⟧", "⟦firmware-page.FactoryFnColors⟧", "⟦firmware-page.IndependentPerKeyColorsForFn1Fn3On⟧"],
    ["⟦firmware-page.MainPerKeyLighting⟧", "⟦firmware-page.PerKeyColorsSharedAcrossOnboardProfiles⟧", "⟦firmware-page.IndependentPerKeyColorsForEachOnboardProfile⟧"],
    ["⟦firmware-page.ProfileCycleKeyAction⟧", "⟦diagnostics.Unavailable⟧", "⟦firmware-page.AssignAKeyToCycleThroughOnboardProfiles⟧"],
  ];
  const features = [
    ["⟦firmware-page.AdcFilteringAndProfileCycle⟧", "⟦firmware-page.Included⟧", "⟦firmware-page.Included⟧"],
    ["⟦firmware-page.UsbTransport⟧", "⟦diagnostics.Factory⟧", "⟦diagnostics.Factory⟧"],
    ["⟦firmware-page.EscSpaceRecovery⟧", "⟦diagnostics.Unavailable⟧", "⟦firmware-page.ConfigureAndVerify⟧"],
    ["⟦firmware-page.LiveEscAndSpaceReadings⟧", "⟦diagnostics.Unavailable⟧", "⟦firmware-page.Included⟧"],
    ["⟦firmware-page.OnboardMouseSpeed⟧", "⟦firmware-page.Fixed⟧", "⟦firmware-page.Adjustable⟧"],
  ];
  const usbComparison = [
    ["⟦firmware-page.WhenActive⟧", "⟦firmware-page.AlwaysOnFactoryFirmwareV0AndV0Also⟧", "⟦firmware-page.OnlyOnEndgameAfterSelectingManagedUsbVerifying⟧"],
    ["⟦firmware-page.KeyReports⟧", "⟦firmware-page.TakesTheNextReportOutOfTheQueue⟧", "⟦firmware-page.TracksEachReportUntilTheUsbControllerConfirms⟧"],
    ["⟦firmware-page.StalledTransfers⟧", "⟦firmware-page.CanMarkAUsbEndpointReadyAgainAfter⟧", "⟦firmware-page.WaitsForTheEndpointToStopBeforeReusing⟧"],
    ["⟦firmware-page.MouseAndMediaKeys⟧", "⟦firmware-page.ShareAUsbEndpointWithFullRolloverNkro⟧", "⟦firmware-page.TracksTransfersOnThatSharedEndpointAfterAn⟧"],
    ["⟦firmware-page.SafeMode⟧", "⟦firmware-page.AlreadyUsesTheFactoryUsbPath⟧", "⟦firmware-page.HoldEscSpaceWhileReconnectingToUseFactory⟧"],
  ];
  const baseline = "0.1.0.0", measuredVersions = [baseline, ...versions];
  const measurements = [
    ["⟦firmware-page.AdcFilterStableIrq⟧", "adcStableInstructions"],
    ["⟦firmware-page.AdcFilterCountdownIrq⟧", "adcCountdownInstructions"],
    ["⟦firmware-page.AdcSensorLookupMedian⟧", "adcLookupInstructions"],
    ["⟦firmware-page.CalibratedHallTravelMathMedian⟧", "travelMathInstructions"],
  ];
  const counts = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
  const formatCount = (value, stock) => {
    if (value === stock) return counts.format(value);
    const change = (1 - value / stock) * 100;
    return `${counts.format(value)} (${change >= 0 ? "−" : "+"}${Math.abs(change).toFixed(1)}%)`;
  };
  const metrics = measuredVersions.every((version) => performance?.[version])
    ? [
        ...measurements.map(([label, key]) => [label,
          ...measuredVersions.map((version) => formatCount(performance[version][key], performance[baseline][key]))]),
        ["⟦firmware-page.FirmwareImage⟧", ...measuredVersions.map((version) => `⟦firmware-page.Kib¦${(performance[version].imageBytes / 1024).toFixed(1)}⟧`)],
      ]
    : [];
  const paired = ["0.1.3.0", "0.19.4", "0.20.1", "0.20.1-non-SOCDv2"];
  const pairedRows = paired.every(v => replay20?.[v]) ? [
    ...[["⟦firmware-page.IdleScan⟧", "idleScan"], ["⟦firmware-page.FirstScanWithKeyMovement⟧", "movingScan"], ["⟦timing.scans25⟧", "total"]].map(([label, field]) =>
      [label, ...paired.map(v => formatCount(replay20[v][field], replay20["0.1.3.0"][field]))]),
    ["⟦firmware-page.FirmwareImage⟧", ...paired.map(v => (replay20[v].imageBytes / 1024).toFixed(1) + " ⟦firmware-page.Kib2⟧")],
  ] : [];
  const recent = ["0.1.3.0", "0.19.4", "0.19.4-non-SOCDv2"];
  const scanRows = recent.every(v => scanner?.[v]) ? [
    ...[["⟦firmware-page.IdleScan⟧", "idleScan"], ["⟦firmware-page.FirstScanWithKeyMovement⟧", "movingScan"]].map(([label, field]) =>
      [label, ...recent.map(v => formatCount(scanner[v][field], scanner["0.1.3.0"][field]))]),
    ["⟦firmware-page.FirmwareImage⟧", ...recent.map(v => (scanner[v].imageBytes / 1024).toFixed(1) + " ⟦firmware-page.Kib2⟧")],
  ] : [];
  return `<dialog class="app-dialog firmware-review-dialog firmware-help-dialog" id="firmwareHelpDialog" aria-labelledby="firmwareHelpTitle" data-keyboard-input="allow">
    <div class="firmware-review-content">
      <header class="firmware-review-header"><h2 id="firmwareHelpTitle">⟦firmware-page.CompareFirmware⟧</h2>
        <form method="dialog"><button class="button ghost small" autofocus>⟦close⟧</button></form>
      </header>
      ${firmwareComparisonTable("⟦firmware-page.FactoryAndEndgameBuilds⟧", ["Factory v0.1.0.0", "Factory v0.1.3.0", "v0.19.4 - SOCDv2", "v0.19.4-non-SOCDv2", "v0.20.1 - SOCDv2", "v0.20.1 - non-SOCDv2"], [
        ...current.map(row => row[0] === "⟦firmware-page.ThreeKeySocd⟧" ? [...row, "⟦diagnostics.No⟧", "⟦firmware-page.UpToGroups⟧", "⟦diagnostics.No⟧"] : [...row, row[3], row[3], row[3]]),
        ["⟦firmware-page.UsbWakeRetry⟧", "⟦diagnostics.No⟧", "⟦diagnostics.No⟧", "⟦diagnostics.No⟧", "⟦diagnostics.No⟧", "⟦diagnostics.Yes⟧", "⟦diagnostics.Yes⟧"],
        ["⟦firmware-page.KeepEffectOnFn⟧", "⟦diagnostics.No⟧", "⟦diagnostics.No⟧", "⟦diagnostics.No⟧", "⟦diagnostics.No⟧", "⟦diagnostics.Yes⟧", "⟦diagnostics.Yes⟧"],
        ["⟦firmware-page.KeepLightsOnWhenPcIsOff⟧", "⟦diagnostics.No⟧", "⟦diagnostics.No⟧", "⟦diagnostics.No⟧", "⟦diagnostics.No⟧", "⟦firmware-page.PoweredUsbPort⟧", "⟦firmware-page.PoweredUsbPort⟧"],
      ])}
      <p class="form-hint firmware-comparison-note">⟦firmware-page.BothV0BuildsUseFactoryV0AsTheir⟧</p>
      <p class="form-hint firmware-comparison-note">⟦firmware-page.UsbWakeRetryHelp⟧</p>
      <p class="form-hint firmware-comparison-note">⟦firmware-page.OpenRgbSettingsMoreSettingsForFnAnd⟧</p>
      <p class="form-hint firmware-comparison-note">⟦firmware-page.ChangingBetweenFactoryBasesCanResetSettingsAnd⟧</p>
      <p class="form-hint firmware-comparison-note">⟦firmware-page.V0AcceptsDirectUpgradesFromCustomV0Or⟧</p>
      ${scanRows.length ? firmwareComparisonTable("⟦firmware-page.ScannerInstructionsVsFactoryV0⟧", ["Factory v0.1.3.0", "v0.19.4 - SOCDv2", "v0.19.4-non-SOCDv2"], scanRows) +
        '<p class="form-hint firmware-comparison-note">⟦firmware-page.OfflineReplayOfTheSameSensorFramesCounts⟧</p>' : ""}
      ${pairedRows.length ? firmwareComparisonTable("⟦firmware-page.V0ScannerInstructionsFrameReplay⟧", ["Factory v0.1.3.0", "v0.19.4 - SOCDv2", "v0.20.1 - SOCDv2", "v0.20.1 - non-SOCDv2"], pairedRows) +
        '<p class="form-hint firmware-comparison-note">⟦firmware-page.CompareWithinThisTableTheFrameReplayUses⟧</p>' : ""}
      ${firmwareComparisonTable("⟦firmware-page.FactoryVsXinputCustomFirmware⟧", ["Factory v0.1.0.0", "⟦timing.versions16⟧"], factoryComparison)}
      ${firmwareComparisonTable("⟦firmware-page.FeaturesByCustomVersion⟧", labels, features)}
      ${firmwareComparisonTable("⟦firmware-page.UsbTransport⟧", ["⟦firmware-page.FactoryUsb⟧", "⟦firmware-page.ManagedUsb⟧"], usbComparison)}
      ${metrics.length ? `${firmwareComparisonTable("⟦firmware-page.PerformanceVsFactory⟧", ["Factory v0.1.0.0", ...labels], metrics)}
        <p class="form-hint firmware-comparison-note">⟦firmware-page.TheOptimizedSensorRoutinesKeepTheSameInput⟧</p>
        <p class="form-hint firmware-comparison-note">⟦firmware-page.InstructionCountsComeFromOfflineRv32ReplayOf⟧</p>` : ""}
      <p class="form-hint firmware-comparison-note"><strong>⟦firmware-page.V0Nozyslay⟧</strong> ⟦firmware-page.KeepsFactoryFeaturesAndAddsOverlappingRipplesTo⟧</p>
      <p class="form-hint firmware-comparison-note"><strong>⟦firmware-page.V0NzyslMax⟧</strong> ⟦firmware-page.AddsTenAnimatedEffectsToPerLedRgb⟧</p>
    </div>
  </dialog>`;
}
function firmwarePage() {
  const v = firmwareView, p = v.prepared;
  const changelog = Array.isArray(p?.entry.changelog) && p.entry.changelog.length
    ? `<section class="firmware-changelog"><h4>${esc(releaseText(p.entry, "changelogTitle", p.entry.changelogTitle) || "⟦firmware-page.Changelog⟧")}</h4><ul>${p.entry.changelog.map((note, i) => `<li>${esc(releaseText(p.entry, "change" + i, note))}</li>`).join("")}</ul></section>` : "";
  // A display group never changes a candidate's approval or recovery path.
  const candidates = experimentalEntries();
  const options = [
    ["⟦firmware-page.CustomFirmware⟧", [...(v.catalog?.firmwares || []).filter(e => !e.specialized),
      ...candidates.filter(e => e.listingGroup === "custom")]],
    ["⟦firmware-page.SpecializedFirmware⟧", v.catalog?.firmwares.filter(e => e.specialized)],
    ["⟦firmware-page.FactoryFirmware⟧", v.catalog?.factoryReleases],
    ["⟦firmware-page.ExperimentalBuilds⟧", candidates.filter(e => e.listingGroup !== "custom")],
  ].map(([label, entries]) =>
    entries?.length ? `<optgroup label="${label}">${entries.map((entry) => `<option value="${esc(entry.id)}" ${v.selectedId === entry.id ? "selected" : ""}>${esc(entry.name)}</option>`).join("")}</optgroup>` : ""
  ).join("");
  return `<div class="firmware-page">
    <section class="panel firmware-intro"><div><span class="eyebrow">⟦firmware-page.KeyboardFirmware⟧</span><h2>⟦firmware-page.FlashOrRecoverFirmware⟧</h2><p>⟦firmware-page.InstallAListedFirmwareOrRecoverAnAe64⟧</p></div><span class="badge">⟦firmware-page.Ae64ProOnly⟧</span></section>
    ${v.recoveryRequired ? `<section class="panel firmware-recovery" role="alert"><span class="badge experimental">⟦firmware-page.RecoveryMode⟧</span><h2>⟦firmware-page.InstallFirmwareToFinishRecoveringYourKeyboard⟧</h2><p>${esc(v.recoveryMessage || "⟦firmware-page.ChooseAnIntactFirmwareBelowThenReviewAnd⟧")}</p></section>` : ""}
    <div class="page-grid">
      <section class="panel"><div class="panel-head"><div><h2>⟦firmware-page.ChooseFirmware⟧</h2><p>⟦firmware-page.BeforeFlashingClick⟧ <strong>?</strong> ⟦firmware-page.ToCompareFeaturesPerformanceAndCompatibility⟧</p><p>⟦firmware-page.FileIntegrityAndKeyboardCompatibilityAreCheckedBefore⟧</p></div><button class="button ghost firmware-help-button" id="openFirmwareHelp" type="button" aria-label="⟦firmware-page.CompareFirmwareVersionsAndPerformance⟧" aria-haspopup="dialog" data-keyboard-input="allow">?</button></div>
        <p class="form-hint" id="stableFirmwareNote">${STABLE_FIRMWARE_NOTE}</p>
        <label class="field"><span>⟦firmware⟧</span><select id="firmwareSelect" aria-describedby="stableFirmwareNote" data-keyboard-input="allow" ${v.loading || state.firmwareBusy ? "disabled" : ""}><option value="">${v.catalogLoading ? "⟦firmware-page.LoadingFirmwareList⟧" : "⟦firmware-page.ChooseAFirmwareRelease⟧"}</option>${options}</select></label>
        <div class="apply-row"><button class="button ghost" type="button" id="reloadFirmwareCatalog" ${v.loading || state.firmwareBusy ? "disabled" : ""}>⟦firmware-page.RefreshList⟧</button><label class="button ghost firmware-file-label">⟦firmware-page.ChooseLocalFirmware⟧<input id="firmwareFileInput" type="file" accept=".bin,.candidate,application/octet-stream" ${v.loading || state.firmwareBusy ? "disabled" : ""}></label></div>
        <p class="form-hint">⟦firmware-page.ChooseAListedBuildOrLoadAnExact⟧</p>
        <p class="firmware-error" role="alert">${esc(v.catalogError || v.selectionError)}</p>
        ${factory013Caution(p?.entry)}
        ${p ? `<article class="firmware-selection"><div><span class="badge ${isFactoryFirmware(p.entry) ? "ready" : "experimental"}">${isFactoryFirmware(p.entry) ? "⟦firmware-page.FactoryFirmware2⟧" : p.entry.listingGroup === "custom" ? "⟦firmware-page.CustomFirmware2⟧" : p.entry.kind === "development" ? "⟦firmware-page.DevelopmentBuild⟧" : p.entry.specialized ? "⟦firmware-page.SpecializedFirmware2⟧" : "⟦firmware-page.CustomFirmware2⟧"}</span><h3>${esc(p.name)}</h3><p>${esc(releaseText(p.entry, "description", p.entry.description) || "⟦firmware-page.AnApprovedChecksumVerifiedAe64ProImage⟧")}</p></div><dl><div><dt>⟦firmware-page.File⟧</dt><dd>${esc(p.entry.file || p.name)}</dd></div>${p.entry.date ? `<div><dt>⟦firmware-page.Date⟧</dt><dd>${esc(p.entry.date)}</dd></div>` : ""}<div><dt>⟦firmware-page.Size⟧</dt><dd>⟦firmware-page.Kib¦${(p.info.bytes / 1024).toFixed(1)}⟧</dd></div><div><dt>⟦firmware-page.Board⟧</dt><dd>0030000A</dd></div><div><dt>⟦firmware-page.Sha⟧</dt><dd class="firmware-hash">${p.sha256}</dd></div></dl>${changelog}${p.entry.id === "v0.1.0.0-NzySL-Max" && window.AE64Firmware?.sourceKitIncluded !== false ? '<a class="button ghost" href="firmware/custom/AE64-Pro-v0.1.0.0-NzySL-Max-source.zip" download>⟦firmware-page.DownloadSourceAndWindowsBuilderMib⟧</a>' : ""}</article>` : `<div class="empty-state">${v.loading ? "⟦firmware-page.CheckingTheSelectedFirmware⟧" : "⟦firmware-page.ChooseAReleaseToSeeItsDetails⟧"}</div>`}
      </section>
      <section class="panel"><div class="panel-head"><div><h2>⟦firmware-page.FlashTheKeyboard⟧</h2><p>⟦firmware-page.KeepTheKeyboardConnectedUntilWritingValidationAnd⟧</p></div></div>
        <div class="firmware-device"><span class="badge ${state.transport?.connected ? "ready" : ""}">${state.bootloaderConnected ? state.transport?.connected ? "⟦firmware-page.RecoveryMode⟧" : "⟦firmware-page.RecoveryDisconnected⟧" : state.transport?.connected ? "⟦keyboardConnected⟧" : "⟦firmware-page.ConnectAKeyboard⟧"}</span><p>${state.bootloaderConnected ? "⟦firmware-page.ChooseFirmwareToFinishRecoveryNormalKeyboardSettings⟧" : state.hardware.info ? `⟦firmware-page.CurrentFirmware¦${esc(state.hardware.info.firmwareDisplay || state.hardware.info.firmware)}⟧` : "⟦firmware-page.ConnectTheKeyboardYouIntendToUpdateMode⟧"}</p><button class="button ghost" type="button" id="firmwareConnect" ${state.firmwareBusy ? "disabled" : ""}>${state.transport?.connected ? "⟦firmware-page.ChooseAnotherKeyboard⟧" : "⟦reconnectKeyboard⟧"}</button></div>
        ${firmwareHasPendingChanges() && !state.bootloaderConnected ? '<p class="firmware-note">⟦firmware-page.KeyboardEditsAreStillStagedApplyOrRevert⟧ <button class="text-button" data-goto="settings" type="button">⟦firmware-page.ReviewDeviceSettings⟧</button></p>' : ""}
        <button class="button primary firmware-start" type="button" id="reviewFirmware" ${!p || !state.transport?.connected || v.loading || toolOperationBusy() || (firmwareHasPendingChanges() && !state.bootloaderConnected) ? "disabled" : ""}>⟦firmware-page.ReviewAndFlashFirmware⟧</button>
        <div class="firmware-progress" aria-live="polite"><strong id="firmwarePhase"></strong><progress id="firmwareProgress" max="100" value="${v.percent}" aria-label="⟦firmware-page.FirmwareUpdateProgress⟧"></progress><p id="firmwareDetail"></p><button class="button primary hidden" type="button" id="authorizeFirmware">⟦firmware-page.AllowRecoveryKeyboard⟧</button><button class="button ghost hidden" type="button" id="reconnectFirmware">⟦reconnectKeyboard⟧</button></div>
        <p class="form-hint">⟦firmware-page.AFailedValidationLeavesTheKeyboardInBootloader⟧</p>
      </section>
    </div>
    ${!state.bootloaderConnected && state.transport?.connected ? `<section class="panel firmware-migration" data-keyboard-input="allow">
      <h2>⟦firmware-page.ProfileBackupAndConversion⟧</h2>
      <p>⟦firmware-page.BeforeFlashingSaveAllFourProfilesForThe⟧</p>
      <p class="form-hint">⟦firmware-page.SupportsV0V0IncludingSupportedEndgameBuildsAnd⟧</p>
      <div class="apply-row"><button class="button ghost" id="backupFirmwareProfiles" type="button">⟦firmware-page.BackUpFourProfiles⟧</button>
        <button class="button ghost" id="restoreFirmwareProfiles" type="button">⟦firmware-page.ConvertAndRestore⟧</button>
        <input id="firmwareBackupFile" type="file" accept=".json,application/json" hidden></div>
      <p role="status" id="profileMigrationStatus"></p>
    </section>` : ""}
    ${firmwareReviewDialog(p)}
    ${firmwareHelpDialog(v.catalog?.performance, v.catalog?.scannerComparison, v.catalog?.replay20)}
  </div>`;
}
function firmwareProgress(update) {
  if (update.phase && update.phase !== firmwareView.phase) firmwareView.detail = "";
  Object.assign(firmwareView, update);
  const labels = { recovery: "⟦firmware-page.RecoveryModeSelectFirmware⟧", idle: "⟦firmware-page.ReadyWhenYouAre⟧", identity: "⟦firmware-page.CheckingKeyboardIdentity⟧", entering: "⟦firmware-page.EnteringBootloader⟧", awaitingBoot: "⟦firmware-page.WaitingForTheKeyboardBootloader⟧", writing: "⟦firmware-page.WritingFirmware⟧", validating: "⟦firmware-page.ValidatingTheCompleteImage⟧", restarting: "⟦firmware-page.RestartingTheKeyboard⟧", awaitingApp: "⟦firmware-page.WaitingForTheApplication⟧", resettingRecovery: "⟦firmware-page.ResettingAndVerifyingRecoveryThresholds⟧", complete: "⟦firmware-page.FirmwareInstalledAndApplicationReconnected⟧", error: "⟦firmware-page.UpdateStopped⟧" };
  const phase = document.querySelector("#firmwarePhase"), progress = document.querySelector("#firmwareProgress"), detail = document.querySelector("#firmwareDetail"), choose = document.querySelector("#reconnectFirmware");
  if (!phase) return;
  phase.textContent = labels[firmwareView.phase] || firmwareView.phase;
  progress.value = firmwareView.percent;
  detail.textContent = firmwareView.detail || (firmwareView.phase === "writing" ? `⟦firmware-page.Bytes¦${firmwareView.written.toLocaleString()}¦${firmwareView.total.toLocaleString()}¦${firmwareView.percent}⟧` : firmwareView.phase === "complete" ? "⟦firmware-page.ReconnectsAndFileValidationPassedRecalibrateIfThe⟧" : firmwareView.phase === "idle" ? "⟦firmware-page.TheFirmwareUpdateStartsAfterYouConfirmIt⟧" : "⟦firmware-page.KeepUsbConnectedTheKeyboardReconnectsAutomaticallyBetween⟧");
  choose?.classList.toggle("hidden", firmwareView.phase !== "error" || state.firmwareBusy);
  if (choose) choose.disabled = state.firmwareBusy;
  const allow = document.querySelector("#authorizeFirmware"), waiting = firmwareView.waiting,
    handoff = Boolean(waiting && state.firmwareBusy && ["awaitingBoot", "awaitingApp"].includes(firmwareView.phase));
  allow?.classList.toggle("hidden", !handoff);
  if (allow) {
    allow.disabled = !handoff || Boolean(waiting?.selecting || waiting?.manualDevice);
    allow.textContent = waiting?.selecting ? "⟦firmware-page.WaitingForBrowserPermission⟧" : waiting?.manualDevice ? "⟦firmware-page.CheckingSelectedKeyboard⟧" : waiting?.mode === 0 ? "⟦firmware-page.AllowRestartedKeyboard⟧" : "⟦firmware-page.AllowRecoveryKeyboard⟧";
  }
}
async function loadFirmwareCatalog() {
  if (firmwareView.catalogLoading) return;
  firmwareView.catalogLoading = true; firmwareView.catalogError = "";
  try {
    const response = await fetch(new URL("firmware/catalog.json", document.baseURI), { cache: "no-store" });
    if (!response.ok) throw new Error("⟦firmware-page.FirmwareCatalogIsUnavailableBuildTheCatalogThen⟧");
    const catalog = await response.json();
    if (catalog.schema !== 1 || catalog.boardId !== "0030000A" || !Array.isArray(catalog.firmwares)) throw new Error("⟦firmware-page.UnsupportedFirmwareCatalog⟧");
    if (catalog.factoryReleases !== undefined && !Array.isArray(catalog.factoryReleases)) throw new Error("⟦firmware-page.UnsupportedFactoryFirmwareCatalog⟧");
    [...catalog.firmwares, ...(catalog.factoryReleases || [])].forEach((e) => firmwareFileUrl(e.file));
    firmwareView.catalog = catalog;
  } catch (error) { firmwareView.catalogError = error.message; }
  finally { firmwareView.catalogLoading = false; if (isFirmwarePage() && !state.firmwareBusy) render(); }
}
async function selectCatalogFirmware(id) {
  const entry = firmwareCatalogEntries().find((e) => e.id === id);
  firmwareView.selectedId = id;
  firmwareView.prepared = null;
  firmwareView.selectionError = "";
  const generation = ++firmwareView.loadGeneration;
  if (!entry) { firmwareView.loading = false; render(); return; }
  firmwareView.loading = true; render();
  try {
    const response = await fetch(firmwareFileUrl(entry.file), { cache: "no-store" });
    if (!response.ok) throw new Error("⟦firmware-page.SelectedFirmwareFileCouldNotBeLoaded⟧");
    const bytes = await response.arrayBuffer();
    const prepared = entry.kind === "development" ? await window.AE64Firmware.prepareTest(bytes, entry.file) :
      await window.AE64Firmware.prepare(bytes, entry);
    if (entry.kind === "development" && (prepared.sha256 !== entry.sha256 || prepared.entry.id !== entry.id))
      throw new Error("⟦firmware-page.TheDownloadedTestImageDiffersFromTheSelected⟧");
    if (generation === firmwareView.loadGeneration) {
      firmwareView.prepared = prepared;
    }
  } catch (error) { if (generation === firmwareView.loadGeneration) firmwareView.selectionError = error.message; }
  finally { if (generation === firmwareView.loadGeneration) firmwareView.loading = false; if (isFirmwarePage() && !state.firmwareBusy) render(); }
}
async function inspectFirmwareDevice(device) {
  const transport = new AE64HidTransport(device, { allowBootloader: true }); let lease;
  try { await transport.open(); lease = await transport.acquireExclusive(); const info = await window.AE64Firmware.identity(lease); return { transport, info }; }
  catch (error) { await transport.close().catch(() => {}); throw error; }
  finally { if (lease) await lease.release(); }
}
function enterFirmwareRecovery(transport, info) {
  stopPolling(); stopProfilePolling(); disposeGamepadPage(); resetFnLightingCapability();
  clearTimeout(state.timers.autoApply);
  state.transport = transport; state.knownDevice = transport.device; state.bootloaderConnected = true;
  state.hardware.info = { ...info, boardIdHex: "0030000A" };
  if (!isFirmwarePage()) {
    firmwareView.loadGeneration++; firmwareView.loading = false; firmwareView.prepared = null;
    firmwareView.selectedId = ""; firmwareView.selectionError = "";
    state.page = "firmware";
  }
  firmwareView.recoveryRequired = true;
  firmwareView.recoveryMessage = "⟦firmware-page.TheKeyboardIsConnectedInRecoveryModeChoose⟧";
  firmwareProgress({ phase: "recovery", percent: 0, written: 0, total: 0, detail: firmwareView.recoveryMessage });
  openWorkspace(); showToast("⟦firmware-page.RecoveryKeyboardConnectedSelectFirmwareToFinishRecovery⟧");
}
function noteFirmwareRecoveryDisconnect() {
  firmwareView.recoveryRequired = true; state.bootloaderConnected = true;
  if (!isFirmwarePage()) state.page = "firmware";
  firmwareView.recoveryMessage = "⟦firmware-page.TheRecoveryKeyboardDisconnectedReconnectItThenChoose⟧";
  firmwareProgress({ phase: "error", percent: 0, detail: firmwareView.recoveryMessage });
}
async function connectFirmwareDevice() {
  if (toolOperationBusy()) return;
  await connectKeyboard(null, { choose: true });
}
async function authorizeFirmwareHandoff() {
  const waiting = firmwareView.waiting;
  if (!state.firmwareBusy || !waiting || waiting.selecting || waiting.manualDevice) return;
  waiting.selecting = true;
  try {
    // requestDevice must originate in this button's user gesture. The running
    // updater retains the reviewed image and owns all probing and writing.
    const request = navigator.hid.requestDevice({ filters: FIRMWARE_FILTERS });
    firmwareProgress({});
    const devices = await request;
    if (firmwareView.waiting !== waiting) return;
    const device = devices[0];
    if (!device) { firmwareProgress({ detail: "⟦firmware-page.NoKeyboardSelectedAutomaticReconnectionIsStillWaiting⟧" }); return; }
    waiting.manualDevice = device;
    firmwareProgress({ detail: "⟦firmware-page.CheckingTheSelectedKeyboardTheReviewedFirmwareWill⟧" });
  } catch (error) {
    if (firmwareView.waiting === waiting) { firmwareProgress({ detail: `⟦firmware-page.BrowserPermissionWasNotGrantedYourSelectedFirmware¦${error.message}⟧` }); log("Firmware handoff permission unavailable", error.message); }
  } finally {
    waiting.selecting = false;
    if (firmwareView.waiting === waiting) firmwareProgress({});
  }
}
async function detectFirmwareRecovery(device) {
  if (toolOperationBusy() || state.connecting || state.transport?.connected || firmwareView.detecting) return;
  firmwareView.detecting = true; let found;
  let finish; firmwareView.detectionDone = new Promise((resolve) => { finish = resolve; });
  try {
    found = await inspectFirmwareDevice(device);
    if (found.info.boardId === window.AE64Firmware.BOARD && found.info.runMode === 255 && !state.connecting && !state.transport?.connected) {
      enterFirmwareRecovery(found.transport, found.info); found = null;
    }
  } catch (error) { log("Recovery detection unavailable", error.message); }
  finally { if (found) await found.transport.close().catch(() => {}); firmwareView.detecting = false; finish(); }
}
async function reconnectFirmwareDevice(expected) {
  const waiting = { mode: expected.mode, manualDevice: null, selecting: false };
  firmwareView.waiting = waiting;
  const detail = expected.mode === 255 && expected.endgame
    ? "⟦firmware-page.IfTheRecoveryKeyboardHasNoSerialNumber⟧"
    : "⟦firmware-page.WaitingForTheSameKeyboardToReconnectAutomatically⟧";
  firmwareProgress({ phase: expected.mode === 255 ? "awaitingBoot" : "awaitingApp", detail });
  try {
    const reconnect = new window.AE64FirmwareReconnect.Reconnector({
      getDevices: () => navigator.hid.getDevices(), inspect: inspectFirmwareDevice,
      checkIdentity(info, mode, original, explicit) {
        window.AE64Firmware.checkIdentity(info, mode, original, explicit);
        if (expected.endgame && (mode === 0 || info.serial) && original.serial !== info.serial)
          throw new Error("⟦firmware-page.SelectTheKeyboardThatCompletedRecoverySetup⟧");
      },
      manualDevice: () => waiting.manualDevice,
      onManualError: (error, device, identityRejected) => {
        const retry = !identityRejected && window.AE64FirmwareReconnect.eligible(device) && !["NotAllowedError", "SecurityError"].includes(error.name);
        if (!retry && waiting.manualDevice === device) waiting.manualDevice = null;
        firmwareProgress({ detail: retry ? "⟦firmware-page.TheSelectedKeyboardIsStillReconnectingRetryingAutomatically⟧" : `⟦firmware-page.ChooseTheIntendedKeyboardInModeTheReviewed¦${error.message}¦${expected.mode === 255 ? "⟦mode.recovery⟧" : "⟦mode.application⟧"}⟧` });
        log("Firmware handoff selection rejected", error.message);
      },
    });
    const found = await reconnect.wait(expected);
    state.transport = found.transport; state.bootloaderConnected = expected.mode === 255;
    return found;
  } finally { firmwareView.waiting = null; firmwareProgress({}); }
}
async function startFirmwareUpdate(reviewed = firmwareView.prepared) {
  if (toolOperationBusy() || !firmwareView.prepared || !state.transport?.connected || (firmwareHasPendingChanges() && !state.bootloaderConnected)) return;
  if (reviewed !== firmwareView.prepared) return showToast("⟦firmware-page.TheSelectedImageChangedReviewItAgainBefore⟧", true);
  const selected = firmwareView.prepared, transport = state.transport;
  state.firmwareBusy = true; stopPolling(); stopProfilePolling(); clearTimeout(state.timers.autoApply); disposeGamepadPage();
  document.querySelectorAll(".firmware-page button,.firmware-page input,.firmware-page select").forEach((n) => { n.disabled = true; });
  renderStatus();
  try {
    firmwareView.updater = new window.AE64Firmware.Updater({ reconnect: reconnectFirmwareDevice, progress: firmwareProgress });
    const result = await firmwareView.updater.run(selected, transport);
    state.firmwareBusy = false; state.bootloaderConnected = false;
    await result.transport.close(); state.transport = null;
    const connectedAgain = await connectKeyboard(result.transport.device, { silent: true });
    if (!connectedAgain) throw new Error("⟦firmware-page.FirmwareValidatedAndRestartedButLoadingItsSettings⟧");
    firmwareView.recoveryRequired = false; firmwareView.recoveryMessage = "";
    showToast(result.recoveryReset ? "⟦firmware-page.FirmwareUpdatedSetUpEscSpaceRecoveryIn⟧" :
      selected.entry.appVersion === "0.1.3.0" ? "⟦firmware-page.FirmwareUpdatedUseConvertAndRestoreBelowThen⟧" :
      "⟦firmware-page.FirmwareUpdatedRecalibrateIfRequested⟧");
  } catch (error) {
    state.firmwareBusy = false; if (!state.transport?.connected) state.transport = null;
    if (state.bootloaderConnected || error.mode === 255 || error.firmwareStage?.wrote && !error.firmwareStage.validated) { firmwareView.recoveryRequired = true; state.bootloaderConnected = true; }
    firmwareView.recoveryMessage = "⟦firmware-page.ReconnectTheKeyboardIfNeededThenChooseFirmware⟧";
    firmwareProgress({ phase: "error", detail: error.message }); log("Firmware update stopped", error.message); showToast(error.message, true);
  } finally {
    state.firmwareBusy = false; firmwareView.waiting = null; firmwareView.updater = null;
    if (isFirmwarePage()) render(); else renderStatus();
  }
}
function bindFirmwarePage() {
  document.querySelector("#backupFirmwareProfiles")?.addEventListener("click", () => backupFirmwareProfiles());
  const backupFile = document.querySelector("#firmwareBackupFile");
  document.querySelector("#restoreFirmwareProfiles")?.addEventListener("click", () => backupFile?.click());
  backupFile?.addEventListener("change", () => {
    const file = backupFile.files?.[0];
    backupFile.value = "";
    reviewFirmwareBackup(file);
  });
  document.querySelector("#openFirmwareHelp")?.addEventListener("click", () => document.querySelector("#firmwareHelpDialog").showModal());
  document.querySelector("#firmwareSelect")?.addEventListener("change", (e) => selectCatalogFirmware(e.target.value));
  document.querySelector("#reloadFirmwareCatalog")?.addEventListener("click", () => { firmwareView.catalog = null; loadFirmwareCatalog(); });
  document.querySelector("#firmwareConnect")?.addEventListener("click", connectFirmwareDevice);
  document.querySelector("#reconnectFirmware")?.addEventListener("click", connectFirmwareDevice);
  document.querySelector("#authorizeFirmware")?.addEventListener("click", authorizeFirmwareHandoff);
  document.querySelector("#firmwareFileInput")?.addEventListener("change", async (event) => {
    const [file] = event.target.files; if (!file || state.firmwareBusy) return;
    const filename = file.name.toLowerCase(), manualTest = filename.endsWith(".candidate");
    if (!manualTest && !filename.endsWith(".bin")) return showToast("⟦firmware-page.ChooseABinOrCandidateFirmwareFile⟧", true);
    const generation = ++firmwareView.loadGeneration; firmwareView.prepared = null; firmwareView.selectedId = "local"; firmwareView.loading = true; firmwareView.selectionError = ""; render();
    try {
      const bytes = await file.arrayBuffer();
      const prepared = await window.AE64Firmware.prepareLocalBin(bytes, file.name);
      const listed = firmwareCatalogEntries().find((entry) => entry.sha256 === prepared.sha256);
      if (!manualTest && !listed && !isFactoryFirmware(prepared.entry))
        throw new Error("⟦firmware-page.ChooseAListedCustomBuildOrAnApproved⟧");
      if (listed) {
        prepared.name = listed.name;
        prepared.entry = { ...prepared.entry, ...listed };
      }
      if (generation === firmwareView.loadGeneration) {
        firmwareView.prepared = prepared;
        firmwareView.selectedId = listed?.id || "local";
      }
    } catch (error) { if (generation === firmwareView.loadGeneration) firmwareView.selectionError = error.message; }
    finally { if (generation === firmwareView.loadGeneration) firmwareView.loading = false; if (isFirmwarePage()) render(); }
  });
  const dialog = document.querySelector("#firmwareReviewDialog"), reviewedImage = firmwareView.prepared;
  if (dialog && reviewedImage) {
    const start = document.querySelector("#startFirmwareUpdate");
    const review = document.querySelector("#reviewFirmware");
    const upgradeAdvice = needsRecovery(reviewedImage.entry)
      ? document.querySelector("#firmwareUpgradeAdvice") : null;
    const normalLabel = start.textContent;
    let reviewedTransport, blocked = needsRecovery(reviewedImage.entry);
    document.querySelector("#backupBeforeFlash")?.addEventListener("click", () => {
      if (!dialog.open || reviewedTransport !== state.transport || reviewedImage !== firmwareView.prepared) return;
      dialog.close();
      backupFirmwareProfiles();
    });
    const acknowledgment = isFactoryFirmware(reviewedImage.entry) ? null : document.querySelector("#firmwareRiskAcknowledgment");
    review?.addEventListener("click", async () => {
      if (dialog.open || toolOperationBusy() || !state.transport?.connected) return;
      const transport = state.transport;
      if (needsRecovery(reviewedImage.entry)) {
        review.disabled = true;
        let issue = "";
        try {
          if (state.bootloaderConnected) throw new Error("⟦firmware-page.ReconnectTheRunningKeyboardTheBootloaderCannotConfirm⟧");
          const info = await window.AE64Firmware.identity({ request: transport.raw.bind(transport) });
          await window.AE64Firmware.verifyUpgrade(transport, info, reviewedImage.entry);
        } catch (error) { issue = error.message || "⟦firmware-page.RecoveryVerificationFailed⟧"; }
        if (dialog.isConnected) review.disabled = false;
        if (!dialog.isConnected || state.transport !== transport || !transport.connected || reviewedImage !== firmwareView.prepared ||
            toolOperationBusy() || (firmwareHasPendingChanges() && !state.bootloaderConnected)) return;
        blocked = Boolean(issue);
        if (upgradeAdvice) {
          upgradeAdvice.classList.toggle("hidden", !blocked);
          document.querySelector("#firmwareQualificationError").textContent = issue;
        }
        start.textContent = blocked ? "⟦firmware-page.RecoveryVerificationRequired⟧" : normalLabel;
        if (acknowledgment) acknowledgment.disabled = blocked;
      }
      reviewedTransport = transport;
      if (acknowledgment) { acknowledgment.checked = false; start.disabled = true; }
      dialog.showModal();
    });
    document.querySelector("#selectSafeModeFirmware")?.addEventListener("click", () => {
      const preparation = firmwareCatalogEntries().find((entry) => entry.customFirmware === SAFE_MODE_PREPARATION_VERSION);
      if (preparation) { dialog.close(); selectCatalogFirmware(preparation.id); }
    });
    document.querySelector("#cancelFirmwareReview")?.addEventListener("click", () => dialog.close());
    acknowledgment?.addEventListener("change", () => { start.disabled = blocked || !acknowledgment.checked; });
    start.addEventListener("click", () => {
      if (blocked || !dialog.open || (acknowledgment && !acknowledgment.checked)) return;
      dialog.close();
      if (reviewedTransport !== state.transport) return showToast("⟦firmware-page.TheConnectedKeyboardChangedReviewTheFirmwareAgain⟧", true);
      startFirmwareUpdate(reviewedImage);
    });
  }
  firmwareProgress({});
  if (!firmwareView.catalog && !firmwareView.catalogLoading && !firmwareView.catalogError) loadFirmwareCatalog();
  else if (!firmwareView.prepared && !firmwareView.loading && !firmwareView.selectionError &&
           firmwareCatalogEntries().some((entry) => entry.id === firmwareView.selectedId)) {
    selectCatalogFirmware(firmwareView.selectedId);
  }
}
