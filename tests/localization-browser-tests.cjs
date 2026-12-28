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
          await noLeaks();
        }
        if (file === "index.html") await page.locator('#sideNav [data-view="switches"]').click();
        else await page.evaluate(() => {
          state.page = "performance";
          state.performanceWorkspace = "switches";
          render();
        });
        const row = page.locator(".switch-selection-row");
        const keyBox = await row.locator(".selected-key-card").boundingBox();
        const profileBox = await row.locator(".switch-selector-summary").boundingBox();
        assert.equal(keyBox.y, profileBox.y);
        assert.equal(keyBox.height, profileBox.height);
        assert.ok(profileBox.x > keyBox.x + keyBox.width);
        assert.ok(await row.evaluate(el => {
          const panel = el.closest(".performance-tuning");
          const width = panel.style.width;
          panel.style.width = "350px";
          const stacked = el.lastElementChild.offsetTop > el.firstElementChild.offsetTop &&
            el.scrollWidth <= el.clientWidth;
          panel.style.width = width;
          return stacked;
        }));
        const panel = page.locator("#switchReference");
        assert.ok(await panel.evaluate(el => el.matches(".switch-reference:last-child") &&
          el.previousElementSibling.matches(".switch-selector-note")));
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
        await search.fill("#4112");
        assert.equal(await panel.locator("article").count(), 1);
        await search.fill("0030000a");
        assert.match(await panel.locator(".reference-meta span").innerText(), /76/);
        await search.fill("Babao L");
        assert.match(await panel.locator(".reference-results").innerText(), /WS Babao L/);
        await search.fill("");
        assert.equal(await panel.locator("[data-axis-v2-id]").count(), 0);
        assert.equal(await page.locator("[data-axis-v2-id]").count(), 273);
        assert.equal(await page.locator(".switch-catalog-card .switch-warning").count(), 191);
        assert.equal(await page.locator('[data-axis-v2-id="4112"] .switch-warning').count(), 0);
        if (lang === "en") {
          await page.locator(".switch-warning").first().hover();
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
          assert.ok(await page.locator("#switchOriginTip").isVisible());
          assert.equal(await page.locator('[data-switch-brand="KaiHua"]').count(), 0);
          await page.click('[data-switch-brand="Kailh"]');
          await page.fill("#switchSearch", "kaihua");
          assert.equal(await page.locator(".switch-catalog-card").count(), 9);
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
          const all = ["all", "ae64", "shared", "converted", "unsupported"];
          assert.deepEqual(await page.locator(".switch-scopes button").allTextContents(),
            ["All 422", "AE64 Pro 82", "Imported 191", "Converted 120", "Unsupported 29"]);
          await toggle("all", 422, all);
          assert.equal(await page.locator("[data-axis-v2-id]").count(), 393);
          assert.equal(await page.locator("[data-inspect-id]").count(), 29);
          assert.equal(await page.locator("[data-inspect-id][data-axis-v2-id]").count(), 0);
          assert.equal(await page.locator('[data-switch-brand="AUSDOM"], [data-switch-brand="BGX"]').count(), 0);
          assert.equal(await page.locator('[data-switch-brand="Wooting"]').count(), 1);
          await page.click('[data-switch-brand="other"]');
          await page.fill("#switchSearch", "ausdom");
          assert.equal(await page.locator(".switch-catalog-card").count(), 2);
          assert.match(await page.locator(".switch-catalog-card em").first().innerText(), /AUSDOM/);
          await page.fill("#switchSearch", "");
          await page.click('[data-switch-brand="GravaStar"]');
          assert.equal(await page.locator(".switch-catalog-card").count(), 5);
          await page.fill("#switchSearch", "ZLXQ");
          assert.equal(await page.locator(".switch-catalog-card").count(), 4);
          await toggle("all", 422, all);
          assert.equal(await page.locator(".switch-converted").count(), 120);
          assert.equal(await page.locator('.switch-warning[data-origin="shared"]').count(), 191);
          assert.equal(await page.locator('.switch-warning[data-origin="converted"]').count(), 120);
          await toggle("ae64", 340, ["shared","converted","unsupported"]);
          await toggle("converted", 220, ["shared","unsupported"]);
          await toggle("shared", 29, ["unsupported"]);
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
          await toggle("shared", 220, ["shared","unsupported"]);
          await toggle("unsupported", 191, ["shared"]);
          await toggle("shared", 0, []);
          assert.ok(await page.locator(".switch-catalog-empty").isVisible());
          await toggle("ae64", 82, ["ae64"]);
          await toggle("converted", 202, ["ae64","converted"]);
          await toggle("shared", 393, ["ae64","shared","converted"]);
          await toggle("unsupported", 422, all);
          await page.selectOption("#switchDonor", "1ca6:030f");
          assert.equal(await page.locator(".switch-catalog-card").count(), 303);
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
          await toggle("unsupported", 393, ["ae64","shared","converted"]);
          await toggle("ae64", 311, ["shared","converted"]);
          await toggle("shared", 120, ["converted"]);
          await page.selectOption("#switchDonor","1ca6:6003");
          assert.equal(await page.locator("[data-axis-v2-id]").count(), 1);
          await page.locator(".switch-warning").hover();
          assert.match(await page.locator("#switchOriginTip").innerText(), /^Converted\s+Experimental estimate/);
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
          await toggle("converted", 302, ["ae64", "shared", "unsupported"]);
          await toggle("unsupported", 273, ["ae64", "shared"]);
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
