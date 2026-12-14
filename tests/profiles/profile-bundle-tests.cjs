"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { AE64HidTransport } = require("../../protocol");
const gamepad = require("../../js/gamepad/protocol");

const saved = new Map(), notices = [];
let quota = false, nextId = 0;
const browser = {
  TextEncoder, TextDecoder, URL, AbortSignal, console,
  AE64_STORAGE_PREFIX: "ae64-reloaded:",
  AE64_PAGES_RELEASE: { id: "test-release" },
  localStorage: {
    getItem: (key) => saved.get(key) ?? null,
    setItem(key, value) {
      if (quota) throw new Error("Storage quota exceeded.");
      saved.set(key, value);
    },
  },
  crypto: { randomUUID: () => "profile-" + ++nextId },
  document: { baseURI: "https://example.test/_releases/current/", querySelector: () => null },
  addEventListener() {},
  render() {}, closeDialog() {},
  showToast(message) { notices.push(message); },
};
browser.window = browser;
vm.createContext(browser);
function run(source) { return vm.runInContext(source, browser); }
for (const file of [
  "protocol.js", "js/gamepad/model.js", "js/gamepad/protocol.js", "js/app/foundation.js", "js/app/firmware-capabilities.js",
  "js/app/macro.js", "js/app/fn-lighting.js", "js/app/mapping.js", "js/app/profile-files.js", "v2/inactive-profiles.js", "v2/remap-catalog.js",
]) run(fs.readFileSync(path.join(__dirname, "../..", file), "utf8"));

