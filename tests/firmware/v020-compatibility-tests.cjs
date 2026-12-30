"use strict";
const { englishError } = require("../english.cjs");
// Offline only. No HID device, update command or network connection.
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const protocol = require("../../protocol.js");
const gp = require("../../js/gamepad/protocol.js");
const updater = require("../../js/firmware/flasher.js");
const positions = [{ row: 1, col: 2 }, { row: 2, col: 1 }, { row: 2, col: 3 }];
const triple = { positions, keycodes: [26, 4, 7], socdMode: 2, extra: 50 };
const deviceInfo = (version, base = 3) => {
  const r = new Uint8Array(64);
  r.set([1, 2, 0, 0, 0, 0x30, 0, 10, 0, 1, base, 0]);
  r.set([1,2,3,4,5,6,7,8,9,10,11,12], 17);
  if (version) r.set([65,69,54,52,1,...version.split(".").map(Number)], 48);
  return r;
};

async function fixture(reply) {
  const device = Object.create(protocol.AE64HidTransport.prototype), packets = [];
  device.transact = async request => {
    assert.ok(request[0] >= 1 && request[0] <= 7, "Only OEM settings families expected");
    packets.push(Buffer.from(request).toString("hex"));
    if (request[0] === 1) return reply;
    return Uint8Array.from(request);
  };
  const info = await device.getDeviceInfo(), reconnect = updater.decodeInfo(reply);
  assert.equal(info.customFirmware, reconnect.customFirmware);
  assert.equal(!!info.nsLedMax, !!reconnect.nsLedMax);
  const context = vm.createContext({ AE64Protocol: protocol, window: { AE64GamepadProtocol: gp },
    state: { hardware: {info}, transport: {connected:true} }, connected: () => true });
  for (const file of ["firmware-capabilities", "recovery-setup", "diagnostics", "socd3"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../../js/app/" + file + ".js"), "utf8"), context);
  const features = Array.from(vm.runInContext(`[
    onboardRecoverySetup(), recoveryAvailable(), qolAvailable(), developmentDiagnosticsAvailable(state.hardware.info),
    profileCycleAvailable(), NS_LED_RATE_FIRMWARE.has(state.hardware.info.customFirmware),
    MANAGED_USB_FIRMWARE.has(state.hardware.info.customFirmware), supportsTriple()
  ]`, context));
  return { info, reconnect, features, device, packets };
}

async function oemSettings(version, triples = true) {
  const { info, reconnect, features, device, packets } = await fixture(deviceInfo(version));
  assert.equal(info.customFirmware, version);
  assert.equal(info.firmware, "0.1.3.0");
  assert.equal(reconnect.serial, "0102030405060708090a0b0c");
  assert.equal(device.nativeAutosave, true);
  assert.equal(gp.supportsNativeDiagnostics(info), !!version);
  assert.deepEqual(features, [...Array(7).fill(!!version), triples]);
  if (version) {
    assert.equal(info.uidHex, reconnect.serial);
    assert.equal(info.nsLedMax, true);
    assert.equal(info.nsLed, true);
    assert.equal(updater.requiresRecovery(reconnect), true);
    if (triples) assert.ok(info.firmwareDisplay.startsWith("v" + version.replace(/(\.0)+$/, "")));
    else assert.ok(info.firmwareDisplay.startsWith("v" + version.slice(0,-2).replace(/\.0$/, "") + "-non-SOCDv2"));
  }
  await device.setSystemMode(0);
  await device.setKeyCode(positions[0], 0, 2);
  await device.setPerformance(positions[0], {mode:2, normalPress:1, normalRelease:1, rtFirstTouch:1,
    rtPress:0.1, rtRelease:0.2, pressDeadStroke:0.1, releaseDeadStroke:0.3});
  await device.setLightingBase({open:true, openMode:3, mode:1, brightness:2, speed:3});
  if (triples) await device.setSocdTriple(triple);
  else await assert.rejects(device.setSocdTriple(triple), englishError(/unavailable/));
  const macro = { macroId:2, valid:true, actionCount:3, repeatCount:4, mode:1 };
  assert.deepEqual(await device.setMacroMode(macro), macro);
  await device.saveParameters(protocol.SAVE_GROUP.LAYOUT); // Native autosave sends no global save.
  return packets;
}

(async () => {
  const stock = await oemSettings(null);
  assert.deepEqual(stock, [
    "0102", "02040200", "03040201020000", "0402010202e803e803e8036400c80064002c010000000000000000",
    "05020000030102030000", "060201020a020102031a0004000700320002",
    "060202010a0102020304001a000700320001", "060202030a02010102070004001a00320002", "070202010300040001"
  ]);
  for (const version of ["0.19.4.0","0.19.5.0","0.20.0.0","0.20.1.0"])
    assert.deepEqual(await oemSettings(version), stock);
  for (const version of ["0.19.4.1","0.20.0.1","0.20.1.1"])
    assert.deepEqual(await oemSettings(version, false), stock.filter(p => !p.startsWith("0602")));
  for (const version of ["0.19.5.0","0.20.0.0","0.20.0.1","0.20.1.0","0.20.1.1"]) {
    const wrongBase = await fixture(deviceInfo(version, 0));
    assert.equal(wrongBase.info.customFirmware, null);
    assert.ok(!wrongBase.features.some(Boolean));
    for (const [index,value] of [[7,9],[16,255],[52,2]]) {
      const r = deviceInfo(version); r[index] = value;
      const {info} = await fixture(r);
      assert.equal(info.customFirmware, null);
      assert.equal(gp.supportsRecovery(info), false);
    }
    const entries = updater.experimentalBuilds.filter(e => e.customFirmware === version);
    assert.equal(entries.length, ["0.20.1.0", "0.20.1.1"].includes(version) ? 1 : 0);
    for (const e of entries) {
      assert.equal(e.kind, "development");
      assert.equal(e.listingGroup, version === "0.20.1.0" ? "custom" : "experimental");
      assert.ok(updater.requiresRecovery(e));
    }
    assert.notEqual(updater.endgame194.customFirmware, version);
  }
  for (const version of ["0.20.0.2", "0.20.1.2", "0.20.2.0", "0.20.2.1"]) {
    const unknown = await fixture(deviceInfo(version));
    assert.ok(!unknown.features.slice(0,7).some(Boolean));
    assert.equal(unknown.info.nsLedMax, undefined);
    assert.equal(unknown.info.uidHex, undefined);
  }
  // Re-reading identity on the same transport must reset the write gate.
  const reply = deviceInfo("0.20.0.1");
  const {device, packets} = await fixture(reply);
  await assert.rejects(device.setSocdTriple(triple), englishError(/unavailable/));
  assert.deepEqual(packets, ["0102"]);
  reply.set(deviceInfo("0.20.0.0"));
  await device.getDeviceInfo();
  await device.setSocdTriple(triple);
  assert.deepEqual(packets.slice(2), stock.filter(p => p.startsWith("0602")));
  console.log("PASS v0.20 identity, exact capability gates, reconnect and OEM settings wire parity");
})().catch(e => { console.error(e); process.exitCode = 1; });
