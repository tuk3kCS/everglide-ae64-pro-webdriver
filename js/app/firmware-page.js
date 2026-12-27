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
const STABLE_FIRMWARE_NOTE = "The current stable release is v0.16. The v0.16.1 release is archived.";
const needsRecovery = (entry) => Boolean(window.AE64Firmware?.requiresRecovery?.(entry));
const experimentalEntries = () => window.AE64Firmware?.testFirmwares?.().filter(
  entry => window.AE64Firmware.experimentalBuilds.includes(entry)
) || [];
const firmwareCatalogEntries = () => [...(firmwareView.catalog?.firmwares || []), ...(firmwareView.catalog?.factoryReleases || []), ...experimentalEntries()];
function firmwareFileUrl(file) {
  if (typeof file !== "string" || (!file.toLowerCase().endsWith(".bin") && file !== window.AE64Firmware.endgame194?.file && !experimentalEntries().some(entry=>entry.file===file)) || file.split(/[\\/]/).some((part) => !part || part === "." || part === "..") || /[:?#]/.test(file)) throw new Error("The catalog contains an invalid firmware path.");
  return new URL("firmware/" + file.split("/").map(encodeURIComponent).join("/"), document.baseURI).href;
}
function factory013Caution(entry) {
  if (!entry || !isFactoryFirmware(entry) || entry.appVersion !== "0.1.3.0") return "";
  return `<section class="firmware-review-caution" data-factory-013-caution role="note">
    <span class="firmware-review-icon" aria-hidden="true">!</span>
    <div><h3>Factory v0.1.3.0 can leave keys stuck or release them early</h3>
      <p>In offline tests, changing a held key’s assignment could leave its old action active. Two keys mapped to the same action could also release each other. Release all keys before remapping and test shared assignments afterward.</p>
    </div>
  </section>`;
}
function firmwareReviewDialog(prepared) {
  if (!prepared) return "";
  const { entry, name } = prepared, file = entry.file || name;
  const factory = isFactoryFirmware(entry);
  const test = entry.kind === "development";
  const testVersion = esc(entry.releaseName);
  const kind = factory ? "Factory firmware" : test ? "Development firmware" : entry.specialized ? "Specialized firmware" : "Custom firmware";
  return `<dialog class="app-dialog firmware-review-dialog" id="firmwareReviewDialog" aria-labelledby="firmwareReviewTitle" aria-describedby="firmwareReviewDescription" data-keyboard-input="allow">
    <div class="firmware-review-content">
      <header class="firmware-review-header">
        <span class="badge ${factory ? "ready" : "experimental"}">${kind}</span>
        <h2 id="firmwareReviewTitle">Flash this firmware?</h2>
        <p id="firmwareReviewDescription">The selected image will be written to the connected AE64 Pro. The keyboard will restart during the update.</p>
      </header>
      <dl class="firmware-review-image">
        <div><dt>Selected firmware</dt><dd>${esc(name)}</dd></div>
        ${file !== name ? `<div><dt>File</dt><dd class="firmware-review-file">${esc(file)}</dd></div>` : ""}
      </dl>
      ${entry.appVersion === "0.1.3.0" || state.hardware.info?.firmware === "0.1.3.0" ? `<div class="firmware-review-caution"><div>
        <strong>Back up your profiles first.</strong> Switching firmware bases can reset keymaps, lighting and calibration.
        ${state.bootloaderConnected ? "Recovery mode cannot read profiles. Use a previously saved backup after reconnecting." :
          '<p>Save all four profiles for this OS layout. After flashing, reconnect and choose Convert and restore. Recalibrate separately.</p><button class="button ghost" id="backupBeforeFlash" type="button">Back up four profiles</button>'}
      </div></div>` : ""}
      ${entry.customFirmware === SAFE_MODE_PREPARATION_VERSION ? `<p class="firmware-review-caution"><strong>Recovery setup will be cleared.</strong> Every installation resets both Esc + Space thresholds and both boot checks. Keep the keyboard connected until the reset is verified.</p>` : ""}
      ${needsRecovery(entry) ? `<section id="firmwareUpgradeAdvice" class="firmware-review-caution hidden" aria-labelledby="firmwareUpgradeTitle">
        <span class="firmware-review-icon" aria-hidden="true">!</span>
        <div><h3 id="firmwareUpgradeTitle">Upgrade requirements</h3>
        <p id="firmwareQualificationError">Connect the keyboard in application mode to check the installed firmware.</p>
        ${firmwareCatalogEntries().some((e) => e.customFirmware === SAFE_MODE_PREPARATION_VERSION) ? '<div class="apply-row"><button class="button ghost" id="selectSafeModeFirmware" type="button">Choose v0.16.2</button></div>' : '<p>Reload the firmware list to select v0.16.2.</p>'}</div>
      </section>` : ""}
      ${factory013Caution(entry)}
      ${factory ? "" : `<section class="firmware-review-caution" aria-labelledby="firmwareReviewRisk">
        <span class="firmware-review-icon" aria-hidden="true">!</span>
        <div>
          <h3 id="firmwareReviewRisk">${test ? `Hardware test for ${testVersion}` : "Experimental firmware can stop the keyboard from working"}</h3>
          <p>${test ? "If this build fails to start or connect over USB, recovery and rollback may be unavailable. " : ""}Recovery may require reflashing a factory image. If the bootloader is unavailable, USB recovery may fail.</p>
        </div>
      </section>`}
      <div class="firmware-review-preparation">
        <h3>Before flashing</h3>
        <ul>
          ${factory ? "" : "<li>Export your settings and keep a factory firmware image handy.</li>"}
          ${["0.19.4.0","0.19.4.1"].includes(entry.customFirmware) ? "<li>Direct upgrades skip both recovery tests. The installed version alone cannot confirm that Esc + Space works.</li>" : ""}
              ${needsRecovery(entry) ? "<li>Safe Mode needs the application to run. Esc + Space cannot guarantee recovery if startup stalls before key detection.</li><li>Disconnect other AE64 Pro keyboards. A blank bootloader serial prevents a device match. Use Allow recovery keyboard to select the intended physical keyboard. The driver checks the original serial again after restart.</li>" : ""}
          <li>Keep the USB cable connected until the update finishes.</li>
          <li>Close other keyboard-driver tabs and mapping apps.</li>
        </ul>
      </div>
      ${factory ? "" : `<label class="firmware-review-ack">
        <input type="checkbox" id="firmwareRiskAcknowledgment">
        <span>I understand the risk and want to flash this image.</span>
      </label>`}
      <div class="dialog-actions">
        <button class="button ghost" type="button" id="cancelFirmwareReview" autofocus>Cancel</button>
        <button class="button ${factory ? "primary" : "firmware-risk-action"}" type="button" id="startFirmwareUpdate" ${factory ? "" : "disabled"}>${factory ? "Flash factory firmware" : test ? `Flash ${testVersion} test firmware` : "Flash custom firmware"}</button>
      </div>
    </div>
  </dialog>`;
}
function firmwareComparisonTable(title, versions, rows) {
  return `<div class="firmware-comparison-scroll" role="region" aria-label="${esc(title)}" tabindex="0">
    <table class="firmware-comparison-table">
      <caption>${esc(title)}</caption>
      <thead><tr><th scope="col">Item</th>${versions.map((version) => `<th scope="col">${esc(version)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(([label, ...cells]) => `<tr><th scope="row">${esc(label)}</th>${cells.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`).join("")}</tbody>
    </table>
  </div>`;
}
function firmwareHelpDialog(performance, scanner, replay20) {
  const current = [
    ["Continuous Rapid Trigger", "Yes", "Yes", "Yes"],
    ["Three-key SOCD", "No", "Four rules", "Four rules"],
    ["Hold W through Fn + F1", "W can drop", "W stays down", "W stays down"],
    ["Xbox / XInput", "No", "No", "Yes"],
    ["USB transport", "Factory", "Factory", "Selectable"],
    ["Custom Fn lighting", "No", "No", "Fn1–Fn3"],
    ["Per LED RGB", "No", "No", "60 / 75 / 90 / 120 Hz per side"],
    ["Onboard mouse speed", "Fixed", "Fixed", "Adjustable"],
    ["Physical key snapshots and stage timing", "No", "No", "Yes"],
    ["Verify Esc + Space on this build", "No", "No", "Yes"],
    ["Explicit physical owner on ordinary inputs", "No", "No", "Yes"],
  ];
  const versions = ["0.16", "0.16.2"], labels = versions.map((version) => `v${version}`);
  const factoryComparison = [
    ["Keyboard tuning", "Per-key actuation, Rapid Trigger, deadzones, and Hall calibration", "Same tuning controls"],
    ["Remap and advanced keys", "Four keymap layers per profile, native advanced actions, and macros", "Same editors, with improved held-key continuity across Fn layer changes"],
    ["Mouse mode", "Fixed cursor speed", "Adjust cursor speed in Remap from 50 to 3,000 counts/s and save it on the keyboard with v0.16.2. v0.16 uses fixed speed."],
    ["Xbox / XInput controller", "No native controller interface", "Native Xbox output on Windows, per-key assignments, four-point analog curves, and an Xbox USB switch"],
    ["Fn-layer lighting", "Factory Fn colors", "Independent per-key colors for Fn1–Fn3 on each onboard profile"],
    ["Main per-key lighting", "Per-key colors shared across onboard profiles", "Independent per-key colors for each onboard profile"],
    ["Profile Cycle key action", "Unavailable", "Assign a key to cycle through onboard profiles"],
  ];
  const features = [
    ["ADC filtering and Profile Cycle", "Included", "Included"],
    ["USB transport", "Factory", "Factory"],
    ["Esc + Space recovery", "Unavailable", "Configure and verify"],
    ["Live Esc and Space readings", "Unavailable", "Included"],
    ["Onboard mouse speed", "Fixed", "Adjustable"],
  ];
  const usbComparison = [
    ["When active", "Always on factory firmware, v0.16 and v0.16.2. Also available on Endgame builds.", "Only on Endgame after selecting Managed USB, verifying recovery and starting with both keys released."],
    ["Key reports", "Takes the next report out of the queue before USB confirms the transfer.", "Tracks each report until the USB controller confirms a complete, error-free transfer."],
    ["Stalled transfers", "Can mark a USB endpoint ready again after a timeout without confirming that the previous transfer stopped.", "Waits for the endpoint to stop before reusing its buffer, then sends the current key state."],
    ["Mouse and media keys", "Share a USB endpoint with full rollover (NKRO) key reports.", "Tracks transfers on that shared endpoint. After an error, restores button state and avoids repeating uncertain mouse movement."],
    ["Safe Mode", "Already uses the factory USB path.", "Hold Esc + Space while reconnecting to use factory USB for that session. Unclear startup readings also select factory USB."],
  ];
  const baseline = "0.1.0.0", measuredVersions = [baseline, ...versions];
  const measurements = [
    ["ADC filter, stable IRQ", "adcStableInstructions"],
    ["ADC filter, countdown IRQ", "adcCountdownInstructions"],
    ["ADC sensor lookup, median", "adcLookupInstructions"],
    ["Calibrated Hall travel math, median", "travelMathInstructions"],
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
        ["Firmware image", ...measuredVersions.map((version) => `${(performance[version].imageBytes / 1024).toFixed(1)} KiB`)],
      ]
    : [];
  const paired = ["0.1.3.0", "0.19.4", "0.20", "0.20-non-SOCDv2"];
  const pairedRows = paired.every(v => replay20?.[v]) ? [
    ...[["Idle scan", "idleScan"], ["First scan with key movement", "movingScan"], ["25 scans", "total"]].map(([label, field]) =>
      [label, ...paired.map(v => formatCount(replay20[v][field], replay20["0.1.3.0"][field]))]),
    ["Firmware image", ...paired.map(v => (replay20[v].imageBytes / 1024).toFixed(1) + " KiB")],
  ] : [];
  const recent = ["0.1.3.0", "0.19.4", "0.19.4-non-SOCDv2"];
  const scanRows = recent.every(v => scanner?.[v]) ? [
    ...[["Idle scan", "idleScan"], ["First scan with key movement", "movingScan"]].map(([label, field]) =>
      [label, ...recent.map(v => formatCount(scanner[v][field], scanner["0.1.3.0"][field]))]),
    ["Firmware image", ...recent.map(v => (scanner[v].imageBytes / 1024).toFixed(1) + " KiB")],
  ] : [];
  return `<dialog class="app-dialog firmware-review-dialog firmware-help-dialog" id="firmwareHelpDialog" aria-labelledby="firmwareHelpTitle" data-keyboard-input="allow">
    <div class="firmware-review-content">
      <header class="firmware-review-header"><h2 id="firmwareHelpTitle">Compare firmware</h2>
        <form method="dialog"><button class="button ghost small" autofocus>Close</button></form>
      </header>
      ${firmwareComparisonTable("Factory and Endgame builds", ["Factory v0.1.0.0", "Factory v0.1.3.0", "v0.19.4 - SOCDv2", "v0.19.4-non-SOCDv2", "v0.20 - SOCDv2", "v0.20 - non-SOCDv2"], [
        ...current.map(row => row[0] === "Three-key SOCD" ? [...row, "No", "Up to 21 groups", "No"] : [...row, row[3], row[3], row[3]]),
        ["Keep effect on Fn", "No", "No", "No", "No", "Yes", "Yes"],
        ["Keep lights on when PC is off", "No", "No", "No", "No", "Powered USB port", "Powered USB port"],
      ])}
      <p class="form-hint firmware-comparison-note">Both v0.20 builds use factory v0.1.3.0 as their base. Choose SOCDv2 for three-key groups. Remove those groups before switching to a two-key build. Both v0.20 images have only been tested offline.</p>
      <p class="form-hint firmware-comparison-note">Open RGB Settings → More settings for Fn and shutdown lighting. The USB port must stay powered. USB suspend turns off the lights.</p>
      <p class="form-hint firmware-comparison-note">Changing between factory bases can reset settings and calibration. Export profiles first. Remapped two-key SOCD actions can stick across Fn changes on factory v0.1.3.0.</p>
      <p class="form-hint firmware-comparison-note">v0.19.4 accepts direct upgrades from custom v0.16.2 or newer. Both v0.20 builds require a saved USB preference and verified Esc + Space startup tests in Diagnostics. Complete setup on profile 1 before flashing.</p>
      ${scanRows.length ? firmwareComparisonTable("Scanner instructions vs. factory v0.1.3.0", ["Factory v0.1.3.0", "v0.19.4 - SOCDv2", "v0.19.4-non-SOCDv2"], scanRows) +
        '<p class="form-hint firmware-comparison-note">Offline replay of the same 32 sensor frames. Counts cover one idle scan and the first scan after a key starts moving. They do not measure USB latency or physical scan rate.</p>' : ""}
      ${pairedRows.length ? firmwareComparisonTable("v0.20 scanner instructions · 25-frame replay", ["Factory v0.1.3.0", "v0.19.4 - SOCDv2", "v0.20 - SOCDv2", "v0.20 - non-SOCDv2"], pairedRows) +
        '<p class="form-hint firmware-comparison-note">Compare within this table. The 25-frame replay uses one moving key in standard mode with no RGB or controller service. It measures instructions, not physical scan rate or USB polling rate.</p>' : ""}
      ${firmwareComparisonTable("Factory vs. XInput custom firmware", ["Factory v0.1.0.0", "v0.16 and v0.16.2"], factoryComparison)}
      ${firmwareComparisonTable("Features by custom version", labels, features)}
      ${firmwareComparisonTable("USB transport", ["Factory USB", "Managed USB"], usbComparison)}
      ${metrics.length ? `${firmwareComparisonTable("Performance vs. factory", ["Factory v0.1.0.0", ...labels], metrics)}
        <p class="form-hint firmware-comparison-note">The optimized sensor routines keep the same input logic and use fewer instructions to get the same results. That can shorten execution time and leave more time for other keyboard tasks.</p>
        <p class="form-hint firmware-comparison-note">Instruction counts come from offline RV32 replay of the exact images. Percentages here compare with factory v0.1.0.0. Scan rate and input latency require hardware measurements.</p>` : ""}
      <p class="form-hint firmware-comparison-note"><strong>v0.1.0.0-NozySlay</strong> keeps factory features and adds overlapping ripples to the Main L20 lighting effect.</p>
      <p class="form-hint firmware-comparison-note"><strong>v0.1.0.0-NzySL-Max</strong> adds ten animated effects to Per LED RGB. Profiles saved with Max need Max for split lighting.</p>
    </div>
  </dialog>`;
}
function firmwarePage() {
  const v = firmwareView, p = v.prepared;
  const changelog = Array.isArray(p?.entry.changelog) && p.entry.changelog.length
    ? `<section class="firmware-changelog"><h4>${esc(p.entry.changelogTitle || "Changelog")}</h4><ul>${p.entry.changelog.map((note) => `<li>${esc(note)}</li>`).join("")}</ul></section>` : "";
  // A display group never changes a candidate's approval or recovery path.
  const candidates = experimentalEntries();
  const options = [
    ["Custom firmware", [...(v.catalog?.firmwares || []).filter(e => !e.specialized),
      ...candidates.filter(e => e.listingGroup === "custom")]],
    ["Specialized firmware", v.catalog?.firmwares.filter(e => e.specialized)],
    ["Factory firmware", v.catalog?.factoryReleases],
    ["Experimental builds", candidates.filter(e => e.listingGroup !== "custom")],
  ].map(([label, entries]) =>
    entries?.length ? `<optgroup label="${label}">${entries.map((entry) => `<option value="${esc(entry.id)}" ${v.selectedId === entry.id ? "selected" : ""}>${esc(entry.name)}</option>`).join("")}</optgroup>` : ""
  ).join("");
  return `<div class="firmware-page">
    <section class="panel firmware-intro"><div><span class="eyebrow">KEYBOARD FIRMWARE</span><h2>Flash or recover firmware</h2><p>Install a listed firmware or recover an AE64 Pro already in recovery mode.</p></div><span class="badge">AE64 PRO ONLY</span></section>
    ${v.recoveryRequired ? `<section class="panel firmware-recovery" role="alert"><span class="badge experimental">RECOVERY MODE</span><h2>Install firmware to finish recovering your keyboard</h2><p>${esc(v.recoveryMessage || "Choose an intact firmware below, then review and start the update.")}</p></section>` : ""}
    <div class="page-grid">
      <section class="panel"><div class="panel-head"><div><h2>1. Choose firmware</h2><p>Before flashing, click <strong>?</strong> to compare features, performance and compatibility.</p><p>File integrity and keyboard compatibility are checked before writing.</p></div><button class="button ghost firmware-help-button" id="openFirmwareHelp" type="button" aria-label="Compare firmware versions and performance" aria-haspopup="dialog" data-keyboard-input="allow">?</button></div>
        <p class="form-hint" id="stableFirmwareNote">${STABLE_FIRMWARE_NOTE}</p>
        <label class="field"><span>Firmware</span><select id="firmwareSelect" aria-describedby="stableFirmwareNote" data-keyboard-input="allow" ${v.loading || state.firmwareBusy ? "disabled" : ""}><option value="">${v.catalogLoading ? "Loading firmware list…" : "Choose a firmware release"}</option>${options}</select></label>
        <div class="apply-row"><button class="button ghost" type="button" id="reloadFirmwareCatalog" ${v.loading || state.firmwareBusy ? "disabled" : ""}>Refresh list</button><label class="button ghost firmware-file-label">Choose local firmware<input id="firmwareFileInput" type="file" accept=".bin,.candidate,application/octet-stream" ${v.loading || state.firmwareBusy ? "disabled" : ""}></label></div>
        <p class="form-hint">Choose a listed build or load an exact local copy.</p>
        <p class="firmware-error" role="alert">${esc(v.catalogError || v.selectionError)}</p>
        ${factory013Caution(p?.entry)}
        ${p ? `<article class="firmware-selection"><div><span class="badge ${isFactoryFirmware(p.entry) ? "ready" : "experimental"}">${isFactoryFirmware(p.entry) ? "FACTORY FIRMWARE" : p.entry.listingGroup === "custom" ? "CUSTOM FIRMWARE" : p.entry.kind === "development" ? "DEVELOPMENT BUILD" : p.entry.specialized ? "SPECIALIZED FIRMWARE" : "CUSTOM FIRMWARE"}</span><h3>${esc(p.name)}</h3><p>${esc(p.entry.description || "An approved, checksum-verified AE64 Pro image.")}</p></div><dl><div><dt>File</dt><dd>${esc(p.entry.file || p.name)}</dd></div>${p.entry.date ? `<div><dt>Date</dt><dd>${esc(p.entry.date)}</dd></div>` : ""}<div><dt>Size</dt><dd>${(p.info.bytes / 1024).toFixed(1)} KiB</dd></div><div><dt>Board</dt><dd>0030000A</dd></div><div><dt>SHA-256</dt><dd class="firmware-hash">${p.sha256}</dd></div></dl>${changelog}${p.entry.id === "v0.1.0.0-NzySL-Max" && window.AE64Firmware?.sourceKitIncluded !== false ? '<a class="button ghost" href="firmware/custom/AE64-Pro-v0.1.0.0-NzySL-Max-source.zip" download>Download source and Windows builder (40.2 MiB)</a>' : ""}</article>` : `<div class="empty-state">${v.loading ? "Checking the selected firmware…" : "Choose a release to see its details."}</div>`}
      </section>
      <section class="panel"><div class="panel-head"><div><h2>2. Flash the keyboard</h2><p>Keep the keyboard connected until writing, validation and restart finish.</p></div></div>
        <div class="firmware-device"><span class="badge ${state.transport?.connected ? "ready" : ""}">${state.bootloaderConnected ? state.transport?.connected ? "RECOVERY MODE" : "RECOVERY · DISCONNECTED" : state.transport?.connected ? "KEYBOARD CONNECTED" : "CONNECT A KEYBOARD"}</span><p>${state.bootloaderConnected ? "Choose firmware to finish recovery. Normal keyboard settings are unavailable in recovery mode." : state.hardware.info ? `Current firmware: ${esc(state.hardware.info.firmwareDisplay || state.hardware.info.firmware)}` : "Connect the keyboard you intend to update. Mode changes reconnect automatically."}</p><button class="button ghost" type="button" id="firmwareConnect" ${state.firmwareBusy ? "disabled" : ""}>${state.transport?.connected ? "Choose another keyboard" : "Reconnect keyboard"}</button></div>
        ${firmwareHasPendingChanges() && !state.bootloaderConnected ? '<p class="firmware-note">Keyboard edits are still staged. Apply or revert them before flashing. <button class="text-button" data-goto="settings" type="button">Review device settings →</button></p>' : ""}
        <button class="button primary firmware-start" type="button" id="reviewFirmware" ${!p || !state.transport?.connected || v.loading || toolOperationBusy() || (firmwareHasPendingChanges() && !state.bootloaderConnected) ? "disabled" : ""}>Review and flash firmware →</button>
        <div class="firmware-progress" aria-live="polite"><strong id="firmwarePhase"></strong><progress id="firmwareProgress" max="100" value="${v.percent}" aria-label="Firmware update progress"></progress><p id="firmwareDetail"></p><button class="button primary hidden" type="button" id="authorizeFirmware">Allow recovery keyboard</button><button class="button ghost hidden" type="button" id="reconnectFirmware">Reconnect keyboard</button></div>
        <p class="form-hint">A failed validation leaves the keyboard in bootloader mode. Select an intact image and start a fresh update. USB recovery is not guaranteed if the bootloader is unavailable.</p>
      </section>
    </div>
    ${!state.bootloaderConnected && state.transport?.connected ? `<section class="panel firmware-migration" data-keyboard-input="allow">
      <h2>Profile backup and conversion</h2>
      <p>Before flashing, save all four profiles for the active Windows or macOS layout. After reconnecting, select that backup or one exported profile to review the conversion.</p>
      <p class="form-hint">Supports v0.1.0.0 → v0.1.3.0, including supported Endgame builds, and transfers on the same base. Device-wide settings are saved for reference. Calibration and recovery checks stay separate.</p>
      <div class="apply-row"><button class="button ghost" id="backupFirmwareProfiles" type="button">Back up four profiles</button>
        <button class="button ghost" id="restoreFirmwareProfiles" type="button">Convert and restore</button>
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
  const labels = { recovery: "Recovery mode — select firmware", idle: "Ready when you are", identity: "Checking keyboard identity", entering: "Entering bootloader", awaitingBoot: "Waiting for the keyboard bootloader", writing: "Writing firmware", validating: "Validating the complete image", restarting: "Restarting the keyboard", awaitingApp: "Waiting for the application", resettingRecovery: "Resetting and verifying recovery thresholds", complete: "Firmware installed and application reconnected", error: "Update stopped" };
  const phase = document.querySelector("#firmwarePhase"), progress = document.querySelector("#firmwareProgress"), detail = document.querySelector("#firmwareDetail"), choose = document.querySelector("#reconnectFirmware");
  if (!phase) return;
  phase.textContent = labels[firmwareView.phase] || firmwareView.phase;
  progress.value = firmwareView.percent;
  detail.textContent = firmwareView.detail || (firmwareView.phase === "writing" ? `${firmwareView.written.toLocaleString()} / ${firmwareView.total.toLocaleString()} bytes · ${firmwareView.percent}%` : firmwareView.phase === "complete" ? "Reconnects and file validation passed. Recalibrate if the keyboard requests it." : firmwareView.phase === "idle" ? "The firmware update starts after you confirm it." : "Keep USB connected. The keyboard reconnects automatically between modes.");
  choose?.classList.toggle("hidden", firmwareView.phase !== "error" || state.firmwareBusy);
  if (choose) choose.disabled = state.firmwareBusy;
  const allow = document.querySelector("#authorizeFirmware"), waiting = firmwareView.waiting,
    handoff = Boolean(waiting && state.firmwareBusy && ["awaitingBoot", "awaitingApp"].includes(firmwareView.phase));
  allow?.classList.toggle("hidden", !handoff);
  if (allow) {
    allow.disabled = !handoff || Boolean(waiting?.selecting || waiting?.manualDevice);
    allow.textContent = waiting?.selecting ? "Waiting for browser permission…" : waiting?.manualDevice ? "Checking selected keyboard…" : waiting?.mode === 0 ? "Allow restarted keyboard" : "Allow recovery keyboard";
  }
}
async function loadFirmwareCatalog() {
  if (firmwareView.catalogLoading) return;
  firmwareView.catalogLoading = true; firmwareView.catalogError = "";
  try {
    const response = await fetch(new URL("firmware/catalog.json", document.baseURI), { cache: "no-store" });
    if (!response.ok) throw new Error("Firmware catalog is unavailable. Build the catalog, then refresh the list.");
    const catalog = await response.json();
    if (catalog.schema !== 1 || catalog.boardId !== "0030000A" || !Array.isArray(catalog.firmwares)) throw new Error("Unsupported firmware catalog.");
    if (catalog.factoryReleases !== undefined && !Array.isArray(catalog.factoryReleases)) throw new Error("Unsupported factory firmware catalog.");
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
    if (!response.ok) throw new Error("Selected firmware file could not be loaded.");
    const bytes = await response.arrayBuffer();
    const prepared = entry.kind === "development" ? await window.AE64Firmware.prepareTest(bytes, entry.file) :
      await window.AE64Firmware.prepare(bytes, entry);
    if (entry.kind === "development" && (prepared.sha256 !== entry.sha256 || prepared.entry.id !== entry.id))
      throw new Error("The downloaded test image differs from the selected build. Refresh the list and try again.");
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
  firmwareView.recoveryMessage = "The keyboard is connected in recovery mode. Choose firmware below to complete recovery.";
  firmwareProgress({ phase: "recovery", percent: 0, written: 0, total: 0, detail: firmwareView.recoveryMessage });
  openWorkspace(); showToast("Recovery keyboard connected. Select firmware to finish recovery.");
}
function noteFirmwareRecoveryDisconnect() {
  firmwareView.recoveryRequired = true; state.bootloaderConnected = true;
  if (!isFirmwarePage()) state.page = "firmware";
  firmwareView.recoveryMessage = "The recovery keyboard disconnected. Reconnect it, then choose firmware to complete recovery.";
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
    if (!device) { firmwareProgress({ detail: "No keyboard selected. Automatic reconnection is still waiting; allow the recovery keyboard to continue." }); return; }
    waiting.manualDevice = device;
    firmwareProgress({ detail: "Checking the selected keyboard. The reviewed firmware will continue automatically when its mode and board are confirmed." });
  } catch (error) {
    if (firmwareView.waiting === waiting) { firmwareProgress({ detail: `Browser permission was not granted: ${error.message}. Your selected firmware is still retained.` }); log("Firmware handoff permission unavailable", error.message); }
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
    ? "If the recovery keyboard has no serial number, click Allow recovery keyboard and select it. Your reviewed firmware is retained."
    : "Waiting for the same keyboard to reconnect automatically. If the browser needs permission for its new USB mode, use the Allow button below. Your selected firmware is retained.";
  firmwareProgress({ phase: expected.mode === 255 ? "awaitingBoot" : "awaitingApp", detail });
  try {
    const reconnect = new window.AE64FirmwareReconnect.Reconnector({
      getDevices: () => navigator.hid.getDevices(), inspect: inspectFirmwareDevice,
      checkIdentity(info, mode, original, explicit) {
        window.AE64Firmware.checkIdentity(info, mode, original, explicit);
        if (expected.endgame && (mode === 0 || info.serial) && original.serial !== info.serial)
          throw new Error("Select the keyboard that completed recovery setup.");
      },
      manualDevice: () => waiting.manualDevice,
      onManualError: (error, device, identityRejected) => {
        const retry = !identityRejected && window.AE64FirmwareReconnect.eligible(device) && !["NotAllowedError", "SecurityError"].includes(error.name);
        if (!retry && waiting.manualDevice === device) waiting.manualDevice = null;
        firmwareProgress({ detail: retry ? "The selected keyboard is still reconnecting. Retrying automatically; your reviewed firmware is retained." : `${error.message} Choose the intended keyboard in ${expected.mode === 255 ? "recovery" : "application"} mode; the reviewed image is still retained.` });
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
  if (reviewed !== firmwareView.prepared) return showToast("The selected image changed. Review it again before starting.", true);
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
    if (!connectedAgain) throw new Error("Firmware validated and restarted, but loading its settings failed. Connect the keyboard again.");
    firmwareView.recoveryRequired = false; firmwareView.recoveryMessage = "";
    showToast(result.recoveryReset ? "Firmware updated. Set up Esc + Space recovery in Diagnostics." :
      selected.entry.appVersion === "0.1.3.0" ? "Firmware updated. Use Convert and restore below, then check calibration." :
      "Firmware updated. Recalibrate if requested.");
  } catch (error) {
    state.firmwareBusy = false; if (!state.transport?.connected) state.transport = null;
    if (state.bootloaderConnected || error.mode === 255 || error.firmwareStage?.wrote && !error.firmwareStage.validated) { firmwareView.recoveryRequired = true; state.bootloaderConnected = true; }
    firmwareView.recoveryMessage = "Reconnect the keyboard if needed, then choose firmware to complete recovery.";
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
    if (!manualTest && !filename.endsWith(".bin")) return showToast("Choose a .bin or .candidate firmware file.", true);
    const generation = ++firmwareView.loadGeneration; firmwareView.prepared = null; firmwareView.selectedId = "local"; firmwareView.loading = true; firmwareView.selectionError = ""; render();
    try {
      const bytes = await file.arrayBuffer();
      const prepared = await window.AE64Firmware.prepareLocalBin(bytes, file.name);
      const listed = firmwareCatalogEntries().find((entry) => entry.sha256 === prepared.sha256);
      if (!manualTest && !listed && !isFactoryFirmware(prepared.entry))
        throw new Error("Choose a listed custom build or an approved factory image.");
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
          if (state.bootloaderConnected) throw new Error("Reconnect the running keyboard. The bootloader cannot confirm the installed custom firmware.");
          const info = await window.AE64Firmware.identity({ request: transport.raw.bind(transport) });
          await window.AE64Firmware.verifyUpgrade(transport, info, reviewedImage.entry);
        } catch (error) { issue = error.message || "Recovery verification failed."; }
        if (dialog.isConnected) review.disabled = false;
        if (!dialog.isConnected || state.transport !== transport || !transport.connected || reviewedImage !== firmwareView.prepared ||
            toolOperationBusy() || (firmwareHasPendingChanges() && !state.bootloaderConnected)) return;
        blocked = Boolean(issue);
        if (upgradeAdvice) {
          upgradeAdvice.classList.toggle("hidden", !blocked);
          document.querySelector("#firmwareQualificationError").textContent = issue;
        }
        start.textContent = blocked ? "Recovery verification required" : normalLabel;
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
      if (reviewedTransport !== state.transport) return showToast("The connected keyboard changed. Review the firmware again.", true);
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
