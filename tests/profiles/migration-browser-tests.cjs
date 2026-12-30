"use strict";

// Offline only. Exercise both driver editions with simulated report traffic.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../..");
const mock = fs.readFileSync(path.join(root, "smoke-test.cjs"), "utf8").match(/class FakeDevice \{[\s\S]*?\n\}/)[0];
(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge", headless: true });
  try {
    for (const edition of ["index.html", "legacy/index.html"]) {
      const page = await browser.newPage();
      page.setDefaultTimeout(12000);
      const errors = [];
      page.on("pageerror", error => { errors.push(error.message); console.error(error.message); });
      await page.route("**/*", route => {
        const u = new URL(route.request().url()), file = path.resolve(root, "." + decodeURIComponent(u.pathname));
        return u.origin === "http://localhost" && file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()
          ? route.fulfill({ path: file }) : route.abort();
      });
      await page.addInitScript({content: `
        ${mock}
        Object.defineProperty(navigator, "hid", {value: Object.assign(new EventTarget(), {getDevices: async () => []})});
        window.keyboard = new class extends FakeDevice {
          currentConfig = 2;
          async sendReport(id,p) {
            if (p[0] === 8) throw Error("No firmware transfers permitted.");
            if (p[0] === 1 && p[1] === 2)
              return this.reply([1,2,0,0,0,0x30,0,10,0,1,0,0]);
            return super.sendReport(id,p);
          }
        }();`});
      await page.goto("http://localhost/" + edition);
      assert.ok(await page.evaluate(async () => {
        showConnectionRecommendations = () => {};
        if (!await connectKeyboard(keyboard, {silent:true})) return false;
        state.page = "firmware";
        render();
        return true;
      }));
      await page.waitForFunction(() => firmwareView.catalog && !firmwareView.loading);
      const openExport = async scope => {
        await page.evaluate(() => { state.page="settings"; state.view="profiles"; render(); });
        await page.evaluate(() => document.querySelector("#exportProfile").click());
        await page.check('dialog:has(#exportScopeTitle) [value="' + scope + '"]');
        assert.ok(await page.locator(".export-scope-dialog").evaluate(dialog => {
          const form = dialog.querySelector("form");
          const options = form.querySelector("fieldset");
          const copy = form.querySelector(".dialog-copy").getBoundingClientRect();
          return Math.abs(options.offsetWidth - copy.width) <= 1 &&
            options.getBoundingClientRect().top >= copy.bottom &&
            dialog.scrollWidth <= dialog.clientWidth;
        }), "Export choices must use the full row below the description");
        await page.click('dialog:has(#exportScopeTitle) [value="export"]');
      };
      const singleDownload = page.waitForEvent("download");
      await openExport("active");
      const single = JSON.parse(fs.readFileSync(await (await singleDownload).path(), "utf8"));
      assert.equal(single.format, "ae64-control-profile");
      assert.equal(single.profile.performance[0].normalPress, 2);
      await page.evaluate(() => { state.page="firmware"; render(); });
      const downloaded = page.waitForEvent("download", {timeout:30000});
      if (edition === "index.html") {
        await page.evaluate(() => selectCatalogFirmware(firmwareView.catalog.factoryReleases.find(e => e.appVersion === "0.1.3.0").id));
        await page.click("#reviewFirmware");
        await page.click("#backupBeforeFlash");
      } else await openExport("full");
      const download = await Promise.race([
        downloaded,
        page.waitForFunction(() => document.querySelector("#profileMigrationStatus")?.textContent.includes("stopped"))
          .then(async () => { throw Error(await page.textContent("#profileMigrationStatus")); })
      ]).catch(async error => {
        console.error(edition, await page.evaluate(() => [state.profileRestoreInFlight,keyboard.currentConfig,keyboard.sent.length,document.querySelector("#progressDetail").textContent,document.querySelector("#toast").textContent,document.querySelector("#profileMigrationStatus")?.textContent]));
        throw error;
      });
      const data = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
      assert.deepEqual(data.profiles.map(p => p.slot), [0,1,2,3]);
      assert.equal(data.activeSlot, 2);
      assert.equal(await page.evaluate(() => keyboard.currentConfig), 2);
      assert.equal(data.profiles[0].switches.length, 64);
      // Simulate reconnect on the new base. Use a different travel value in
      // the final slot so this exercises real performance writes and readback.
      await page.evaluate(() => { state.hardware.info.firmware = "0.1.3.0"; });
      data.profiles[3].bundle.profile.performance[0].normalPress = 1.5;
      // Non-overridden RGB bytes come from the live effect frame. Changing
      // those bytes alone must not trigger writes back into shared storage.
      for (const {bundle} of data.profiles) {
        for (const cell of [...bundle.sharedMain, ...bundle.sharedStrip]) if (!cell.custom) cell.r ^= 255;
        bundle.firmware = { family:"custom", version:"0.17.5.2", baseVersion:"0.1.0.0" };
        bundle.custom = { gamepad:{future:true}, fnLighting:{future:true}, perLedRgb:{future:true}, mainRgb:{future:true} };
      }
      await page.evaluate(() => { keyboard.sent.length = 0; });
      const input = {name:"backup.json", mimeType:"application/json", buffer:Buffer.from(JSON.stringify(data))};
      await page.setInputFiles("#profileFileInput", input);
      await page.waitForSelector("#migrationTitle");
      assert.match(await page.textContent('dialog:has(#migrationTitle)'), /Skipped.*gamepad.*Fn RGB.*Per LED RGB/);
      await page.click('dialog:has(#migrationTitle) [value="cancel"]');
      await page.evaluate(() => { state.page="firmware"; render(); });
      assert.equal(await page.evaluate(() => keyboard.performance.size), 0);
      await page.setInputFiles("#firmwareBackupFile", input);
      await page.click('dialog:has(#migrationTitle) [value="restore"]');
      await page.waitForFunction(() => !state.profileRestoreInFlight && document.querySelector("#profileMigrationStatus")?.textContent, null, {timeout:30000});
      assert.match(await page.textContent("#profileMigrationStatus"), /Restored slots 1, 2, 3, 4/);
      assert.ok(await page.evaluate(() => keyboard.currentConfig === 2 && keyboard.performance.size > 0));
      assert.equal(await page.evaluate(() => keyboard.sent.filter(({packet:p}) =>
        (p[0] === 5 && p[1] === 4) || p[0] === 16 || p[0] === 17).length), 0);
      // Late preflight failure must leave every slot unchanged. A failed write
      // must stop at the affected slot and identify earlier completed slots.
      const failures = await page.evaluate(async data => {
        const session = migrationSession(), profiles = parseMigration(data, session);
        const result = [], calls = [];
        const read = readOnboardProfileBundle, apply = applyChanges;
        try {
          readOnboardProfileBundle = async (...args) => {
            if (args[1] === 3) throw Error("mock read failure");
            return read(...args);
          };
          applyChanges = async () => { calls.push(keyboard.currentConfig); return false; };
          await visitMigrationSlots(session, profiles, true).catch(e => result.push(AE64Locale.resolve(e.message)));
          result.push(calls.length);
          readOnboardProfileBundle = read;
          for (const row of profiles) row.bundle.name = "Slot " + row.slot;
          applyChanges = async () => {
            calls.push(keyboard.currentConfig);
            if (keyboard.currentConfig === 1) return false;
            clearDirty();
            state.profileTransfer = null;
            return true;
          };
          await visitMigrationSlots(session, profiles, true).catch(e => result.push(AE64Locale.resolve(e.message)));
          return [...result, calls, keyboard.currentConfig, state.profileRestoreInFlight, pendingChangeCount()];
        } finally { readOnboardProfileBundle = read; applyChanges = apply; }
      }, data);
      assert.equal(failures[0], "mock read failure");
      assert.equal(failures[1], 0);
      assert.match(failures[2], /Completed slots 1\. Slot 2 may be partially written/);
      assert.deepEqual(failures.slice(3), [[0,1],2,false,0]);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log("PASS: both editions, four-slot download, cancellation, cross-base restore and verification, original slot restored. Simulated HID only.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
