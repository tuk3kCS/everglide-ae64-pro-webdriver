"use strict";
// Exercise both UIs in an isolated browser. No keyboard permission or live controller is needed.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../..");
const fake = fs.readFileSync(path.join(root, "smoke-test.cjs"), "utf8").match(/class FakeDevice \{[\s\S]*?\n\}/)[0];

async function check(browser, file) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(6000);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "hid", { value: undefined });
    window.pads = [];
    Object.defineProperty(navigator, "getGamepads", { value: () => window.pads });
  });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    const target = path.resolve(root, "." + decodeURIComponent(url.pathname));
    return url.origin === "http://localhost" && target.startsWith(root + path.sep) &&
      fs.statSync(target, { throwIfNoEntry: false })?.isFile() ? route.fulfill({ path: target }) : route.abort();
  });
  const view = name => page.locator(`[data-gamepad-view="${name}"]`).click();
  const key = id => page.locator(`.layout-board [data-key="${id}"]`);
  const action = id => page.locator(`#controlPicker [data-control="${id}"]`);
  try {
    await page.goto("http://localhost/" + file);
    await page.waitForFunction(() => state.switchCatalogStatus === "ready" && !document.documentElement.hasAttribute("data-locale-loading"));
    await page.evaluate(() => openWorkspace());
    await page.click('#sideNav [data-page="gamepad"]');
    await page.locator("#controlPicker").waitFor();
    assert.equal(await page.locator("#keyboard .key").count(), 64);
    assert.equal(await page.locator("#controlPicker [data-control]").count(), 24);
    assert.equal(await page.locator("#keyboard .bound").count(), 0);
    await page.click("#gpExpand");
    await page.locator("#profileName").waitFor();
    await page.click("#gpExpand");
    assert.equal(await page.evaluate(() => dirtyCount()), 0);

    await action("LT").dragTo(key(16));
    await key(16).locator(".controller-icon").waitFor();
    await key(16).click({ button: "right" });
    assert.equal(await page.locator("#keyboard .bound").count(), 0);
    await key(17).click();
    await action("LY+").click();
    await view("configuration");
    await page.locator("#analogEditor").waitFor();
    const preset = page.locator("#curveSelector button").nth(1);
    await preset.click();
    assert.equal(await preset.getAttribute("aria-pressed"), "true");
    await view("tester");
    assert.deepEqual(await page.evaluate(() => [pendingChangeCount(), driverStorage.getItem(gamepadDraftKey),
      gamepadOverviewSnapshot().source]), [0, null, "none"]);
    assert.equal(await page.locator("#keyboard").isVisible(), false);
    await page.evaluate(() => {
      window.pads = [null, { index: 1, id: "<em>Test</em>", mapping: "standard",
        axes: [0.5], buttons: [{ pressed: true, value: 1 }] }];
    });
    await page.locator(".tester-buttons .pressed img").waitFor();
    assert.equal(await page.locator(".tester-device strong").textContent(), "<em>Test</em>");
    await page.evaluate(() => {
      window.firstMeter = document.querySelector(".tester-axes meter");
      window.pads[1].axes[0] = -0.25;
      window.pads[1].buttons[0] = { pressed: false, value: 0 };
    });
    await page.waitForFunction(() => window.firstMeter.value === -0.25 && !document.querySelector(".tester-buttons .pressed"));
    await page.evaluate(() => { window.pads[1].mapping = ""; });
    await page.locator(".tester-buttons b", { hasText: "B1" }).waitFor();
    await page.evaluate(() => { window.pads = []; });
    await page.locator(".tester-device").waitFor({ state: "detached" });

    // Editing from the inspector always returns to Mapping, even from Tester.
    await page.click('#sideNav [data-page="overview"]');
    await key(40).click();
    await page.click('[data-inspector-edit="gamepad"]');
    await page.locator("#gamepadSetup").waitFor();
    assert.equal(await page.evaluate(() => gamepadPhysicalKey(AE64GamepadModel.KEYS[activeGamepadStudio.getSelection().key]).id), 40);
    await action("A").click();
    await view("configuration");
    await page.locator("[data-gamepad-performance]").press("Enter");
    await page.waitForFunction(() => state.page === "performance");
    assert.equal(await page.evaluate(() => selectedKey().id), 40);

    await page.click('#sideNav [data-page="gamepad"]');
    await view("setup");
    assert.equal(await page.locator("#keyboard .bound").count(), 0, "Leaving the editor clears demo changes");
    await page.setViewportSize({ width: 375, height: 840 });
    await page.locator(".control-action").first().waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll(".control-action")].every(el => el.scrollWidth <= el.clientWidth + 1)));
    assert.deepEqual(errors, []);
    console.log(file, "Gamepad workspace passed");
  } finally { await page.close(); }
}

