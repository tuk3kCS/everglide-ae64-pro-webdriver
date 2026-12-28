"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const {switchCatalogEntries, extendedSwitchEntries, switchReferenceIndex, unsupportedSwitchEntries, switchBrandGroups, switchForBoard, uniqueSwitchRows} = require("../js/app/switches.js");
const catalog = require("../assets/hall-effect-switches/catalog.json");
const ref = require("../assets/hall-effect-switches/compatibility.json");
const ext = require("../assets/hall-effect-switches/extensions.json");
const base = switchCatalogEntries(catalog);
const extension = extendedSwitchEntries(ext, base);
const exact = extension.filter(e => e.scope === "shared");
const models = extension.filter(e => e.scope === "converted");
const all = base.concat(extension);
assert.equal(exact.length, 191);
assert.equal(models.length, 120);
assert.equal(new Set(all.map(e => e.vendorId)).size, 393);
assert.equal(new Set(all.map(e => e.axisV2Id)).size, 393);
const index = switchReferenceIndex(ref, all);
assert.equal(index.rows.length, 422);
const kailh = all.filter(row => row.brand === "Kailh");
assert.equal(kailh.filter(row => row.scope !== "converted").length, 11);
assert.equal(kailh.filter(row => row.scope === "converted").length, 4);
assert.ok(kailh.every(row => row.aliases.includes("KaiHua") && row.aliases.includes("凯华")));
assert.ok(!all.some(row => row.brand === "KaiHua"));
assert.equal(index.rows.filter(row => row.brand === "Kailh" && row.search.includes("kaihua")).length, 16);
const groupFor = switchBrandGroups(all);
assert.equal(groupFor("Souleels"), "other");
assert.equal(groupFor("AUSDOM"), "other");
assert.equal(groupFor("Wooting"), "Wooting");
assert.equal(groupFor("GravaStar"), "GravaStar");
assert.equal(groupFor("other"), "other");
const ur = all.filter(row => row.brand === "UR Studio");
assert.equal(groupFor("UR Studio"), "UR Studio");
assert.deepEqual(ur.map(row => row.axisV2Id).sort((a,b) => a-b), [5040, 12432, 13808, 15088, 16768, 16960]);
assert.ok(ur.find(row => row.axisV2Id === 12432).aliases.includes("UR Ice Magnetic"));
assert.ok(all.filter(row => row.name.startsWith("Uranus")).every(row => row.brand === "TTC"));
assert.equal(index.rows.filter(row => row.brand === "UR Studio" && row.search.includes("ur studio")).length, 7);
const inspection = unsupportedSwitchEntries(ext.unsupported, all);
assert.deepEqual(inspection.filter(row => row.brand === "UR Studio").map(row => row.id), [13809]);
for (const [brand, ids, readOnly] of [
  ["UGAMING", [12304, 13504], []],
  ["Haimu", [4768, 13216, 15488, 20144], []],
  ["Hejin", [15984, 16000, 20288], []],
  ["OKT", [12704, 12720, 20752], []],
  ["Huano", [13520, 14448, 15584, 16176, 16400, 18560, 20592, 20688], [16401]],
  ["Outemu", [4800, 4880, 12736, 14432, 15024, 16928, 20224, 22816], []],
]) {
  assert.equal(groupFor(brand), brand);
  assert.deepEqual(all.filter(row => row.brand === brand).map(row => row.axisV2Id).sort((a,b) => a-b), ids);
  assert.deepEqual(inspection.filter(row => row.brand === brand).map(row => row.id), readOnly);
  assert.deepEqual(new Set(index.rows.filter(row => row.brand === brand).map(row => row.id)), new Set([...ids, ...readOnly]));
}
assert.equal(index.rows.filter(row => row.search.includes("otemu") && row.search.includes("高特")).length, 8);
for (const id of [14864, 13552, 13568, 14080]) {
  const brand = id === 14864 ? "TTC" : "Unionwell / Greetech";
  assert.equal(groupFor(all.find(row => row.axisV2Id === id).brand), brand);
  assert.equal(index.rows.find(row => row.id === id).brand, brand);
}
const raesha = all.find(row => row.axisV2Id === 15456);
assert.equal(raesha.name, "Raesha RX-0183 Magnetic");
assert.equal(raesha.brand, "Raesha");
assert.equal(raesha.scope, "shared");
assert.deepEqual([raesha.axisRangeMax, raesha.axisCoefficient], [4000, 18432]);
const rxReference = index.rows.find(row => row.id === 15456);
assert.equal(raesha.image, "assets/hall-effect-switches/images/profile-15456.png");
assert.equal(rxReference.image, raesha.image);
for (const alias of ["raesha", "rx-0183 magnetic", "rx-183", "瑞翼鲨", "rx-0183磁轴"])
  assert.ok(rxReference.search.includes(alias));
