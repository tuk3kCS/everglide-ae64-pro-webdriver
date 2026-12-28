"use strict";

const { english, englishError } = require("../english.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const AE64Firmware = require("../../js/firmware/flasher.js");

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
const readbackImageEnd = base + 149072;
const readbackBytes = Buffer.alloc(224 * 4096);
for (let i = 0; i < readbackBytes.length; i++) readbackBytes[i] = (i ^ (i >>> 8) ^ (i >>> 15)) & 255;
const lowReadbackBytes = Buffer.alloc(32 * 4096, 0xff);
for (let i = 0x3000; i < 0xaa00; i++) lowReadbackBytes[i] = (i ^ (i >>> 8)) & 255;
lowReadbackBytes.set([2, 0, 0xf9, 0xfc], 0x400);
lowReadbackBytes.set([0xbf, 1, 144, 0], 0x1000);
lowReadbackBytes[0x100b] = 1;
lowReadbackBytes[lowReadbackBytes.length - 1] = 0x62;
const countNonblank = (data) => data.reduce((count, byte) => count + (byte !== 255), 0);
let onPage = () => {};
let onBlock = () => {};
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
      const geometry = request[2] >= 4 ? [0x80000000, 4096, 32, 0] :
        request[2] === 3 ? [base, 4096, 224, readbackImageEnd] :
        request[2] === 2 ? [base, 4096, 224, base + 148968] : [base, 4096, 64, imageEnd];
      geometry.forEach((value, i) => view.setUint32(10 + i * 4, value, true));
    } else if (request[9] === 1) {
      const page = request[10];
      reply[9] = 13;
      reply[10] = page;
      view.setUint32(11, 0xf154670a, true);
      if (request[2] === 4) {
        reply[9] = 14;
        reply[23] = page === 0 ? 1 : page === 1 ? 2 : page === 31 ? 4 : 0;
        if (reply[23]) view.setUint32(15, 16, true);
      } else if (request[2] === 5) {
        const bytes = lowReadbackBytes.subarray(page * 4096, (page + 1) * 4096);
        reply[9] = 14;
        reply[23] = page === 0 ? 1 : page === 1 ? 2 : 0;
        view.setUint32(11, AE64Firmware.crc32(bytes), true);
        view.setUint32(15, countNonblank(bytes), true);
      } else if (request[2] === 3) {
        const bytes = readbackBytes.subarray(page * 4096, (page + 1) * 4096);
        const appTail = page < 64 ? Math.min(4096, Math.max(0, base + (page + 1) * 4096 - readbackImageEnd)) : 0;
        view.setUint32(11, AE64Firmware.crc32(bytes), true);
        view.setUint32(15, countNonblank(bytes), true);
        view.setUint32(19, countNonblank(bytes.subarray(4096 - appTail)), true);
      } else if (page === 36) {
        view.setUint32(15, 3, true);
        view.setUint32(19, 1, true);
      }
      onPage(page, reply);
    } else {
      assert.ok(request[2] === 3 || request[2] === 5);
      assert.equal(request[9], 2);
      const [page, block] = request.slice(10), offset = page * 4096 + block * 52;
      const bytes = request[2] === 5 ? lowReadbackBytes : readbackBytes;
      assert.ok(page < bytes.length / 4096 && block <= 78);
      const data = bytes.subarray(offset, Math.min(offset + 52, (page + 1) * 4096));
      reply[9] = data.length + 2;
      reply[10] = page;
      reply[11] = block;
      reply.set(data, 12);
      onBlock(page, block, reply);
    }
    return reply;
  },
};
const state = { page: "diagnostics", transport, hardware: { info: {} } };
const context = vm.createContext({
  window: { AE64Firmware }, Blob,
  state, connected: () => Boolean(state.transport?.connected), toolOperationBusy: () => false,
  document: { querySelector: node }, downloadJson: (file, report) => downloads.push({ file, report }),
  downloadBlob: (file, blob) => downloads.push({ file, blob }),
});
const run = (code) => vm.runInContext(code, context);
run(fs.readFileSync(path.join(__dirname, "../../js/app/flash-inventory.js"), "utf8"));

