"use strict";

const { englishError } = require("../english.cjs");
// Offline WebHID replay for the native GETs used during profile transfers.
// Each stale report matches the family and command of the pending request.
const assert = require("node:assert/strict");
const { AE64HidTransport, REPORT_LENGTH } = require("../../protocol.js");

async function run() {
  const sent = [], pendingReplies = [], unmatched = [];
  const transport = new AE64HidTransport({
    opened: true,
    async sendReport(id, bytes) {
      assert.equal(id, 0);
      assert.equal(bytes.length, REPORT_LENGTH);
      sent.push(Array.from(bytes));
      for (const data of pendingReplies.splice(0)) {
        transport.onInputReport({ reportId: 0, data: new DataView(data.buffer) });
      }
    },
  });
  transport.subscribeReports(reply => unmatched.push(Array.from(reply)));
  function reply(values) {
    const bytes = new Uint8Array(REPORT_LENGTH);
    bytes.set(values);
    pendingReplies.push(bytes);
  }
  async function check(request, stale, current, read, expected) {
    const before = unmatched.length, writes = sent.length;
    // Even a correct prefix must not turn a truncated report into all-zero data.
    pendingReplies.push(Uint8Array.from(request));
    stale.forEach(reply);
    reply(current);
    assert.deepEqual(await read(), expected);
    assert.equal(unmatched.length - before, stale.length + 1);
    assert.equal(sent.length, writes + 1);
    assert.deepEqual(sent.at(-1).slice(0, request.length), request);
  }

  // Reproduce a delayed key A reply arriving in the window for key B.
  await assert.rejects(transport.transact([4, 1, 1, 1], { timeout: 10 }), englishError(/did not answer/));
  await check([4, 1, 1, 2], [[4, 1, 1, 1, 2, 232, 3], [4, 1, 2, 2]], [4, 1, 1, 2, 2, 208, 7],
    async () => (await transport.getPerformance({ row: 1, col: 2 })).normalPress, 2);
  await check([2, 3, 1], [[2, 3, 3, 0], [2, 3, 2, 1]], [2, 3, 1, 3],
    () => transport.getCurrentConfig(), 3);
  await check([2, 3, 0], [[2, 3, 1, 2]], [2, 3, 0, 4],
    () => transport.getConfigList(), [0, 1, 2, 3]);
  await check([2, 3, 3, 2], [[2, 3, 1, 2]], [2, 3, 3, 2, 65],
    () => transport.getConfigName(2), "A");
  await check([3, 1, 2, 3], [[3, 1, 0, 3], [3, 1, 2, 1]], [3, 1, 2, 3, 40],
    async () => (await transport.getKeyLayout(2, 3)).keycodes[0], 40);
  await check([3, 3, 1, 3, 13], [[3, 3, 1, 3, 10], [3, 3, 0, 3, 13]], [3, 3, 1, 3, 13, 40],
    async () => (await transport.getKeyCode({ row: 3, col: 13 }, 1)).keycode, 40);
  await check([4, 3, 1, 5], [[4, 3, 2, 5], [4, 3, 1, 4]], [4, 3, 1, 5, 66],
    async () => (await transport.getAxisData(1, 5)).values[0], 66);
  await check([5, 3, 1, 2], [[5, 3, 1, 1], [5, 3, 0, 2]], [5, 3, 1, 2, 1, 2, 3, 255],
    async () => (await transport.getCustomLightingPacket(2, 1))[0], { r: 3, g: 2, b: 1, custom: true });
  await check([6, 1, 3, 13, 0], [[6, 1, 3, 12], [6, 1, 2, 13]], [6, 1, 3, 13, 4, 40],
    async () => (await transport.getAdvancedKey({ row: 3, col: 13 })).keycode, 40);
  await check([7, 1, 2], [[7, 1, 1]], [7, 1, 2, 1, 30],
    async () => (await transport.getMacroMode(2)).actionCount, 30);
  await check([7, 3, 2, 1], [[7, 3, 1, 1], [7, 3, 2, 0]], [7, 3, 2, 1, 40, 0, 10, 128],
    async () => (await transport.getMacroData(2, 1))[0], { pressed: true, keycode: 40, delay: 10 });

  // Native autosave must not accept a truncated slot check as permission to write.
  transport.nativeAutosave = true;
  transport.nativeWriteSlot = 0;
  pendingReplies.push(Uint8Array.from([2, 3, 1, 0]));
  reply([2, 3, 1, 3]);
  const before = sent.length;
  await assert.rejects(transport.setKeyCode({ row: 1, col: 1 }, 4), englishError(/profile changed/));
  assert.equal(sent.length, before + 1);
  assert.deepEqual(sent.at(-1).slice(0, 3), [2, 3, 1]);
  console.log("PASS: delayed and truncated profile replies, native slot guard, no hardware.");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