assert.equal(inspection.length, 29);
assert.equal(inspection.filter(e => e.relatedId).length, 28);
assert.deepEqual(new Set(inspection.map(e => e.id)),
  new Set(ref.profiles.filter(r => !all.some(e => e.axisV2Id === r.id)).map(r => r.id)));
for (const item of inspection) {
  assert.ok(!("axisV2Id" in item));
  const src = ref.profiles.find(r => r.id === item.id);
  assert.equal(item.travelUm, src.travelUm);
  assert.equal(item.flux, src.flux);
  assert.deepEqual(item.boards.map(board => board.usb), ref.groups[src.support]);
}
assert.throws(() => unsupportedSwitchEntries([...ext.unsupported, ext.unsupported[0]], all));
assert.throws(() => unsupportedSwitchEntries([{...ext.unsupported[0], id:4112}], all));
// Resolve duplicates by the original XSYD pair, even if branding was overridden.
const detail = row => row.axisV2Id ?? row.id;
const byDetail = new Map(ref.profiles.map(r => [r.id, r]));
const records = [...base, ...exact, ...models, ...inspection];
for (let mask = 0; mask < 16; mask++) {
  const rows = [base, exact, models, inspection].flatMap((list,i) =>
    mask & (1 << i) ? [...list].sort((a,b) => detail(a)-detail(b)) : []);
  const expected = new Map();
  for (const r of rows) {
    const {brand, name} = byDetail.get(detail(r));
    const key = JSON.stringify([brand, name]);
    if (!expected.has(key)) expected.set(key, detail(r));
  }
  const visible = uniqueSwitchRows(rows.reverse(), ext.duplicateGroups);
  assert.deepEqual(new Set(visible.map(detail)), new Set(expected.values()));
  assert.equal(visible.length, expected.size);
}
assert.equal(uniqueSwitchRows(records, ext.duplicateGroups).length, 380);
assert.equal(uniqueSwitchRows(base.concat(exact), ext.duplicateGroups).length, 266);
assert.equal(records.length, 422);
const triple = e => [e.axisV2Id, e.axisRangeMax, e.axisCoefficient];
const direct = exact.map(triple).sort((a,b) => a[0]-b[0]);
assert.equal(createHash("sha256").update(JSON.stringify(direct)).digest("hex"),
  "b680856a4d7266b56d85b57751160690fd562eecbe365e946e1b04a124591877");
