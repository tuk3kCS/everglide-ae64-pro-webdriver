"use strict";
// Offline browser exercise for the main, legacy and About documents.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "..");
const xml = fs.readFileSync(path.join(root, "languages.xml"), "utf8");
const sample = xml.replace("</translations>", [
  '<language code="fr-CA" name="Français">',
  '<string key="index.TryOutReloaded">Essayer &lt;b&gt; &amp; tester</string>',
  '<string key="language">Langue</string>',
  '<string key="profileNumber">Wrong {1}</string>',
  '<string key="panels.SwappedAndInMyProfiles">{1} puis {0}</string>',
  '</language></translations>'
].join(""));
async function main() {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge" });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
    page.setDefaultTimeout(6500);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    let source = sample;
    await page.addInitScript(() => Object.defineProperty(navigator, "hid", { value: undefined }));
    await page.route("**/*", route => {
      const u = new URL(route.request().url());
      if (u.origin !== "http://localhost") return route.abort();
      if (u.pathname === "/languages.xml") return route.fulfill({ body: source, contentType: "application/xml" });
      const file = path.resolve(root, "." + decodeURIComponent(u.pathname));
      return file.startsWith(root + path.sep) && fs.statSync(file, { throwIfNoEntry: false })?.isFile()
        ? route.fulfill({ path: file }) : route.abort();
    });
    const open = async file => {
      await page.goto("http://localhost/" + file);
      await page.waitForFunction(() => !document.documentElement.hasAttribute("data-locale-loading"));
    };
    const choose = code => page.locator(".language-select").first().selectOption(code, { force: true });
    const noLeaks = async () => {
      const leaks = await page.evaluate(() => {
        const html = document.body.cloneNode(true);
        html.querySelectorAll("script,style,pre,code,textarea").forEach(el => el.remove());
        return html.innerHTML.match(/.{0,15}⟦.{0,58}/g)?.slice(0, 6) || [];
      });
      assert.deepEqual(leaks, []);
    };
    await open("index.html");
    assert.equal(await page.locator("#tryWorkspace").textContent(), "Try out Reloaded");
    const keys = new Set(await page.evaluate(() => Object.keys(state.translations.en)));
    const sources = ["app.js", "protocol.js", "index.html", "legacy/index.html", "about.html"];
    for (const dir of ["js", "v2"]) {
      for (const name of fs.readdirSync(path.join(root, dir), { recursive: true }))
        if (name.endsWith(".js")) sources.push(path.join(dir, name));
    }
    for (const file of sources) {
      const code = fs.readFileSync(path.join(root, file), "utf8");
      for (const match of code.matchAll(/⟦([\w.-]+)(?=[⟧¦])|\bt\("([\w.-]+)"\)|data-locale-title="([\w.-]+)"/g)) {
        const key = match[1] || match[2] || match[3];
        if (key !== ".literal") assert.ok(keys.has(key), file + " references missing " + key);
      }
    }
    const releases = JSON.parse(fs.readFileSync(path.join(root, "firmware/catalog.json"), "utf8"));
    for (const entry of releases.firmwares.concat(releases.factoryReleases)) {
      const prefix = "release." + entry.id + ".";
      if (entry.description) assert.ok(keys.has(prefix + "description"), entry.id);
      entry.changelog?.forEach((_, i) => assert.ok(keys.has(prefix + "change" + i), entry.id));
    }
    await choose("vi");
    assert.equal(await page.locator("#tryWorkspace").textContent(), "Dùng thử Reloaded");
    assert.equal(await page.evaluate(() => AE64Locale.resolve("⟦pages.Change¦2¦⟦state.staged⟧¦⟦grammar.pluralSuffix⟧⟧")), "2 thay đổi chờ áp dụng");
    for (const code of ["vi", "ru", "pt-BR"]) {
      const parsed = await page.evaluate(code => Object.keys(state.translations[code]), code);
      assert.deepEqual(new Set(parsed), keys, code + " runtime key / placeholder parity");
    }
    await choose("fr-CA");
    assert.equal(await page.locator("#tryWorkspace").textContent(), "Essayer <b> & tester");
    assert.equal(await page.locator("#tryWorkspace b").count(), 0);
    assert.equal(await page.locator("#legacyModeLink").textContent(), "Legacy mode");
    assert.equal(await page.evaluate(() => AE64Locale.format("profileNumber", 2)), "Profile 2");
    assert.equal(await page.evaluate(() => AE64Locale.resolve("⟦panels.SwappedAndInMyProfiles¦A¦B⟧")), "B puis A");
    await page.reload();
    await page.waitForFunction(() => document.documentElement.lang === "fr-CA");
    await page.locator("#tryWorkspace").click();
    const name = "Settings ¦ ⟦cancel⟧";
    await page.evaluate(value => {
      state.hardware.configNames[0] = value;
      renderToolbar();
      document.querySelector("#quickProfileName").value = value;
    }, name);
    for (const lang of ["vi", "pt-BR", "ru", "en", "fr-CA"]) {
      await choose(lang);
      assert.equal(await page.locator("#quickProfileName").inputValue(), name);
      assert.equal(await page.locator('#quickProfileSelect option[value="0"]').textContent(), name);
      assert.equal(await page.evaluate(() => state.hardware.configNames[0]), name);
    }
    await page.evaluate(() => { state.hardware.configNames[0] = "Settings"; renderToolbar(); });
    for (const file of ["index.html", "legacy/index.html"]) {
      await open(file);
      if (file === "index.html") await page.locator("#tryWorkspace").click();
      else await page.evaluate(() => openWorkspace());
      for (const lang of ["vi", "ru", "pt-BR", "en"]) {
        await choose(lang);
        assert.equal(await page.evaluate(() => document.documentElement.lang), lang);
        for (const name of ["overview", "performance", "lighting", "keymap", "advanced", "gamepad", "firmware", "diagnostics", "settings"]) {
          await page.evaluate(tab => { state.page = tab; render(); }, name);
          if (name === "lighting") {
            const live = page.locator("#lightingLive");
            assert.equal(await live.isChecked(), true);
            if (lang === "vi") {
              await live.uncheck();
              await page.evaluate(() => {
                state.page = "overview"; render();
                state.page = "lighting"; render();
              });
              assert.equal(await live.isChecked(), false);
              await live.check();
            }
          }
          await noLeaks();
        }
        if (file === "index.html") await page.locator('#sideNav .sidebar [data-view="quick"]').click();
        else await page.evaluate(() => { state.page = "performance"; state.performanceWorkspace = "tuning"; render(); });
        await page.evaluate(() => {
          commitKeySelection(new Set([15,16]), 16);
          Object.assign(state.profile.performance[15], state.profile.performance[16], {mode:0, normalPress:1});
          Object.assign(state.profile.performance[16], {mode:0, normalPress:2});
          render();
        });
        const mixed = page.locator(".selection-context .selection-mixed");
        assert.ok(await mixed.isVisible());
        await noLeaks();
        await page.fill("#actuationDistance", "1.5");
        assert.equal(await mixed.isVisible(), false, "A shared value should remove the mixed marker without rerendering");
        await page.evaluate(() => state.dirty.performance.clear());
        if (file === "index.html") await page.locator('#sideNav [data-view="switches"]').click();
        else await page.evaluate(() => {
          state.page = "performance";
          state.performanceWorkspace = "switches";
          render();
        });
        const selectedScopes = page.locator('[data-switch-scope][aria-pressed="true"]');
        assert.deepEqual(await selectedScopes.evaluateAll(buttons => buttons.map(b => b.dataset.switchScope)),
          ["ae64", "shared", "high"]);
        const row = page.locator(".switch-selection-row");
        await row.waitFor();
        await page.evaluate(() => {
          commitKeySelection(new Set([15,16]), 16);
          const entry = state.switchCatalog.find(item => item.image && !item.origin);
          for (const id of state.selectedKeys) {
            for (const field of ["axisV2Id", "axisRangeMax", "axisCoefficient"])
              state.profile.performance[id][field] = entry[field];
          }
          render();
        });
        assert.equal(await row.locator(".switch-selector-summary .selection-context kbd").count(), 2);
        assert.equal(await row.locator(".switch-card-media img").count(), 1);
        assert.equal(await page.locator(".selected-key-card").count(), 0);
        assert.ok(await row.evaluate(el => {
          const panel = el.closest(".performance-tuning");
          const width = panel.style.width;
          panel.style.width = "350px";
          const summary = el.querySelector(".switch-selector-summary");
          const fits = el.scrollWidth <= el.clientWidth + 1 && summary.scrollWidth <= summary.clientWidth + 1;
          panel.style.width = width;
          return fits;
        }));
        await page.evaluate(() => { state.profile.performance[15].axisCoefficient++; render(); });
        assert.equal(await row.locator(".switch-card-media").count(), 0);
        assert.equal(await page.locator(".switch-catalog-card.active").count(), 0);
        assert.match(await row.locator(".switch-selector-summary > b").innerText(), /2/);
        if (lang === "en") {
          // A mixed selection has no current switch. Inspect-only rows also have no assignable ID.
          const allSources = page.locator('[data-switch-scope="all"]');
          const cards = page.locator(".switch-catalog-card");
          assert.equal(await allSources.textContent(), "All 383");
          await allSources.click();
          assert.equal(await cards.count(), 383);
          assert.equal(await selectedScopes.count(), 6);
          assert.equal(await page.locator(".switch-catalog-card.active").count(), 0);
          await allSources.press("Space");
          assert.equal(await selectedScopes.count(), 0);
          assert.equal(await cards.count(), 0);
          assert.ok(await page.locator(".switch-catalog-empty").isVisible());
          assert.ok(await page.locator("#switchSearch").isHidden());
          await allSources.click();
          assert.equal(await cards.count(), 383);
          for (const group of ["converted", "unsupported"]) await page.click(`[data-switch-scope="${group}"]`);
          assert.equal(await cards.count(), 355);
          const query = page.locator("#switchSearch");
          await query.fill("aurora");
          await query.press("Home");
          await page.keyboard.type("ab");
          assert.equal(await query.inputValue(), "abaurora");
          await query.fill("");
          await page.locator('[data-switch-brand="Huano"]').press("Enter");
          assert.equal(await page.locator("[data-switch-brand]:focus").getAttribute("data-switch-brand"), "Huano");
          await page.locator('[data-switch-brand="all"]').press("Enter");
          assert.equal(await cards.count(), 355);
        }
        await page.evaluate(() => { state.profile.performance[15].axisCoefficient--; render(); });
        const panel = page.locator("#switchReference");
        assert.ok(await panel.evaluate(el => el.matches(".switch-reference:last-child") &&
          el.previousElementSibling.matches(".switch-donor") &&
          el.previousElementSibling.previousElementSibling.matches(".switch-selector-note")));
        const before = await page.evaluate(() => [state.dirty.performance.size, JSON.stringify(state.profile.performance)]);
        if (!await panel.evaluate(el => el.open)) await panel.locator(":scope > summary").click();
        await panel.locator(".reference-results article").first().waitFor();
        const select = panel.locator("select"), search = panel.locator("input");
        await select.selectOption("1ca6:3009");
        await search.fill("哪吒轴");
        assert.match(await panel.locator(".reference-results").innerText(), /哪吒轴/);
        await select.selectOption("1ca6:300a");
        assert.equal(await panel.locator("article").count(), 0);
        await search.fill("");
        await panel.locator("[data-next]").click();
        assert.equal(await panel.locator("article").count(), 24);
        await panel.locator("[data-prev]").click();
        await select.selectOption("");
        await search.fill("#4240");
        const greenStem = '[data-axis-v2-id="4240"] .switch-placeholder';
        await page.waitForFunction(selector =>
          document.querySelector(selector + " use")?.getBBox().width > 0, greenStem);
        for (const icon of [page.locator(greenStem), panel.locator("article .switch-placeholder")]) {
          assert.equal(await icon.evaluate(svg => svg.style.getPropertyValue("--switch-stem")), "#defccb");
        }
        assert.equal(await page.locator('[data-axis-v2-id="5152"] .switch-placeholder')
          .evaluate(svg => svg.style.getPropertyValue("--switch-stem")), "");
        await search.fill("#4112");
        assert.equal(await panel.locator("article").count(), 1);
        const refPhoto = panel.locator("article img");
        const stem = await refPhoto.getAttribute("data-switch-image");
        await refPhoto.dispatchEvent("error");
        assert.equal(await panel.locator("article .switch-placeholder")
          .evaluate(svg => svg.style.getPropertyValue("--switch-stem")), stem);
        await search.fill("0030000a");
        assert.match(await panel.locator(".reference-meta span").innerText(), /76/);
        await search.fill("Babao L");
        assert.match(await panel.locator(".reference-results").innerText(), /WS Babao L/);
        await search.fill("");
        assert.equal(await panel.locator("[data-axis-v2-id]").count(), 0);
        assert.equal(await page.locator("[data-axis-v2-id]").count(), 355);
        assert.equal(await page.locator(".switch-catalog-card .switch-warning").count(), 273);
        assert.equal(await page.locator('[data-axis-v2-id="4112"] .switch-warning').count(), 0);
        const hideDuplicates = page.locator("#hideSwitchDuplicates");
        const tip = page.locator("#switchOriginTip");
        assert.equal(await hideDuplicates.isChecked(), true);
        assert.ok(await page.locator(".switch-scopes #switchSearch").evaluate(el =>
          el.nextElementSibling.matches(".switch-duplicates") &&
          Math.abs(el.nextElementSibling.getBoundingClientRect().right -
            el.closest(".switch-scopes").getBoundingClientRect().right) < 2));
        for (const id of ["ae64", "shared", "high", "converted", "unsupported"]) {
          const sourceButton = page.locator(`[data-switch-scope="${id}"]`);
          await sourceButton.hover();
          await tip.waitFor({state:"visible"});
          const help = await sourceButton.getAttribute("aria-description");
          assert.ok(help.length > 30 && !help.includes("⟦"));
          assert.ok((await tip.textContent()).endsWith(help));
        }
        if (lang === "en") {
          await page.mouse.move(0,0);
          await page.locator('[data-switch-scope="all"]').focus();
          await page.keyboard.press("Tab");
          await tip.waitFor({state:"visible"});
          assert.match(await tip.innerText(), /Original factory profiles/);
          await page.keyboard.press("Escape");
          await tip.waitFor({state:"hidden"});
          for (const [brand, ids] of [
            ["OKT", [12704, 12720]], ["TTC", [14864]], ["Unionwell / Greetech", [13552, 13568, 14080]],
            ["Haimu", [13216, 15488]], ["Hejin", [15984, 16000, 20288]],
          ]) {
            await page.click('[data-switch-brand="' + brand + '"]');
            for (const id of ids) assert.equal(await page.locator('[data-axis-v2-id="' + id + '"]').count(), 1);
          }
          await page.click('[data-switch-brand="all"]');
          for (const [query, expected] of [
            ["Owlab Ti HE", [12400]], ["#16832", [16832]],
            ["GravaStar UFO", [13232, 20064, 20080]],
            ["Starry Pupil", [16400, 18560]], ["Aurora Magnetic", [15200, 15792]],
          ]) {
            await page.fill("#switchSearch", query);
            assert.deepEqual(await page.locator("[data-axis-v2-id]").evaluateAll(cards =>
              cards.map(card => Number(card.dataset.axisV2Id)).sort((a,b) => a-b)), expected);
          }
          assert.match(await page.locator('[data-axis-v2-id="15200"] em').innerText(), /C\s*22944/);
          assert.match(await page.locator('[data-axis-v2-id="15792"] em').innerText(), /C\s*18688/);
          await page.fill("#switchSearch", "RX-0183 Magnetic");
          assert.equal(await page.locator('[data-axis-v2-id="15456"] b').innerText(), "Raesha RX-0183 Magnetic");
          const rxImage = page.locator('[data-axis-v2-id="15456"] img');
          await rxImage.scrollIntoViewIfNeeded();
          await rxImage.evaluate(img => img.decode());
          assert.ok(await rxImage.evaluate(img => img.naturalWidth > 0));
          await page.fill("#switchSearch", "Blue Porcelain");
          const blueWhite = page.locator('[data-axis-v2-id="18688"]');
          assert.equal(await blueWhite.locator("b").innerText(), "Custom Magnetic Blue-white");
          assert.match(await blueWhite.locator("em").innerText(), /Keydous/);
          await blueWhite.locator("img").evaluate(img => img.decode());
          await page.fill("#switchSearch", "");
          await hideDuplicates.click();
          assert.equal(await page.locator(".switch-catalog-card").count(), 390);
          const urTab = page.locator('[data-switch-brand="UR Studio"]');
          assert.equal(await urTab.textContent(), "UR Studio 6");
          assert.equal(await page.locator('[data-switch-brand="UGAMING"]').textContent(), "UGAMING 2");
          assert.equal(await page.locator('[data-switch-brand="Huano"]').textContent(), "Huano 9");
          assert.equal(await page.locator('[data-switch-brand="Preflow"]').textContent(), "Preflow 6");
          assert.equal(await page.locator('[data-switch-brand="Outemu"]').textContent(), "Outemu 8");
          await page.locator(".switch-warning").first().hover();
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
          assert.ok(await page.locator("#switchOriginTip").isVisible());
          assert.equal(await page.locator('[data-switch-brand="KaiHua"]').count(), 0);
          await page.click('[data-switch-brand="Kailh"]');
          await page.fill("#switchSearch", "kaihua");
          assert.equal(await page.locator(".switch-catalog-card").count(), 16);
          await page.click('[data-switch-brand="all"]');
          await page.fill("#switchSearch", "#18560");
          const caution = page.locator(".switch-warning");
          await caution.hover();
          assert.match(await page.locator("#switchOriginTip").innerText(), /^Imported\s+Copied unchanged from another keyboard/);
          await caution.click();
          assert.deepEqual(await page.evaluate(() => [state.dirty.performance.size, JSON.stringify(state.profile.performance)]), before);
          const toggle = async (group, total, active) => {
            await page.click(`[data-switch-scope="${group}"]`);
            const pressed = await page.locator(".switch-scopes [aria-pressed=true]").evaluateAll(
              buttons => buttons.map(button => button.dataset.switchScope));
            assert.deepEqual(pressed, active);
            const ids = await page.locator(".switch-catalog-card").evaluateAll(cards => cards.map(card => card.dataset.axisV2Id ?? card.dataset.inspectId));
            assert.equal(ids.length, total);
            assert.equal(new Set(ids).size, total);
          };
          const all = ["all", "ae64", "shared", "high", "converted", "unsupported"];
          assert.deepEqual(await page.locator(".switch-scopes button").allTextContents(),
            ["All 422", "Native 82", "Imported 191", "Imported · High confidence 117", "Estimated 1", "Unverified 31"]);
          await toggle("all", 422, all);
          await hideDuplicates.click();
          assert.equal(await page.locator(".switch-catalog-card").count(), 383);
          assert.equal(await page.locator("[data-inspect-id]").count(), 27);
          assert.equal(await page.locator('[data-axis-v2-id="13665"]').count(), 1);
          // The alternate Ice Shine has a different coefficient. Preserve both.
          assert.equal(await page.locator('[data-inspect-id="13664"]').count(), 1);
          assert.equal(await page.locator('[data-inspect-id="4129"]').count(), 0);
          await page.fill("#switchSearch", "#4129");
          assert.equal(await page.locator('[data-inspect-id="4129"]').count(), 1);
          await page.fill("#switchSearch", "#13664");
          assert.equal(await page.locator('[data-inspect-id="13664"]').count(), 1);
          await page.fill("#switchSearch", "");
          await hideDuplicates.click();
          assert.deepEqual(await page.evaluate(() => [state.dirty.performance.size, JSON.stringify(state.profile.performance)]), before);
          assert.equal(await page.locator("[data-axis-v2-id]").count(), 391);
          assert.equal(await page.locator("[data-inspect-id]").count(), 31);
          assert.equal(await page.locator("[data-inspect-id][data-axis-v2-id]").count(), 0);
          assert.equal(await page.locator('[data-switch-brand="AUSDOM"], [data-switch-brand="BGX"]').count(), 0);
          assert.equal(await page.locator('[data-switch-brand="Wooting"]').count(), 1);
          for (const [brand, total, unique, inspectId] of [
            ["UR Studio", 7, 5, 13809], ["Huano", 10, 9, 16401], ["Outemu", 8, 6], ["LEOBOG", 6, 6], ["EWEADN", 8, 8], ["UGAMING", 2, 2], ["OKT", 3, 3],
            ["Preflow", 6, 6], ["Owlab", 3, 1], ["GravaStar", 6, 3],
            ["Haimu", 4, 4], ["Hejin", 3, 3],
          ]) {
            await page.locator('[data-switch-brand="' + brand + '"]').click();
            assert.equal(await page.locator(".switch-catalog-card").count(), total);
            if (inspectId) assert.equal(await page.locator('[data-inspect-id="' + inspectId + '"]').count(), 1);
            await hideDuplicates.click();
            assert.equal(await page.locator(".switch-catalog-card").count(), unique);
            await hideDuplicates.click();
          }
          await page.click('[data-switch-brand="other"]');
          await page.fill("#switchSearch", "ausdom");
          assert.equal(await page.locator(".switch-catalog-card").count(), 1);
          assert.equal(await page.locator('[data-axis-v2-id="15040"] b').innerText(), "AUSDOM Cloud Magnetic");
          assert.match(await page.locator(".switch-catalog-card em").first().innerText(), /AUSDOM/);
          await page.fill("#switchSearch", "");
          await page.click('[data-switch-brand="GravaStar"]');
          assert.equal(await page.locator(".switch-catalog-card").count(), 6);
          await page.fill("#switchSearch", "ZLXQ");
          assert.equal(await page.locator(".switch-catalog-card").count(), 4);
          assert.equal(await page.locator('[data-switch-scope="all"]').getAttribute("aria-pressed"), "false");
          assert.equal(await page.locator('[data-switch-brand="GravaStar"] span').textContent(), "4");
          await toggle("all", 422, all);
          await toggle("all", 0, []);
          await toggle("all", 422, all);
          assert.equal(await page.locator(".switch-converted").count(), 1);
          assert.equal(await page.locator('.switch-warning[data-origin="shared"]').count(), 191);
          assert.equal(await page.locator('.switch-warning[data-origin="converted"]').count(), 1);
          assert.equal(await page.locator('.switch-warning[data-origin="high"]').count(), 117);
          const high = page.locator('[data-axis-v2-id="4736"] .switch-warning');
          await high.hover();
          assert.match(await tip.innerText(), /High confidence.*\s+Original settings retained.*\s+AGX61Ultra · 74 of 76/);
          await toggle("ae64", 340, ["shared","high","converted","unsupported"]);
          await toggle("converted", 339, ["shared","high","unsupported"]);
          await toggle("high", 222, ["shared","unsupported"]);
          await toggle("shared", 31, ["unsupported"]);
          const unsupported = require("../assets/hall-effect-switches/extensions.json").unsupported;
          const keyboardIcons = page.locator('.switch-inspect .switch-warning[data-origin="unsupported"]');
          assert.equal(await keyboardIcons.count(), 31);
          for (const { id, boards } of unsupported) {
            const icon = page.locator(`[data-inspect-id="${id}"] [data-origin="unsupported"]`);
            const labels = boards.map(({ label, usb }) => label.includes(usb) ? label : `${label} · ${usb}`);
            const expected = [`Keyboards listing this profile (${boards.length})`, ...labels].join("\n");
            assert.equal(await icon.getAttribute("aria-label"), expected);
            assert.equal(await icon.getAttribute("data-tooltip"), expected);
          }
          const longest = page.locator('[data-inspect-id="13664"] [data-origin="unsupported"]');
          await longest.hover();
          await tip.waitFor({state:"visible"});
          assert.equal(await tip.textContent(), await longest.getAttribute("data-tooltip"));
          const bounds = await tip.boundingBox();
          assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= page.viewportSize().height);
          await longest.click();
          assert.equal(await page.locator("#switchInspection li").count(), 17);
          await page.keyboard.press("Escape");
          assert.deepEqual(await page.evaluate(() => [state.dirty.performance.size, JSON.stringify(state.profile.performance)]), before);
          for (const [id, reason] of [[4113, "#4112"], [17264, "No switches"]]) {
            await page.fill("#switchSearch", "#" + id);
            await page.click(`[data-inspect-id="${id}"]`);
            const info = page.locator("#switchInspection");
            assert.ok(await info.isVisible());
            assert.ok((await info.innerText()).includes(reason));
            assert.ok(await info.locator("li").count());
            assert.equal(await page.evaluate(id => switchCatalogEntry(id) == null, id), true);
            if (id === 4113) await page.keyboard.press("Escape");
            else await info.locator("button").click();
            await info.waitFor({state:"hidden"});
          }
          await page.fill("#switchSearch", "");
          for (const id of [22752,22768]) {
            await page.click('[data-inspect-id="' + id + '"]');
            assert.match(await page.locator("#switchInspection").innerText(), /uncertain identity/);
            await page.keyboard.press("Escape");
            await page.evaluate(id => assignSwitchProfile(id), id);
          }
          await toggle("shared", 222, ["shared","unsupported"]);
          await toggle("unsupported", 191, ["shared"]);
          await toggle("shared", 0, []);
          assert.ok(await page.locator(".switch-catalog-empty").isVisible());
          await toggle("ae64", 82, ["ae64"]);
          await toggle("converted", 83, ["ae64","converted"]);
          await toggle("high", 200, ["ae64","high","converted"]);
          await toggle("shared", 391, ["ae64","shared","high","converted"]);
          await toggle("unsupported", 422, all);
          await page.selectOption("#switchDonor", "1ca6:030f");
          assert.equal(await page.locator(".switch-catalog-card").count(), 305);
          assert.equal(await page.locator('[data-switch-scope="all"]').textContent(), "All 422");
          assert.equal(await page.locator('[data-switch-scope="all"]').getAttribute("aria-pressed"), "false");
          assert.equal(await page.locator("[data-axis-v2-id]").count(), 274);
          const alt = page.locator('[data-axis-v2-id="4736"]');
          assert.match(await alt.innerText(), /3\.200/);
          const confirmation = page.waitForEvent("dialog").then(async dialog => {
            const message = dialog.message();
            await dialog.dismiss();
            return message;
          });
          await alt.click();
          assert.match(await confirmation, /3200.*20926/);
          await toggle("all", 422, all);
          await toggle("unsupported", 391, ["ae64","shared","high","converted"]);
          await toggle("ae64", 309, ["shared","high","converted"]);
          await toggle("shared", 118, ["high","converted"]);
          await toggle("high", 1, ["converted"]);
          await page.selectOption("#switchDonor","1ca6:6003");
          assert.equal(await page.locator("[data-axis-v2-id]").count(), 1);
          await page.locator(".switch-warning").hover();
          assert.match(await page.locator("#switchOriginTip").innerText(), /^Estimated\s+Experimental estimate/);
          assert.match(await page.locator("#switchOriginTip").innerText(), /3600 → 3720.*One shared switch/);
          page.once("dialog", dialog => dialog.dismiss());
          await page.locator('[data-axis-v2-id="17280"]').click();
          assert.deepEqual(await page.evaluate(() => [state.dirty.performance.size, JSON.stringify(state.profile.performance)]), before);
          const cases = await page.evaluate(() => {
            const row = switchCatalogEntry(17280);
            const raw = { ...row, axisRangeMax:3600 };
            const other = { ...row, axisCoefficient:14335 };
            const check = {mode:0,normalPress:1,normalRelease:0,pressDeadStroke:0,releaseDeadStroke:0};
            return [switchCatalogEntry(17280,raw) === null, switchCatalogEntry(17280,row)?.axisRangeMax,
              ...[raw,other].map(candidate => performanceReadbackComparison({...check,...row},{...check,...candidate},true).valid)];
          });
          assert.deepEqual(cases,[true,3720,false,false]);
          await page.selectOption("#switchDonor","");
          await toggle("all", 422, all);
          await toggle("converted", 421, ["ae64", "shared", "high", "unsupported"]);
          await toggle("unsupported", 390, ["ae64", "shared", "high"]);
          // Weak unchanged donors are inspect-only. The same stored triple
          // keeps its stronger evidence when browsing a different source.
          await page.selectOption("#switchDonor","1ca6:0311");
          assert.equal(await page.locator('[data-inspect-id="4736"]').count(),1);
          assert.equal(await page.locator('[data-axis-v2-id="4736"]').count(),0);
          await page.locator('[data-inspect-id="4736"]').click();
          assert.match(await page.locator("#switchInspection").innerText(), /Too few matching profiles/);
          await page.keyboard.press("Escape");
          const policy = await page.evaluate(() => {
            const current = switchCatalogEntry(4736);
            const adjusted = switchForBoard(current, "1ca6:030f");
            const uncertain = switchCatalogEntry(22752);
            const stored = switchCatalogEntry(4736,current);
            const native = [13665,13681].map(id => switchCatalogEntry(id));
            const rows = [...native,current,adjusted,switchCatalogEntry(17280),uncertain];
            return {scope:stored.scope, restored:rows.map(migrationSwitchAllowed),
              valid:rows.map(r=>{try {verifyStagedSwitch(r);return true;} catch{return false;}})};
          });
          assert.deepEqual(policy,{scope:"high",restored:[true,true,true,false,false,false],
            valid:[true,true,true,true,true,false]});
          await page.selectOption("#switchDonor","1ca6:030f");
          assert.equal(await page.locator('[data-axis-v2-id="4736"] [data-origin="converted"]').count(),1);
          await page.selectOption("#switchDonor","1ca6:4520");
          assert.equal(await page.locator('[data-axis-v2-id="4736"] [data-origin="high"]').count(),1);
          await toggle("all", 422, all);
          await toggle("converted", 421, ["ae64", "shared", "high", "unsupported"]);
          await toggle("unsupported", 390, ["ae64", "shared", "high"]);
        }
        assert.deepEqual(await page.evaluate(() => [state.dirty.performance.size, JSON.stringify(state.profile.performance)]), before);
        await noLeaks();
        await panel.locator(":scope > summary").click();
        await page.evaluate(() => { state.performanceWorkspace = "tuning"; });
      }
    }
    await page.setViewportSize({ width: 390, height: 820 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await choose("vi");
    await page.evaluate(() => {
      const preview = document.createElement("div");
      preview.innerHTML = '<select id="nsEffect"></select><button id="nsPause"></button>' +
        '<button id="nsEditStatic"></button><div id="lightingSelectionSummary"></div>';
      document.body.append(preview);
      bindMaxLed({ draft: { effect: 3 } });
    });
    assert.equal(await page.locator("#nsPause").textContent(), "Phát bản xem trước");
    await page.addInitScript(() => {
      const media = window.matchMedia.bind(window);
      window.queries = [];
      window.matchMedia = query => {
        window.queries.push(query);
        return media(query);
      };
    });
    await open("about.html");
    assert.ok(await page.evaluate(() => window.queries.includes("(max-width: 640px)")));
    assert.ok(await page.evaluate(() => matchMedia("(max-width: 640px)").matches));
    assert.ok(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches));
    await noLeaks();
    // A bad refresh must not corrupt the last valid session catalog.
    source = "<broken>";
    await open("index.html");
    assert.equal(await page.locator("#tryWorkspace").textContent(), "Try out Reloaded");
    assert.deepEqual(errors, []);
    console.log("PASS localization, partial locale, placeholders, safe HTML, literal names, draft and language persistence, both layouts and cached recovery.");
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
