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
       marker=true; tune=[0,100,50,0]; data=null; mode=0; calls=[];
       async sendReport(id,p){
         if(p[0]===8) throw Error("Firmware transfer forbidden");
         const r = new Uint8Array(64);
         if(p[0]===1 && p[1]===2) {
           r.set([1,2,0,0,0,0x30,0,0x0a,0,1,0,0]); r[17]=42;
           if(this.marker) r.set([78,83,76,69,68,Number(this.marker)],48);
           return this.reply(r);
         }
         if(p[0]!==17) return super.sendReport(id,p);
         this.calls.push(p[1]);
         const [,op,slot,n,mode]=p;
         const v=Number(this.marker);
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
   await reconnect("index.html",false);
   await nav("lighting");
   assert.equal(await p.locator("#nsLedEnabled").count(),0);
   assert.deepEqual(await p.evaluate(()=>keyboard.calls),[]);
   assert.deepEqual(errors,[]);
   console.log("PASS: NS-LED browser connection, split keyboard, Ctrl, rectangle, colors, Apply, profile reload and disable.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
