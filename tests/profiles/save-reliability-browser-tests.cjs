"use strict";
// Real driver in both shells. No WebHID, external requests or persistent storage.
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../..");
const fake = fs.readFileSync(path.join(root, "smoke-test.cjs"), "utf8").match(/class FakeDevice \{[\s\S]*?\n\}/)[0];

async function checkNavigation(page, reloaded) {
  await page.emulateMedia({reducedMotion: "no-preference"});
  const links = reloaded
    ? ["[data-view=quick]", "[data-view=switches]", "[data-view=profiles]", "[data-view=settings]", "[data-page=lighting]"]
    : ["[data-page=performance]", "[data-page=settings]", "[data-page=lighting]"];
  const check = await page.evaluate(links => {
    const content = document.querySelector("#pageContent");
    const active = () => content.getAnimations().filter(a => a.id === "section-enter");
    const results = [];
    for (const selector of links) {
      const before = content.dataset.view || state.page;
      document.querySelector("#sideNav button" + selector).click();
      const after = content.dataset.view || state.page;
      if (before !== after) results.push([active().length, active()[0]?.effect.target === content]);
    }
    return results;
  },links);
  assert.ok(check.length >= links.length - 1);
  for (const result of check) assert.deepEqual(result,[1,true], "Only the new section should animate");
  await page.evaluate(() => Promise.all(document.querySelector("#pageContent").getAnimations().map(a => a.finished)));
  assert.equal(await page.evaluate(() => {
    document.querySelector("#sideNav button[data-page=lighting]").click();
    render();
    return document.getAnimations().some(a=>a.id === "section-enter");
  }),false,"Same section and refresh stay still");
  await page.emulateMedia({reducedMotion: "reduce"});
  assert.equal(await page.evaluate(() => {
    document.querySelector("#sideNav button[data-page=keymap]").click();
    return document.getAnimations().some(a=>a.id === "section-enter");
  }),false,"Respect reduced motion");
}

async function checkDistanceField(page) {
  const viewport = page.viewportSize();
  await page.evaluate(() => {
    state.selectedKeys = new Set([selectedKey().id]);
    document.querySelector('#sideNav button[data-page="performance"]:not([data-view="switches"])').click();
  });
  await page.evaluate(() => document.fonts.ready);
  const input = page.locator("#actuationDistance");
  for (const width of [1280, 1024, 375]) {
    await page.setViewportSize({width, height: viewport.height});
    await input.focus();
    await input.hover();
    assert.ok(await input.evaluate(field => {
      field.value = "1.999";
      const pair = field.parentElement;
      const box = field.getBoundingClientRect();
      return field.scrollWidth <= field.clientWidth &&
        pair.querySelector('input[type="range"]').getBoundingClientRect().right < box.left &&
        box.right <= pair.getBoundingClientRect().right + 1;
    }), "Focused actuation field must fit three decimal places at " + width + "px");
  }
  await page.setViewportSize(viewport);
}

