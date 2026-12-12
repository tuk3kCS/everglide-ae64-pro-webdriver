/* Original AE64 updater reconstructed from the factory driver. SPDX-License-Identifier: MIT */
(function (root) {
  "use strict";
  const { decodeCustomFirmware, decodeBasePerformanceFirmware } = typeof module !== "undefined" && module.exports ? require("../../protocol.js") : root.AE64Protocol;
  const BOARD = 0x0030000a, HEADER = 4096, CHUNK = 56, MAX_IMAGE = 256 * 1024;
  const BASE_PERFORMANCE = "v0.1.0.0-base-performance";
  const BASE_PERFORMANCE_MARKER = [65, 69, 80, 66, 1, 0, 1, 0, 0];
  const CUSTOM_MARKER = [65, 69, 54, 52, 1]; // DeviceInfo marker format, independent of the four version bytes.
  const SAFE_MODE_BASE = "0.16.1.0";
  // Exact release identities are independent of filenames and downloaded catalog metadata.
  const RELEASE_IMAGES = Object.freeze([
    [116464, "c7b14473c088edd1eb48fcf8099a3ac3c3a58b381f6793c8b3b8ba3a85d10785", "0.0.5.0"],
    [116608, "f950df33cb39f21b73a8d836262453561b11f95b4152409efde620fac6c04c85", "0.0.6.0"],
    [116992, "4381feb550b632cd5e9aaf9e7737a7ac039bd0cbf771bd28795be02151919042", "0.0.7.0"],
    [118232, "3fcca6d179cba068cb9204dd0cc5fd673f277560781844bd003a54ff4f94d522", "0.0.8.0"],
    [118776, "3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d", "0.1.0.0"],
    [145440, "ec90108b7f9eb6c6933c185d08083c2b54eebacd901d3e8df8ece139252444da", "0.1.0.0", "0.10.0.0"],
    [148480, "d7412013a83ad47b32fe3d98b1ff958a73ccc86ddfda0990b3560665a233cfd4", "0.1.0.0", "0.12.0.0"],
    [149048, "532e45b8fbdc4f5dda603eda27bf223ead4817b3ae2815ba2b0bbe70126f685b", "0.1.0.0", "0.14.0.0"],
    [149912, "22f9e38ba76e3b1c57019fe3a1dc1c07c00f4a73e8dac9512e135442cac45ee7", "0.1.0.0", "0.14.1.0"],
    [156528, "72f8d6310c7a720faec6b1905b002f68d96e4ad794ce8a65d594071e8c3c691d", "0.1.0.0", "0.14.7.0"],
  ].map(([bytes, sha256, appVersion, customFirmware]) => Object.freeze({
    bytes, sha256, appVersion, customFirmware, kind: customFirmware ? "custom" : "stock", experimental: Boolean(customFirmware),
  })));
  const ep2Archive = "custom/ae64-xinput/v0.17-endgame/ep2-diagnosis";
  const developmentDownloads = Object.freeze([{
    id: "v0.16.1-safe-mode", name: "v0.16.1 Safe Mode", customFirmware: SAFE_MODE_BASE,
    file: "custom/ae64-xinput/v0.16.1/AE64-Pro-v0.16.1-safe-mode.candidate", bytes: 162312,
    sha256: "a05853a616a525401bd2553b11b5c8d46a25bbbef80f3307f65184f344d6c9d5",
    description: "The v0.16 input pipeline with native USB and Esc + Space Safe Mode. Verify this recovery gesture before testing v0.17.",
  }, {
    id: "v0.17-endgame", name: "v0.17 Endgame Managed USB with Safe Mode", customFirmware: "0.17.2.56",
    file: "custom/ae64-xinput/v0.17-endgame/managed-safe-mode/AE64-Pro-v0.17-endgame-managed-usb-safe-mode.candidate", bytes: 170816,
    sha256: "497948a57af8fc6a7b211eab19459f859b4abb858a133e314e1062ca81a675f1",
    requiresSafeMode: true,
    description: "Managed USB DMA, input concurrency and optimized travel math. Hardware testing found a persistent USB completion failure on normal startup. For local testing after a verified v0.16.1 Safe Mode boot.",
  }, {
    id: "v0.17.3-ep2-custom", name: "v0.17.3.56 EP2 diagnostic (custom publisher)", customFirmware: "0.17.3.56",
    file: `${ep2Archive}/custom/AE64-Pro-v0.17.3-ep2-custom.candidate`, bytes: 169848,
    sha256: "b36653f5170fc0847f070b6095142f68a0bc5130dcf921e199469c420cd0c0b0",
    requiresSafeMode: true,
    description: "Captures EP2 completion failures with the custom descriptor publisher. Test locally after a verified v0.16.1 Safe Mode boot.",
  }, {
    id: "v0.17.3-ep2-factory", name: "v0.17.3.57 EP2 diagnostic (factory publisher)", customFirmware: "0.17.3.57",
    file: `${ep2Archive}/factory/AE64-Pro-v0.17.3-ep2-factory.candidate`, bytes: 170112,
    sha256: "e925b69f7ce89a2b0c2eb0458c0e35968161f118e4de4afb5ac08c7f05fef1fe",
    requiresSafeMode: true,
    description: "Captures EP2 completion failures with the factory descriptor publisher and the managed queue. Test locally after a verified v0.16.1 Safe Mode boot.",
  }, {
    id: "v0.17.3-native-usb-rollback", name: "v0.17.3.52 Endgame native USB rollback", customFirmware: "0.17.3.52",
    file: `${ep2Archive}/rollback/AE64-Pro-v0.17.3-native-usb-rollback.candidate`, bytes: 163560,
    sha256: "bb68cc7fdd18bc514abd902f034ce1b50c2f1c2718fc918a50b14699fad3ea35",
    description: "Native USB with Endgame travel math, input concurrency and Esc + Space Safe Mode. Available for local rollback.",
  }].map((entry) => Object.freeze({
    ...entry, kind: "development", appVersion: "0.1.0.0", releaseName: entry.name,
  })));
  function isLoopback() {
    return ["127.0.0.1", "localhost", "[::1]"].includes(root.location?.hostname);
  }
  function localTestFirmwares() {
    return isLoopback() ? developmentDownloads : [];
  }
  function localDevelopmentDownloads() {
    return localTestFirmwares();
  }
  function localFileTestFirmwares() {
    return localTestFirmwares();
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
    if (manualTest) throw new Error("This development image is not approved for local testing.");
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
    return {
      boardId, customFirmware: decodeCustomFirmware(reply, boardId),
      basePerformanceFirmware: decodeBasePerformanceFirmware(reply, boardId),
      runMode: reply[16], firmware: Array.from(reply.slice(8, 12)).join("."),
      serial: reply.slice(17, 29).some((x) => x !== 0 && x !== 255) ? Array.from(reply.slice(17, 29), (x) => x.toString(16).padStart(2, "0")).join("") : "",
    };
  }
  async function identity(lease) { return decodeInfo(await lease.request([1, 2], { timeout: 2000 })); }
  function upgradePrerequisite(entry, info, boot) {
    if (!entry?.requiresSafeMode) return "";
    if (info?.runMode !== 0 || info.customFirmware !== SAFE_MODE_BASE)
      return "Install v0.16.1 Safe Mode and connect to it before testing v0.17.";
    if (!boot?.safe || boot.reason !== "esc-space")
      return "Unplug USB, hold Esc + Space fully down, then reconnect and confirm Safe USB Mode on v0.16.1.";
    return "";
  }
  async function qualifyUpgrade(lease, expected, original) {
    if (!expected.requiresSafeMode) return;
    if (original.runMode !== 0 || original.customFirmware !== SAFE_MODE_BASE)
      throw new Error(upgradePrerequisite(expected, original));
    const api = typeof module !== "undefined" && module.exports ? require("../gamepad/protocol.js") : root.AE64GamepadProtocol;
    const boot = await api.readPowerOnSafeMode({ raw: lease.request }).catch(() => null);
    const blocked = upgradePrerequisite(expected, original, boot);
    if (blocked) throw new Error(blocked);
    if (!original.serial) throw new Error("The keyboard must report its serial to verify the same device through the recovery handoff.");
  }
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
        await qualifyUpgrade(lease, expected, original);
        if (original.runMode === 0) {
          this.progress({ phase: "entering", percent: 0, written: 0, total: image.length });
          try { await command(lease, COMMAND.ENTER, undefined, undefined, 10000); }
          catch (error) { this.progress({ phase: "awaitingBoot", percent: 0, detail: "Waiting for the bootloader after the application disconnected.", entryError: error.message }); }
          await lease.release(); lease = null; await active.close().catch(() => {});
          this.progress({ phase: "awaitingBoot", percent: 0, written: 0, total: image.length });
          const found = await this.reconnect({ mode: 255, original, preferred: active.device });
          active = found.transport; lease = await active.acquireExclusive();
          const bootInfo = await identity(lease);
          if (expected.requiresSafeMode && bootInfo.serial !== original.serial)
            throw new Error("Recovery did not identify the v0.16.1 keyboard that passed the Safe Mode check.");
          checkIdentity(bootInfo, 255, original, Boolean(found.explicit));
          if (found.explicit && bootInfo.serial !== original.serial) reconnectIdentity = bootInfo;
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
        // Reconnect to the device actually written, including an explicitly
        // selected bootloader. Never fall back to an untouched original keyboard.
        const found = await this.reconnect({ mode: 0, original: reconnectIdentity, preferred: active.device });
        active = found.transport; lease = await active.acquireExclusive();
        const app = await identity(lease); checkIdentity(app, 0, reconnectIdentity, Boolean(found.explicit));
        if (expected.appVersion && app.firmware !== expected.appVersion) throw new Error(`An application reconnected, but reports ${app.firmware} instead of ${expected.appVersion}.`);
        if (expected.customFirmware && app.customFirmware !== expected.customFirmware)
          throw new Error(`The keyboard reconnected, but did not confirm custom firmware v${expected.customFirmware}.`);
        if (expected.basePerformanceFirmware && app.basePerformanceFirmware !== expected.basePerformanceFirmware)
          throw new Error(`The keyboard reconnected, but did not confirm ${expected.basePerformanceFirmware}.`);
        if (expected.kind === "stock" && (app.customFirmware || app.basePerformanceFirmware))
          throw new Error("The keyboard reconnected reporting experimental firmware. The factory image could not be confirmed.");
        completed = true; this.progress({ phase: "complete", percent: 100, written: image.length, total: image.length });
        return { transport: active, info: app, image: info, validated: true, chunkAckWords: Array.from(ackStatuses) };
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
  const api = Object.freeze({ BOARD, HEADER, CHUNK, MAX_IMAGE, COMMAND, localTestFirmwares, developmentDownloads, localDevelopmentDownloads, localFileTestFirmwares, upgradePrerequisite, crc32, inspectContainer, inspect, prepare, prepareTest, packet, decodeInfo, checkIdentity, identity, Updater });
  root.AE64Firmware = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
