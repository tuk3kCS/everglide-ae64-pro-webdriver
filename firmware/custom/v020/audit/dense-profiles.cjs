"use strict";
// Offline JS ↔ linked RV32 bridge. The only transport is stdin/stdout.
// SPDX-License-Identifier: MIT
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {AE64HidTransport} = require("../../../../protocol.js");
const lines = require("node:readline").createInterface({input:process.stdin});
const replies = lines[Symbol.asyncIterator]();
async function exchange(line) {
  console.log(line);
  const reply = await replies.next();
  assert.ok(!reply.done, "RV32 bridge closed");
  return reply.value;
}
async function control(command) {
  assert.equal(await exchange(command), "ok");
}

const transport = Object.create(AE64HidTransport.prototype);
Object.defineProperty(transport, "connected", {value:true});
transport.transact = async packet => {
  const hex = await exchange(Buffer.from(packet).toString("hex"));
  assert.match(hex, /^[a-f0-9]{128}$/);
  return Uint8Array.from(Buffer.from(hex, "hex"));
};
// In place of wall time, run the linked scheduler at elapsed 0, 500 and 501.
transport.waitForNativeSave = () => control("save");

const browser = {
  transport, TextEncoder, TextDecoder, URL, AbortSignal, assert,
  AE64_STORAGE_PREFIX:"ae64-reloaded:", AE64_PAGES_RELEASE:{id:"offline"},
  localStorage:{getItem:()=>null}, document:{querySelector:id=>id==="#progressDetail"?{}:null}, addEventListener() {},
};
browser.window = browser;
vm.createContext(browser);
const run = (source, filename) => vm.runInContext(source, browser, {filename});
for (const file of [
  "protocol.js", "js/gamepad/model.js", "js/gamepad/protocol.js", "js/app/foundation.js",
  "js/app/firmware-capabilities.js", "js/app/macro.js", "js/app/fn-lighting.js",
  "js/app/mapping.js", "js/app/profile-files.js", "js/app/rappy.js", "js/app/mpt.js",
  "js/app/dks.js", "js/app/mt-end-toggle.js", "js/app/pages.js",
  "js/lighting/ns-led.js", "js/app/socd3.js", "js/app/profile-migration.js",
]) run(fs.readFileSync(path.resolve(__dirname, "../../../..", file), "utf8"), file);

async function main() {
  run(`
    state.transport = transport;
    const firmware = {family:"custom",version:"0.20.0.0",baseVersion:"0.1.3.0"};
    const session = {first:0,bank:0,firmware};
    function profile(slot) {
      const advanced = Array.from({length:21}, (_, group) =>
        AE64Protocol.socdTripleRows(group % 4).map(({order,mode}) => {
          const [id,...members] = order.map(n => 3*group+n);
          const keycodes = order.map(n => 4+slot+3*group+n);
          return {id,mode:10,members,keycodes,socdMode:mode,extra:20+slot};
        })).flat();
      const bundle = {
        format:"ae64-control-profile",version:2,device:{vendorId:"1CA6",productId:"300A"},
        name:"Dense " + slot, firmware, systemMode:0, profile:defaultProfile(),
        native:{advanced,macros:[]}, custom:{},
      };
      return {slot,bundle,switches:keys.map(()=>({axisV2Id:3,axisRangeMax:3600,axisCoefficient:150}))};
    }
    const backup = {format:migrationFormat,version:1,board:"0030000a",activeSlot:0,
                    profiles:migrationSlots.map(profile)};
    async function identify(slot) {
      state.hardware.info = await transport.getDeviceInfo();
      assert.equal(state.hardware.info.customFirmware, firmware.version);
      assert.equal(await transport.getCurrentConfig(), slot);
      assert.equal(transport.nativeAutosave, true);
    }
    async function restore(slot) {
      await identify(slot);
      const expected = parseMigration(backup,session)[slot].bundle.native.advanced;
      assert.equal(expected.length, 63);
      await writeTransferredAdvanced(transport,slot,expected);
    }
    async function verify(slot) {
      await identify(slot);
      const expected = parseMigration(backup.profiles[slot].bundle,{...session,first:slot})[0];
      assert.equal(expected.slot,slot);
      assert.equal(expected.bundle.native.advanced.length,63);
      for (const record of expected.bundle.native.advanced) {
        const value = await transport.getAdvancedKey(position(keys[record.id]));
        assert.ok(profileCoreEqual(profileAdvancedFromKeyboard(record.id,value),record),
                  "SOCD3 mismatch on slot " + slot + ", key " + record.id);
      }
    }
  `, "dense-fixture");
  for (const slot of [0,1,2,3]) {
    await control("write " + slot);
    await run("restore(" + slot + ")");
  }
  for (const slot of [2,1,0,3]) {
    await control("reload " + slot);
    await run("verify(" + slot + ")");
  }
  await control("done");
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => lines.close());
