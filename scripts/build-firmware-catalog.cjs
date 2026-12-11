"use strict";
// Static hosting cannot list a directory. Rebuild this catalog whenever .bin files change.
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const F = require("../js/firmware/flasher.js");
const repository = path.resolve(__dirname, ".."), directory = path.join(repository, "firmware");
const retiredImages = new Set([
  "AE64-Pro-XInput-FnRGB-EXPERIMENTAL-v0.11.bin",
  "AE64-Pro-v0.13-reliability.bin",
  "AE64-Pro-v0.14-Tung-beo.bin",
  "AE64-Pro-v0.14.1-Tung-beo.bin",
  "AE64-Pro-v0.14.2-Tung-beo.bin",
]);
const releaseDetails = {
  "AE64-Pro-v0.14.7-Tung-beo.bin": {
    name: "v0.14.7-Tung-beo",
    version: "0.14.7",
    customFirmware: "0.14.7.0",
    sha256: "72f8d6310c7a720faec6b1905b002f68d96e4ad794ce8a65d594071e8c3c691d",
    date: "2026-12-11",
    description: "chiều con vợ tùng không cằn nhằn việc đang chạy trong Apex mà bấm F1 để nâng skill thì nhân vật bị khựng lại, giờ tha hồ mà lo chạy mà không bị khựng. À quên giờ còn không biết có thời gian chơi game không. This build reduces native scan and keyboard processing work while preserving held keys across Fn changes, Rapid Trigger and SOCD behavior. Physical timing and recovery are unverified.",
    changelog: ["Reduced native Hall scan and keyboard processing work.", "Preserved held keys and SOCD ownership across all three Fn layers.", "Added live native scan-loop monitoring and read-only runtime diagnostics."],
  },
};
function list(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // Physical readbacks can contain the owner's onboard settings.
      return entry.name.toLowerCase() === "stock firmware" ? [] : list(file);
    }
    return entry.isFile() && !retiredImages.has(entry.name) && entry.name.toLowerCase().endsWith(".bin") ? [file] : [];
  });
}
function generate() {
  const original = JSON.parse(fs.readFileSync(path.join(directory, "manifest.json"), "utf8"));
  const records = original.firmwares || original.firmware || original.files || [];
  const known = Array.isArray(records) ? records : [];
  const firmwares = list(directory).map((file) => {
    const bytes = fs.readFileSync(file), basename = path.basename(file);
    const sha256 = crypto.createHash("sha256").update(bytes).digest("hex"), info = F.inspect(bytes, sha256);
    const release = releaseDetails[basename];
    if (release?.sha256 && release.sha256 !== sha256) throw new Error(`Release image ${basename} differs from its original hash.`);
    const source = known.find((r) => r.firmware_name === basename) || {};
    const relative = path.relative(directory, file).split(path.sep).join("/");
    const version = source.firmware_version || basename.match(/_v([0-9.]+)_/)?.[1] || "Custom";
    if (source.sha256 && sha256 !== source.sha256) throw new Error(`Factory image ${basename} differs from its original hash. Give custom builds their own filename.`);
    const custom = !source.sha256, fnVersion = basename.match(/^AE64-Pro-XInput-FnRGB-EXPERIMENTAL-v(0\.(?:1[012]|[2345679]|8(?:\.1(?:\.1)?)?))\.bin$/)?.[1];
    const compactRgb = fnVersion === "0.12", controllerTransport = compactRgb || fnVersion === "0.11", fourPointCurves = controllerTransport || fnVersion === "0.10", fnRgb = Boolean(fnVersion), persistentGamepad = fourPointCurves || ["0.4", "0.5", "0.6", "0.7", "0.8", "0.8.1", "0.8.1.1", "0.9"].includes(fnVersion), usbSwitch = persistentGamepad || fnVersion === "0.3", xinput = fnRgb || basename === "AE64-Pro-XInput-EXPERIMENTAL-v0.1.bin";
    const appVersion = xinput || release ? "0.1.0.0" : String(version).replace(/^v/, "");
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
      ...release,
    };
  }).sort((a, b) => Number(b.experimental) - Number(a.experimental) || b.date.localeCompare(a.date) || b.file.localeCompare(a.file));
  const developmentDownloads = F.developmentDownloads.map((entry) => {
    const file = path.resolve(directory, entry.file);
    if (!file.startsWith(directory + path.sep) || path.extname(file) !== ".candidate") throw new Error("Invalid development download path.");
    const bytes = fs.readFileSync(file), sha = crypto.createHash("sha256").update(bytes).digest("hex");
    if (bytes.length !== entry.bytes || sha !== entry.sha256) throw new Error(`Development download ${entry.name} differs from its verified image.`);
    F.inspectContainer(bytes);
    return entry;
  });
  const catalog = { schema: 1, boardId: "0030000A", firmwareDirectory: "firmware/", firmwares, developmentDownloads };
  const output = path.join(directory, "catalog.json");fs.writeFileSync(output, JSON.stringify(catalog, null, 2) + "\n");
  console.log(`Firmware catalog: ${firmwares.length} verified images.`);return catalog;
}
if (require.main === module) generate();
module.exports = { generate, list };
