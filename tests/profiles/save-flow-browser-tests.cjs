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
      const fake = fs.readFileSync(path.join(root,"smoke-test.cjs"),"utf8").match(/class FakeDevice \{[\s\S]*?\n\}/)[0];
      await p.addInitScript({content: fake + "\nwindow.keyboard = new FakeDevice();"});
      await p.goto("http://localhost/" + layout);
      await p.waitForFunction(() => !document.documentElement.hasAttribute("data-locale-loading"));
      const run = fn => p.evaluate(fn);
      const status = () => p.locator("#dirtyStatus").innerText();
      const review = () => p.click("#applyButton");
      const apply = async () => {
        await review();
        await p.click("#confirmApplyButton");
        await p.waitForFunction(() => !state.writeInFlight && !activeReview);
      };
      const staged = () => run(() => [...state.dirty.settings]);
      const discard = async () => {
        await p.click("#revertButton");
        if (await p.locator("#discardDialog").isVisible()) await p.click("#discardDialog [value=discard]");
        await p.waitForFunction(() => !pendingChangeCount());
      };
      await run(() => {
        openWorkspace();
        showConnectionRecommendations = startProfilePolling = () => {};
        window.W = keys.find(k => k.n === "W").id;
        state.selectedKeys = new Set([W]);
        setAutoApply(true);
        stagePerformance("normalPress",1.37);
        stageSetting("sleepTime",91);
        state.profile.keycodes[0][W]=9;
        state.dirty.mapping.add("0:"+W);
        renderStatus();
      });
      if(process.env.REVIEW_PREVIEW) await p.locator(".work-chrome").screenshot({path:path.join(process.env.REVIEW_PREVIEW,"save-header-"+layout.replace("/", "-")+".png")});
      assert.match(await status(), /Local edits/);
      await review();
      assert.ok(await p.locator("#confirmApplyButton").isDisabled());
      await p.click("#applyReviewDialog [value=cancel]");
      assert.ok(await run(() => connectKeyboard(keyboard,{silent:true})));
      assert.deepEqual(await run(() => [pendingChangeCount(),state.profile.performance[W].normalPress,
        state.original.performance[W].normalPress,state.profile.keycodes[0][W],state.profile.settings.sleepTime,
        state.original.settings.sleepTime,state.timers.autoApply]),[3,1.37,2,9,91,10,null]);
      await discard();
      await p.click("#undoDiscard");
      assert.deepEqual(await run(() => [pendingChangeCount(),state.profile.settings.sleepTime,state.timers.autoApply]),[3,91,null]);
      await discard();
      await run(() => {
        window.events=[];
        window.board={sleepTime:10,shake:false};
        window.fail=false;
        Object.assign(state.transport,{
          setLightingSleepTime: async value => {
            events.push(["sleepTime",value,performance.now()]);
            if (window.delayNext) await new Promise(resolve => window.finish = resolve);
            board.sleepTime=value;
          },
          getLightingSleepTime:async()=>board.sleepTime,
          setShakeOptimization:async value=>{
            events.push(["shake",value]);
            if (fail) throw new Error("Test interrupted write");
            board.shake=value;
          },
          getShakeOptimization:async()=>board.shake
        });
        stageSetting("sleepTime",12);
        stageSetting("sleepTime",10);
      });
      assert.deepEqual(await staged(),[]);
      await run(() => {stageSetting("sleepTime",11);stageSetting("reportRate",3);window.delayNext=true;});
      assert.match(await status(),/Auto Apply · 1.*Awaiting review · 1/);
      await p.waitForTimeout(275);
      await run(() => {window.lastEdit=performance.now();stageSetting("sleepTime",12)});
      await p.waitForFunction(()=>!!window.finish);
      assert.ok(await run(() => events[0][2]-lastEdit >= 730));
      assert.deepEqual(await run(()=>[events.length,state.writeInFlight,document.querySelector("#pageContent").inert,
        document.querySelector("#progressOverlay").classList.contains("hidden")]),[1,true,false,true]);
      await run(()=>{stageSetting("sleepTime",13);window.delayNext=false;finish()});
      await p.waitForFunction(()=>!state.writeInFlight);
      assert.deepEqual(await run(()=>[state.original.settings.sleepTime,state.profile.settings.sleepTime]),[12,13]);
      await p.waitForFunction(()=>!state.writeInFlight && board.sleepTime===13);
      assert.deepEqual(await staged(),["reportRate"]);
      assert.deepEqual(await run(()=>events.map(e=>e[1])),[12,13]);
      await discard();
      await run(()=>{setAutoApply(false);stageSetting("sleepTime",14);setAutoApply(true)});
      assert.equal(await run(()=>state.timers.autoApply),null);
      await review();
      await p.click("#applyReviewDialog [value=cancel]");
      await run(()=>{setAutoApply(false);stageSetting("shake",true);window.fail=true});
      await apply();
      assert.deepEqual(await staged(),["shake"]);
      if(process.env.REVIEW_PREVIEW) await p.locator(".work-chrome").screenshot({path:path.join(process.env.REVIEW_PREVIEW,"save-error-"+layout.replace("/", "-")+".png")});
      assert.match(await status(),/Save stopped/);
      assert.equal(await run(()=>state.original.settings.sleepTime),14);
      await discard();
      assert.deepEqual(await run(()=>[board.sleepTime,state.profile.settings.sleepTime]),[14,14]);
      await p.click("#undoDiscard");
      await run(()=>window.fail=false);
      await apply();
      assert.deepEqual(await run(()=>events.map(e=>e[0])),["sleepTime","sleepTime","sleepTime","shake","shake"]);
      assert.equal(await run(()=>pendingChangeCount()),0);
      await run(()=>{state.hardware.configNames[0]="Typing · A very long profile name for testing";
        openTypingRestoreDialog()});
      const dialog = p.locator('[aria-labelledby="typingRestoreTitle"]');
      const scope=dialog.locator("fieldset");
      for(const width of [1280,375,320]){
        await p.setViewportSize({width,height:740});
        const copy=await dialog.locator(".dialog-copy").boundingBox();
        const choices=await scope.boundingBox();
        assert.ok(choices.y>=copy.y+copy.height-1);
        assert.ok(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
        if(process.env.REVIEW_PREVIEW)await dialog.screenshot({path:path.join(process.env.REVIEW_PREVIEW,"typing-"+layout.replace("/", "-")+"-"+width+".png")});
      }
      assert.ok(await scope.locator('[value="current"]').isChecked());
      await scope.locator('[value="all"]').check();
      await dialog.locator('[value="cancel"]').click();
      await run(async () => {
        const model = window.AE64GamepadModel;
        const original = model.emptyProfile(), edit = model.defaults();
        rememberGamepadProfile(original,state.transport);
        window.AE64GamepadProtocol = {...window.AE64GamepadProtocol, upload:async function (transport, value) {
          window.uploads = (window.uploads || 0)+1;
          await new Promise(resolve => {window.releaseUpload = resolve;});
          return {verified:true,persistent:true};
        }};
        setAutoApply(true);
        driverStorage.setItem(gamepadDraftKey,JSON.stringify(edit));
        stageGamepadChange(edit,original);
        window.inProgress = flushAutoApply();
      });
      await p.waitForFunction(()=>!!window.releaseUpload);
      await run(async()=>{
        const edit=gamepadDraft(), original=window.AE64GamepadModel.emptyProfile();
        driverStorage.setItem(gamepadDraftKey,JSON.stringify(original));
        stageGamepadChange(original,edit);
        releaseUpload();
        await inProgress;
        setAutoApply(false);
      });
      assert.deepEqual(await run(()=>[uploads,!!pendingGamepad,gamepadConfigurationEqual(gamepadDraft(),
        window.AE64GamepadModel.emptyProfile())]),[1,true,true]);
      await discard();
      // A closed HID handle can precede the disconnect event. Retain LED-only
      // drafts, refuse another slot, then merge onto a freshly read palette.
      await run(() => {
        const saved = {enabled:true, colors:Array(136).fill("#000000"),fps:60};
        nsLedSession = {transport:state.transport,profile:0,saved,draft:{...clone(saved),fps:90}};
        keyboard.opened=false;
        detachSaveDraft();
        nsLedSession=null;
        state.transport=null;
        renderStatus();
      });
      assert.equal(await run(()=>pendingChangeCount()),1);
      await discard();
      await p.click("#undoDiscard");
      assert.equal(await run(()=>saveUI.detached.led.draft.fps),90);
      await run(async()=>{
        parkBeforeConnect();
        state.transport={connected:true,getCurrentConfig:async()=>0,getSystemMode:async()=>state.original.settings.systemMode};
        state.profile.profileIndex=1;
        await compareParkedDraft();
      });
      assert.ok(await run(()=>saveUI.parked?.reason));
      assert.deepEqual(await run(async()=>{
        state.profile.profileIndex=0;
        const saved={enabled:true,colors:Array(136).fill("#000000"),fps:60};
        saved.colors[0]="#55ff55";
        nsLedSession={transport:state.transport,profile:0,saved,draft:clone(saved)};
        await compareParkedDraft();
        renderStatus();
        return [saveUI.parked,nsLedSession.draft.fps,nsLedSession.draft.colors[0],state.timers.autoApply];
      }),[null,90,"#55ff55",null]);
      assert.deepEqual(errors,[]);
      console.log(layout,"PASS offline rebase, review, undo, debounce, in-flight edits, partial save/retry, Typing scope");
      await p.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
