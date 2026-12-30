"use strict";
// Exercise both UIs in an isolated browser. No keyboard permission or live controller is needed.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../..");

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
    await page.setViewportSize({ width: 375, height: 840 });
    await page.locator(".control-action").first().waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll(".control-action")].every(el => el.scrollWidth <= el.clientWidth + 1)));
    assert.deepEqual(errors, []);
    console.log(file, "Gamepad workspace passed");
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge" });
  try {
    for (const file of ["index.html", "legacy/index.html"]) await check(browser, file);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
