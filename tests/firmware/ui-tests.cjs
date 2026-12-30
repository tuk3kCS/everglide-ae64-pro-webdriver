"use strict";
const { english, englishError } = require("../english.cjs");
// Exercise selection/review/navigation without a browser or hardware transport.
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), assert = require("node:assert/strict");
const F = require("../../js/firmware/flasher.js"), root = path.resolve(__dirname, "../..");
const catalog = JSON.parse(fs.readFileSync(path.join(root, "firmware/catalog.json"), "utf8"));
const nodes = new Map(), notices = [], fetches = [], starts = [];
let pendingFirst = null;
function node(selector) {
  if (!nodes.has(selector)) nodes.set(selector, { listeners: {}, textContent: "", value: 0, disabled: false, isConnected: true, classList: { toggle(name, force) { this[name] = force; } }, addEventListener(type, fn) { this.listeners[type] = fn; }, showModal() { this.open = true; }, close() { this.open = false; }, scrollIntoView() {} });
  return nodes.get(selector);
}
function deviceInfoReply() {
  const r = new Uint8Array(64);
  r.set([1,2,0,0,0,0x30,0,0x0a,0,1,0,0]); r[17]=1;
  const version = context.state.hardware.info.customFirmware;
  if (version.startsWith("0.19.")) r.set([0,1,3,0],8);
  r.set([65,69,54,52,1,...version.split(".").map(Number)],48);
  return r;
}
const fakeTransport = { raw: async () => deviceInfoReply(), connected: true, device: {}, getDeviceInfo: async () => ({ boardId:F.BOARD, runMode: 0, customFirmware: context.state.hardware.info.customFirmware }), close: async () => {} };
const context = {
  AE64Protocol: require("../../protocol.js"),
  window: null, document: { baseURI: "https://example.test/keyboard-driver/", querySelector: node, querySelectorAll: () => [], addEventListener() {} },
  navigator: { hid: {} }, URL, console, setTimeout, clearTimeout,
  state: { page: "firmware", firmwareBusy: false, gamepadBusy: false, transport: fakeTransport, timers: {}, hardware: { info: { firmware: "0.0.7.0" }, logs: [] } },
  esc: (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"),
  selectedKey: () => ({ n: "Q" }), position: () => ({ row: 2, col: 1 }),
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
  assert.throws(() => vm.runInContext("firmwareFileUrl('../outside.bin')", context), englishError(/invalid firmware path/));
  assert.throws(() => vm.runInContext("firmwareFileUrl('https://other.test/firmware.bin')", context), englishError(/invalid firmware path/));
  const [stable, native] = catalog.firmwares;
  const featured = native;
  const [developmentBuild] = F.experimentalBuilds;
  assert.deepEqual(F.experimentalBuilds.map(e => e.id), ["v0.19.4-non-SOCDv2", "v0.20.1", "v0.20.1-non-SOCDv2"]);
  assert.equal(developmentBuild.customFirmware, "0.19.4.1");
  assert.deepEqual(Object.keys(catalog.performance).sort(), ["0.1.0.0", "0.16", "0.16.2"]);
  assert.deepEqual(Object.keys(catalog.scannerComparison).sort(), ["0.1.3.0", "0.19.4", "0.19.4-non-SOCDv2"]);
  assert.equal(catalog.scannerComparison["0.19.4-non-SOCDv2"].sha256, developmentBuild.sha256);
  const retired = ["v0.17.5.2-Endgame", "v0.17.6-beta", "v0.18", "v0.19.1", "v0.19.2", "v0.19.3"];
  const firmwareIds = [...catalog.firmwares, ...catalog.factoryReleases].map(({ id }) => id);
  const hostedIds = [...firmwareIds];
  hostedIds.splice(3, 0, "v0.20.1");
  hostedIds.push("v0.19.4-non-SOCDv2", "v0.20.1-non-SOCDv2");
  const localFile = (bytes, name) => ({ name, arrayBuffer: async () => Uint8Array.from(bytes).buffer });
  const chooseLocal = (file) => node("#firmwareFileInput").listeners.change({ target: { files: [file] } });
  context.customId = featured.id;
  await vm.runInContext("selectCatalogFirmware(customId)", context);
  assert.equal(vm.runInContext("firmwareView.prepared.entry.id", context), featured.id);
  assert.equal(starts.length, 0);
  const markup = english(vm.runInContext("firmwarePage()", context));assert.ok(markup.includes("Review and flash firmware"));assert.ok(markup.includes(featured.sha256));
  const visible = (html) => [...html.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(visible(markup), firmwareIds);
  assert.deepEqual(visible(markup.match(/<optgroup label="Custom firmware">([\s\S]*?)<\/optgroup>/)[1]), catalog.firmwares.filter(e => !e.specialized).map(({ id }) => id));
  assert.deepEqual(visible(markup.match(/<optgroup label="Specialized firmware">([\s\S]*?)<\/optgroup>/)[1]), ["v0.1.0.0-NozySlay", "v0.1.0.0-NzySL-Max"]);
  assert.equal(markup.split("Recovery setup will be cleared.").length, 2);
  assert.deepEqual(visible(markup.match(/<optgroup label="Factory firmware">([\s\S]*?)<\/optgroup>/)[1]), catalog.factoryReleases.map(({ id }) => id));
  for (const table of ["Factory vs. XInput custom firmware", "Features by custom version", "USB transport", "Performance vs. factory"])
    assert.ok(markup.includes(`<caption>${table}</caption>`), `Firmware help is missing ${table}.`);
  for (const feature of ["Mouse mode", "Xbox / XInput controller", "Fn-layer lighting", "Main per-key lighting", "Profile Cycle key action"])
    assert.ok(markup.includes(`<th scope="row">${feature}</th>`), `Factory comparison is missing ${feature}.`);
  assert.match(markup, /Fixed cursor speed<\/td><td>[^<]*50 to 3,000 counts\/s[^<]*v0\.16\.2/);
  assert.doesNotMatch(markup, /Development candidates|v0\.16\.1\.1|v0\.17\.5\.[12]|v0\.17\.6-beta/);
  assert.ok(markup.includes("The current stable release is v0.16. The v0.16.1 release is archived."));
  for (const version of ["v0.16","v0.16.2"]) {
    assert.equal(markup.split(`<th scope="col">${version}</th>`).length - 1, 2);
  }
  assert.match(markup, /Esc \+ Space recovery.*Unavailable.*Configure and verify/);
  assert.match(markup, /same input logic and use fewer instructions/);
  assert.match(markup, /Factory USB<\/th><th scope="col">Managed USB/);
  assert.match(markup, /Stalled transfers[\s\S]*?before reusing its buffer/);
  context.state.page = "recovery";
  const recoveryMarkup = english(vm.runInContext("firmwarePage()", context));
  assert.deepEqual(visible(recoveryMarkup), firmwareIds);
  const comparison = (page) => page.match(/<dialog [^>]*id="firmwareHelpDialog"[\s\S]*?<\/dialog>/)[0];
  assert.equal(comparison(recoveryMarkup), comparison(markup));
  assert.match(comparison(markup), /Factory v0\.1\.3\.0.*v0\.19\.4 - SOCDv2.*v0\.19\.4-non-SOCDv2/);
  assert.ok(markup.includes("Before flashing, click <strong>?</strong>"));
  const baseNote = "Both v0.20.1 builds use factory v0.1.3.0 as their base.";
  assert.ok(comparison(markup).includes(baseNote));
  assert.match(comparison(markup), /25-frame replay/);
  assert.match(comparison(markup), /10,903.*10,306/);
  assert.match(comparison(markup), /Keep lights on when PC is off/);
  assert.ok(comparison(markup).includes("USB wake retry after 250 ms</th>" + "<td>No</td>".repeat(4) + "<td>Yes</td>".repeat(2)));
  assert.match(comparison(markup), /release the key, wait at least 250 ms/);
  assert.doesNotMatch(comparison(markup).replace(baseNote, ""), /v0\.17\.|v0\.18\b|v0\.19\.[123]\b/);
  assert.ok(!visible(markup).includes("v0.19.3"));
  assert.match(comparison(markup), /Three-key SOCD/);
  assert.match(comparison(markup), /Explicit physical owner on ordinary inputs.*Yes/);
  assert.match(comparison(markup), /Scanner instructions vs\. factory v0\.1\.3\.0/);
  assert.match(comparison(markup), /12,741 \(−15\.4%\)/);
  const factory = catalog.factoryReleases;
  assert.deepEqual(factory.map(({ appVersion }) => appVersion), ["0.1.3.0", "0.1.0.0", "0.0.8.0", "0.0.7.0", "0.0.6.0", "0.0.5.0"]);
  for (const entry of factory) {
    await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(entry.id)})`, context);
    const selected = english(vm.runInContext("firmwarePage()", context));
    assert.deepEqual(visible(selected), firmwareIds);
    assert.equal(vm.runInContext("firmwareView.prepared.entry.kind", context), "stock");
    assert.match(selected, /<h4>Changelog<\/h4>/);
    const reviewDialog = selected.match(/<dialog [^>]*id="firmwareReviewDialog"[\s\S]*?<\/dialog>/)[0];
    for (const section of [reviewDialog, selected.replace(reviewDialog, "")]) {
      assert.equal(section.includes("data-factory-013-caution"), entry.appVersion === "0.1.3.0",
        "Factory 0.1.3.0 alone shows caution in both selection and review.");
    }
    if (entry.appVersion === "0.1.3.0") {
      assert.match(selected, /Back up your profiles first/);
      assert.match(selected, /three-key SOCD/);
      assert.doesNotMatch(selected, /id="firmwareRiskAcknowledgment"/);
    }
    assert.ok(entry.changelog.length && entry.changelog.every((note) => selected.includes(note)));
    assert.match(selected, /id="startFirmwareUpdate"[^>]*>Flash factory firmware/);
    assert.doesNotMatch(selected, /id="startFirmwareUpdate"[^>]*disabled/);
  }
  assert.equal(starts.length, 0);
  context.state.page = "firmware";
  await vm.runInContext("selectCatalogFirmware(customId)", context);
  assert.match(markup, /Flash custom firmware/);
  assert.match(markup, /firmwareRiskAcknowledgment/);
  vm.runInContext("bindFirmwarePage()", context);
  await node("#reviewFirmware").listeners.click();assert.equal(node("#firmwareReviewDialog").open, true);assert.equal(starts.length, 0);
  node("#cancelFirmwareReview").listeners.click();assert.equal(starts.length, 0);
  // Public releases use the normal catalog path and are selectable for review.
  assert.doesNotMatch(markup, /v0\.11|v0\.15\.1|v0\.17 Esc \+ Space Safe Mode/);
  const releases = catalog.firmwares.filter((entry) => entry.kind === "custom");
  assert.deepEqual(releases.map((entry) => entry.version), ["0.16", "0.16.2", "0.19.4", "0.1.0.0-NozySlay", "0.1.0.0-NzySL-Max"]);
  assert.match(native.description, /chiều con vợ tùng không cằn nhằn/);
  assert.doesNotMatch(markup, /AE64-Pro-v0\.17\.4-Endgame\.bin|AE64-Pro-v0\.14\.7-Tung-beo\.bin|Development builds/);
  for (const entry of releases) {
    await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(entry.id)})`, context);
    assert.equal(vm.runInContext("firmwareView.prepared.entry.id", context), entry.id);
    assert.doesNotMatch(vm.runInContext("firmwarePage()", context), /data-factory-013-caution/);
    assert.doesNotMatch(vm.runInContext("firmwarePage()", context), /id="reviewFirmware" disabled/);
  }
  await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(stable.id)})`, context);
  // The hardware shortcut resets the previous selection to a custom release.
  context.driverStorage = {};
  Object.assign(node("#gamepadHardware"), { querySelector: node, querySelectorAll: () => [] });
  node("#gamepadTester").querySelector = node;
  node("#gamepadTester").hidden = true;
  vm.runInContext("state.page = 'gamepad'; bindGamepadPage()", context);
  node("#openHardwareFirmware").listeners.click();
  assert.equal(vm.runInContext("firmwareView.prepared", context), null);
  assert.equal(vm.runInContext("state.page", context), "firmware");
  await vm.runInContext("selectCatalogFirmware(firmwareView.selectedId)", context);
  assert.equal(vm.runInContext("firmwareView.prepared.entry.kind", context), "custom");assert.equal(starts.length, 0);
  // Stale review cannot start another selected image.
  await vm.runInContext("selectCatalogFirmware(customId)", context);
  vm.runInContext("bindFirmwarePage()", context);
  const acknowledgment = node("#firmwareRiskAcknowledgment"), start = node("#startFirmwareUpdate");
  await node("#reviewFirmware").listeners.click();acknowledgment.checked = true;acknowledgment.listeners.change();
  vm.runInContext("firmwareView.prepared = {...firmwareView.prepared}", context);
  node("#startFirmwareUpdate").listeners.click();await Promise.resolve();
  assert.equal(starts.length, 0);assert.match(english(notices.at(-1)), /image changed/);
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
  await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(stable.id)})`, context);
  release();await first;pendingFirst = null;
  assert.equal(vm.runInContext("firmwareView.prepared.entry.id", context), stable.id);
  if (publicLocation === undefined) delete globalThis.location; else globalThis.location = publicLocation;
  await vm.runInContext("selectCatalogFirmware(customId)", context);
  assert.equal(vm.runInContext("firmwareView.prepared.entry.kind", context), "custom");
  const customMarkup = english(vm.runInContext("firmwarePage()", context));
  assert.match(customMarkup, /Experimental firmware can stop the keyboard from working/);
  assert.match(customMarkup, /id="startFirmwareUpdate" disabled/);
  // A custom update requires a new acknowledgment and an explicit Start.
  vm.runInContext("bindFirmwarePage()", context);await node("#reviewFirmware").listeners.click();assert.equal(starts.length, 0);
  assert.equal(start.disabled, true);
  start.listeners.click();assert.equal(starts.length, 0);assert.ok(node("#firmwareReviewDialog").open);
  acknowledgment.checked = true;acknowledgment.listeners.change();assert.equal(start.disabled, false);
  node("#cancelFirmwareReview").listeners.click();await node("#reviewFirmware").listeners.click();
  assert.equal(acknowledgment.checked, false);assert.equal(start.disabled, true);
  acknowledgment.checked = true;acknowledgment.listeners.change();
  start.listeners.click();await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(starts.length, 1);assert.equal(starts[0].entry.kind, "custom");
  // The page accepts an exact copy of the listed release under another filename.
  await chooseLocal(localFile(bytes, "renamed.bin"));
  assert.match(english(vm.runInContext("firmwarePage()", context)), /Flash custom firmware/);
  vm.runInContext("bindFirmwarePage()", context);await node("#reviewFirmware").listeners.click();
  acknowledgment.checked = true;acknowledgment.listeners.change();start.listeners.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(starts.length, 2);assert.equal(starts[1].entry.kind, "custom");
  const stock = factory[0];
  await chooseLocal(localFile(fs.readFileSync(path.join(root, "firmware", stock.file)), stock.file));
  assert.equal(vm.runInContext("firmwareView.selectedId", context), stock.id);
  assert.match(english(vm.runInContext("firmwarePage()", context)), /<h4>Changelog<\/h4>/);
  const unverified = Uint8Array.from(bytes);unverified[4096] ^= 1;
  new DataView(unverified.buffer).setUint32(16, F.crc32(unverified.subarray(4096)), true);
  await chooseLocal(localFile(unverified, featured.file));
  const localMarkup = english(vm.runInContext("firmwarePage()", context));
  assert.match(localMarkup, /not approved/);
  assert.match(localMarkup, /id="reviewFirmware" disabled/);
  const current = releases.find(e => e.version === "0.16");
  const unreleased = Uint8Array.from(fs.readFileSync(path.join(root, "firmware", current.file)));
  const marker = Buffer.from([65, 69, 54, 52, 1, 0, 16, 0, 0]);
  const versionOffset = Buffer.from(unreleased).indexOf(marker);
  assert.ok(versionOffset >= F.HEADER);
  unreleased[versionOffset + 6] = 14; unreleased[versionOffset + 7] = 3;
  new DataView(unreleased.buffer).setUint32(16, F.crc32(unreleased.subarray(F.HEADER)), true);
  await chooseLocal(localFile(unreleased, featured.file));
  assert.match(english(vm.runInContext("firmwarePage()", context)), /v0\.14\.3\.0 is not approved/);
  assert.equal(vm.runInContext("firmwareView.prepared", context), null);
  await chooseLocal(localFile(unreleased, "AE64-Pro-v0.14.3.candidate"));
  assert.match(english(vm.runInContext("firmwarePage()", context)), /not approved/);
  await chooseLocal(localFile(bytes, "wrong.candidate"));
  assert.match(english(vm.runInContext("firmwarePage()", context)), /not approved/);
  assert.equal(starts.length, 2);
  const fileBeforeLocal = globalThis.location;
  const infoBeforeLocal = context.state.hardware.info, bootBeforeLocal = context.state.hardware.powerOnSafeMode;
  try {
    globalThis.location = new URL("http://127.0.0.1:4173/");
    await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(native.id)})`, context);
    assert.equal(vm.runInContext("firmwareView.prepared.entry.customFirmware", context), "0.16.2.0");
    assert.doesNotMatch(vm.runInContext("firmwarePage()", context), /id="reviewFirmware" disabled/);
    await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(developmentBuild.id)})`, context);
    assert.equal(vm.runInContext("firmwareView.prepared.entry.customFirmware", context), "0.19.4.1");
    assert.doesNotMatch(vm.runInContext("firmwarePage()", context), /id="reviewFirmware" disabled|Install v0\.16\.1 Safe Mode/);
    assert.match(english(vm.runInContext("firmwarePage()", context)), /id="startFirmwareUpdate" disabled/);
    context.state.hardware.info = { ...infoBeforeLocal, customFirmware: "0.16.2.0" };
    await chooseLocal(localFile(fs.readFileSync(path.join(root, "firmware", developmentBuild.file)), "renamed.bin"));
    assert.equal(vm.runInContext("firmwareView.selectedId", context), developmentBuild.id);
    assert.equal(starts.length, 2);
    const file = path.join(root, "firmware", developmentBuild.file);
    const { releaseName } = developmentBuild;
    const before = starts.length;
    await chooseLocal(localFile(fs.readFileSync(file), path.basename(file)));
    assert.equal(vm.runInContext("firmwareView.selectedId", context), developmentBuild.id);
    const testMarkup = english(vm.runInContext("firmwarePage()", context));
    assert.doesNotMatch(testMarkup, /id="reviewFirmware" disabled/);
    assert.ok(testMarkup.includes(`Hardware test for ${releaseName}</h3>`));
    assert.ok(testMarkup.includes(`Flash ${releaseName} test firmware`));
    assert.match(testMarkup, /recovery and rollback may be unavailable/);
    assert.match(testMarkup, /id="startFirmwareUpdate" disabled/);
    vm.runInContext("bindFirmwarePage()", context);
    await node("#reviewFirmware").listeners.click();start.listeners.click();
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
  const gamepad = english(vm.runInContext("gamepadPage()", context));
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
  assert.match(english(node("#storageStatus").textContent), /Transactional storage is disabled/);
  storageResult = null;
  await vm.runInContext("readStorageStatus()", context);
  assert.match(english(node("#storageStatus").textContent), /does not report transactional storage status/);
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
  assert.equal(english(runtimeStatus.textContent), "Snapshot captured.");
  assert.match(english(output.innerHTML), /<caption>Keyboard reports<\/caption>/);
  assert.match(english(output.innerHTML), /Queue depth \/ peak<\/th><td>2 \/ 4<\/td><td>Unavailable/);
  assert.match(english(output.innerHTML), /Writes accepted<\/th><td>29<\/td><td>17/);
  assert.match(english(output.innerHTML), /Writes rejected<\/th><td>1<\/td><td>2/);
  assert.ok(output.innerHTML.includes("≥" + (65535).toLocaleString() + " ms"));
  assert.match(english(output.innerHTML), /Full-length completions<\/th><td>21<\/td><td>Unavailable/);
  assert.match(english(output.innerHTML), /They carry no report identity/);
  assert.match(english(output.innerHTML), /Minimum sampled stack pointer<\/dt><dd>0x98b00/);
  assert.ok(output.innerHTML.includes((4196).toLocaleString() + " B"));
  assert.match(english(output.innerHTML), /Unavailable metrics include verified report delivery, dropped reports/);
  assert.equal(watchdogReads, 0, "Older firmware receives no supplemental watchdog command");
  context.state.hardware.info.customFirmware = "0.14.5.0";
  await vm.runInContext("readRuntimeDiagnostics()", context);
  assert.equal(watchdogReads, 1);
  assert.match(english(output.innerHTML), /Watchdog expiries<\/th><td>4<\/td><td>15/);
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
  assert.match(english(output.innerHTML), /Watchdog expiries<\/th><td>4<\/td><td>15/);
  runtimeResult = null;
  await vm.runInContext("readRuntimeDiagnostics()", context);
  assert.match(english(runtimeStatus.textContent), /unavailable on this firmware/);
  assert.equal(output.hidden, true);
  let diagnosticsMarkup = vm.runInContext("diagnosticsPage()", context);
  assert.match(diagnosticsMarkup, /inspector-address[^<]*<b>Q<\/b> · 2:1/);
  assert.ok(diagnosticsMarkup.indexOf('id="scanRateTitle"') < diagnosticsMarkup.indexOf('id="diagnosticsDeviceTitle"'));
  assert.doesNotMatch(diagnosticsMarkup, /id="readRuntimeDiagnostics" type="button" disabled/);
  assert.doesNotMatch(diagnosticsMarkup, /id="readStorageStatus"/);
  assert.match(english(diagnosticsMarkup), /<summary data-keyboard-input="allow">Reported capabilities<\/summary>/);
  delete context.state.hardware.info.basePerformanceFirmware;
  diagnosticsMarkup = vm.runInContext("diagnosticsPage()", context);
  assert.match(english(diagnosticsMarkup), /id="readRuntimeDiagnostics" type="button" disabled/);
  assert.doesNotMatch(diagnosticsMarkup, /Power-on Safe Mode/);
  const exportedCaptures = [];
  context.downloadJson = (...args) => exportedCaptures.push(args);
  context.state.hardware.info.customFirmware = "0.17.0.18";
  context.state.hardware.powerOnSafeMode = { safe: false, reason: "indeterminate", profile: 2, bank: 1, ordinal: 14 };
  context.state.hardware.powerOnSafeModeCapture = { cycles: 3, records: [{ key: "Esc", slot: 0, min: 1740, max: 1780 }] };
  diagnosticsMarkup = vm.runInContext("diagnosticsPage()", context);
  assert.match(english(diagnosticsMarkup), /Power-on detection indeterminate/);
  assert.match(english(diagnosticsMarkup), /Profile 3 · macOS · Physical key 14/);
  assert.match(english(diagnosticsMarkup), /1740–1780 raw/);
  assert.doesNotMatch(diagnosticsMarkup, /Safe Mode · Factory USB/);
  vm.runInContext("exportSafeModeCapture()", context);
  assert.equal(exportedCaptures[0][0], "ae64-power-on-safe-mode.json");
  assert.equal(exportedCaptures[0][1].status.profile, 2);
  assert.equal(exportedCaptures[0][1].acquisition.records[0].min, 1740);
  context.state.hardware.powerOnSafeMode = { safe: true, reason: "esc-space" };
  assert.match(english(vm.runInContext("diagnosticsPage()", context)), /Safe Mode · Factory USB/);
  assert.match(english(vm.runInContext("powerOnSafeModeUsbRestriction()", context)), /saved preference is preserved/);
  context.state.hardware.info.customFirmware = "0.17.2.56";
  context.state.hardware.powerOnSafeMode = { safe: false, reason: "normal" };
  diagnosticsMarkup = vm.runInContext("diagnosticsPage()", context);
  assert.match(english(diagnosticsMarkup), /Normal startup · Endgame USB/);
  assert.match(english(diagnosticsMarkup), /id="readEndgameDiagnostic"/);
  context.state.hardware.powerOnSafeMode = { safe: true, reason: "esc-space" };
  diagnosticsMarkup = vm.runInContext("diagnosticsPage()", context);
  assert.match(english(diagnosticsMarkup), /Safe Mode · Factory USB/);
  assert.doesNotMatch(diagnosticsMarkup, /id="readEndgameDiagnostic"/);
  context.state.hardware.info.customFirmware = "0.17.3.56";
  context.state.hardware.powerOnSafeMode = { safe: false, reason: "normal" };
  diagnosticsMarkup = vm.runInContext("diagnosticsPage()", context);
  assert.match(english(diagnosticsMarkup), /id="exportEp2Trace" type="button" >/);
  context.state.hardware.powerOnSafeMode = { safe: true, reason: "indeterminate" };
  diagnosticsMarkup = vm.runInContext("diagnosticsPage()", context);
  assert.match(english(diagnosticsMarkup), /Native USB fallback — Power-on detection indeterminate/);
  assert.match(english(diagnosticsMarkup), /id="exportEp2Trace" type="button" disabled/);
  const usbRequestCount = fetches.length;
  await assert.rejects(vm.runInContext("changeGamepadUsbDevice(true)", context), englishError(/Safe Mode hides Xbox/));
  assert.equal(fetches.length, usbRequestCount);
  context.state.hardware.info.customFirmware = "0.17.1.50";
  context.state.hardware.powerOnSafeMode = { safe: false, reason: "indeterminate" };
  diagnosticsMarkup = vm.runInContext("diagnosticsPage()", context);
  assert.match(english(diagnosticsMarkup), /hold Esc and Space fully down/);
  assert.doesNotMatch(diagnosticsMarkup, /Assigned key samples|Thresholds need startup captures/);
  context.state.hardware.powerOnSafeMode = { safe: true, reason: "esc-space" };
  assert.match(english(vm.runInContext("diagnosticsPage()", context)), /Safe Mode · Factory USB/);
  assert.match(english(vm.runInContext("powerOnSafeModeUsbRestriction()", context)), /saved preference is preserved/);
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
    const ripple = catalog.firmwares.find(e => e.factoryIdentity);
    for (const page of ["recovery", "firmware"]) {
      context.state.page = page;
      assert.deepEqual(visible(vm.runInContext("firmwarePage()", context)), hostedIds);
      for (const candidate of releases) {
        await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(candidate.id)})`, context);
        assert.equal(vm.runInContext("firmwareView.prepared.sha256", context), candidate.sha256);
        assert.equal(vm.runInContext("firmwareView.prepared.entry.kind", context), "custom");
      }
      await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(ripple.id)})`, context);
      assert.equal(vm.runInContext("firmwareView.prepared.sha256", context), ripple.sha256);
      assert.match(english(vm.runInContext("firmwarePage()", context)), /id="startFirmwareUpdate" disabled/);
      assert.match(english(vm.runInContext("firmwarePage()", context)), /firmwareRiskAcknowledgment/);
    }
    await chooseLocal(localFile(fs.readFileSync(path.join(root, "firmware", ripple.file)), "test.bin"));
    assert.equal(vm.runInContext("firmwareView.selectedId", context), ripple.id);
    assert.equal(starts.length, beforeLocal);
    const fetchCount = fetches.length;
    for (const id of ["v0.1.0.0-base-performance", ...retired]) {
      await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(id)})`, context);
      assert.equal(fetches.length, fetchCount);
      assert.equal(vm.runInContext("firmwareView.prepared", context), null);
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
    const ripple = catalog.firmwares.find(e => e.factoryIdentity);
    await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(ripple.id)})`, context);
    assert.equal(fetches.at(-1), context.document.baseURI + "firmware/" + ripple.file);
    assert.equal(vm.runInContext("firmwareView.prepared.entry.kind", context), "custom");
    assert.match(english(vm.runInContext("firmwarePage()", context)), /firmwareRiskAcknowledgment/);
    const beforeTests = starts.length;
    const correctFetch = context.fetch;
    const prepareTest = context.AE64Firmware.prepareTest;
    try {
      // A different download fails approval before a prepared image can reach review.
      context.fetch = () => correctFetch(live + "firmware/" + stable.file);
      await vm.runInContext("selectCatalogFirmware('v0.19.4-non-SOCDv2')",context);
      assert.equal(vm.runInContext("firmwareView.prepared",context),null);
      assert.match(english(vm.runInContext("firmwareView.selectionError",context)), /not approved/);
      context.fetch = correctFetch;
      // The page also checks the selected ID independently of the prepared digest.
      context.AE64Firmware.prepareTest = async (...args) => {
        const image = await prepareTest(...args);
        return { ...image, entry: { ...image.entry, id: retired.at(-1) } };
      };
      await vm.runInContext("selectCatalogFirmware('v0.19.4-non-SOCDv2')",context);
      assert.equal(vm.runInContext("firmwareView.prepared",context),null);
      assert.match(english(vm.runInContext("firmwareView.selectionError",context)), /differs from the selected build/);
    } finally { context.fetch = correctFetch; context.AE64Firmware.prepareTest = prepareTest; }
    for (const page of ["firmware", "recovery"]) {
      context.state.page = page;
      const html = english(vm.runInContext("firmwarePage()", context));
      assert.match(html, /Experimental builds/);
      assert.deepEqual(visible(html), hostedIds);
      for (const entry of F.experimentalBuilds) {
        await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(entry.id)})`, context);
        assert.equal(fetches.at(-1), context.document.baseURI + "firmware/" + entry.file);
        assert.equal(vm.runInContext("firmwareView.prepared.sha256",context), entry.sha256);
        assert.match(english(vm.runInContext("firmwarePage()",context)), /id="startFirmwareUpdate" disabled/);
        await chooseLocal(localFile(fs.readFileSync(path.join(root,"firmware",entry.file)), entry.file));
        assert.equal(vm.runInContext("firmwareView.prepared.entry.kind",context), "development");
      }
    }
    context.state.page = "firmware";
    await vm.runInContext("selectCatalogFirmware('v0.1.0.0-NzySL-Max')",context);
    assert.match(english(vm.runInContext("firmwarePage()",context)), /NzySL-Max-source\.zip/);
    context.window.AE64Firmware.sourceKitIncluded = false;
    assert.doesNotMatch(vm.runInContext("firmwarePage()",context), /NzySL-Max-source\.zip/);
    context.window.AE64Firmware.sourceKitIncluded = true;
    assert.equal(starts.length, beforeTests);
    const hosted = developmentBuild;
    const beforeHosted = starts.length;
    await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(hosted.id)})`, context);
    assert.equal(fetches.at(-1), context.document.baseURI + "firmware/" + hosted.file);
    assert.equal(vm.runInContext("firmwareView.prepared.sha256", context), hosted.sha256);
    const hostedMarkup = english(vm.runInContext("firmwarePage()", context));
    assert.doesNotMatch(hostedMarkup, /id="reviewFirmware" disabled/);
    assert.match(hostedMarkup, /id="startFirmwareUpdate" disabled/);
    assert.equal(starts.length, beforeHosted);
    assert.match(hostedMarkup, /id="openFirmwareHelp"/);
    assert.match(hostedMarkup, /Compare firmware/);
    assert.match(hostedMarkup, /<caption>Features by custom version<\/caption>/);
    assert.match(hostedMarkup, /<caption>Performance vs\. factory<\/caption>/);
    assert.match(hostedMarkup, /Factory v0\.1\.0\.0/);
    assert.match(hostedMarkup, /ADC filter, stable IRQ/);
    assert.match(hostedMarkup, /Calibrated Hall travel math, median/);
    assert.match(hostedMarkup, /958 \(−6\.6%\)/);
    assert.doesNotMatch(hostedMarkup, /data-factory-013-caution/);
    await vm.runInContext(`selectCatalogFirmware(${JSON.stringify(native.id)})`, context);
    assert.equal(vm.runInContext("firmwareView.prepared.sha256", context), native.sha256);
    assert.doesNotMatch(vm.runInContext("firmwarePage()", context), /id="reviewFirmware" disabled/);
    await chooseLocal(localFile(fs.readFileSync(path.join(root, "firmware", hosted.file)), path.basename(hosted.file)));
    assert.equal(vm.runInContext("firmwareView.prepared.sha256", context), hosted.sha256);
    vm.runInContext("bindFirmwarePage()", context);
    node("#openFirmwareHelp").listeners.click();
    assert.ok(node("#firmwareHelpDialog").open);
    node("#firmwareHelpDialog").close();
    context.state.hardware.info.customFirmware = "0.16.1.1";
    await node("#reviewFirmware").listeners.click();
    assert.equal(node("#firmwareUpgradeAdvice").classList.hidden, false);
    assert.match(english(node("#firmwareQualificationError").textContent), /v0\.16\.2 or newer/);
    assert.equal(english(start.textContent), "Recovery verification required");
    start.listeners.click();
    assert.equal(starts.length, beforeHosted);
    acknowledgment.checked = true;acknowledgment.listeners.change();start.listeners.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(starts.length, beforeHosted);
    assert.equal(start.disabled, true);
    node("#cancelFirmwareReview").listeners.click();
    // A keyboard already on a retired release can still upgrade to the current build.
    for (const version of ["0.17.5.2", "0.17.6.0", "0.19.3.0"]) {
      context.state.hardware.info.customFirmware = version;
      await node("#reviewFirmware").listeners.click();
      assert.equal(node("#firmwareUpgradeAdvice").classList.hidden, true);
      assert.equal(acknowledgment.disabled, false);
      assert.equal(start.disabled, true);
      node("#cancelFirmwareReview").listeners.click();
    }
    context.state.hardware.info.customFirmware = "0.16.2.0";
    await node("#reviewFirmware").listeners.click();
    assert.equal(node("#firmwareUpgradeAdvice").classList.hidden,true);
    acknowledgment.checked = true;acknowledgment.listeners.change();start.listeners.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(starts.length, beforeHosted + 1);
    assert.equal(starts.at(-1).entry.customFirmware, "0.19.4.1");
  } finally {
    if (previousLocation === undefined) delete globalThis.location;
    else globalThis.location = previousLocation;
  }
  // Older Endgame releases still require fresh proof.
  assert.equal(vm.runInContext('needsRecovery({customFirmware:"0.17.5.1"})', context), true);
  const protocol = context.AE64GamepadProtocol;
  const config = { pressedMax: 27000, releasedMin: 50000, mouseSpeed: 500, revision: 3 };
  const mockControls = {
    async raw(packet, { matcher }) {
      assert.equal(packet[1], protocol.CMD.QOL_CONTROLS);
      const data = new DataView(packet.buffer);
      if (packet[9]) {
        assert.equal(packet[9], 10);
        assert.equal(data.getUint32(10, true), config.revision);
        assert.equal(data.getUint16(14, true), config.pressedMax);
        assert.equal(data.getUint16(16, true), config.releasedMin);
        assert.equal(data.getUint16(18, true), 650);
      }
      const reply = new Uint8Array(64), snapshot = new DataView(reply.buffer);
      reply.set(packet.slice(0, 8));
      reply[9] = 16;
      reply[10] = 1;
      snapshot.setUint16(12, config.pressedMax, true);
      snapshot.setUint16(14, config.releasedMin, true);
      snapshot.setUint16(16, packet[9] ? 650 : config.mouseSpeed, true);
      snapshot.setUint32(18, packet[9] ? 4 : config.revision, true);
      snapshot.setUint16(22, 52009, true);
      snapshot.setUint16(24, 25739, true);
      assert.ok(matcher(reply));
      return reply;
    },
  };
  assert.deepEqual(await protocol.qolControls(mockControls), { ...config, esc: 52009, space: 25739 });
  assert.deepEqual(await protocol.qolControls(mockControls, { ...config, mouseSpeed: 650 }),
    { ...config, revision: 4, mouseSpeed: 650, esc: 52009, space: 25739 });
  await assert.rejects(protocol.qolControls(mockControls, { ...config, pressedMax: config.releasedMin }), englishError(/threshold/));
  context.state.hardware.info.customFirmware = "0.17.5.1";
  assert.match(english(vm.runInContext("diagnosticsPage()", context)), /name="pressedMax"/);
  assert.match(english(vm.runInContext("diagnosticsPage()", context)), /data-qol-raw="space"/);
  context.state.hardware.info.customFirmware = undefined;
  assert.doesNotMatch(vm.runInContext("diagnosticsPage()", context), /data-qol-raw=/);
  console.log("PASS: firmware review and risk acknowledgment, local image classification, image-switch race, hardware shortcut, runtime and storage diagnostics, and subpath URLs. No hardware accessed.");
}
main().catch((e) => { console.error(e);process.exitCode = 1; });
