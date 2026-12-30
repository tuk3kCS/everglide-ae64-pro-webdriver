"use strict";

const profileFileFormat = "ae64-control-profile";
const profileLayers = [0, 1, 2, 3];
const profileTuningFields = ["normalPress", "normalRelease", "rtFirstTouch", "rtPress", "rtRelease", "pressDeadStroke", "releaseDeadStroke"];
const profileLightingFields = ["openMode", "mode", "brightness", "speed", "direction", "paletteIndex"];
const profileCoreEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const profileGamepadPosition = (key) => position(gamepadPhysicalKey(key));

function profileBounded(value, maximum, minimum = 0) {
  if (!Number.isInteger(value) || value < minimum || value > maximum) throw new Error("⟦profile-files.TheProfileContainsAnOutOfRangeValue⟧");
  return value;
}

function profileMillimeters(value) {
  if (!Number.isFinite(value) || value < 0 || value > 65.535) throw new Error("⟦profile-files.TheProfileContainsAnInvalidTravelDistance⟧");
  return value;
}

function profileTuning(value) {
  return { mode: profileBounded(value?.mode, 2), ...Object.fromEntries(profileTuningFields.map((field) => [field, profileMillimeters(value[field])])) };
}

function profileColor(value) {
  if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error("⟦profile-files.ProfileColorsMustBeSixDigitHexValues⟧");
  return value.toLowerCase();
}

function profileBaseLighting(value) {
  if (typeof value?.open !== "boolean") throw new Error("⟦profile-files.TheProfileHasAnInvalidLightingSetting⟧");
  return { open: value.open, ...Object.fromEntries(profileLightingFields.map((field) => [field, profileBounded(value[field], 255)])) };
}

function profileLighting(value) {
  if (!Array.isArray(value?.palette) || value.palette.length !== 8) throw new Error("⟦profile-files.TheProfileMustIncludeEightColorsPerLighting⟧");
  return { base: profileBaseLighting(value.base), palette: value.palette.map(profileColor),
    ...(value.hues === undefined ? {} : {hues:profileItems(value.hues,8,n=>profileBounded(n,255))}) };
}

function profileMatrix(value) {
  return profileItems(value, MATRIX_ROWS * MATRIX_COLS, profileRgbCell);
}

function profileRgbCell(cell) {
  if (typeof cell?.custom !== "boolean") throw new Error("⟦profile-files.TheProfileHasAnInvalidRgbOverride⟧");
  return { r: profileBounded(cell.r, 255), g: profileBounded(cell.g, 255), b: profileBounded(cell.b, 255), custom: cell.custom };
}

// Native RGB reads also contain the current effect frame for unassigned cells.
function sameRgbOverride(a, b) {
  return a.custom === b.custom && (!a.custom || (a.r === b.r && a.g === b.g && a.b === b.b));
}

function profileFirmwareIdentity() {
  const info = state.hardware.info;
  if (!connected() || !info?.firmware) return { family: "unknown", version: "", baseVersion: "" };
  if (info.native18) return {family:'custom',version:'0.18.0.0',baseVersion:info.firmware};
  if (!info.customFirmware && fnLightingAvailable()) return { family: "unknown", version: "", baseVersion: info.firmware };
  return { family: info.customFirmware ? "custom" : "factory", version: info.customFirmware || info.firmware, baseVersion: info.firmware };
}

function profileFirmwareLabel({ family, version }) {
  if (family === "unknown") return "⟦profile-files.FirmwareUnknown⟧";
  return (family === "custom" ? "⟦gamepad-overview.Custom⟧" : "⟦diagnostics.Factory⟧") + " v" + version;
}

function profileFileName(name) {
  return "ae64-" + (name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "profile") + ".json";
}

function profileVerifiedName(value) {
  if (typeof value !== "string" || !value.trim() || /[\x00-\x1f]/.test(value) || new TextEncoder().encode(value).length > 32)
    throw new Error("⟦profile-files.AProfileNameMustFitInUtfBytes⟧");
  return value;
}

function profileAdvancedRecord(value) {
  const id = profileBounded(value.id, keys.length - 1), mode = value.mode===10 ? 10 : profileBounded(value.mode, ADVANCED_MODE.RS, ADVANCED_MODE.DKS);
  const output = (length) => profileItems(value.keycodes, length, (n) => profileBounded(n, 65535));
  const word = (n) => profileBounded(n, 65535);
  switch (mode) {
    case 10: return {id,mode,members:profileItems(value.members,2,i=>profileBounded(i,keys.length-1)),
      keycodes:profileItems(value.keycodes,3,n=>profileBounded(n,4095,1)),extra:profileBounded(value.extra,50),
      socdMode:profileBounded(value.socdMode,3)};
    case ADVANCED_MODE.DKS: return { id, mode, keycodes: output(4), travels: profileItems(value.travels, 4, (n) => profileBounded(n, 255)), deadzones: profileItems(value.deadzones, 2, profileMillimeters) };
    case ADVANCED_MODE.MPT: {
      const depths = profileItems(value.depths, 3, profileMillimeters), keycodes = output(3);
      if (!depths.every((depth, i) => depth > (depths[i - 1] ?? 0)) || !keycodes[0] || !keycodes[1] ||
          new Set(keycodes.filter(Boolean)).size !== keycodes.filter(Boolean).length) throw new Error("⟦profile-files.TheProfileHasAnInvalidMultiPointTrigger⟧");
      return { id, mode, keycodes, depths };
    }
    case ADVANCED_MODE.MT: return { id, mode, keycodes: output(2), time: word(value.time) };
    case ADVANCED_MODE.TGL: return { id, mode, keycode: word(value.keycode), time: word(value.time) };
    case ADVANCED_MODE.END: return { id, mode, keycodes: output(2), delay: word(value.delay) };
    case ADVANCED_MODE.SOCD:
    case ADVANCED_MODE.RS:
      return { id, mode, keycodes: output(2), delay: word(value.delay), partner: profileBounded(value.partner, keys.length - 1),
        ...(mode === ADVANCED_MODE.SOCD ? { socdMode: profileBounded(value.socdMode, 3) } : {}) };
  }
}

function profileItems(value, length, normalize) {
  if (!Array.isArray(value) || value.length !== length) throw new Error("⟦profile-files.TheProfileHasAMissingOrIncompleteSettings⟧");
  return value.map(normalize);
}

function profileAdvancedRecords(list) {
  if (!Array.isArray(list) || list.length > keys.length) throw new Error("⟦profile-files.TheProfileHasAnInvalidAdvancedKeyTable⟧");
  const records = list.map(profileAdvancedRecord).sort((a, b) => a.id - b.id);
  const byId = new Map(records.map((record) => [record.id, record]));
  if (byId.size !== records.length) throw new Error("⟦profile-files.TheProfileHasDuplicateAdvancedKeys⟧");
  for (const record of records) {
    if(record.mode===10 && !tripleGroup(record.id,byId)) throw new Error("⟦profile-files.TheProfileHasAnIncompleteThreeKeySocd⟧");
    if (record.partner === undefined) continue;
    const other = byId.get(record.partner);
    if (other?.partner !== record.id || other.id === record.id || other.mode !== record.mode || other.delay !== record.delay ||
        !profileCoreEqual(other.keycodes, [...record.keycodes].reverse()) ||
        (record.mode === ADVANCED_MODE.SOCD && !SOCD_PAIR_MODES.some(([a, b]) => a === record.socdMode && b === other.socdMode)))
      throw new Error("⟦profile-files.TheProfileHasAnInvalidPairedAdvancedKey⟧");
  }
  return records;
}

