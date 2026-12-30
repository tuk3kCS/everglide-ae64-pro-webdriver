"use strict";
// Exercise both layouts against the real local assets, without WebHID or a server.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "..");
const modes = ["actuation", "rt", "switches", "remap", "advanced", "gamepad", "calibration", "deadZones", "rgb"];

// Project cached values into detached DOM. The mock has no HID methods.
async function cachedHardware(page) {
  const result = await page.evaluate(() => {
    state.page = "overview";
    state.transport = { connected: true };
    state.hardware.info = { firmware: "0.1.3.0", boardId: 0x0030000a, runMode: 0 };
    state.hardware.performance.clear();
    state.hardware.keycodes.clear();
    state.hardware.calibrationStatus.clear();
    state.hardware.advancedByKey.clear();
    state.dirty.performance.clear();
    const container = document.createElement("div");
    const show = (id, mode) => {
      state.profile.selected = id;
      inspectorUI.mode = mode;
      container.innerHTML = overviewPage();
      translateRenderedContent(container);
    };
    const warnings = () => Array.from(container.querySelectorAll("[data-inspector-warning]"),
      el => el.dataset.inspectorWarning);
    show(29, "calibration");
    const missing = {
      calibration: inspectorCalibration(29), warning: warnings().includes("calibration"),
      canReadLayers: Boolean(container.querySelector("[data-inspector-read]")),
      unknown: container.querySelector(".inspector-switch strong").textContent
    };
    for (let layer = 0; layer < 4; layer++) state.hardware.keycodes.set(layer + ":29", 4);
    for (const [id, mode] of [[29, 1], [30, 2]]) {
      const perf = state.profile.performance[id];
      perf.mode = mode;
      state.hardware.performance.set(id, { ...perf, calibrate: id === 29 ? 0 : 1 });
    }
    show(29, "rt");
    const markers = [29, 30].map(id => container.querySelector('[data-key="' + id + '"] span').textContent);
    const continuousLabel = state.translations[document.documentElement.lang]["firmware-page.ContinuousRapidTrigger"];
    const detailsMatch = () => container.querySelector(".inspector-details").textContent.includes(continuousLabel);
    const first = detailsMatch(), readComplete = !container.querySelector("[data-inspector-read]");
    show(30, "rt");
    const second = detailsMatch();
    state.hardware.info.customFirmware = "0.20.0.1";
    state.hardware.advancedByKey.set(29, { mode: 10, members: [30, 31] });
    const model = window.AE64GamepadModel;
    // Discard the preview draft from the preceding editor visit in this
    // isolated browser context so the mock's active assignment is visible.
    driverStorage.removeItem(gamepadDraftKey);
    Object.assign(gamepadOverview, { transport: state.transport, profileIndex: Number(state.profile.profileIndex),
      config: { ...model.defaults(), mode: "controller" } });
    show(29, "advanced");
    const inactive = warnings();
    state.hardware.info.customFirmware = "0.20.0.0";
    gamepadOverview.config.mode = "off";
    show(29, "advanced");
    const active = warnings();
    const space = keys.find(key => key.n === "Space");
    const saved = { enabled: true, effect: 0, colors: Array(136).fill("#000000") };
    nsLedSession = { transport: state.transport, profile: Number(state.profile.profileIndex),
      saved, draft: structuredClone(saved) };
    nsLedSession.draft.colors[68 + space.id + 4] = "#ff0000";
    show(space.id, "rgb");
    return { missing, markers, first, second, readComplete, inactive, active,
      unknown: state.translations[document.documentElement.lang]["inspector.unread"],
      changed: Array.from(container.querySelectorAll(".inspector-key.dirty"), node => Number(node.dataset.key)),
      space: space.id };
  });
  assert.deepEqual(result.missing, { calibration: null, warning: false, canReadLayers: true, unknown: result.unknown });
  assert.equal(result.readComplete, true);
  assert.deepEqual(result.markers, ["CRT", "RT"]);
  assert.deepEqual([result.first, result.second], [true, false]);
  assert.deepEqual(result.inactive.sort(), ["calibration", "controller", "dormant"]);
  assert.deepEqual(result.active, ["calibration"]);
  assert.deepEqual(result.changed, [result.space]);

  // The safe-mode notice belongs to the shell, so it must outlive the page.
  const notice = page.locator("#safeModeNotice");
  await page.evaluate(() => {
    nsLedSession = null;
    state.autoApply = false;
    state.hardware.powerOnSafeMode = { safe: true, reason: "esc-space" };
    render();
  });
  const safe = await page.evaluate(() => state.translations[state.language]["diagnostics.SafeModeFactoryUsb"]);
  for (const tab of ["overview", "keymap", "advanced", "overview"]) {
    await page.locator(`#sideNav [data-page="${tab}"]`).click();
    assert.equal(await page.evaluate(() => state.page), tab);
    assert.ok(await notice.isVisible());
    assert.ok((await notice.innerText()).includes(safe));
  }
  await page.evaluate(() => { state.transport = null; renderStatus(); });
  assert.equal(await notice.isVisible(), false);
}

