"use strict";

// NS-LED v1. The application version alone is shared with factory firmware.
(function (root) {
  const errors = ["", "⟦ns-led.InvalidLedRequest⟧", "⟦ns-led.ActiveProfileChanged⟧", "⟦ns-led.UploadOutOfOrder⟧",
    "⟦ns-led.LedChecksumMismatch⟧", "⟦ns-led.UnknownOrIncompleteLedRecordThisProfileS⟧", "⟦ns-led.FlashVerificationFailed⟧", "⟦ns-led.KeyboardBusy⟧"];
  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return ~crc >>> 0;
  }
  const effects = new Map([
    [0, "⟦ledEffect.0⟧"], [3, "⟦ledEffect.3⟧"], [4, "⟦ledEffect.4⟧"], [5, "⟦ledEffect.5⟧"],
    [6, "⟦ledEffect.6⟧"], [7, "⟦ledEffect.7⟧"], [11, "⟦ledEffect.11⟧"], [12, "⟦ledEffect.12⟧"],
    [15, "⟦ledEffect.15⟧"], [16, "⟦ledEffect.16⟧"], [20, "⟦ledEffect.20⟧"],
  ]);
  function tuning({effect, brightness, speed, paint}) {
    if (!effects.has(effect) || ![brightness, speed].every(v => Number.isInteger(v) && v >= 0 && v <= 100) ||
        typeof paint !== "boolean") throw new Error("⟦ns-led.InvalidNzyslMaxEffectSettings⟧");
    return [effect, brightness, speed, Number(paint)];
  }
  const rates = Object.freeze([60,75,90,120]);
  const tag = [76, 71, 84, 49]; // LGT1 in the reserved NSL2 status tail.
  function client(transport, profile, check, max = false, canSetRate = false, firmware = "") {
    const lighting = max && root.AE64Protocol.ENDGAME_013.v020.includes(firmware);
    function flags(packet) {
      if (!lighting || !tag.every((v, i) => packet[16+i] === v)) return undefined;
      if (packet[20] > 3) throw new Error("⟦ns-led.UnknownLightingOptions⟧");
      return packet[20];
    }
    async function setLighting(before, next) {
      if (!lighting || ![before, next].every(x => Number.isInteger(x) && x >= 0 && x <= 3))
        throw new Error("⟦ns-led.LightingOptionsUnavailable⟧");
      const actual = flags(await command(0, 0, false, tag));
      if (actual !== before) throw new Error("⟦ns-led.LightingOptionsChangedReloadTheActiveProfile⟧");
      if (before === next) return;
      const payload = [...tag, before, next];
      const crc = crc32([7, profile, 0, 0, 78, 83, 76, 50, ...payload]);
      const result = await command(7, 0, false, [...payload, crc & 255, crc >>> 8 & 255, crc >>> 16 & 255, crc >>> 24]);
      if (flags(result) !== next || flags(await command(0, 0, false, tag)) !== next)
        throw new Error("⟦ns-led.LightingOptionsCouldNotBeVerifiedReadThe⟧");
    }
    const version = max ? 2 : 1;
    if (!Number.isInteger(profile) || profile < 0 || profile > 3) throw new Error("⟦ns-led.InvalidLedProfile⟧");
    async function command(op, chunk = 0, enabled = false, bytes = []) {
      check();
      const frame = [0x11, op, profile, chunk, Number(enabled), 78, 83, 76, 48+version, ...bytes];
      const r = await transport.transact(frame, { timeout: op === 3 || op === 7 ? 5000 : 1500, beforeSend: check });
      check();
      if (r.length !== 64 || r[0] !== 17 || r[1] !== op || r[6] !== 78 || r[7] !== 83 || r[8] !== version)
        throw new Error("⟦ns-led.UnexpectedNsLedReply⟧");
      if (r[5]) throw new Error(errors[r[5]] || "⟦ns-led.NsLedRequestRejected⟧");
      if (r[2] !== profile || r[3] !== chunk || r[4] > 1) throw new Error("⟦ns-led.UnexpectedLedProfileOrChunk⟧");
      return r;
    }
    async function read({ backup = false } = {}) {
      const info = await command(0, 0, false, lighting ? tag : []);
      // v0.19.1 explicitly advertises the last readable record of a damaged
      // journal. Only an export may read it. Never bypass save's status check.
      const damaged = backup && max && canSetRate && info[9] === 2;
      if (damaged && info[14] === 0) return { unavailable: true };
      if (info[9] > 1 && !(damaged && info[14] === 1 && !info[4])) throw new Error(errors[5]);
      const options = max ? {effect:info[10], brightness:info[11], speed:info[12], paint:!!info[13]} : {};
      if (flags(info) !== undefined) options.lightingFlags = flags(info);
      if (max) {
        if (info[13] > 1) throw new Error("⟦ns-led.InvalidNzyslMaxColorMode⟧");
        tuning(options);
      }
      const colors = [];
      if (info[9]) for (let i = 0; i < 8; i++) {
        const packet = await command(1, i);
        if (max && packet.slice(60).some((v,k)=>v!==info[60+k])) throw new Error("⟦ns-led.LedProfileChangedWhileReading⟧");
        if (packet[4] !== info[4]) throw new Error("⟦ns-led.LedModeChangedWhileReading⟧");
        for (let j = 9; j < 60; j += 3)
          colors.push("#" + [packet[j], packet[j+1], packet[j+2]].map(v => v.toString(16).padStart(2, "0")).join(""));
      }
      return { enabled: !!info[4], colors, ...options, ...(damaged ? { recovered: true } : {}) };
    }
    async function save({ enabled, colors, ...options }) {
      if (typeof enabled !== "boolean") throw new Error("⟦ns-led.InvalidLedMode⟧");
      const params = max ? tuning(options) : [];
      if (colors.length !== 136 || colors.some(c => !/^#[0-9a-f]{6}$/i.test(c)))
        throw new Error("⟦ns-led.ExpectedRgb888Colors⟧");
      const bytes = colors.flatMap(c => c.slice(1).match(/../g).map(hex => parseInt(hex, 16)));
      const crc = crc32(max ? [profile, Number(enabled), 2, 0, ...bytes, ...params] : bytes);
      if ((await command(0))[9] > 1) throw new Error(errors[5]);
      try {
        for (let i = 0; i < 8; i++) await command(2, i, enabled, bytes.slice(i*51, i*51+51));
        await command(3, 0, enabled, [crc & 255, crc >>> 8 & 255, crc >>> 16 & 255, crc >>> 24, ...params]);
      } catch (e) {
        await command(4).catch(() => {});
        throw e;
      }
      const actual = await read();
      if (actual.enabled !== enabled || actual.colors.length !== 136 ||
          (max && tuning(actual).some((v,i) => v !== params[i])) ||
          actual.colors.some((c, i) => c !== colors[i].toLowerCase()))
        throw new Error("⟦ns-led.PerLedRgbReadbackFailedYourEditsRemain⟧");
      return actual;
    }
    async function rate(slot, fps) {
      if (!max || !canSetRate || !Number.isInteger(slot) || slot < 0 || slot > 3)
        throw new Error("⟦ns-led.PerLedRefreshRateIsUnavailableForThis⟧");
      const write = fps !== undefined;
      if (write && !rates.includes(fps)) throw new Error("⟦ns-led.InvalidPerLedRefreshRate⟧");
      // NSL2 operations 5/6 only access RAM. Slot is the target, profile guards
      // against an active profile change while restoring browser preferences.
      const crc = write ? crc32([6, profile, slot, 0, 78, 83, 76, 50, fps]) : 0;
      const packet = await command(write ? 6 : 5, slot, false,
        write ? [fps, crc & 255, crc >>> 8 & 255, crc >>> 16 & 255, crc >>> 24] : []);
      if (packet[4] || packet[10] !== 70 || packet[11] !== 80 || packet[12] !== 83 || packet[13] !== 1 ||
          !rates.includes(packet[9]) || (write && packet[9] !== fps))
        throw new Error("⟦ns-led.UnexpectedPerLedRefreshRateReply⟧");
      return packet[9];
    }
    async function setRate(slot, fps) {
      if (!rates.includes(fps)) throw new Error("⟦ns-led.InvalidPerLedRefreshRate⟧");
      await rate(slot, fps);
      if (await rate(slot) !== fps) throw new Error("⟦ns-led.PerLedRefreshRateReadbackFailed⟧");
    }
    return { read, save, setLighting, readRate:slot => rate(slot), setRate };
  }
  root.AE64NSLed = { client, crc32, effects, rates };
})(globalThis);