function profileMacroRecords(list) {
  if (!Array.isArray(list) || list.length > 16) throw new Error("⟦profile-files.TheProfileHasAnInvalidMacroTable⟧");
  const records = list.map((record) => {
    if (!Array.isArray(record.actions) || record.actions.length > MACRO_PROTOCOL_EVENT_LIMIT) throw new Error("⟦profile-files.TheProfileHasAnInvalidMacroLength⟧");
    return {
      macroId: profileBounded(record.macroId, 15), mode: profileBounded(record.mode, 5), repeatCount: profileBounded(record.repeatCount, 65535),
      actions: record.actions.map((action) => {
        if (typeof action.pressed !== "boolean") throw new Error("⟦profile-files.TheProfileHasAnInvalidMacroAction⟧");
        return { pressed: action.pressed, delay: profileBounded(action.delay, 0x7fff), keycode: profileBounded(action.keycode, 65535, 1) };
      }),
    };
  }).sort((a, b) => a.macroId - b.macroId);
  if (new Set(records.map((record) => record.macroId)).size !== records.length) throw new Error("⟦profile-files.TheProfileHasDuplicateMacroSlots⟧");
  return records;
}

function profileHasCurves(version) {
  if(version==='0.18.0.0') return false; // XS117 native build has no controller interface.
  const [major, minor] = version.split(".").map(Number);
  return major > 0 || minor >= 10;
}

function profileLed(value) {
  if (typeof value?.enabled !== "boolean" || typeof value.paint !== "boolean" ||
      !AE64NSLed.effects.has(value.effect) || (value.fps !== undefined && !AE64NSLed.rates.includes(value.fps)))
    throw new Error("⟦profile-files.InvalidPerLedRgbSettings⟧");
  return { enabled: value.enabled, colors: profileItems(value.colors, 136, profileColor),
    effect: value.effect, brightness: profileBounded(value.brightness, 100),
    speed: profileBounded(value.speed, 100), paint: value.paint, fps: value.fps,
    ...(value.lightingFlags === undefined ? {} : { lightingFlags: profileBounded(value.lightingFlags, 3) }) };
}

async function readProfileLed(transport, slot, backup) {
  const info = state.hardware.info, rates = NS_LED_RATE_FIRMWARE.has(info.customFirmware);
  // Read directly. Switching slots for a backup must not apply cached rate preferences.
  const client = AE64NSLed.client(transport, slot, () => {
    if (transport !== state.transport || !connected()) throw new Error("⟦profile-files.LedSessionChanged⟧");
  }, info.nsLedMax, rates, info.customFirmware);
  const data = await client.read({ backup });
  if (data.unavailable) return { warning: "Per LED RGB could not be recovered." };
  if (!data.colors.length) data.colors = defaultNsLedColors();
  if (rates) data.fps = await client.readRate(slot);
  return { value: profileLed({ effect: 0, brightness: 100, speed: 50, paint: false, ...data }),
    warning: data.recovered ? "Recovered the last readable Per LED palette with lighting disabled." : undefined };
}

function parseProfileBundle(data) {
  if (data?.format !== profileFileFormat || data.version !== 2 ||
      data.device?.vendorId !== "1CA6" || data.device?.productId !== "300A") throw new Error("⟦profile-files.ChooseAnAe64ProProfileExportedInThe⟧");
  const { firmware, profile } = data;
  const firmwareVersion = /^\d+(?:\.\d+){1,3}$/;
  const validVersion = (value) => typeof value === "string" && firmwareVersion.test(value);
  if (!firmware || !["custom", "factory", "unknown"].includes(firmware.family) ||
      (firmware.family !== "unknown" && (!validVersion(firmware.version) || !validVersion(firmware.baseVersion))))
    throw new Error("⟦profile-files.TheProfileHasInvalidFirmwareInformation⟧");
  const measure = profile?.lighting;
  const custom = {};
  if (firmware.family === "custom") {
    if (data.custom?.fnLighting !== undefined) custom.fnLighting = profileItems(data.custom.fnLighting, 3, (layer) => {
      const { enabled, colors } = fnLightingNormalizeProfile(layer);
      return { enabled, colors };
    });
    if (data.custom?.mainRgb !== undefined) custom.mainRgb = profileMatrix(data.custom.mainRgb);
    if (data.custom?.gamepad !== undefined) {
      custom.gamepad = window.AE64GamepadModel.validate(data.custom.gamepad);
      window.AE64GamepadProtocol.encode(custom.gamepad);
    }
  }
  // Specialized lighting builds report the factory version and a separate LED marker.
  if (data.custom?.perLedRgb !== undefined) custom.perLedRgb = profileLed(data.custom.perLedRgb);
  const native = {};
  if (data.native?.advanced !== undefined) native.advanced = profileAdvancedRecords(data.native.advanced);
  if (data.native?.macros !== undefined) native.macros = profileMacroRecords(data.native.macros);
  const sharedMain = firmware.family !== "unknown" && data.sharedMain !== undefined ? profileMatrix(data.sharedMain) : undefined;
  const sharedStrip = data.sharedStrip !== undefined ? profileItems(data.sharedStrip, DECORATIVE_ROWS * DECORATIVE_COLS, profileRgbCell) : undefined;
  return {
    format: profileFileFormat, version: 2, device: { vendorId: "1CA6", productId: "300A" },
    name: profileVerifiedName(data.name), firmware: { family: firmware.family, version: firmware.version, baseVersion: firmware.baseVersion },
    exportedAt: typeof data.exportedAt === "string" ? data.exportedAt : new Date().toISOString(),
    systemMode: profileBounded(data.systemMode, 255), native, custom, sharedMain, sharedStrip,
    profile: {
      keycodes: Object.fromEntries(profileLayers.map((layer) => [layer, Object.fromEntries(keys.map(({ id }) => [id, profileBounded(profile?.keycodes?.[layer]?.[id], 65535)]))])),
      performance: Object.fromEntries(keys.map(({ id }) => [id, profileTuning(profile?.performance?.[id])])),
      lighting: { ...profileLighting(measure), decorative: profileLighting(measure?.decorative) },
    },
  };
}

function parseProfileForDestination(data, firmware, legacyLed) {
  // Factory imports do not need to understand even a future custom schema.
  // An offline library import still validates and retains the whole profile.
  if (firmware.family === "factory" && !state.hardware.info?.nsLed) {
    const bundle = parseProfileBundle({ ...data, custom: {} });
    const labels = { fnLighting: "⟦profile-files.FnRgb⟧", mainRgb: "⟦profile-files.PerProfileMainRgb⟧", gamepad: "gamepad", perLedRgb: "⟦app.PerLedRgb⟧" };
    const names = Object.keys(data.custom || {});
    if (legacyLed !== undefined) names.push("perLedRgb");
    bundle.skippedCustom = names.map(key => Object.hasOwn(labels, key) ? labels[key] : "⟦profile-files.customSettings⟧");
    return bundle;
  }
  const bundle = parseProfileBundle(data);
  if (legacyLed !== undefined && !bundle.custom.perLedRgb) bundle.custom.perLedRgb = profileLed(legacyLed);
  return bundle;
}

