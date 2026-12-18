"use strict";
// Only firmware offered by the Firmware and Recovery pages is packaged.
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const F = require("../js/firmware/flasher.js");
const factory = require("../firmware/manifest.json");
const factoryNotes = require("../firmware/factory-research/release-notes.json");
const scannerComparison = require("../firmware/scanner-comparison.json");
const performance = require("../firmware/performance-comparison.json");
const directory = path.resolve(__dirname, "../firmware");
const vietnameseDescription = "chiều con vợ tùng không cằn nhằn việc đang chạy trong Apex mà bấm F1 để nâng skill thì nhân vật bị khựng lại, giờ tha hồ mà lo chạy mà không bị khựng. À quên giờ còn không biết có thời gian chơi game không.";
const currentCustom = [
  {
    file: "AE64-Pro-v0.16-input-pipeline.bin", name: "v0.16 Input Pipeline", version: "0.16",
    customFirmware: "0.16.0.0", sha256: "6f1e2224f4616eb6e314b4ec18950fbf6e7fc37d6095829606268fb1a1f9b1da",
    description: "The optimized ADC and input pipeline with Profile Cycle and the factory USB transport.",
    changelog: ["Optimizes ADC sensor lookup and filtering.", "Guards the native report consumer against concurrent entry.", "Adds the Profile Cycle action and ADC diagnostics."],
  },
  {
    id: "v0.16.2-Safe-Mode", file: "AE64-Pro-v0.16.2-Safe-Mode.bin", name: "v0.16.2 Safe Mode", version: "0.16.2", customFirmware: "0.16.2.0",
    sha256: "d4ce3b2c187514510659d290613a5c73a0373b2b255449703525a4d807a468db",
    description: `${vietnameseDescription} Configure and verify Esc + Space recovery on Factory USB before installing Endgame. Hardware testing is ongoing.`,
    changelog: ["Every Web Driver installation resets both Esc + Space thresholds and clears both recovery checks, including reinstalls.", "Save manual thresholds and confirm separate normal and recovery power-ons.", "Choose a USB preference for Endgame. This build always runs Factory USB."],
  },
  {
    id: "v0.17.5.2-Endgame", file: "AE64-Pro-v0.17.5.2-Endgame.bin", name: "v0.17.5.2 Endgame", version: "0.17.5.2", customFirmware: "0.17.5.2",
    sha256: "57775eb0a775a7788a6dae6a22b0821db3e31334a42bb1240b97572fc2d9e63d",
    description: "Endgame with selectable Factory USB or Managed USB. Complete both recovery checks on v0.16.2 first. Hardware testing is ongoing.",
    changelog: ["Save a device-wide USB preference for the next startup.", "Use Factory USB when startup readings are uncertain or Esc + Space is held.", "Retains the optimized input pipeline and adjustable mouse speed."],
  },
  {
    id: "v0.17.6-beta", file: "AE64-Pro-v0.17.6-beta.bin", name: "v0.17.6-beta", version: "0.17.6-beta", customFirmware: "0.17.6.0",
    sha256: "349b46965be7beea0bfa934030e98f9524d72ccea1ba21f419213105fb6cd014",
    description: "Experimental RGB update based on v0.17.5.2 Endgame. Requires verified recovery. Physical lighting tests are pending.",
    changelog: ["L19 keeps the brighter wave where horizontal waves overlap.", "L20 lets earlier diamond ripples finish as new keys are pressed.", "Up to 12 waves can run together. Further presses are ignored until a slot opens."],
  },
].map((entry) => ({ ...entry, id: entry.id || entry.file, kind: "custom", experimental: true,
  customFirmware: entry.customFirmware || entry.version, appVersion: "0.1.0.0" }));
