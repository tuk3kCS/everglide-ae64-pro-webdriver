"use strict";

const POWER_ON_SAFE_MODE_FIRMWARE = "0.17.0.18";
const NS_LED_RATE_FIRMWARE = new Set(["0.19.1.0", "0.19.2.0","0.19.3.0", "0.19.4.0","0.19.4.1"]);
const POWER_ON_MANAGED_USB_FIRMWARE = "0.17.2.56";
const EP2_RETIREMENT_FIRMWARE = new Set(["0.17.4.56", "0.17.4.58", "0.17.5.64"]);
const EP2_DIAGNOSTIC_FIRMWARE = new Set(["0.17.3.56", "0.17.3.57", ...EP2_RETIREMENT_FIRMWARE]);
const MANAGED_USB_FIRMWARE = new Set([POWER_ON_MANAGED_USB_FIRMWARE, "0.17.4.63", "0.17.5.63", "0.17.5.1", "0.17.5.2", "0.17.6.0", "0.19.0.0", "0.19.1.0", "0.19.2.0", "0.19.3.0", "0.19.4.0", "0.19.4.1", ...EP2_DIAGNOSTIC_FIRMWARE]);
const POWER_ON_FIXED_PAIR_FIRMWARE = new Set(["0.16.1.0", "0.16.1.1", "0.16.2.0", "0.17.0.50", "0.17.1.50", "0.17.3.52",
  ...MANAGED_USB_FIRMWARE]);
const PROFILE_CYCLE_FIRMWARE = new Set(["0.16.0.0", "0.17.0.0", "0.17.0.7", "0.17.0.8", "0.17.0.12",
  POWER_ON_SAFE_MODE_FIRMWARE, ...POWER_ON_FIXED_PAIR_FIRMWARE]);

const profileCycleAvailable = () => Boolean(state.transport?.connected && PROFILE_CYCLE_FIRMWARE.has(state.hardware.info?.customFirmware));
const recoveryAvailable = () => connected() && window.AE64GamepadProtocol?.supportsRecovery?.(state.hardware.info);
const qolAvailable = () => connected() && window.AE64GamepadProtocol.QOL_FIRMWARE.includes(state.hardware.info?.customFirmware);
const powerOnSafeModeAvailable = (info = state.hardware.info) => Boolean(state.transport?.connected &&
  (info?.customFirmware === POWER_ON_SAFE_MODE_FIRMWARE || POWER_ON_FIXED_PAIR_FIRMWARE.has(info?.customFirmware)));

function keymapCodeSupported(code) {
  if (Number(code) === POWER_ON_SAFE_MODE_KEYCODE)
    return powerOnSafeModeAvailable() && state.hardware.info.customFirmware === POWER_ON_SAFE_MODE_FIRMWARE;
  return Number(code) !== PROFILE_CYCLE_KEYCODE || profileCycleAvailable();
}

function powerOnSafeModeKeymapError(keycodes) {
  let assigned = false;
  for (const [layer, mappings] of Object.entries(keycodes)) {
    for (const [id, code] of Object.entries(mappings)) {
      if (Number(code) !== POWER_ON_SAFE_MODE_KEYCODE) continue;
      if (layer !== "0" || !keys[id] || String(keys[id].id) !== id) return "Power-on Safe Mode requires a physical key on Main.";
      if (assigned) return "Assign Power-on Safe Mode to one key per profile and OS layout. Clear the existing assignment before moving it.";
      assigned = true;
    }
  }
  return "";
}

const powerOnSafeModeAssignmentHelp = "Assign one key on Main for the current profile and OS layout. Fully hold it while reconnecting USB to request Safe Mode. The action sends no keyboard input during normal use.";

async function prepareSafeModeKeymapWrites(mappingTokens, mappingCode, assertSafeModeOsBank) {
  if (state.dirty.settings.has("systemMode")) throw new Error("Apply the OS layout change before editing the Power-on Safe Mode assignment.");
  await assertSafeModeOsBank();
  if (await readKeymapLayer(0) !== keys.length) throw new Error("The complete Main keymap is needed to set the Power-on Safe Mode key.");
  await assertSafeModeOsBank();
  const error = powerOnSafeModeKeymapError(state.profile.keycodes);
  if (error) throw new Error(error);
  // Remove the old assignment before writing the replacement.
  const isSafeMode = (token) => Number(mappingCode(token)) === POWER_ON_SAFE_MODE_KEYCODE;
  mappingTokens.sort((a, b) => Number(isSafeMode(a)) - Number(isSafeMode(b)));
}

async function readSelectedOsKeymap() {
  state.hardware.keycodes.clear();
  state.dirty.mapping.clear();
  for (const layer of new Set([0, Number(state.profile.layer)])) {
    if (await readKeymapLayer(layer) !== keys.length)
      throw new Error("Reconnect to read the newly selected OS keymap.");
  }
}
