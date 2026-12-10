"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const nodes = new Map(), downloads = [], requests = [];
const node = (selector) => {
  if (!nodes.has(selector)) nodes.set(selector, {
    handlers: {}, textContent: "", innerHTML: "",
    addEventListener(event, handler) { this.handlers[event] = handler; },
  });
  return nodes.get(selector);
};
const base = 0x80020000;
const imageEnd = base + 148944;
let onPage = () => {};
const transport = {
  connected: true,
  async raw(request, { beforeSend, matcher }) {
    beforeSend();
    requests.push(request);
    const reply = new Uint8Array(64);
    reply.set(request.slice(0, 8));
    const view = new DataView(reply.buffer);
    assert.equal(matcher(reply.subarray(0, 63)), false);
    reply[3] ^= 1;
    assert.equal(matcher(reply), false);
    reply[3] ^= 1;
    assert.equal(matcher(reply), true);
    if (request[9] === 0) {
      reply[9] = 16;
      [base, 4096, 64, imageEnd].forEach((value, i) => view.setUint32(10 + i * 4, value, true));
    } else {
      const page = request[10];
      reply[9] = 13;
      reply[10] = page;
      view.setUint32(11, 0xf154670a, true);
      if (page === 36) {
        view.setUint32(15, 3, true);
        view.setUint32(19, 1, true);
      }
      onPage(page, reply);
    }
    return reply;
  },
};
const state = { page: "diagnostics", transport, hardware: { info: {} } };
const context = vm.createContext({
  state, connected: () => Boolean(state.transport?.connected), toolOperationBusy: () => false,
  document: { querySelector: node }, downloadJson: (file, report) => downloads.push({ file, report }),
});
const run = (code) => vm.runInContext(code, context);
run(fs.readFileSync(path.join(__dirname, "../../js/app/flash-inventory.js"), "utf8"));

async function main() {
  const start = node("#flashInventoryStart"), stop = node("#flashInventoryStop");
  const save = node("#flashInventoryExport"), status = node("#flashInventoryStatus");
  run("bindFlashInventory()");
  for (const firmware of [undefined, "0.12.0.0", "0.13.0.0"]) {
    state.hardware.info.customFirmware = firmware;
    run("updateFlashInventoryPanel()");
    assert.equal(start.disabled, true);
    await start.handlers.click();
  }
  assert.equal(requests.length, 0);
  state.hardware.info.customFirmware = "0.12.0.1";
  run("updateFlashInventoryPanel()");
  assert.equal(start.disabled, false);
  await start.handlers.click();
  assert.equal(requests.length, 65);
  assert.deepEqual(requests.slice(1).map((request) => request[10]), Array.from({ length: 64 }, (_, i) => i));
  assert.match(status.textContent, /64 pages checked/);
  assert.match(node("#flashInventoryResults").innerHTML, /0x800445D0/);
  save.handlers.click();
  let report = downloads.at(-1).report;
  assert.equal(report.complete, true);
  assert.equal(report.pages.reduce((sum, page) => sum + page.tailBytes, 0), 262144 - 148944);
  assert.equal(report.pages[36].tailBytes, 4096 - (148944 % 4096));
  assert.equal(report.pages[36].nonblankTailBytes, 1);
  onPage = (page) => { if (page === 2) stop.handlers.click(); };
  await start.handlers.click();
  assert.match(status.textContent, /stopped/);
  save.handlers.click();
  report = downloads.at(-1).report;
  assert.equal(report.complete, false);
  assert.equal(report.pages.length, 2);
  onPage = (page, reply) => { if (page === 1) reply[9] = 12; };
  await start.handlers.click();
  assert.match(status.textContent, /unexpected flash report/);
  assert.equal(run("flashInventoryView.report.pages.length"), 1);
  onPage = (page) => { if (page === 1) state.transport = null; };
  await start.handlers.click();
  assert.equal(save.disabled, true);
  assert.equal(run("flashInventoryView.report.pages.length"), 1);
  assert.match(run("flashInventoryView.report.status"), /connection change/);
  console.log("PASS: stock and custom gating, complete scan, partial export, cancellation, malformed packets and disconnect.");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
