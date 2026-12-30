"use strict";

const { english, englishError } = require("../english.cjs");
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
browser.AE64Locale = { resolve: english };
browser.localeLiteral = require("../../js/app/i18n.js").localeLiteral;
browser.window = browser;
vm.createContext(browser);
function run(source) { return vm.runInContext(source, browser); }
for (const file of [
  "protocol.js", "js/gamepad/model.js", "js/gamepad/protocol.js", "js/app/foundation.js", "js/app/firmware-capabilities.js",
  "js/app/macro.js", "js/app/fn-lighting.js", "js/app/mapping.js", "js/app/profile-files.js", "v2/inactive-profiles.js", "v2/remap-catalog.js",
  "js/lighting/ns-led.js", "js/app/socd3.js", "js/app/profile-migration.js",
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
  assert.deepEqual(english(Array.from(portable.skipped)), ["Fn RGB", "per-profile Main RGB", "gamepad"]);
  assert.deepEqual(Object.keys(portable.native), ["advanced", "macros"]);
  assert.deepEqual(Object.keys(run("profileImportPolicy(custom, custom).custom")), ["fnLighting", "mainRgb", "gamepad"]);
  assert.throws(() => run("profileImportPolicy(custom, factory, { swap: true })"), englishError(/same firmware family/));
  assert.throws(() => run("parseProfileBundle({ ...bundleData, device: { ...bundleData.device, productId: 'FFFF' } })"), englishError(/AE64 Pro/));
  assert.throws(() => run("parseProfileBundle({ ...bundleData, custom: { fnLighting: [{ enabled: true, colors: ['#fff'] }] } })"), englishError(/incomplete/));
  run(`
    const cycleProfile = { ...custom, firmware: { ...custom.firmware, version: "0.16.0.0" },
      profile: { ...custom.profile, keycodes: { ...custom.profile.keycodes,
        3: { ...custom.profile.keycodes[3], 0: PROFILE_CYCLE_KEYCODE } } } };
  `);
  assert.equal(run("cycleProfile.profile.keycodes[3][0]"), 0xf204);
  run(`
    const v191 = { ...custom, firmware: {family:"custom", version:"0.19.1.0", baseVersion:"0.1.3.0"} };
    const newStock = { ...factory, firmware: {family:"factory",version:"0.1.3.0",baseVersion:"0.1.3.0"} };
    const session191 = { first:2, bank:0, firmware:v191.firmware };
    const previous = parseProfileBundle({ ...cycleProfile, firmware:{...cycleProfile.firmware,version:"0.17.5.2"},
      native:{advanced:[{id:2,mode:ADVANCED_MODE.TGL,keycode:4,time:100}],
        macros:[{macroId:1,mode:0,repeatCount:1,actions:[{pressed:true,delay:25,keycode:4},{pressed:false,delay:0,keycode:4}]}]} });
    const portable191 = profileImportPolicy(previous, v191, {migration:true});
    const led = {enabled:true,colors:Array(136).fill("#ffff00"),effect:12,brightness:40,speed:30,paint:false,fps:90};
    const backup = { format:migrationFormat,version:1,activeSlot:2,board:"0030000a",
      profiles:migrationSlots.map(slot=>({slot,bundle:previous,led,
        switches:keys.map(()=>({axisV2Id:3,axisRangeMax:3600,axisCoefficient:150}))})) };
  `);
  assert.equal(run("parseMigration(previous, session191)[0].slot"), 2);
  assert.equal(run("parseMigration(backup, session191)[3].bundle.custom.perLedRgb.fps"), 90);
  assert.equal(run("portable191.profileCycle && portable191.native.advanced.length === 1 && portable191.native.macros[0].actions.length === 2"), true);
  assert.deepEqual(Object.keys(run("portable191.custom")), ["fnLighting","mainRgb","gamepad"]);
  assert.equal(run("profileImportPolicy(factory, v191, {migration:true}).custom.mainRgb[1].g"), 34);
  assert.equal(run("profileImportPolicy(factory, newStock, {migration:true}).sharedMain[0].b"), 56);
  assert.deepEqual(english(Array.from(run("profileImportPolicy(previous, newStock, {migration:true}).skipped"))),
    ["Profile Cycle key assignments", "Fn RGB", "per-profile Main RGB", "gamepad"]);
  assert.equal(run("profileImportPolicy(previous, v191).native.macros"), undefined);
  assert.throws(() => run("profileImportPolicy(previous,v191,{swap:true})"), englishError(/inactive profile/i));
  assert.deepEqual(Object.keys(run("parseMigration(v191, {first:0,bank:0,firmware:factory.firmware})[0].bundle.custom")), []);
  run(`
    const fullCustom = parseProfileBundle({...v191,custom:{...v191.custom,perLedRgb:led}});
    const cleanStock = parseProfileForDestination({...fullCustom,custom:{...fullCustom.custom,perLedRgb:{future:3}}},newStock.firmware);
    const restricted = parseProfileBundle({...v191,native:{
      advanced:[{id:2,mode:ADVANCED_MODE.TGL,keycode:PROFILE_CYCLE_KEYCODE,time:20}],
      macros:[{macroId:1,mode:0,repeatCount:1,actions:[{pressed:true,delay:2,keycode:POWER_ON_SAFE_MODE_KEYCODE}]}]}});
  `);
  assert.deepEqual(Object.keys(run("cleanStock.custom")), []);
  assert.equal(run("cleanStock.skippedCustom.length"), 4);
  assert.equal(run("cleanStock.profile.lighting.base.mode === fullCustom.profile.lighting.base.mode"),true);
  assert.deepEqual(Object.keys(run("profileImportPolicy(restricted,newStock).native")),[]);
  assert.equal(run("profileImportPolicy(fullCustom,newStock).custom.perLedRgb"),undefined);
  assert.equal(run("parseProfileBundle(JSON.parse(JSON.stringify(fullCustom))).custom.perLedRgb.colors.length"),136);
  assert.equal(run("parseMigration(fullCustom,session191)[0].bundle.custom.perLedRgb.effect"),12);
  assert.equal(run("parseProfileBundle(v191).custom.perLedRgb"),undefined);
  run("state.hardware.info={nsLed:true,nsLedMax:true}");
  run(`
    const v194 = parseProfileBundle({...fullCustom,firmware:{...v191.firmware,version:"0.19.4.0"}});
    const v020 = parseProfileBundle({...fullCustom,firmware:{...v191.firmware,version:"0.20.0.0"}});
    const v020Non = parseProfileBundle({...fullCustom,firmware:{...v191.firmware,version:"0.20.0.1"}});
    const withoutTriples = parseProfileBundle({...fullCustom,firmware:{...v191.firmware,version:"0.19.4.1"}});
    const withTriple = {...v194,native:{...v194.native,advanced:[{mode:10}]}};
    const v193 = parseProfileBundle({...fullCustom,firmware:{...v191.firmware,version:"0.19.3.0"}});
    const v192 = parseProfileBundle({...fullCustom,firmware:{...v191.firmware,version:"0.19.2.0"}});
    const portable192 = profileImportPolicy(previous,v192,{migration:true});
  `);
  run(`
    const denseRecords = Array.from({length:21}, (_, g) =>
      AE64Protocol.socdTripleRows(g % 4).map(({order, mode}) => {
        const [id,...members] = order.map(i=>3*g+i);
        return {id,members,mode:10,keycodes:order.map(i=>3*g+i+4),socdMode:mode,extra:25};
      })).flat();
    const dense = {...v020,native:{...v020.native,advanced:denseRecords}};
    const denseBackup = {...backup,profiles:backup.profiles.map(({slot,switches})=>({slot,switches,bundle:dense}))};
    const session020 = {...session191,firmware:v020.firmware};
    const priorTransport=state.transport, priorInfo=state.hardware.info;
    state.transport={connected:true};
    state.hardware.info={boardId:0x0030000a,firmware:"0.1.3.0",runMode:0,customFirmware:"0.20.0.0"};
  `);
  assert.equal(run("parseMigration(dense,session020)[0].bundle.native.advanced.length"),63);
  assert.equal(run("parseMigration(denseBackup,session020).every(p=>p.bundle.native.advanced.length===63)"),true);
  assert.throws(()=>run("parseMigration(dense,session191)"),englishError(/three-key SOCD/));
  assert.throws(()=>run("parseMigration({...dense,native:{...dense.native,advanced:denseRecords.slice(1)}},session020)"),englishError(/incomplete three-key/));
  run(`
    const session020Non = {...session020,firmware:v020Non.firmware};
    const oneTriple = {...dense,native:{...dense.native,advanced:denseRecords.slice(0,3)}};
    const dormantBackup = {...dense,firmware:v020Non.firmware};
  `);
  assert.equal(run("parseMigration(dormantBackup,session020)[0].bundle.native.advanced.length"),63);
  run("Object.assign(state.hardware.info,{customFirmware:v020Non.firmware.version,nsLed:true,nsLedMax:true});");
  assert.throws(()=>run("parseMigration(oneTriple,session020Non)"),englishError(/three-key SOCD/));
  assert.throws(()=>run("parseMigration(denseBackup,session020Non)"),englishError(/three-key SOCD/));
  assert.equal(run("parseMigration(v020,session020Non)[0].bundle.custom.perLedRgb.fps"),90);
  assert.throws(()=>run("profileImportPolicy(oneTriple,v020Non)"),englishError(/three-key SOCD/));
  assert.throws(()=>run("profileImportPolicy(oneTriple,v020Non,{swap:true})"),englishError(/three-key SOCD/));
  assert.equal(run("profileImportPolicy(v020,v020Non,{swap:true}).custom.perLedRgb.fps"),90);
  assert.equal(run("profileImportPolicy(dormantBackup,v020).native.advanced.length"),63);
  run(`
    const session0201 = {...session020,firmware:{...v020.firmware,version:"0.20.1.0"}};
    const session0201Non = {...session020,firmware:{...v020Non.firmware,version:"0.20.1.1"}};
    state.hardware.info.customFirmware=session0201.firmware.version;
  `);
  assert.equal(run("parseMigration(denseBackup,session0201).every(p=>p.bundle.native.advanced.length===63)"),true);
  run("state.hardware.info.customFirmware=session0201Non.firmware.version;");
  assert.throws(()=>run("parseMigration(oneTriple,session0201Non)"),englishError(/three-key SOCD/));
  assert.throws(()=>run("profileImportPolicy(oneTriple,session0201Non,{swap:true})"),englishError(/three-key SOCD/));
  assert.equal(run("parseMigration(v020,session0201Non)[0].bundle.custom.perLedRgb.fps"),90);
  run("state.transport=priorTransport;state.hardware.info=priorInfo;");
  assert.deepEqual(run("profileImportPolicy(v020,v194,{swap:true}).custom"),run("profileImportPolicy(v194,v020,{swap:true}).custom"));
  assert.equal(run("profileImportPolicy(v194,v020,{swap:true}).custom.perLedRgb.fps"),90);
  assert.equal(run("profileImportPolicy(withTriple,v020).native.advanced[0].mode"),10);
  assert.throws(() => run("profileImportPolicy(withTriple,withoutTriples)"), englishError(/three-key SOCD/));
  assert.throws(() => run("profileImportPolicy(withTriple,withoutTriples,{swap:true})"), englishError(/three-key SOCD/));
  assert.equal(run("profileImportPolicy(v194,withoutTriples,{swap:true}).custom.perLedRgb.fps"),90);
  assert.equal(run("profileImportPolicy(v192,v193,{swap:true}).custom.perLedRgb.fps"),90);
  assert.equal(run("profileImportPolicy(v193,v194,{swap:true}).custom.perLedRgb.fps"),90);
  assert.equal(run("profileHasCurves(v194.firmware.version)"),true);
  assert.equal(run("profileHasCurves(v193.firmware.version)"),true);
  assert.equal(run("JSON.stringify(portable192) === JSON.stringify(portable191)"),true);
  assert.equal(run("NS_LED_RATE_FIRMWARE.has(v192.firmware.version) && profileHasCurves(v192.firmware.version)"),true);
  assert.equal(run("profileImportPolicy(fullCustom,v192,{swap:true}).custom.perLedRgb.fps"),90);
  assert.equal(run("profileImportPolicy(v192,fullCustom,{swap:true}).custom.perLedRgb.fps"),90);
  assert.equal(run("profileImportPolicy(fullCustom,fullCustom).custom.perLedRgb.fps"),90);
  assert.equal(run("profileImportPolicy(fullCustom,{...fullCustom,custom:{perLedRgb:{}}}).custom.perLedRgb.fps"),undefined);
  run("state.hardware.info=null");
  assert.throws(() => run("parseMigration(backup,{...session191,bank:1})"), englishError(/Windows/));
  assert.throws(() => run("parseMigration({...backup,board:'other'},session191)"), englishError(/AE64/));
  assert.throws(() => run("parseMigration({...backup,profiles:backup.profiles.slice().reverse()},session191)"), englishError(/slots/));
  assert.throws(() => run("parseMigration({...backup,profiles:backup.profiles.slice(1)},session191)"), englishError(/incomplete/));
  assert.throws(() => run("profileLed({...led,fps:240})"), englishError(/Per LED/));
  assert.throws(() => run("profileLed({...led,colors:led.colors.slice(1)})"), englishError(/incomplete/));
  await assert.rejects(run("validateProfileTransfer(portable191,{macroSpace:{count:16,capacity:16}}, {})"), englishError(/macro space/));
  run(`
    const travelPolicy = {native:{},custom:{gamepad:{...AE64GamepadModel.defaults(), mode:"controller", transport:"xinput"}}};
    const forecast = {gamepad:{transports:{xinput:true}}, performance:{0:{axisRangeMax:3000}},
      switchChanges:new Map([[0,{axisRangeMax:4000}]])};
    globalThis.gamepadPhysicalKey=()=>({id:0});
  `);
  await run("validateProfileTransfer(travelPolicy,forecast,{})");
  run("forecast.switchChanges.set(0,{axisRangeMax:1000})");
  await assert.rejects(run("validateProfileTransfer(travelPolicy,forecast,{})"), englishError(/travel|limit|range|exceed/i));
  run("forecast.gamepad.transports.xinput=false");
  await assert.rejects(run("validateProfileTransfer(travelPolicy,forecast,{})"), englishError(/controller type/));
  assert.equal(run("profileImportPolicy(cycleProfile, factory).profileCycle"), false);
  assert.ok(english(run("profileImportPolicy(cycleProfile, factory).skipped")).includes('Profile Cycle key assignments'));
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
  assert.ok(english(run("profileImportPolicy(recoveryBundle, factory).skipped")).includes('Power-on Safe Mode key assignment'));
  assert.throws(() => run("profileImportPolicy(recoveryBundle, { ...recoveryBundle, systemMode: 0 }, { swap: true })"), englishError(/Windows or macOS/));
  assert.throws(() => run(`profileImportPolicy({ ...recoveryBundle, profile: { keycodes: { 1: { 0: POWER_ON_SAFE_MODE_KEYCODE } } } }, recoveryBundle)`), englishError(/physical key on Main/));
  assert.throws(() => run(`profileImportPolicy({ ...recoveryBundle, profile: { keycodes: { 0: { 0: POWER_ON_SAFE_MODE_KEYCODE, 63: POWER_ON_SAFE_MODE_KEYCODE } } } }, recoveryBundle)`), englishError(/one key per profile and OS layout/));
  assert.equal(run("keys.every(({ id }) => powerOnSafeModeKeymapError({ 0: { [id]: POWER_ON_SAFE_MODE_KEYCODE } }) === '')"), true);
  assert.match(english(run("powerOnSafeModeKeymapError({ 0: { 64: POWER_ON_SAFE_MODE_KEYCODE } })")), /physical key on Main/);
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
  assert.match(english(notices.at(-1)), /physical key on Main/);
  assert.equal(run("mappingPickerEntries('firmware', 'safe mode')[0].code"), 0xf20b);
  run(`state.profile.layer = 0; state.selectedKeys = new Set([3, 4]); applyMappingPickerKeycode(POWER_ON_SAFE_MODE_KEYCODE);`);
  assert.match(english(notices.at(-1)), /one key per profile and OS layout/);
  assert.equal(run("state.dirty.mapping.size"), 0);
  run(`state.selectedKeys = new Set([3]); applyMappingPickerKeycode(POWER_ON_SAFE_MODE_KEYCODE);`);
  assert.equal(run("state.profile.keycodes[0][3]"), 0xf20b);
  run(`state.selectedKeys = new Set([4]); applyMappingPickerKeycode(POWER_ON_SAFE_MODE_KEYCODE);`);
  assert.match(english(notices.at(-1)), /Clear the existing assignment/);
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
  assert.match(english(notices.at(-1)), /Both profiles are saved/);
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
  assert.match(english(notices.at(-1)), /Skipped Profile Cycle key assignments, Fn RGB, per-profile Main RGB, gamepad/);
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
  assert.match(english(notices.at(-1)), /did not verify slot 2/);
  run("restored.length = 0; bank = 1;");
  assert.equal(await run("restoreTypingProfiles(state.transport, 2, 0, false)"), false);
  assert.equal(run("restored.length"), 0);
  console.log("PASS: profile export format, compatibility, inactive swaps, Typing restore scopes, slot recovery, and partial failure isolation.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
