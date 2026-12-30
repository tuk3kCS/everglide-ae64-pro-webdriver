"use strict";
// Exercise the actual pointer events and HID mapping packets without hardware.
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "..");
const mock = fs.readFileSync(path.join(root, "smoke-test.cjs"), "utf8").match(/class FakeDevice \{[\s\S]*?\n\}/)[0];

async function checkPickerLayout(page, edition) {
  await page.goto("http://localhost/" + edition);
  await page.waitForFunction(() => !document.documentElement.hasAttribute("data-locale-loading"));
  await page.evaluate(() => { openWorkspace(); state.page = "keymap"; render(); });
  const dialog = page.locator("#mappingPickerDialog");
  for (const [width, height] of [[1440, 960], [1024, 600], [375, 720]]) {
    await page.setViewportSize({ width, height });
    const gaps = await page.evaluate(() => ["advanced", "keymap"].map(section => {
      state.page = section;
      render();
      const bounds = selector => document.querySelector("#pageContent " + selector).getBoundingClientRect();
      const bottom = bounds(".layer-tabs").bottom;
      return { panel: bounds(".layout-board").top - bottom, keyboard: bounds(".keyboard-wrap").top - bottom };
    }));
    assert.equal(gaps[0].panel, 16, edition + " layer spacing at " + width);
    assert.deepEqual(gaps[1], gaps[0], edition + " Remap and Advanced keyboard spacing at " + width);
    await page.evaluate(() => { state.mappingSearch = ""; openMappingPicker(); });
    const bounds = await dialog.boundingBox();
    const check = async () => {
      assert.deepEqual(await dialog.boundingBox(), bounds, "Changing catalogs moved or resized the picker");
      assert.ok(await dialog.evaluate(d => {
        const footer = d.querySelector(".dialog-actions").getBoundingClientRect();
        return d.scrollHeight <= d.clientHeight + 1 && d.scrollWidth <= d.clientWidth + 1 &&
          footer.bottom <= innerHeight && footer.top >= 0 &&
          [...d.querySelectorAll(".mapping-picker-list button b")].every(name =>
            name.scrollHeight <= name.clientHeight + 1 && name.scrollWidth <= name.clientWidth + 1);
      }), "Footer and key names should fit without clipping");
    };
    for (const group of ["media", "mouse", "firmware", "lighting", "keyboard"]) {
      await dialog.locator('[data-mapping-picker-group="' + group + '"]').click();
      await check();
    }
    const last = dialog.locator("[data-mapping-picker-keycode]").last();
    await last.scrollIntoViewIfNeeded();
    await last.click({ trial: true });
    for (const group of ["function", "navigation", "numpad", "modifiers", "basic"]) {
      await dialog.locator('[data-mapping-keyboard-group="' + group + '"]').click();
      await check();
    }
    for (const query of ["a", "no_such_mapping", ""]) {
      await dialog.locator("#mappingPickerSearch").fill(query);
      await check();
    }
    await dialog.locator(".dialog-actions button").click();
  }
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge", headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1366, height: 850 } });
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    p.setDefaultTimeout(8000);
    await p.route("**/*", route => {
      const url = new URL(route.request().url());
      const file = path.resolve(root, "." + decodeURIComponent(url.pathname));
      return url.origin === "http://localhost" && file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()
        ? route.fulfill({ path: file }) : route.abort();
    });
    await p.addInitScript({ content: `
      ${mock}
      Object.defineProperty(navigator, "hid", {value: Object.assign(new EventTarget(), { getDevices: async () => [] })});
      window.keyboard = new class extends FakeDevice {
        written = new Map();
        async sendReport(id, bytes) {
          const packet = Array.from(bytes), token = packet.slice(2,5).join(":");
          if (packet[0] === 3 && packet[1] === 4) this.written.set(token, packet.slice(5,7));
          if (packet[0] === 3 && packet[1] === 3 && this.written.has(token))
            return this.reply([...packet.slice(0,5), ...this.written.get(token)]);
          return super.sendReport(id, bytes);
        }
      }();
    ` });
    await p.goto("http://localhost/index.html");
    assert.ok(await p.evaluate(async () => {
      showConnectionRecommendations = () => {};
      return connectKeyboard(keyboard, { silent: true });
    }));
    const nav = page => p.locator('#keyboardNavigation [data-page="' + page + '"]').first().click();
    await nav("keymap");
    const ids = await p.evaluate(() => Object.fromEntries(keys.map(k => [k.n, k.id])));
    const key = name => p.locator('.layout-board [data-key="' + ids[name] + '"]');
    const chosen = () => p.evaluate(() => selectedKeyIds().map(id => keys[id].n).join(""));
    const code = n => p.locator('[data-catalog-code="' + n + '"]').first();
    const drag = async (from, to, cancel = false) => {
      await key(from).scrollIntoViewIfNeeded();
      const a = await key(from).boundingBox(), b = await key(to).boundingBox();
      await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await p.mouse.down();
      await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 });
      assert.ok(await p.locator(".key-selection-marquee.active").isVisible());
      if (cancel) await p.evaluate(() => document.dispatchEvent(new PointerEvent("pointercancel", {pointerId:state.keySelectionDrag.pointerId})));
      await p.mouse.up();
    };
    await drag("E", "Q");
    assert.equal(await chosen(), "QWE");
    await key("W").click({ modifiers: ["Control"] });
    await key("R").click({ modifiers: ["Meta"] });
    assert.equal(await chosen(), "QER");
    await code(5).click();
    assert.equal(await chosen(), "QER");
    assert.ok(await p.evaluate(() => applyChanges()), await p.locator("#toast").innerText());
    assert.deepEqual(await p.evaluate(() => [...keyboard.written].sort()), await p.evaluate(() =>
      keys.filter(k => ["Q","E","R"].includes(k.n)).map(k => ["0:" + position(k).row + ":" + position(k).col,[5,0]]).sort()));
    assert.equal(await p.locator('[data-catalog-group="basic"] [data-catalog-code]').first().innerText(), "Unassigned");
    const search = p.locator("#reloadedRemapSearch");
    for (const query of ["empty key", "Unassigned"]) {
      await search.fill(query);
      assert.equal(await code(0).isVisible(), true);
      assert.equal(await code(1).isVisible(), false);
    }
    await code(0).click();
    await search.fill("");
    assert.ok(await p.evaluate(() => applyChanges()), await p.locator("#toast").innerText());
    assert.deepEqual(await p.evaluate(() => [...keyboard.written.values()]), [[0,0],[0,0],[0,0]]);
    assert.equal(await key("Q").locator(".mapped").innerText(), "None");
    await drag("Q","S");
    assert.equal(await chosen(), "QWAS");
    await drag("T","Y",true);
    assert.equal(await chosen(), "QWAS");
    await p.keyboard.down("Control");
    await drag("T", "Y");
    await p.keyboard.up("Control");
    assert.equal(await chosen(), "QWTYAS");
    await p.click('[data-layer="2"]');
    await p.click("#openMappingPicker");
    assert.equal(await p.locator("#mappingPickerTitle").innerText(), "Map 6 keys");
    await p.locator("#mappingPickerSearch").fill("Unassigned");
    await p.locator('[data-mapping-picker-keycode="0"]').click();
    assert.deepEqual(await p.evaluate(() => selectedKeyIds().map(id => resolvedLayerKeycode(keys[id],2))), Array(6).fill(0));
    await p.click("#openMappingPicker");
    await p.locator("#mappingPickerSearch").fill("");
    await p.locator('[data-mapping-picker-keycode="6"]').first().click();
    const mapped = () => p.evaluate(() => selectedKeyIds().map(id => state.profile.keycodes[state.profile.layer][id]));
    assert.deepEqual(await mapped(), Array(6).fill(6));
    await p.locator("#toast.show").waitFor({ state: "detached" });
    await key("T").evaluate(k => k.scrollIntoView({ block: "center", behavior: "instant" }));
    await code(7).dragTo(key("T"));
    assert.deepEqual(await mapped(), Array(6).fill(7));
    await p.click("#resetKeycode");
    assert.ok(await p.evaluate(() => selectedKeyIds().every(id => state.profile.keycodes[2][id] === defaultKeycode(keys[id]))));
    await code(8).dragTo(key("X"));
    assert.equal(await chosen(), "X");
    assert.deepEqual(await mapped(), [8]);
    // Simulate a saved Main X = Fn2 trigger with transparent higher layers.
    await drag("X", "C");
    const before = await mapped();
    await p.evaluate(id => state.hardware.keycodes.set("0:" + id, 0xf102), ids.X);
    await code(0).click();
    assert.match(await p.locator("#toast").innerText(), /X activates Fn2/);
    assert.deepEqual(await mapped(), before);
    await p.click("#openMappingPicker");
    await p.locator("#mappingPickerSearch").fill("Unassigned");
    await p.locator('[data-mapping-picker-keycode="0"]').click();
    assert.equal(await p.locator("#mappingPickerDialog").isVisible(), false);
    assert.deepEqual(await mapped(), before);
    await nav("performance");
    await drag("W", "R");
    await nav("keymap");
    assert.equal((await chosen()).length, 1);
    await key("A").click();
    assert.equal(await chosen(), "A");
    for (const edition of ["index.html", "legacy/index.html"]) await checkPickerLayout(p, edition);
    assert.deepEqual(errors, []);
    console.log("PASS Remap rectangle, modifiers, HID writes, layers, both catalogs, picker sizing in both editions, drops, reset and selection isolation.");
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
