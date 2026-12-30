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
   p.setDefaultTimeout(4500);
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
       marker=true; rates=[60,60,60,60]; tune=[0,100,50,0]; data=null; mode=0; calls=[];
       async sendReport(id,p){
         if(p[0]===8) throw Error("Firmware transfer forbidden");
         const r = new Uint8Array(64);
         if(p[0]===1 && p[1]===2) {
           r.set([1,2,0,0,0,0x30,0,0x0a,0,1,0,0]); r[17]=42;
           if(this.marker) r.set([78,83,76,69,68,Number(this.marker)],48);
           return this.reply(r);
         }
         if(p[0]===16&&p[1]===0x3d){r.set(p.slice(0,8));return this.reply(r);}
         if(p[0]!==17) return super.sendReport(id,p);
         this.calls.push(p[1]);
         const [,op,slot,n,mode]=p;
         const v=Number(this.marker);
         if(p[8]!==48+v)throw Error("Unexpected LED protocol");
         r.set([17,op,slot,n,this.mode,0,78,83,v]);
         if(op===5||op===6){
           if(!["0.19.1.0","0.19.2.0","0.19.3.0", "0.19.4.0","0.19.4.1","0.19.5.0","0.20.0.0","0.20.0.1","0.20.1.0","0.20.1.1"].includes(state.hardware.info.customFirmware))throw Error("Unqualified refresh command");
           r[4]=0;
           if(op===6){
             if(AE64NSLed.crc32(p.slice(1,10))!==new DataView(p.buffer,p.byteOffset).getUint32(10,true))r[5]=4;
             else this.rates[n]=p[9];
           }
           r.set([this.rates[n],70,80,83,this.badRate ? 0 : 1],9);
           return this.reply(r);
         }
         if(op===7){
           if(!this.lgt || v!==2 || ![0,1,2,3].includes(p[14]) || p[13]!==this.bits ||
              AE64NSLed.crc32(p.slice(1,15))!==new DataView(p.buffer,p.byteOffset).getUint32(15,true))throw Error("Invalid lighting write");
           r[4]=0;
           this.bits=p[14];
         }
         if(this.lgt && (op===0||op===7) && p.slice(9,13).join(",")==="76,71,84,49")r.set([76,71,84,49,this.bits],16);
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
   await nav("lighting");
   await p.locator("#nsLedEnabled").click({force:true});
   const cell=i=>p.locator('[data-ns-led="'+i+'"]');
   assert.equal(await p.locator("[data-ns-led]").count(),136);
   assert.equal(await p.locator('[data-ns-led][aria-label*="Space"]').count(),10);
   assert(await p.locator('[data-lighting-tab="main"]').isDisabled());
   assert.deepEqual(await p.evaluate(()=>nsLedCurrent().draft.colors.filter(v=>v!=="#000000")),["#180000","#000018"]);
   assert.equal(await p.evaluate(()=>pendingChangeCount({writable:true,automatic:true})),0);
   await cell(0).click();
   await cell(68).click({modifiers:["Control"]});
   const selected=()=>p.evaluate(()=>[...nsLedCurrent().selection].sort((a,b)=>a-b));
   assert.deepEqual(await selected(),[0,68]);
   const a=await cell(1).boundingBox(), b=await cell(71).boundingBox();
   await p.mouse.move(a.x+a.width/2,a.y+a.height/2);await p.mouse.down();
   await p.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:10});await p.mouse.up();
   assert.deepEqual(await selected(),[1,2,3,69,70,71]);
   for(const [name,color] of [["North","#cd3b6f"],["South","#2397cd"]]){
     await p.locator('[data-ns-select="'+name+'"]').click();
     assert.equal((await selected()).length,68);
     await p.locator("#keyColorHex").fill(color);
     await p.locator("#keyColorHex").blur();
   }
   if(process.env.NS_SCREENSHOT)await p.screenshot({path:process.env.NS_SCREENSHOT,fullPage:true,style:"#toast{display:none!important}"});
   assert.deepEqual(await p.evaluate(()=>keyboard.calls),[0]);
   const apply=async()=>assert.equal(await p.evaluate(()=>applyChanges()),true,await p.locator("#toast").textContent());
   await apply();
   assert.deepEqual(await p.evaluate(()=>[keyboard.data.length,...keyboard.data.slice(0,3),...keyboard.data.slice(-3)]),[408,205,59,111,35,151,205]);
   const data=await p.evaluate(()=>keyboard.data);
   const reconnect=async(path,marker)=>{
     await p.goto("http://localhost/"+path);
     assert.equal(await p.evaluate(async({data,marker})=>{
       keyboard.data=data;keyboard.mode=1;keyboard.marker=marker;
       state.lightingTab="main";showConnectionRecommendations=()=>{};
       return connectKeyboard(keyboard,{silent:true});
     },{data,marker}),true);
   };
   await reconnect("index.html",true);
   await nav("lighting");
   assert.equal(await p.locator("[data-ns-led]").count(),136);
   await p.locator("#nsLedEnabled").click({force:true});
   assert.equal(await p.locator("[data-ns-led]").count(),0);
   await apply();
   assert.equal(await p.evaluate(()=>keyboard.mode),0);
   await reconnect("legacy/index.html",true);
   await p.evaluate(()=>{state.page="lighting";render();});
   assert.equal(await p.locator("[data-ns-led]").count(),136);
   assert.equal(await p.locator("#nsEffect").count(),0);
   await reconnect("index.html",2);
   await nav("lighting");
   assert.equal(await p.locator("#nsEffect option").count(),11);
   assert.equal(await p.locator("#nsSpeed").count(),0);
   assert.equal(await p.locator("#nsBrightness").inputValue(),"100");
   assert.equal(await p.locator("#nsEffect").inputValue(),"0");
   await p.selectOption("#nsEffect","5");
   await p.locator("#nsBrightness").fill("85");
   await p.locator("#nsSpeed").fill("74");
   await p.click("#nsPause");
   assert.equal(await p.locator("#nsPause").textContent(),"Play preview");
   assert.equal(await p.locator("#keyColorHex").count(),0);
   if(process.env.MAX_SCREENSHOT)await p.screenshot({path:process.env.MAX_SCREENSHOT,fullPage:true,style:"#toast{display:none!important}"});
   await p.click('[data-ns-paint="1"]');
   assert.deepEqual(await p.evaluate(()=>keyboard.calls),[0,1,1,1,1,1,1,1,1]);
   await apply();
   assert.deepEqual(await p.evaluate(()=>keyboard.tune),[5,85,74,1]);
   assert.deepEqual(await p.evaluate(()=>keyboard.data),data);
   // JSON export must get the saved hardware palette and effect. Import
   // stages changes until Apply, even when the user has enabled Auto Apply.
   const exported = await p.evaluate(async () => {
     const slot=Number(state.profile.profileIndex);
     return (await readOnboardProfileBundle(state.transport,slot,{ includeShared:true,backup:true })).bundle;
   });
   assert.equal(exported.custom.perLedRgb.colors.length,136);
   assert.deepEqual([exported.custom.perLedRgb.effect,exported.custom.perLedRgb.brightness,exported.custom.perLedRgb.speed],[5,85,74]);
   const staged=await p.evaluate(async bundle=>{
     state.autoApply=true;
     bundle.custom.perLedRgb.speed=50;
     await importProfileBundle(bundle);
     const status=[nsLedPending(),nsLedCurrent().draft.speed,state.profileTransfer?.auto,keyboard.tune[2]];
     state.autoApply=false;
     revertChanges();
     return status;
   },exported);
   assert.deepEqual(staged,[true,50,false,74]);
   await p.evaluate(async()=>{await loadNsLed();render();});
   assert.equal(await p.locator("#nsEffect").inputValue(),"5");
   assert.equal(await p.locator("#nsSpeed").inputValue(),"74");
   assert.equal(await p.locator("#nsBrightness").inputValue(),"85");
   await p.selectOption("#nsEffect","20");
   await cell(68).click();
   await p.click("#nsEditStatic");
   assert.equal(await p.locator("#nsEffect").inputValue(),"0");
   assert.equal(await p.locator("[data-ns-led]").count(),136);
   await p.locator('[data-ns-select="North"]').click();
   await p.locator("#keyColorHex").fill("#aa6633");
   await p.locator("#keyColorHex").blur();
   await apply();
   assert.deepEqual(await p.evaluate(()=>keyboard.data.slice(0,3)),[170,102,51]);
   await p.locator("#nsLedEnabled").click({force:true});
   assert.equal(await p.locator("#nsEffect").count(),0);
   assert(await p.locator('[data-lighting-tab="main"]').isEnabled());
   // Preserve prior firmware controls and protocol. Model the device info
   // returned by the validated v0.19.1 parser without enabling live WebHID.
   const rate=input=>p.locator('input[name="nsRate"][value="'+input+'"]');
   const loadRates=async(version,uid)=>p.evaluate(async({version,uid})=>{
     state.hardware.info={...state.hardware.info,customFirmware:version,uidHex:uid};
     keyboard.rates=[60,60,60,60]; keyboard.calls=[];
     await loadNsLed(); render();
     return keyboard.calls;
   },{version,uid});
   const uid="2a0000000000000000000000";
   for(const version of ["0.19.0.0","0.19.5.1","0.20.0.2","0.20.1.2","0.20.2.1",null]){
     const calls=await loadRates(version,uid);
     assert(!calls.includes(5)&&!calls.includes(6));
     assert.equal(await rate(60).count(),0);
   }
   assert((await loadRates("0.19.3.0",uid)).includes(5));
   const v020 = ["0.20.0.0","0.20.0.1","0.20.1.0","0.20.1.1"];
   for(const version of ["0.19.4.0","0.19.4.1","0.19.5.0",...v020])
     assert((await loadRates(version,uid)).includes(5));
   const flag=bit=>p.locator('[data-light-option="'+bit+'"]');
   assert.equal(await flag(1).count(),0); // Earlier v0.20 lacks the capability.
   await p.evaluate(()=>{keyboard.lgt=true;keyboard.bits=0;});
   for(const version of v020){
     await loadRates(version,uid);
     const more=p.locator(".rgb-more");
     assert.equal(await more.getAttribute("aria-expanded"),"false");
     assert(await flag(1).isHidden());
     await more.click();
     assert.equal(await flag(2).getAttribute("aria-label"),"Keep lights on when PC is off");
     await flag(2).hover();
     assert.match(await p.locator('[role="tooltip"]:visible').innerText(),/USB port must stay powered/);
     await flag(1).check();
     await flag(2).check();
     assert.equal(await p.evaluate(()=>keyboard.bits),0);
     // The saved split layout starts in Per-key RGB. Turning it off
     // temporarily reveals all three main power switches.
     const checkPanel=async count=>{
       const viewport=p.viewportSize();
       for (const width of [390, 1280, 1920]) {
         await p.setViewportSize({width,height:viewport.height});
         assert(await p.locator(".lighting-command").evaluate((panel,expected)=>{
           const switches=[...panel.querySelectorAll(".lighting-power")];
           const note=panel.querySelector(".lamp-note").getBoundingClientRect();
           return switches.length===expected && switches.every(el=>
             el.clientWidth>=el.scrollWidth && el.getBoundingClientRect().height>0 && el.getBoundingClientRect().bottom<=note.top
           ) && panel.scrollWidth===panel.clientWidth;
         }, count), "Lighting switches and lamp note fit at "+width);
       }
       await p.setViewportSize(viewport);
     };
     await checkPanel(4);
     await p.locator("#nsLedEnabled").uncheck({force:true});
     await checkPanel(7);
     await more.click();
     assert(await flag(2).isHidden() && await p.locator(".lamp-note").isHidden());
     assert.equal(await p.locator(".lighting-command .lighting-power:visible").count(),3);
     await more.click();
     await p.locator("#nsLedEnabled").check({force:true});
     assert.equal(await p.locator(".lamp-note").count(),1);
     assert.equal(await p.evaluate(()=>pendingChangeCount({writable:true,automatic:true})),0);
     await apply();
     assert.equal(await p.evaluate(()=>keyboard.bits),3);
     await loadRates(version,uid);
     assert(await flag(1).isChecked() && await flag(2).isChecked());
     assert.equal(await p.evaluate(()=>profileLed(nsLedCurrent().saved).lightingFlags),3);
     await flag(1).uncheck({force:true});await flag(2).uncheck({force:true});
     await p.evaluate(()=>{revertNsLed();render();});
     assert(await flag(1).isChecked() && await flag(2).isChecked());
     await flag(1).uncheck({force:true});await flag(2).uncheck({force:true});
     await apply();
     assert.equal(await p.evaluate(()=>keyboard.bits),0);
     await more.click();
     assert(!await p.evaluate(()=>keyboard.calls.some(x=>x===2||x===3)));
   }
   assert((await loadRates("0.19.2.0",uid)).includes(5));
   assert.equal(await flag(2).count(),0);
   assert(await rate(60).isChecked());
   await loadRates("0.19.1.0",uid);
   assert.equal(await rate(60).isChecked(),true);
   assert.equal(await p.locator('input[name="nsRate"]').count(),4);
   await p.evaluate(()=>{keyboard.calls=[]});
   await rate(90).check();
   assert.notEqual(await p.locator(".ns-refresh input:checked + span").evaluate(el=>getComputedStyle(el).backgroundColor),"rgba(0, 0, 0, 0)");
   if(process.env.NS_RATE_SCREENSHOT)await p.locator(".ns-refresh").screenshot({path:process.env.NS_RATE_SCREENSHOT});
   assert.equal(await p.evaluate(()=>nsLedPending()),true);
   assert.deepEqual(await p.evaluate(()=>keyboard.calls),[]);
   await apply();
   assert.deepEqual(await p.evaluate(()=>keyboard.calls),[6,5]);
   assert.equal(await p.evaluate(()=>keyboard.rates[0]),90);
   await rate(120).check();
   await p.evaluate(()=>{revertNsLed();render()});
   assert(await rate(90).isChecked());
   assert.equal(await p.evaluate(()=>nsLedPending()),false);
   for(const other of ["2b0000000000000000000000","0".repeat(24),"f".repeat(24),undefined]){
     const calls=await loadRates("0.19.1.0",other);
     assert(!calls.includes(6));
     assert(await rate(60).isChecked());
   }
   await p.evaluate(()=>{
     const key=nsRateKey({uidHex:"2a0000000000000000000000"});
     for(const [i,choice] of [[1,"120"],[2,"75"],[3,"999"]])localStorage.setItem(key+i,choice);
   });
   assert((await loadRates("0.19.1.0",uid)).includes(6));
   assert.deepEqual(await p.evaluate(()=>keyboard.rates),[90,120,75,60]);
   assert(await rate(90).isChecked());
   await p.selectOption("#nsEffect","20");
   assert(await rate(90).isChecked());
   await rate(75).check();await apply();
   assert.equal(await p.evaluate(()=>keyboard.rates[0]),75);
   await p.evaluate(()=>{keyboard.badRate=true;});
   assert(!(await loadRates("0.19.1.0",uid)).includes(6));
   assert.equal(await p.locator('input[name="nsRate"]').count(),0);
   assert.equal(await p.locator("[data-ns-led]").count(),136);
   await reconnect("index.html",false);
   await nav("lighting");
   assert.equal(await p.locator("#nsLedEnabled").count(),0);
   assert.deepEqual(await p.evaluate(()=>keyboard.calls),[]);
   assert.deepEqual(errors,[]);
   console.log("PASS: NS-LED browser connection, split keyboard, Ctrl, rectangle, colors, Apply, profile reload and disable.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