async function assertProfileTransferTarget(transport, slot, reader = transport) {
  if (transport !== state.transport || !connected() || await reader.getCurrentConfig() !== slot || transport !== state.transport)
    throw new Error("⟦profile-files.TheOnboardProfileChangedOrDisconnectedDuringThe⟧");
  if (reader === transport && state.profileWriteLease?.transport === transport)
    await renewProfileWriteLease(state.profileWriteLease);
}

function profileAdvancedFromKeyboard(id, value) {
  if (value.mode===10) return profileAdvancedRecord({...value,id,members:tripleIds(id,value).slice(1)});
  const partner = keyAtFirmwarePosition(value.pairedRow, value.pairedCol)?.id;
  return profileAdvancedRecord({ ...value, id, partner });
}

async function readProfilePart(label, read) {
  try { return await read(); }
  catch (error) { throw new Error(label + " · " + error.message, { cause:error }); }
}

async function readOnboardProfileBundle(transport, slot, { includeShared = false, reader = transport, backup = false, strict = false } = {}) {
  await assertProfileTransferTarget(transport, slot, reader);
  const background = reader !== transport;
  const firmware = profileFirmwareIdentity(), performance = {}, keycodes = {}, native = { advanced: [], macros: [] }, custom = {};
  const advanced = new Map(), fnRevisions = [];
  const initialOsBank = firmware.version === POWER_ON_SAFE_MODE_FIRMWARE ? await reader.getSystemMode() : null;
  const rows = [...new Set(keys.map((key) => position(key).row))];
  for (const layer of profileLayers) {
    const records = new Map();
    for (const row of rows) {
      const reply = await readProfilePart("⟦profile-files.KeymapLayer⟧ " + layer, () => reader.getKeyLayout(layer, row));
      if (reply.row !== row || reply.layer !== layer) throw new Error("⟦profile-files.TheKeyboardReturnedTheWrongKeymapLayer⟧");
      records.set(row, reply.keycodes);
    }
    keycodes[layer] = Object.fromEntries(keys.map((key) => {
      const { row, col } = position(key);
      return [key.id, profileBounded(records.get(row)?.[col], 65535)];
    }));
  }
  for (const key of keys) {
    const address = position(key);
    performance[key.id] = await readProfilePart("⟦profile-files.TravelAndSwitch⟧ " + key.n, () => reader.getPerformance(address));
    const record = await readProfilePart("⟦profile-files.AdvancedKey⟧ " + key.n, () => reader.getAdvancedKey(address));
    if (record.mode !== ADVANCED_MODE.NONE) {
      advanced.set(key.id, record);
      if (!background) native.advanced.push(profileAdvancedFromKeyboard(key.id, record));
    }
  }
  const macroSpace = await readProfilePart("⟦profile-files.MacroBank⟧", () => reader.getMacroSpaceInfo());
  profileBounded(macroSpace.count, 16);
  for (let macroId = 0; macroId < macroSpace.count; macroId++) {
    const mode = await readProfilePart("⟦profile-files.Macro⟧ " + (macroId + 1), () => reader.getMacroMode(macroId));
    if (strict && (typeof mode.valid !== "boolean" || mode.valid && (!Number.isInteger(mode.actionCount) ||
        mode.actionCount < 0 || mode.actionCount > MACRO_PROTOCOL_EVENT_LIMIT)))
      throw new Error("⟦profile-files.InvalidMacroHeaderInSlot⟧ " + (macroId + 1) + ".");
    if (mode.macroId !== macroId) throw new Error("⟦profile-files.TheKeyboardReturnedTheWrongMacroSlot⟧");
    if (mode.valid && mode.actionCount) {
      const actions = await readProfilePart("⟦profile-files.MacroActions⟧ " + (macroId + 1), () => reader.getMacroActions(macroId, mode.actionCount));
      if (actions.length !== mode.actionCount) throw new Error("⟦profile-files.IncompleteMacro⟧ " + (macroId + 1) + ".");
      native.macros.push({ ...mode, actions });
    }
  }
  const lighting = await readProfilePart("⟦profile-files.MainLighting⟧", () => readProfileBaseLighting(reader, 0, strict));
  lighting.decorative = await readProfilePart("⟦profile-files.StripLighting⟧", () => readProfileBaseLighting(reader, 1, strict));
  if (background ? fnLightingAvailable() : firmware.family === "custom" && !state.hardware.info.native18) {
    if (!background && (!fnLightingAvailable() || !fnLightingView.caps.persistent))
      throw new Error("⟦profile-files.TheKeyboardDidNotVerifyPersistentFnLighting⟧");
    const client = background ? new window.AE64FnRgb.Client(reader) : fnLightingView.client;
    custom.fnLighting = [];
    for (const layer of profileLayers.slice(1)) {
      const value = await readProfilePart("Fn" + layer + " lighting", () => client.read(slot, layer));
      custom.fnLighting.push(value);
      fnRevisions.push(value.revision);
    }
    if (background ? profileMainRgbAvailable() : expectsProfileMainRgb())
      custom.mainRgb = (await readProfilePart("⟦diagnostics.MainRgb⟧", () => (background ? client : requireProfileMainRgb()).read(slot, 0))).matrix;
    if (strict && expectsProfileMainRgb() && !custom.mainRgb) throw new Error("⟦profile-files.MissingPerProfileMainRgb⟧");
    if (new Set(fnRevisions).size !== 1) throw new Error("⟦profile-files.FnLightingChangedDuringTheProfileReadTry⟧");
  }
  let gamepad, usb;
  if (firmware.family === "custom" && profileHasCurves(firmware.version)) {
    gamepad = await readProfilePart("⟦diagnostics.Gamepad⟧", () => window.AE64GamepadProtocol.read(reader));
    if (strict && !gamepad?.config) throw new Error("⟦profile-files.MissingGamepadConfiguration⟧");
    if (!background && !gamepad.persistent) throw new Error("⟦profile-files.TheKeyboardDidNotVerifyPersistentGamepadProfiles⟧");
    custom.gamepad = gamepad.config;
    if (background && gamepad.usbDeviceSwitch) usb = await window.AE64GamepadProtocol.readUsbState(reader);
  }
  const led = !background && state.hardware.info?.nsLed ? await readProfilePart("⟦app.PerLedRgb⟧", () => readProfileLed(transport, slot, backup)) : null;
  if (strict && state.hardware.info?.nsLed && (!led?.value || led.warning)) throw new Error("⟦profile-files.PerLedRgbIsUnreadable⟧");
  if (led?.value) custom.perLedRgb = led.value;
  const sharedMain = includeShared && !custom.mainRgb && (!background || !expectsProfileMainRgb())
    ? await readProfilePart("⟦profile-files.SharedMainRgb⟧", () => background ? reader.readCustomLighting(MATRIX_ROWS, MATRIX_COLS, 0) : readMainRgbMatrix(transport)) : undefined;
  const sharedStrip = includeShared ? await readProfilePart("⟦profile-files.SharedStripRgb⟧", () => reader.readCustomLighting(DECORATIVE_ROWS, DECORATIVE_COLS, 1)) : undefined;
  if (strict && includeShared && !sharedStrip) throw new Error("⟦profile-files.MissingSharedStripRgb⟧");
  if (strict && includeShared && !custom.mainRgb && !sharedMain) throw new Error("⟦profile-files.MissingMainRgb⟧");
  const name = (await reader.getConfigName(slot)) || "Profile " + (slot + 1);
  const systemMode = await reader.getSystemMode();
  if (initialOsBank !== null && systemMode !== initialOsBank)
    throw new Error("⟦profile-files.TheKeyboardOsLayoutChangedWhileReadingThe⟧");
  await assertProfileTransferTarget(transport, slot, reader);
  const data = { format: profileFileFormat, version: 2, device: { vendorId: "1CA6", productId: "300A" },
    firmware, name, systemMode, profile: { keycodes, performance, lighting }, native, custom, sharedMain, sharedStrip };
  const bundle = background ? data : parseProfileBundle(data);
  if (led?.warning) bundle.exportWarning = led.warning;
  return { bundle, performance, macroSpace, advanced, fnRevisions, gamepad, usb };
}

