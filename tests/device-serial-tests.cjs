"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { AE64HidTransport, decodeBasePerformanceFirmware } = require("../protocol.js");

// The retained manufacturer decoder is the evidence for the display format.
const factory = fs.readFileSync(path.join(__dirname, "../docs/firmware-research/protocol/evidence/P12.js.txt"), "utf8");
assert.match(factory, /sn:t\.slice\(17,29\)\.join\(""\)/);

async function decode(serial, { marker = [], board = 0x0a, runMode = 0, firmware = [0, 1, 0, 0] } = {}) {
  const packet = new Uint8Array(64);
  packet.set([1, 2, 0, 0, 0, 0x30, 0, 0x0a, 0, 1, 0, 0]);
  packet.set(serial, 17);
  packet[7] = board;
  packet.set(firmware, 8);
  packet[16] = runMode;
  packet.set(marker, 48);
  const transport = new AE64HidTransport(null);
  transport.transact = async (request) => {
    assert.deepEqual(request, [1, 2]);
    return packet;
  };
  return transport.getDeviceInfo();
}

(async () => {
  const mixed = Uint8Array.from([80, 54, 55, 66, 52, 53, 0, 128, 0, 0, 255, 7]);
  const info = await decode(mixed);
  assert.equal(info.serial, Array.from(mixed).join(""));
  assert.equal(info.serialHex, "50363742343500800000ff07");
  assert.equal(info.serial, "8054556652530128002557");
  assert.match(info.serial, /^\d+$/);
  assert.equal(info.boardIdHex, "0030000a");
  assert.equal(info.firmware, "0.1.0.0");
  assert.equal(info.firmwareDisplay, "0.1.0.0");
  assert.equal(info.customFirmware, null);
  assert.equal(info.basePerformanceFirmware, null);
  const baseMarker = [0x41, 0x45, 0x50, 0x42, 1, 0, 1, 0, 0];
  const basePerformance = await decode(mixed, { marker: baseMarker });
  assert.equal(basePerformance.basePerformanceFirmware, "v0.1.0.0-base-performance");
  assert.equal(basePerformance.firmwareDisplay, "v0.1.0.0-base-performance");
  assert.equal(basePerformance.firmware, "0.1.0.0");
  assert.equal(basePerformance.customFirmware, null);
  assert.equal(basePerformance.serial, info.serial);
  for (const options of [{ runMode: 255 }, { board: 0x0b }, { firmware: [0, 0, 8, 0] }])
    assert.equal((await decode(mixed, { marker: baseMarker, ...options })).basePerformanceFirmware, null);
  const alteredMarker = [...baseMarker];
  alteredMarker[4] = 2;
  assert.equal((await decode(mixed, { marker: alteredMarker })).basePerformanceFirmware, null);
  assert.equal(decodeBasePerformanceFirmware(new Uint8Array(63), 0x0030000a), null);
  const marker = [0x41, 0x45, 0x36, 0x34, 1, 0, 8, 1, 1];
  const custom = await decode(mixed, { marker });
  assert.equal(custom.firmware, "0.1.0.0");
  assert.equal(custom.serial, info.serial);
  assert.equal(custom.customFirmware, "0.8.1.1");
  assert.equal(custom.basePerformanceFirmware, null);
  assert.equal(custom.firmwareDisplay, "v0.8.1.1 custom based on v0.1.0.0");
  const experimental = await decode(mixed, { marker: [0x41, 0x45, 0x36, 0x34, 1, 0, 12, 0, 1] });
  assert.equal(experimental.customFirmware, "0.12.0.1");
  assert.equal(experimental.firmwareDisplay, "v0.12-experimental");
  const extended = await decode(mixed, { marker: [0x41, 0x45, 0x36, 0x34, 1, 0, 12, 0, 2] });
  assert.equal(extended.customFirmware, "0.12.0.2");
  assert.equal(extended.firmwareDisplay, "v0.12-ex-extended");
  const readback = await decode(mixed, { marker: [0x41, 0x45, 0x36, 0x34, 1, 0, 12, 0, 3] });
  assert.equal(readback.customFirmware, "0.12.0.3");
  assert.equal(readback.firmwareDisplay, "v0.12-ex-readback");
  const lowFlash = await decode(mixed, { marker: [0x41, 0x45, 0x36, 0x34, 1, 0, 12, 0, 4] });
  assert.equal(lowFlash.customFirmware, "0.12.0.4");
  assert.equal(lowFlash.firmwareDisplay, "v0.12-ex-lowflash");
  const lowReadback = await decode(mixed, { marker: [0x41, 0x45, 0x36, 0x34, 1, 0, 12, 0, 5] });
  assert.equal(lowReadback.customFirmware, "0.12.0.5");
  assert.equal(lowReadback.firmwareDisplay, "v0.12-ex-lowreadback");
  const tungBeo = await decode(mixed, { marker: [0x41, 0x45, 0x36, 0x34, 1, 0, 14, 0, 0] });
  assert.equal(tungBeo.customFirmware, "0.14.0.0");
  assert.equal(tungBeo.firmwareDisplay, "v0.14-Tung-beo");
  const hotfix = await decode(mixed, { marker: [0x41, 0x45, 0x36, 0x34, 1, 0, 14, 1, 0] });
  assert.equal(hotfix.customFirmware, "0.14.1.0");
  assert.equal(hotfix.firmwareDisplay, "v0.14.1-Tung-beo");
  const socdFn = await decode(mixed, { marker: [0x41, 0x45, 0x36, 0x34, 1, 0, 14, 2, 0] });
  assert.equal(socdFn.customFirmware, "0.14.2.0");
  assert.equal(socdFn.firmwareDisplay, "v0.14.2-Tung-beo");
  const hardening = await decode(mixed, { marker: [0x41, 0x45, 0x36, 0x34, 1, 0, 14, 3, 0] });
  assert.equal(hardening.customFirmware, "0.14.3.0");
  assert.equal(hardening.firmwareDisplay, "v0.14.3-Tung-beo");
  const diagnostics = await decode(mixed, { marker: [0x41, 0x45, 0x36, 0x34, 1, 0, 14, 4, 0] });
  assert.equal(diagnostics.customFirmware, "0.14.4.0");
  assert.equal(diagnostics.firmwareDisplay, "v0.14.4-Tung-beo");
  const scanRate = await decode(mixed, { marker: [0x41, 0x45, 0x36, 0x34, 1, 0, 14, 5, 0] });
  assert.equal(scanRate.customFirmware, "0.14.5.0");
  assert.equal(scanRate.firmwareDisplay, "v0.14.5-Tung-beo");
  const execution = await decode(mixed, { marker: [0x41, 0x45, 0x36, 0x34, 1, 0, 14, 6, 0] });
  assert.equal(execution.customFirmware, "0.14.6.0");
  assert.equal(execution.firmwareDisplay, "v0.14.6-Tung-beo");
  const keyboardExecution = await decode(mixed, { marker: [0x41, 0x45, 0x36, 0x34, 1, 0, 14, 7, 0] });
  assert.equal(keyboardExecution.customFirmware, "0.14.7.0");
  assert.equal(keyboardExecution.firmwareDisplay, "v0.14.7-Tung-beo");
  const lightingExecution = await decode(mixed, { marker: [0x41, 0x45, 0x36, 0x34, 1, 0, 15, 0, 0] });
  assert.equal(lightingExecution.customFirmware, "0.15.0.0");
  assert.equal(lightingExecution.firmwareDisplay, "v0.15");
  const rgbEncoding = await decode(mixed, { marker: [0x41, 0x45, 0x36, 0x34, 1, 0, 15, 1, 0] });
  assert.equal(rgbEncoding.customFirmware, "0.15.1.0");
  assert.equal(rgbEncoding.firmwareDisplay, "v0.15.1");
  const inputPipeline = await decode(mixed, { marker: [0x41, 0x45, 0x36, 0x34, 1, 0, 16, 0, 0] });
  assert.equal(inputPipeline.customFirmware, "0.16.0.0");
  assert.equal(inputPipeline.firmwareDisplay, "v0.16");
  for (const [variant, label] of [[0, "v0.17-endgame"], [7, "v0.17 USB transport comparison"], [8, "v0.17 Endgame Managed USB"], [12, "v0.17 timing comparison"], [18, "v0.17 Power-on Safe Mode"]]) {
    const endgame = await decode(mixed, { marker: [0x41, 0x45, 0x36, 0x34, 1, 0, 17, 0, variant] });
    assert.equal(endgame.customFirmware, `0.17.0.${variant}`);
    assert.equal(endgame.firmwareDisplay, label);
  }
  assert.equal((await decode(mixed, { marker, runMode: 255 })).customFirmware, null);
  assert.equal((await decode(mixed, { marker, board: 0x0b })).customFirmware, null);
  marker[4] = 2;
  assert.equal((await decode(mixed, { marker })).customFirmware, null);
  assert.equal((await decode([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1])).serial, "012345678901");
  assert.equal((await decode(Array(12).fill(0))).serial, "000000000000");
  assert.equal((await decode(Array(12).fill(255))).serial, "255".repeat(12));
  console.log("PASS: DeviceInfo serial, native version, custom build marker, stock fallback and recovery/unknown marker handling. No hardware accessed.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