async function checkSave(page) {
  const run = fn => page.evaluate(fn);
  assert.ok(await run(() => connectKeyboard(keyboard, {silent:true})));
  await run(() => {
    window.W = keys.find(k => k.n === "W").id;
    window.writes = [];
    const t = state.transport, write = t.setLightingSleepTime.bind(t);
    t.setLightingSleepTime = async value => {writes.push(value); return write(value);};
    setAutoApply(true);
  });

  for (const escape of [false,true]) {
    await run(() => {
      stageSetting("sleepTime", 15);
      stageSetting("shake", true);
      requestApplyChanges();
    });
    await page.locator("#applyReviewList [data-remove-edit]").first().click();
    if (escape) await page.keyboard.press("Escape");
    else await page.click("#applyReviewDialog [value=cancel]");
    await page.waitForFunction(()=>!activeReview);
    await run(()=>{ renderStatus(); scheduleAutoApply(); });
    await page.waitForTimeout(950);
    assert.deepEqual(await run(()=>[writes, pendingChangeCount(), state.timers.autoApply,
      state.profile.settings.sleepTime, state.autoApply, saveUI.hold]),[[],2,null,15,true,true]);
    await run(()=>discardAll());
  }
  await run(()=>{stageSetting("sleepTime",16);});
  await page.waitForFunction(()=>writes.length===1 && !state.writeInFlight);
  assert.deepEqual(await run(()=>writes),[16],"A fresh edit after discard can autosave");

  // Let the device accept the write, edit back to the old value, lose the
  // acknowledgement and read a different, unrelated field on reconnect.
  await run(async () => {
    const t = state.transport, write = t.setPerformance.bind(t);
    state.selectedKeys = new Set([W]);
    t.setPerformance = async (addr, value) => {
      await write(addr, value);
      stagePerformance("normalPress",2);
      throw new Error("Lost acknowledgement");
    };
    stagePerformance("normalPress",1.37);
    await flushAutoApply();
    // Simulate an independent device-side change before the next read.
    const pos = position(keys[W]);
    await write(pos, {...await t.getPerformance(pos),rtRelease:0.28});
  });
  assert.ok(await run(()=>saveUI.issue?.uncertain));
  await page.click("#checkSave");
  await page.waitForFunction(()=>!state.connecting && saveUI.restored);
  assert.deepEqual(await run(()=>[state.original.performance[W].normalPress,
    state.profile.performance[W].normalPress, state.profile.performance[W].rtRelease,
    state.dirty.performance.size, state.dirty.performance.has(W), saveUI.hold,state.timers.autoApply]),[1.37,2,0.28,1,true,true,null]);
  await page.click("#applyButton");
  assert.match(await page.locator("#applyReviewList").innerText(),/1\.37.*2 mm/);
  await page.click("#confirmApplyButton");
  await page.waitForFunction(()=>!state.writeInFlight && !pendingChangeCount());
  assert.equal(await run(async()=> (await state.transport.getPerformance(position(keys[W]))).normalPress),2);

  // The same uncertain request must leave no work if the device never
  // applied it and already agrees with the user's latest edit.
  await run(async()=>{
    setAutoApply(true);
    state.selectedKeys = new Set([W]);
    state.transport.setPerformance = async () => {
      stagePerformance("normalPress",2);
      throw new Error("Write never arrived");
    };
    stagePerformance("normalPress",1.37);
    await flushAutoApply();
  });
  assert.ok(await run(()=>saveUI.issue?.uncertain));
  assert.ok(await run(()=>connectKeyboard(keyboard,{silent:true})));
  assert.deepEqual(await run(()=>[pendingChangeCount(),state.profile.performance[W].normalPress]),[0,2]);

  // A lost lighting acknowledgement uses the same field merge. Reverting
  // brightness must not overwrite a speed change made outside the driver.
  assert.deepEqual(await run(async()=>{
    setAutoApply(true);
    const area = state.profile.lighting.base;
    const old = area.brightness;
    state.transport.setLightingBase = async () => {
      area.brightness = old;
      throw new Error("Lighting acknowledgement lost");
    };
    area.brightness = 42;
    state.dirty.lightingBase = true;
    await flushAutoApply();
    parkBeforeConnect();
    Object.assign(state.profile.lighting.base,{brightness:42,speed:68});
    state.original = clone(state.profile);
    await compareParkedDraft();
    const result = [state.dirty.lightingBase, state.profile.lighting.base.brightness,
      state.profile.lighting.base.speed, saveUI.hold];
    discardAll();
    return result;
  }),[true,100,68,true]);

  // Standalone imports send a full controller profile. A later edit must
  // not turn one imported binding into permission to upload the other 23.
  await run(async()=>{
    const model = window.AE64GamepadModel, original = model.emptyProfile();
    window.uploads = [];
    state.hardware.info = {...state.hardware.info, firmware:"0.1.3.0", customFirmware:"0.20.1.0"};
    window.AE64GamepadProtocol = {...window.AE64GamepadProtocol,
      updateProfileWriteLease:async()=>{},
      read:async()=>({config:original}), upload:async(t,config)=>{
        uploads.push(config); return {verified:true,persistent:true};
      }};
    setAutoApply(true);
    await importGamepadBackup({...model.defaults(),mode:"off"});
    const previous = gamepadDraft(), edited = clone(previous);
    edited.bindings[0].key=3;
    driverStorage.setItem(gamepadDraftKey,JSON.stringify(edited));
    stageGamepadChange(edited,previous);
  });
  await page.waitForTimeout(950);
  assert.deepEqual(await run(()=>[pendingGamepad?.auto, uploads.length, state.timers.autoApply]),[false,0,null]);
  await page.click("#applyButton");
  await page.click("#confirmApplyButton");
  await page.waitForFunction(()=>!state.writeInFlight && !activeReview);
  assert.deepEqual(await run(()=>[saveUI.issue,!!pendingGamepad,uploads.length,uploads[0]?.bindings[0].key]),[null,false,1,3]);

  // A controller edit can return to its old fingerprint during an upload.
  // Re-reading the accepted profile must preserve the local correction.
  assert.deepEqual(await run(async()=>{
    const old = gamepadDraft(), sent = clone(old);
    sent.bindings[0].key = 4;
    const storage = JSON.parse(driverStorage.getItem(gamepadDraftKey));
    window.AE64GamepadProtocol = {...window.AE64GamepadProtocol,
      read:async()=>({config:sent}),upload:async()=>{
        driverStorage.setItem(gamepadDraftKey, JSON.stringify(storage));
        stageGamepadChange(old,sent);
        throw new Error("Controller acknowledgement lost");
      }};
    driverStorage.setItem(gamepadDraftKey, JSON.stringify(sent));
    stageGamepadChange(sent,old);
    await flushAutoApply();
    parkBeforeConnect();
    await compareParkedDraft();
    await refreshGamepadOverview(true);
    return [pendingGamepad?.auto, gamepadOverview.config.bindings[0].key,
      gamepadOverviewSnapshot().config.bindings[0].key,saveUI.hold];
  }),[false,4,3,true]);
  await run(()=>{ state.page="gamepad"; render(); });
  await page.waitForFunction(()=>!state.gamepadBusy);
  assert.equal(await run(()=>gamepadDraft().bindings[0].key),3,"Studio mount must preserve the restored edit");

  // Manual uploads are uncertain too. Editing back to the last read value
  // after a failed upload must not discard the correction before readback.
  await run(()=>{
    state.page="overview";
    render();
    window.AE64GamepadProtocol = {...window.AE64GamepadProtocol,upload:async()=>{
      throw new Error("Manual acknowledgement lost");
    }};
  });
  await page.click("#applyButton");
  await page.click("#confirmApplyButton");
  await page.waitForFunction(()=>!state.writeInFlight && !!saveUI.issue?.uncertain);
  assert.deepEqual(await run(()=>{
    const previous = gamepadDraft(), baseline = clone(gamepadOverview.config);
    driverStorage.setItem(gamepadDraftKey,JSON.stringify(baseline));
    stageGamepadChange(baseline,previous);
    return [!!pendingGamepad,saveUI.issue.sent.gamepad,state.timers.autoApply];
  }),[true,true,null]);
}