async function writeProfilePalette(transport, area, palette, transfer) {
  const hues = transfer?.paletteHues?.[area];
  await transport.setLightingPalette(palette.map((hex,i) => ({...hexToRgb(hex),hue:hues?.[i] ?? 0})), area);
}

async function readProfileBaseLighting(transport, area, strict = false) {
  const base = await transport.getLightingBase(area);
  const colors = await transport.getLightingPalette(area);
  if (strict) {
    profileItems(colors, 8, c => ["r","g","b"].forEach(k => profileBounded(c[k],255)));
    profileBaseLighting(base);
  }
  return { base, palette: colors.map(rgbToHex),
    ...(strict && colors.some(c => c.hue !== undefined) ? {hues:colors.map(c=>profileBounded(c.hue,255))} : {}) };
}

async function withOnboardProfileRead(title, slot, operation, { switchSlot = false } = {}) {
  if (toolOperationBusy() || state.calibrationActive || state.calibrationBusy) throw new Error("⟦profile-files.FinishTheCurrentKeyboardOperationFirst⟧");
  if (!connected()) throw new Error("⟦profile-files.ConnectTheKeyboardFirst⟧");
  if (pendingChangeCount()) throw new Error("⟦profile-files.ApplyOrRevertChangesBeforeUsingOnboardProfiles⟧");
  const transport = state.transport;
  state.profileSyncInFlight = true;
  stopPolling();
  stopProfilePolling();
  renderStatus();
  showProgress(title, "⟦profile-files.ReadingTheOnboardProfile⟧");
  try {
    if (switchSlot && await transport.getCurrentConfig() !== slot) {
      state.profileNeedsReload = true;
      await transport.switchConfig(slot);
    }
    await assertProfileTransferTarget(transport, slot);
    return await operation(transport);
  } finally {
    state.profileSyncInFlight = false;
    hideProgress();
    render();
    if (connected()) startProfilePolling();
  }
}

function incompatibleTripleProfile(source, firmware) {
  return AE64Protocol.ENDGAME_013.withoutTriples.includes(firmware.version) &&
    source.native?.advanced?.some(record => record.mode === 10);
}

function profileImportPolicy(source, destination, { swap = false, migration = false } = {}) {
  if (incompatibleTripleProfile(source, destination.firmware))
    throw new Error("⟦profile-files.ThisProfileUsesThreeKeySocdRemoveThe⟧");
  const sameFamily = source.firmware.family !== "unknown" && source.firmware.family === destination.firmware.family;
  if (swap && (!sameFamily || source.firmware.family === "unknown"))
    throw new Error("⟦profile-files.InactiveProfilesCanOnlySwapOntoTheSame⟧");
  if (swap && source.systemMode !== destination.systemMode)
    throw new Error("⟦profile-files.SwitchTheKeyboardToTheProfileSWindows⟧");
  const skipped = [...(source.skippedCustom || [])];
  const profileCycle = destination.firmware.family === "custom" && PROFILE_CYCLE_FIRMWARE.has(destination.firmware.version);
  if (!profileCycle && profileLayers.some((layer) => Object.values(source.profile?.keycodes?.[layer] || {})
    .includes(PROFILE_CYCLE_KEYCODE))) skipped.push("⟦profile-files.ProfileCycleKeyAssignments⟧");
  const powerOnSafeMode = destination.firmware.family === "custom" && destination.firmware.version === POWER_ON_SAFE_MODE_FIRMWARE;
  if (powerOnSafeMode) {
    const error = powerOnSafeModeKeymapError(source.profile.keycodes);
    if (error) throw new Error(error);
  } else if (profileLayers.some((layer) => Object.values(source.profile.keycodes[layer] || {})
    .includes(POWER_ON_SAFE_MODE_KEYCODE))) skipped.push("⟦profile-files.PowerOnSafeModeKeyAssignment⟧");
  // Only the reviewed migration tool can cross this boundary. The input is a
  // validated set of logical records, never bytes from a factory flash page.
  const upgrade = migration && !swap && source.firmware.baseVersion === "0.1.0.0" &&
    destination.firmware.baseVersion === "0.1.3.0" && source.systemMode === destination.systemMode;
  const nativeCompatible = source.firmware.family !== "unknown" && destination.firmware.family !== "unknown" &&
    (source.firmware.baseVersion === destination.firmware.baseVersion || upgrade);
  const native = nativeCompatible ? { ...source.native } : {};
  if (!nativeCompatible && (source.native.advanced || source.native.macros)) skipped.push("⟦profile-files.AdvancedKeysAndMacros⟧");
  // Native tables are replaced as a unit. Do not delete an existing table or
  // import dangling macro bindings if any output requires a missing extension.
  const unsupported = code => (code === PROFILE_CYCLE_KEYCODE && !profileCycle) ||
    (code === POWER_ON_SAFE_MODE_KEYCODE && !powerOnSafeMode);
  if (native.macros?.some(record => record.actions.some(action => unsupported(action.keycode)))) {
    delete native.macros;
    skipped.push("⟦profile-files.MacrosWithUnsupportedActions⟧");
  }
  if (native.advanced?.some(record => (record.keycodes || [record.keycode]).some(code =>
      unsupported(code) || (!native.macros && macroSlotFromKeycode(code) !== null)))) {
    delete native.advanced;
    skipped.push("⟦profile-files.AdvancedKeysWithUnsupportedActions⟧");
  }
  const custom = {};
  for (const [key, label] of Object.entries({ fnLighting: "⟦profile-files.FnRgb⟧", mainRgb: "⟦profile-files.PerProfileMainRgb⟧", gamepad: "gamepad" })) {
    if (sameFamily && source.custom[key] !== undefined && destination.custom[key] !== undefined) custom[key] = source.custom[key];
    else if (source.custom[key] !== undefined || swap && destination.custom[key] !== undefined) skipped.push(label);
  }
  const led = source.custom.perLedRgb, targetLed = destination.custom.perLedRgb;
  if (led) {
    if (!targetLed || !state.hardware.info?.nsLed) skipped.push("⟦app.PerLedRgb⟧");
    else if (!state.hardware.info.nsLedMax && led.effect) skipped.push("⟦profile-files.AnimatedPerLedRgb⟧");
    else {
      custom.perLedRgb = { ...led, fps: targetLed.fps === undefined ? undefined : led.fps ?? targetLed.fps };
      if (targetLed.lightingFlags === undefined) {
        delete custom.perLedRgb.lightingFlags;
        if (led.lightingFlags !== undefined) skipped.push("⟦profile-files.FnAndPcShutdownLightingOptions⟧");
      } else custom.perLedRgb.lightingFlags = led.lightingFlags ?? targetLed.lightingFlags;
      if (led.fps !== undefined && targetLed.fps === undefined) skipped.push("⟦profile-files.LedRefreshRate⟧");
    }
  }
  if (source.firmware.family === "custom" && source.firmware.version!=="0.18.0.0" && !profileHasCurves(source.firmware.version)) {
    if (swap) skipped.push("⟦profile-files.LegacyGamepadFormat⟧");
  }
  const sharedMain = !swap && destination.sharedMain ? source.sharedMain : undefined;
  if (migration && source.sharedMain && destination.custom.mainRgb && !custom.mainRgb)
    custom.mainRgb = source.sharedMain;
  if (!swap && source.sharedMain && !sharedMain && !custom.mainRgb) skipped.push("⟦profile-files.SharedMainRgb2⟧");
  if (swap && (skipped.length || !native.advanced || !native.macros)) throw new Error("⟦profile-files.ThisInactiveProfileCannotFullyReplaceTheCurrent⟧");
  return { native, custom, skipped, profileCycle, powerOnSafeMode, sharedMain, sharedStrip: !swap && destination.sharedStrip ? source.sharedStrip : undefined };
}

