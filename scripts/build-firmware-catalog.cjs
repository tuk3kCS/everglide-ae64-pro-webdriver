"use strict";
// Static hosting cannot list a directory. Rebuild this catalog whenever .bin files change.
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const F = require("../js/firmware/flasher.js");
const repository = path.resolve(__dirname, ".."), directory = path.join(repository, "firmware");
function list(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? list(path.join(dir, e.name)) : e.isFile() && e.name.toLowerCase().endsWith(".bin") ? [path.join(dir, e.name)] : []); }
function generate() {
  const original = JSON.parse(fs.readFileSync(path.join(directory, "manifest.json"), "utf8"));
  const records = original.firmwares || original.firmware || original.files || [];
  const known = Array.isArray(records) ? records : [];
  const firmwares = list(directory).map((file) => {
    const bytes = new Uint8Array(fs.readFileSync(file)), info = F.inspect(bytes), basename = path.basename(file);
    const source = known.find((r) => r.firmware_name === basename) || {};
    const relative = path.relative(directory, file).split(path.sep).join("/");
    const version = source.firmware_version || basename.match(/_v([0-9.]+)_/)?.[1] || "Custom";
    const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
    if (source.sha256 && sha256 !== source.sha256) throw new Error(`Factory image ${basename} differs from its original hash. Give custom builds their own filename.`);
    if (basename === "AE64-Pro-XInput-FnRGB-v0.12-ex-lowreadback.bin") return {
      id: relative, file: relative, name: "v0.12-ex-lowreadback · Low flash binary export", kind: "custom", experimental: true,
      version: "0.12-ex-lowreadback", appVersion: "0.1.0.0", customFirmware: "0.12.0.5", date: "2026-12-10",
      bytes: info.bytes, sha256, boardId: "0030000A", payloadCrc32: info.crc32.toString(16).padStart(8, "0"),
      description: "Adds a read-only, CRC-verified 128 KiB binary export for the 32 previously inventoried low-flash pages.",
      changelog: ["Exports the low-flash range as a separate binary.", "Retains the previous inventories and 224-page binary export."],
    };
    if (basename === "AE64-Pro-XInput-FnRGB-v0.12-ex-lowflash.bin") return {
      id: relative, file: relative, name: "v0.12-ex-lowflash · Low flash inventory", kind: "custom", experimental: true,
      version: "0.12-ex-lowflash", appVersion: "0.1.0.0", customFirmware: "0.12.0.4", date: "2026-12-10",
      bytes: info.bytes, sha256, boardId: "0030000A", payloadCrc32: info.crc32.toString(16).padStart(8, "0"),
      description: "Adds a manual read-only scan for the first 128 KiB of flash. Diagnostics reports per-page CRC-32, occupancy, and recognized header candidates.",
      changelog: ["Inventories 32 low-flash pages using the normal flash mapping.", "Retains binary export for the previously scanned 224 pages."],
    };
    if (basename === "AE64-Pro-XInput-FnRGB-v0.12-ex-readback.bin") return {
      id: relative, file: relative, name: "v0.12-ex-readback · Flash binary export", kind: "custom", experimental: true,
      version: "0.12-ex-readback", appVersion: "0.1.0.0", customFirmware: "0.12.0.3", date: "2026-12-10",
      bytes: info.bytes, sha256, boardId: "0030000A", payloadCrc32: info.crc32.toString(16).padStart(8, "0"),
      description: "Reads the bytes of all 224 pages from the regional scan and exports a locally verified 896 KiB binary in Diagnostics.",
      changelog: ["Read-only binary export with per-page CRC-32 verification.", "Retains both prior flash inventory modes."],
    };
    if (basename === "AE64-Pro-XInput-FnRGB-v0.12-ex-extended.bin") return {
      id: relative, file: relative, name: "v0.12-ex-extended · Regional flash inventory", kind: "custom", experimental: true,
      version: "0.12-ex-extended", appVersion: "0.1.0.0", customFirmware: "0.12.0.2", date: "2026-12-10",
      bytes: info.bytes, sha256, boardId: "0030000A", payloadCrc32: info.crc32.toString(16).padStart(8, "0"),
      description: "Adds read-only page statistics for the updater backup, shared settings, gap, profiles, and upper flash. Run selected regions in Diagnostics.",
      changelog: ["Six selectable regions totaling 224 pages. Low flash and the boot area are outside the scan.", "The original 64-page scanner remains supported."],
    };
    if (basename === "AE64-Pro-XInput-FnRGB-v0.12-experimental.bin") return {
      id: relative, file: relative, name: "v0.12-experimental · Flash inventory", kind: "custom", experimental: true,
      version: "0.12-experimental", appVersion: "0.1.0.0", customFirmware: "0.12.0.1", date: "2026-12-10",
      bytes: info.bytes, sha256, boardId: "0030000A", payloadCrc32: info.crc32.toString(16).padStart(8, "0"),
      description: "Adds read-only page checksums and blank-byte counts for the application bank. Run the scan in Diagnostics. Verified offline.",
      changelog: ["Based on v0.12 with the same RGB and gamepad storage formats.", "Reports bytes beyond the linked firmware image and exports scan results as JSON."],
    };
    const custom = !source.sha256, fnVersion = basename.match(/^AE64-Pro-XInput-FnRGB-EXPERIMENTAL-v(0\.(?:1[012]|[2345679]|8(?:\.1(?:\.1)?)?))\.bin$/)?.[1];
    const compactRgb = fnVersion === "0.12", controllerTransport = compactRgb || fnVersion === "0.11", fourPointCurves = controllerTransport || fnVersion === "0.10", fnRgb = Boolean(fnVersion), persistentGamepad = fourPointCurves || ["0.4", "0.5", "0.6", "0.7", "0.8", "0.8.1", "0.8.1.1", "0.9"].includes(fnVersion), usbSwitch = persistentGamepad || fnVersion === "0.3", xinput = fnRgb || basename === "AE64-Pro-XInput-EXPERIMENTAL-v0.1.bin";
    const appVersion = xinput ? "0.1.0.0" : String(version).replace(/^v/, "");
    return {
      id: relative, file: relative, name: compactRgb ? "Experimental RGB memory optimization v0.12" : controllerTransport ? "Experimental controller enhancement v0.11" : fourPointCurves ? "Experimental XInput + analog curves v0.10" : fnVersion === "0.9" ? "Experimental XInput + per-profile RGB v0.9" : fnRgb ? `Experimental XInput + Fn RGB v${fnVersion}${persistentGamepad ? " · saved mappings" : usbSwitch ? " · USB device switch" : ""}` : xinput ? "Experimental XInput v0.1" : custom ? basename : `Factory ${String(version).startsWith("v") ? version : "v" + version}`,
      kind: custom ? "custom" : "stock", experimental: custom, version: fnVersion || version,
      appVersion: /^\d+\.\d+\.\d+\.\d+$/.test(appVersion) ? appVersion : undefined,
      customFirmware: fourPointCurves || fnVersion === "0.9" ? `${fnVersion}.0.0` : fnVersion === "0.8.1.1" ? fnVersion : undefined,
      date: source.firmware_time ? String(source.firmware_time).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3") : (basename.match(/_(20\d{6})/)?.[1] || (compactRgb ? "2026-12-06" : controllerTransport ? "2026-12-02" : fourPointCurves ? "2026-11-14" : fnVersion === "0.9" ? "2026-11-10" : fnVersion === "0.8.1.1" ? "2026-11-09" : fnVersion === "0.8.1" ? "2026-11-08" : ["0.7", "0.8"].includes(fnVersion) ? "2026-10-31" : fnVersion === "0.6" ? "2026-10-30" : usbSwitch ? "2026-10-29" : xinput ? "2026-10-28" : "")).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3"),
      bytes: info.bytes, sha256, boardId: "0030000A",
      payloadCrc32: info.crc32.toString(16).padStart(8, "0"),
      description: compactRgb ? "Uses RGB565 for Fn1-Fn3, migrates legacy colors on the next profile save, and shares RGB and gamepad upload memory. Main RGB stays full color. Experimental, verified offline." : controllerTransport ? "Stage C checkpoint. Improves Xbox USB recovery and adds controller diagnostics, 250/500/1000 Hz session targets, and bounded digital transition buffering. Retains v0.10 mappings. Verified offline." : fourPointCurves ? "Saves four-point analog curves for each trigger and stick direction. Existing onboard gamepad mappings start fresh. Verified offline." : fnVersion === "0.9" ? "Stores Main per-key RGB separately in each of the four onboard profiles. Retains saved Fn colors, gamepad mappings, and the USB visibility setting. Verified offline." : fnVersion === "0.8.1.1" ? "Reports its custom build number separately from factory version v0.1.0.0. Based on v0.8.1 and verified offline." : fnVersion === "0.8.1" ? "Saves Xbox device visibility across unplugging and power loss, restores it before USB enumeration, and preserves saved mappings and Fn colors. Based on v0.8. The maintainer reported no issues in their latest physical keyboard tests." : fnVersion === "0.8" ? "Reduces repeated scan work, caches validated controller math, keeps interrupts enabled during evaluation, and corrects sparse physical matrix/Fn detection. Retains exact-source normal-key blocking, saved mappings and Fn colors. Offline verified; physical latency remains to be tested." : fnVersion === "0.7" ? "Blocks mapped physical keys at native keyboard append, retains momentary Fn press origins, requests prompt Fn lighting frames, and uses the hardware millisecond clock. Saves mappings and Fn colors; new build verified offline only." : fnVersion === "0.6" ? "Explicit keyboard releases prevent mapped keys remaining held in normal keyboard output. Suppression stays active through sensor faults and USB switching; limited keyboard-state resends recover missed releases. Retains the simultaneous-input fix, saved mappings and Fn colors. Offline verified; not hardware-flashed in this work." : fnVersion === "0.5" ? "Fixes controller-only scanner starvation so simultaneous keys, diagonals and releases keep updating. Retains saved per-profile mappings, Fn colors and the USB visibility switch. Offline verified; this new build has not been hardware-flashed." : persistentGamepad ? "Persistent per-profile gamepad mappings, empty safe startup, and USB configuration replay guards. Fn colors retained; Xbox device visibility stays session-only. Offline verified; not hardware-flashed in this work." : usbSwitch ? "XInput + persistent Fn colors with a guarded Xbox USB device switch. Disabling removes the controller interface after USB reconnect; choice and mappings last until power loss. Offline verified; hardware testing remains required." : fnRgb ? "Native Xbox/XInput plus persistent per-key static Fn colors across 4 profiles × 3 layers. Gamepad mappings remain session-only. New build has not been tested on hardware." : xinput ? "Native Xbox/XInput controller with configurable analog keys. Experimental; mappings are session-only." : custom ? "Locally supplied custom AE64 Pro firmware. Review its documentation before flashing." : "Untouched manufacturer application for AE64 Pro.",
      changelog: compactRgb ? ["Compact 90-LED Fn layers and lazy migration from v0.11.", "Shared configuration staging reduces custom RAM use.", "Export profiles with the updated driver before upgrading or rolling back."] : controllerTransport ? ["Xbox USB persona recovery and held-key rearm.", "250, 500 and 1000 Hz controller report targets and a completion-aware digital queue."] : fourPointCurves ? ["Seven presets and editable four-point curves for each trigger and stick direction.", "Gamepad mappings use a new format. Export earlier mappings before flashing.", "Per-profile Main RGB, Fn colors and Xbox USB visibility settings are retained."] : source.remark ? [String(source.remark)] : [],
    };
  }).sort((a, b) => Number(b.experimental) - Number(a.experimental) || b.date.localeCompare(a.date) || b.file.localeCompare(a.file));
  const catalog = { schema: 1, boardId: "0030000A", firmwareDirectory: "firmware/", firmwares };
  const output = path.join(directory, "catalog.json");fs.writeFileSync(output, JSON.stringify(catalog, null, 2) + "\n");
  console.log(`Firmware catalog: ${firmwares.length} verified images.`);return catalog;
}
if (require.main === module) generate();
module.exports = { generate, list };
