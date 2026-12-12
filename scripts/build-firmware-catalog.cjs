"use strict";
// Only firmware offered by the Firmware and Recovery pages is packaged.
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const F = require("../js/firmware/flasher.js");
const factory = require("../firmware/manifest.json");
const directory = path.resolve(__dirname, "../firmware");
// Summaries from docs/firmware-research/CHANGELOG_RECONSTRUCTED.md.
const factoryNotes = {
  "v0.1.0.0": [
    "Expanded the shared NKRO input report to 17 bytes, including the report ID, with explicit modifier-key bits.",
    "Added a previous-report comparison and cache to skip unchanged reports in the shared send path.",
  ],
  "v0.0.8.0": [
    "Limited performance modes to Normal, Rapid Trigger and Interval Rapid Trigger.",
    "Started tracking shake optimization changes in the configuration save path.",
    "Added Num Lock, Caps Lock and Scroll Lock LED output to the shared NKRO report.",
  ],
  "v0.0.7.0": [
    "Cleared a key’s calibration status when its selected switch changes.",
    "Reworked keyboard report construction with explicit bounds and duplicate checks for ordinary key bits.",
  ],
  "v0.0.6.0": [
    "Added exception diagnostics and profile-specific configuration events.",
    "Changed USB connection tracking, keyboard report reset logic and the startup RAM layout.",
  ],
  "v0.0.5.0": [
    "Earliest archived build. Already includes Hall tuning, key layout settings, WebHID configuration and updater entry.",
  ],
};
const endgameFile = "AE64-Pro-v0.17.4-Endgame.bin";
const endgame = {
  id: endgameFile, file: endgameFile, name: "v0.17.4 Endgame",
  kind: "custom", experimental: true, version: "0.17.4", appVersion: "0.1.0.0", customFirmware: "0.17.4.63",
  sha256: "8e7990a66a4731d240de1647899ac0c34f6bf38015d7368ea59be72b8cc6761f", date: "2026-12-12",
  description: "Full Endgame with optimized Hall travel math, input concurrency, Managed USB and Esc + Space Safe Mode. Restores gamepad and RGB configuration writes. Physical qualification is ongoing.",
  changelog: ["Corrected USB descriptor completion and preserved held keys through Fn transitions.", "Added Esc + Space native USB fallback with inclusive cold-boot thresholds.", "Restored gamepad and Main/Fn RGB configuration writes."],
};
const releaseFile = "AE64-Pro-v0.14.7-Tung-beo.bin";
const release = {
  id: releaseFile, file: releaseFile, name: "v0.14.7-Tung-beo",
  kind: "custom", experimental: true, version: "0.14.7", appVersion: "0.1.0.0", customFirmware: "0.14.7.0",
  sha256: "72f8d6310c7a720faec6b1905b002f68d96e4ad794ce8a65d594071e8c3c691d", date: "2026-12-11",
  description: "chiều con vợ tùng không cằn nhằn việc đang chạy trong Apex mà bấm F1 để nâng skill thì nhân vật bị khựng lại, giờ tha hồ mà lo chạy mà không bị khựng. À quên giờ còn không biết có thời gian chơi game không. This build reduces native scan and keyboard processing work while preserving held keys across Fn changes, Rapid Trigger and SOCD behavior. Physical timing and recovery are unverified.",
  changelog: ["Reduced native Hall scan and keyboard processing work.", "Preserved held keys and SOCD ownership across all three Fn layers.", "Added live native scan-loop monitoring and read-only runtime diagnostics."],
};
function verifiedEntry(entry, extension) {
  const file = path.resolve(directory, entry.file);
  if (!file.startsWith(directory + path.sep) || path.extname(file) !== extension) throw new Error("Invalid firmware catalog path.");
  const bytes = fs.readFileSync(file);
  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  if (sha256 !== entry.sha256 || (entry.bytes !== undefined && bytes.length !== entry.bytes))
    throw new Error(`Firmware ${entry.name} differs from its pinned image.`);
  const info = extension === ".bin" ? F.inspect(bytes, sha256) : F.inspectContainer(bytes);
  return { ...entry, bytes: info.bytes, boardId: "0030000A", payloadCrc32: info.crc32.toString(16).padStart(8, "0") };
}
function generate() {
  const factoryReleases = factory.firmwares.map((entry) => {
    const { firmware_name: file, firmware_version: version, firmware_time: date, bytes, sha256 } = entry;
    const remark = entry.remark?.trim();
    return {
      id: file, file, name: `Factory ${version}`, kind: "stock", experimental: false, version, appVersion: version.slice(1),
      date: String(date).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3"), bytes, sha256,
      description: "Original manufacturer firmware for the AE64 Pro.",
      changelog: remark ? [remark] : factoryNotes[version] || [],
      changelogTitle: remark ? "Manufacturer changelog" : "Reconstructed changelog",
    };
  });
  const firmwares = [endgame, release, ...factoryReleases].map((entry) => verifiedEntry(entry, ".bin"));
  const developmentDownloads = F.developmentDownloads.map((entry) => verifiedEntry(entry, ".candidate"));
  const catalog = { schema: 1, boardId: "0030000A", firmwareDirectory: "firmware/", firmwares, developmentDownloads };
  fs.writeFileSync(path.join(directory, "catalog.json"), JSON.stringify(catalog, null, 2) + "\n");
  console.log(`Firmware catalog: ${firmwares.length + developmentDownloads.length} verified images.`);
  return catalog;
}
if (require.main === module) generate();
module.exports = { generate };
