/* Original AE64 updater reconstructed from the factory driver. SPDX-License-Identifier: MIT */
(function (root) {
  "use strict";
  const { decodeCustomFirmware, decodeBasePerformanceFirmware } = typeof module !== "undefined" && module.exports ? require("../../protocol.js") : root.AE64Protocol;
  const BOARD = 0x0030000a, HEADER = 4096, CHUNK = 56, MAX_IMAGE = 256 * 1024;
  const BASE_PERFORMANCE = "v0.1.0.0-base-performance";
  const BASE_PERFORMANCE_MARKER = [65, 69, 80, 66, 1, 0, 1, 0, 0];
  const CUSTOM_MARKER = [65, 69, 54, 52, 1]; // DeviceInfo marker format, independent of the four version bytes.
  // Exact release identities are independent of filenames and downloaded catalog metadata.
  const RELEASE_IMAGES = Object.freeze([
    [126856, "f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81", "0.1.3.0"],
    [116464, "c7b14473c088edd1eb48fcf8099a3ac3c3a58b381f6793c8b3b8ba3a85d10785", "0.0.5.0"],
    [116608, "f950df33cb39f21b73a8d836262453561b11f95b4152409efde620fac6c04c85", "0.0.6.0"],
    [116992, "4381feb550b632cd5e9aaf9e7737a7ac039bd0cbf771bd28795be02151919042", "0.0.7.0"],
    [118232, "3fcca6d179cba068cb9204dd0cc5fd673f277560781844bd003a54ff4f94d522", "0.0.8.0"],
    [118776, "3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d", "0.1.0.0"],
    [159792, "6f1e2224f4616eb6e314b4ec18950fbf6e7fc37d6095829606268fb1a1f9b1da", "0.1.0.0", "0.16.0.0"],
    [175616, "57775eb0a775a7788a6dae6a22b0821db3e31334a42bb1240b97572fc2d9e63d", "0.1.0.0", "0.17.5.2"],
    [166056, "d4ce3b2c187514510659d290613a5c73a0373b2b255449703525a4d807a468db", "0.1.0.0", "0.16.2.0"],
    [176520, "349b46965be7beea0bfa934030e98f9524d72ccea1ba21f419213105fb6cd014", "0.1.0.0", "0.17.6.0"],
    // NozySlay changes only L20. Its DeviceInfo is identical to factory v0.1.0.0.
    [118776, "88e090267caeee78a618fbf7867b81b8e9410a5e22c3596bb1758f7a47715bbf", "0.1.0.0", undefined, true],
    [124160, "c74ef46cb08000038b53ec9791c6913dc487096cfa733fa4d0d1efacb613ca5e", "0.1.0.0", undefined, false, true, true],
  ].map(([bytes, sha256, appVersion, customFirmware, factoryIdentity = false, nsLed = false, nsLedMax = false]) => Object.freeze({
    bytes, sha256, appVersion, customFirmware, factoryIdentity, nsLed, nsLedMax,
    kind: customFirmware || factoryIdentity || nsLed ? "custom" : "stock", experimental: Boolean(customFirmware || factoryIdentity || nsLed),
  })));
  const native18Test=Object.freeze({
    id:"v0.18", releaseName:"v0.18", name:"v0.18 · Continuous RT, three-key SOCD and split RGB", kind:"development",
    appVersion:"0.1.3.0", native18:true, nsLed:true, nsLedMax:true,
    file:"AE64-Pro-v0.18.bin", bytes:134328,
    sha256:"13c9716519ddfbd7d7a614c4a00e6ddd3f42bce888256015738ca3db911a6f11",
    description:"Experimental AE64 Pro 0.1.3.0 build. No hardware validation. Back up your profiles first. Switching bases can reset settings and calibration. Expect to recalibrate. No XInput. Physical recovery and LED storage are unverified.",
  });
  const endgame191Test = Object.freeze({
    id:"v0.19.1", releaseName:"v0.19.1 Endgame", name:"v0.19.1 Endgame · USB guards and per-side RGB refresh",
    kind:"development", appVersion:"0.1.3.0", customFirmware:"0.19.1.0", nsLed:true, nsLedMax:true,
    file:"custom/v0191/AE64-Pro-v0.19.1.candidate", bytes:196076,
    sha256:"9161ed8bb70e162a0f3c3fad7bb84f3bf26c03a80e7772eb7d865411b30fb41d",
    description:"Experimental build. Direct upgrade from v0.16.2 or newer skips recovery qualification. Verify Esc + Space before relying on Safe Mode. A USB timeout can stop the keyboard until power is removed. Early startup hangs can prevent recovery. Back up profiles and calibration before switching bases. The current Web Driver exports Per LED RGB settings with each profile. Older backups may omit them."
  });
  const endgame192Test = Object.freeze({
    id:"v0.19.2", releaseName:"v0.19.2 Endgame", name:"v0.19.2 Endgame · Key diagnostics and faster three-key SOCD",
    kind:"development", appVersion:"0.1.3.0", customFirmware:"0.19.2.0", nsLed:true, nsLedMax:true,
    file:"custom/v0192/AE64-Pro-v0.19.2.candidate", bytes:200380,
    sha256:"12f3b1451b128aa7a4503d63a03ff9c036c0948b7cd97175c874c9d06d1b3151",
    description:"Experimental build tested offline only. Fixes two key ownership issues and reduces scanner work. Intermittent missed inputs remain under investigation. If a key fails, capture it in Diagnostics before switching profiles. Back up your profiles first. Startup or USB failures can prevent recovery."
  });
  const endgame193Test = Object.freeze({
    id:"v0.19.3", releaseName:"v0.19.3 Endgame", name:"v0.19.3 Endgame · Esc + Space setup",
    kind:"development", appVersion:"0.1.3.0", customFirmware:"0.19.3.0", nsLed:true, nsLedMax:true,
    file:"custom/v0193/AE64-Pro-v0.19.3.candidate", bytes:200736,
    sha256:"b0a7cc9424bc32decc6b9ddd2a7feef42e012289f3b76f51ffefe82b9f81472d",
    description:"Experimental build tested offline. Verify both Esc + Space startup checks in Diagnostics on profile 1 without downgrading. Unverified keyboards start on Factory USB. Back up all profiles first. Startup or USB failures can prevent recovery."
  });
  // Both the local picker and Pages ship the same hash-pinned experimental images.
  const experimentalBuilds = Object.freeze([native18Test, endgame191Test, endgame192Test, endgame193Test]);
  function isLoopback() {
    return ["127.0.0.1", "localhost", "[::1]"].includes(root.location?.hostname);
  }
  function localTestFirmwares() {
    return isLoopback() ? [...experimentalBuilds] : [];
  }
  function localDevelopmentDownloads() {
    return localTestFirmwares();
  }
  function testFirmwares() {
    if (isLoopback()) return localTestFirmwares();
    const site = root.location;
    return site?.origin === "https://tuk3kcs.github.io" && site.pathname.startsWith("/everglide-ae64-pro-webdriver/")
      ? [...experimentalBuilds] : [];
  }
  function localFileTestFirmwares() {
    return testFirmwares();
  }
  const COMMAND = Object.freeze({ ENTER: 1, WRITE: 2, VALIDATE: 3, RESTART: 4 });
  const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
    let c = i; for (let n = 0; n < 8; n++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); return c >>> 0;
  });
  function crc32(bytes) { let c = 0xffffffff; for (const b of bytes) c = (c >>> 8) ^ crcTable[(c ^ b) & 255]; return (c ^ 0xffffffff) >>> 0; }
  function bytesOf(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    throw new TypeError("Choose a binary firmware file.");
  }
  function inspectContainer(input) {
    const bytes = bytesOf(input);
    if (bytes.length <= HEADER || bytes.length > MAX_IMAGE) throw new Error("Firmware size is outside the supported AE64 Pro application region.");
    const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (d.getUint32(0, true) !== 0xbeaf5aa5) throw new Error("This file is not an AE64 firmware container.");
    if (d.getUint32(4, true) !== BOARD) throw new Error("This firmware belongs to a different keyboard board.");
    if (d.getUint32(8, true) !== HEADER || d.getUint32(12, true) !== bytes.length - HEADER) throw new Error("Firmware header or payload length is damaged.");
    const crc = crc32(bytes.subarray(HEADER));
    if (d.getUint32(16, true) !== crc) throw new Error("Firmware checksum failed. Choose an intact binary file.");
    return Object.freeze({ boardId: BOARD, bytes: bytes.length, payloadBytes: bytes.length - HEADER, crc32: crc });
  }
  function markerOffset(bytes, marker) {
    for (let i = bytes.indexOf(marker[0], HEADER); i >= 0; i = bytes.indexOf(marker[0], i + 1)) {
      if (i + 9 <= bytes.length && marker.every((value, index) => bytes[i + index] === value)) return i;
    }
    return -1;
  }
  function requireApproval(bytes, sha256, manualTest = false) {
    const offset = markerOffset(bytes, CUSTOM_MARKER);
    const version = offset < 0 ? undefined : Array.from(bytes.subarray(offset + CUSTOM_MARKER.length, offset + 9)).join(".");
    const base = markerOffset(bytes, BASE_PERFORMANCE_MARKER) < 0 ? undefined : BASE_PERFORMANCE;
    const allowlist = manualTest ? localFileTestFirmwares() : RELEASE_IMAGES;
    const approved = allowlist.find((entry) => entry.bytes === bytes.length && entry.sha256 === sha256 &&
      entry.customFirmware === version && entry.basePerformanceFirmware === base);
    if (approved) return approved;
    if (manualTest) throw new Error("This development image is not approved for flashing from this page.");
    if (base) throw new Error('This development image is not approved for a release update.');
    if (version) throw new Error(`Custom firmware v${version} is not approved for this update.`);
    // A missing marker does not establish that an unknown binary came from the factory.
    throw new Error("This firmware image is not approved. Choose an exact factory or approved custom image.");
  }
  // Used by the catalog generator with a digest it computes independently.
  // Browser preparation and transfer both recompute the actual digest.
  function inspect(input, sha256) {
    const bytes = bytesOf(input), info = inspectContainer(bytes);
    requireApproval(bytes, sha256);
    return info;
  }
  async function digest(bytes) {
    if (!root.crypto?.subtle) throw new Error("Secure file checks require HTTPS or localhost.");
    return Array.from(new Uint8Array(await root.crypto.subtle.digest("SHA-256", bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  async function inspectApprovedImage(bytes, manualTest) {
    const info = inspectContainer(bytes), sha256 = await digest(bytes);
    return { info, sha256, approved: requireApproval(bytes, sha256, manualTest) };
  }
  async function prepare(input, entry = {}) {
    const bytes = bytesOf(input).slice(), { info, sha256, approved } = await inspectApprovedImage(bytes, false);
    if (entry.bytes !== undefined && entry.bytes !== info.bytes) throw new Error("Firmware size differs from its catalog entry.");
    if (entry.sha256 && entry.sha256.toLowerCase() !== sha256) throw new Error("Firmware hash differs from its catalog entry. Reload the firmware list.");
    return { bytes, info, sha256, name: entry.name || entry.file || "Local firmware", entry: { ...entry, ...approved } };
  }
  async function prepareLocalBin(input, file) {
    const bytes = bytesOf(input).slice();
    // The 0.18 test has a .bin suffix. Only a listed, byte-identical test
    // may use that route. Both preparation and transfer recheck identity.
    const sha256 = await digest(bytes);
    const match = testFirmwares().find(e => experimentalBuilds.includes(e) && e.sha256 === sha256);
    return match ? prepareTest(bytes, file) : prepare(bytes, { file });
  }
  async function prepareTest(input, file) {
    const bytes = bytesOf(input).slice(), { info, sha256, approved } = await inspectApprovedImage(bytes, true);
    return { bytes, info, sha256, name: approved.name, entry: { ...approved, file } };
  }
  function packet(command, offset = 0, data = new Uint8Array()) {
    if (!Object.values(COMMAND).includes(command)) throw new Error("Unknown firmware command.");
    const p = new Uint8Array(64); p[0] = 8; p[1] = command;
    if (command === COMMAND.WRITE) {
      if (!Number.isInteger(offset) || offset < 0 || !data.length || data.length > CHUNK || offset > MAX_IMAGE - data.length) throw new RangeError("Invalid firmware chunk.");
      const v = new DataView(p.buffer); v.setUint32(2, offset, true); v.setUint16(6, data.length, true); p.set(data, 8);
    }
    return p;
  }
  function decodeInfo(reply) {
    if (!(reply instanceof Uint8Array) || reply.length !== 64 || reply[0] !== 1 || reply[1] !== 2) throw new Error("Keyboard identity response was incomplete.");
    const boardId = ((reply[4] << 24) | (reply[5] << 16) | (reply[6] << 8) | reply[7]) >>> 0;
    const native18=boardId===BOARD && reply[16]===0 && [0,1,3,0].every((v,i)=>reply[8+i]===v) &&
      [78,83,76,69,68,3].every((v,i)=>reply[48+i]===v);
    const customFirmware=decodeCustomFirmware(reply,boardId);
    const endgame19=["0.19.0.0","0.19.1.0","0.19.2.0","0.19.3.0"].includes(customFirmware) && [0,1,3,0].every((v,i)=>reply[8+i]===v);
    return {
      boardId, native18, customFirmware,
      nsLed: endgame19 || native18 || boardId === BOARD && reply[16] === 0 && [78,83,76,69,68].every((v,i) => reply[48+i] === v) && [1,2].includes(reply[53]),
      nsLedMax: endgame19 || native18 || boardId === BOARD && reply[16] === 0 && [78,83,76,69,68,2].every((v,i) => reply[48+i] === v),
      basePerformanceFirmware: decodeBasePerformanceFirmware(reply, boardId),
      runMode: reply[16], firmware: Array.from(reply.slice(8, 12)).join("."),
      serial: reply.slice(17, 29).some((x) => x !== 0 && x !== 255) ? Array.from(reply.slice(17, 29), (x) => x.toString(16).padStart(2, "0")).join("") : "",
    };
  }
  async function identity(lease) { return decodeInfo(await lease.request([1, 2], { timeout: 2000 })); }
  function checkIdentity(info, mode, original, explicit = false) {
    if (info.boardId !== BOARD) throw new Error("The selected keyboard has the wrong board ID; no firmware was written.");
    if (info.runMode !== mode) throw new Error(mode === 255 ? "The selected keyboard is still running its app. Select its bootloader to continue." : "The keyboard has not restarted into its application.");
    if (original?.serial && info.serial && original.serial !== info.serial && !explicit) throw new Error("A different keyboard appeared. Select the intended physical keyboard explicitly.");
  }
  async function command(lease, kind, offset, data, timeout = 3000) {
    const reply = await lease.request(packet(kind, offset, data), { timeout });
    if (!(reply instanceof Uint8Array) || reply.length !== 64 || reply[0] !== 8 || reply[1] !== kind) throw new Error("The keyboard returned an unrelated or incomplete firmware response.");
    return reply;
  }
  function requiresRecovery(entry) {
    const [major, minor] = (entry?.customFirmware || "").split(".").map(Number);
    return major > 0 || minor >= 17;
  }
  const recoveryProtocol = () => typeof module !== "undefined" && module.exports ? require("../gamepad/protocol.js") : root.AE64GamepadProtocol;
  async function verifyRecovery(transport, info) {
    const protocol = recoveryProtocol();
    const message = "Endgame requires v0.16.2 recovery setup on this keyboard. Save a USB preference and verify both power-on tests in Diagnostics.";
    if (!protocol?.supportsRecovery(info)) throw new Error(message);
    const read = async () => {
      const data = await protocol.readRecovery(transport, info);
      if (!data.qualified || data.progress !== 3 || !data.revision || !data.preference ||
          data.esc == null || data.space == null || data.confirmable) throw new Error(message);
      return data;
    };
    const a = await read(), b = await read();
    if (["revision", "pressedMax", "releasedMin", "preference", "mouseSpeed", "slot", "active", "reason"]
        .some((key) => a[key] !== b[key])) throw new Error("Recovery settings changed during verification. Check Diagnostics and retry.");
    return b;
  }
  // Only these hash-pinned Endgame candidates accept a running version in place of recovery proof.
  // v0.18 identifies itself using NSLED revision 3 instead of the AE64 version marker.
  async function verifyUpgrade(transport, info, entry) {
    if (info.boardId !== BOARD || info.runMode !== 0 || !info.serial)
      throw new Error("Endgame requires a running keyboard with a readable device ID.");
    if (entry.sha256 === endgame191Test.sha256 || entry.sha256 === endgame192Test.sha256 || entry.sha256 === endgame193Test.sha256) {
      const version = info.native18 ? "0.18.0.0" : info.customFirmware;
      const parts = version?.split(".").map(Number);
      if (parts?.length === 4 && parts.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) {
        const [major, minor, patch] = parts;
        if (major > 0 || minor > 16 || (minor === 16 && patch >= 2)) return;
      }
      throw new Error("Direct upgrade requires a running AE64 Pro custom firmware v0.16.2 or newer. Install v0.16.2 first.");
    }
    await verifyRecovery(transport, info);
  }
  function requireSameDevice(original, found) {
    if (!original.serial || original.serial !== found.serial)
      throw new Error("Endgame stopped. The returning device has a blank ID or is a different keyboard. Use Factory USB recovery firmware.");
  }
  // Keep the update lease through the write and independent readback. Only
  // the active profile can be saved safely. Profile 1 owns the device proof.
  async function finishPreparationInstall(lease, info, delay) {
    const protocol = recoveryProtocol(), wire = { raw: lease.request };
    const read = () => protocol.readRecovery(wire, info);
    const original = await read();
    async function select(slot) {
      await lease.request([2, 3, 2, slot]);
      for (let i = 0; i < 30; i++) {
        await delay(100);
        const current = await read();
        if (current.slot === slot) return current;
      }
      throw new Error("The keyboard did not switch to profile " + (slot + 1) + ".");
    }
    let revision, restored;
    try {
      const saved = original.slot ? await select(0) : original;
      if (saved.revision !== original.revision) throw new Error("The settings changed while switching profiles.");
      for (let i = 0; ; i++) {
        try {
          revision = await protocol.resetRecoveryForInstall(wire, info, saved);
          break;
        } catch (error) {
          // Only an explicit busy rejection guarantees no write occurred.
          if (!(error instanceof protocol.KeyboardRejectedError) || error.status !== 3 || i >= 19) throw error;
          await delay(150);
          const latest = await read();
          if (latest.revision !== saved.revision || latest.slot !== 0) throw error;
        }
      }
    } finally {
      if (original.slot) restored = await select(original.slot);
    }
    if (restored && (restored.revision !== revision || restored.progress || restored.confirmable ||
        restored.pressedMax !== 65535 || restored.releasedMin !== 65535 ||
        restored.preference !== original.preference || restored.mouseSpeed !== original.mouseSpeed))
      throw new Error("The restored profile did not confirm the device-wide recovery reset.");
  }
  class Updater {
    constructor({ reconnect, progress = () => {}, delay = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
      if (typeof reconnect !== "function") throw new TypeError("A bootloader/application reconnection handler is required.");
      this.reconnect = reconnect; this.progress = progress; this.delay = delay; this.running = false;
    }
    async run(prepared, transport) {
      if (this.running) throw new Error("A firmware transfer is already running.");
      this.running = true;
      let lease = null, active = transport, original = null, reconnectIdentity = null, validated = false, wrote = false, completed = false, owned = false;
      const image = prepared.bytes.slice();
      try {
        // Revalidate a private copy immediately before any device operation.
        const { info, sha256, approved: expected } = await inspectApprovedImage(image, prepared.entry.kind === "development");
        if (sha256 !== prepared.sha256) throw new Error("The selected image changed after validation.");
        if (!active?.connected) throw new Error("Connect the intended keyboard or its bootloader first.");
        this.progress({ phase: "identity", percent: 0, written: 0, total: image.length });
        lease = await active.acquireExclusive(); owned = true; original = await identity(lease); reconnectIdentity = original;
        if (original.boardId !== BOARD || ![0, 255].includes(original.runMode)) throw new Error("The connected device did not identify a supported AE64 Pro application or bootloader.");
        // Re-evaluate inside the exclusive lease, using the hash-bound target.
        // A stale dialog, an uploaded filename or an explicit picker cannot grant proof.
        const endgame = requiresRecovery(expected);
        if (endgame) {
          await verifyUpgrade({ raw: lease.request }, original, expected);
          const current = await identity(lease);
          checkIdentity(current, 0, original);
          requireSameDevice(original, current);
          if (current.customFirmware !== original.customFirmware || current.native18 !== original.native18 ||
              current.firmware !== original.firmware) throw new Error("Firmware changed during upgrade verification.");
        }
        if (original.runMode === 0) {
          this.progress({ phase: "entering", percent: 0, written: 0, total: image.length });
          try { await command(lease, COMMAND.ENTER, undefined, undefined, 10000); }
          catch (error) { this.progress({ phase: "awaitingBoot", percent: 0, detail: "Waiting for the bootloader after the application disconnected.", entryError: error.message }); }
          await lease.release(); lease = null; await active.close().catch(() => {});
          this.progress({ phase: "awaitingBoot", percent: 0, written: 0, total: image.length });
          const preferred = active.device;
          const found = await this.reconnect({ mode: 255, original, preferred, endgame });
          active = found.transport; lease = await active.acquireExclusive();
          const bootInfo = await identity(lease);
          checkIdentity(bootInfo, 255, original, Boolean(found.explicit));
          // Factory V1.0.4.0 returns an empty ID. Keep the running application's
          // UID for the restart and never guess between unrelated HID devices.
          if (endgame) {
            if (bootInfo.serial) requireSameDevice(original, bootInfo);
            else if (!found.explicit && (!preferred || active.device !== preferred))
              throw new Error("Choose the recovery keyboard with Allow recovery keyboard before writing Endgame.");
          } else if (found.explicit && bootInfo.serial !== original.serial) reconnectIdentity = bootInfo;
        } else checkIdentity(original, 255);
        const ackStatuses = new Set();
        for (let off = 0; off < image.length; off += CHUNK) {
          const data = image.subarray(off, off + CHUNK);
          wrote = true; // A timed-out ACK does not prove the write was absent.
          const reply = await command(lease, COMMAND.WRITE, off, data);
          ackStatuses.add(new DataView(reply.buffer, reply.byteOffset, reply.byteLength).getUint32(2, true));
          this.progress({ phase: "writing", written: off + data.length, total: image.length, percent: Math.floor((off + data.length) / image.length * 95) });
        }
        // The factory's per-chunk byte/4095 comparison is invalid. An ACK means
        // receipt only; success is gated by the separate image-validation reply.
        this.progress({ phase: "validating", percent: 96, written: image.length, total: image.length });
        const result = await command(lease, COMMAND.VALIDATE, undefined, undefined, 10000);
        if (result[2] !== 1) throw new Error("The keyboard rejected the complete image. It has been left in bootloader mode; select an intact stock image and start a new update.");
        validated = true;
        this.progress({ phase: "restarting", percent: 98, written: image.length, total: image.length });
        try { await command(lease, COMMAND.RESTART); } catch (_) { /* Reset can remove USB before its response. */ }
        await lease.release(); lease = null; await active.close().catch(() => {});
        this.progress({ phase: "awaitingApp", percent: 99, written: image.length, total: image.length });
        // Endgame must return with the original application UID. Other updates
        // can follow an explicitly selected replacement bootloader.
        const found = await this.reconnect({ mode: 0, original: reconnectIdentity, preferred: active.device, endgame });
        active = found.transport; lease = await active.acquireExclusive();
        const app = await identity(lease); checkIdentity(app, 0, reconnectIdentity, Boolean(found.explicit));
        if (endgame) requireSameDevice(original, app);
        if (expected.appVersion && app.firmware !== expected.appVersion) throw new Error(`An application reconnected, but reports ${app.firmware} instead of ${expected.appVersion}.`);
        if (expected.customFirmware && app.customFirmware !== expected.customFirmware)
          throw new Error(`The keyboard reconnected, but did not confirm custom firmware v${expected.customFirmware}.`);
        if (expected.basePerformanceFirmware && app.basePerformanceFirmware !== expected.basePerformanceFirmware)
          throw new Error(`The keyboard reconnected, but did not confirm ${expected.basePerformanceFirmware}.`);
        if (Boolean(expected.native18) !== Boolean(app.native18) || Boolean(expected.nsLed) !== Boolean(app.nsLed) || Boolean(expected.nsLedMax) !== Boolean(app.nsLedMax)) throw new Error("NS-LED identity mismatch after reconnect.");
        if ((expected.kind === "stock" || expected.factoryIdentity) && (app.customFirmware || app.basePerformanceFirmware))
          throw new Error("The keyboard reconnected reporting experimental firmware. The factory image could not be confirmed.");
        const recoveryReset = expected.customFirmware === "0.16.2.0";
        if (recoveryReset) {
          this.progress({ phase: "resettingRecovery", percent: 99, written: image.length, total: image.length });
          try {
            if (!app.serial || (original.serial && original.serial !== app.serial))
              throw new Error("The returning keyboard identity could not be confirmed.");
            await finishPreparationInstall(lease, app, this.delay);
          } catch (error) {
            throw new Error("v0.16.2 restarted but recovery setup could not be reset and verified. Reflash v0.16.2 before upgrading. " + error.message);
          }
        }
        completed = true; this.progress({ phase: "complete", percent: 100, written: image.length, total: image.length });
        return { transport: active, info: app, image: info, validated: true, recoveryReset, chunkAckWords: Array.from(ackStatuses) };
      } catch (error) {
        error.firmwareStage = { wrote, validated };
        this.progress({ phase: "error", detail: error.message, wrote, validated }); throw error;
      } finally {
        if (lease) await lease.release();
        if (!completed && owned && active?.connected) await active.close().catch(() => {});
        this.running = false;
      }
    }
  }
  const api = Object.freeze({ requiresRecovery, verifyRecovery, verifyUpgrade, BOARD, HEADER, CHUNK, MAX_IMAGE, COMMAND, experimentalBuilds, prepareLocalBin, testFirmwares, localTestFirmwares, localDevelopmentDownloads, localFileTestFirmwares, crc32, inspectContainer, inspect, prepare, prepareTest, packet, decodeInfo, checkIdentity, identity, Updater });
  root.AE64Firmware = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
