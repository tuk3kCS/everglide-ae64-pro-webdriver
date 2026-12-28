"use strict";
const { english } = require("../english.cjs");
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const root = path.resolve(__dirname, "../.."), nodes = [], painted = [];
const state = { dirty: { lightingBase: true, customLighting: new Set(), decorativeLighting: new Set() },
  liveLighting: true, hardware: {} };
const context = { window: {}, state, connected: () => true, isFnLightingTab: () => false,
  Date, keys: [{ id: 0 }], lightingMatrixIndex: () => 0, rgbToHex: () => "#123456",
  document: { querySelector: () => null, querySelectorAll: () => nodes } };
vm.createContext(context);
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
vm.runInContext(read("js/app/lighting-preview.js"), context);
vm.runInContext(read("js/app/live.js"), context);
for (const [target, count, speedless, reversible] of [
  ["main", 20, [1, 17], [2,3,4,5,6,7,9,10,11,12,15]],
  ["strip", 5, [1], [2,4,5]],
]) {
  const descriptions = new Set();
  for (let mode = 0; mode < count; mode++) {
    const detail = context.lightingPreset(target, mode);
    assert.ok(detail.description.length < 70 && !detail.description.includes("unconfirmed"));
    descriptions.add(detail.description);
    assert.equal(detail.speed, !speedless.includes(mode + 1));
    assert.equal(detail.direction, reversible.includes(mode + 1));
  }
  assert.equal(descriptions.size, count);
}
for (const file of ["js/app/lighting-preview.js", "js/app/lighting-preview.css", "js/app/pages.js", "styles.css"])
  assert.doesNotMatch(read(file), /data-effect-preview|ae64-effect-key|ae64-effect-dot|lighting-sheen|rainbow-slide/);
nodes.push({ dataset: { key: "0", stripLed: "0" }, style: { setProperty: (...args) => painted.push(args) }, querySelectorAll: () => [] });
const paint = () => { context.updateLiveKeyboard([{}]); context.updateLiveStrip([{}]); };
paint();
assert.equal(painted.length, 0);
assert.equal(english(context.lightingEffectPreviewLabel()), "Static color layout");
state.dirty.lightingBase = false;
state.liveLighting = false;
paint();
assert.equal(painted.length, 0);
state.liveLighting = true;
paint();
assert.deepEqual(painted, [["--key-color", "#123456"], ["--led-color", "#123456"]]);
state.dirty.customLighting.add(0);
state.dirty.decorativeLighting.add(0);
paint();
assert.equal(painted.length, 2);
console.log("PASS: 20 keyboard + 5 strip presets, control masks, no browser animations, hardware reads and draft isolation.");