async function checkProfileIsolation(browser, file) {
  const page = await browser.newPage({ viewport:{width:1440,height:900}, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.addInitScript({content: fake + `
    window.keyboard = new FakeDevice();
    const hid = new EventTarget();
    hid.getDevices = async () => [];
    Object.defineProperty(navigator, "hid", {value:hid});
  `});
  await page.route("**/*", route => {
    const url = new URL(route.request().url()), target = path.resolve(root, "." + decodeURIComponent(url.pathname));
    return url.origin === "http://localhost" && target.startsWith(root + path.sep) &&
      fs.statSync(target,{throwIfNoEntry:false})?.isFile() ? route.fulfill({path:target}) : route.abort();
  });
  const open = async () => {
    await page.click('#sideNav [data-page="gamepad"]');
    await page.evaluate(() => activeGamepadStudio.ready);
  };
  const leave = () => page.locator('#sideNav [data-page="settings"]').first().click();
  const assign = () => page.locator('#controlPicker [data-control="A"]').dragTo(page.locator('#keyboard [data-key="40"]'));
  try {
    await page.goto("http://localhost/" + file);
    await page.waitForFunction(() => state.switchCatalogStatus === "ready" && !document.documentElement.hasAttribute("data-locale-loading"));
    await page.evaluate(() => { showConnectionRecommendations = startProfilePolling = () => {}; openWorkspace(); });
    // Even an untouched offline visit used to create a blank, unverified draft.
    await open();
    await leave();
    assert.equal(await page.evaluate(() => driverStorage.getItem(gamepadDraftKey)), null);
    await page.evaluate(async () => {
      if (!await connectKeyboard(keyboard, {silent:true})) throw Error("Simulated keyboard connection failed");
      setAutoApply(true);
      window.stale = JSON.stringify({...AE64GamepadModel.defaults(),mode:"off"});
      driverStorage.setItem(gamepadDraftKey, stale);
      window.calls = [];
      window.AE64GamepadProtocol = {...AE64GamepadProtocol, probe:async()=>calls.push("probe"),
        read:async()=>calls.push("read"), upload:async()=>calls.push("upload")};
    });
    for (const firmware of ["0.1.0.0", "0.1.3.0"]) {
      await page.evaluate(firmware => {
        state.hardware.info = {...state.hardware.info, firmware, customFirmware:null};
      }, firmware);
      await open();
      assert.equal(await page.locator("#gamepadDemo").isVisible(), true);
      assert.equal(await page.locator("#usbDeviceEnabled").isVisible(), false);
      assert.equal(await page.locator("#keyboard .bound").count(), 0);
      await assign();
      await page.selectOption("#outputMode", "mixed");
      await page.waitForTimeout(900);
      assert.equal(await page.locator("#keyboard .bound").count(), 1);
      assert.deepEqual(await page.evaluate(() => [calls, pendingChangeCount(), gamepadOverviewSnapshot().source,
        driverStorage.getItem(gamepadDraftKey) === stale, state.timers.autoApply]), [[],0,"none",true,null]);
      await page.click("#resetGamepadDemo");
      assert.equal(await page.locator("#keyboard .bound").count(), 0);
      await leave();
    }
    await page.evaluate(() => { saveUI.parked = {reason:"Different keyboard"}; });
    await open();
    await page.click('#controlPicker [data-control="LT"]');
    assert.equal(await page.locator("#keyboard .bound").count(), 1);
    assert.deepEqual(await page.evaluate(() => [saveUI.parked.reason, pendingGamepad,
      driverStorage.getItem(gamepadDraftKey) === stale]), ["Different keyboard",null,true]);
    await page.evaluate(() => { saveUI.parked = null; renderStatus(); });
    await page.click(".gp-help summary");
    await page.click("#openHardwareFirmware");
    await page.waitForFunction(() => !!firmwareView.prepared);
    await leave();
    // The live editor must use the verified board profile even when stale storage exists.
    await page.evaluate(() => {
      state.hardware.info = {...state.hardware.info, customFirmware:"0.20.1.0"};
      window.uploads = [];
      const caps = {verified:true, curvePoints:true, boardId:0x0030000a, protocolVersion:1,
        transports:{xinput:true}, persistent:true};
      window.AE64GamepadProtocol = {...AE64GamepadProtocol, probe:async()=>caps,
        updateProfileWriteLease:async()=>{}, upload:async(t,c)=>{uploads.push(clone(c));return caps;},
        read:async()=>{await new Promise(ok=>window.finishRead=ok);
          return {...caps, config:{...AE64GamepadModel.defaults(),mode:"mixed"}};}};
    });
    await page.click('#sideNav [data-page="gamepad"]');
    await page.waitForFunction(() => !!window.finishRead);
    assert.equal(await page.locator("#gamepadSetup").evaluate(el=>el.inert),true);
    await page.evaluate(() => {activeGamepadStudio.assignControl("A",40); finishRead();});
    await page.evaluate(() => activeGamepadStudio.ready);
    assert.equal(await page.locator("#tuningControl").textContent(), "LT");
    assert.equal(await page.locator("#keyboard .bound").count(), 6);
    assert.deepEqual(await page.evaluate(() => [pendingChangeCount(),uploads.length]),[0,0]);
    await page.click('#keyboard [data-key="40"]');
    await page.click('#controlPicker [data-control="A"]');
    await page.waitForFunction(() => uploads.length && !state.writeInFlight);
    assert.deepEqual(await page.evaluate(() => uploads.map(c => [c.mode,
      ...c.bindings.filter(b=>b.key!==null).map(b=>b.control+"="+b.key)])),
      [["mixed","LT=15","RT=17","LX-=29","LX+=31","LY-=30","LY+=16","A=40"]]);
    await leave();
    await page.evaluate(() => { window.AE64GamepadProtocol.read = async()=>{throw Error("Simulated timeout");}; });
    await open();
    await page.evaluate(() => activeGamepadStudio.assignControl("A",40));
    assert.deepEqual(await page.evaluate(() => [document.querySelector("#gamepadSetup").inert,
      pendingChangeCount(),uploads.length]), [true,0,1]);
    assert.deepEqual(errors, []);
    console.log(file, "Gamepad demo, profile isolation and read guards passed");
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge" });
  try {
    for (const file of ["index.html", "legacy/index.html"]) {
      await check(browser, file);
      await checkProfileIsolation(browser, file);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
