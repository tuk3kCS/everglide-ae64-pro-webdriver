"use strict";
// Exercise selection/review/navigation without a browser or hardware transport.
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), assert = require("node:assert/strict");
const F = require("../../js/firmware/flasher.js"), root = path.resolve(__dirname, "../..");
const catalog = JSON.parse(fs.readFileSync(path.join(root, "firmware/catalog.json"), "utf8"));
const nodes = new Map(), notices = [], fetches = [], starts = [];
let pendingFirst = null;
function node(selector) {
  if (!nodes.has(selector)) nodes.set(selector, { listeners: {}, textContent: "", value: 0, disabled: false, classList: { toggle() {} }, addEventListener(type, fn) { this.listeners[type] = fn; }, showModal() { this.open = true; }, close() { this.open = false; }, scrollIntoView() {} });
  return nodes.get(selector);
}
const fakeTransport = { connected: true, device: {}, close: async () => {} };
const context = {
  window: null, document: { baseURI: "https://example.test/keyboard-driver/", querySelector: node, querySelectorAll: () => [], addEventListener() {} },
  navigator: { hid: {} }, URL, console, setTimeout, clearTimeout,
  state: { page: "firmware", firmwareBusy: false, gamepadBusy: false, transport: fakeTransport, timers: {}, hardware: { info: { firmware: "0.0.7.0" }, logs: [] } },
  esc: (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"),
  dirtyCount: () => 0, connected: () => true, render() {}, renderStatus() {}, stopPolling() {}, stopProfilePolling() {},
  showToast: (text) => notices.push(text), log() {},
  connectKeyboard: async () => { context.state.transport = fakeTransport; return true; },
  rememberGamepadProfile() {},
  AE64GamepadTemplate: "<p>Hardware controls</p>", AE64GamepadStudio: { mount: () => ({ dispose() {} }) },
  AE64Firmware: { ...F, Updater: class { constructor(options) { this.options = options; } async run(prepared) { starts.push(prepared);this.options.progress({ phase: "complete", percent: 100 });return { transport: fakeTransport }; } } },
  fetch: async (url) => {
    const target = String(url);fetches.push(target);
    if (target.endsWith("catalog.json")) return { ok: true, json: async () => catalog };
    if (pendingFirst && target.includes(pendingFirst.file)) return pendingFirst.promise;
    const file = decodeURIComponent(target.split("/firmware/")[1]);
    const bytes = fs.readFileSync(path.join(root, "firmware", file));
    return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
  },
};
context.window = context;vm.createContext(context);
for (const file of ["js/app/firmware-capabilities.js", "js/app/gamepad-usb.js", "js/app/gamepad-page.js", "js/app/firmware-page.js", "js/app/scan-rate.js", "js/app/flash-inventory.js", "js/app/diagnostics.js", "js/app/runtime-diagnostics.js", "js/app/interactions.js"]) vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context);
async function main() {
  await vm.runInContext("loadFirmwareCatalog()", context);
  assert.equal(starts.length, 0);assert.equal(fetches[0], "https://example.test/keyboard-driver/firmware/catalog.json");
  assert.throws(() => vm.runInContext("firmwareFileUrl('../outside.bin')", context), /invalid firmware path/);
  assert.throws(() => vm.runInContext("firmwareFileUrl('https://other.test/firmware.bin')", context), /invalid firmware path/);
  const [featured] = catalog.firmwares;
  const native = catalog.developmentDownloads.find((entry) => entry.customFirmware === "0.16.1.0");
  const endgame = featured;
  const developmentIds = catalog.developmentDownloads.map(({ id }) => id);
  const firmwareIds = [...catalog.firmwares.map(({ id }) => id), ...developmentIds];
  context.customId = featured.id;
  await vm.runInContext("selectCatalogFirmware(customId)", context);
  assert.equal(vm.runInContext("firmwareView.prepared.entry.id", context), featured.id);
  assert.equal(starts.length, 0);
  const markup = vm.runInContext("firmwarePage()", context);assert.ok(markup.includes("Review and flash firmware"));assert.ok(markup.includes(featured.sha256));
  const visible = (html) => [...html.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(visible(markup), firmwareIds);
  context.state.page = "recovery";
  assert.deepEqual(visible(vm.runInContext("firmwarePage()", context)), firmwareIds);
  const factory = catalog.firmwares.filter(({ kind }) => kind === "stock");
  assert.deepEqual(factory.map(({ appVersion }) => appVersion), ["0.1.0.0", "0.0.8.0", "0.0.7.0", "0.0.6.0", "0.0.5.0"]);
  for (const entry of factory) {
    await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(entry.id)})`, context);
    const selected = vm.runInContext("firmwarePage()", context);
    assert.equal(vm.runInContext("firmwareView.prepared.entry.kind", context), "stock");
    assert.match(selected, /Reconstructed changelog/);
    assert.ok(entry.changelog.length && entry.changelog.every((note) => selected.includes(note)));
    assert.match(selected, /id="startFirmwareUpdate"[^>]*>Flash factory firmware/);
    assert.doesNotMatch(selected, /id="startFirmwareUpdate"[^>]*disabled/);
  }
  assert.equal(starts.length, 0);
  context.state.page = "firmware";
  for (const candidate of catalog.developmentDownloads) {
    await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(candidate.id)})`, context);
    const selected = vm.runInContext("firmwarePage()", context);
    const download = new URL("firmware/" + candidate.file, context.document.baseURI).href;
    assert.ok(selected.includes(`href="${download}" download>Download ${candidate.name}</a>`));
    assert.match(selected, /id="reviewFirmware" disabled/);
  }
  await vm.runInContext("selectCatalogFirmware(customId)", context);
  assert.match(markup, /Flash custom firmware/);
  assert.match(markup, /firmwareRiskAcknowledgment/);
  vm.runInContext("bindFirmwarePage()", context);
  node("#reviewFirmware").listeners.click();assert.equal(node("#firmwareReviewDialog").open, true);assert.equal(starts.length, 0);
  node("#cancelFirmwareReview").listeners.click();assert.equal(starts.length, 0);
  // Public releases use the normal catalog path and are selectable for review.
  assert.doesNotMatch(markup, /v0\.11|v0\.15\.1|v0\.17 Esc \+ Space Safe Mode/);
  const releases = catalog.firmwares.filter((entry) => entry.kind === "custom");
  assert.deepEqual(releases.map((entry) => entry.version), ["0.17.4", "0.14.7"]);
  assert.match(markup, /<optgroup label="Custom Firmware"><option value="AE64-Pro-v0.17.4-Endgame.bin"/);
  assert.match(releases.find((entry) => entry.version === "0.14.7").description, /chiều con vợ tùng không cằn nhằn/);
  for (const entry of releases) {
    await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(entry.id)})`, context);
    assert.equal(vm.runInContext("firmwareView.prepared.entry.id", context), entry.id);
    assert.doesNotMatch(vm.runInContext("firmwarePage()", context), /id="reviewFirmware" disabled/);
  }
  await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(endgame.id)})`, context);
  // The hardware shortcut replaces the selected test image with the custom release.
  context.driverStorage = {};
  vm.runInContext("state.page = 'gamepad'; bindGamepadPage()", context);
  node("#openHardwareFirmware").listeners.click();
  assert.equal(vm.runInContext("firmwareView.prepared", context), null);
  assert.equal(vm.runInContext("state.page", context), "firmware");
  await vm.runInContext("selectCatalogFirmware(firmwareView.selectedId)", context);
  assert.equal(vm.runInContext("firmwareView.prepared.entry.kind", context), "custom");assert.equal(starts.length, 0);
  // Stale review cannot start another selected image.
  vm.runInContext("bindFirmwarePage()", context);
  const acknowledgment = node("#firmwareRiskAcknowledgment"), start = node("#startFirmwareUpdate");
  node("#reviewFirmware").listeners.click();acknowledgment.checked = true;acknowledgment.listeners.change();
  vm.runInContext("firmwareView.prepared = {...firmwareView.prepared}", context);
  node("#startFirmwareUpdate").listeners.click();await Promise.resolve();
  assert.equal(starts.length, 0);assert.match(notices.at(-1), /image changed/);
  // Display a useful error after a re-render, instead of replacing it with generic help.
  vm.runInContext("firmwareProgress({phase:'error',detail:'Specific validation failure'}); firmwareProgress({})", context);
  assert.equal(node("#firmwareDetail").textContent, "Specific validation failure");
  // A slower previous selection must not overwrite the newer custom image.
  let release;
  const bytes = fs.readFileSync(path.join(root, "firmware", featured.file));
  pendingFirst = { file: featured.file, promise: new Promise((resolve) => { release = () => resolve({ ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }); }) };
  const first = vm.runInContext("selectCatalogFirmware(customId)", context);
  const publicLocation = globalThis.location;
  globalThis.location = new URL("http://127.0.0.1:4173/");
  await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(native.id)})`, context);
  release();await first;pendingFirst = null;
  assert.equal(vm.runInContext("firmwareView.prepared.entry.id", context), native.id);
  if (publicLocation === undefined) delete globalThis.location; else globalThis.location = publicLocation;
  await vm.runInContext("selectCatalogFirmware(customId)", context);
  assert.equal(vm.runInContext("firmwareView.prepared.entry.kind", context), "custom");
  const customMarkup = vm.runInContext("firmwarePage()", context);
  assert.match(customMarkup, /Experimental firmware can stop the keyboard from working/);
  assert.match(customMarkup, /id="startFirmwareUpdate" disabled/);
  // A custom update requires a new acknowledgment and an explicit Start.
  vm.runInContext("bindFirmwarePage()", context);node("#reviewFirmware").listeners.click();assert.equal(starts.length, 0);
  assert.equal(start.disabled, true);
  start.listeners.click();assert.equal(starts.length, 0);assert.ok(node("#firmwareReviewDialog").open);
  acknowledgment.checked = true;acknowledgment.listeners.change();assert.equal(start.disabled, false);
  node("#cancelFirmwareReview").listeners.click();node("#reviewFirmware").listeners.click();
  assert.equal(acknowledgment.checked, false);assert.equal(start.disabled, true);
  acknowledgment.checked = true;acknowledgment.listeners.change();
  start.listeners.click();await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(starts.length, 1);assert.equal(starts[0].entry.kind, "custom");
  // The page accepts an exact copy of the listed release under another filename.
  const localFile = (bytes, name) => ({ name, arrayBuffer: async () => Uint8Array.from(bytes).buffer });
  const chooseLocal = (file) => node("#firmwareFileInput").listeners.change({ target: { files: [file] } });
  await chooseLocal(localFile(bytes, "renamed.bin"));
  assert.match(vm.runInContext("firmwarePage()", context), /Flash custom firmware/);
  vm.runInContext("bindFirmwarePage()", context);node("#reviewFirmware").listeners.click();
  acknowledgment.checked = true;acknowledgment.listeners.change();start.listeners.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(starts.length, 2);assert.equal(starts[1].entry.kind, "custom");
  const stock = factory[0];
  await chooseLocal(localFile(fs.readFileSync(path.join(root, "firmware", stock.file)), stock.file));
  assert.equal(vm.runInContext("firmwareView.selectedId", context), stock.id);
  assert.match(vm.runInContext("firmwarePage()", context), /Reconstructed changelog/);
  const unlistedFirmware = "AE64-Pro-XInput-FnRGB-EXPERIMENTAL-v0.10.bin";
  await chooseLocal(localFile(fs.readFileSync(path.join(root, "firmware", unlistedFirmware)), unlistedFirmware));
  assert.match(vm.runInContext("firmwarePage()", context), /Choose one of the firmware builds listed/);
  const unverified = Uint8Array.from(bytes);unverified[4096] ^= 1;
  new DataView(unverified.buffer).setUint32(16, F.crc32(unverified.subarray(4096)), true);
  await chooseLocal(localFile(unverified, featured.file));
  const localMarkup = vm.runInContext("firmwarePage()", context);
  assert.match(localMarkup, /not approved/);
  assert.match(localMarkup, /id="reviewFirmware" disabled/);
  const current = releases.find((entry) => entry.version === "0.14.7");
  const unreleased = Uint8Array.from(fs.readFileSync(path.join(root, "firmware", current.file)));
  const marker = Buffer.from([65, 69, 54, 52, 1, 0, 14, 7, 0]);
  const versionOffset = Buffer.from(unreleased).indexOf(marker);
  assert.ok(versionOffset >= F.HEADER);
  unreleased[versionOffset + 7] = 3;
  new DataView(unreleased.buffer).setUint32(16, F.crc32(unreleased.subarray(F.HEADER)), true);
  await chooseLocal(localFile(unreleased, featured.file));
  assert.match(vm.runInContext("firmwarePage()", context), /v0\.14\.3\.0 is not approved/);
  assert.equal(vm.runInContext("firmwareView.prepared", context), null);
  await chooseLocal(localFile(unreleased, "AE64-Pro-v0.14.3.candidate"));
  assert.match(vm.runInContext("firmwarePage()", context), /not approved/);
  await chooseLocal(localFile(bytes, "wrong.candidate"));
  assert.match(vm.runInContext("firmwarePage()", context), /not approved/);
  assert.equal(starts.length, 2);
  const fileBeforeLocal = globalThis.location;
  const infoBeforeLocal = context.state.hardware.info, bootBeforeLocal = context.state.hardware.powerOnSafeMode;
  try {
    globalThis.location = new URL("http://127.0.0.1:4173/");
    await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(native.id)})`, context);
    assert.equal(vm.runInContext("firmwareView.prepared.entry.customFirmware", context), "0.16.1.0");
    assert.doesNotMatch(vm.runInContext("firmwarePage()", context), /id="reviewFirmware" disabled/);
    await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(endgame.id)})`, context);
    assert.equal(vm.runInContext("firmwareView.prepared.entry.customFirmware", context), "0.17.4.63");
    assert.doesNotMatch(vm.runInContext("firmwarePage()", context), /id="reviewFirmware" disabled|Install v0\.16\.1 Safe Mode/);
    assert.match(vm.runInContext("firmwarePage()", context), /id="startFirmwareUpdate" disabled/);
    await chooseLocal(localFile(fs.readFileSync(path.join(root, "firmware", endgame.file)), path.basename(endgame.file)));
    assert.equal(vm.runInContext("firmwareView.selectedId", context), endgame.id);
    assert.equal(starts.length, 2);
    const file = path.join(root, "firmware", native.file);
    const { releaseName } = native;
    const before = starts.length;
    await chooseLocal(localFile(fs.readFileSync(file), path.basename(file)));
    assert.equal(vm.runInContext("firmwareView.selectedId", context), native.id);
    const testMarkup = vm.runInContext("firmwarePage()", context);
    assert.doesNotMatch(testMarkup, /id="reviewFirmware" disabled/);
    assert.ok(testMarkup.includes(`Hardware test for ${releaseName}</h3>`));
    assert.ok(testMarkup.includes(`Flash ${releaseName} test firmware`));
    assert.match(testMarkup, /recovery and rollback may be unavailable/);
    assert.match(testMarkup, /id="startFirmwareUpdate" disabled/);
    vm.runInContext("bindFirmwarePage()", context);
    node("#reviewFirmware").listeners.click();start.listeners.click();
    assert.equal(starts.length, before);
    acknowledgment.checked = true;acknowledgment.listeners.change();start.listeners.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(starts.length, before + 1);
    assert.equal(starts.at(-1).entry.kind, "development");
    assert.equal(starts.at(-1).entry.releaseName, releaseName);
  } finally {
    if (fileBeforeLocal === undefined) delete globalThis.location;
    else globalThis.location = fileBeforeLocal;
    context.state.hardware.info = infoBeforeLocal;
    context.state.hardware.powerOnSafeMode = bootBeforeLocal;
  }
  const gamepad = vm.runInContext("gamepadPage()", context);
  assert.ok(gamepad.includes("Hardware Solution") && gamepad.includes("Software Solution") && gamepad.includes("https://github.com/z750sasr/he-kb-analog-mapper"));
  context.state.page = "diagnostics";
  let storageResult = { schema: 1, available: false }, storageReads = 0;
  context.AE64GamepadProtocol = { ...require("../../js/gamepad/protocol"), readStorageStatus: async (connection) => {
    assert.equal(connection, context.state.transport);storageReads++;return storageResult;
  } };
  await vm.runInContext("readStorageStatus()", context);
  assert.equal(storageReads, 0, "Factory device does not receive custom storage requests.");
  context.state.hardware.info.customFirmware = "0.14.3.0";
  await vm.runInContext("readStorageStatus()", context);
  assert.equal(storageReads, 1);
  assert.match(node("#storageStatus").textContent, /Transactional storage is disabled/);
  storageResult = null;
  await vm.runInContext("readStorageStatus()", context);
  assert.match(node("#storageStatus").textContent, /does not report transactional storage status/);
  let runtimeResult = {
    schema: 1, queues: { boot: { depth: 2, highWater: 4 }, nkro: null },
    reconciliation: { periodic: 9, priority: 3, deferred: 6 },
    timing: { maxScanMs: 0, maxSchedulerMs: 65535 }, minSampledSp: 0x98b00,
    writeSubmissions: { boot: 29, nkro: 17 }, writeRejections: { boot: 1, nkro: 2 },
    heap: { peakAccountedBytes: 8000, minimumUnaccountedBytes: 4196 },
    fullLengthCompletions: { boot: 21, nkro: null },
  };
  const runtimeRequests = [];
  let watchdogReads = 0;
  context.AE64GamepadProtocol.readRuntimeDiagnostics = async (connection, { basePerformance, beforeSend }) => {
    assert.equal(connection, context.state.transport);
    beforeSend();
    runtimeRequests.push(basePerformance);
    return runtimeResult;
  };
  context.AE64GamepadProtocol.readNativeWatchdog = async (connection, beforeSend) => {
    assert.equal(connection, context.state.transport);
    beforeSend();
    watchdogReads++;
    return { boot: 4, sharedEp2: 15 };
  };
  delete context.state.hardware.info.customFirmware;
  await vm.runInContext("readRuntimeDiagnostics()", context);
  assert.equal(runtimeRequests.length, 0, "Factory device does not receive custom runtime diagnostics requests.");
  context.state.hardware.info.customFirmware = "0.14.4.0";
  await vm.runInContext("readRuntimeDiagnostics()", context);
  assert.deepEqual(runtimeRequests, [false]);
  const output = node("#runtimeDiagnostics"), runtimeStatus = node("#runtimeDiagnosticsStatus");
  assert.equal(output.hidden, false);
  assert.equal(runtimeStatus.textContent, "Snapshot captured.");
  assert.match(output.innerHTML, /<caption>Keyboard reports<\/caption>/);
  assert.match(output.innerHTML, /Queue depth \/ peak<\/th><td>2 \/ 4<\/td><td>Unavailable/);
  assert.match(output.innerHTML, /Writes accepted<\/th><td>29<\/td><td>17/);
  assert.match(output.innerHTML, /Writes rejected<\/th><td>1<\/td><td>2/);
  assert.ok(output.innerHTML.includes("≥" + (65535).toLocaleString() + " ms"));
  assert.match(output.innerHTML, /Full-length completions<\/th><td>21<\/td><td>Unavailable/);
  assert.match(output.innerHTML, /They carry no report identity/);
  assert.match(output.innerHTML, /Minimum sampled stack pointer<\/dt><dd>0x98b00/);
  assert.ok(output.innerHTML.includes((4196).toLocaleString() + " B"));
  assert.match(output.innerHTML, /Unavailable metrics include verified report delivery, dropped reports/);
  assert.equal(watchdogReads, 0, "Older firmware receives no supplemental watchdog command");
  context.state.hardware.info.customFirmware = "0.14.5.0";
  await vm.runInContext("readRuntimeDiagnostics()", context);
  assert.equal(watchdogReads, 1);
  assert.match(output.innerHTML, /Watchdog expiries<\/th><td>4<\/td><td>15/);
  context.state.hardware.info.customFirmware = "0.14.6.0";
  await vm.runInContext("readRuntimeDiagnostics()", context);
  assert.equal(watchdogReads, 2);
  context.state.hardware.info.customFirmware = "0.14.7.0";
  await vm.runInContext("readRuntimeDiagnostics()", context);
  assert.equal(watchdogReads, 3);
  context.state.hardware.info.customFirmware = "0.15.0.0";
  await vm.runInContext("readRuntimeDiagnostics()", context);
  assert.equal(watchdogReads, 4);
  context.state.hardware.info.customFirmware = "0.15.1.0";
  await vm.runInContext("readRuntimeDiagnostics()", context);
  assert.equal(watchdogReads, 5);
  context.state.hardware.info.customFirmware = null;
  context.state.hardware.info.basePerformanceFirmware = "v0.1.0.0-base-performance";
  await vm.runInContext("readStorageStatus()", context);
  assert.equal(storageReads, 2, "Base-performance firmware receives no custom storage requests");
  await vm.runInContext("readRuntimeDiagnostics()", context);
  assert.deepEqual(runtimeRequests, [false, false, false, false, false, false, true]);
  assert.equal(watchdogReads, 6);
  assert.match(output.innerHTML, /Watchdog expiries<\/th><td>4<\/td><td>15/);
  runtimeResult = null;
  await vm.runInContext("readRuntimeDiagnostics()", context);
  assert.match(runtimeStatus.textContent, /unavailable on this firmware/);
  assert.equal(output.hidden, true);
  let diagnosticsMarkup = vm.runInContext("diagnosticsPage()", context);
  assert.ok(diagnosticsMarkup.indexOf('id="scanRateTitle"') < diagnosticsMarkup.indexOf('id="diagnosticsDeviceTitle"'));
  assert.doesNotMatch(diagnosticsMarkup, /id="readRuntimeDiagnostics" type="button" disabled/);
  assert.doesNotMatch(diagnosticsMarkup, /id="readStorageStatus"/);
  assert.match(diagnosticsMarkup, /<summary data-keyboard-input="allow">Reported capabilities<\/summary>/);
  delete context.state.hardware.info.basePerformanceFirmware;
  diagnosticsMarkup = vm.runInContext("diagnosticsPage()", context);
  assert.match(diagnosticsMarkup, /id="readRuntimeDiagnostics" type="button" disabled/);
  assert.doesNotMatch(diagnosticsMarkup, /Power-on Safe Mode/);
  const exportedCaptures = [];
  context.downloadJson = (...args) => exportedCaptures.push(args);
  context.state.hardware.info.customFirmware = "0.17.0.18";
  context.state.hardware.powerOnSafeMode = { safe: false, reason: "indeterminate", profile: 2, bank: 1, ordinal: 14 };
  context.state.hardware.powerOnSafeModeCapture = { cycles: 3, records: [{ key: "Esc", slot: 0, min: 1740, max: 1780 }] };
  diagnosticsMarkup = vm.runInContext("diagnosticsPage()", context);
  assert.match(diagnosticsMarkup, /Power-on detection indeterminate/);
  assert.match(diagnosticsMarkup, /Profile 3 · macOS · Physical key 14/);
  assert.match(diagnosticsMarkup, /1740–1780 raw/);
  assert.doesNotMatch(diagnosticsMarkup, /Safe USB Mode — Native transport active/);
  vm.runInContext("exportSafeModeCapture()", context);
  assert.equal(exportedCaptures[0][0], "ae64-power-on-safe-mode.json");
  assert.equal(exportedCaptures[0][1].status.profile, 2);
  assert.equal(exportedCaptures[0][1].acquisition.records[0].min, 1740);
  context.state.hardware.powerOnSafeMode = { safe: true, reason: "esc-space" };
  assert.match(vm.runInContext("diagnosticsPage()", context), /Safe USB Mode — Native transport active/);
  assert.match(vm.runInContext("powerOnSafeModeUsbRestriction()", context), /saved preference is preserved/);
  context.state.hardware.info.customFirmware = "0.17.2.56";
  context.state.hardware.powerOnSafeMode = { safe: false, reason: "normal" };
  diagnosticsMarkup = vm.runInContext("diagnosticsPage()", context);
  assert.match(diagnosticsMarkup, /Normal startup — Managed USB active/);
  assert.match(diagnosticsMarkup, /id="readEndgameDiagnostic"/);
  context.state.hardware.powerOnSafeMode = { safe: true, reason: "esc-space" };
  diagnosticsMarkup = vm.runInContext("diagnosticsPage()", context);
  assert.match(diagnosticsMarkup, /Safe USB Mode — Native transport active/);
  assert.doesNotMatch(diagnosticsMarkup, /id="readEndgameDiagnostic"/);
  context.state.hardware.info.customFirmware = "0.17.3.56";
  context.state.hardware.powerOnSafeMode = { safe: false, reason: "normal" };
  diagnosticsMarkup = vm.runInContext("diagnosticsPage()", context);
  assert.match(diagnosticsMarkup, /id="exportEp2Trace" type="button" >/);
  context.state.hardware.powerOnSafeMode = { safe: true, reason: "indeterminate" };
  diagnosticsMarkup = vm.runInContext("diagnosticsPage()", context);
  assert.match(diagnosticsMarkup, /Native USB fallback — Power-on detection indeterminate/);
  assert.match(diagnosticsMarkup, /id="exportEp2Trace" type="button" disabled/);
  const usbRequestCount = fetches.length;
  await assert.rejects(vm.runInContext("changeGamepadUsbDevice(true)", context), /Safe Mode hides Xbox/);
  assert.equal(fetches.length, usbRequestCount);
  context.state.hardware.info.customFirmware = "0.17.1.50";
  context.state.hardware.powerOnSafeMode = { safe: false, reason: "indeterminate" };
  diagnosticsMarkup = vm.runInContext("diagnosticsPage()", context);
  assert.match(diagnosticsMarkup, /hold Esc and Space fully down/);
  assert.doesNotMatch(diagnosticsMarkup, /Assigned key samples|Thresholds need startup captures/);
  context.state.hardware.powerOnSafeMode = { safe: true, reason: "esc-space" };
  assert.match(vm.runInContext("diagnosticsPage()", context), /Safe USB Mode — Native transport active/);
  assert.match(vm.runInContext("powerOnSafeModeUsbRestriction()", context), /saved preference is preserved/);
  delete context.state.hardware.info.customFirmware;
  delete context.state.hardware.powerOnSafeMode;
  delete context.state.hardware.powerOnSafeModeCapture;
  context.state.page = "firmware";
  assert.deepEqual(visible(vm.runInContext("firmwarePage()", context)), firmwareIds);
  const previousLocation = globalThis.location;
  const beforeLocal = starts.length;
  try {
    globalThis.location = new URL("http://127.0.0.1:4173/");
    context.document.baseURI = globalThis.location.href;
    vm.runInContext("firmwareView.localTestImages.clear()", context);
    assert.doesNotMatch(vm.runInContext("firmwarePage()", context), /v0\.13 Reliability|v0\.14\.4-Tung-beo/);
    assert.deepEqual(F.localTestFirmwares().map(({ id }) => id),
      developmentIds);
    for (const entry of F.localTestFirmwares()) {
      assert.ok(vm.runInContext("firmwarePage()", context).includes(entry.name + " · manual test"));
      await vm.runInContext("selectCatalogFirmware(" + JSON.stringify(entry.id) + ")", context);
      assert.equal(fetches.at(-1), new URL("firmware/" + entry.file, context.document.baseURI).href);
      assert.equal(vm.runInContext("firmwareView.prepared.sha256", context), entry.sha256);
      const markup = vm.runInContext("firmwarePage()", context);
      assert.ok(markup.includes(entry.name + " · file loaded"));
      assert.match(markup, /id="startFirmwareUpdate" disabled/);
    }
    assert.equal(starts.length, beforeLocal);
  } finally {
    if (previousLocation === undefined) delete globalThis.location;
    else globalThis.location = previousLocation;
  }
  try {
    const live = "https://tuk3kcs.github.io/everglide-ae64-pro-webdriver/";
    globalThis.location = new URL(live + "#firmware");
    context.document.baseURI = live + "_releases/snapshot/";
    vm.runInContext("firmwareView.localTestImages.clear()", context);
    const hosted = catalog.developmentDownloads.find(({ customFirmware }) => customFirmware === "0.17.5.63");
    const beforeHosted = starts.length;
    await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(hosted.id)})`, context);
    assert.equal(fetches.at(-1), context.document.baseURI + "firmware/" + hosted.file);
    assert.equal(vm.runInContext("firmwareView.prepared.sha256", context), hosted.sha256);
    const hostedMarkup = vm.runInContext("firmwarePage()", context);
    assert.doesNotMatch(hostedMarkup, /id="reviewFirmware" disabled/);
    assert.match(hostedMarkup, /id="startFirmwareUpdate" disabled/);
    assert.equal(starts.length, beforeHosted);
    await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(native.id)})`, context);
    assert.match(vm.runInContext("firmwarePage()", context), /Download v0\.16\.1 Safe Mode/);
    assert.match(vm.runInContext("firmwarePage()", context), /id="reviewFirmware" disabled/);
    await chooseLocal(localFile(fs.readFileSync(path.join(root, "firmware", hosted.file)), path.basename(hosted.file)));
    assert.equal(vm.runInContext("firmwareView.prepared.sha256", context), hosted.sha256);
    vm.runInContext("bindFirmwarePage()", context);
    node("#reviewFirmware").listeners.click();start.listeners.click();
    assert.equal(starts.length, beforeHosted);
    acknowledgment.checked = true;acknowledgment.listeners.change();start.listeners.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(starts.length, beforeHosted + 1);
    assert.equal(starts.at(-1).entry.customFirmware, "0.17.5.63");
  } finally {
    if (previousLocation === undefined) delete globalThis.location;
    else globalThis.location = previousLocation;
  }
  console.log("PASS: firmware review and risk acknowledgment, local image classification, image-switch race, hardware shortcut, runtime and storage diagnostics, and subpath URLs. No hardware accessed.");
}
main().catch((e) => { console.error(e);process.exitCode = 1; });
