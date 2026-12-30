"use strict";
const { english, englishError } = require("../english.cjs");
// Actual connection/bootstrap code against simulated HID only.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const root = path.resolve(__dirname, "../..");
class Device {
  constructor({ mode = 255, bootCollection = true, board = 0x0030000a, safeMode = false, marker = [] } = {}) {
    this.vendorId = 0x1ca6;this.productId = 0x300a;this.board = board;this.mode = mode;this.safeMode = safeMode;this.opened = false;this.sent = [];
    this.collections = [{ usagePage: bootCollection ? 0xff80 : 0xffb0, usage: 1 }];this.listeners = new Set();
    this.marker = marker;
  }
  async open() { this.opened = true; }
  async close() { this.opened = false; }
  addEventListener(type, fn) { if (type === "inputreport") this.listeners.add(fn); }
  removeEventListener(type, fn) { if (type === "inputreport") this.listeners.delete(fn); }
  async sendReport(id, bytes) {
    assert.equal(id, 0);this.sent.push(Array.from(bytes));assert.notEqual(bytes[0], 8, "Connecting must never send firmware commands.");
    if (this.dropReply) return;
    if (this.mode === 255) assert.deepEqual(Array.from(bytes.slice(0, 2)), [1, 2], "Recovery only reads identity, never app settings or handshake.");
    const response = new Uint8Array(64);response.set(bytes.slice(0, 2));
    // Configuration reads echo the selector before the value at offset 3.
    if (bytes[0] === 2 && bytes[1] === 3) response[2] = bytes[2];
    if (bytes[0] === 1 && bytes[1] === 2) { new DataView(response.buffer).setUint32(4, this.board, false);response.set([0, 1, 0, 0], 8);response[16] = this.mode;response[17] = 47;response.set(this.marker, 48); }
    if (this.safeMode && bytes[0] === 1 && bytes[1] === 2)
      response.set([0x41, 0x45, 0x36, 0x34, 1, 0, 17, 0, 18], 48);
    if (bytes[0] === 0x10 && (bytes[1] === 0x3b || bytes[1] === 0x3c)) {
      assert.equal(this.safeMode, true, "The startup capture is attempted on the exact Safe Mode build.");
      assert.equal(bytes[8], 0); assert.equal(bytes[9], 0);
      const payload = bytes[1] === 0x3b ? [1, 0, 3, 0, 0, 0, 0, 0] : [1, 0, 0, 0, ...Array(24).fill(255)];
      response.set(bytes.slice(0, 8));
      response[9] = payload.length;
      response.set(payload, 10);
    }
    queueMicrotask(() => this.listeners.forEach((fn) => fn({ data: new DataView(response.buffer) })));
  }
}
function fixture() {
  const nodes = new Map(), hidListeners = new Map(), logs = [];let selected, authorized = [], requests = [], renders = 0, pendingTimers = new Set();
  function node(selector) {
    if (!nodes.has(selector)) {
      const classes = new Set();nodes.set(selector, { dataset: {}, textContent: "", value: 0, disabled: false, innerHTML: "", listeners: {},
        classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c), toggle: (c, on) => on ? classes.add(c) : classes.delete(c) },
        addEventListener(type, fn) { this.listeners[type] = fn; }, querySelectorAll: () => [], focus() {} });
    }
    return nodes.get(selector);
  }
  const no = () => {}, state = { transport: null, knownDevice: null, page: "overview", timers: {}, hardware: { info: null }, profile: {} };
  const storage = new Map();
  let showcase;
  const c = { state, console, URL, TextDecoder, Uint8Array, ArrayBuffer, DataView, queueMicrotask, clearTimeout,
    setTimeout: (fn, ms) => { const timer = setTimeout(fn, ms);pendingTimers.add(timer);return timer; },
    document: { baseURI: "https://example.test/driver/", querySelector: node, querySelectorAll: () => [], addEventListener: no,
      createElement: () => ({ listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; }, setAttribute: no,
        remove() { nodes.delete("#" + this.id); this.open = false; } }),
      body: { append: (element) => { nodes.set("#" + element.id, element); if (element.id === "firmwareShowcaseDialog") showcase = element; } } },
    localStorage: { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    openDialog: (dialog) => { dialog.open = true; },
    navigator: { hid: { getDevices: async () => authorized, requestDevice: async (options) => { requests.push(options);return selected ? [selected] : []; }, addEventListener: (type, fn) => hidListeners.set(type, fn) } },
    saveUI: {}, parkBeforeConnect: no, compareParkedDraft: no, detachSaveDraft: no, pauseAutoApply: no,
    window: null, stopPolling: no, stopTravelPolling: no, stopLightingPolling: no, resetCalibrationSession: no, resetFnLightingCapability: no,
    render: () => { renders++; }, renderStatus: no, log: (...args) => logs.push(args), dirtyCount: () => 0, esc: String,
    connected: () => Boolean(state.transport?.connected && !state.bootloaderConnected),
    powerOnSafeModeAvailable: (info) => info?.customFirmware === "0.17.0.18",
    requestApplyChanges: no, revertChanges: no, setAutoApply: no, switchProfile: no, openProfileRename: no,
    closeDialog: (dialog) => { dialog.open = false; dialog.listeners.close?.(); }, applyChanges: no,
    setLanguage: no, setTheme: no, importProfile: no, stopCalibration: no, renameProfile: no, keyboardHtml: () => "",
    loadLanguages: () => new Promise(no), loadSwitchCatalog: () => Promise.resolve(),
    scrollTo: no, addEventListener: no,
  };
  c.window = c;vm.createContext(c);
  for (const file of ["protocol.js", "js/gamepad/model.js", "js/gamepad/protocol.js", "js/firmware/flasher.js", "js/firmware/reconnect.js", "js/app/gamepad-page.js", "js/app/firmware-page.js", "js/app/scan-rate.js", "js/app/device.js", "app.js"]) vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), c);
  return { c, state, node, logs, run: (code) => vm.runInContext(code, c), choose: (d) => { selected = d; }, authorize: (d) => { authorized = d; }, requests,
    event: (type, device) => hidListeners.get(type)({ device }), dispose: () => pendingTimers.forEach(clearTimeout), renders: () => renders, showcase: () => showcase };
}
async function main() {
  const f = fixture();
  try {
    const boot = new Device();f.choose(boot);
    f.run("firmwareView.prepared={name:'old image'};firmwareView.selectedId='old.bin'");
    assert.equal(await f.run("connectKeyboard()"), true);
    assert.equal(f.state.page, "firmware");assert.equal(f.state.bootloaderConnected, true);assert.equal(f.state.transport.connected, true);
    assert.equal(f.run("firmwareView.prepared"), null);assert.equal(f.run("firmwareView.selectedId"), "");assert.equal(f.run("firmwareView.recoveryRequired"), true);
    assert.equal(f.state.connecting, false);assert.equal(f.requests.length, 1);assert.ok(f.requests[0].filters.some((filter) => filter.usagePage === 0xff80));
    assert.equal(boot.sent.length, 1);assert.match(english(f.run("firmwarePage()")), /Install firmware to finish recovering/);
    // An interrupted recovery session remains reconnectable and cannot claim completion.
    boot.opened = false;f.event("disconnect", boot);await Promise.resolve();
    assert.equal(f.state.transport, null);assert.equal(f.state.bootloaderConnected, true);assert.equal(f.state.page, "firmware");
    assert.equal(f.run("firmwareView.phase"), "error");assert.match(english(f.node("#firmwareDetail").textContent), /recovery keyboard disconnected/i);
    const replacement = new Device({ bootCollection: false });f.choose(replacement);
    assert.equal(await f.run("connectKeyboard()"), true);assert.equal(f.state.transport.device, replacement);assert.equal(f.state.page, "firmware");
    assert.equal(replacement.sent.length, 1);assert.equal(f.run("firmwareView.prepared"), null);
    f.state.page = "recovery";
    f.run("noteFirmwareRecoveryDisconnect()");
    assert.equal(f.state.page, "recovery", "Disconnects keep the standalone recovery route.");
    f.run("enterFirmwareRecovery(state.transport, {runMode:255})");
    assert.equal(f.state.page, "recovery", "Bootloader entry keeps the standalone recovery route.");
    f.state.page = "firmware";
    // Neither waiting stage exposes a manual selector; failures do expose reconnect.
    for (const phase of ["awaitingBoot", "writing", "awaitingApp"]) {
      f.c.testPhase = phase;f.run("firmwareView.waiting={mode:255};state.firmwareBusy=true;firmwareProgress({phase:testPhase})");
      assert.equal(f.node("#reconnectFirmware").classList.contains("hidden"), true);
    }
    f.run("state.firmwareBusy=false;firmwareProgress({phase:'error',detail:'Connection failed'})");
    assert.equal(f.node("#reconnectFirmware").classList.contains("hidden"), false);
    await f.state.transport.close();f.state.transport = null;f.state.knownDevice = null;f.state.bootloaderConnected = false;
    // A previously authorized recovery device is recognized automatically at startup.
    const authorized = new Device();f.authorize([new Device({ mode: 0, bootCollection: false }), authorized]);await f.run("detectKnownKeyboard()");
    assert.equal(f.state.page, "firmware");assert.equal(f.state.transport.device, authorized);assert.equal(f.requests.length, 2);
    // Replug event also recognizes recovery without another chooser.
    authorized.opened = false;f.event("disconnect", authorized);
    const replugged = new Device();f.event("connect", replugged);
    for (let i = 0; i < 10 && f.run("firmwareView.detecting"); i++) await new Promise(setImmediate);
    assert.equal(f.state.transport.device, replugged);assert.equal(f.state.page, "firmware");assert.equal(f.requests.length, 2);
    // Disconnect rejects an unanswered request immediately instead of waiting for its timeout.
    replugged.dropReply = true;const pending = f.state.transport.getDeviceInfo();await Promise.resolve();await Promise.resolve();
    f.event("disconnect", replugged);await assert.rejects(pending, englishError(/connection closed/i));
    f.state.knownDevice = null;f.state.bootloaderConnected = false;f.run("firmwareView.recoveryRequired=false");
    const wrong = new Device({ board: 123 });f.choose(wrong);assert.equal(await f.run("connectKeyboard()"), false);assert.equal(wrong.opened, false);assert.equal(wrong.sent.length, 1);
    assert.equal(f.showcase(), undefined, "Failed and recovery connections leave the firmware showcase unseen.");
    // Normal application connections still load settings after the identity preflight.
    Object.assign(f.c, { clone: (v) => JSON.parse(JSON.stringify(v)), rgbToHex: () => "#000000", firmwareKeyPositions: () => new Map(), defaultSocdDraft: () => ({}),
      keys: [], clearDirty() {}, maybeShowCalibrationRecommendation() {}, readKeymapLayer: async () => 0, readFnLayerTarget: async () => {}, readSelectedKey: async () => {},
      readAllPerformanceRecords: async () => {}, readAllAdvancedRecords: async () => {}, probeFnLighting: async () => {} });
    Object.assign(f.state.hardware, { performance: new Map(), keycodes: new Map(), advancedByKey: new Map() });f.state.profile = { layer: 0, lighting: { customEnabled: [], decorative: { customEnabled: [] } } };
    f.run("globalThis.AE64_PAGES_RELEASE={id:'release-a'}; localStorage.setItem('ae64-control-firmware-showcase-seen','true');");
    const app = new Device({ mode: 0, bootCollection: false });f.choose(app);assert.equal(await f.run("connectKeyboard()"), true, JSON.stringify(f.logs.slice(-3)));
    assert.equal(f.state.bootloaderConnected, false);assert.ok(app.sent.length > 1);assert.deepEqual(app.sent[0].slice(0, 2), [1, 2]);
    const showcase = f.showcase();
    assert.ok(showcase?.open);
    assert.match(english(showcase.innerHTML), /v0\.1\.0\.0-NS-LED.*v0\.1\.0\.0-NzySL-Max.*v0\.19\.1/);
    for (const html of [showcase.innerHTML, f.run("firmwarePage()")]) {
      assert.match(english(html), /The current stable release is v0\.16\. The v0\.16\.1 release is archived\./);
    }
    assert.equal(f.run("localStorage.getItem(FIRMWARE_SHOWCASE_RELEASE_KEY)"), "release-a");
    assert.equal(await f.run("connectKeyboard()"), true);
    assert.equal(f.showcase(), showcase, "Another successful connection does not reopen the showcase.");
    assert.equal(f.state.hardware.powerOnSafeMode, null);
    const qualification = new Device({ mode: 0, bootCollection: false, safeMode: true });
    f.choose(qualification);
    assert.equal(await f.run("connectKeyboard(null, { choose: true })"), true);
    assert.equal(english(f.state.hardware.powerOnSafeMode.reason), "indeterminate");
    assert.equal(f.state.hardware.powerOnSafeModeCapture.cycles, 0);
    assert.equal(qualification.sent.filter((bytes) => bytes[0] === 0x10 && bytes[1] === 0x3b).length, 1);
    assert.equal(qualification.sent.filter((bytes) => bytes[0] === 0x10 && bytes[1] === 0x3c).length, 1);
    f.choose(app);
    assert.equal(await f.run("connectKeyboard(null, { choose: true })"), true);
    assert.equal(f.state.hardware.powerOnSafeMode, null, "A later connection clears the previous boot status.");
    assert.equal(f.state.hardware.powerOnSafeModeCapture, null);
    showcase.returnValue = "close";
    showcase.listeners.close();
    assert.equal(f.run("firmwareShowcaseSeen=false; maybeShowFirmwareShowcase()"), false, "The same release stays dismissed after reload.");
    assert.equal(f.run("AE64_PAGES_RELEASE.id='release-b'; maybeShowFirmwareShowcase()"), true, "A new release shows the showcase again.");
    f.showcase().returnValue = "opt-out";
    f.showcase().listeners.close();
    assert.equal(f.run("localStorage.getItem(FIRMWARE_SHOWCASE_OPT_OUT_KEY)"), "true");
    assert.equal(f.run("AE64_PAGES_RELEASE.id='release-c'; firmwareShowcaseSeen=false; maybeShowFirmwareShowcase()"), false, "Opt-out is respected by later releases.");
    // Read real DeviceInfo markers and exercise the real calibration recommendation on the simulated device.
    f.run(fs.readFileSync(path.join(root, "js/app/live.js"), "utf8"));
    let calibrationByte = 0;
    Object.assign(f.c, {
      keys: [{ id: 0, n: "Esc" }], readKeymapLayer: async () => 1,
      readAllPerformanceRecords: async () => f.state.hardware.performance.set(0, { calibrate: calibrationByte }),
      readAllAdvancedRecords: async () => {}, readLightingProfiles: async () => {},
      stopPolling() {}, stopTravelPolling() {}, stopLightingPolling() {}, resetCalibrationSession() {},
    });
    f.state.calibrationPromptedProfiles = new WeakMap();
    const marker = (...version) => [65, 69, 54, 52, 1, ...version];
    const older = new Device({ mode: 0, bootCollection: false, marker: marker(0, 15, 1, 0) });
    const update = () => f.node("#firmwareUpdateRecommendationDialog");
    const calibration = () => f.node("#calibrationRecommendationDialog");
    const connect = async (device, options = "{ choose: true }") => {
      f.choose(device);
      assert.equal(await f.run(`connectKeyboard(null, ${options})`), true, JSON.stringify(f.logs.slice(-3)));
    };
    f.run("localStorage.setItem(FIRMWARE_SHOWCASE_OPT_OUT_KEY, 'false')");
    await connect(older);
    assert.ok(f.showcase().open);
    assert.ok(!update().open && !calibration().open);
    f.c.closeDialog(f.showcase());
    assert.ok(update().open && !calibration().open);
    assert.match(english(update().innerHTML), /v0\.15\.1/);
    assert.equal(f.run("maybeShowCalibrationRecommendation()"), false);
    const link = f.node('#sideNav button[data-page="firmware"]');
    link.click = () => { f.state.page = "firmware"; };
    update().returnValue = "firmware";
    f.c.closeDialog(update());
    assert.equal(f.state.page, "firmware");
    assert.ok(calibration().open);
    assert.match(english(f.node("#calibrationRecommendationDetail").textContent), /1 of 1/);
    f.c.closeDialog(calibration());
    assert.equal(f.run("maybeShowCalibrationRecommendation()"), false);
    for (const device of [app, new Device({ mode: 0, bootCollection: false, marker: marker(0, 16, 0, 0) }), qualification]) {
      await connect(device);
      assert.ok(!update().open && calibration().open, "Stock and recent custom builds skip the update and still check calibration.");
      f.c.closeDialog(calibration());
    }
    calibrationByte = 1;
    const base = new Device({ mode: 0, bootCollection: false, marker: [65, 69, 80, 66, 1, 0, 1, 0, 0] });
    f.c.baseDevice = base;
    assert.equal(await f.run("connectKeyboard(baseDevice, { silent: true })"), true);
    assert.match(english(update().innerHTML), /base-performance/);
    f.c.closeDialog(update());
    assert.ok(!calibration().open, "A saved calibration skips the last prompt.");
    await connect(older);
    assert.ok(update().open);
    f.event("disconnect", older);
    assert.ok(!update().open && !calibration().open, "Disconnecting dismisses device-specific recommendations.");
    console.log("PASS: recovery connection, identity-only preflight, reconnect prompts, and ordered showcase, update and calibration recommendations. No hardware accessed.");
  } finally { if (f.state.transport) await f.state.transport.close();f.dispose(); }
}
require("node:test").test("recovery connection and recommendations", { timeout: 10_000 }, main);