(async()=>{
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || "msedge"});
  try {
    for (const layout of ["index.html","legacy/index.html"]) {
      const page=await browser.newPage({viewport:{width:1280,height:860}});
      const errors=[];
      page.on("pageerror",e=>{ console.error(e); errors.push(e.message); });
      page.setDefaultTimeout(10000);
      await page.addInitScript({content:fake+'\nwindow.keyboard = new FakeDevice(); Object.defineProperty(navigator,"hid",{value:undefined});'});
      await page.route("**/*", route=>{
        const url=new URL(route.request().url()), file=path.resolve(root,"."+decodeURIComponent(url.pathname));
        return url.origin==="http://localhost" && file.startsWith(root+path.sep) &&
          fs.statSync(file,{throwIfNoEntry:false})?.isFile() ? route.fulfill({path:file}) : route.abort();
      });
      await page.goto("http://localhost/"+layout);
      await page.waitForFunction(()=>!document.documentElement.hasAttribute("data-locale-loading"));
      await page.evaluate(()=>{
        showConnectionRecommendations = startProfilePolling = () => {};
        openWorkspace();
      });
      await checkNavigation(page, layout==="index.html");
      await checkDistanceField(page);
      await page.evaluate(()=>{state.page="overview";render();});
      await checkSave(page);
      assert.deepEqual(errors,[]);
      console.log(layout,"PASS navigation, reduced motion, cancel hold, interrupted corrections and manual gamepad import");
      await page.close();
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
