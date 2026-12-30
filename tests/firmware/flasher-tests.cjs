"use strict";
const { englishError } = require("../english.cjs");
// All devices below are in-memory simulations. Never opens a USB/HID device.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), os = require("node:os"), crypto = require("node:crypto");
const F = require("../../js/firmware/flasher.js"), { AE64HidTransport } = require("../../protocol.js");
const { Reconnector } = require("../../js/firmware/reconnect.js");
let checks = 0;
function check(value, message) { checks++; assert.ok(value, message); }
function equal(a, b, message) { checks++; assert.deepEqual(a, b, message); }
const root = path.resolve(__dirname, "../.."), catalog = JSON.parse(fs.readFileSync(path.join(root, "firmware/catalog.json"), "utf8"));
const stockRelease = { file: "XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin" };
const readImage = (entry) => fs.readFileSync(path.join(root, "firmware", entry.file));
function fixtureImage(size = F.HEADER + 117) {
  const bytes = new Uint8Array(size), header = new DataView(bytes.buffer);
  bytes.fill(0xa5, F.HEADER);
  header.setUint32(0, 0xbeaf5aa5, true);
  header.setUint32(4, F.BOARD, true);
  header.setUint32(8, F.HEADER, true);
  header.setUint32(12, size - F.HEADER, true);
  header.setUint32(16, F.crc32(bytes.subarray(F.HEADER)), true);
  return bytes;
}
class Keyboard {
  constructor({ mode = 0, board = F.BOARD, validate = true, failOffset = -1, serial = 1, corruptAck = false } = {}) {
    this.mode = mode; this.board = board; this.validate = validate; this.failOffset = failOffset; this.serial = serial; this.corruptAck = corruptAck;
    this.vendorId = 0x1ca6; this.productId = 0x300a; this.collections = [{ usagePage: 0xffb0, usage: 1 }]; this.opened = false;
    this.listeners = new Set(); this.sent = []; this.chunks = []; this.applicationVersion = [0, 1, 0, 0];
  }
  async open() { this.opened = true; }
  async close() { this.opened = false; }
  addEventListener(type, listener) { if (type === "inputreport") this.listeners.add(listener); }
  removeEventListener(type, listener) { if (type === "inputreport") this.listeners.delete(listener); }
  async sendReport(report, bytes) {
    assert.equal(report, 0); assert.equal(bytes.length, 64); this.sent.push(bytes.slice());
    const r = new Uint8Array(64); r.set(bytes.subarray(0, 2));
    if (bytes[0] === 1 && bytes[1] === 2) {
      new DataView(r.buffer).setUint32(4, this.board, false); r.set(this.applicationVersion, 8); r[16] = this.mode; r[17] = this.serial;
      if (this.mode === 0 && this.customVersion) r.set([0x41, 0x45, 0x36, 0x34, 1, ...this.customVersion], 48);
      if (this.mode === 0 && this.nsLed) r.set([78,83,76,69,68,this.nsLed],48);
      if (this.mode === 0 && this.basePerformance) r.set([0x41, 0x45, 0x50, 0x42, 1, 0, 1, 0, 0], 48);
    } else if (bytes[0] === 16 && bytes[1] === 0x3f) {
      assert.ok(!bytes[9] || bytes[9] === 12 && bytes[21] === 5);
      r.set(bytes.slice(0,8)); r[9] = 24; r[10] = 2;
      const d = new DataView(r.buffer);
      [27000,50000,500,3,0,51500,53000].forEach((v,i) => d.setUint16(12+i*2,v,true));
      r.set([2,1,3,2,0,3,0,2],26);
      r[32] = this.slot || 0;
      if (bytes[9]) {
        assert.deepEqual(this.customVersion, [0,16,2,0]);
        assert.equal(r[32], 0);
        assert.equal(bytes[20],2);
        assert.deepEqual([...bytes.slice(10,20)],[3,0,0,0,...r.slice(12,18)]);
        if (this.rejectInstall) r[8] = 8;
        else if (this.busy) { this.busy = false; r[8] = 3; }
        else this.resetStored = true;
      }
      if (this.resetStored && (!this.badReadback || bytes[9])) {
        r.fill(255,12,16); r[18]=4; r[28]=0;
      }
      this.modifyRecovery?.(r);
    } else if (bytes[0] === 2 && bytes[1] === 3 && bytes[2] === 2) {
      this.slot = bytes[3]; r[3] = this.slot;
    } else if (bytes[0] === 8) {
      if (bytes[1] === F.COMMAND.ENTER) this.mode = 255;
      if (bytes[1] === F.COMMAND.WRITE) {
        assert.equal(this.mode, 255);const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), offset = d.getUint32(2, true), count = d.getUint16(6, true);
        if (offset === this.failOffset) throw new Error("Simulated missing write ACK");
        assert.equal(offset, this.chunks.reduce((n, b) => n + b.length, 0)); assert.ok(count > 0 && count <= 56);
        this.chunks.push(bytes.slice(8, 8 + count)); new DataView(r.buffer).setUint32(2, 0x12345678, true);
        if (this.corruptAck) r[1] = 99;
      }
      if (bytes[1] === F.COMMAND.VALIDATE) r[2] = this.validate ? 1 : 0;
      if (bytes[1] === F.COMMAND.RESTART) {
        this.mode = 0;
        if (this.restartVersion !== undefined) { this.customVersion = this.restartVersion; this.nsLed = 0; }
        if (this.restartAppVersion) this.applicationVersion = this.restartAppVersion;
      }
    }
    queueMicrotask(() => this.listeners.forEach((listener) => listener({ data: new DataView(r.buffer) })));
  }
}
async function open(k) { const t = new AE64HidTransport(k); await t.open(); return t; }
async function updater(k, options = {}) {
  const events = [], t = await open(k), prepared = await F.prepare(readImage(stockRelease), stockRelease);
  const update = new F.Updater({ delay: async () => {}, progress: (e) => events.push(e), reconnect: async () => ({ transport: await open(k), explicit: false }), ...options });
  return { update, t, prepared, events };
}
async function main() {
  equal(F.crc32(Buffer.from("123456789")), 0xcbf43926);
  for (const entry of [...catalog.firmwares, ...catalog.factoryReleases]) {
    const bytes = new Uint8Array(fs.readFileSync(path.join(root, "firmware", entry.file))), p = await F.prepare(bytes, entry);
    equal(p.sha256, entry.sha256);equal(p.info.bytes, entry.bytes);
    const rebuilt = [];
    for (let offset = 0; offset < bytes.length; offset += 56) { const data = bytes.slice(offset, offset + 56), packet = F.packet(2, offset, data); equal(packet.length, 64);equal(new DataView(packet.buffer).getUint32(2, true), offset); rebuilt.push(...packet.slice(8, 8 + data.length)); }
    equal(new Uint8Array(rebuilt), bytes, "Packetization preserves the entire container, including its header.");
  }
  const corrupt = fixtureImage();corrupt[4100] ^= 1;assert.throws(() => F.inspect(corrupt), englishError(/checksum/));checks++;
  const wrong = fixtureImage();new DataView(wrong.buffer).setUint32(4, 0x12345678, true);assert.throws(() => F.inspect(wrong), englishError(/different keyboard/));checks++;
  assert.throws(() => F.inspect(new Uint8Array(4096)), englishError(/size/));checks++;
  assert.throws(() => F.packet(2, 0, new Uint8Array(57)), englishError(/chunk/));checks++;
  await assert.rejects(F.prepare(readImage(stockRelease), { sha256: "0".repeat(64) }), englishError(/hash/));checks++;
  const substitute = new Uint8Array(146856), substituteHeader = new DataView(substitute.buffer);
  substitute.set(fixtureImage());
  substitute.set([65, 69, 54, 52, 1, 0, 13, 0, 0], 4096);
  substituteHeader.setUint32(12, substitute.length - 4096, true);
  substituteHeader.setUint32(16, F.crc32(substitute.subarray(4096)), true);
  assert.throws(() => F.inspect(substitute), englishError(/not approved/));checks++;
  await assert.rejects(F.prepareTest(substitute, "replacement.candidate"), englishError(/not approved/));checks++;
  const startupRevision = substitute.slice();
  startupRevision[4096 + 7] = 1;
  new DataView(startupRevision.buffer).setUint32(16, F.crc32(startupRevision.subarray(4096)), true);
  await assert.rejects(F.prepare(startupRevision, { file: "renamed.bin" }), englishError(/not approved/));checks++;
  await assert.rejects(F.prepareTest(startupRevision, "startup.candidate"), englishError(/not approved/));checks++;
  const unapproved = new Keyboard(), rejected = await updater(unapproved);
  rejected.prepared.bytes = substitute;
  rejected.prepared.entry.kind = "development";
  await assert.rejects(rejected.update.run(rejected.prepared, rejected.t), englishError(/not approved/));
  equal(unapproved.sent.length, 0);await rejected.t.close();
  const promoted = catalog.firmwares.find((entry) => entry.version === "0.16");
  const published = readImage(promoted);
  await assert.rejects(F.prepareTest(published, "v0.16.candidate"), englishError(/not approved/));checks++;
  const changed = await updater(new Keyboard());
  changed.prepared = await F.prepare(published, promoted);
  changed.prepared.bytes = readImage(stockRelease);
  await assert.rejects(changed.update.run(changed.prepared, changed.t), englishError(/changed after validation/));checks++;
  equal(changed.t.device.sent.length, 0);
  await changed.t.close();
  const markerPrefix = Buffer.from("4145363401", "hex");
  const renamed = Uint8Array.from(published);
  for (let i = 0; i <= renamed.length - markerPrefix.length; ++i) {
    if (markerPrefix.every((byte, offset) => renamed[i + offset] === byte)) renamed[i] ^= 1;
  }
  new DataView(renamed.buffer).setUint32(16, F.crc32(renamed.subarray(F.HEADER)), true);
  await assert.rejects(F.prepare(renamed, { file: stockRelease.file, kind: "stock" }), englishError(/not approved/));checks++;
  for (const version of [[0, 14, 3, 0], [255, 0, 0, 0]]) {
    const future = fixtureImage();
    future.set([...markerPrefix, ...version], F.HEADER);
    new DataView(future.buffer).setUint32(16, F.crc32(future.subarray(F.HEADER)), true);
    await assert.rejects(F.prepare(future), englishError(new RegExp(version.join("[.]") + " is not approved")));checks++;
    await assert.rejects(F.prepareTest(future, "future.candidate"), englishError(/not approved/));checks++;
  }
  const previousLocation = globalThis.location;
  // Retained in Git for evidence and regression tests only. Neither a local
  // upload nor a stale selection from an older driver may authorize one.
  const retiredFiles = [
    "AE64-Pro-v0.17.5.2-Endgame.bin",
    "AE64-Pro-v0.17.6-beta.bin",
    "AE64-Pro-v0.18.bin",
    "custom/v0191/AE64-Pro-v0.19.1.candidate",
    "custom/v0192/AE64-Pro-v0.19.2.candidate",
    "custom/v0193/AE64-Pro-v0.19.3.candidate",
    "custom/v020/AE64-Pro-v0.20.candidate",
    "custom/v020/AE64-Pro-v0.20-non-SOCDv2.candidate",
  ];
  async function checkRetiredFiles() {
    for (const file of retiredFiles) {
      const bytes = readImage({file}), sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
      equal(F.inspectContainer(bytes).bytes, bytes.length);
      await assert.rejects(F.prepare(bytes, { file, sha256 }), englishError(/not approved/));
      await assert.rejects(F.prepareTest(bytes, F.experimentalBuilds[0].file), englishError(/not approved/));
      await assert.rejects(F.prepareLocalBin(bytes, "renamed.bin"), englishError(/not approved/));
      const k = new Keyboard(), attempt = await updater(k);
      const development = file.endsWith(".candidate") || file === "AE64-Pro-v0.18.bin";
      const entry = {file, kind:development ? "development" : "custom"};
      await assert.rejects(attempt.update.run({bytes, sha256, entry}, attempt.t), englishError(/not approved/));
      equal(k.sent.length, 0);
      await attempt.t.close();
      checks += 4;
    }
  }
  const removedCandidates = [
    "custom/ae64-xinput/v0.17-endgame/AE64-Pro-v0.17-endgame.candidate",
    "custom/ae64-xinput/v0.17-endgame/power-on-safe-mode/AE64-Pro-v0.17-power-on-safe-mode.candidate",
    "custom/ae64-xinput/v0.17-endgame/esc-space-safe-mode/r1/AE64-Pro-v0.17-esc-space-safe-mode-r1.candidate",
    "custom/ae64-xinput/v0.17-endgame/ep2-diagnosis/custom/AE64-Pro-v0.17.3-ep2-custom.candidate",
    "custom/ae64-xinput/v0.17-endgame/managed-safe-mode/AE64-Pro-v0.17-endgame-managed-usb-safe-mode.candidate",
    "custom/ae64-xinput/v0.17-endgame/ep2-retirement/r4/AE64-Pro-v0.17.4-ep2-custom-r4.candidate",
  ];
  try {
    equal(catalog.developmentDownloads, undefined);
    globalThis.location = new URL("http://127.0.0.1:4173/");
    equal(F.localTestFirmwares().map(({ id }) => id), ["v0.19.4-non-SOCDv2", "v0.20.1", "v0.20.1-non-SOCDv2"]);
    await checkRetiredFiles();
    for (const version of [[0, 17, 0, 0], [0, 17, 2, 56], [0, 17, 3, 57], [0, 17, 4, 58]]) {
      const retired = fixtureImage();
      retired.set([...markerPrefix, ...version], F.HEADER);
      new DataView(retired.buffer).setUint32(16, F.crc32(retired.subarray(F.HEADER)), true);
      await assert.rejects(F.prepare(retired, { sha256: crypto.createHash("sha256").update(retired).digest("hex") }), englishError(/not approved/));
      await assert.rejects(F.prepareTest(retired, "retired.candidate"), englishError(/not approved/));
      checks += 2;
    }
    for (const entry of F.localTestFirmwares()) {
      const image = readImage(entry);
      globalThis.location = new URL("https://localhost.example.test/");
      await assert.rejects(F.prepareTest(image, entry.file), englishError(/not approved/));checks++;
      globalThis.location = new URL("http://127.0.0.1:4173/");
      await assert.rejects(F.prepare(image), englishError(/not approved/));checks++;
      const prepared = await F.prepareTest(image, entry.file);
      equal(prepared.entry.basePerformanceFirmware, entry.basePerformanceFirmware);
      const devDevice = new Keyboard({ mode: F.requiresRecovery(entry) ? 0 : 255 }), devAttempt = await updater(devDevice);
      if (entry.customFirmware) {
        devDevice.customVersion = [0,16,2,0];
        devDevice.restartVersion = entry.customFirmware.split(".").map(Number);
        devDevice.restartAppVersion = entry.appVersion.split(".").map(Number);
      } else if (entry.native18) { devDevice.nsLed=3; devDevice.applicationVersion=[0,1,3,0]; }
      else devDevice.basePerformance = true;
      const result = await devAttempt.update.run(prepared, devAttempt.t);
      if (entry.customFirmware) equal(result.info.customFirmware, entry.customFirmware);
      else if (entry.native18) equal(result.info.native18,true);
      else equal(result.info.basePerformanceFirmware, entry.basePerformanceFirmware);
      equal(Buffer.concat(devDevice.chunks), image);
      await result.transport.close();
      const edited = Uint8Array.from(image);
      edited[edited.length - 1] ^= 1;
      new DataView(edited.buffer).setUint32(16, F.crc32(edited.subarray(F.HEADER)), true);
      await assert.rejects(F.prepareTest(edited, entry.file), englishError(/not approved/));checks++;
    }
    for (const target of F.localTestFirmwares()) {
      const preparedUpgrade = await F.prepareTest(readImage(target), target.file);
      if (target.customFirmware.startsWith("0.20.")) {
        // Both v0.20.1 variants require two matching proof reads before entering recovery.
        for (const [source, preference, mismatch] of [[[0,19,4,1],2,false], [[0,20,0,0],0,false], [[0,20,0,0],2,true], [[0,20,0,0],2,false], [[0,20,0,1],2,false]]) {
          const k = new Keyboard();
          k.applicationVersion = [0,1,3,0];
          k.customVersion = source;
          k.restartVersion = target.customFirmware.split(".").map(Number);
          k.restartAppVersion = [0,1,3,0];
          let reads=0;
          k.modifyRecovery = r => {
            reads++;
            r[26]=preference;
            if (mismatch && reads===2) r[18]++;
          };
          const f=await updater(k);
          if (!preference || mismatch) {
            await assert.rejects(f.update.run(preparedUpgrade,f.t));
            equal(k.sent.filter(p=>p[0]===8), []);
            equal(k.chunks.length,0);
          } else {
            const result=await f.update.run(preparedUpgrade,f.t);
            equal(reads,2);
            equal(result.info.customFirmware,target.customFirmware);
            equal(Buffer.concat(k.chunks),readImage(target));
            await result.transport.close();
          }
        }
      } else {
        // The running identity alone qualifies a direct v0.19.4 upgrade.
        for (const version of [[0,16,2,0], [0,17,5,2], [0,17,6,0], "native18", [0,19,0,0], [0,19,1,0], [0,19,2,0], [0,19,3,0], [0,19,4,0], [0,19,4,1]]) {
          const k = new Keyboard();
          if (version === "native18") k.nsLed=3;
          else k.customVersion=version;
          if (version === "native18" || version[1] === 19) k.applicationVersion=[0,1,3,0];
          k.restartVersion=target.customFirmware.split(".").map(Number); k.restartAppVersion=[0,1,3,0];
          k.modifyRecovery=()=>assert.fail("Unexpected recovery proof read");
          const f=await updater(k);
          const result=await f.update.run(preparedUpgrade,f.t);
          equal(k.sent.slice(0,3).map(p=>p[0]),[1,1,8]);
          equal(result.info.customFirmware,target.customFirmware);
          equal(Buffer.concat(k.chunks),readImage(target));
          await result.transport.close();
        }
      }
      for (const setup of ["stock","old","blank","wrong base","changed","boot"]) {
        const k = new Keyboard({mode:setup==="boot" ? 255 : 0,serial:setup==="blank" ? 0 : 1});
        if (setup!=="stock") k.customVersion=setup==="old" ? [0,16,1,255] : [0,19,0,0];
        if (setup!=="wrong base") k.applicationVersion=[0,1,3,0];
        if (setup==="changed") {
          const send=k.sendReport.bind(k);
          k.sendReport=async (...args)=>{await send(...args); k.customVersion=null;};
        }
        const f=await updater(k);
        await assert.rejects(f.update.run(preparedUpgrade,f.t));checks++;
        equal(k.sent.filter(p=>p[0]===8), [],"No recovery or programming command for "+setup);
        equal(k.chunks.length,0);
      }
    }
    const [hostedCandidate] = F.experimentalBuilds;
    const hostedImage = readImage(hostedCandidate);
    for (const url of ["http://tuk3kcs.github.io/everglide-ae64-pro-webdriver/", "https://tuk3kcs.github.io/another-project/", "https://example.test/everglide-ae64-pro-webdriver/"]) {
      globalThis.location = new URL(url);
      await assert.rejects(F.prepareTest(hostedImage, hostedCandidate.file), englishError(/not approved/));checks++;
    }
    globalThis.location = new URL("https://tuk3kcs.github.io/everglide-ae64-pro-webdriver/#firmware");
    equal(F.testFirmwares().map(({ id }) => id), ["v0.19.4-non-SOCDv2", "v0.20.1", "v0.20.1-non-SOCDv2"]);
    await checkRetiredFiles();
    for (const candidate of F.experimentalBuilds) {
      const bytes = readImage(candidate);
      const prepared = await F.prepareTest(bytes, candidate.file);
      equal(prepared.sha256, candidate.sha256);
      equal(prepared.entry.kind, "development");
      equal(F.requiresRecovery(prepared.entry), true);
      await assert.rejects(F.prepare(bytes), englishError(/not approved/)); checks++;
      const changed = Uint8Array.from(bytes);
      changed[changed.length - 1] ^= 1;
      new DataView(changed.buffer).setUint32(16, F.crc32(changed.subarray(F.HEADER)), true);
      await assert.rejects(F.prepareLocalBin(changed, "test.bin"), englishError(/not approved/)); checks++;
    }
    function obsoleteImage(version) {
      const image = fixtureImage();
      image.set([...markerPrefix,...version], F.HEADER);
      new DataView(image.buffer).setUint32(16,F.crc32(image.subarray(F.HEADER)),true);
      return image;
    }
    await assert.rejects(F.prepareTest(obsoleteImage([0,19,0,0]), hostedCandidate.file), englishError(/not approved/)); checks++;
    const hostedPrepared = await F.prepareTest(hostedImage, hostedCandidate.file);
    const source19 = new Keyboard();
    source19.applicationVersion = [0,1,3,0]; source19.customVersion = [0,19,0,0];
    source19.restartVersion = [0,19,4,1];
    source19.modifyRecovery = () => assert.fail("Pages should allow a direct v0.19 upgrade");
    const attempt194 = await updater(source19);
    const result194 = await attempt194.update.run(hostedPrepared, attempt194.t);
    equal(result194.info.customFirmware, "0.19.4.1");
    equal(Buffer.concat(source19.chunks), hostedImage);
    await result194.transport.close();
    const native = catalog.firmwares.find(({ customFirmware }) => customFirmware === "0.16.2.0");
    const probe = obsoleteImage([0,17,5,64]);
    await assert.rejects(F.prepareTest(readImage(native), native.file), englishError(/not approved/));checks++;
    await assert.rejects(F.prepareTest(probe, hostedCandidate.file), englishError(/not approved/));checks++;
    const hostedDevice = new Keyboard(), hostedAttempt = await updater(hostedDevice);
    hostedDevice.applicationVersion = [0,1,3,0];
    hostedDevice.restartVersion = [0,19,4,1];
    hostedDevice.nsLed = 3;
    const hostedResult = await hostedAttempt.update.run(hostedPrepared, hostedAttempt.t);
    equal(hostedResult.info.customFirmware, "0.19.4.1");
    equal(hostedResult.info.native18, false);
    equal(Buffer.concat(hostedDevice.chunks), hostedImage);
    await hostedResult.transport.close();
    globalThis.location = new URL("http://127.0.0.1:4173/");
    for (const version of [[0,10,0,0],[0,12,0,0],[0,13,0,0],[0,13,1,0],[0,13,2,0],
        [0,14,0,0],[0,14,1,0],[0,14,2,0],[0,14,4,0],[0,14,5,0],[0,14,6,0],[0,14,7,0],
        [0,16,1,1],[0,17,4,63],[0,17,5,1],[0,19,0,0]]) {
      const retired = obsoleteImage(version);
      await assert.rejects(F.prepare(retired), englishError(/not approved/));checks++;
      await assert.rejects(F.prepareTest(retired, hostedCandidate.file), englishError(/not approved/));checks++;
    }
    const oldBase = fixtureImage();
    oldBase.set([65,69,80,66,1,0,1,0,0], F.HEADER);
    new DataView(oldBase.buffer).setUint32(16,F.crc32(oldBase.subarray(F.HEADER)),true);
    await assert.rejects(F.prepareTest(oldBase, "base-performance.candidate"), englishError(/not approved/));checks++;
    globalThis.location = new URL("https://example.test/");
    // Same-version installation must revoke a previously qualified keyboard.
    const setup = await F.prepare(readImage(native),native);
    for (const slot of [0,1,2,3]) {
      const k = new Keyboard(), f = await updater(k);
      k.customVersion = k.restartVersion = [0,16,2,0]; k.slot=slot; k.busy=slot===1;
      const result = await f.update.run(setup,f.t);
      check(result.recoveryReset && k.resetStored);
      equal(k.slot,slot);
      equal(k.sent.filter(p => p[0]===2).map(p => p[3]),slot ? [0,slot] : []);
      equal(k.sent.filter(p => p[0]===16 && p[21]===5).length,slot===1?2:1);
      check(f.events.findIndex(e=>e.phase==="resettingRecovery") < f.events.findIndex(e=>e.phase==="complete"));
      await result.transport.close();
    }
    for (const failure of ["rejectInstall","badReadback"]) {
      const k = new Keyboard(), f = await updater(k);
      k.restartVersion=[0,16,2,0]; k.slot=2; k[failure]=true;
      await assert.rejects(f.update.run(setup,f.t), englishError(/could not be reset and verified/));checks++;
      equal(k.slot,2);
      check(!f.events.some(e=>e.phase==="complete"));
      equal(k.sent.filter(p=>p[0]===16 && p[21]===5).length,1);
    }
    // Only the hash-pinned experimental target may use version-based
    // eligibility. Exercise the fallback without approving a retired image.
    async function checkRecoveryProof(k) {
      const transport = await open(k), lease = await transport.acquireExclusive();
      try {
        const info = await F.identity(lease);
        await F.verifyUpgrade({raw:lease.request}, info, {sha256:"0".repeat(64)});
      } finally {
        await lease.release();
        await transport.close();
      }
    }
    for (const source of [null, [0,16,1,1], [0,17,5,1], [0,17,4,63]]) {
      const k = new Keyboard(); k.customVersion = source;
      await assert.rejects(checkRecoveryProof(k), englishError(/v0.16.2 recovery/)); checks++;
      equal(k.sent.map(p => p[0]), [1], "No custom or boot command on unsupported firmware");
    }
    for (const mutate of [
      r => {r[28]=1;}, r => {r[28]=2;}, r => {r[26]=0;}, r => {r[31]=1;},
      r => {r[10]=1;}, r => {r[18]=0;}, r => {r[9]=55;}, r => {r[8]=3;},
      r => {r[12]=r[13]=r[14]=r[15]=255;}, r=>{r[22]=r[23]=0;},
      (()=>{let n=4;return r=>{r[18]=n++;};})()
    ]) {
      const k = new Keyboard(); k.customVersion = [0,16,2,0]; k.modifyRecovery = mutate;
      await assert.rejects(checkRecoveryProof(k)); checks++;
      check(k.sent.some(p=>p[0]===16 && p[1]===0x3f), "Recovery proof must actually be read");
      equal(k.sent.filter(p=>p[0]===8), [], "Qualification errors cannot enter recovery");
    }
    for (const version of [[0,16,2,0],[0,17,5,2],[0,17,6,0]]) {
      const app = new Keyboard(); app.customVersion=version;
      await checkRecoveryProof(app);
      equal(app.sent.map(q=>q[0]),[1,16,16]);
    }
    globalThis.location = new URL("https://tuk3kcs.github.io/everglide-ae64-pro-webdriver/_releases/test/#firmware");
    const direct = await F.prepareTest(hostedImage, hostedCandidate.file);
    for(const explicit of [false,true]) {
      const app = new Keyboard(), boot = new Keyboard({mode:255,serial:2});
      app.customVersion = [0,16,2,0];
      const f = await updater(app,{reconnect:async()=>({transport:await open(boot),explicit})});
      await assert.rejects(f.update.run(direct, f.t), englishError(/different keyboard/)); checks++;
      equal(boot.chunks.length,0);
    }
    // Only the bootloader may omit its serial. A new unselected HID object
    // never gains permission, and selecting the wrong restarted app fails.
    for (const returnedSerial of [null, 0, 2, 1]) {
      const app = new Keyboard(), boot = new Keyboard({mode:255,serial:0});
      const resumed = new Keyboard({serial:returnedSerial});
      app.customVersion = [0,16,2,0]; resumed.customVersion = [0,19,4,1];
      resumed.applicationVersion = [0,1,3,0];
      const f = await updater(app,{reconnect:async({mode,original})=>{
        equal(original.serial,"01"+"00".repeat(11));
        return {transport:await open(mode===255?boot:resumed),explicit:returnedSerial!==null};
      }});
      const transfer = f.update.run(direct,f.t);
      if (returnedSerial === 1) {
        const result = await transfer;
        equal(result.info.customFirmware,"0.19.4.1");
        equal(Buffer.concat(boot.chunks),hostedImage);
        await result.transport.close();
      } else {
        await assert.rejects(transfer,englishError(returnedSerial===null ? /Choose the recovery keyboard/ : /blank ID|different keyboard/)); checks++;
        equal(boot.chunks.length===0,returnedSerial===null);
      }
    }
    for (const serial of [0,1]) {
      const recoveryOnly = new Keyboard({ mode: 255, serial }), recoveryAttempt = await updater(recoveryOnly);
      await assert.rejects(recoveryAttempt.update.run(direct, recoveryAttempt.t),englishError(/running keyboard/)); checks++;
      equal(recoveryOnly.sent.filter(p=>p[0]===8), []);
    }
  } finally {
    if (previousLocation === undefined) delete globalThis.location;
    else globalThis.location = previousLocation;
  }

  // Lease excludes ordinary configuration calls and restores them after release.
  const leaseKeyboard = new Keyboard(), leased = await open(leaseKeyboard), lease = await leased.acquireExclusive();
  await assert.rejects(leased.getDeviceInfo(), englishError(/reserved/));checks++;equal(leaseKeyboard.sent.length, 0);
  equal((await F.identity(lease)).boardId, F.BOARD);await lease.release();equal((await leased.getDeviceInfo()).runMode, 0);await leased.close();
  const bankBytes = 256 * 1024, fullBank = fixtureImage(bankBytes), oversized = fixtureImage(bankBytes + 1);
  equal(F.MAX_IMAGE, bankBytes);
  equal(F.inspectContainer(fullBank).payloadBytes, 252 * 1024);
  assert.throws(() => F.inspect(oversized), englishError(/size/));checks++;
  assert.throws(() => F.packet(F.COMMAND.WRITE, bankBytes - 8, new Uint8Array(9)), englishError(/chunk/));checks++;
  const fullBankKeyboard = new Keyboard(), fullBankRun = await updater(fullBankKeyboard);
  const tooLarge = { ...fullBankRun.prepared, bytes: oversized };
  await assert.rejects(fullBankRun.update.run(tooLarge, fullBankRun.t), englishError(/size/));checks++;
  equal(fullBankKeyboard.sent.length, 0);
  await assert.rejects(F.prepare(fullBank), englishError(/not approved/));checks++;
  const chunks = [];
  for (let offset = 0; offset < fullBank.length; offset += F.CHUNK) {
    const data = fullBank.subarray(offset, offset + F.CHUNK);
    chunks.push(F.packet(F.COMMAND.WRITE, offset, data).slice(8, 8 + data.length));
  }
  equal(chunks.at(-1).length, 8);
  equal(Buffer.concat(chunks), Buffer.from(fullBank));
  await fullBankRun.t.close();

  const releases = catalog.firmwares.filter((entry) => entry.kind === "custom");
  equal(releases.map((entry) => entry.version), ["0.16", "0.16.2", "0.19.4", "0.1.0.0-NozySlay", "0.1.0.0-NzySL-Max"]);
  equal(catalog.firmwares, releases);
  for (const release of releases) {
    const image = fs.readFileSync(path.join(root, "firmware", release.file));
    const keyboard = new Keyboard(), flash = await updater(keyboard);
    if (release.factoryIdentity) {
      equal(release.version, "0.1.0.0-NozySlay");
      const factory = readImage(stockRelease);
      equal(image.length, factory.length);
      equal(image.subarray(0,16), factory.subarray(0,16));
      equal(image.subarray(20,0xaf52), factory.subarray(20,0xaf52));
      equal(image.subarray(0xb1bc), factory.subarray(0xb1bc));
      const mislabeled = await F.prepare(image, {kind: "stock", experimental: false});
      equal(mislabeled.entry.kind, "custom");
      equal(mislabeled.entry.experimental, true);
      const wrong = new Keyboard({mode: 255}), attempt = await updater(wrong);
      wrong.restartVersion = [0,17,5,1];
      await assert.rejects(attempt.update.run(mislabeled, attempt.t), englishError(/factory image could not be confirmed/));checks++;
    } else if (release.nsLed && !release.customFirmware) {
      keyboard.nsLed = release.nsLedMax ? 2 : 1;
      const wrong = new Keyboard({mode:255}), attempt = await updater(wrong);
      const signed = await F.prepare(image, {kind:"stock", nsLed:false});
      wrong.nsLed = release.nsLedMax ? 1 : 2;
      equal(signed.entry.nsLed, true);
      equal(signed.entry.nsLedMax, Boolean(release.nsLedMax));
      await assert.rejects(attempt.update.run(signed, attempt.t), englishError(/NS-LED identity mismatch/)); checks++;
    } else {
      keyboard.restartVersion = release.customFirmware.split(".").map(Number);
      check(image.includes(Buffer.from([0x41, 0x45, 0x36, 0x34, 1, ...keyboard.restartVersion])),
            `${release.name} contains its cataloged DeviceInfo marker.`);
    }
    const prepared = await F.prepare(image, release);
    equal(prepared.entry.kind, "custom");
    const modified = Uint8Array.from(image);
    modified[modified.length - 1] ^= 1;
    new DataView(modified.buffer).setUint32(16, F.crc32(modified.subarray(F.HEADER)), true);
    const forged = { ...prepared, bytes: modified, sha256: crypto.createHash("sha256").update(modified).digest("hex"), entry: { ...prepared.entry, kind: "stock" } };
    await assert.rejects(F.prepare(modified, { ...release, sha256: forged.sha256 }), englishError(/not approved/));checks++;
    await assert.rejects(flash.update.run(forged, flash.t), englishError(/not approved/));checks++;
    equal(keyboard.sent.length, 0);
    if (F.requiresRecovery(release)) {
      keyboard.customVersion=[0,16,2,0];
      keyboard.restartAppVersion=release.appVersion.split(".").map(Number);
      equal((await F.prepareLocalBin(image,release.file)).entry.kind,"custom");
      await assert.rejects(F.prepareTest(image, release.file), englishError(/not approved/)); checks++;
    }
    const result = await flash.update.run(prepared, flash.t);
    equal(result.info.customFirmware, release.customFirmware ?? null);
    equal(Boolean(keyboard.resetStored), release.customFirmware==="0.16.2.0");
    equal(Buffer.concat(keyboard.chunks), image);
    await result.transport.close();
    {
      const recoveryDevice = new Keyboard({ mode: 255 });
      recoveryDevice.restartVersion = keyboard.restartVersion;
      recoveryDevice.nsLed = keyboard.nsLed;
      const recovery = await updater(recoveryDevice);
      if (F.requiresRecovery(release)) {
        await assert.rejects(recovery.update.run(prepared, recovery.t), englishError(/running keyboard/)); checks++;
        equal(recoveryDevice.chunks.length,0);
        continue;
      }
      const recovered = await recovery.update.run(prepared, recovery.t);
      equal(recovered.info.customFirmware, release.customFirmware ?? null);
      equal(Buffer.concat(recoveryDevice.chunks), image);
      check(!recoveryDevice.sent.some((packet) => packet[0] === 8 && packet[1] === F.COMMAND.ENTER));
      await recovered.transport.close();
    }
  }

  // Complete application -> bootloader -> full transfer -> validation -> application.
  const k = new Keyboard(), success = await updater(k), answer = await success.update.run(success.prepared, success.t);
  check(answer.validated && answer.info.runMode === 0, "Complete update reconnects the app.");
  equal(Buffer.concat(k.chunks.map((b) => Buffer.from(b))), Buffer.from(success.prepared.bytes));
  equal(k.sent.filter((p) => p[0] === 8).map((p) => p[1]).slice(-2), [3, 4]);
  equal(answer.chunkAckWords, [0x12345678], "Unknown per-chunk ACK words are recorded; final validation gates success.");
  equal(success.events.at(-1).percent, 100);check(!success.update.running);await answer.transport.close();
  const markedRelease = promoted;
  const markedImage = await F.prepare(readImage(markedRelease), { ...markedRelease, kind: "stock", customFirmware: "" });
  equal(markedImage.entry.kind, "custom");
  equal(markedImage.entry.customFirmware, markedRelease.customFirmware);
  const unmarkedUpdate = await updater(new Keyboard());
  await assert.rejects(unmarkedUpdate.update.run(markedImage, unmarkedUpdate.t), englishError(/did not confirm custom firmware/));checks++;
  const marked = new Keyboard();marked.customVersion = [0, 10, 0, 0];
  const stockUpdate = await updater(marked);
  stockUpdate.prepared.entry.kind = "custom";
  await assert.rejects(stockUpdate.update.run(stockUpdate.prepared, stockUpdate.t), englishError(/factory image could not be confirmed/));checks++;
  const factoryReleases = catalog.factoryReleases;
  equal(factoryReleases.map(({ appVersion }) => appVersion), ["0.1.3.0", "0.1.0.0", "0.0.8.0", "0.0.7.0", "0.0.6.0", "0.0.5.0"]);
  for (const entry of factoryReleases) {
    const image = readImage(entry);
    const prepared = await F.prepare(image, entry);
    equal([prepared.entry.kind, prepared.entry.experimental], ["stock", false]);
    for (const mode of [0, 255]) {
      const device = new Keyboard({ mode });
      device.customVersion = [0, 17, 5, 63];
      device.restartVersion = null;
      device.restartAppVersion = entry.appVersion.split(".").map(Number);
      const attempt = await updater(device);
      const result = await attempt.update.run(prepared, attempt.t);
      equal(result.info.firmware, entry.appVersion);
      check(!result.info.customFirmware);
      equal(Buffer.concat(device.chunks), image);
      equal(device.sent.some((packet) => packet[0] === 8 && packet[1] === F.COMMAND.ENTER), mode === 0);
      await result.transport.close();
    }
  }
  // Full automatic flow with new HID objects in both modes and another AE64.
  const originalApp = new Keyboard(), autoBoot = new Keyboard({ mode: 255 }), autoApp = new Keyboard(), secondKeyboard = new Keyboard({ mode: 255, serial: 2 });
  const automatic = await updater(originalApp, { delay: async () => { throw new Error("Fixed mode delays must not be used"); }, reconnect: async (expected) => {
    const target = expected.mode === 255 ? autoBoot : autoApp;
    const reconnect = new Reconnector({ getDevices: async () => [secondKeyboard, target], checkIdentity: F.checkIdentity, timeout: 1000,
      inspect: async (device) => { const transport = await open(device), lease = await transport.acquireExclusive();try { return { transport, info: await F.identity(lease) }; } finally { await lease.release(); } } });
    return reconnect.wait(expected);
  } });
  const autoResult = await automatic.update.run(automatic.prepared, automatic.t);
  equal(autoResult.transport.device, autoApp);equal(Buffer.concat(autoBoot.chunks.map((b) => Buffer.from(b))), Buffer.from(automatic.prepared.bytes));
  check(secondKeyboard.sent.every((p) => p[0] === 1 && p[1] === 2), "The other keyboard only receives identity reads.");
  check(!originalApp.sent.some((p) => p[0] === 8 && p[1] === 2));await autoResult.transport.close();
  // Validation failure must never reboot a potentially unusable application.
  const failed = new Keyboard({ validate: false }), invalid = await updater(failed);
  await assert.rejects(invalid.update.run(invalid.prepared, invalid.t), englishError(/rejected the complete image/));checks++;
  check(!failed.sent.some((p) => p[0] === 8 && p[1] === 4), "No restart follows failed validation.");equal(failed.mode, 255);check(!invalid.t.exclusiveToken);
  // A missing ACK stops at that chunk. No blind retry/automatic reboot.
  const missing = new Keyboard({ failOffset: 56 }), timeout = await updater(missing);
  await assert.rejects(timeout.update.run(timeout.prepared, timeout.t), (e) => e.firmwareStage.wrote && /missing write ACK/.test(e.message));checks++;
  equal(missing.sent.filter((p) => p[0] === 8 && p[1] === 2).length, 2);
  check(!missing.sent.some((p) => p[0] === 8 && [3, 4].includes(p[1])));
  const mismatched = new Keyboard({ board: 123 }), mismatch = await updater(mismatched);
  await assert.rejects(mismatch.update.run(mismatch.prepared, mismatch.t), englishError(/supported AE64/));checks++;
  check(!mismatched.sent.some((p) => p[0] === 8), "Wrong board receives no firmware commands.");
  // Reject a reconnect to another keyboard without an explicit user selection.
  const first = new Keyboard(), other = new Keyboard({ mode: 255, serial: 2 }), swap = await updater(first, { reconnect: async () => ({ transport: await open(other), explicit: false }) });
  await assert.rejects(swap.update.run(swap.prepared, swap.t), englishError(/different keyboard/));checks++;
  check(!other.sent.some((p) => p[0] === 8));
  const from = new Keyboard(), chosen = new Keyboard({ mode: 255, serial: 2 }), expectations = [];
  const explicitSwap = await updater(from, { reconnect: async ({ mode, original, preferred }) => {
    expectations.push({ mode, serial: original.serial, preferred });
    return { transport: await open(chosen), explicit: mode === 255 };
  } });
  const chosenResult = await explicitSwap.update.run(explicitSwap.prepared, explicitSwap.t);
  equal(chosenResult.info.serial, "02" + "00".repeat(11));
  equal(expectations[1].serial, "02" + "00".repeat(11));check(expectations[1].preferred === chosen, "App reconnect follows the explicitly selected keyboard actually written.");
  await chosenResult.transport.close();
  // A still-running app is never sent a write, even after the enter command.
  const notBoot = new Keyboard(), badBoot = await updater(notBoot, { reconnect: async () => { notBoot.mode = 0; return { transport: await open(notBoot) }; } });
  await assert.rejects(badBoot.update.run(badBoot.prepared, badBoot.t), englishError(/still running its app/));checks++;
  check(!notBoot.sent.some((p) => p[0] === 8 && p[1] === 2));
  // Already in bootloader mode: skip the application-to-boot transition.
  const boot = new Keyboard({ mode: 255 }), bootTest = await updater(boot), bootAnswer = await bootTest.update.run(bootTest.prepared, bootTest.t);
  check(!boot.sent.some((p) => p[0] === 8 && p[1] === 1));await bootAnswer.transport.close();
  // Mutation after review is caught before any keyboard command or close.
  const mutated = new Keyboard(), mutation = await updater(mutated);mutation.prepared.bytes[4097] ^= 1;
  await assert.rejects(mutation.update.run(mutation.prepared, mutation.t), englishError(/checksum/));checks++;
  equal(mutated.sent.length, 0);check(mutated.opened, "Bad file does not close a connection it never acquired.");await mutation.t.close();
  // Bootloader vendor collection is accepted only by the dedicated opt-in path.
  const ff80 = new Keyboard({ mode: 255 });ff80.collections = [{ usagePage: 0xff80, usage: 2 }];
  await assert.rejects(new AE64HidTransport(ff80).open(), englishError(/collection/));checks++;
  const opted = new AE64HidTransport(ff80, { allowBootloader: true });await opted.open();check(opted.connected);await opted.close();
  const noStart = new Keyboard();new F.Updater({ reconnect: async () => {} });equal(noStart.sent.length, 0, "Constructing an updater does not start it.");
  // Deployment includes actual binaries/catalog, not just a list of filenames.
  const destination = fs.mkdtempSync(path.join(os.tmpdir(), "ae64-firmware-package-"));
  const { packageFirmware, sourceKit } = require("../../scripts/package-firmware.cjs");equal(packageFirmware(destination), 14);
  const deployedCatalog = JSON.parse(fs.readFileSync(path.join(destination, "firmware/catalog.json"), "utf8"));
  equal(deployedCatalog, catalog);
  equal(Object.keys(deployedCatalog.performance).sort(), ["0.1.0.0", "0.16", "0.16.2"]);
  equal(Object.keys(deployedCatalog.scannerComparison).sort(), ["0.1.3.0", "0.19.4", "0.19.4-non-SOCDv2"]);
  equal(crypto.createHash("sha256").update(fs.readFileSync(path.join(destination,"firmware",sourceKit.file))).digest("hex"),sourceKit.sha256);
  equal(deployedCatalog.development, undefined);
  const packaged = fs.readdirSync(path.join(destination, "firmware"), {recursive:true})
    .filter(name => /\.(bin|candidate)$/.test(name)).map(name => name.split(path.sep).join("/")).sort();
  equal(packaged, [...catalog.firmwares, ...factoryReleases, ...F.experimentalBuilds].map(e=>e.file).sort());
  equal(fs.existsSync(path.join(destination, "firmware/AE64-Pro-XInput-FnRGB-EXPERIMENTAL-v0.11.bin")), false);
  equal(fs.existsSync(path.join(destination, "firmware/AE64-Pro-v0.14-Tung-beo.bin")), false);
  equal(fs.existsSync(path.join(destination, "firmware/AE64-Pro-v0.14.1-Tung-beo.bin")), false);
  for (const e of [...catalog.firmwares, ...factoryReleases, ...F.experimentalBuilds]) equal(crypto.createHash("sha256").update(fs.readFileSync(path.join(destination, "firmware", e.file))).digest("hex"), e.sha256);
  for (const file of ["custom/v019/AE64-Pro-v0.19.candidate", ...retiredFiles, ...removedCandidates, "custom/base-performance/v0.1.0.0-base-performance/AE64-Pro-v0.1.0.0-base-performance.candidate",
    "AE64-Pro-v0.16.1.1-Safe-Mode.bin", "AE64-Pro-v0.17.5.1-Endgame.bin", "AE64-Pro-XInput-FnRGB-EXPERIMENTAL-v0.10.bin", "stock firmware", "AE64-Pro-v0.17.4-Endgame.bin", "AE64-Pro-v0.14.7-Tung-beo.bin"])
    equal(fs.existsSync(path.join(destination, "firmware", file)), false);
  if (path.dirname(destination) !== path.resolve(os.tmpdir()) || !path.basename(destination).startsWith("ae64-firmware-package-")) throw new Error("Unexpected test temporary directory.");
  fs.rmSync(destination, { recursive: true, force: true });
  console.log(`PASS: ${checks} firmware checks; simulated lifecycle, isolation, failure handling, binary streams and deployment. No hardware accessed.`);
}
main().catch((error) => { console.error(error);process.exitCode = 1; });
