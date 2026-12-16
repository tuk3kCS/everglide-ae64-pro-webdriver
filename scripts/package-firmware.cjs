"use strict";
const fs = require("node:fs"), path = require("node:path");
const crypto = require("node:crypto");
const { experimentalBuilds, inspectContainer } = require("../js/firmware/flasher.js");
const sourceKit = Object.freeze({
  file: "custom/AE64-Pro-v0.1.0.0-NzySL-Max-source.zip",
  sha256: "322ce466868948795509195ec0df3f1db18456307a49659108b93feecf3aa545",
});
const { generate } = require("./build-firmware-catalog.cjs");
function packageFirmware(destination) {
  const root = path.resolve(__dirname, ".."), catalog = generate(), target = path.resolve(destination, "firmware");
  fs.mkdirSync(target, { recursive: true });fs.copyFileSync(path.join(root, "firmware/catalog.json"), path.join(target, "catalog.json"));
  const images = [...catalog.firmwares, ...catalog.factoryReleases, ...experimentalBuilds];
  for (const entry of [...images, sourceKit]) {
    const source = path.resolve(root, "firmware", entry.file), output = path.resolve(target, entry.file);
    if (!source.startsWith(path.join(root, "firmware") + path.sep) || !output.startsWith(target + path.sep)) throw new Error("Firmware path escapes its directory.");
    const bytes = fs.readFileSync(source);
    if (crypto.createHash("sha256").update(bytes).digest("hex") !== entry.sha256)
      throw new Error("Package digest mismatch for " + entry.file);
    if (entry !== sourceKit && inspectContainer(bytes).bytes !== entry.bytes)
      throw new Error("Package size mismatch for " + entry.file);
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, bytes);
  }
  return images.length;
}
if (require.main === module) console.log(`Packaged ${packageFirmware(process.argv[2] || "_site")} firmware images.`);
module.exports = { packageFirmware, sourceKit };