function profileStageLighting(target, incoming, defaultModes, dirtyBase, dirtyPalette, skipped) {
  const base = { ...incoming.base };
  if (base.mode >= defaultModes) {
    base.mode = target.base.mode;
    skipped.push("⟦profile-files.UnsupportedRgbEffect⟧");
  }
  state.dirty[dirtyBase] = !profileCoreEqual(target.base, base);
  state.dirty[dirtyPalette] = !profileCoreEqual(target.palette, incoming.palette) ||
    Boolean(incoming.hues && !profileCoreEqual(target.hues,incoming.hues));
  Object.assign(target, { base, palette: [...incoming.palette] });
}

async function validateProfileTransfer(policy, target, transport) {
  if (policy.native.macros) {
    const { count, capacity } = target.macroSpace;
    if (policy.native.macros.some((macro) => macro.macroId >= count) ||
        policy.native.macros.reduce((total, macro) => total + macro.actions.length, 0) + count > capacity)
      throw new Error("⟦profile-files.TheProfileSMacrosExceedThisKeyboardS⟧");
  }
  if (policy.custom.gamepad?.mode && policy.custom.gamepad.mode !== "off") {
    const api = window.AE64GamepadProtocol, config = policy.custom.gamepad;
    if (!target.gamepad?.transports?.[config.transport])
      throw new Error("⟦profile-files.TheSelectedControllerTypeIsUnavailableOnThis⟧");
    // Full imports apply recognized switch changes before the controller profile.
    // Validate the projected limits now. Upload validates the actual readback again.
    const limits = target.switchChanges ? await api.readTravelLimits({
      getPerformance: key => target.switchChanges.get(key.id) || target.performance[key.id],
    }, config, gamepadPhysicalKey) : await api.readTravelLimits(transport, config, profileGamepadPosition);
    api.validateTravelLimits(config, limits);
  }
}

async function stageProfileBundle(source, target, transport, slot, { swap = false, beforeStage, migration = false } = {}) {
  const destination = target.bundle, policy = profileImportPolicy(source, destination, { swap, migration });
  await validateProfileTransfer(policy, target, transport);
  await assertProfileTransferTarget(transport, slot);
  if (beforeStage) beforeStage();
  const stageGamepad = policy.custom.gamepad && !gamepadConfigurationEqual(policy.custom.gamepad, destination.custom.gamepad);
  if (stageGamepad) driverStorage.setItem(gamepadDraftKey, JSON.stringify(policy.custom.gamepad));
  const previous = destination.profile, next = source.profile, profile = state.profile;
  profile.profileIndex = slot;
  state.hardware.configNames[slot] = destination.name;
  state.profileNeedsReload = false;
  state.hardware.performance = new Map(keys.map(({ id }) => [id, target.performance[id]]));
  state.hardware.advancedByKey = target.advanced;
  state.hardware.advanced = null;
  state.advancedDraft = defaultSocdDraft();
  state.hardware.macros.clear();
  for (const record of destination.native.macros)
    state.hardware.macros.set(record.macroId, { ...record, valid: true, actionCount: record.actions.length });
  state.hardware.macroSpace = target.macroSpace;
  state.macroDraft = null;
  state.hardware.keycodes = new Map(profileLayers.flatMap((layer) => keys.map(({ id }) => [layer + ":" + id, previous.keycodes[layer][id]])));
  profile.keycodes = clone(previous.keycodes);
  profile.performance = clone(target.performance);
  profile.combinationBases = {};
  profile.macroBases = {};
  Object.assign(profile.lighting, { base: previous.lighting.base, palette: previous.lighting.palette, hues:previous.lighting.hues });
  Object.assign(profile.lighting.decorative, previous.lighting.decorative);
  state.hardware.customMatrix = null;
  const oldMain = destination.custom.mainRgb || destination.sharedMain;
  if (oldMain) adoptTransferMainRgb(oldMain);
  state.hardware.decorativeMatrix = destination.sharedStrip || null;
  destination.sharedStrip?.forEach((cell, index) => {
    profile.lighting.decorative.perLed[index] = rgbToHex(cell);
    profile.lighting.decorative.customEnabled[index] = cell.custom;
  });
  state.original = clone(profile);
  const transfer = {
    name: source.name !== destination.name ? source.name : null,
    advanced: policy.native.advanced && !profileCoreEqual(policy.native.advanced, destination.native.advanced) ? policy.native.advanced : null,
    macros: policy.native.macros && !profileCoreEqual(policy.native.macros, destination.native.macros) ? policy.native.macros : null,
    mainRgb: policy.custom.mainRgb && !profileCoreEqual(policy.custom.mainRgb, destination.custom.mainRgb) ? policy.custom.mainRgb : null,
    sharedMain: policy.sharedMain?.some((cell, i) => !sameRgbOverride(cell, destination.sharedMain[i])) ? policy.sharedMain : null,
  };
  state.profileTransfer = Object.values(transfer).some(Boolean) ? { ...transfer, transport, slot, auto: !swap && !migration } : null;
  for (const { id } of keys) {
    if (!profileCoreEqual(next.performance[id], previous.performance[id])) {
      Object.assign(profile.performance[id], next.performance[id]);
      state.dirty.performance.add(id);
    }
    for (const layer of profileLayers) {
      const code = next.keycodes[layer][id];
      if ((code === PROFILE_CYCLE_KEYCODE && !policy.profileCycle) ||
          (code === POWER_ON_SAFE_MODE_KEYCODE && !policy.powerOnSafeMode)) continue;
      if (code !== previous.keycodes[layer][id] && (policy.native.macros || macroSlotFromKeycode(code) === null)) {
        profile.keycodes[layer][id] = code;
        state.dirty.mapping.add(layer + ":" + id);
      }
    }
  }
  if (transfer.advanced) {
    const affected = [...destination.native.advanced, ...transfer.advanced].map(({ id }) => id);
    for (const id of affected) state.dirty.performance.add(id);
  }
  profileStageLighting(profile.lighting, next.lighting, swap ? Infinity : lightingModeCount(0, AE64_MAIN_MODE_COUNT), "lightingBase", "lightingPalette", policy.skipped);
  profileStageLighting(profile.lighting.decorative, next.lighting.decorative, swap ? Infinity : lightingModeCount(1, AE64_DECORATIVE_MODE_COUNT), "decorativeBase", "decorativePalette", policy.skipped);
  policy.sharedStrip?.forEach((cell, index) => {
    if (sameRgbOverride(cell, destination.sharedStrip[index])) return;
    profile.lighting.decorative.perLed[index] = rgbToHex(cell);
    profile.lighting.decorative.customEnabled[index] = cell.custom;
    state.dirty.decorativeLighting.add(index);
  });
  if (transfer.mainRgb || transfer.sharedMain) adoptTransferMainRgb(transfer.mainRgb || transfer.sharedMain);
  if (policy.custom.fnLighting) {
    for (const [i, fn] of policy.custom.fnLighting.entries()) {
      const baseline = destination.custom.fnLighting[i];
      const key = slot + ":" + (i + 1);
      const draft = fnLightingNormalizeProfile({ ...baseline, revision: target.fnRevisions[i] });
      const imported = fnLightingView.caps?.encoding === 1 ? { ...fn, colors: canonicalFnColors(fn.colors) } : fn;
      if (!profileCoreEqual(imported, baseline)) Object.assign(draft, { ...imported, dirty: true });
      fnLightingView.drafts.set(key, draft);
    }
  }
  if (stageGamepad) {
    rememberGamepadProfile(destination.custom.gamepad, transport);
    stageGamepadChange(policy.custom.gamepad, destination.custom.gamepad);
  }
  if (destination.custom.perLedRgb) {
    const session = createNsLedSession(transport, slot);
    const settings = led => session.max ? clone(led) : { enabled: led.enabled, colors: [...led.colors] };
    session.saved = settings(destination.custom.perLedRgb);
    session.draft = settings(policy.custom.perLedRgb || destination.custom.perLedRgb);
    nsLedSession = session;
    if (session.draft.enabled) state.lightingTab = "perKey";
  }
  stageFnReleaseMappings();
  if (!state.profileTransfer && pendingChangeCount()) state.profileTransfer = { transport, slot, auto: !swap && !migration };
  if (state.profileTransfer && migration) state.profileTransfer.paletteHues = [next.lighting.hues, next.lighting.decorative.hues];
  // Per LED writes require a manual Apply. Never auto-apply only half the import.
  if (state.profileTransfer && policy.custom.perLedRgb && nsLedPending()) state.profileTransfer.auto = false;
  return [...new Set(policy.skipped)];
}

