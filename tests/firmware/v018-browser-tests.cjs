"use strict";
// Local browser fixture. No WebHID access or external network.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../..");
const mock = fs.readFileSync(path.join(root, "smoke-test.cjs"), "utf8").match(/class FakeDevice \{[\s\S]*?\n\}/)[0];
(async()=>{
 const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge", headless:true });
 try {
   const p = await browser.newPage({viewport:{width:1536,height:1060}});
   p.setDefaultTimeout(10000);
   const errors=[];
   p.on("pageerror", e=>{ errors.push(e.message); console.error(e); });
   await p.route("**/*", route=>{
     const u=new URL(route.request().url());
     const file=path.resolve(root, "."+decodeURIComponent(u.pathname));
     return u.origin==="http://localhost" && file.startsWith(root+path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()
       ? route.fulfill({path:file}) : route.abort();
   });
   await p.addInitScript({content:`
     ${mock}
     Object.defineProperty(navigator,"hid",{value:Object.assign(new EventTarget(),{getDevices:async()=>[],requestDevice:async()=>[keyboard]})});
     window.keyboard=new class extends FakeDevice {
       marker=3; sent=[]; tune=[0,100,50,0]; data=null; mode=0; calls=[];
       async sendReport(id,p){
         this.sent.push(Array.from(p)); if(p[0]===8) throw Error("Firmware transfer forbidden");
         const r = new Uint8Array(64);
         if(p[0]===1 && p[1]===2) {
           r.set([1,2,0,0,0,0x30,0,0x0a,0,1,3,0]); r[17]=42;
           if(this.marker==="non-socdv2") r.set([65,69,54,52,1,0,19,4,1],48);
           else if(this.marker==="v020" || this.marker==="v020-non") r.set([65,69,54,52,1,0,20,0,Number(this.marker==="v020-non")],48);
           else if(this.marker===19) r.set([65,69,54,52,1,0,19,0,0],48);
           else if(this.marker) r.set([78,83,76,69,68,Number(this.marker)],48);
           return this.reply(r);
         }
         if(p[0]===16 && p[1]===0x3d && ["non-socdv2","v020-non","v020"].includes(this.marker)) {r.set(p.slice(0,8));return this.reply(r);}
         if(p[0]!==17) return super.sendReport(id,p);
         this.calls.push(p[1]);
         const [,op,slot,n,mode]=p;
         const v=2;
         if(p[8]!==48+v)throw Error("Unexpected LED protocol");
         r.set([17,op,slot,n,this.mode,0,78,83,v]);
         if(!op && v===2)r.set(this.tune,10);
         if(!op)r[9]=Number(!!this.data);
         if(op===1)r.set(this.data.slice(n*51,n*51+51),9);
         if(op===2){if(!n)this.tmp=[];this.tmp.push(...p.slice(9,60));}
         if(op===3){
           const tune=Array.from(p.slice(13,17));
           if(AE64NSLed.crc32(v===2?[slot,mode,2,0,...this.tmp,...tune]:this.tmp)!==new DataView(p.buffer,p.byteOffset).getUint32(9,true))r[5]=4;
           else { this.data=this.tmp; this.mode=mode; this.tune=tune; }
         }
         this.reply(r);
       }
     }();
   `});
   await p.goto("http://localhost/index.html");
   const ok=await p.evaluate(async()=>{showConnectionRecommendations=()=>{};return connectKeyboard(keyboard,{silent:true});});
   assert.equal(ok,true,await p.locator("#toast").textContent());
   const nav=name=>p.locator('#keyboardNavigation [data-page="'+name+'"]').first().click();
   const apply=async()=>{
     const ok=await p.evaluate(()=>applyChanges());
     assert.equal(ok,true,await p.locator("#toast").textContent());
   };
   assert.equal(await p.evaluate(()=>state.hardware.info.native18 && nsLedCurrent()?.max),true);
   await nav("performance");
   await p.locator(".key[data-key]").first().click();
   assert.equal(await p.isChecked("#continuousRt"),true);
   await p.locator("#continuousRt").click();
   await apply();
   assert.equal(await p.evaluate(()=>Array.from(keyboard.performance.values()).at(-1)[4]),2);
   assert.equal(await p.isChecked("#continuousRt"),false);
   await p.locator("#continuousRt").click();
   await apply();
   assert.equal(await p.evaluate(()=>Array.from(keyboard.performance.values()).at(-1)[4]),1);
   await nav("advanced");
   const verifyIcons=async triples=>{
     const order=["SOCD","DKS","MACRO","RS","MT","TGL","MPT","END","COMBO"];
     if(triples) order.push("SOCD3");
     await p.waitForFunction(count=>{
       const icons=[...document.querySelectorAll(".advanced-card-symbol")];
       return icons.length===count && icons.every(icon=>icon.getBBox().width>0 && icon.getBBox().height>0);
     },order.length);
     const rows=await p.locator(".advanced-grid .advanced-card").evaluateAll(cards=>cards.map(card=>[
       card.querySelector("[data-advanced-config]").dataset.advancedConfig,
       card.querySelector("[data-feature-info]").dataset.featureInfo,
       card.querySelector('svg[aria-hidden="true"] use').getAttribute("href"),
     ]));
     assert.deepEqual(rows,order.map(code=>[code,code,"v2/advanced-icons.svg#"+code]));
   };
   await verifyIcons(true);
   const group='[data-advanced-assignment="SOCD3"]';
   await p.click('[data-advanced-config="SOCD3"]');
   await p.click('[data-triple-rule="2"]');
   await p.fill("#tripleDelay","25");
   await p.click("#stageTriple");
   await apply();
   assert.equal(await p.locator(group).count(),1);
   const records=await p.evaluate(()=>profileAdvancedRecords([...state.hardware.advancedByKey]
      .filter(([,r])=>r.mode===10).map(([id,r])=>profileAdvancedFromKeyboard(id,r))));
   assert.equal(records.length,3);
   const exported=await p.evaluate(async()=>{
     const {bundle}=await readOnboardProfileBundle(state.transport,state.profile.profileIndex);
     return parseProfileBundle(JSON.parse(JSON.stringify(bundle)));
   });
   assert.equal(exported.firmware.version,"0.18.0.0");
   assert.deepEqual(exported.native.advanced,records);
   assert.equal(exported.custom.gamepad,undefined);
   assert.equal(await p.evaluate(async()=>{
     const t=state.transport, count=keyboard.sent.length;
     keyboard.currentConfig=1; t.nativeWriteSlot=0;
     try { await t.clearAdvancedKey({row:1,col:2});return false; }
     catch(e) { return /profile changed/.test(AE64Locale.resolve(e.message)) && !keyboard.sent.slice(count).some(a=>a[0]===6 && a[1]===2); }
     finally {keyboard.currentConfig=0;delete t.nativeWriteSlot;}
   }),true);
   assert.equal(await p.evaluate(data=>{
     Object.values(data.profile.performance)[0].mode=3;
     try {parseProfileBundle(data);return false;} catch {return true;}
   },exported),true);
   assert.equal(await p.evaluate(records=>{
     const table=new Map(records.map(r=>[r.id,r]));
     const d=tripleGroup(records[0].id,table);
     const ok=tripleConflict(d,table)==="";
     state.dirty.advancedRemovals.add(d.ids[2]);
     const refused=!!tripleConflict(d,table);
     state.dirty.advancedRemovals.clear();
     return ok && refused && !!tripleConflict({...d,anchor:null},table);
   },records),true);
   assert.equal(await p.evaluate(records=>{
     try { profileAdvancedRecords(records.slice(1)); return false; }catch {return true;}
   },records),true);
   const writes=await p.evaluate(()=>keyboard.sent.filter(a=>a[0]===6 && a[1]===2 && a[4]===10));
   assert.deepEqual(writes.map(a=>a.slice(15,18)),[[25,0,2],[25,0,1],[25,0,2]]);
   assert.deepEqual(writes[2].slice(5,9),[...writes[1].slice(2,4),...writes[0].slice(2,4)]);
   await p.click("[data-edit-triple]");
   await p.click('[data-triple-slot="2"]');
   await p.click(await p.evaluate(()=>"[data-triple-key='"+keys.find(k=>k.n==="W").id+"']"));
   await p.click('[data-triple-rule="3"]');
   await p.click("#stageTriple");
   await apply();
   assert.equal(await p.locator(group).count(),1);
   assert.match(await p.locator(group).textContent(),/Neutral/);
   assert.equal(await p.evaluate(()=>[...keyboard.advanced.values()].filter(a=>a[4]===10).length),3);
   await p.click(group+" [data-remove-advanced]");
   await apply();
   assert.equal(await p.locator(group).count(),0);
   assert.equal(await p.evaluate(()=>[...keyboard.advanced.values()].filter(a=>a[4]===10).length),0);
   assert.equal(await p.evaluate(()=>keyboard.sent.some(a=>a[0]===2 && a[1]===2)),false);
   await p.evaluate(async records=>{await writeTransferredAdvanced(state.transport,state.profile.profileIndex,records);render();},records);
   assert.equal(await p.locator(group).count(),1);
   assert.equal(await p.evaluate(async()=>{
     keyboard.marker="non-socdv2";
     state.hardware.info=await state.transport.getDeviceInfo();
     render();
     const info=state.hardware.info;
     return info.customFirmware==="0.19.4.1" && info.nsLed && info.nsLedMax && !supportsTriple()
       && !!continuousRtControl(1) && AE64GamepadProtocol.supportsRecovery(info);
   }),true);
   assert.equal(await p.locator('[data-advanced-config="SOCD3"], [data-edit-triple]').count(),0);
   assert.equal(await p.locator('[data-advanced-config="SOCD"]').count(),1);
   assert.match(await p.locator(group).innerText(),/Inactive on this firmware/);
   assert.equal(await p.evaluate(async records=>{
     const start=keyboard.sent.length, t=state.transport;
     try { await writeTransferredAdvanced(t,state.profile.profileIndex,records);return false; }
     catch(e){if(!/cannot restore/.test(AE64Locale.resolve(e.message)))return false;}
     try { await t.setSocdTriple({});return false; }
     catch(e){return /unavailable/.test(AE64Locale.resolve(e.message)) && keyboard.sent.length===start;}
   },records),true);
   await p.click(group+" [data-remove-advanced]");
   await apply();
   assert.equal(await p.locator(group).count(),0);
   assert.equal(await p.evaluate(()=>[...keyboard.advanced.values()].filter(a=>a[4]===10).length),0);
   for(const [marker,version,active] of [["v020","0.20.0.0",true],["v020-non","0.20.0.1",false]]){
     assert.deepEqual(await p.evaluate(async marker=>{
       keyboard.marker=marker;
       state.hardware.info=await state.transport.getDeviceInfo();
       render();
       return [state.hardware.info.customFirmware,supportsTriple(),canReadTriple(),profileCycleAvailable()];
     },marker),[version,active,true,true]);
     if(active) await p.evaluate(async records=>{
       await writeTransferredAdvanced(state.transport,state.profile.profileIndex,records);
       render();
     },records);
     await verifyIcons(active);
     assert.equal(await p.locator('[data-advanced-config="SOCD3"]').count(),Number(active));
     assert.equal(await p.locator('[data-edit-triple]').count(),Number(active));
     assert.equal(await p.locator('[data-advanced-config="SOCD"]').count(),1);
   }
   assert.match(await p.locator(group).innerText(),/Inactive on this firmware/);
   await p.click(group+" [data-remove-advanced]");
   await apply();
   assert.equal(await p.locator(group).count(),0);
   assert.equal(await p.evaluate(()=>[...keyboard.advanced.values()].filter(a=>a[4]===10).length),0);
   assert.equal(await p.evaluate(async()=>{
     keyboard.marker=false;
     state.hardware.info=await state.transport.getDeviceInfo();
     return supportsTriple() && !state.hardware.info.nsLed;
   }),true);
   assert.equal(await p.evaluate(()=>{state.hardware.info.firmware="0.1.0.0";return supportsTriple();}),false);
   // Applying advanced edits on Endgame may refresh QOL settings. The
   // following assertion checks the firmware review itself for extra reads.
   await p.evaluate(()=>{keyboard.reviewStart=keyboard.sent.length;});
   await p.goto("http://localhost/index.html#recovery");
   assert.deepEqual(await p.locator('#firmwareSelect optgroup[label="Experimental builds"] option').evaluateAll(
     options=>options.map(option=>option.value)),["v0.19.4-non-SOCDv2","v0.20-non-SOCDv2"]);
   assert.equal(await p.locator('#firmwareSelect optgroup[label="Custom firmware"] option[value="v0.19.4"]').innerText(),"v0.19.4 - SOCDv2");
   await p.selectOption("#firmwareSelect","v0.19.4");
   await p.waitForFunction(()=>firmwareView.prepared?.entry.id==="v0.19.4");
   assert.equal(await p.evaluate(()=>needsRecovery(firmwareView.prepared.entry)),true);
   assert.equal(await p.locator(".firmware-hash").innerText(),"ef8cfb5e150ab73ba8679d163cdcc0277b37cdca3c0ee7f877fbbc3572c9c99b");
   await p.evaluate(async()=>{
     await keyboard.open();
     const t=new AE64Protocol.AE64HidTransport(keyboard);
     await t.open(); state.transport=t; state.bootloaderConnected=false;
     keyboard.marker=19; render();
   });
   await p.click("#reviewFirmware");
   await p.waitForSelector("#firmwareReviewDialog[open]");
   assert.equal(await p.isVisible("#firmwareUpgradeAdvice"),false);
   assert.equal(await p.isDisabled("#startFirmwareUpdate"),true);
   await p.check("#firmwareRiskAcknowledgment");
   assert.equal(await p.isEnabled("#startFirmwareUpdate"),true);
   await p.click("#cancelFirmwareReview");
   await p.evaluate(()=>{keyboard.marker=false;});
   await p.click("#reviewFirmware");
   await p.waitForSelector("#firmwareUpgradeAdvice", {state:"visible"});
   assert.equal(await p.isDisabled("#firmwareRiskAcknowledgment"),true);
   assert.equal(await p.evaluate(()=>keyboard.sent.some((p,i)=>p[0]===8 || i>=(keyboard.reviewStart??0) && p[0]===16 && p[1]===0x3f)),false);
   assert.deepEqual(errors,[]);
   console.log("PASS v0.18 browser · continuous RT, three-key SOCD, profile round trip and local image");
 } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
