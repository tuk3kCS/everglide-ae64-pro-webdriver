"use strict";
// Wire agreement between the real browser encoder/decoder and the RV32
// dispatch fixtures. Only the transaction sequence number is transport-local.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const protocol = require("../../js/gamepad/protocol.js");
const firmware = require("../../js/firmware/flasher.js");

async function check(entry) {
  const file = join(__dirname, "../../firmware", entry.file);
  const hash = createHash("sha256").update(readFileSync(file)).digest("hex");
  const fixture = JSON.parse(readFileSync(join(__dirname, "../../firmware/custom/ae64-xinput/candidates",entry.id,"linked-qol-dispatch.json")));
  assert.equal(hash, entry.sha256);
  if (entry.customFirmware === "0.16.2.0") assert.deepEqual(fixture.legacy_threshold_readback, [65535,65535]);
  assert.equal(hash, fixture.candidate_sha256);
  const identity = { boardId: firmware.BOARD, runMode: 0, customFirmware: entry.customFirmware };
  const disconnect = new Error("Modeled reset");
  const wire = { raw: async (packet, options) => {
    const reply = Uint8Array.from(Buffer.from(fixture.readback_hex, "hex"));
    if (packet[9]) {
      const expected = Uint8Array.from(Buffer.from(fixture.restart_hex, "hex"));
      expected[3] = packet[3];
      assert.deepEqual(packet, expected);
      throw disconnect;
    }
    reply[3] = packet[3];
    assert.ok(options.matcher(reply));
    return reply;
  }};
  const result = await firmware.verifyRecovery(wire, identity);
  assert.equal(result.active, identity.customFirmware === "0.16.2.0" ? 1 : 2);
  assert.deepEqual([result.progress, result.revision, result.pressedMax, result.releasedMin, result.mouseSpeed,
    result.esc, result.space, result.preference], [3, 7, 27000, 50000, 750, 52100, 52100, 2]);
  await assert.rejects(protocol.requestRecoveryRestart(wire, identity, result), err => err === disconnect);
}

async function main() {
  globalThis.location = new URL("http://localhost/");
  const candidates = require("../../firmware/catalog.json").firmwares.filter(e => protocol.supportsRecovery({boardId:firmware.BOARD,runMode:0,customFirmware:e.customFirmware}));
  // Installed v0.17 keyboards still need recovery support after removal from the picker.
  const retired = [
    {
      "id": "v0.17.5.2-Endgame",
      "file": "AE64-Pro-v0.17.5.2-Endgame.bin",
      "customFirmware": "0.17.5.2",
      "sha256": "57775eb0a775a7788a6dae6a22b0821db3e31334a42bb1240b97572fc2d9e63d"
    },
    {
      "id": "v0.17.6-beta",
      "file": "AE64-Pro-v0.17.6-beta.bin",
      "customFirmware": "0.17.6.0",
      "sha256": "349b46965be7beea0bfa934030e98f9524d72ccea1ba21f419213105fb6cd014"
    }
  ];
  for (const entry of retired) {
    assert.ok(protocol.supportsRecovery({boardId:firmware.BOARD,runMode:0,customFirmware:entry.customFirmware}));
    assert.ok(!candidates.some(e => e.id === entry.id));
    candidates.push(entry);
  }
  assert.equal(candidates.length, 3);
  for (const candidate of candidates) await check(candidate);
  console.log("PASS: three exact linked RV32 replies, qualification checks and restart packets agree with Web Driver.");
}
main().catch(err => { console.error(err); process.exitCode = 1; });
