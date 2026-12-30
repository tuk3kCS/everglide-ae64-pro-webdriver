import { parseProfileBundle, profileHasCurves, profileBounded } from "./generated.js";

export const maxBytes = 4 * 1024 * 1024;
function requireField(valid) {
  if (!valid) throw new Error("Invalid or incomplete profile");
}

export function validate(data) {
  const bundle = parseProfileBundle(data);
  const { firmware, native, custom, systemMode } = bundle;
  requireField(firmware.family !== "unknown" && firmware.version.length <= 24 && firmware.baseVersion.length <= 24);
  requireField(firmware.family !== "factory" || firmware.version === firmware.baseVersion);
  requireField([0,1].includes(systemMode) && native.advanced && native.macros && bundle.sharedStrip);
  requireField(Boolean(bundle.sharedMain) !== Boolean(custom.mainRgb));
  if (firmware.family === "custom" && firmware.version !== "0.18.0.0") {
    requireField(custom.fnLighting && (!profileHasCurves(firmware.version) || custom.gamepad));
  }
  const v020 = firmware.family === "custom" && globalThis.AE64Protocol.ENDGAME_013.v020.includes(firmware.version);
  // The shared parser has already verified unique keys and reciprocal rows.
  // Both v0.20 variants can back up 21 groups. On the non-SOCDv2 build
  // inherited groups remain readable but the driver forbids restoring them.
  const triples = native.advanced.filter(r => r.mode === 10);
  requireField(!triples.length || (triples.length <= (v020 ? 63 : 12) && firmware.baseVersion === "0.1.3.0"));
  requireField(native.macros.every(m => m.actions.length));
  if (firmware.family === "custom") {
    const [major, minor, patch] = firmware.version.split(".").map(Number);
    if (v020 || (!major && (minor === 18 || minor === 19))) {
      requireField(firmware.baseVersion === "0.1.3.0" && custom.perLedRgb);
      if (v020 || (minor === 19 && patch >= 1)) requireField(custom.perLedRgb.fps !== undefined);
    }
    if (major || minor >= 9 && minor !== 18) requireField(custom.mainRgb);
  }
  requireField(data.exportedAt === new Date(data.exportedAt).toISOString());
  const { switches, reference, sourceLabel } = data;
  requireField(Array.isArray(switches) && switches.length === 64);
  bundle.switches = switches.map(sw => ({
    axisV2Id: profileBounded(sw.axisV2Id,65535),
    axisRangeMax: profileBounded(sw.axisRangeMax,65535),
    axisCoefficient: profileBounded(sw.axisCoefficient,65535)
  }));
  requireField(typeof reference.shake === "boolean");
  bundle.reference = { reportRate: profileBounded(reference.reportRate,255),
    sleepTime: profileBounded(reference.sleepTime,65535), shake: reference.shake };
  if ("xboxEnabled" in reference) {
    requireField(typeof reference.xboxEnabled === "boolean");
    bundle.reference.xboxEnabled = reference.xboxEnabled;
  }
  if ("mouseSpeed" in reference) bundle.reference.mouseSpeed = profileBounded(reference.mouseSpeed,3000,50);
  if ("usbPreference" in reference) bundle.reference.usbPreference = profileBounded(reference.usbPreference,2);
  requireField(typeof sourceLabel === "string" && /^[^<>\x00-\x1f]{1,96}$/.test(sourceLabel));
  bundle.sourceLabel = sourceLabel;
  // Re-encode only the supported schema. Reject lossy or unsolicited fields.
  const same = (a,b) => a === b || (a && b && typeof a === "object" && typeof b === "object" &&
    Array.isArray(a) === Array.isArray(b) && Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every(k => Object.hasOwn(b,k) && same(a[k],b[k])));
  const canonical = JSON.parse(JSON.stringify(bundle));
  requireField(same(canonical,data));
  return canonical;
}