// Cross-check every origin against the frozen native membership. Never chain imports.
const byUSB = new Map(ref.keyboards.map(k => [k.usb, new Map()]));
for (const row of ref.profiles) for (const usb of ref.groups[row.support]) {
  const byVendor = byUSB.get(usb);
  assert.ok(!byVendor.has(row.vendor));
  byVendor.set(row.vendor, row.id);
}
const native = byUSB.get("1ca6:300a");
assert.equal(native.size, 76);
for (const entry of extension) {
  assert.match(entry.name, /[a-z0-9]/i);
  assert.doesNotMatch(entry.name, /[\u4e00-\u9fff]/);
  if (entry.image) assert.ok(fs.statSync(path.join(__dirname,"..",entry.image)).size > 0);
  for (const board of entry.boards) {
    const donor = byUSB.get(board.usb);
    assert.equal(donor.get(entry.vendorId), entry.axisV2Id);
    const shared = [...native.keys()].filter(key => donor.has(key));
    assert.ok(shared.length);
    assert.equal(shared.length, board.shared);
    assert.equal(shared.filter(key => donor.get(key) === native.get(key)).length, board.matched);
    assert.equal(board.matched < board.shared, !!entry.origin.model);
  }
}
const get = id => all.find(row => row.axisV2Id === id);
for (const [id, coefficient] of [[14400, 15584], [14384, 13696]]) {
  const row = get(id);
  assert.equal(row.brand, "Wooting");
  assert.equal(row.scope, "shared");
  assert.deepEqual(triple(row), [id, 4000, coefficient]);
  assert.ok(row.image.includes("/profile-" + id + "."));
  const refRow = index.rows.find(item => item.id === id);
  assert.equal(refRow.brand, "Wooting");
  assert.ok(refRow.search.includes("lekker tikken"));
}
// Research labels apply to individual profiles. Alternate calibrations remain distinct.
for (const [id, name, brand, old] of [
  [12448, "Jinyun Device Koi HE", "Jinyun Device", "Koi"],
  [12560, "LEOBOG Meteor Magnetic", "LEOBOG", "LEOBOG/AULA Xingyi"],
  [14720, "TTC Sagittarius Magnetic", "TTC", "AUSDOM"],
  [14560, "Unionwell Polar Dawn Light", "Unionwell / Greetech", "Dawn"],
  [13232, "GravaStar UFO Magnetic (Planet)", "GravaStar", "Planet"],
]) {
  assert.equal(get(id).name, name);
  assert.equal(get(id).brand, brand);
  assert.ok(index.rows.find(row => row.id === id).search.includes(old.toLowerCase()));
}
for (const [first, second, name] of [
  [12512, 13360, "LEOBOG Pink King Magnetic"],
  [15248, 15312, "EWEADN Hurricane Magnetic"],
]) {
  assert.equal(get(first).name, name);
  assert.equal(get(second).name, name);
  assert.notEqual(get(first).axisRangeMax, get(second).axisRangeMax);
}
assert.equal(get(14560).axisRangeMax, 3400);
assert.equal(get(20480).name, "3D Magnetic"); // Low confidence, retain original.
assert.equal(get(5536).brand, "Wooting");
assert.equal(get(5072).brand, "GravaStar");
for (const id of [16784,16800,20064,20080]) {
  assert.equal(get(id).brand, "GravaStar");
  assert.ok(get(id).aliases.includes("ZLXQ"));
  assert.equal(index.rows.find(row => row.id === id).brand, "GravaStar");
}
assert.equal(get(39328).brand, "GATERON");
assert.ok(get(18560).boards.some(b => b.usb === "1ca6:3009"));
assert.equal(get(17264), undefined);
assert.equal(get(4113), undefined);
assert.equal(get(22784).scope, "converted");
assert.ok(!exact.some(e => e.boards.some(board => board.usb === "1ca6:4507")));
assert.equal(get(17280).origin.model.validation, null);
assert.deepEqual(triple(get(17280)), [17280,3720,14336]);
assert.deepEqual(triple(get(4736)), [4736,3450,14592]);
assert.deepEqual(triple(switchForBoard(get(4736),"1ca6:030f")), [4736,3200,20926]);
assert.equal(switchForBoard(get(4736),"1ca6:300a"), null);
assert.equal(get(4736).origin.model.validation.rmsUm, 11.09);
for(const patch of [
  {axisV2Id:4112},{axisRangeMax:5001},{axisCoefficient:4095},{sources:[]},
  {sources:["1ca6:300a"]},{sources:["1ca6:4507"]},{vendor:catalog.switches[0].vendor}
]) assert.throws(()=>extendedSwitchEntries({...ext,switches:[{...ext.switches[0],...patch}]},base));
// Exercise the exact values the browser stages, including nondefault sources.
const choices = new Set([...base,...exact].map(e => JSON.stringify(triple(e))));
for (const e of models) for (const b of e.boards)
  choices.add(JSON.stringify(triple(switchForBoard(e, b.usb))));
assert.equal(choices.size, 397);
if (process.argv.includes("--json")) console.log(JSON.stringify([...choices].map(JSON.parse)));
else console.log("PASS switch origin checks, 191 direct profiles, 120 conversions, negative tests and model selection.");
