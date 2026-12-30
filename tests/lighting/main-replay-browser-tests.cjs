"use strict";
// Route the Web Driver and its dedicated worker to local files only.
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const {chromium} = require("playwright");
const root = path.resolve(__dirname, "../..");
const color = node => node.style.getPropertyValue("--key-color");
(async () => {
  const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || "msedge"});
  try {
    for (const layout of ["index.html","legacy/index.html"]) {
      const ctx = await browser.newContext({viewport:{width:1450,height:920},locale:"en-US"});
      const errors = [];
      let corrupt = false;
      await ctx.route("**/*", route => {
        const u = new URL(route.request().url());
        const file = path.resolve(root, "." + decodeURIComponent(u.pathname));
        if (u.origin !== "http://localhost" || !file.startsWith(root + path.sep) ||
            !fs.statSync(file,{throwIfNoEntry:false})?.isFile()) return route.abort();
        if (corrupt && file.endsWith(".bin")) return route.fulfill({body:"modified"});
        return route.fulfill({path:file});
      });
      const page = await ctx.newPage();
      page.setDefaultTimeout(5500);
      page.on("pageerror",err=>errors.push(err.message));
      await page.addInitScript(()=>Object.defineProperty(navigator,"hid",{value:undefined}));
      await page.goto("http://localhost/"+layout);
      if (layout === "index.html") await page.click("#tryWorkspace");
      else await page.evaluate(()=>openWorkspace());
      await page.evaluate(()=>{
        state.page="lighting";
        state.liveLighting=false;
        const l=state.profile.lighting;
        Object.assign(l.base,{open:true,brightness:100,mode:0,paletteIndex:0});
        l.customEnabled[1]=true;
        l.perKey[1]="#ab3578";
        render();
      });
      const key = i=>page.locator('.lighting-preview [data-key="'+i+'"]');
      const select = i=>page.locator('[data-lighting-mode="'+i+'"]').click();
      const waitColor = (id,expected)=>page.waitForFunction(([id,hex])=>
        document.querySelector('.lighting-preview [data-key="'+id+'"]').style.getPropertyValue("--key-color")===hex,[id,expected]);
      await waitColor(0,"#0000ff");
      assert.equal(await key(1).evaluate(color),"#ab3578");
      assert.equal(await page.locator("[data-spacebar-led-index]").count(),5);
      await select(1);
      await page.waitForFunction(()=>new Set(Array.from(document.querySelectorAll("[data-spacebar-led-index]"),
        dot=>dot.style.getPropertyValue("--space-led-color"))).size===5);
      const before=await key(0).evaluate(color);
      await page.waitForFunction(c=>document.querySelector('.lighting-preview [data-key="0"]').style.getPropertyValue("--key-color")!==c,before);
      await page.click("#mainReplayPlay");
      await page.waitForTimeout(90);
      const still=await key(0).evaluate(color);
      await page.waitForTimeout(100);
      assert.equal(await key(0).evaluate(color),still);
      await page.locator("#lightingBrightness").evaluate(n=>{n.value=0;n.dispatchEvent(new Event("input"));});
      await waitColor(0,"#000000");
      await waitColor(1,"#000000");
      await page.locator("#lightingBrightness").evaluate(n=>{n.value=100;n.dispatchEvent(new Event("input"));});
      await page.emulateMedia({reducedMotion:"reduce"});
      for (const mode of [16,17,18,19]) {
        await select(mode);
        assert.match(await page.locator("#mainReplayPlay").innerText(),/play preview/i);
        await waitColor(0,"#000000");
        await key(0).click();
        await page.waitForFunction(()=>document.querySelector('.lighting-preview [data-key="0"]').style.getPropertyValue("--key-color")!=="#000000");
        assert.equal(await key(1).evaluate(color),"#ab3578");
      }
      await page.evaluate(()=>{
        state.liveLighting=true; state.transport={connected:true};
        const colors=Array.from({length:126},()=>({r:25,g:50,b:100}));
        updateLiveKeyboard(colors);
      });
      assert.notEqual(await key(0).evaluate(color),"#193264");
      await page.evaluate(()=>{state.dirty.lightingBase=false;updateLiveKeyboard(state.hardware.liveMatrix);});
      await waitColor(0,"#193264");
      assert.equal(await page.locator("#mainReplayPlay").count(),0);
      await page.evaluate(()=>{state.transport=null;state.liveLighting=false;});
      await page.evaluate(()=>{state.hardware.info={firmware:"0.1.0.0"};render();});
      await page.check("#previewNozy");
      await page.click('[data-palette="1"]');
      assert.ok(await page.isChecked("#previewNozy"));
      await waitColor(0,"#000000");
      await page.evaluate(()=>{state.hardware.info={firmware:"0.1.3.0",customFirmware:"0.20.1.1"};render();});
      await waitColor(0,"#000000");
      assert.equal(await page.locator("#previewNozy").count(),0);
      await select(20);
      assert.equal(await page.locator("#mainReplayPlay").count(),0);
      corrupt=true;
      await select(4);
      await page.getByText("The effect could not load.",{exact:false}).waitFor();
      assert.deepEqual(errors,[]);
      await ctx.close();
      console.log("PASS",layout,"Main effect worker, controls, overrides, reactive samples, live handoff and integrity");
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