function adoptTransferMainRgb(matrix) {
  for (const key of keys) {
    const records = lightingMatrixIndexes(key).map((index) => matrix[index]).filter(Boolean);
    if (records.length) {
      state.profile.lighting.perKey[key.id] = rgbToHex(records[Math.floor(records.length / 2)]);
      state.profile.lighting.customEnabled[key.id] = records.some((record) => record.custom);
    }
  }
}

async function applyProfileNativeRecords(transport, slot, transfer) {
  if (transfer.macros) await writeTransferredMacros(transport, slot, transfer.macros);
  if (transfer.advanced) await writeTransferredAdvanced(transport, slot, transfer.advanced);
}

async function writeTransferredMacros(transport, slot, records) {
  const space = await transport.getMacroSpaceInfo(), byId = new Map(records.map((record) => [record.macroId, record]));
  const current = [];
  for (let id = 0; id < space.count; id++) {
    const mode = await transport.getMacroMode(id);
    if (mode.valid && mode.actionCount) current.push({ ...mode, actions: await transport.getMacroActions(id, mode.actionCount) });
  }
  const original = new Map(profileMacroRecords(current).map((record) => [record.macroId, record]));
  const changes = [...new Set([...original.keys(), ...byId.keys()])].filter((id) => !profileCoreEqual(original.get(id), byId.get(id)));
  if (!changes.length) return;
  document.querySelector("#progressDetail").textContent = "⟦profile-files.RestoringProfileMacros⟧";
  // Clear changed allocations first so the complete incoming table can fit.
  for (const macroId of changes) {
    await assertProfileTransferTarget(transport, slot);
    if (original.has(macroId)) await transport.setMacroMode({ macroId, valid: true, actionCount: 0 });
  }
  for (const macroId of changes) {
    const record = byId.get(macroId);
    if (!record) continue;
    await assertProfileTransferTarget(transport, slot);
    await transport.setMacroMode({ ...record, valid: true, actionCount: record.actions.length });
    await transport.setMacroActions(record);
  }
  await assertProfileTransferTarget(transport, slot);
  await transport.saveParameters(SAVE_GROUP.MACRO);
  for (const id of changes) {
    const verified = await transport.getMacroMode(id), record = byId.get(id);
    if (record) {
      const actions = await transport.getMacroActions(id, verified.actionCount);
      if (!verified.valid || !profileCoreEqual(profileMacroRecords([{ ...verified, actions }])[0], record))
        throw new Error("⟦profile-files.Macro⟧ " + id + " ⟦profile-files.CouldNotBeVerified⟧");
      state.hardware.macros.set(id, { ...verified, actions });
    } else {
      if (verified.valid && verified.actionCount) throw new Error("⟦profile-files.Macro⟧ " + id + " ⟦profile-files.CouldNotBeCleared⟧");
      state.hardware.macros.delete(id);
    }
  }
}