async function main() {
  const start = node("#flashInventoryStart"), stop = node("#flashInventoryStop");
  const save = node("#flashInventoryExport"), status = node("#flashInventoryStatus");
  const readAll = node("#flashReadbackStart"), saveBinary = node("#flashReadbackExport");
  const scanLow = node("#lowFlashStart");
  const readLow = node("#lowFlashReadbackStart"), saveLow = node("#lowFlashReadbackExport");
  run("bindFlashInventory()");
  for (const firmware of [undefined, "0.12.0.0", "0.13.0.0"]) {
    state.hardware.info.customFirmware = firmware;
    run("updateFlashInventoryPanel()");
    assert.equal(start.disabled, true);
    await start.handlers.click();
    await readAll.handlers.click();
    await scanLow.handlers.click();
    await readLow.handlers.click();
  }
  assert.equal(requests.length, 0);
  state.hardware.info.customFirmware = "0.12.0.1";
  run("updateFlashInventoryPanel()");
  assert.equal(start.disabled, false);
  await start.handlers.click();
  assert.equal(requests.length, 65);
  assert.deepEqual(requests.slice(1).map((request) => request[10]), Array.from({ length: 64 }, (_, i) => i));
  assert.match(english(status.textContent), /64 pages checked/);
  assert.match(english(node("#flashInventoryResults").innerHTML), /0x800445D0/);
  save.handlers.click();
  let report = downloads.at(-1).report;
  assert.equal(report.complete, true);
  assert.equal(report.pages.reduce((sum, page) => sum + page.tailBytes, 0), 262144 - 148944);
  assert.equal(report.pages[36].tailBytes, 4096 - (148944 % 4096));
  assert.equal(report.pages[36].nonblankTailBytes, 1);
  onPage = (page) => { if (page === 2) stop.handlers.click(); };
  await start.handlers.click();
  assert.match(english(status.textContent), /stopped/);
  save.handlers.click();
  report = downloads.at(-1).report;
  assert.equal(report.complete, false);
  assert.equal(report.pages.length, 2);
  onPage = (page, reply) => { if (page === 1) reply[9] = 12; };
  await start.handlers.click();
  assert.match(english(status.textContent), /unexpected flash report/);
  assert.equal(run("flashInventoryView.report.pages.length"), 1);
  onPage = (page) => { if (page === 1) state.transport = null; };
  await start.handlers.click();
  assert.equal(save.disabled, true);
  assert.equal(run("flashInventoryView.report.pages.length"), 1);
  assert.match(english(run("flashInventoryView.report.status")), /connection change/);

  state.transport = transport;
  state.hardware.info.customFirmware = "0.12.0.2";
  onPage = () => {};
  run("updateFlashInventoryPanel()");
  assert.equal(node("#flashInventoryRegionField").hidden, false);
  assert.equal(readAll.disabled, true);
  requests.length = 0;
  await start.handlers.click();
  assert.equal(requests.length, 225);
  assert.equal(requests.every((request) => request[2] === 2), true);
  assert.deepEqual(requests.slice(1).map((request) => request[10]), Array.from({ length: 224 }, (_, i) => i));
  save.handlers.click();
  report = downloads.at(-1).report;
  assert.equal(downloads.at(-1).file, "ae64-pro-extended-flash-inventory.json");
  assert.equal(report.complete, true);
  assert.equal(report.schema, 2);
  assert.equal(report.regions.length, 6);
  assert.equal(report.excludedRegions[0].start, 0x80000000);
  assert.equal(report.excludedRegions[0].endExclusive, 0x80020000);
  assert.equal(report.pages[64].tailBytes, 0);
  assert.equal(report.pages[223].address, 0x800ff000);

  const region = node("#flashInventoryRegion");
  region.handlers.change({ target: { value: "gap" } });
  requests.length = 0;
  await start.handlers.click();
  assert.deepEqual(requests.slice(1).map((request) => request[10]), Array.from({ length: 12 }, (_, i) => 132 + i));
  assert.match(english(node("#flashInventoryResults").innerHTML), /0x800A4000–0x800AFFFF/);
  save.handlers.click();
  report = downloads.at(-1).report;
  assert.equal(report.regions.length, 1);
  assert.equal(report.regions[0].id, "gap");
  assert.equal(report.pages.every(({ tailBytes }) => tailBytes === 0), true);

  region.handlers.change({ target: { value: "upper" } });
  onPage = (page) => { if (page === 160) state.transport = null; };
  await start.handlers.click();
  assert.equal(save.disabled, false);
  assert.match(english(status.textContent), /Previous connection.*0x800C0000/);
  save.handlers.click();
  report = downloads.at(-1).report;
  assert.equal(report.complete, false);
  assert.equal(report.pages.length, 0);
  assert.equal(report.interruptedAt.address, 0x800c0000);

  state.transport = transport;
  state.hardware.info.customFirmware = "0.12.0.3";
  onPage = () => {};
  requests.length = 0;
  run("updateFlashInventoryPanel()");
  assert.equal(readAll.disabled, false);
  assert.equal(saveBinary.disabled, true);
  await readAll.handlers.click();
  assert.equal(requests.length, 1 + 224 * 80);
  assert.deepEqual(Array.from(requests[1].slice(9)), [1, 0]);
  assert.deepEqual(Array.from(requests.at(-1).slice(9)), [2, 223, 78]);
  assert.equal(saveBinary.disabled, false);
  saveBinary.handlers.click();
  const { file, blob } = downloads.at(-1);
  assert.equal(file, "ae64-pro-flash-80020000-800fffff.bin");
  assert.equal(blob.type, "application/octet-stream");
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()), readbackBytes);
  assert.throws(() => AE64Firmware.inspect(readbackBytes), englishError(/outside the supported AE64 Pro application region/));
  save.handlers.click();
  report = downloads.at(-1).report;
  assert.equal(report.complete, true);
  assert.equal(report.readback.bytesVerified, 917504);
  assert.equal(report.readback.start, 0x80020000);
  assert.equal(report.readback.endExclusive, 0x80100000);
  assert.match(english(status.textContent), /917,504 bytes verified/);

  onBlock = (page, block, reply) => { if (page === 1 && block === 78) reply[12] ^= 1; };
  await readAll.handlers.click();
  assert.match(english(status.textContent), /did not match its checksum.*0x80021000/);
  assert.equal(saveBinary.disabled, true);
  save.handlers.click();
  report = downloads.at(-1).report;
  assert.equal(report.complete, false);
  assert.equal(report.readback.bytesVerified, 4096);
  onBlock = (page, block, reply) => { if (page === 0 && block === 2) reply[11] = 1; };
  await readAll.handlers.click();
  assert.match(english(status.textContent), /different flash block/);
  assert.equal(saveBinary.disabled, true);
  assert.equal(scanLow.disabled, true);
  state.hardware.info.customFirmware = "0.12.0.4";
  run("updateFlashInventoryPanel()");
  assert.equal(scanLow.disabled, false);
  assert.equal(readLow.disabled, true);
  assert.equal(readAll.disabled, false);
  requests.length = 0;
  await scanLow.handlers.click();
  assert.equal(requests.length, 33);
  assert.ok(requests.every((request) => request[2] === 4 && request[9] <= 1));
  assert.deepEqual(requests.slice(1).map((request) => request[10]), Array.from({ length: 32 }, (_, index) => index));
  assert.match(english(node("#flashInventoryResults").innerHTML), /HPM NOR configuration at 0x80000400/);
  assert.match(english(node("#flashInventoryResults").innerHTML), /HPM boot header at 0x80001000/);
  assert.equal(saveBinary.disabled, true);
  save.handlers.click();
  report = downloads.at(-1).report;
  assert.equal(downloads.at(-1).file, "ae64-pro-low-flash-inventory.json");
  assert.equal(report.schema, 3);
  assert.equal(report.complete, true);
  assert.equal(report.pages[31].address, 0x8001f000);
  assert.equal(report.pages[31].headers[0].name, "AE64 application header");

  onPage = (page) => { if (page === 5) throw new Error("The keyboard did not answer."); };
  await scanLow.handlers.click();
  assert.match(english(status.textContent), /did not answer.*0x80005000/);
  save.handlers.click();
  report = downloads.at(-1).report;
  assert.equal(report.complete, false);
  assert.equal(report.pages.length, 5);
  assert.equal(report.interruptedAt.address, 0x80005000);

  state.hardware.info.customFirmware = "0.12.0.5";
  onPage = () => {};
  onBlock = () => {};
  requests.length = 0;
  run("updateFlashInventoryPanel()");
  assert.equal(readLow.disabled, false);
  assert.equal(saveLow.disabled, true);
  await readLow.handlers.click();
  assert.equal(requests.length, 1 + 32 * 80);
  assert.ok(requests.every((request) => request[2] === 5 && (request[9] === 0 || request[10] < 32)));
  assert.deepEqual(Array.from(requests.at(-1).slice(9)), [2, 31, 78]);
  assert.equal(saveLow.disabled, false);
  assert.equal(saveBinary.disabled, true);
  saveLow.handlers.click();
  const lowBinary = downloads.at(-1);
  assert.equal(lowBinary.file, "ae64-pro-flash-80000000-8001ffff.bin");
  assert.deepEqual(Buffer.from(await lowBinary.blob.arrayBuffer()), lowReadbackBytes);
  save.handlers.click();
  report = downloads.at(-1).report;
  assert.equal(downloads.at(-1).file, "ae64-pro-low-flash-readback.json");
  assert.equal(report.complete, true);
  assert.equal(report.readback.start, 0x80000000);
  assert.equal(report.readback.endExclusive, 0x80020000);
  assert.equal(report.readback.bytesVerified, 131072);
  assert.equal(report.pages[0].headers[0].name, "HPM NOR configuration");

  onBlock = (page, block, reply) => { if (page === 31 && block === 78) reply[51] ^= 1; };
  await readLow.handlers.click();
  assert.match(english(status.textContent), /did not match its checksum.*0x8001F000/);
  assert.equal(saveLow.disabled, true);
  save.handlers.click();
  report = downloads.at(-1).report;
  assert.equal(report.complete, false);
  assert.equal(report.readback.bytesVerified, 31 * 4096);
  console.log("PASS: both verified binary exports, legacy inventories, low-flash scope, corrupt reads and partial JSON.");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