function verifiedEntry(entry) {
  const file = path.resolve(directory, entry.file);
  if (!file.startsWith(directory + path.sep) || path.extname(file) !== ".bin") throw new Error("Invalid firmware catalog path.");
  const bytes = fs.readFileSync(file);
  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  if (sha256 !== entry.sha256 || (entry.bytes !== undefined && bytes.length !== entry.bytes))
    throw new Error(`Firmware ${entry.name} differs from its pinned image.`);
  const info = F.inspect(bytes, sha256);
  return { ...entry, bytes: info.bytes, boardId: "0030000A", payloadCrc32: info.crc32.toString(16).padStart(8, "0") };
}
function generate() {
  // Keep the original server history intact for the five-image research tools.
  const factoryReleases = [...factory.additional_firmwares, ...factory.firmwares].map((entry) => {
    const { firmware_name: file, firmware_version: version, firmware_time: date, bytes, sha256 } = entry;
    const changelog = factoryNotes[version];
    if (!changelog?.length) throw new Error(`No verified factory changelog for ${version}.`);
    return {
      id: file, file, name: `Factory ${version}`, kind: "stock", experimental: false, version, appVersion: version.slice(1),
      date: String(date).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3"), bytes, sha256,
      description: "Original manufacturer firmware for the AE64 Pro.",
      changelog,
      changelogTitle: "Changelog",
    };
  }).map(verifiedEntry);
  const firmwares = currentCustom.map(verifiedEntry);
  const stockBaseline = factoryReleases.find((entry) => entry.appVersion === "0.1.0.0");
  for (const [version, entry] of [["0.1.0.0", stockBaseline], ...firmwares.map((item) => [item.version, item])]) {
    if (performance[version]?.sha256 !== entry.sha256 || performance[version]?.imageBytes !== entry.bytes)
      throw new Error(`Performance comparison is stale for ${entry.name}.`);
  }
  // Lighting-only variant. Do not assign it an XInput marker or benchmark results.
  const ripple = verifiedEntry({
    id: "v0.1.0.0-NozySlay", name: "v0.1.0.0-NozySlay", version: "0.1.0.0-NozySlay",
    file: "custom/nozyslay/AE64-Pro-v0.1.0.0-NozySlay.bin", appVersion: "0.1.0.0",
    kind: "custom", experimental: true, factoryIdentity: true, specialized: true,
    sha256: "88e090267caeee78a618fbf7867b81b8e9410a5e22c3596bb1758f7a47715bbf",
    description: "Experimental L20 ripple fix for issue #49. Based on factory v0.1.0.0 with no other feature changes. Verified in emulation only.",
    changelog: [
      "Main L20 supports 12 simultaneous ripples. At capacity, extra presses leave existing waves running.",
      "The keyboard still reports 0.1.0.0. Select RGB Settings → Main → L20 and check the physical LEDs.",
      "Factory features only. No XInput, custom Fn lighting or Esc + Space Safe Mode. Export your profiles before switching.",
    ],
  });
  const original = fs.readFileSync(path.join(directory, stockBaseline.file));
  const patched = fs.readFileSync(path.join(directory, ripple.file));
  if (original.length !== patched.length || !original.subarray(0, 16).equals(patched.subarray(0, 16)) ||
      !original.subarray(20, 0xaf52).equals(patched.subarray(20, 0xaf52)) ||
      !original.subarray(0xb1bc).equals(patched.subarray(0xb1bc)))
    throw new Error("NozySlay differs from factory outside L20 and the checksum.");
  firmwares.push(ripple);
  firmwares.push(verifiedEntry({
    id: "v0.1.0.0-NzySL-Max", name: "v0.1.0.0-NzySL-Max", version: "0.1.0.0-NzySL-Max",
    file: "AE64-Pro-v0.1.0.0-NzySL-Max.bin", appVersion: "0.1.0.0",
    kind: "custom", experimental: true, nsLed: true, nsLedMax: true, specialized: true,
    sha256: "c74ef46cb08000038b53ec9791c6913dc487096cfa733fa4d0d1efacb613ca5e",
    description: "Experimental NS-LED upgrade with ten 10-row effects, including overlapping diamond ripples. Enable Per LED RGB to choose an effect or edit static colors. New saves require Max to read them. Untested on hardware.",
    changelog: [
      "Adjust brightness on all 136 LEDs and speed on animations. Choose spectrum or your saved colors.",
      "Reads existing NS-LED colors. After saving, older NS-LED firmware falls back to normal lighting for that profile.",
      "Uses the same four LED storage slots and targets 60 updates per side per second."
    ],
  }));
  const scannerImages = [factoryReleases.find(e => e.appVersion === "0.1.3.0"), ...F.experimentalBuilds];
  for (const entry of scannerImages) {
    const key = entry.kind === "stock" ? entry.appVersion : entry.id.slice(1);
    const result = scannerComparison[key];
    if (result?.sha256 !== entry.sha256 || result.imageBytes !== entry.bytes ||
        ![result.idleScan, result.movingScan].every(n => Number.isSafeInteger(n) && n > 0))
      throw new Error("Scanner replay is stale for " + entry.name);
  }
  const catalog = { schema: 1, boardId: "0030000A", firmwareDirectory: "firmware/", firmwares, factoryReleases, performance, scannerComparison };
  fs.writeFileSync(path.join(directory, "catalog.json"), JSON.stringify(catalog, null, 2) + "\n");
  console.log(`Firmware catalog: ${firmwares.filter(e => !e.specialized).length} custom, 2 specialized and ${factoryReleases.length} factory images.`);
  return catalog;
}
if (require.main === module) generate();
module.exports = { generate };