async function writeTransferredAdvanced(transport, slot, records) {
  const written=new Set();
  if(records.some(r=>r.mode===10)) {
    if(!supportsTriple()) throw new Error("⟦profile-files.ThisFirmwareCannotRestoreThreeKeySocd⟧");
    records=profileAdvancedRecords(records);
  }
  const desired = new Map(records.map((record) => [record.id, record]));
  const existing = new Set();
  document.querySelector("#progressDetail").textContent = "⟦profile-files.RestoringProfileAdvancedKeys⟧";
  for (const key of keys) {
    const value = await transport.getAdvancedKey(position(key));
    if (value.mode !== ADVANCED_MODE.NONE) existing.add(key.id);
  }
  // Clear existing assignments and recreate reciprocal pairs together.
  for (const id of existing) {
    await assertProfileTransferTarget(transport, slot);
    await transport.clearAdvancedKey(position(keys[id]));
  }
  for (const record of records) {
    if (record.partner !== undefined && record.partner < record.id) continue;
    await assertProfileTransferTarget(transport, slot);
    const address = position(keys[record.id]), input = { ...record, position: address };
    switch (record.mode) {
      case 10: {
        if(written.has(record.id)) continue;
        const group=tripleGroup(record.id,desired);
        await transport.setSocdTriple({...group,positions:group.ids.map(id=>position(keys[id]))},()=>assertProfileTransferTarget(transport,slot));
        group.ids.forEach(id=>written.add(id));
        break;
      }
      case ADVANCED_MODE.DKS: await transport.setDynamicKeystroke({ ...input, dbs: record.deadzones }); break;
      case ADVANCED_MODE.MPT: await transport.setMultipointTrigger(input); break;
      case ADVANCED_MODE.MT: await transport.setModTap({ ...input, delay: record.time }); break;
      case ADVANCED_MODE.TGL: await transport.setToggleKey({ ...input, delay: record.time }); break;
      case ADVANCED_MODE.END: await transport.setEndKey(input); break;
      case ADVANCED_MODE.RS:
      case ADVANCED_MODE.SOCD: {
        const pair = { first: address, second: position(keys[record.partner]), keycodes: record.keycodes, delay: record.delay };
        if (record.mode === ADVANCED_MODE.SOCD) await transport.setSocdPair({ ...pair, mode: record.socdMode });
        else await transport.setRappySnappyPair(pair);
        break;
      }
    }
  }
  await assertProfileTransferTarget(transport, slot);
  await transport.saveParameters(SAVE_GROUP.ADVANCED);
  state.hardware.advancedByKey.clear();
  for (const id of new Set([...existing, ...desired.keys()])) {
    const read = await transport.getAdvancedKey(position(keys[id])), record = desired.get(id);
    if (record ? !profileCoreEqual(profileAdvancedFromKeyboard(id, read), record) : read.mode !== ADVANCED_MODE.NONE)
      throw new Error("⟦profile-files.AdvancedKeyVerificationFailedFor⟧ " + keys[id].n + ".");
    if (record) state.hardware.advancedByKey.set(id, read);
  }
}

async function readProfileFile(file, { allowFull = false } = {}) {
  const large = file.size > 2 * 1024 * 1024;
  if (large && (!allowFull || file.size > migrationLimit)) throw new Error("⟦profile-files.MaximumBackupSizeIsMibForOneProfile⟧");
  const data = JSON.parse(await file.text());
  if (large && data?.format !== migrationFormat) throw new Error("⟦profile-files.TheProfileFileIsLargerThanMib⟧");
  return data;
}

function chooseExportScope() {
  if (toolOperationBusy() || state.profileNeedsReload) return showToast("⟦profile-files.FinishTheCurrentKeyboardOperationFirst⟧", true);
  if (pendingChangeCount()) return showToast("⟦profile-files.ApplyOrRevertStagedEditsBeforeExporting⟧", true);
  const transport = state.transport, slot = Number(state.profile.profileIndex);
  const layout = Number(state.profile.settings.systemMode) === 1 ? "macOS" : "Windows";
  const dialog = document.createElement("dialog");
  dialog.className = "app-dialog export-scope-dialog";
  dialog.setAttribute("aria-labelledby", "exportScopeTitle");
  dialog.setAttribute("aria-describedby", "exportScopeDescription exportScopeHint");
  dialog.setAttribute("data-keyboard-input", "allow");
  dialog.innerHTML = `<form method="dialog">
    <div class="dialog-copy">
      <h2 id="exportScopeTitle">⟦profile-files.ExportKeyboardSettings⟧</h2>
      <p id="exportScopeDescription">⟦profile-files.BothOptionsIncludeSavedKeymapsTuningMacrosLighting⟧</p>
    </div>
    <fieldset>
      <legend>⟦profile-files.ChooseAJsonBackup⟧</legend>
      <label>
        <input type="radio" name="scope" value="active" checked>
        <span><strong>⟦activeProfile⟧</strong>⟦profile-files.Slot¦${slot + 1}¦${esc(localeLiteral(state.hardware.configNames[slot]) || "⟦profile⟧ " + (slot + 1))}⟧</span>
      </label>
      <label>
        <input type="radio" name="scope" value="full">
        <span><strong>⟦profile-files.FullKeyboard⟧</strong>⟦profile-files.AllFourProfilesSwitchAssignmentsAndDeviceWide¦${layout}⟧</span>
      </label>
    </fieldset>
    <p id="exportScopeHint" class="form-hint">⟦profile-files.ExportEachOsLayoutSeparatelyCalibrationAndRecovery⟧</p>
    <div class="dialog-actions">
      <button class="button ghost" value="cancel">⟦cancel⟧</button>
      <button class="button primary" value="export">⟦pages.DownloadJson⟧</button>
    </div>
  </form>`;
  dialog.addEventListener("close", () => {
    const full = dialog.querySelector('[name="scope"]:checked').value === "full";
    dialog.remove();
    if (dialog.returnValue !== "export") return;
    if (transport !== state.transport || !connected() || slot !== Number(state.profile.profileIndex))
      return showToast("⟦profile-files.TheKeyboardOrSlotChangedChooseExportAgain⟧", true);
    if (full) backupFirmwareProfiles();
    else exportOnboardProfile();
  }, { once: true });
  document.body.append(dialog);
  return openDialog(dialog);
}

async function exportOnboardProfile() {
  const slot = Number(state.profile.profileIndex);
  try {
    const { bundle } = await withOnboardProfileRead("⟦profile-files.ExportingProfile⟧", slot, (transport) => readOnboardProfileBundle(transport, slot, { includeShared: true, backup: true }));
    downloadJson(profileFileName(bundle.name), bundle);
    showToast("⟦profile-files.Downloaded⟧ " + bundle.name + ". " + (bundle.exportWarning || ""), !!bundle.exportWarning);
  } catch (error) { showToast(error.message, true); }
}

function openTypingRestoreDialog() {
  if (!connected() || toolOperationBusy() || state.profileNeedsReload || state.calibrationActive || state.calibrationBusy) return;
  if (pendingChangeCount()) return showToast("⟦profile-files.ApplyOrRevertStagedEditsBeforeRestoringA⟧", true);
  const transport = state.transport, slot = Number(state.profile.profileIndex), bank = Number(state.profile.settings.systemMode);
  const name = state.hardware.configNames[slot] || `Profile ${slot + 1}`;
  const dialog = document.createElement("dialog");
  dialog.className = "app-dialog";
  dialog.setAttribute("aria-labelledby", "typingRestoreTitle");
  dialog.setAttribute("aria-describedby", "typingRestoreNote");
  dialog.setAttribute("data-keyboard-input", "allow");
  dialog.innerHTML = `
    <form method="dialog">
      <div class="dialog-copy">
        <h2 id="typingRestoreTitle">⟦profile-files.RestoreTypingDefaults⟧</h2>
        <p id="typingRestoreNote">⟦profile-files.ThisReplacesTheProfilesYouSelectWithTyping¦${typeof recoveryAvailable === "function" && recoveryAvailable() ? " ⟦profile-files.ThisProfileRestorePreservesDeviceWideRecoveryAnd⟧" : ""}⟧</p>
      </div>
      <fieldset class="typing-restore-scope">
        <legend>⟦profile-files.ProfilesToReplace⟧</legend>
        <label><input type="radio" name="scope" value="current" checked><span>⟦profile-files.CurrentProfileSlot¦${slot + 1}¦${esc(localeLiteral(name))}⟧</span></label>
        <label><input type="radio" name="scope" value="all"><span>⟦profile-files.AllFourProfiles⟧</span></label>
      </fieldset>
      <div class="dialog-actions">
        <button class="button ghost" type="submit" value="cancel" autofocus>⟦cancel⟧</button>
        <button class="button danger" type="submit" value="restore">⟦profile-files.RestoreTyping⟧</button>
      </div>
    </form>`;
  dialog.addEventListener("close", () => {
    const confirmed = dialog.returnValue === "restore";
    const all = dialog.querySelector('input[value="all"]').checked;
    dialog.remove();
    if (confirmed) restoreTypingProfiles(transport, slot, bank, all);
  }, { once: true });
  document.body.append(dialog);
  openDialog(dialog);
}