(async () => {
  const leasePackets = [];
  const device = { opened: true, async sendReport(_, bytes) {
    leasePackets.push(bytes);
    const reply = new Uint8Array(64);
    reply.set(bytes.slice(0, 8));
    transport.onInputReport({ data: new DataView(reply.buffer) });
  } };
  const transport = new AE64HidTransport(device);
  await gamepad.updateProfileWriteLease(transport, 2, 0x12345678, true);
  assert.deepEqual(Array.from(leasePackets[0].slice(8, 15)), [1, 5, 2, 0x78, 0x56, 0x34, 0x12]);
  transport.profileWriteGuard = (packet) => {
    if (packet[1] !== gamepad.CMD.PROFILE_WRITE_LEASE) throw new Error("Reservation expired");
  };
  await assert.rejects(transport.setKeyCode({ row: 1, col: 2 }, 0xf204, 3), /Reservation expired/);
  assert.equal(leasePackets.length, 1, "An expired guarded write must not reach HID");
  await gamepad.updateProfileWriteLease(transport, 2, 0x12345678, false);
  assert.deepEqual(Array.from(leasePackets[1].slice(8, 15)), [0, 5, 2, 0x78, 0x56, 0x34, 0x12]);
  run(`
    const matrix = Array.from({ length: 126 }, () => ({ r: 12, g: 34, b: 56, custom: true }));
    const bundleData = { format: "ae64-control-profile", version: 2, device: { vendorId: "1CA6", productId: "300A" },
      name: "Gaming", firmware: { family: "custom", version: "0.10.0.0", baseVersion: "0.1.0.0" }, systemMode: 0,
      profile: defaultProfile(), native: { advanced: [], macros: [] },
      custom: { fnLighting: Array.from({ length: 3 }, () => ({ enabled: true, colors: Array(126).fill("#123456") })),
        mainRgb: matrix, gamepad: AE64GamepadModel.emptyProfile() } };
    const custom = parseProfileBundle(bundleData);
    const factory = parseProfileBundle({ ...bundleData, name: "Typing", firmware: { family: "factory", version: "0.1.0.0", baseVersion: "0.1.0.0" }, sharedMain: matrix });
  `);
  const portable = run("profileImportPolicy(custom, factory)");
  assert.deepEqual(Object.keys(portable.custom), []);
  assert.equal(portable.sharedMain, undefined);
  assert.deepEqual(Array.from(portable.skipped), ["Fn RGB", "per-profile Main RGB", "gamepad"]);
  assert.deepEqual(Object.keys(portable.native), ["advanced", "macros"]);
  assert.deepEqual(Object.keys(run("profileImportPolicy(custom, custom).custom")), ["fnLighting", "mainRgb", "gamepad"]);
  assert.throws(() => run("profileImportPolicy(custom, factory, { swap: true })"), /same firmware family/);
  assert.throws(() => run("parseProfileBundle({ ...bundleData, device: { ...bundleData.device, productId: 'FFFF' } })"), /AE64 Pro/);
  assert.throws(() => run("parseProfileBundle({ ...bundleData, custom: { fnLighting: [{ enabled: true, colors: ['#fff'] }] } })"), /incomplete/);
  run(`
    const cycleProfile = { ...custom, firmware: { ...custom.firmware, version: "0.16.0.0" },
      profile: { ...custom.profile, keycodes: { ...custom.profile.keycodes,
        3: { ...custom.profile.keycodes[3], 0: PROFILE_CYCLE_KEYCODE } } } };
  `);
  assert.equal(run("cycleProfile.profile.keycodes[3][0]"), 0xf204);
  assert.equal(run("profileImportPolicy(cycleProfile, factory).profileCycle"), false);
  assert.ok(run("profileImportPolicy(cycleProfile, factory).skipped.includes('Profile Cycle key assignments')"));
  assert.equal(run("profileImportPolicy(cycleProfile, cycleProfile).profileCycle"), true);
  assert.equal(run('profileImportPolicy(cycleProfile, { ...cycleProfile, firmware: { ...cycleProfile.firmware, version: "0.17.0.0" } }).profileCycle'), true);
  assert.equal(run('profileImportPolicy(cycleProfile, { ...cycleProfile, firmware: { ...cycleProfile.firmware, version: "0.17.0.132" } }).profileCycle'), false);

  run(`
    const recoveryBundle = parseProfileBundle({ ...bundleData,
      firmware: { ...bundleData.firmware, version: "0.17.0.18" }, systemMode: 1,
      profile: { ...custom.profile, keycodes: { ...custom.profile.keycodes,
        0: { ...custom.profile.keycodes[0], 63: POWER_ON_SAFE_MODE_KEYCODE } } } });
  `);
  assert.equal(run("recoveryBundle.profile.keycodes[0][63]"), 0xf20b);
  assert.equal(run("profileImportPolicy(recoveryBundle, recoveryBundle).powerOnSafeMode"), true);
  assert.equal(run("profileImportPolicy(recoveryBundle, cycleProfile).powerOnSafeMode"), false);
  assert.ok(run("profileImportPolicy(recoveryBundle, factory).skipped.includes('Power-on Safe Mode key assignment')"));
  assert.throws(() => run("profileImportPolicy(recoveryBundle, { ...recoveryBundle, systemMode: 0 }, { swap: true })"), /Windows or macOS/);
  assert.throws(() => run(`profileImportPolicy({ ...recoveryBundle, profile: { keycodes: { 1: { 0: POWER_ON_SAFE_MODE_KEYCODE } } } }, recoveryBundle)`), /physical key on Main/);
  assert.throws(() => run(`profileImportPolicy({ ...recoveryBundle, profile: { keycodes: { 0: { 0: POWER_ON_SAFE_MODE_KEYCODE, 63: POWER_ON_SAFE_MODE_KEYCODE } } } }, recoveryBundle)`), /one key per profile and OS layout/);
  assert.equal(run("keys.every(({ id }) => powerOnSafeModeKeymapError({ 0: { [id]: POWER_ON_SAFE_MODE_KEYCODE } }) === '')"), true);
  assert.match(run("powerOnSafeModeKeymapError({ 0: { 64: POWER_ON_SAFE_MODE_KEYCODE } })"), /physical key on Main/);
  assert.equal(run("reloadedRemapGroups.find(({ id }) => id === 'firmware').keys[0].code"), 0xf20b);
  run(`
    state.transport = { connected: true };
    state.hardware.info = { customFirmware: "0.17.0.8" };
  `);
  assert.equal(run("mappingPickerEntries('firmware', 'safe mode').length"), 0);
  run(`
    state.hardware.info.customFirmware = "0.17.0.18";
    state.profile.layer = 2;
    state.selectedKeys = new Set([3]);
    applyMappingPickerKeycode(POWER_ON_SAFE_MODE_KEYCODE);
  `);
  assert.match(notices.at(-1), /physical key on Main/);
  assert.equal(run("mappingPickerEntries('firmware', 'safe mode')[0].code"), 0xf20b);
  run(`state.profile.layer = 0; state.selectedKeys = new Set([3, 4]); applyMappingPickerKeycode(POWER_ON_SAFE_MODE_KEYCODE);`);
  assert.match(notices.at(-1), /one key per profile and OS layout/);
  assert.equal(run("state.dirty.mapping.size"), 0);
  run(`state.selectedKeys = new Set([3]); applyMappingPickerKeycode(POWER_ON_SAFE_MODE_KEYCODE);`);
  assert.equal(run("state.profile.keycodes[0][3]"), 0xf20b);
  run(`state.selectedKeys = new Set([4]); applyMappingPickerKeycode(POWER_ON_SAFE_MODE_KEYCODE);`);
  assert.match(notices.at(-1), /Clear the existing assignment/);
  assert.equal(run("state.dirty.mapping.size"), 1);
  run(`state.profile = defaultProfile(); state.dirty.mapping.clear();`);


  run(`
    state.transport = { connected: true };
    state.hardware.info = { firmware: "0.1.0.0" };
    const incoming = addInactiveProfile(factory);
    const outgoing = parseProfileBundle({ ...factory, name: "Outgoing" });
    let attempts = 0, succeeded = false;
    withOnboardProfileRead = (_, slot, operation) => operation(state.transport);
    readOnboardProfileBundle = async () => ({ bundle: outgoing });
    stageProfileBundle = async (_, target, transport, slot, { beforeStage }) => beforeStage();
    globalThis.pendingChangeCount = () => 1;
    globalThis.applyChanges = async () => { attempts++; return succeeded; };
  `);
  assert.equal(run("driverStorage.getItem(inactiveProfileStorageKey)"), null, "Hosted release storage remains isolated from the library");
  quota = true;
  await run("swapInactiveProfile(incoming.id, 1)");
  assert.equal(run("attempts"), 0, "Never write to the board when the outgoing backup cannot be saved");
  assert.equal(run("inactiveProfiles().length"), 1);
  quota = false;
  await run("swapInactiveProfile(incoming.id, 1)");
  assert.equal(run("attempts"), 1);
  assert.deepEqual(Array.from(run("inactiveProfiles().map(({ bundle }) => bundle.name)")), ["Typing", "Outgoing"]);
  assert.match(notices.at(-1), /Both profiles are saved/);
  run("removeInactiveProfile(inactiveProfiles().at(-1).id); succeeded = true;");
  await run("swapInactiveProfile(incoming.id, 1)");
  assert.deepEqual(Array.from(run("inactiveProfiles().map(({ bundle }) => bundle.name)")), ["Outgoing"]);
  const typing = JSON.parse(fs.readFileSync(path.join(__dirname, "../../assets/profiles/typing.json"), "utf8"));
  browser.fetch = async (url) => {
    assert.equal(url.href, "https://example.test/_releases/current/assets/profiles/typing.json");
    return { ok: true, json: async () => typing };
  };
  run(`
    let slot = 2, restoreFailure = -1, draft = null, bank = 0;
    const restored = [], switched = [];
    state.profile.profileIndex = slot;
    state.transport = { connected: true, getCurrentConfig: async () => slot,
      getSystemMode: async () => bank, getConfigList: async () => [0, 1, 2, 3],
      async switchConfig(next) { switched.push(next); slot = next; } };
    const stop = () => {};
    Object.assign(globalThis, {
      pendingChangeCount: () => Number(Boolean(draft)), toolOperationBusy: () => state.profileRestoreInFlight,
      renderStatus: stop, showProgress: stop, hideProgress: stop, stopPolling: stop,
      stopProfilePolling: stop, startProfilePolling: stop, revertGamepadChange: stop,
      clearDirty: () => { draft = null; },
      reloadProfileFromDevice: async (selected) => { state.profile.profileIndex = selected; },
      applyChanges: async ({ restoringProfile }) => {
        if (!restoringProfile || !state.profileRestoreInFlight || draft.slot !== slot) throw new Error("Restore lost its slot reservation");
        if (slot === restoreFailure) return false;
        restored.push({ slot, name: draft.source.name });
        draft = null;
        return true;
      },
    });
    readOnboardProfileBundle = async (_, expected, options) => {
      if (expected !== slot || options?.includeShared) throw new Error("Read targeted the wrong slot or shared settings");
      return { bundle: factory };
    };
    stageProfileBundle = async (source, target, _, expected) => {
      draft = { source, slot: expected };
      const policy = profileImportPolicy(source, target.bundle);
      if (policy.sharedStrip || policy.sharedMain) throw new Error("Restore would overwrite shared overrides");
      return policy.skipped;
    };
  `);
  assert.equal(await run("restoreTypingProfiles(state.transport, 2, 0, false)"), true);
  assert.equal(run("JSON.stringify(restored)"), '[{"slot":2,"name":"Typing"}]');
  assert.equal(run("switched.length"), 0, "Current-only restore does not switch profile slots");
  assert.match(notices.at(-1), /Skipped Profile Cycle key assignments, Fn RGB, per-profile Main RGB, gamepad/);
  run("restored.length = 0;");
  assert.equal(await run("restoreTypingProfiles(state.transport, 2, 0, true)"), true);
  assert.equal(run("restored.map(x => x.slot).join()"), "2,0,1,3");
  assert.equal(run("slot"), 2, "An all-slot restore returns to the original active slot");
  run("restored.length = 0; restoreFailure = 1;");
  assert.equal(await run("restoreTypingProfiles(state.transport, 2, 0, true)"), false);
  assert.equal(run("restored.map(x => x.slot).join()"), "2,0", "An unverified write stops the batch");
  assert.equal(run("slot"), 2);
  assert.equal(run("draft"), null);
  assert.equal(run("state.profileRestoreInFlight"), false);
  assert.match(notices.at(-1), /did not verify slot 2/);
  run("restored.length = 0; bank = 1;");
  assert.equal(await run("restoreTypingProfiles(state.transport, 2, 0, false)"), false);
  assert.equal(run("restored.length"), 0);
  console.log("PASS: profile export format, compatibility, inactive swaps, Typing restore scopes, slot recovery, and partial failure isolation.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
