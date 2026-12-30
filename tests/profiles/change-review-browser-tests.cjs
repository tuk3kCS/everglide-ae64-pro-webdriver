"use strict";
// Offline only. Use the real review, selection, rendering and report writer with a memory transport.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../..");

(async () => {
  const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || "msedge"});
  try {
    for (const layout of ["index.html", "legacy/index.html"]) {
      const p = await browser.newPage({viewport: {width: 1280, height: 860}});
      const errors = [];
      p.on("pageerror", e => { console.error(e.message); errors.push(e.message); });
      p.setDefaultTimeout(6000);
      await p.addInitScript(() => Object.defineProperty(navigator, "hid", {value: undefined}));
      await p.route("**/*", route => {
        const url = new URL(route.request().url());
        const file = path.resolve(root, "." + decodeURIComponent(url.pathname));
        return url.origin === "http://localhost" && file.startsWith(root + path.sep) && fs.statSync(file, {throwIfNoEntry:false})?.isFile()
          ? route.fulfill({path:file}) : route.abort();
      });
      await p.goto("http://localhost/" + layout);
      await p.waitForFunction(() => !document.documentElement.hasAttribute("data-locale-loading"));
      await p.evaluate(() => {
        openWorkspace();
        startProfilePolling = () => {};
        window.writes = [];
        window.W = keys.find(k => k.n === "W").id;
        window.A = keys.find(k => k.n === "A").id;
        state.hardware.info = {firmware:"0.1.3.0"};
        const values = new Map();
        state.transport = { connected:true, getCurrentConfig:async () => 0,
          setPerformance:async (address, value) => {
            writes.push({address, value}); values.set(JSON.stringify(address), value);
          },
          getPerformance:async address => values.get(JSON.stringify(address)),
          saveParameters:async () => {} };
        state.profile.profileIndex = 0;
        for (const id of [W,A]) {
          state.profile.performance[id] = defaultPerformance();
          state.hardware.performance.set(id, defaultPerformance());
        }
        state.original = clone(state.profile);
        state.selectedKeys = new Set([W]);
        stagePerformanceFields({normalPress:1.4, mode:1, rtPress:0.08, rtRelease:0.12, rtFirstTouch:1, pressDeadStroke:0.25});
        state.selectedKeys = new Set([A]);
        stagePerformanceFields({mode:2, rtPress:0.07, rtRelease:0.07});
        requestApplyChanges();
      });
      const rows = p.locator("#applyReviewList li");
      const remove = label => rows.filter({hasText:label}).locator("button").click();
      const confirm = async () => {
        await p.click("#confirmApplyButton");
        await p.waitForFunction(() => !state.writeInFlight && !activeReview);
      };
      assert.equal(await rows.count(), 8);
      assert.doesNotMatch(await p.locator("#applyReviewDialog").innerHTML(), /⟦/);
      if (process.env.REVIEW_PREVIEW) await p.locator("#applyReviewDialog").screenshot({path: path.join(process.env.REVIEW_PREVIEW, layout.replace("/", "-") + ".png")});
      await p.keyboard.press("Escape");
      await p.waitForFunction(() => !activeReview);
      await p.evaluate(() => requestApplyChanges());
      await remove("W · RT Press");
      assert.equal(await rows.count(), 7);
      await remove("W · Rapid Trigger");
      assert.equal(await rows.count(), 4);
      await p.click("#undoReviewRemoval");
      assert.equal(await rows.count(), 7, "Undo parent should not restore a previously removed child");
      await p.click("#applyReviewDialog [value=cancel]");
      assert.equal(await p.evaluate(() => state.profile.performance[W].rtPress), 0.08);
      await p.evaluate(() => requestApplyChanges());
      await remove("W · Rapid Trigger");
      assert.equal(await rows.count(), 4);
      await confirm();
      const written = await p.evaluate(() => writes.map(w => w.value));
      assert.equal(written.length, 2);
      assert.deepEqual([written[0].mode,written[0].rtPress,written[0].rtRelease,written[0].rtFirstTouch], [0,0.15,0.15,2]);
      assert.deepEqual([written[0].normalPress,written[0].pressDeadStroke], [1.4,0.25]);
      assert.equal(written[1].rtPress, 0.07);
      await p.evaluate(() => {
        stagePerformanceFields({mode:1, rtPress:0.09, rtRelease:0.13});
        requestApplyChanges();
      });
      await remove("A · Continuous Rapid Trigger");
      await remove("A · RT Press");
      await confirm();
      assert.deepEqual(await p.evaluate(() => {
        const r = writes.at(-1).value; return [r.mode,r.rtPress,r.rtRelease];
      }), [2,0.07,0.13]);
      await p.evaluate(() => {
        state.selectedKeys = new Set([W]);
        stagePerformanceFields({mode:1, rtPress:0.04, rtRelease:0.04});
        requestApplyChanges();
      });
      await p.setViewportSize({width:375,height:720});
      assert.ok(await p.locator("#applyReviewDialog").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      await remove("W · Rapid Trigger");
      assert.match(await p.locator("#confirmApplyButton").innerText(), /Discard/i);
      await confirm();
      await p.setViewportSize({width:1280,height:860});
      assert.deepEqual(await p.evaluate(() => [writes.length, pendingChangeCount()]), [3,0]);
      await p.evaluate(() => {
        state.autoApply = true;
        state.profileTransfer = {transport:state.transport, slot:0, auto:false};
        stageSetting("sleepTime", 99);
      });
      await p.waitForTimeout(160);
      assert.ok(await p.locator("#applyButton").isEnabled());
      await p.evaluate(() => requestApplyChanges());
      await rows.locator("button").click();
      await confirm();
      assert.deepEqual(await p.evaluate(() => [writes.length, pendingChangeCount(),state.timers.autoApply]), [3,0,null]);
      await p.evaluate(() => {
        state.autoApply = false;
        const saved = {enabled:false, fps:60, lightingFlags:0, colors:Array(136).fill('#000000')};
        nsLedSession = {profile:0, transport:state.transport, saved, draft:clone(saved)};
        Object.assign(nsLedSession.draft, {enabled:true, fps:90, lightingFlags:1});
        nsLedSession.draft.colors[W]='#1100aa';
        for (const i of [1,2]) {
          const draft = fnLightingNormalizeProfile({colors:Array(126).fill('#000000'), enabled:false, revision:1});
          draft.enabled = draft.dirty = true;
          draft.colors[fnLightingCellIndexes(keys[W])[0]]='#005522';
          fnLightingView.drafts.set('0:'+i,draft);
        }
        requestApplyChanges();
      });
      assert.equal(await rows.count(),8);
      await remove("Per LED RGB · off");
      assert.equal(await rows.count(),5, "Per LED toggle removes color and fps, independent flag survives");
      await p.locator("#applyReviewList li:not(.review-child) button").nth(1).click();
      assert.equal(await rows.count(),3, "Fn1 removal leaves Fn2 intact");
      await rows.first().locator("button").click();
      await rows.first().locator("button").click();
      await confirm();
      assert.deepEqual(await p.evaluate(() => [pendingChangeCount(),writes.length,nsLedSession.draft.fps]),[0,3,60]);
      await p.evaluate(() => {
        nsLedSession = null;
        state.profile.keycodes[0][W]=0xf102;
        state.dirty.mapping.add('0:'+W);
        state.profile.keycodes[0][A]=9;
        state.dirty.mapping.add('0:'+A);
        requestApplyChanges();
      });
      assert.equal(await rows.count(),2, "Fn release inheritance is one action");
      await remove("W · Main");
      await remove("A · Main");
      await confirm();
      assert.ok(await p.evaluate(() => [0,1,2,3].every(layer =>
        state.profile.keycodes[layer][W] === state.original.keycodes[layer][W]) && !pendingChangeCount()));
      await p.evaluate(() => {
        state.macroDraft = {...defaultMacroDraft(), hostId:W, slot:0, layer:0};
        state.dirty.macro = true;
        state.profile.keycodes[0][W] = macroKeycode(0);
        state.dirty.mapping.add('0:'+W);
        state.dirty.advanced = true;
        state.stagedAdvancedDraft = defaultSocdDraft();
        state.dirty.advancedRemovals.add(A);
        requestApplyChanges();
      });
      assert.equal(await rows.count(),3);
      await rows.first().locator("button").click();
      assert.equal(await rows.count(),1,"Removing a macro removes its staged trigger");
      await rows.first().locator("button").click();
      await confirm();
      assert.deepEqual(await p.evaluate(() => [pendingChangeCount(), writes.length]), [0,3]);
      await p.evaluate(() => {
        state.autoApply = true;
        const draft = fnLightingView.drafts.get('0:1');
        draft.enabled = draft.dirty = true;
        requestApplyChanges();
        draft.revision++;
      });
      await confirm();
      await p.waitForTimeout(160);
      assert.deepEqual(await p.evaluate(() => [pendingChangeCount(), state.autoApply, writes.length]),[1,false,3]);
      await p.evaluate(() => revertFnLighting());
      await p.evaluate(() => {
        state.autoApply = false;
        stagePerformance("normalPress",1.7);
        requestApplyChanges();
        state.transport = {...state.transport};
      });
      await confirm();
      assert.deepEqual(await p.evaluate(() => [writes.length, pendingChangeCount()]), [3,1]);
      assert.deepEqual(errors, []);
      console.log(layout, "PASS selective apply, cascades, linked and independent RT, undo/cancel, empty discard, manual import, LED dependencies, Fn release guards and stale review");
      await p.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