async function restoreTypingProfiles(transport, firstSlot, bank, all) {
  if (!connected() || transport !== state.transport || toolOperationBusy() || pendingChangeCount() ||
      state.profileNeedsReload || state.calibrationActive || state.calibrationBusy ||
      Number(state.profile.profileIndex) !== firstSlot) {
    showToast("⟦profile-files.TheKeyboardOrProfileChangedReviewTheRestore⟧", true);
    return false;
  }
  state.profileRestoreInFlight = true;
  stopPolling();
  stopProfilePolling();
  renderStatus();
  const completed = [], skipped = new Set();
  let activeSlot = firstSlot, switched = false, recoveryNeeded = false, failure;
  const assertTarget = async (slot) => {
    if (transport !== state.transport || await transport.getSystemMode() !== bank)
      throw new Error("⟦profile-files.TheKeyboardOrOsLayoutChangedDuringThe⟧");
    await assertProfileTransferTarget(transport, slot);
  };
  try {
    showProgress("⟦profile-files.RestoringTyping⟧", "⟦profile-files.LoadingTheSavedDefaultProfile⟧");
    const response = await fetch(new URL("assets/profiles/typing.json", document.baseURI), { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error("⟦profile-files.TheTypingDefaultCouldNotBeLoaded⟧");
    const source = parseProfileBundle(await response.json());
    if (source.name !== "Typing") throw new Error("⟦profile-files.TheDefaultProfileIsInvalid⟧");
    await assertTarget(firstSlot);
    const slots = all ? await transport.getConfigList() : [firstSlot];
    if (all && !profileCoreEqual(slots, [0, 1, 2, 3])) throw new Error("⟦profile-files.TheKeyboardDidNotReportAllFourProfile⟧");
    for (const slot of [firstSlot, ...slots.filter((slot) => slot !== firstSlot)]) {
      showProgress("⟦profile-files.RestoringTyping⟧", `⟦profile-files.PreparingSlot¦${slot + 1}⟧`);
      await assertTarget(activeSlot);
      recoveryNeeded = true;
      if (slot !== activeSlot) {
        switched = true;
        await transport.switchConfig(slot);
        activeSlot = slot;
      }
      const target = await readOnboardProfileBundle(transport, slot);
      await assertTarget(slot);
      for (const label of await stageProfileBundle(source, target, transport, slot)) skipped.add(label);
      if (pendingChangeCount() && !await applyChanges({ restoringProfile: true }))
        throw new Error(`⟦profile-files.TheKeyboardDidNotVerifySlotItMay¦${slot + 1}⟧`);
      await assertTarget(slot);
      completed.push(slot);
    }
  } catch (error) {
    failure = error;
    if (recoveryNeeded) {
      state.profileTransfer = null;
      clearDirty();
      revertFnLighting();
      revertGamepadChange();
    }
  } finally {
    try {
      if (recoveryNeeded && transport === state.transport && connected()) {
        state.profileSyncInFlight = true;
        let selected = await transport.getCurrentConfig();
        if (switched && selected === activeSlot && selected !== firstSlot && await transport.getSystemMode() === bank) {
          await transport.switchConfig(firstSlot);
          selected = await transport.getCurrentConfig();
          if (selected !== firstSlot) failure ||= new Error("⟦profile-files.TheKeyboardDidNotReturnToTheOriginal⟧");
        }
        await reloadProfileFromDevice(selected);
      }
    } catch (error) {
      state.profileNeedsReload = true;
      failure ||= error;
    } finally {
      state.profileSyncInFlight = false;
      state.profileRestoreInFlight = false;
      hideProgress();
      render();
      if (connected()) startProfilePolling();
    }
  }
  const slots = completed.map((slot) => slot + 1).join(", ");
  const restored = completed.length === 4 ? "⟦profile-files.RestoredTypingToAllFourProfiles⟧"
    : completed.length ? `⟦profile-files.RestoredTypingTo¦${completed.length === 1 ? "⟦grammar.slot⟧" : "⟦grammar.slots⟧"}¦${slots}⟧` : "";
  const compatibility = skipped.size ? ` ⟦profile-files.Skipped¦${[...skipped].join(", ")}⟧` : "";
  showToast([restored, failure?.message].filter(Boolean).join(" ") + compatibility, Boolean(failure));
  return !failure;
}

async function importProfileBundle(data) {
  const source = parseProfileForDestination(data, profileFirmwareIdentity()), slot = Number(state.profile.profileIndex);
  const skipped = await withOnboardProfileRead("⟦profile-files.PreparingProfileImport⟧", slot, async (transport) => {
    const target = await readOnboardProfileBundle(transport, slot, { includeShared: true });
    return stageProfileBundle(source, target, transport, slot);
  });
  const note = skipped.length ? " ⟦profile-files.Skipped2⟧ " + skipped.join(", ") + "." : "";
  showToast((!pendingChangeCount() ? "⟦profile-files.CompatibleSettingsAlreadyMatch⟧" :
    state.autoApply && state.profileTransfer?.auto !== false ? "⟦profile-files.CompatibleSettingsAreReadyForAutoApply⟧" :
    "⟦profile-files.CompatibleSettingsAreStagedReviewAndApplyThem⟧") + note);
}

async function importGamepadBackup(data) {
  const config = window.AE64GamepadModel.validate(data), slot = Number(state.profile.profileIndex);
  const firmware = profileFirmwareIdentity();
  if (firmware.family !== "custom" || !profileHasCurves(firmware.version))
    throw new Error("⟦profile-files.ConnectCompatibleCustomFirmwareToImportAGamepad⟧");
  const protocol = window.AE64GamepadProtocol;
  const staged = await withOnboardProfileRead("⟦profile-files.PreparingGamepadImport⟧", slot, async (transport) => {
    const onboard = await protocol.read(transport);
    if (gamepadConfigurationEqual(config, onboard.config)) return false;
    if (config.mode !== "off") {
      if (!onboard.transports?.[config.transport]) throw new Error("⟦profile-files.TheSelectedControllerTypeIsUnavailableOnThis⟧");
      protocol.validateTravelLimits(config, await protocol.readTravelLimits(transport, config, profileGamepadPosition));
    }
    await assertProfileTransferTarget(transport, slot);
    driverStorage.setItem(gamepadDraftKey, JSON.stringify(config));
    rememberGamepadProfile(onboard.config, transport);
    stageGamepadChange(config, onboard.config);
    return true;
  });
  showToast(staged ? "⟦profile-files.GamepadSettingsStagedForTheActiveProfile⟧" : "⟦profile-files.TheOnboardGamepadAlreadyMatchesThisBackup⟧");
}
