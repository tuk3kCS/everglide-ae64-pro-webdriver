"use strict";

const { englishError } = require("../english.cjs");
// Exercise the real single-slot migration reader. Only the keyboard and UI shell are simulated.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const typing = require("../../assets/profiles/typing.json");
const { AE64HidTransport } = require("../../protocol.js");

function simulate(custom = false) {
  const noOp = () => {};
  const board = {
    connected: true, slot: 0, switches: [], macroPages: [],
    getConfigList: async () => [0, 1, 2, 3],
    getCurrentConfig: async () => board.slot,
    getSystemMode: async () => 0,
    async switchConfig(slot) { this.switches.push(slot); this.slot = slot; },
    async getConfigName(slot) { assert.equal(slot, this.slot); return "Board " + slot; },
    async getKeyLayout(layer, row) {
      return { layer, row, keycodes: Array(21).fill(0x0104 + this.slot + layer * 256) };
    },
    async getPerformance({row, col}) {
      return { ...typing.profile.performance[0], mode: 1, rtRelease: 0.123, axis: 4, calibrate: 2,
        axisV2Id: 100 + row, axisRangeMax: 3600, axisCoefficient: 120 + col };
    },
    getAdvancedKey: async () => ({mode: 4, keycode: 5, time: 180}),
    getMacroSpaceInfo: async () => ({count:16, capacity:1024}),
    getMacroMode: async macroId => ({macroId, valid:true, mode:4, actionCount:32, repeatCount:250}),
    getMacroActions: AE64HidTransport.prototype.getMacroActions,
    async getMacroData(macroId, page) {
      this.macroPages.push([macroId, page]);
      return Array.from({length:15}, (_,i) => ({
        pressed: (page * 15 + i) % 2 === 0, keycode: 4 + macroId, delay: 32767 - page * 15 - i
      }));
    },
    getLightingBase: async area => (area ? typing.profile.lighting.decorative : typing.profile.lighting).base,
    getLightingPalette: async area => Array.from({length:8},(_,i)=>({r:i, g:area, b:255, hue:16 * area + i})),
    readCustomLighting: async (rows, cols, area) => Array(rows * cols).fill({r:3,g:2,b:area,custom:true}),
    getReportRate: async () => 2,
    getLightingSleepTime: async () => 30,
    getShakeOptimization: async () => true,
    async transact([family, op, slot, chunk]) {
      assert.equal(family, 17);
      assert.equal(slot, this.slot);
      const reply = new Uint8Array(64);
      reply.set([family,op,slot,chunk,1,0,78,83,2]);
      if (op === 0) reply.set([this.ledDamaged ? 2 : 1,11,80,70,1],9);
      else if (op === 1) reply.fill(chunk,9,60);
      else if (op === 5) reply.set([0,0,78,83,2,90,70,80,83,1],4);
      else throw new Error("Unexpected LED write");
      return reply;
    }
  };
  const browser = {
    board, typing, console, TextEncoder, TextDecoder, clearTimeout, URL, AbortSignal, assert,
    localStorage: { getItem: () => null }, document: {querySelector: () => null},
    render:noOp, renderStatus:noOp, showProgress:noOp, hideProgress:noOp, stopPolling:noOp,
    stopProfilePolling:noOp, startProfilePolling:noOp, addEventListener:noOp,
    toolOperationBusy: () => false, pendingChangeCount: () => 0, keyAtFirmwarePosition:noOp
  };
  browser.window = browser;
  vm.createContext(browser);
  const run = code => vm.runInContext(code, browser);
  for (const file of ["protocol.js", "js/gamepad/model.js", "js/gamepad/protocol.js", "js/app/foundation.js",
    "js/app/firmware-capabilities.js", "js/app/macro.js", "js/app/fn-lighting.js", "js/app/mapping.js",
    "js/lighting/ns-led.js", "js/app/profile-files.js", "js/app/profile-migration.js"]) {
    run(fs.readFileSync(path.join(__dirname, "../..", file), "utf8"));
  }
  run(`
    state.transport = board;
    state.hardware.info = {boardId: 0x0030000a, firmware: "0.1.3.0", runMode: 0};
    state.profile.profileIndex = 0;
    state.profile.settings.systemMode = 0;
    state.autoApply = true;
  `);
  if (custom) run(`
    Object.assign(state.hardware.info, {customFirmware:"0.19.4.0", nsLed:true, nsLedMax:true});
    Object.assign(fnLightingView, {transport:board, caps:{verified:true,persistent:true,profiles:4,layers:3,rows:6,cols:21},
      mainCaps:{verified:true}, client:{async read(slot, layer) {
        assert.equal(slot, board.slot);
        return layer ? {enabled:true,colors:Array(126).fill("#11220" + layer),revision:4} : {matrix:typing.custom.mainRgb};
      }}});
    window.AE64GamepadProtocol = {...window.AE64GamepadProtocol,
      read: async () => ({config:typing.custom.gamepad, persistent:true, usbDeviceSwitch:true}),
      readUsbState: async () => ({enabled:true}), supportsRecovery: () => true,
      readRecovery: async () => ({mouseSpeed: 500, preference: 1, recoveryKeys:[1,2]})};
  `);
  const capture = (slot = 2) => run("visitMigrationSlots(migrationSession(), [{slot:" + slot + "}], false, {})");
  return {run, browser, board, capture};
}
const json = data => JSON.parse(JSON.stringify(data));

