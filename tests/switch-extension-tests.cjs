"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const {switchCatalogEntries, extendedSwitchEntries, switchReferenceIndex, unsupportedSwitchEntries, switchBrandGroups, switchForBoard} = require("../js/app/switches.js");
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
assert.equal(kailh.filter(row => row.scope !== "converted").length, 9);
assert.equal(kailh.filter(row => row.scope === "converted").length, 4);
assert.ok(kailh.every(row => row.aliases.includes("KaiHua") && row.aliases.includes("凯华")));
assert.ok(!all.some(row => row.brand === "KaiHua"));
assert.equal(index.rows.filter(row => row.brand === "Kailh" && row.search.includes("kaihua")).length, 14);
const groupFor = switchBrandGroups(all);
assert.equal(groupFor("Souleels"), "other");
assert.equal(groupFor("AUSDOM"), "other");
assert.equal(groupFor("Wooting"), "Wooting");
assert.equal(groupFor("GravaStar"), "GravaStar");
assert.equal(groupFor("other"), "other");
const inspection = unsupportedSwitchEntries(ext.unsupported, all);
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
