"use strict";

// The VM and model tests don't have a browser DOM. Render their display output
// through the driver's reference resolver before checking the English wording.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { resolveLocaleReferences } = require("../js/app/i18n.js");
const xml = fs.readFileSync(path.join(__dirname, "../languages.xml"), "utf8");
const block = xml.match(/<language code="en"[^>]*>([\s\S]*?)<\/language>/)[1];
const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const catalog = Object.fromEntries([...block.matchAll(/<string key="([^"]+)">([^<]*)<\/string>/g)]
  .map(([, key, value]) => [key, value.replace(/&(amp|lt|gt|quot|apos);/g, (_, name) => entities[name])]));
function english(value) {
  if (Array.isArray(value)) return value.map(english);
  if (typeof value !== "string") return value;
  return resolveLocaleReferences(value, catalog, (key, ...args) =>
    catalog[key].replace(/\{(\d+)\}/g, (match, index) => args[index] ?? match));
}
function englishError(pattern) {
  return error => {
    assert.match(english(String(error)), pattern);
    return true;
  };
}
module.exports = { english, englishError };
