"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const {switchCatalogEntries, extendedSwitchEntries, switchReferenceIndex, unsupportedSwitchEntries, switchBrandGroups, switchForBoard, switchProfileScope, uniqueSwitchRows} = require("../js/app/switches.js");
const catalog = require("../assets/hall-effect-switches/catalog.json");
const ref = require("../assets/hall-effect-switches/compatibility.json");
const ext = require("../assets/hall-effect-switches/extensions.json");
const base = switchCatalogEntries(catalog);
const extension = extendedSwitchEntries(ext, base);
const exact = extension.filter(e => e.scope === "shared");
const models = extension.filter(e => e.origin.model);
const high = models.filter(e => e.scope === "high");
const estimates = models.filter(e => e.scope === "converted");
const ambiguous = models.filter(e => e.scope === "unsupported");
assert.equal(high.length, 117);
assert.deepEqual(estimates.map(e => e.axisV2Id), [17280]);
assert.deepEqual(ambiguous.map(e => e.axisV2Id), [22752,22768]);
const all = base.concat(extension);
assert.equal(exact.length, 191);
assert.equal(models.length, 120);
assert.equal(new Set(all.map(e => e.vendorId)).size, 393);
assert.equal(new Set(all.map(e => e.axisV2Id)).size, 393);
const index = switchReferenceIndex(ref, all);
assert.equal(index.rows.length, 422);
const kailh = all.filter(row => row.brand === "Kailh");
assert.equal(kailh.filter(row => row.scope !== "high").length, 11);
assert.equal(kailh.filter(row => row.scope === "high").length, 5);
assert.ok(kailh.every(row => row.aliases.includes("KaiHua") && row.aliases.includes("凯华")));
assert.ok(!all.some(row => row.brand === "KaiHua"));
assert.equal(index.rows.filter(row => row.brand === "Kailh" && row.search.includes("kaihua")).length, 17);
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
  ["Huano", [8976, 13520, 14448, 15584, 16176, 16400, 18560, 20592, 20688], [16401]],
  ["Preflow", [4784, 5056, 16048, 16064, 16080, 20720], []],
  ["Owlab", [5024, 12400, 16832], []],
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
// Independently reviewed equal-curve sets. An ID may disappear only when
// a higher-priority member of its own set is in the filtered results.
const detail = row => row.axisV2Id ?? row.id;
const records = [...base, ...exact, ...models, ...inspection];
const equivalent = [
  [4112,16624,16848], [4128,16448,16816], [4144,16480], [4224,4912,16640],
  [8208,16656,16896], [8224,16672], [12352,16704], [12400,5024,16832],
  [12432,5040,16960], [14656,16752], [14672,16720,20656], [19504,20640],
  [4640,20608], [4656,20624], [8576,5552], [14640,16912], [14752,16736],
  [15200,20208], [15584,20592], [17056,17040], [20064,5072,16784], [20080,16800],
  [20224,4880], [4800,16928], [4848,16944], [4896,4129], [4928,8209],
  [4944,8369], [5616,16976,4673], [16464,20672],
];
const grouped = ext.duplicateGroups.flat();
assert.equal(new Set(grouped).size, grouped.length);
assert.ok(grouped.every(id => records.some(r => detail(r) === id)));
for (let mask = 0; mask < 32; mask++) {
  const rows = [base, exact, high, estimates, [...ambiguous, ...inspection]].flatMap((list,i) =>
    mask & (1 << i) ? [...list].sort((a,b) => detail(a)-detail(b)) : []);
  const expected = new Set(rows.map(detail));
  for (const ids of equivalent) {
    for (const id of ids.filter(id => expected.has(id)).slice(1)) expected.delete(id);
  }
  const visible = uniqueSwitchRows(rows.reverse(), ext.duplicateGroups);
  assert.deepEqual(new Set(visible.map(detail)), expected);
  assert.equal(visible.length, expected.size);
}
assert.equal(uniqueSwitchRows(records, ext.duplicateGroups).length, 383);
assert.equal(uniqueSwitchRows(base.concat(exact), ext.duplicateGroups).length, 273);
assert.equal(uniqueSwitchRows(base.concat(exact, high), ext.duplicateGroups).length, 355);
const owlab = records.filter(row => row.brand === "Owlab");
const assigned = owlab.find(row => detail(row) === 16832);
assert.deepEqual(uniqueSwitchRows(owlab, ext.duplicateGroups, assigned).map(detail), [16832]);
for (const field of ["axisRangeMax","axisCoefficient"]) {
  const changed = { ...assigned, [field]: assigned[field]+1 };
  assert.deepEqual(uniqueSwitchRows(owlab, ext.duplicateGroups, changed).map(detail), [12400]);
  assert.deepEqual(uniqueSwitchRows([...owlab.slice(0,2),changed], ext.duplicateGroups).map(detail), [12400,16832]);
}
// Donor selection can change travel and coefficient. Never collapse a distinct
// curve, convert a real assignment, or prefer a read-only listing over it.
for (const usb of Object.keys(ext.sources).filter(usb => ext.sources[usb].model)) {
  const candidates = [...base, ...exact, ...models.map(r => switchForBoard(r,usb)).filter(Boolean), ...inspection];
  const result = uniqueSwitchRows(candidates, ext.duplicateGroups);
  for (const row of candidates.filter(r => !result.includes(r))) {
    const group = ext.duplicateGroups.find(ids => ids.includes(detail(row)));
    assert.ok(result.some(other => group.includes(detail(other)) &&
      (other.axisRangeMax ?? other.travelUm) === (row.axisRangeMax ?? row.travelUm) &&
      (other.axisCoefficient ?? other.coefficient) === (row.axisCoefficient ?? row.coefficient) &&
      (other.scope !== "unsupported" || row.scope === "unsupported")));
  }
}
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
// Brand evidence is independent of the calibration confidence of the donor board.
const labels = require("../assets/hall-effect-switches/switch-labels.json");
const reviewed = {
  High: [4784, 4848, 4912, 4928, 4944, 5024, 5056, 5440, 5568, 5584, 16048, 16064, 16080,
    16128, 16832, 16944, 18688, 18704, 20112, 20560, 20576, 20608, 20624, 20640, 20656, 20672, 20720, 22800],
  Medium: [4736, 4896, 5696, 8976, 16096, 16544, 16912, 17024, 17072, 18832, 20096, 20240,
    20496, 20512, 20528, 20544, 22736, 22784, 39360],
};
const withoutPhoto = new Set([4736, 16096, 16544, 20112, 20240, 39360]);
for (const [confidence, ids] of Object.entries(reviewed)) {
  for (const id of ids) {
    const row = get(id), reference = index.rows.find(r => r.id === id);
    assert.equal(labels[id].review.confidence, confidence);
    assert.equal(row.scope, "high");
    assert.notEqual(row.brand, "other");
    assert.deepEqual([reference.title, reference.brand, reference.image],
      [labels[id].name, labels[id].brand, row.image]);
    assert.equal(Boolean(row.image), !withoutPhoto.has(id), "Artwork for #" + id);
  }
}
for (const id of [4976, 5008, 5280, 16112, 16144, 16160, 16192, 16208, 16240, 16416, 16992, 17040,
  17264, 17280, 18576, 18912, 18928, 20128, 20272, 22752, 22768, 22848, 22864, 22880]) {
  assert.equal(index.rows.find(row => row.id === id).brand, "other", "Unresolved #" + id);
}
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
  [18704, "Magnetic Silent Aurora", "Kailh", "Silent Aurora"],
  [18688, "Custom Magnetic Blue-white", "Keydous", "Blue Porcelain"],
  [20112, "Wuji V3", "EWEADN", "Infinity V3"],
  [17072, "Starlight HE", "EWEADN", "星光轴"],
  [20512, "POLARIS2 Silent", "HANSUNG", "Polaris 2 Silent"],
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
assert.equal(get(22784).scope, "high");
for (const [vendor,id,alternate] of [[854,13665,13664],[855,13681,13680]]) {
  assert.equal(native.get(vendor),id);
  assert.deepEqual(triple(get(id)),[id,3200,25728]);
  assert.equal(get(alternate),undefined);
  assert.equal(inspection.find(row => row.id === alternate).relatedId,id);
  for (const usb of Object.keys(ext.sources))
    assert.equal(switchForBoard(get(id),usb),get(id));
}
for (const row of high) {
  assert.deepEqual(triple(row).slice(1),row.inputCurve);
  for (const usb of ["1ca6:4507","1ca6:4520"]) {
    const source = switchForBoard(row,usb);
    assert.equal(source.scope,"high");
    assert.deepEqual(triple(source),triple(row));
  }
}
const classify = (matched,shared,travel=3450) => switchProfileScope({
  ...get(4736), axisRangeMax:travel, origin:{matched,shared}
});
assert.equal(classify(29,30),"high");
assert.equal(classify(38,40),"high");
assert.equal(classify(28,29),"unsupported");
assert.equal(classify(37,40),"unsupported");
assert.equal(classify(30,30),"shared");
assert.equal(classify(74,76,3449),"converted");
assert.equal(switchForBoard(get(4736),"1ca6:030f").scope, "converted");
assert.equal(switchForBoard(get(4736),"1ca6:0311").scope, "unsupported");
assert.equal(switchForBoard(get(5696),"1ca6:5701").scope, "high");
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
for (const e of models) for (const b of e.boards) {
  const variant = switchForBoard(e, b.usb);
  const changed = variant.axisRangeMax !== e.inputCurve[0] || variant.axisCoefficient !== e.inputCurve[1];
  assert.equal(variant.scope === "converted", changed);
  if (variant.scope !== "unsupported") choices.add(JSON.stringify(triple(variant)));
}
assert.equal(choices.size, 395);
if (process.argv.includes("--json")) console.log(JSON.stringify([...choices].map(JSON.parse)));
else console.log("PASS switch origin checks, 191 imports, 117 high-confidence imports, 1 estimate, 31 unverified, negative tests and model selection.");
