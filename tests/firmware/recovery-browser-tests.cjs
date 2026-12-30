"use strict";
// Run with Playwright installed and Edge available. Only local files and a fake
// WebHID device are used. No real HID device is requested, opened or written.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const { chromium } = require("playwright");
const { simulate, initial } = require("./recovery-controls-tests.cjs");
const root = path.resolve(__dirname, "../..");
const mock = fs.readFileSync(path.join(root, "smoke-test.cjs"), "utf8").match(/class FakeDevice \{[\s\S]*?\n\}/)[0];

async function run() {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge", headless: true });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", error => { errors.push(error.message); console.error(error); });
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== "http://localhost") return route.abort();
      const file = path.resolve(root, "." + decodeURIComponent(url.pathname));
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile())
        return route.fulfill({ status: 404 });
      return route.fulfill({ path: file });
    });
    await page.addInitScript({content: `
      ${mock}
      ${simulate.toString()}
      Object.defineProperty(navigator, "hid", { value: Object.assign(new EventTarget(), {
        getDevices: async () => window.authorized ? [window.keyboard] : [],
        requestDevice: async () => [window.keyboard],
      })});
      window.keyboard = new class extends FakeDevice {
        version = [0,16,2,0];
        records = ${JSON.stringify(initial)};
        resets = 0;
        custom = [];
        async sendReport(id,p) {
          if (p[0] === 8) throw Error("Flash command forbidden");
          if (!this.version && p[0] === 17) {
            this.custom.push("NS-LED");
            throw Error("Custom lighting command on factory firmware");
          }
          if (p[0] === 1 && p[1] === 2) {
            const r = new Uint8Array(64);
            r.set([1,2,0,0,0,0x30,0,0x0a,0,1,0,0]); r[17] = 42;
            if ([19,20].includes(this.version?.[1]) || (!this.version && this.factory13)) r[10] = 3;
            if (this.version) r.set([65,69,54,52,1,...this.version],48);
            this.reply(r); return;
          }
          if (p[0] === 0x10) {
            this.custom.push(p[1]);
            if (p[1] === 0x40 || p[1] === 0x41) {
              if (p[8] || p[9] !== 1 || this.version?.[2] !== 2) throw Error("Unexpected diagnostic");
              const r = new Uint8Array(64);
              r.set(p.slice(0,8));
              if (p[1] === 0x40) {
                r.set([54,1,p[10],2,p[10]-14,2,1,0,3,1,1,2,0],9);
                r.set([1,0,0,1,12,0,1,2,1,12],40);
                r[63] = 1;
                if (this.delay) return setTimeout(() => this.reply(r), 150);
              } else {
                if (p[10] !== 5 && p[10] !== 10) throw Error("Unexpected timing stage");
                r.set([32,1],9);
                const view = new DataView(r.buffer);
                const last = p[10] === 10 ? 72 : 48;
                [2,last,24,last,last+24,0,3].forEach((x,i) => view.setUint32(14+i*4,x,true));
              }
              return this.reply(r);
            }
            if (p[1] === 0x3f && p[9] === 12 && p[21] === 4) {
              this.resets++;
              if (this.reject) {
                const rejected = p.slice(); rejected[8] = 3; rejected[9] = 0;
                return this.reply(rejected);
              }
              this.records.active = this.records.pref;
              this.records.boot = this.records.pref;
              this.records.reason = 0;
              return setTimeout(window.disconnect, 5);
            }
            if (p[1] === 0x3f) {
              const reply=simulate(p,this.records);
              if (p[21]===3 && !reply[8]) this.records.rearm=false;
              if (this.records.rearm) reply[11]=1;
              return this.reply(reply);
            }
            if (p[1] === 0x3b) {
              const r = new Uint8Array(64); r.set(p.slice(0,8)); r.set([8,1,0,this.records.reason,0,0,0,0,0],9);
              return this.reply(r);
            }
            return this.reply([0x10,255]);
          }
          return super.sendReport(id,p);
        }
      }();
      window.disconnect = () => navigator.hid.dispatchEvent(Object.assign(new Event("disconnect"), {device:keyboard}));
    `});
    await page.goto("http://localhost/index.html");
    const connect = async version => {
      const ok = await page.evaluate(async version => {
        showConnectionRecommendations = () => {};
        keyboard.version = version;
        return connectKeyboard(keyboard, {silent:true});
      }, version);
      assert.equal(ok, true, await page.locator("#toast").textContent());
    };
    const nav = name => name === "settings" ? page.locator('.tool-rail [data-page="settings"]').click() : page.locator('#keyboardNavigation [data-page="' + name + '"]').first().click();
    const records = patch => page.evaluate(p => Object.assign(keyboard.records,p),patch);
    const reviewEndgame = async eligible => {
      const id = "v0.19.4-non-SOCDv2";
      await page.evaluate(async id => {
        state.page = "firmware";
        await loadFirmwareCatalog();
        await selectCatalogFirmware(id);
      }, id);
      assert.equal(await page.locator("#firmwareSelect").inputValue(), id);
      const groups = await page.locator("#firmwareSelect optgroup").evaluateAll(gs =>
        gs.map(g => [g.label, Array.from(g.children, o => o.value)]));
      assert.deepEqual(groups.map(([label]) => label),
        ["Custom firmware", "Specialized firmware", "Factory firmware", "Experimental builds"]);
      assert.deepEqual(groups[0][1], ["AE64-Pro-v0.16-input-pipeline.bin", "v0.16.2-Safe-Mode", "v0.19.4", "v0.20.1"]);
      assert.deepEqual(groups[1][1], ["v0.1.0.0-NozySlay", "v0.1.0.0-NzySL-Max"]);
      assert.equal(groups[2][1].length, 6);
      assert.deepEqual(groups[3][1], [id, "v0.20.1-non-SOCDv2"]);
      assert.equal(await page.locator("#firmwareSelect option:checked").evaluate(o => o.parentElement.label), "Experimental builds");
      assert.equal(await page.locator("[data-factory-013-caution]").count(), 0);
      await page.click("#openFirmwareHelp");
      const tables = page.locator("#firmwareHelpDialog[open] table");
      assert.equal(await tables.count(), 7);
      assert.deepEqual(await tables.nth(0).locator("thead th").allTextContents(),
        ["Item", "Factory v0.1.0.0", "Factory v0.1.3.0", "v0.19.4 - SOCDv2", "v0.19.4-non-SOCDv2", "v0.20.1 - SOCDv2", "v0.20.1 - non-SOCDv2"]);
      assert.deepEqual(await tables.nth(0).locator("tbody tr").filter({hasText:"Three-key SOCD"}).locator("th,td").allTextContents(),
        ["Three-key SOCD", "No", "Four rules", "Four rules", "No", "Up to 21 groups", "No"]);
      assert.deepEqual(await tables.nth(0).locator("tbody tr").filter({hasText:"USB wake retry"}).locator("th,td").allTextContents(),
        ["USB wake retry after 250 ms", "No", "No", "No", "No", "Yes", "Yes"]);
      assert.deepEqual(await tables.nth(1).locator("thead th").allTextContents(),
        ["Item", "Factory v0.1.3.0", "v0.19.4 - SOCDv2", "v0.19.4-non-SOCDv2"]);
      assert.deepEqual(await tables.nth(4).locator("thead th").allTextContents(), ["Item", "v0.16", "v0.16.2"]);
      assert.deepEqual(await tables.nth(6).locator("thead th").allTextContents(),
        ["Item", "Factory v0.1.0.0", "v0.16", "v0.16.2"]);
      assert.ok(await tables.evaluateAll(ts => ts.every(t =>
        Array.from(t.tBodies[0].rows).every(row => row.cells.length === t.tHead.rows[0].cells.length))));
      await page.click("#firmwareHelpDialog button");
      await page.click("#reviewFirmware");
      await page.waitForSelector("#firmwareReviewDialog[open]");
      assert.equal(await page.locator("#firmwareUpgradeAdvice").isVisible(), !eligible);
      assert.equal(await page.locator("#firmwareRiskAcknowledgment").isDisabled(), !eligible);
      assert.ok(await page.locator("#startFirmwareUpdate").isDisabled());
      if (eligible) await page.check("#firmwareRiskAcknowledgment");
      else assert.match(await page.innerText("#firmwareQualificationError"), /v0\.16\.2/);
      assert.equal(await page.locator("#startFirmwareUpdate").isDisabled(), !eligible);
      await page.click("#cancelFirmwareReview");
    };
    const checkFactoryCaution = async () => {
      const ids = await page.locator("#firmwareSelect optgroup option").evaluateAll(options => options.map(o => o.value));
      const target = "XS117_C048P010_AE64Pro_App_v0.1.3.0_20261209a.bin";
      assert.ok(ids.includes(target));
      for (const id of ids) {
        await page.selectOption("#firmwareSelect", id);
        await page.waitForFunction(id => firmwareView.prepared?.entry.id === id, id);
        const caution = page.locator("[data-factory-013-caution]");
        if (id !== target) {
          assert.equal(await caution.count(), 0, id);
          continue;
        }
        const preview = caution.filter({visible:true});
        assert.equal(await preview.count(), 1);
        const warning = await preview.innerText();
        assert.match(warning, /leave keys stuck or release them early/);
        assert.match(warning, /Release all keys before remapping/);
        await page.click("#reviewFirmware");
        const review = page.locator("#firmwareReviewDialog[open] [data-factory-013-caution]");
        await review.waitFor();
        assert.equal(await review.innerText(), warning);
        await page.click("#cancelFirmwareReview");
      }
    };
    // Direct upgrades require v0.16.2 or newer, independently of the two recovery checks.
    await connect([0,16,0,0]);
    await reviewEndgame(false);
    await checkFactoryCaution();
    await records({slot:2, p:28000, r:48000, progress:1, revision:7});
    await connect([0,16,2,0]);
    for (const target of ["settings", "diagnostics"]) {
      await nav(target);
      const note = page.locator("[data-recovery] .recovery-caution");
      assert.equal(await note.innerText(), "Select profile 1 to edit device-wide recovery and transport settings.");
      assert.equal(await note.locator("strong").innerText(), "Select profile 1");
      assert.equal(await note.evaluate(n => n.previousElementSibling.tagName), "H2");
      assert.equal(await note.evaluate(n => getComputedStyle(n).borderInlineStartWidth), "4px");
      assert.ok(await page.locator("[name=preference]").isDisabled());
    }
    assert.equal(await page.inputValue("[name=pressedMax]"), "28000");
    assert.equal(await page.inputValue("[name=releasedMin]"), "48000");
    assert.ok(await page.locator("#recoveryBanner").isVisible());
    await records({...initial});
    await page.waitForSelector(".recovery-caution", {state:"detached"});
    assert.ok(await page.locator("[name=pressedMax]").isEnabled());
    await reviewEndgame(true);
    assert.ok(await page.locator("#recoveryBanner").isVisible());
    await page.click("#recoveryBanner button");
    assert.ok(await page.locator("#recoverySetup details").isVisible());
    assert.doesNotMatch(await page.locator("#recoverySetup").innerText(), /65535/);
    assert.equal(await page.inputValue("[name=pressedMax]"), "");
    await page.fill("[name=pressedMax]", "27000");
    await page.fill("[name=releasedMin]", "50000");
    await page.waitForSelector('[data-sensor=esc][data-state=Released]');
    await records({esc:27000,space:31234});
    await page.waitForSelector('[data-sensor=esc][data-state=Pressed]');
    await page.waitForSelector('[data-sensor=space][data-state=Indeterminate]');
    assert.match(await page.locator("[data-sensor=esc]").innerText(), /27000.*52123/);
    await records({valid:1});
    await page.waitForSelector('[data-sensor=space][data-state="Invalid or unavailable"]');
    await records({valid:3});
    await page.click(".recovery-form button");
    await page.waitForFunction(() => state.hardware.recovery.progress === 1);
    await page.selectOption("[name=preference]", "2");
    await page.click(".transport-form .primary");
    await page.waitForFunction(() => state.hardware.recovery.preference === 2);
    await nav("settings");
    assert.match(await page.locator(".transport-panel").innerText(), /always runs Factory USB/);
    assert.equal(await page.locator(".transport-panel table tbody tr").count(), 8);
    await page.evaluate(() => { state.writeInFlight=true; document.querySelector("[data-restart]").click(); state.writeInFlight=false; });
    assert.equal(await page.locator("dialog[open]").count(), 0);
    await page.click("[data-restart]");
    await page.waitForSelector("#restartGuideTitle");
    await page.evaluate(() => { window.authorized = true; keyboard.records.reason = 0; keyboard.records.boot=2; keyboard.records.confirmable=1; disconnect(); });
    await page.waitForFunction(() => !state.recoveryBusy && state.hardware.recovery?.confirmable === 1);
    await page.click("#recoveryBanner button");
    await page.click("[data-confirm-boot]");
    await page.waitForFunction(() => state.hardware.recovery.progress===2);
    assert.ok(await page.locator("#recoveryBanner").isVisible());
    await page.evaluate(() => disconnect());
    await records({reason:2, confirmable:2});
    await connect([0,16,2,0]);
    await page.click("[data-confirm-boot]");
    await page.waitForFunction(() => state.hardware.recovery.qualified === true);
    assert.ok(await page.locator("#recoveryBanner").isHidden());
    assert.equal(await page.evaluate(() => keyboard.records.writes),4);
    await reviewEndgame(true);
    // Existing installations still need recovery controls after their images leave the picker.
    for (const version of [[0,17,5,2], [0,17,6,0]]) {
      await records({reason:0, active:2});
      await connect(version);
      await nav("settings");
      assert.match(await page.locator(".transport-facts").innerText(), /Managed USB/);
      await nav("diagnostics");
      assert.ok(await page.locator("#endgameDiagnosticTitle").isVisible());
    }
    await nav("settings");
    await page.selectOption("[name=preference]", "1");
    await page.click(".transport-form .primary");
    await page.waitForFunction(() => state.hardware.recovery.preference === 1 && state.hardware.recovery.active === 2);
    await page.evaluate(() => keyboard.reject=true);
    await page.click("[data-restart]");
    await page.click('dialog button[value=restart]');
    await page.waitForFunction(() => !state.recoveryBusy);
    assert.match(await page.locator("[data-recovery-feedback]").innerText(), /conflict/);
    assert.equal(await page.evaluate(() => keyboard.resets),1);
    await page.evaluate(() => keyboard.reject=false);
    await page.click("[data-restart]");
    await page.click('dialog button[value=restart]');
    await page.waitForFunction(() => !state.recoveryBusy && state.hardware.recovery?.active === 1);
    assert.equal(await page.evaluate(() => keyboard.resets),2);
    assert.match(await page.locator("#toast").innerText(), /Saved preference confirmed/);
    await nav("diagnostics");
    await page.fill("[name=pressedMax]", "27031");
    await page.click(".recovery-form button");
    await page.waitForSelector("#recoveryBanner");
    await page.evaluate(() => { keyboard.custom=[]; });
    for (const factory13 of [true, false]) {
      await page.evaluate(value => { keyboard.factory13 = value; }, factory13);
      await connect(null);
      assert.equal(await page.evaluate(() => state.hardware.info.firmware), factory13 ? "0.1.3.0" : "0.1.0.0");
      await nav("lighting");
      await page.click('[data-lighting-tab="main"]');
      const bar = page.locator(".lighting-command");
      const more = bar.locator(".rgb-more");
      assert.equal(await bar.locator("#nsLedEnabled, [data-light-option]").count(), 0);
      assert.equal(await bar.locator(".lighting-power:visible").count(), 2);
      assert(await bar.locator("#upperLighting").isHidden());
      await more.click();
      assert.equal(await bar.locator(".lighting-power:visible").count(), 4);
      for (const id of ["lightingOpen", "lightingLive", "upperLighting", "lowerLighting"]) {
        const control = bar.locator("#" + id);
        await control.hover();
        const hint = bar.locator('[role="tooltip"]:visible');
        assert.equal(await hint.getAttribute("id"), await control.getAttribute("aria-describedby"));
        assert.match(await hint.innerText(), /[a-z]+/i);
      }
      const upper = bar.locator("#upperLighting");
      const original = await upper.isChecked();
      await upper.press("Space");
      assert.equal(await upper.isChecked(), !original);
      assert.equal(await page.evaluate(() => pendingChangeCount()), 1);
      assert(await upper.evaluate(el => el === document.activeElement));
      await upper.press("Escape");
      assert.equal(await bar.locator('[role="tooltip"]:visible').count(), 0);
      await upper.press("Space");
      assert.equal(await upper.isChecked(), original);
      assert.deepEqual(await page.evaluate(() => [pendingChangeCount(), buildReviewRows().length]), [0, 0]);
      await more.click();
      assert.equal(await page.locator(".lighting-mode-grid button").count(), 23);
      await page.click('[data-lighting-tab="perKey"]');
      assert.equal(await bar.locator(".lighting-power").count(), 1);
      assert.equal(await more.count(), 0);
      await page.click('[data-lighting-tab="strip"]');
      assert.equal(await bar.locator(".lighting-power").count(), 2);
      assert.equal(await more.count(), 0);
      assert.equal(await page.locator(".lighting-mode-grid button").count(), 5);
      assert.deepEqual(await page.evaluate(() => keyboard.custom), []);
    }
    assert.ok(await page.locator("#recoveryBanner").isHidden());
    assert.equal(await page.locator("#recoverySetup").count(), 0);
    await nav("settings");
    assert.equal(await page.locator(".transport-panel").count(), 0);
    await nav("gamepad");
    await nav("overview");
    await nav("lighting");
    for (const [tab,count] of [["main",23],["strip",5]]) {
      await page.click('[data-lighting-tab="' + tab + '"]');
      for (let index=0; index<count; index++) {
        const grid = page.locator('.lighting-mode-grid[aria-label="Effect preset"]');
        const preset = grid.locator('[data-lighting-target="' + tab + '"][data-lighting-mode="' + index + '"]');
        if (!index) {
          assert.equal(await grid.locator("button").count(), count);
          assert.deepEqual(await grid.evaluate(el => {
            const style = getComputedStyle(el);
            return [style.gridTemplateColumns.split(" ").length, style.gridTemplateRows.split(" ").length,
              el.scrollHeight <= el.clientHeight, el.scrollWidth <= el.clientWidth];
          }), [5, Math.ceil(count / 5), true, true]);
        }
        await preset.click();
        assert.equal(await preset.getAttribute("aria-pressed"), "true");
        assert.equal(await grid.locator('[aria-pressed="true"]').count(), 1);
        assert.equal(await page.evaluate(target => {
          const lighting = state.profile.lighting;
          return (target === "main" ? lighting : lighting.decorative).base.mode;
        }, tab), index);
        assert.equal(await page.locator(".lighting-mode-warning").count(), index >= 20 ? 1 : 0);
        assert.match(await page.locator(".effect-description").innerText(), /\w+/);
        assert.equal(await page.locator(".reloaded-lighting-board").evaluate(el => el.getAnimations({subtree:true}).filter(a => a.animationName).length),0);
      }
    }
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(".lighting-mode-grid button:focus").getAttribute("data-lighting-mode"), "3");
    assert.equal(await page.locator(".lighting-mode-grid .active").getAttribute("data-lighting-mode"), "3");
    assert.deepEqual(await page.evaluate(() => keyboard.custom), []);
    // Finish the factory preset session before simulating another firmware.
    assert.deepEqual(await page.evaluate(() => [state.dirty.lightingBase, state.dirty.decorativeBase]), [true, true]);
    await page.evaluate(() => discardAll());
    assert.equal(await page.evaluate(() => pendingChangeCount()), 0);
    await connect([0,19,2,0]);
    await nav("diagnostics");
    assert.equal(await page.locator("#snapshotKey option").count(), 64);
    assert.equal(await page.inputValue("#snapshotKey"), "22");
    assert.equal(await page.isDisabled("#exportKeySnapshot"), true);
    assert.equal(await page.evaluate(() => keyboard.custom.includes(0x40)), false);
    await page.click("#readKeySnapshot");
    await page.waitForSelector("#keySnapshotOutput h3");
    assert.match(await page.innerText("#keySnapshotOutput"), /I · #22/);
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#exportKeySnapshot")]);
    const record = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
    assert.match(await page.innerText("#keySnapshotOutput"), /Normal press · RT first touch/);
    assert.equal(record.sample.profile, 2);
    assert.equal(record.sample.rawAdc, 513);
    assert.equal(record.sample.reportPresent, true);
    assert.equal(record.key, "I");
    assert.match(record.limits, /USB delivery/);
    await page.selectOption("#snapshotKey", "23");
    await page.click("#readKeySnapshot");
    await page.waitForFunction(() => document.querySelector("#keySnapshotOutput").textContent.includes("O · #23"));
    await page.selectOption("#intervalStage", "5");
    await page.click("#readIntervals");
    await page.waitForFunction(() => document.querySelector("#intervalOutput").textContent.includes("1.50 µs"));
    await page.selectOption("#intervalStage", { label: "ADC helper" });
    await page.click("#readIntervals");
    await page.waitForFunction(() => document.querySelector("#intervalOutput").textContent.includes("Mean2.00 µs"));
    await page.evaluate(() => { keyboard.delay = true; });
    await page.selectOption("#snapshotKey", "22");
    await page.click("#readKeySnapshot");
    await page.evaluate(() => { state.profile.profileIndex = 0; render(); });
    await page.waitForFunction(() => !state.transport.pending);
    assert.match(await page.innerText("#keySnapshotOutput"), /O · #23/);
    assert.deepEqual(await page.evaluate(() => keyboard.custom.filter(c => c >= 0x40)), [0x40,0x40,0x41,0x41,0x40]);
    await connect([0,19,1,0]);
    await nav("diagnostics");
    assert.equal(await page.locator("#snapshotKey").count(), 0);
    for (const version of [[0,19,3,0],[0,19,4,0],[0,19,4,1],[0,20,1,0],[0,20,1,1]]) {
      // Keep the Endgame transport selector while accepting device boot observations.
      await records({...initial,p:28000,r:48000,revision:25,pref:2,boot:2,progress:1,reason:0,confirmable:1});
      await connect(version);
      await nav("diagnostics");
      assert.equal(await page.locator("#snapshotKey option").count(),64);
      const confirm=page.locator("[data-confirm-boot]");
      await confirm.waitFor();
      assert.match(await confirm.innerText(),/normal boot/);
      await records({slot:3});
      await page.waitForFunction(()=>document.querySelector("[data-confirm-boot]")?.disabled);
      await records({slot:0,valid:1});
      await page.waitForSelector('[data-sensor=space][data-state="Invalid or unavailable"]');
      assert.ok(await confirm.isDisabled());
      await records({valid:3});
      await confirm.click();
      await page.waitForFunction(()=>keyboard.records.progress===2);
      await confirm.waitFor({state:"detached"});
      assert.equal(await page.evaluate(()=>keyboard.records.active),1);
      await records({reason:2,confirmable:2});
      await connect(version);
      await nav("diagnostics");
      await confirm.waitFor();
      assert.match(await confirm.innerText(),/Esc \+ Space recovery boot/);
      await confirm.click();
      await page.waitForFunction(()=>keyboard.records.progress===3);
      assert.equal(await page.evaluate(()=>keyboard.records.active),1);
      assert.match(await page.innerText(".recovery-step"),/reconnect with both keys released/);
      await records({reason:0,active:2});
      await connect(version);
      await nav("diagnostics");
      assert.match(await page.innerText(".transport-facts"),/Managed USB/);
      assert.equal(await page.isVisible("#recoveryBanner"),false);
      await records({progress:1,active:1,rearm:true});
      await connect(version);
      await nav("diagnostics");
      await page.getByRole("button",{name:"Restart verification",exact:true}).click();
      await page.waitForFunction(()=>!keyboard.records.rearm);
      assert.equal(await confirm.count(),0);
    }
    const confirm=page.locator("[data-confirm-boot]");
    await connect([0,19,2,0]);
    await nav("diagnostics");
    assert.equal(await confirm.count(),0);
    assert.match(await page.innerText(".recovery-step"),/v0\.19\.4/);
    assert.doesNotMatch(await page.innerText(".recovery-step"),/v0\.19\.3/);
    assert.doesNotMatch(await page.innerText("#recoverySetup"),/v0\.16\.2/);
    assert.deepEqual(errors, []);
    console.log("PASS: Edge WebHID simulation, I/O capture and export, stale reply isolation, timing, candidate identities, recovery proofs, restart guard, factory isolation, 23 keyboard and 5 strip presets.");
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode=1; });