test("inactive cloud capture reads every supported block and returns to the starting slot", async () => {
  const {capture, board, run} = simulate(true);
  const data = json(await capture());
  assert.deepEqual(board.switches,[2,0]);
  assert.equal(run("state.profileRestoreInFlight"),false);
  assert.equal(data.name,"Board 2");
  assert.equal(data.firmware.version,"0.19.4.0");
  for (let layer = 0; layer < 4; layer++)
    assert.deepEqual(Object.values(data.profile.keycodes[layer]),Array(64).fill(0x0106 + 256 * layer));
  assert.equal(data.native.advanced.length,64);
  assert.equal(data.native.advanced[63].keycode,5);
  assert.equal(data.switches.length,64);
  assert.equal(data.switches[63].axisRangeMax,3600);
  assert.equal(data.profile.performance[63].mode,1);
  assert.equal(data.profile.performance[63].rtRelease,0.123);
  assert.equal(data.profile.performance[63].calibrate,undefined);
  assert.equal(data.native.macros.length,16);
  assert.equal(board.macroPages.length,48);
  for (const [i,m] of data.native.macros.entries()) {
    assert.equal(m.macroId,i);
    assert.equal(m.mode,4);
    assert.equal(m.repeatCount,250);
    assert.equal(m.actions.length,32);
    assert.deepEqual(m.actions[31],{pressed:false,keycode:i+4,delay:32736});
  }
  assert.equal(data.profile.lighting.palette[7],"#0700ff");
  assert.equal(data.profile.lighting.decorative.palette[7],"#0701ff");
  assert.deepEqual(data.profile.lighting.hues,[0,1,2,3,4,5,6,7]);
  assert.deepEqual(data.profile.lighting.decorative.hues,[16,17,18,19,20,21,22,23]);
  assert.deepEqual(data.custom.mainRgb,typing.custom.mainRgb);
  assert.equal(data.sharedMain,undefined);
  assert.equal(data.sharedStrip.length,38);
  assert.deepEqual(data.custom.fnLighting.map(f=>f.colors[125]),["#112201","#112202","#112203"]);
  assert.equal(data.custom.perLedRgb.colors[135],"#070707");
  assert.equal(data.custom.perLedRgb.fps,90);
  assert.equal(data.custom.perLedRgb.effect,11);
  assert.deepEqual(data.custom.gamepad,typing.custom.gamepad);
  assert.deepEqual(data.reference,{reportRate:2,sleepTime:30,shake:true,xboxEnabled:true,mouseSpeed:500,usbPreference:1});
});

test("factory firmware preserves shared RGB, distinguishes an empty bank from unsupported features", async () => {
  const {capture, board} = simulate();
  board.getMacroMode = async macroId => ({macroId, valid:macroId % 2 === 0, actionCount:0});
  const data = json(await capture(0));
  assert.deepEqual(board.switches,[]);
  assert.deepEqual(board.macroPages,[]);
  assert.deepEqual(data.native.macros,[]);
  assert.deepEqual(data.custom,{});
  assert.equal(data.sharedMain.length,126);
  assert.equal(data.sharedStrip.length,38);
});

