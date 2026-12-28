"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { switchReferenceIndex, switchCatalogEntries } = require("../js/app/switches.js");
const catalog = require("../assets/hall-effect-switches/catalog.json");
const data = require("../assets/hall-effect-switches/compatibility.json");
const local = switchCatalogEntries(catalog);
const index = switchReferenceIndex(data, local);
const rows = id => index.rows.filter(row => row.group.usb.includes(id));
assert.equal(rows("1ca6:300a").length, 76);
assert.equal(local.length, 82);
assert.equal(index.rows.length, data.profiles.length);
assert.equal(local.find(row => row.axisV2Id === 12352).name, "WS Babao L");
for (const name of ["Su64 Ultra", "Su66 Max", "AE64 Pro"])
  assert.ok(index.keyboards.some(([, label]) => label.startsWith(name + " · ")));
for (const [id, name] of [["1ca6:3001", "035轴"], ["1ca6:3009", "哪吒轴"]]) {
  const extra = rows(id).find(row => row.name === name);
  assert.ok(extra, name);
  assert.ok(!local.some(row => row.axisV2Id === extra.id));
}
for (const row of index.rows) {
  assert.ok(!("axisV2Id" in row || "axisCoefficient" in row || "axisRangeMax" in row));
  if (row.image) assert.ok(fs.existsSync(path.join(__dirname, "..", row.image)));
}
const jade = index.rows.filter(row => row.name === "磁玉轴");
assert.ok(jade.some(row => row.id === 4112 && row.travelUm === 3430));
assert.ok(jade.some(row => row.id === 4113 && row.travelUm === 3300));
assert.deepEqual(local.filter(s => !rows("1ca6:300a").some(row => row.id === s.axisV2Id))
  .map(s => s.axisV2Id).sort((a, b) => a - b), [12336, 12352, 14240, 14256, 14656, 14672]);
for (const pair of [[5616, 16976], [4848, 16944]]) {
  const matches = index.rows.filter(row => pair.includes(row.id));
  assert.equal(matches.length, 2);
  assert.equal(matches[0].name, matches[1].name);
}
for (const keyboard of data.keyboards) {
  assert.ok(rows(keyboard.usb).length);
  if (keyboard.alias) {
    assert.ok(!keyboard.name && keyboard.aliasSource.startsWith("https://letmedrive.cn/"));
    assert.ok(index.keyboards.find(([id]) => id === keyboard.usb)[1].startsWith("≈ "));
  }
}
const first = data.profiles[0];
for (const patch of [
  { schema: 42 }, { profiles: [first, first] }, { groups: [["1ca6:ffff"]] },
  { profiles: [{ ...first, image: "../a.png" }] }, { profiles: [{ ...first, support: 99999 }] },
  { profiles: [{ ...data.profiles.find(record => record.local), travelUm: 1 }] },
]) assert.throws(() => switchReferenceIndex({ ...data, ...patch }, local));
assert.deepEqual(local, switchCatalogEntries(catalog));
console.log("PASS read-only XSYD index, product listings, calibration variants and assignment isolation.");
