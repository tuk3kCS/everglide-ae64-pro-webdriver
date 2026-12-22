/* Original AGP1 configuration protocol. SPDX-License-Identifier: MIT */
(function (root) {
  "use strict";
  const Model = root.AE64GamepadModel || (typeof require === "function" ? require("./model.js") : null);
  const { ENDGAME_013 } = typeof module !== "undefined" && module.exports ? require("../../protocol.js") : root.AE64Protocol;
  const MAGIC = [65, 71, 80, 49], CONFIG_MAGIC = [65, 71, 67, 50];
  const FAMILY = 0x10, VERSION = 1, BOARD = 0x0030000a, CONFIG_BYTES = 208;
  const CONFIG_VERSION = 2, ANALOG_COUNT = 10, BINDING_BYTES = 8;
  const POINTS_OFFSET = 16 + ANALOG_COUNT * BINDING_BYTES;
  const DIGITAL_OFFSET = POINTS_OFFSET + ANALOG_COUNT * BINDING_BYTES;
  const CMD = Object.freeze({ INFO: 0x20, BEGIN: 0x21, WRITE: 0x22, COMMIT: 0x23, ABORT: 0x24, READ: 0x25, USB_STATUS: 0x26, USB_SET: 0x27, DIAGNOSTICS: 0x28, REPORT_TUNING: 0x29, STORAGE_STATUS: 0x2e, RUNTIME_DIAGNOSTICS: 0x2f, SCAN_RATE: 0x36, NATIVE_WATCHDOG: 0x37, ADC_PIPELINE: 0x38, KEYBOARD_TRANSPORT: 0x39, STAGE_TIMING: 0x3a, POWER_ON_SAFE_MODE: 0x3b, SAFE_MODE_CAPTURE: 0x3c, PROFILE_WRITE_LEASE: 0x3d, EP2_TRACE: 0x3e, QOL_CONTROLS: 0x3f, KEY_SNAPSHOT: 0x40, SCAN_INTERVALS: 0x41 });
  const RECOVERY_FIRMWARE = Object.freeze(["0.16.2.0", "0.17.5.2", "0.17.6.0", ...ENDGAME_013.all]);
  const QOL_FIRMWARE = Object.freeze(["0.16.1.1", "0.17.5.1", ...RECOVERY_FIRMWARE]);
  const MODES = ["off", "controller", "mixed"], OPPOSITION = ["difference", "neutral", "deeper"];
  const STATUS = ["ok", "unsupported operation", "invalid packet", "configuration conflict", "invalid configuration", "transfer incomplete", "checksum mismatch", "backend unavailable", "storage failure"];
  const NATIVE_DIAGNOSTICS_BUILDS = new Set(["0.14.5.0", "0.14.6.0", "0.14.7.0", "0.15.0.0", "0.15.1.0", "0.16.0.0", "0.16.1.0", "0.17.0.0", "0.17.0.7", "0.17.0.8", "0.17.0.12", "0.17.0.18", "0.17.0.50", "0.17.1.50", "0.17.2.56", "0.17.3.52", "0.17.3.56", "0.17.3.57", "0.17.4.56", "0.17.4.58", "0.17.4.63", "0.17.5.63", "0.17.5.64"]);
  function supportsNativeDiagnostics(info) {
    return Boolean(info?.basePerformanceFirmware) || NATIVE_DIAGNOSTICS_BUILDS.has(info?.customFirmware) ||
      QOL_FIRMWARE.includes(info?.customFirmware);
  }
  let sequence = 0;
  class UnsupportedFirmwareError extends Error { constructor(message = "This keyboard is running firmware without the verified custom gamepad protocol.") { super(message); this.name = "UnsupportedFirmwareError"; } }
  class KeyboardRejectedError extends Error {
    constructor(status, command) { super(`Keyboard rejected ${command === CMD.COMMIT ? "profile" : "request"}: ${STATUS[status] || "unknown error"}.`); this.name = "KeyboardRejectedError"; this.status = status; this.command = command; this.rejected = true; }
  }
  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const value of bytes) { crc ^= value; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
    return (crc ^ 0xffffffff) >>> 0;
  }
  const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  function encode(input) {
    const config = Model.validate(input), bytes = new Uint8Array(CONFIG_BYTES), data = view(bytes);
    bytes.set(CONFIG_MAGIC); bytes[4] = CONFIG_VERSION; bytes[5] = MODES.indexOf(config.mode); bytes[6] = config.transport === "hid" ? 1 : 2;
    config.sticks.forEach((stick, i) => { bytes[7 + i] = Number(stick.circular) | (OPPOSITION.indexOf(stick.opposition) << 1); data.setUint16(10 + i * 2, Math.round(stick.deadzone * 10000), true); });
    data.setUint16(14, 24, true);
    config.bindings.forEach((binding, i) => {
      const key = binding.key === null ? 255 : binding.key;
      if (i >= ANALOG_COUNT) { bytes[DIGITAL_OFFSET + i - ANALOG_COUNT] = key; return; }
      const offset = 16 + i * BINDING_BYTES;
      bytes[offset] = key;
      data.setUint16(offset + 2, Model.um(binding.startMm), true); data.setUint16(offset + 4, Model.um(binding.endMm), true); data.setUint16(offset + 6, Model.um(binding.maxTravelMm), true);
      bytes.set(binding.curve.flat(), POINTS_OFFSET + i * BINDING_BYTES);
    });
    return bytes;
  }
  function decode(bytes, name = "Keyboard gamepad profile") {
    if (!(bytes instanceof Uint8Array) || bytes.length !== CONFIG_BYTES || !CONFIG_MAGIC.every((v, i) => bytes[i] === v) || bytes[4] !== CONFIG_VERSION || bytes[9] !== 0 || view(bytes).getUint16(14, true) !== 24 || bytes.slice(DIGITAL_OFFSET + 14).some(Boolean)) throw new Error("Unsupported or damaged gamepad configuration.");
    if (bytes[5] > 2 || ![1, 2].includes(bytes[6]) || [bytes[7], bytes[8]].some((v) => (v & ~7) || (v >> 1) > 2)) throw new Error("Invalid gamepad mode settings.");
    const data = view(bytes), config = Model.defaults(); config.name = name; config.mode = MODES[bytes[5]]; config.transport = bytes[6] === 1 ? "hid" : "xinput";
    config.sticks = [0, 1].map((i) => ({ circular: Boolean(bytes[7 + i] & 1), opposition: OPPOSITION[bytes[7 + i] >> 1], deadzone: data.getUint16(10 + i * 2, true) / 10000 }));
    config.bindings = Model.CONTROLS.map(({ id }, i) => {
      const o = 16 + i * BINDING_BYTES, key = bytes[i < ANALOG_COUNT ? o : DIGITAL_OFFSET + i - ANALOG_COUNT];
      const binding = { control: id, key: key === 255 ? null : key };
      if (i >= ANALOG_COUNT) return binding;
      if (bytes[o + 1]) throw new Error("Invalid analog binding.");
      const points = POINTS_OFFSET + i * BINDING_BYTES;
      return { ...binding, curve: Array.from({ length: 4 }, (_, j) => [bytes[points + 2 * j], bytes[points + 2 * j + 1]]),
        startMm: data.getUint16(o + 2, true) / 1000, endMm: data.getUint16(o + 4, true) / 1000, maxTravelMm: data.getUint16(o + 6, true) / 1000 };
    });
    return Model.validate(config);
  }
  function packet(command, payload = [], seq = (++sequence & 255)) {
    if (payload.length > 54) throw new RangeError("AGP1 payload exceeds 54 bytes.");
    const bytes = new Uint8Array(64); bytes.set([FAMILY, command, VERSION, seq, ...MAGIC, 0, payload.length]); bytes.set(payload, 10); return bytes;
  }
  async function request(transport, command, payload = [], beforeSend, operation = 0) {
    if (!transport?.raw) throw new Error("A connected AE64 transport is required.");
    const outgoing = packet(command, payload);
    outgoing[8] = operation;
    const reply = await transport.raw(outgoing, { beforeSend, timeout: 1500, matcher: (b) => (b[0] === FAMILY && b[1] === 255) || (b[0] === FAMILY && b[1] === command && b[3] === outgoing[3] && MAGIC.every((v, i) => b[4 + i] === v)) });
    if (reply[0] === FAMILY && reply[1] === 255) throw new UnsupportedFirmwareError();
    if (reply.length !== 64 || reply[0] !== FAMILY || reply[1] !== command || reply[2] !== VERSION || reply[3] !== outgoing[3] || !MAGIC.every((v, i) => reply[4 + i] === v) || reply[9] > 54) throw new Error("Invalid custom-firmware reply.");
    if (reply[8] !== 0) throw new KeyboardRejectedError(reply[8], command);
    return reply.slice(10, 10 + reply[9]);
  }
  async function probe(transport) {
    const bytes = await request(transport, CMD.INFO);
    if (bytes.length !== 20 || view(bytes).getUint32(0, true) !== BOARD || bytes[5] !== 24 || bytes[6] !== VERSION || bytes[7] !== 0 || view(bytes).getUint16(14, true) !== CONFIG_BYTES) throw new UnsupportedFirmwareError("The keyboard did not identify the supported AE64 gamepad firmware.");
    const data = view(bytes);
    return { verified: true, protocolVersion: VERSION, boardId: BOARD, transports: { hid: Boolean(bytes[4] & 1), xinput: Boolean(bytes[4] & 2) }, persistent: Boolean(bytes[4] & 4), usbDeviceSwitch: Boolean(bytes[4] & 8), usbDevicePersistent: Boolean(bytes[4] & 16), curvePoints: Boolean(bytes[4] & 32), diagnostics: Boolean(bytes[4] & 64), reportTuning: Boolean(bytes[4] & 128), revision: data.getUint32(8, true), maxTravelUm: data.getUint16(12, true), configBytes: CONFIG_BYTES, crc32: data.getUint32(16, true) };
  }
  function requireCurvePoints(caps) {
    if (!caps.curvePoints) throw new UnsupportedFirmwareError("Install AE64 Pro custom firmware v0.10 to read or write four-point gamepad profiles.");
  }
  const locks = new WeakSet();
  function decodeUsbState(bytes) {
    if (bytes.length !== 12 || view(bytes).getUint32(0, true) !== BOARD || bytes[4] !== VERSION || bytes[5] > 1 || bytes[6] > 1 || bytes[7] > 2 || (bytes[7] === 0 && bytes[5] !== bytes[6])) throw new Error("Invalid Xbox USB device state reply.");
    return { boardId: BOARD, protocolVersion: VERSION, enabled: Boolean(bytes[5]), targetEnabled: Boolean(bytes[6]), phase: bytes[7], revision: view(bytes).getUint32(8, true) };
  }
  async function requireUsbSwitch(transport) {
    if (!transport?.raw || transport.connected === false) throw new Error("A connected AE64 transport is required.");
    const caps = await probe(transport);
    if (!caps.usbDeviceSwitch) throw new UnsupportedFirmwareError("This firmware cannot show or hide the Xbox USB device. Install firmware with USB device switching support.");
    return caps;
  }
  async function readUsbState(transport) {
    await requireUsbSwitch(transport);
    return decodeUsbState(await request(transport, CMD.USB_STATUS));
  }
  async function readDiagnostics(transport) {
    const caps = await probe(transport);
    if (!caps.diagnostics) throw new UnsupportedFirmwareError("Controller diagnostics require v0.11 firmware.");
    const p = await request(transport, CMD.DIAGNOSTICS), data = view(p);
    if (p.length !== 45 || p[0] !== 1 || p[2] > 2 || p.slice(3, 6).some((v) => v > 1) ||
        p[6] > 4 || p[7] > 6 || p[8] > 1) throw new Error("Invalid controller diagnostics reply.");
    const outcomes = ["Idle", "Pending", "USB configured", "ACK timed out", "Endpoint flush failed", "USB configuration timed out", "Storage failed"];
    const names = ["evaluations", "invalidFrames", "submissions", "completions", "busy", "rejections", "unexpectedCompletions", "watchdogs", "revision"];
    const counters = Object.fromEntries(names.map((name, index) => [name, data.getUint32(9 + index * 4, true)]));
    return { profile: p[1], mode: MODES[p[2]], enabled: Boolean(p[3]), targetEnabled: Boolean(p[4]),
      savedEnabled: Boolean(p[5]), phase: p[6], outcome: p[7], outcomeLabel: outcomes[p[7]], needsRelease: Boolean(p[8]), ...counters };
  }
  async function readStorageStatus(transport) {
    try {
      if (!(await probe(transport)).diagnostics) return null;
      const reply = await request(transport, CMD.STORAGE_STATUS);
      if (reply.length !== 2 || reply[0] !== 1 || reply[1] !== 0)
        throw new Error("Unsupported transactional storage status reply.");
      return { schema: 1, available: false };
    } catch (error) {
      if (error instanceof UnsupportedFirmwareError ||
          (error instanceof KeyboardRejectedError && error.command === CMD.STORAGE_STATUS && error.status === 1))
        return null;
      throw error;
    }
  }
  async function readRuntimeDiagnostics(transport, { basePerformance = false, beforeSend } = {}) {
    let reply;
    try {
      if (!basePerformance && !(await probe(transport)).diagnostics) return null;
      reply = await request(transport, CMD.RUNTIME_DIAGNOSTICS, [], beforeSend);
    } catch (error) {
      if (error instanceof UnsupportedFirmwareError ||
          (error instanceof KeyboardRejectedError && error.command === CMD.RUNTIME_DIAGNOSTICS && error.status === 1))
        return null;
      throw error;
    }
    const availability = reply[1];
    if (reply.length !== 54 || reply[0] !== 1) throw new Error("Invalid runtime diagnostics reply.");
    const data = view(reply);
    const counter = (offset) => data.getUint32(offset, true);
    const value16 = (offset) => data.getUint16(offset, true);
    function queue(offset) {
      const depth = reply[offset], highWater = reply[offset + 1];
      if (depth === 255 || highWater === 255) return null;
      if (depth > highWater) throw new Error("Invalid runtime diagnostics queue.");
      return { depth, highWater };
    }
    return {
      schema: 1,
      queues: availability & 1 ? { boot: queue(2), nkro: queue(4) } : null,
      reconciliation: availability & 2 ? { periodic: counter(8), priority: counter(12), deferred: counter(16) } : null,
      timing: availability & 4 ? { maxScanMs: value16(6), maxSchedulerMs: value16(20) } : null,
      minSampledSp: availability & 8 ? counter(22) : null,
      writeSubmissions: availability & 16 ? { boot: counter(26), nkro: counter(30) } : null,
      writeRejections: availability & 32 ? { boot: counter(34), nkro: counter(38) } : null,
      heap: availability & 64 ? { peakAccountedBytes: value16(42), minimumUnaccountedBytes: value16(44) } : null,
      fullLengthCompletions: availability & 128 ? { boot: counter(46), nkro: counter(50) } : null,
    };
  }
  async function diagnosticCounterPair(transport, command, beforeSend) {
    try {
      const reply = await request(transport, command, [], beforeSend);
      if (reply.length !== 12 || reply[0] !== 1 || (reply[1] & ~1) || reply[2] || reply[3])
        throw new Error("Invalid diagnostic snapshot.");
      if (!(reply[1] & 1)) return null;
      const data = view(reply);
      return [data.getUint32(4, true), data.getUint32(8, true)];
    } catch (error) {
      if (error instanceof UnsupportedFirmwareError ||
          (error instanceof KeyboardRejectedError && error.command === command && error.status === 1))
        return null;
      throw error;
    }
  }
  async function readScanRate(transport, beforeSend) {
    const pair = await diagnosticCounterPair(transport, CMD.SCAN_RATE, beforeSend);
    return pair && { scans: pair[0], tick: pair[1] };
  }
  async function readNativeWatchdog(transport, beforeSend) {
    const pair = await diagnosticCounterPair(transport, CMD.NATIVE_WATCHDOG, beforeSend);
    return pair && { boot: pair[0], sharedEp2: pair[1] };
  }
  async function readAdcPipeline(transport, beforeSend) {
    const reply = await request(transport, CMD.ADC_PIPELINE, [], beforeSend);
    if (reply.length !== 36 || reply[0] !== 1 || (reply[1] & ~0x40) !== 0x1f || reply[2] || reply[3])
      throw new Error("Invalid ADC pipeline snapshot.");
    const data = view(reply);
    return {
      helperInvocations: data.getUint32(4, true), filterPublications: data.getUint32(8, true),
      scannerInvocations: data.getUint32(12, true), completedTraversals: data.getUint32(16, true),
      publicationOverlaps: data.getUint32(20, true), tick: data.getUint32(24, true),
      machineTimer: reply[1] & 0x40 ? data.getBigUint64(28, true) : null,
      freshAcquisitions: null,
    };
  }
  async function readKeySnapshot(transport, id, beforeSend) {
    if (!Number.isInteger(id) || id < 0 || id >= 64) throw new RangeError("Invalid physical key ID.");
    const p = await request(transport, CMD.KEY_SNAPSHOT, [id], beforeSend);
    if (p.length !== 54 || p[0] !== 1 || p[1] !== id || p[2] >= 6 || p[3] >= 21 || p[4] >= 4 ||
        p[6] > 1 || (p[31] & 0xf8) || ![0, 1, 255].includes(p[38]) ||
        (p[53] === 255 ? p[33] !== 255 : p[53] > 128 || p[33] > p[53]))
      throw new Error("Invalid physical key snapshot.");
    const data = view(p), word = offset => data.getUint16(offset, true);
    const flags = word(30), flagNames = ["held", "nativeSocd", "socdPressed", "socdOutput", "tripleOutput",
      "fnOriginKey", "controllerSuppression", "keyboardRearm", "cycleHeld", "cycleReleased", "tripleOwner"];
    return {
      schema: 1, id, row: p[2], col: p[3], profile: p[4], layer: p[5], managed: Boolean(p[6]), protocol: p[7],
      latch: p[8], event: p[9], mode: p[10], advanced: p[11],
      publishedAdc: word(12), filteredAdc: word(14), travelUm: word(16), actuationUm: word(18),
      // Retain the existing JSON name. Native offset 20 is the RT first-touch threshold.
      releaseUm: word(20), rtPressUm: word(22), rtReleaseUm: word(24), configuredAction: word(26),
      resolvedAction: word(28),
      ownership: Object.fromEntries(flagNames.map((name, i) => [name, Boolean(flags & (1 << i))])),
      fnOrigin: p[32], matches: p[33] === 255 ? null : p[33],
      usages: p[33] === 255 ? [] : Array.from(p.slice(34, 34 + Math.min(2, p[33]))),
      rawAdc: word(36) === 0xffff ? null : word(36),
      reportPresent: p[38] === 255 ? null : Boolean(p[38]), targetUsage: p[39],
      rtState: [40, 42, 44, 46].map(word), scans: data.getUint32(48, true), recordFlags: p[52],
      ledgerCount: p[53] === 255 ? null : p[53],
    };
  }
  async function readScanIntervals(transport, beforeSend, stage = 0) {
    if (!Number.isInteger(stage) || stage < 0 || stage > 10) throw new RangeError("Invalid timing stage.");
    const p = await request(transport, CMD.SCAN_INTERVALS, [stage], beforeSend);
    if (p.length !== 32 || p[0] !== 1 || p[1] || p[2] || p[3]) throw new Error("Invalid scan intervals.");
    const data = view(p), ticks = offset => data.getUint32(offset, true);
    const count = ticks(4), last = ticks(8), min = ticks(12), max = ticks(16);
    if (count && (min > last || last > max)) throw new Error("Invalid scan interval range.");
    return { count, last, min, max, total: data.getBigUint64(20, true), overhead: ticks(28) };
  }
  async function readKeyboardTransport(transport, beforeSend) {
    const reply = await request(transport, CMD.KEYBOARD_TRANSPORT, [], beforeSend);
    const schemas = { 1: 52, 2: 54 };
    if (reply.length !== schemas[reply[0]]) throw new Error("Invalid keyboard transport snapshot.");
    const data = view(reply), word = (offset) => data.getUint16(offset, true);
    const names = ["attempts", "accepted", "rejected", "completed", "errors", "stale",
      "timeouts", "flushes", "recoveries", "queueFull"];
    function endpoint(index, capacity) {
      const depth = word(2 + 4 * index), peak = word(4 + 4 * index), flags = reply[1] >> index;
      if (depth > capacity || peak > capacity) throw new Error("Invalid transport queue occupancy.");
      return { depth, peak, quarantined: Boolean(flags & 1), reconcile: Boolean(flags & 4),
        owned: Boolean(flags & 16), recovering: Boolean(flags & 64),
        ...Object.fromEntries(names.map((name, i) => [name, word(10 + 20 * index + 2 * i)])) };
    }
    return { boot: endpoint(0, 15), ep2: endpoint(1, 20), auxiliaryFull: word(50),
      auxiliaryUncertain: reply[0] === 2 ? word(52) : null };
  }
  async function readStageTiming(transport, beforeSend) {
    const reply = await request(transport, CMD.STAGE_TIMING, [], beforeSend);
    if (reply.length !== 44 || reply[0] !== 1 || reply[1] & 0xf0 || reply[2] || reply[3])
      throw new Error("Invalid stage timing snapshot.");
    const data = view(reply), word = (offset) => data.getUint32(offset, true);
    const stages = ["Scan", "Composition", "Scheduling"].map((name, i) => {
      const offset = 4 + 12 * i;
      return { name, value: reply[1] & (1 << i) ? { samples: word(offset), last: word(offset + 4), max: word(offset + 8) } : null };
    });
    return { stages, bracket: reply[1] & 8 ? word(40) : null };
  }
  async function readEp2Trace(transport, beforeSend) {
    const predicates = ["No descriptor owner", "Invalid owner phase", "Next dTD mismatch",
      "Buffer pointer mismatch", "Length low halfword mismatch", "Length upper halfword mismatch",
      "ACTIVE token", "Generation mismatch", "Completion during recovery", "Duplicate completion", "Queue commit failed",
      "Transfer token error", "Nonzero residual", "Invalid report ring", "Unverified terminal writeback", "Pending writeback deadline expired"];
    const labels = ["beforePrime", "controllerAcceptance", "completionInterrupt", "nextScheduler", "beforeRecovery"];
    const read = async (page) => {
      const bytes = await request(transport, CMD.EP2_TRACE, [page], beforeSend);
      if (bytes.length !== 44 || ![1, 2].includes(bytes[0]) || bytes[1] !== page || bytes[2] > 2 || bytes[3] & ~31)
        throw new Error("Invalid EP2 diagnostic page.");
      return bytes;
    };
    const header = await read(0);
    const mask = view(header).getUint16(4, true), available = header[3], frozen = header[2] === 2;
    const schema = header[0], successCount = schema === 2 ? view(header).getUint16(8, true) : 0;
    if (mask >> (schema === 1 ? 11 : predicates.length) || header[6] > 1 ||
        (schema === 2 && (header[7] & ~3 || header[11] & ~3 ||
          (successCount ? ![3, 5, 17].includes(header[10]) : header[7] || header[10]))))
      throw new Error("Invalid EP2 diagnostic header.");
    const stages = {};
    for (const [index, label] of labels.entries()) {
      if (!frozen || !(available & (1 << index))) continue;
      const words = [];
      for (const page of [1 + index * 2, 2 + index * 2]) {
        const bytes = await read(page);
        if (bytes[0] !== schema || bytes[2] !== header[2] || bytes[3] !== available)
          throw new Error("EP2 capture changed during readback.");
        const data = view(bytes);
        for (let i = 0; i < 10; i++) words.push(data.getUint32(4 + i * 4, true));
      }
      const [expectedDma, generation, transportGeneration, owner] = words.slice(16);
      const expectedLength = owner >>> 24, residual = words[1] >>> 16 & 0x7fff;
      const validProgress = [3, 5, 17].includes(expectedLength) && residual <= expectedLength &&
        expectedDma > 0 && expectedDma % 32 === 0 && (expectedDma & 0xfff) + expectedLength < 4096;
      stages[label] = { rawWords: words, dtd: words.slice(0, 8),
        residual, expectedProgressPointer: validProgress ? expectedDma + expectedLength - residual : null,
        dqh: { current: words[8], next: words[9], token: words[10] },
        registers: { prime: words[11], flush: words[12], stat: words[13], complete: words[14], usbStatus: words[15] },
        owner: { expectedDma, generation, transportGeneration, ring: owner & 255, slot: owner >>> 8 & 255,
          phase: owner >>> 16 & 15, committed: Boolean(owner & (1 << 20)), hasDescriptor: Boolean(owner & (1 << 21)),
          prematureComplete: Boolean(owner & (1 << 22)), queueInvalidated: Boolean(owner & (1 << 23)),
          expectedLength } };
    }
    return { schema, publisher: header[6] ? "factory" : "custom",
      state: ["armed", "capturing", "frozen"][header[2]], mask, available, stages,
      ...(schema === 2 ? { success: { count: successCount, latestLength: header[10] || null,
        latestPointerAdvanced: Boolean(header[7] & 1), initialSyncCompleted: Boolean(header[7] & 2) } } : {}),
      ...(schema === 2 && header[11] ? { writeback: { trustedPending: Boolean(header[11] & 1),
        deferredRetirement: Boolean(header[11] & 2) } } : {}),
      failedPredicates: predicates.filter((_, i) => mask & (1 << i)) };
  }
  async function readPowerOnSafeMode(transport, beforeSend) {
    const reply = await request(transport, CMD.POWER_ON_SAFE_MODE, [], beforeSend);
    const [schema, safe, reason, profile, bank, ordinal, flags, reserved] = reply;
    if (reply.length !== 8 || schema !== 1 || safe > 1 || reason > 3 ||
        (profile > 3 && profile !== 255) || (bank > 1 && bank !== 255) || ordinal > 64 || reserved)
      throw new Error("Invalid Power-on Safe Mode snapshot.");
    return { safe: Boolean(safe), reason: ["normal", "assigned-key", "esc-space", "indeterminate"][reason],
      profile: profile === 255 ? null : profile, bank: bank === 255 ? null : bank,
      ordinal: ordinal || null, flags };
  }
  function validQolControls({ pressedMax, releasedMin, mouseSpeed }) {
    return [pressedMax, releasedMin, mouseSpeed].every(Number.isInteger) && pressedMax >= 1 &&
      pressedMax < releasedMin && releasedMin < 65535 && mouseSpeed >= 50 && mouseSpeed <= 3000;
  }
  async function qolControls(transport, changes, beforeSend) {
    let payload = [];
    if (changes) {
      if (!validQolControls(changes) || !Number.isInteger(changes.revision) || changes.revision < 0 || changes.revision > 0xffffffff)
        throw new RangeError("Use a pressed threshold below the released threshold and a mouse speed of 50–3000 counts/s.");
      payload = new Uint8Array(10);
      const data = view(payload);
      data.setUint32(0, changes.revision, true);
      data.setUint16(4, changes.pressedMax, true);
      data.setUint16(6, changes.releasedMin, true);
      data.setUint16(8, changes.mouseSpeed, true);
    }
    const reply = await request(transport, CMD.QOL_CONTROLS, payload, beforeSend);
    if (reply.length !== 16 || reply[0] !== 1 || reply[1]) throw new Error("Invalid keyboard controls reply.");
    const data = view(reply), raw = (offset) => {
      const value = data.getUint16(offset, true);
      return value > 0 && value < 65535 ? value : null;
    };
    const result = { pressedMax: data.getUint16(2, true), releasedMin: data.getUint16(4, true),
      mouseSpeed: data.getUint16(6, true), revision: data.getUint32(8, true), esc: raw(12), space: raw(14) };
    if (!validQolControls(result)) throw new Error("Invalid keyboard threshold or mouse speed.");
    if (changes && ["pressedMax", "releasedMin", "mouseSpeed"].some((key) => result[key] !== changes[key]))
      throw new Error("The keyboard returned different settings after saving.");
    return result;
  }
  function supportsRecovery(info) {
    return info?.boardId === BOARD && info.runMode === 0 && RECOVERY_FIRMWARE.includes(info.customFirmware) &&
      (!ENDGAME_013.all.includes(info.customFirmware) || info.firmware==="0.1.3.0");
  }
  function decodeRecovery(reply, info) {
    const onboardSetup = ENDGAME_013.onboardSetup.includes(info.customFirmware);
    if (reply.length !== 24 || reply[0] !== 2 || reply[1] > (onboardSetup ? 1 : 0)) throw new Error("Invalid recovery schema.");
    const data = view(reply), [preference, active, progress, reason, confirmable, validMask, slot, bootPreference] = reply.slice(16);
    const pressedMax = data.getUint16(2, true), releasedMin = data.getUint16(4, true);
    const mouseSpeed = data.getUint16(6, true), revision = data.getUint32(8, true);
    const preparation = info.customFirmware === "0.16.2.0";
    const sentinel = pressedMax === 65535 && releasedMin === 65535;
    if (preference > 2 || ![1, 2].includes(active) || progress > 3 || ![0, 2, 3].includes(reason) ||
        confirmable > 2 || validMask > 3 || slot > 3 || bootPreference > 2 ||
        (progress === 0) !== sentinel || (sentinel ? mouseSpeed < 50 || mouseSpeed > 3000 :
          !validQolControls({ pressedMax, releasedMin, mouseSpeed })) ||
        (progress >= 2 && (!preference || !revision || releasedMin - pressedMax < 1024)) ||
        (active === 2 && (preparation || bootPreference !== 2 || reason !== 0)) ||
        (reply[1] && (progress !== 1 || !preference || confirmable)) ||
        (confirmable && ((!preparation && !onboardSetup) || !preference || confirmable !== progress ||
          (onboardSetup && (active !== 1 || !revision || bootPreference !== preference || releasedMin - pressedMax < 1024)) ||
          reason !== (confirmable === 1 ? 0 : 2))))
      throw new Error("Inconsistent recovery settings. Reconnect to retry.");
    const reading = (offset, bit) => {
      const value = data.getUint16(offset, true);
      return validMask & bit && value > 0 && value < 65535 ? value : null;
    };
    const esc = reading(12, 1), space = reading(14, 2);
    return { pressedMax, releasedMin, mouseSpeed, revision, esc, space,
      preference, active, progress, reason, confirmable, validMask, slot, bootPreference,
      ...(onboardSetup ? { needsRearm: Boolean(reply[1]) } : {}),
      qualified: progress === 3 && esc !== null && space !== null };
  }
  async function readRecovery(transport, info, beforeSend) {
    if (!supportsRecovery(info)) throw new UnsupportedFirmwareError("Recovery setup requires compatible firmware.");
    return decodeRecovery(await request(transport, CMD.QOL_CONTROLS, [], beforeSend), info);
  }
  function recoveryPayload(next, op) {
    const payload = new Uint8Array(12), data = view(payload);
    data.setUint32(0, next.revision, true);
    data.setUint16(4, next.pressedMax, true);
    data.setUint16(6, next.releasedMin, true);
    data.setUint16(8, next.mouseSpeed, true);
    payload[10] = next.preference; payload[11] = op;
    return payload;
  }
  // Only the updater uses operation 5. Echo the saved fields so a changed
  // revision or another user's settings cannot be overwritten silently.
  async function resetRecoveryForInstall(transport, info, saved) {
    if (!supportsRecovery(info) || info.customFirmware !== "0.16.2.0" || saved.slot !== 0)
      throw new Error("Installation reset requires v0.16.2 and profile 1.");
    const reply = await request(transport, CMD.QOL_CONTROLS, recoveryPayload(saved, 5));
    const ack = decodeRecovery(reply, info);
    const revision = ((saved.revision + 1) >>> 0) || 1;
    for (const result of [ack, await readRecovery(transport, info)]) {
      if (result.slot || result.revision !== revision || result.progress || result.confirmable ||
          result.pressedMax !== 65535 || result.releasedMin !== 65535 ||
          result.mouseSpeed !== saved.mouseSpeed || result.preference !== saved.preference)
        throw new Error("The keyboard did not confirm the recovery reset.");
    }
    return revision;
  }
  // A successful PPOR reset has no reply. The caller must observe physical
  // disconnect, match identity and read back the actual route. Never retry.
  async function requestRecoveryRestart(transport, info, saved, beforeSend) {
    const current = await readRecovery(transport, info, beforeSend);
    if (!saved?.qualified || !current.qualified ||
        ["revision", "preference", "pressedMax", "releasedMin", "mouseSpeed"].some(k => saved[k] !== current[k]))
      throw new Error("Verify recovery and save your settings before restarting.");
    await request(transport, CMD.QOL_CONTROLS, recoveryPayload(current, 4), beforeSend);
    throw new Error("Unexpected reply to restart. Check the keyboard before trying again.");
  }
  // Compare against a freshly read revision, then verify persistence with a separate GET.
  async function saveRecovery(transport, info, saved, changes, beforeSend) {
    const current = await readRecovery(transport, info, beforeSend);
    const fields = ["pressedMax", "releasedMin", "preference", "mouseSpeed"];
    if (current.revision !== saved.revision || [...fields, "progress"].some(k => saved[k] !== current[k]))
      throw new Error("Keyboard settings changed. Read them again before saving.");
    const op = changes.op ?? 0;
    const next = { ...current, ...changes };
    const thresholds = next.pressedMax !== current.pressedMax || next.releasedMin !== current.releasedMin;
    const changed = fields.some(k => next[k] !== current[k]);
    if (current.slot && (thresholds || next.preference !== current.preference || op))
      throw new Error("Switch to profile 1 before changing recovery or USB settings.");
    if (![0, 1, 2, 3].includes(op) || (op && changed) ||
        (op && op < 3 && (current.confirmable !== op || current.esc === null || current.space === null)))
      throw new Error(ENDGAME_013.onboardSetup.includes(info.customFirmware)
        ? "Reconnect with the requested keys held or released before confirming." : "Complete the required cold boot on v0.16.2 first.");
    if (thresholds && (!validQolControls(next) || next.releasedMin - next.pressedMax < 1024))
      throw new RangeError("Enter thresholds from 1 to 65534 with the pressed value at least 1024 below the released value.");
    if (!Number.isInteger(next.mouseSpeed) || next.mouseSpeed < 50 || next.mouseSpeed > 3000 ||
        ![0, 1, 2].includes(next.preference) || (!next.preference && current.preference))
      throw new RangeError("Invalid USB preference or mouse speed.");
    if (!op && !changed) return current;
    const payload = recoveryPayload(next, op);
    const ack = decodeRecovery(await request(transport, CMD.QOL_CONTROLS, payload, beforeSend), info);
    const result = await readRecovery(transport, info, beforeSend);
    if (result.revision !== ack.revision || result.revision === current.revision || result.progress !== ack.progress || result.active !== current.active ||
        fields.some(k => result[k] !== next[k] || ack[k] !== next[k]) ||
        (op === 1 && result.progress !== 2) || (op === 2 && !result.qualified) || (op === 3 && result.needsRearm) ||
        ((thresholds || op === 3) && result.progress > 1))
      throw new Error("The keyboard did not confirm the saved recovery settings.");
    return result;
  }
  async function readSafeModeCapture(transport, beforeSend) {
    const reply = await request(transport, CMD.SAFE_MODE_CAPTURE, [], beforeSend);
    if (reply.length !== 28 || reply[0] !== 1 || reply[1] & 0x80 || reply[3])
      throw new Error("Invalid Safe Mode acquisition snapshot.");
    const flags = reply[1], data = view(reply);
    const records = ["Esc", "Space", "Assigned key"].map((key, i) => {
      const offset = 4 + 8 * i, slot = reply[offset + 7];
      const min = data.getUint16(offset, true), max = data.getUint16(offset + 2, true);
      const available = slot !== 255 && min !== 65535;
      if (available && min > max) throw new Error("Invalid Safe Mode sensor range.");
      return { key, slot: slot === 255 ? null : slot, min: available ? min : null,
        max: available ? max : null, nativeBottom: slot === 255 ? null : data.getUint16(offset + 4, true),
        calibrationStatus: slot === 255 ? null : reply[offset + 6] };
    });
    return { flags, adcConfigurationValid: Boolean(flags & 1), banksAdvanced: Boolean(flags & 2),
      complete: Boolean(flags & 4), timeout: Boolean(flags & 8), adcFault: Boolean(flags & 16),
      fixedComplete: Boolean(flags & 32), assignedComplete: Boolean(flags & 64), cycles: reply[2], records };
  }
  async function updateProfileWriteLease(transport, slot, token, acquire) {
    if (!Number.isInteger(slot) || slot < 0 || slot > 3 ||
        !Number.isInteger(token) || token <= 0 || token > 0xffffffff)
      throw new RangeError("Invalid profile write lease.");
    const payload = new Uint8Array(5);
    payload[0] = slot;
    view(payload).setUint32(1, token, true);
    const reply = await request(transport, CMD.PROFILE_WRITE_LEASE, payload, undefined, Number(Boolean(acquire)));
    if (reply.length) throw new Error("Invalid profile write lease reply.");
  }
  async function reportTuning(transport, rate) {
    if (rate !== undefined && ![250, 500, 1000].includes(rate)) throw new RangeError("Choose 250, 500, or 1000 Hz.");
    if (!(await probe(transport)).reportTuning) throw new UnsupportedFirmwareError("This firmware does not provide controller report tuning.");
    const p = await request(transport, CMD.REPORT_TUNING, rate === undefined ? [] : [1000 / rate]), data = view(p);
    if (p.length !== 24 || p[0] !== 1 || ![1, 2, 4].includes(p[1]) || p[2] > p[3] || p[3] > 8 ||
        (rate !== undefined && 1000 / p[1] !== rate)) throw new Error("Invalid controller report tuning reply.");
    return { rate: 1000 / p[1], depth: p[2], highWater: p[3], overflows: data.getUint32(4, true),
      discarded: data.getUint32(8, true), expirations: data.getUint32(12, true),
      completions: data.getUint32(16, true), tick: data.getUint32(20, true) };
  }
  async function setUsbEnabled(transport, enabled, expectedRevision) {
    if (typeof enabled !== "boolean") throw new TypeError("Choose whether the Xbox USB device is enabled.");
    if (!Number.isInteger(expectedRevision) || expectedRevision < 0 || expectedRevision > 0xffffffff) throw new RangeError("Read the Xbox USB device state before changing it.");
    if (locks.has(transport)) throw new Error("A gamepad transfer or USB device change is already running.");
    locks.add(transport);
    try {
      await requireUsbSwitch(transport);
      const payload = new Uint8Array(10), data = view(payload);
      data.setUint32(0, BOARD, true); payload[4] = Number(enabled); data.setUint32(6, expectedRevision, true);
      const result = decodeUsbState(await request(transport, CMD.USB_SET, payload));
      const noChange = result.phase === 0 && result.enabled === enabled && result.revision === expectedRevision;
      if (result.targetEnabled !== enabled || (!noChange && (result.phase !== 1 || result.revision !== ((expectedRevision + 1) >>> 0)))) throw new Error("Xbox USB device change was not confirmed. Re-read its state before retrying.");
      return { ...result, accepted: true };
    } finally { locks.delete(transport); }
  }
  async function readTravelLimits(transport, input, resolvePosition = (key) => key) {
    const config = Model.validate(input);
    if (typeof transport?.getPerformance !== "function") throw new Error("This connection cannot read switch travel limits.");
    const limits = [];
    for (const key of new Set(config.bindings.filter((b) => b.key !== null).map((b) => b.key))) {
      const physical = Model.KEYS[key], info = await transport.getPerformance(resolvePosition(physical));
      const maximum = Number(info.axisRangeMax);
      if (!Number.isInteger(maximum) || maximum < 10 || maximum > 10000) throw new Error(`${physical.label}: the keyboard did not report a usable switch travel range. Check its switch settings and calibration.`);
      limits.push({ key, maxTravelUm: maximum, calibration: info.calibrate });
    }
    return limits;
  }
  function validateTravelLimits(input, limits) {
    const config = Model.validate(input), byKey = new Map(limits.map((limit) => [limit.key, limit]));
    const problems = [];
    for (const b of config.bindings) {
      if (b.key === null) continue;
      const maximum = byKey.get(b.key)?.maxTravelUm;
      if (!Number.isInteger(maximum) || maximum < 10 || maximum > 10000) throw new Error(`${Model.KEYS[b.key].label}: switch travel range is unavailable. Read keyboard travel limits again.`);
      if (Model.CONTROL.get(b.control).kind !== "button" && Model.um(b.endMm) > maximum)
        problems.push(`${Model.KEYS[b.key].label} (${b.control}): full output ${b.endMm.toFixed(2)} mm exceeds the keyboard's ${(maximum / 1000).toFixed(2)} mm range.`);
    }
    if (problems.length) throw new RangeError(problems.join("\n") + "\nUse keyboard travel limits, or lower full output for every affected assignment.");
    return config;
  }
  function fitTravelLimits(input, limits) {
    const config = Model.validate(input), byKey = new Map(limits.map((limit) => [limit.key, limit]));
    const next = { ...config, bindings: config.bindings.map((b) => {
      if (b.key === null || !b.curve) return { ...b };
      const maximum = byKey.get(b.key)?.maxTravelUm;
      if (!Number.isInteger(maximum) || maximum < 10 || maximum > 10000) throw new Error(`${Model.KEYS[b.key].label}: switch travel range is unavailable.`);
      if (Model.um(b.startMm) >= maximum) throw new RangeError(`${Model.KEYS[b.key].label} (${b.control}): lower Start below the keyboard's ${(maximum / 1000).toFixed(2)} mm range first.`);
      return { ...b, maxTravelMm: maximum / 1000, endMm: Math.min(b.endMm, maximum / 1000) };
    }) };
    return Model.validate(next);
  }
  async function read(transport) {
    const caps = await probe(transport), bytes = new Uint8Array(CONFIG_BYTES);
    requireCurvePoints(caps);
    for (let offset = 0; offset < CONFIG_BYTES; offset += 48) {
      const length = Math.min(48, CONFIG_BYTES - offset), payload = new Uint8Array(7), data = view(payload);
      data.setUint32(0, caps.revision, true); data.setUint16(4, offset, true); payload[6] = length;
      const reply = await request(transport, CMD.READ, payload);
      if (reply.length !== length + 6 || view(reply).getUint32(0, true) !== caps.revision || view(reply).getUint16(4, true) !== offset) throw new Error("Gamepad configuration changed while reading. Read again.");
      bytes.set(reply.slice(6), offset);
    }
    if (crc32(bytes) !== caps.crc32) throw new Error("Gamepad configuration read-back checksum mismatch.");
    return { config: decode(bytes), ...caps, bytes };
  }
  async function upload(transport, input, { resolvePosition, profileIndex } = {}) {
    const config = Model.validate(input), encoded = encode(config);
    if (locks.has(transport)) throw new Error("A gamepad transfer is already running.");
    locks.add(transport); let staging = false, committed = false, commitStarted = false;
    const token = new Uint8Array(8);
    if (!root.crypto?.getRandomValues) { locks.delete(transport); throw new Error("Secure random transaction identifiers are unavailable."); }
    do { root.crypto.getRandomValues(token); } while (!token.some(Boolean));
    try {
      const caps = await probe(transport);
      requireCurvePoints(caps);
      if (config.mode !== "off" && !caps.transports[config.transport]) throw new Error(`The connected firmware does not provide ${config.transport === "xinput" ? "native Xbox/XInput" : "USB HID gamepad"} output.`);
      // The native firmware validates against keyboard settings, not the draft's
      // editable switch-travel field. Check before staging any configuration.
      if (config.mode !== "off" && typeof transport.getPerformance === "function") validateTravelLimits(config, await readTravelLimits(transport, config, resolvePosition));
      if (profileIndex !== undefined && await transport.getCurrentConfig() !== profileIndex)
        throw new Error("The onboard profile changed. Read the current profile before applying mappings.");
      const begin = new Uint8Array(18); view(begin).setUint32(0, caps.revision, true); view(begin).setUint32(4, crc32(encoded), true); view(begin).setUint16(8, CONFIG_BYTES, true); begin.set(token, 10);
      await request(transport, CMD.BEGIN, begin); staging = true;
      for (let offset = 0; offset < CONFIG_BYTES; offset += 40) { const payload = new Uint8Array(10 + Math.min(40, CONFIG_BYTES - offset)); payload.set(token); view(payload).setUint16(8, offset, true); payload.set(encoded.slice(offset, offset + 40), 10); await request(transport, CMD.WRITE, payload); }
      const commit = new Uint8Array(16); commit.set(token); view(commit).setUint32(8, crc32(encoded), true); view(commit).setUint32(12, caps.revision, true); commitStarted = true;
      const result = await request(transport, CMD.COMMIT, commit); committed = true;
      if (result.length !== 5 || view(result).getUint32(0, true) !== ((caps.revision + 1) >>> 0)) throw new Error("Gamepad commit reply was not confirmed. Re-read the keyboard before retrying.");
      const verified = await read(transport);
      if (verified.revision !== view(result).getUint32(0, true) || verified.bytes.some((b, i) => b !== encoded[i])) throw new Error("The keyboard's gamepad configuration differs from the upload.");
      return { revision: verified.revision, persistent: Boolean(result[4]), verified: true };
    } catch (error) {
      if (staging && !committed) { try { await request(transport, CMD.ABORT, token); } catch (_) { /* Original error remains; abandoned transfers expire on the keyboard. */ } }
      if (commitStarted && !committed && !error.rejected) throw new Error(`Profile commit could not be confirmed. Read the keyboard before retrying. ${error.message}`);
      throw error;
    } finally { locks.delete(transport); }
  }
  const api = Object.freeze({ probe, upload, read, readUsbState, readDiagnostics, readStorageStatus, readRuntimeDiagnostics, readNativeWatchdog, readScanRate, readAdcPipeline, readKeySnapshot, readScanIntervals, readKeyboardTransport, readStageTiming, readEp2Trace, readPowerOnSafeMode, readSafeModeCapture, qolControls, QOL_FIRMWARE, supportsRecovery, readRecovery, saveRecovery, resetRecoveryForInstall, requestRecoveryRestart, updateProfileWriteLease, supportsNativeDiagnostics, reportTuning, setUsbEnabled, encode, decode, crc32, packet, CMD, CONFIG_BYTES, UnsupportedFirmwareError, KeyboardRejectedError, readTravelLimits, validateTravelLimits, fitTravelLimits });
  root.AE64GamepadProtocol = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
