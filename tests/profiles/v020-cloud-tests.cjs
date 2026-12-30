"use strict";

const { englishError } = require("../english.cjs");
// Exercise the production cloud schema without a database, network, or generated files.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const vm = require("node:vm");

const worker = path.resolve(__dirname, "../../cloud-worker");
const read = name => fs.readFileSync(path.resolve(worker, name), "utf8");
const url = name => pathToFileURL(path.resolve(worker, name)).href;
const moduleUrl = source => "data:text/javascript;base64," + Buffer.from(source).toString("base64");

async function loadWorker() {
  // Capture prepare.js's parser in memory. Resolve its relative imports against
  // the worker folder so the fixture and the schema share the same parser.
  let generated;
  vm.runInNewContext(read("prepare.js").replace(/^import .*from "node:fs";/m, ""), {
    readFileSync: read,
    writeFileSync(name, body) {
      assert.equal(name, "generated.js");
      generated = body;
    },
  }, {filename: "prepare.js"});
  const parser = moduleUrl(generated.replace(/^import "(\.\.\/[^"]+)";/gm, (_, file) => 'import "' + url(file) + '";'));
  const load = name => import(moduleUrl(read(name)
    .replace("./generated.js", parser)
    .replaceAll("import.meta.url", JSON.stringify(url(name)))));
  return { ...(await load("fixture.js")), ...(await load("schema.js")) };
}

(async () => {
  const {fixture, validate} = await loadWorker();
  const full = fixture(2);
  function custom(version, baseVersion = "0.1.3.0") {
    const b = structuredClone(full);
    b.firmware = {family: "custom", version, baseVersion};
    b.sourceLabel = "Custom v" + version;
    return b;
  }
  function reject(b, change) {
    const copy = structuredClone(b);
    change(copy);
    assert.throws(() => validate(copy), /Invalid or incomplete profile/, b.firmware.version);
  }
  const v020 = ["0.20.0.0", "0.20.0.1", "0.20.1.0", "0.20.1.1"];
  for (const version of ["0.19.1.0", "0.19.4.0", "0.19.4.1", "0.19.5.0", ...v020]) {
    const profile = custom(version);
    assert.deepEqual(validate(profile), profile);
    reject(profile, b => { b.firmware.baseVersion = "0.1.0.0"; });
    for (const field of ["perLedRgb", "fnLighting", "gamepad", "mainRgb"])
      reject(profile, b => { delete b.custom[field]; });
    reject(profile, b => { delete b.custom.perLedRgb.fps; });
  }
  function triples(version, count) {
    const profile = custom(version);
    profile.native.advanced = [];
    for (let group = 0; group < count; group++) {
      for (const {order, mode} of globalThis.AE64Protocol.socdTripleRows(group % 4)) {
        const [id, ...members] = order.map(n => group * 3 + n);
        const keycodes = order.map(n => 4 + group * 3 + n);
        profile.native.advanced.push({id, mode:10, members, keycodes, socdMode:mode, extra:25});
      }
    }
    return profile;
  }
  for (const version of v020) {
    for (const n of [1, 4, 5, 21]) {
      const profile = triples(version, n);
      assert.deepEqual(validate(profile), profile);
    }
  }
  for (const version of ["0.20.0.2", "0.20.1.2", "0.20.2.0"])
    assert.throws(() => validate(triples(version, 5)), /Invalid or incomplete profile/);
  const maximum = triples("0.20.0.0", 21);
  for (const corrupt of [
    rows => rows.pop(),
    rows => { rows[62].id = 61; },
    rows => { rows[62].members[0] = rows[62].members[1]; },
    rows => { rows[62].members[0] = 0; },
    rows => { rows[62].keycodes[1]++; },
    rows => { rows[62].socdMode = 4; },
    rows => { rows[62].socdMode = 3; },
  ]) {
    const copy = structuredClone(maximum);
    corrupt(copy.native.advanced);
    assert.throws(() => validate(copy), englishError(/profile/i));
  }
  const older = triples("0.19.5.0", 4);
  assert.deepEqual(validate(older), older);
  assert.throws(() => validate(triples("0.19.5.0", 5)), /Invalid or incomplete profile/);
  // The earliest rates were optional. v0.18 has only shared Main and Per LED.
  const original = custom("0.19.0.0");
  delete original.custom.perLedRgb.fps;
  assert.deepEqual(validate(original), original);
  const native = custom("0.18.0.0");
  native.sharedMain = native.custom.mainRgb;
  native.custom = {perLedRgb: native.custom.perLedRgb};
  delete native.custom.perLedRgb.fps;
  assert.deepEqual(validate(native), native);
  reject(native, b => { delete b.custom.perLedRgb; });

  const legacy = custom("0.17.5.2", "0.1.0.0");
  delete legacy.custom.perLedRgb;
  assert.deepEqual(validate(legacy), legacy);
  for (const version of ["0.1.0.0", "0.1.3.0"]) {
    const stock = structuredClone(native);
    stock.firmware = {family: "factory", version, baseVersion: version};
    stock.sourceLabel = "Factory v" + version;
    stock.custom = {};
    assert.deepEqual(validate(stock), stock);
    reject(stock, b => { b.custom.gamepad = full.custom.gamepad; });
    reject(stock, b => { b.firmware.baseVersion = "0.0.0.0"; });
  }
  console.log("PASS cloud profile validation for v0.20, older custom builds and both factory versions");
})().catch(error => { console.error(error.message); process.exitCode = 1; });