test("unreadable or truncated supported data fails closed, including damaged LED storage", async () => {
  const cases = [
    board => { board.getMacroMode = async () => ({macroId:15, valid:false}); },
    board => { board.getMacroActions = async () => []; },
    board => { board.getKeyLayout = async () => ({layer:99}); },
    board => { board.getPerformance = async () => { throw new Error("sensor read failed"); }; },
    board => { board.getLightingPalette = async () => []; },
    board => { board.getShakeOptimization = async () => { throw new Error("reference read failed"); }; },
    board => { board.ledDamaged = true; },
    (_,run) => run("fnLightingView.client.read = async () => {throw new Error('Fn read failed')};"),
    (_,run) => run("AE64GamepadProtocol.read = async () => {throw new Error('gamepad read failed')};")
  ];
  for (const fail of cases) {
    const {capture,board,run} = simulate(true);
    fail(board,run);
    await assert.rejects(capture(), undefined, String(fail));
    assert.deepEqual(board.switches,[2,0]);
    assert.equal(run("state.profileRestoreInFlight"),false);
  }
});

test("malformed cloud reads name the failed block instead of saving defaults", async () => {
  const cases = [
    [/macro header/i, board => { board.getMacroMode = async macroId => ({macroId,valid:true}); }],
    [/macro header/i, board => { board.getMacroMode = async macroId => ({macroId,valid:true,actionCount:3841}); }],
    [/main lighting/i, board => { board.getLightingPalette = async () => Array(8).fill({g:0,b:4}); }],
    [/strip lighting/i, board => {
      const read = board.getLightingPalette;
      board.getLightingPalette = async area => area ? Array(8).fill({r:2,g:256,b:4}) : read(area);
    }],
    [/device preferences/i, board => { board.getReportRate = async () => undefined; }],
    [/device preferences/i, board => { board.getLightingSleepTime = async () => undefined; }],
    [/device preferences/i, board => { board.getShakeOptimization = async () => 1; }],
    [/device preferences/i, (_,run) => run("AE64GamepadProtocol.readRecovery = async () => ({mouseSpeed:500});")],
    [/device preferences/i, (_,run) => run("AE64GamepadProtocol.readUsbState = async () => ({});")],
    [/gamepad/i, (_,run) => run("AE64GamepadProtocol.read = async () => ({persistent:true});")],
    [/main RGB/i, (_,run) => run("fnLightingView.client.read = async () => ({revision:1});")],
    [/strip RGB/i, board => { board.readCustomLighting = async () => undefined; }],
    [/per LED RGB/i, (_,run) => run("AE64NSLed.client = () => ({read:async () => ({unavailable:true})});")]
  ];
  for (const [message,fail] of cases) {
    const {capture,board,run} = simulate(true);
    fail(board,run);
    await assert.rejects(capture(),englishError(message),String(fail));
    assert.deepEqual(board.switches,[2,0]);
    assert.equal(run("state.profileRestoreInFlight"),false);
  }
});

test("restore aborts before staging on cancellation, destination change, or failed backup, including with Auto Apply", async () => {
  for (const reason of ["cancel","changed","backup","cancel-return-failure"]) {
    const {capture,board,browser,run} = simulate();
    const bundle = await capture(0);
    let backups = 0, stages = 0, writes = 0;
    browser.entry = {slot:3,bundle,switches:bundle.switches};
    browser.stageProfileBundle = async () => { stages++; return []; };
    browser.applyChanges = async () => { writes++; return true; };
    browser.review = async () => {
      if (reason === "changed") board.slot = 1;
      if (reason === "cancel-return-failure") board.switchConfig = async () => { throw new Error("cannot return"); };
      return !reason.startsWith("cancel");
    };
    browser.backup = () => { backups++; throw new Error("local quota exhausted"); };
    const pending = run("visitMigrationSlots(migrationSession(),[entry],true,{review,backup})");
    if (reason === "cancel") assert.equal(await pending,null);
    else await assert.rejects(pending,englishError(reason === "changed" ? /changed/ : reason === "backup" ? /quota/ : /cannot return/));
    assert.equal(backups,reason === "backup" ? 1 : 0);
    assert.equal(stages,0);
    assert.equal(writes,0);
    assert.equal(board.slot,reason === "changed" ? 1 : reason === "cancel-return-failure" ? 3 : 0);
    assert.equal(run("state.profileRestoreInFlight"),false);
  }
});