async function exercise(browser, file) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 }, serviceWorkers: "block" });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => Object.defineProperty(navigator, "hid", { value: undefined }));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== "http://localhost" || route.request().method() !== "GET") return route.abort();
    const target = path.resolve(root, "." + decodeURIComponent(url.pathname));
    return target.startsWith(root + path.sep) && fs.statSync(target, { throwIfNoEntry: false })?.isFile()
      ? route.fulfill({ path: target }) : route.abort();
  });
  const panel = page.locator(".keyboard-inspector");
  const details = page.locator(".inspector-details");
  const key = id => page.locator(`.layout-board [data-key="${id}"]`);
  const mode = id => page.locator(`[data-inspector-mode="${id}"]`);
  const pending = page.locator('[data-inspector-warning="pending"]');
  const noCards = async () => assert.equal(await page.locator(".selected-key-card").count(), 0, file);
  const snapshot = () => page.evaluate(() => ({
    count: dirtyCount(), pending: [...state.dirty.performance],
    performance: JSON.stringify(state.profile.performance), keycodes: JSON.stringify(state.profile.keycodes)
  }));
  try {
    await page.goto("http://localhost/" + file);
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-locale-loading"));
    if (file === "index.html") await page.locator("#tryWorkspace").click();
    else await page.evaluate(() => openWorkspace());
    await page.locator('#sideNav [data-page="overview"]').click();
    await panel.waitFor();
    await page.waitForFunction(() => state.switchCatalogStatus === "ready");
    await noCards();
    assert.equal(await page.locator(".layout-board [data-key]").count(), 64);
    assert.equal(await pending.count(), 0);
    const initial = await snapshot();
    for (const id of [0, 16, 29, 40, 60, 63, 16]) {
      await key(id).click();
      assert.deepEqual(await page.evaluate(() => [selectedKey().id, ...state.selectedKeys]), [id, id]);
      assert.equal(await page.locator(".layout-board [data-key].selected").count(), 1);
      assert.ok((await details.innerText()).trim());
    }
    assert.deepEqual(await snapshot(), initial, "Inspecting keys must leave the working profile clean");

    // A converted profile should be discoverable even when a different key
    // is selected. Opening the warning does not stage a profile assignment.
    const original = await page.evaluate(() => {
      const prev = state.profile.performance[29];
      const { axisV2Id, axisRangeMax, axisCoefficient } = state.switchCatalog.find(row => row.scope === "converted");
      state.profile.performance[29] = { ...prev, axisV2Id, axisRangeMax, axisCoefficient };
      render();
      return prev;
    });
    await page.locator('[data-inspector-warning="converted"]').click();
    assert.equal(await mode("switches").getAttribute("aria-pressed"), "true");
    assert.equal(await page.evaluate(() => selectedKey().id), 29);
    assert.equal(await panel.locator(".inspector-key.dim").count(), 63);
    await page.locator('[data-inspector-warning=""]').click();
    assert.equal(await panel.locator(".inspector-key.dim").count(), 0);
    await page.evaluate(previous => { state.profile.performance[29] = previous; render(); }, original);
    await mode("remap").click();
    const tabs = page.locator(".layer-tabs [data-layer]");
    for (const tab of ["overview", "keymap", "advanced"]) {
      if (tab !== "overview") await page.locator(`#sideNav [data-page="${tab}"]`).click();
      assert.deepEqual(await tabs.allTextContents(), ["Main", "Fn1", "Fn2", "Fn3"]);
      for (const layer of [1, 2, 3, 0]) {
        await tabs.nth(layer).click();
        assert.equal(await tabs.nth(layer).getAttribute("aria-selected"), "true");
        assert.equal(await page.evaluate(() => state.profile.layer), layer);
        if (tab === "overview") assert.equal(await page.evaluate(() => selectedKey().id), 29);
      }
    }
    assert.ok(await page.locator(".advanced-configure-button.primary").first().isVisible());
    await page.locator('#sideNav [data-page="overview"]').click();
    assert.deepEqual(await snapshot(), initial);

    // Simulate an existing unsaved performance edit. Inspecting, translating or
    // navigating must neither commit it nor substitute the original threshold.
    await page.evaluate(() => {
      Object.assign(state.profile.performance[16], { mode: 0, normalPress: 1.37 });
      state.dirty.performance.add(16);
      render();
    });
    const edited = await snapshot();
    assert.deepEqual(edited.pending, [16]);
    await pending.click();
    assert.deepEqual(await panel.locator(".inspector-key:not(.dim)").evaluateAll(keys =>
      keys.map(key => Number(key.dataset.key))), [16]);
    assert.equal(await details.locator(".inspector-change").count(), 1);
    assert.equal(await page.evaluate(() => selectedKey().id), 16);
    await mode("rt").click();
    assert.equal(await panel.locator(".inspector-key.dim").count(), 0);
    const labels = new Set();
    for (const language of ["en", "vi", "pt-BR", "ru"]) {
      await page.locator(".language-select").first().selectOption(language, { force: true });
      assert.equal(await page.evaluate(() => document.documentElement.lang), language);
      await pending.first().waitFor();
      labels.add((await mode("actuation").innerText()).trim());
      for (const filter of modes) {
        await mode(filter).click();
        assert.equal(await mode(filter).getAttribute("aria-pressed"), "true", file + " " + filter);
        assert.equal(await page.locator('[data-inspector-mode][aria-pressed="true"]').count(), 1);
        assert.equal(await page.evaluate(() => selectedKey().id), 16);
        assert.doesNotMatch(await panel.innerHTML(), /⟦|⟧|\bNaN\b|\bundefined\b/);
        if (filter === "actuation") assert.match(await details.innerText(), /1[.,]37/);
      }
      assert.deepEqual(await snapshot(), edited, "Filter or language change affected the draft");
    }
    assert.equal(labels.size, 4, "Each shipped language should translate the actuation filter");
    await mode("actuation").click();
    await page.locator('[data-inspector-edit="performance"]').click();
    assert.deepEqual(await page.evaluate(() => [state.page, selectedKey().id, ...state.selectedKeys]),
      ["performance", 16, 16]);
    await noCards();
    await page.evaluate(() => {
      commitKeySelection(new Set([16, 17]), 16);
      render();
    });
    assert.equal(await page.locator(".selection-context kbd").count(), 2);
    assert.ok(await page.locator(".selection-mixed").isVisible());
    if (file === "index.html") await page.locator('#sideNav [data-view="switches"]').click();
    else await page.evaluate(() => { state.performanceWorkspace = "switches"; render(); });
    await page.locator(".switch-selector-summary").waitFor();
    await noCards();
    // Two keys can identify the same switch but use different response curves.
    // A single "current switch" card would hide that distinction.
    const mixedSwitches = await page.evaluate(() => {
      const perf = state.profile.performance;
      const previous = [perf[16], perf[17]];
      const { axisV2Id, axisRangeMax, axisCoefficient } = state.switchCatalog[0];
      try {
        for (const id of [16, 17]) perf[id] = { ...perf[id], axisV2Id, axisRangeMax, axisCoefficient };
        render();
        const same = document.querySelector(".switch-selector-summary").textContent;
        perf[17].axisCoefficient += 1;
        render();
        return {
          changed: same !== document.querySelector(".switch-selector-summary").textContent,
          selected: document.querySelectorAll('.switch-catalog-card[aria-pressed="true"]').length
        };
      } finally {
        [perf[16], perf[17]] = previous;
        render();
      }
    });
    assert.deepEqual(mixedSwitches, { changed: true, selected: 0 });
    await page.locator('#sideNav [data-page="keymap"]').click();
    await noCards();
    assert.deepEqual(await snapshot(), edited);
    for (const destination of ["switches", "keymap", "advanced", "gamepad", "lighting"]) {
      await page.locator('#sideNav [data-page="overview"]').click();
      await key(40).click();
      await details.locator(`[data-inspector-edit="${destination}"]`).click();
      assert.equal(await page.evaluate(() => state.page), destination === "switches" ? "performance" : destination);
      assert.equal(await page.evaluate(() => selectedKey().id), 40);
      if (destination === "switches") assert.equal(await page.evaluate(() => state.performanceWorkspace), "switches");
      if (destination === "gamepad") assert.equal(await page.evaluate(() => {
        const key = activeGamepadStudio.getSelection().key;
        return gamepadPhysicalKey(AE64GamepadModel.KEYS.find(k => k.id === key)).id;
      }), 40);
      if (destination === "lighting") assert.deepEqual(await page.evaluate(() =>
        [state.lightingTab, ...state.lightingSelectedKeys]), ["perKey", 40]);
    }
    assert.deepEqual(await snapshot(), edited);
    // A studio key has only a physical legend. Keep it visible even at widths
    // where the other boards hide their secondary assignment text.
    await page.locator('#sideNav [data-page="gamepad"]').click();
    const board = page.locator("#gamepadHardware #keyboard");
    await board.locator('[data-key="16"]').click();
    await page.locator('#controlPicker [data-control="LT"]').first().click();
    await board.locator('[data-key="17"]').click();
    assert.equal(await board.locator(".selected").getAttribute("data-key"), "17");
    assert.equal(await board.locator(".bound .controller-icon").count(), 1);
    if (file === "index.html") {
      assert.equal(await board.locator('[style*="--demo-color"]').count(), 63);
    }
    await page.setViewportSize({ width: 375, height: 810 });
    assert.equal(await board.locator(".physical-label:visible").count(), 64);
    assert.ok(await board.locator(".bound").evaluate(key => key.scrollHeight <= key.clientHeight + 1));
    await page.setViewportSize({ width: 1440, height: 920 });
    await cachedHardware(page);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge" });
  try {
    for (const file of ["index.html", "legacy/index.html"]) await exercise(browser, file);
    console.log("PASS Keyboard Inspector, all modes and languages, filters, pending edits, six shortcuts, cached hardware and Safe Mode in both layouts.");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
