import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { fixture } from "./fixture.js";
import { validate } from "./schema.js";

// Two independent browser processes. Routes below intercept every request, including
// the local site. No server, Atlas credentials or physical WebHID device are used.
const root = fileURLToPath(new URL("../", import.meta.url));
const site = "http://localhost:4176";
const serialA = "01".repeat(12), serialB = "a2".repeat(12);
const submit = page => page.locator(".cloud-dialog [type=submit]").click();
const card = page => page.locator('[data-cloud-slot="7"]');
const waitForName = (page, name) => card(page).locator("b").filter({hasText:name}).waitFor();
const waitForStatus = (page, text) => page.locator(".cloud-configs [role=status]").filter({hasText:text}).waitFor();

function mockApi() {
  const records = new Map(), requests = [];
  return {
    records, requests, opens:[], offline:false,
    async route(route) {
      const req = route.request(), url = new URL(req.url());
      if (url.origin === site) {
        const file = path.resolve(root, "." + decodeURIComponent(url.pathname));
        if (file.startsWith(root) && statSync(file, {throwIfNoEntry:false})?.isFile()) return route.fulfill({path:file});
      }
      if (url.origin !== "http://127.0.0.1:8787" || this.offline) return route.abort();
      const reply = (json, status = 200) => route.fulfill({json, status, headers:{
        "Access-Control-Allow-Origin":site, "Access-Control-Allow-Methods":"POST, GET, PUT, DELETE, OPTIONS",
        "Access-Control-Allow-Headers":"If-Match, If-None-Match, Content-Type", "Cache-Control":"no-store"
      }});
      const method = req.method();
      if (method === "OPTIONS") return reply({});
      const [, serial, resource, slot] = /^\/v1\/keyboards\/([0-9a-f]{24})\/(open|cloud-slots)(?:\/([1-8]))?$/.exec(url.pathname);
      requests.push([method, serial, resource, slot]);
      if (resource === "open") this.opens.push(url.search);
      if (!slot) {
        const cards = [...records.values()].filter(r => r.serial === serial).map(r => r.card);
        return reply({cards});
      }
      const key = serial + ":" + slot, current = records.get(key);
      if (method === "GET") return current ? reply({bundle:current.bundle, revision:current.card.revision}) : reply({},404);
      if (current ? req.headers()["if-match"] !== '"' + current.card.revision + '"' :
          req.headers()["if-none-match"] !== "*") return reply({},409);
      if (method === "DELETE") {
        records.delete(key);
        return reply({deleted:true});
      }
      const bundle = validate(req.postDataJSON());
      const card = {slot:Number(slot), name:bundle.name, sourceFirmware:bundle.sourceLabel,
        baseFirmware:bundle.firmware.baseVersion, osLayout:bundle.systemMode ? "macOS" : "Windows",
        updatedAt:new Date().toISOString(), revision:randomUUID()};
      records.set(key,{serial,bundle,card});
      return reply(card,current ? 200 : 201);
    }
  };
}

async function browserPage(t, api, errors) {
  const browser = await chromium.launch({headless:true});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:1820,height:1450}, serviceWorkers:"block"});
  page.setDefaultTimeout(5000);
  page.on("pageerror",error => errors.push(error.message));
  await page.route("**/*", r => api.route(r));
  await page.addInitScript(() => {
    Object.defineProperty(navigator,"hid",{value:Object.assign(new EventTarget(),{getDevices:async()=>[],requestDevice:async()=>[]})});
  });
  await page.goto(site + "/index.html#profiles");
  return page;
}

// Exercise real capture, migration, staging, applyChanges and write verification.
// Replace only peripheral I/O, polling and the unrelated page refresh after a write.
async function connect(page, serial, custom = false) {
  await page.evaluate(({serial,custom,data}) => {
    const names = ["One","Two","Three","Four"];
    const device = window.board = {slot:1, switches:[], writes:[], reads:[], names,
      lighting:names.map(() => structuredClone(data.profile.lighting))};
    const record = (kind,value) => device.writes.push({
      kind, value, slot:device.slot, backup:inactiveProfiles().map(r => r.bundle.name)
    });
    const transport = state.transport = {
      connected:true, nativeAutosave:true,
      getConfigList:async()=>[0,1,2,3], getCurrentConfig:async()=>device.slot, getSystemMode:async()=>0,
      switchConfig:async slot=>{ device.slot=slot; device.switches.push(slot); },
      getConfigName:async slot=>{ device.reads.push(names[slot]); return names[slot]; },
      setConfigName:async (slot,name)=>{ record("name",name); names[slot]=name; },
      getReportRate:async()=>1, getLightingSleepTime:async()=>10, getShakeOptimization:async()=>false,
      getPerformance:async()=>({...data.profile.performance[0],...data.switches[0]}),
      getKeyLayout:async(layer,row)=>({layer,row,keycodes:Array(21).fill(0x0106 + layer * 256)}),
      getAdvancedKey:async()=>({mode:4,keycode:5,time:180}),
      getMacroSpaceInfo:async()=>({count:16,capacity:4096}),
      getMacroMode:async macroId=>({...data.native.macros[macroId],valid:true,actionCount:64}),
      getMacroActions:async id=>data.native.macros[id].actions,
      readCustomLighting:async(rows,cols,area)=>area ? data.sharedStrip : data.custom.mainRgb,
      getLightingBase:async area=>{
        const light=device.lighting[device.slot];
        return structuredClone(area ? light.decorative.base : light.base);
      },
      setLightingBase:async base=>{
        record("brightness",base.brightness);
        device.lighting[device.slot].base=structuredClone(base);
      },
      getLightingPalette:async()=>Array(8).fill({r:25,g:27,b:24}),
      saveParameters:async()=>{}
    };
    const info = state.hardware.info = {firmware:"0.1.3.0",firmwareDisplay:"0.1.3.0",serialHex:serial,runMode:0,boardId:0x0030000a};
    if (custom) {
      Object.assign(info,{customFirmware:"0.19.4.0",firmwareDisplay:"v0.19.4 Endgame · Development candidate",nsLed:true,nsLedMax:true});
      Object.assign(fnLightingView,{transport,caps:{verified:true,persistent:true,profiles:4,layers:3,rows:6,cols:21},
        mainCaps:{verified:true},client:{read:async(slot,layer)=>layer ?
          {...data.custom.fnLighting[layer-1],revision:4} : {matrix:data.custom.mainRgb}}});
      readProfileLed=async()=>({value:data.custom.perLedRgb});
      window.AE64GamepadProtocol={...window.AE64GamepadProtocol,
        read:async()=>({config:data.custom.gamepad,persistent:true,usbDeviceSwitch:true}),
        readUsbState:async()=>({enabled:true}), readRecovery:async()=>({mouseSpeed:500,preference:1})};
    }
    startProfilePolling=()=>{};
    reloadProfileFromDevice=async slot=>{state.profile.profileIndex=slot;};
    state.hardware.configIndexes=[0,1,2,3];
    state.hardware.configNames=names.slice();
    state.page="settings";
    state.autoApply=true;
    state.profile.profileIndex=1;
    state.profile.settings.systemMode=0;
    openWorkspace();
    AE64Cloud.open();
  },{serial,custom,data:fixture()});
}

test("onboard drops copy into browser storage without cloud, writes or changing the active slot",async t=>{
  const api=mockApi(), errors=[];
  const page=await browserPage(t,api,errors);
  await connect(page,serialA,true);
  await waitForStatus(page,"0 of 8");
  assert.match(await page.locator(".cloud-configs .panel-head").innerText(),/online for this keyboard/);
  const local=page.locator(".reloaded-inactive-profiles");
  assert.match(await local.innerText(),/this browser only/);
  const requests=api.requests.length;
  const source=slot=>page.locator('[data-reloaded-slot="'+slot+'"]');
  const saved=()=>page.evaluate(()=>inactiveProfiles().map(r=>r.bundle.name));
  // At laptop height the destination starts below the fold. Begin the drag
  // before scrolling, so the source slot and its copy gesture stay bound.
  await page.setViewportSize({width:1366,height:768});
  await source(0).hover();
  await page.mouse.down();
  const start=await source(0).boundingBox();
  await page.mouse.move(start.x+start.width/2,start.y+start.height/2+20,{steps:5});
  const empty=local.locator(".inactive-profile-empty");
  await empty.scrollIntoViewIfNeeded();
  const end=await empty.boundingBox();
  await page.mouse.move(end.x+20,end.y+20,{steps:5});
  await page.locator(".reloaded-inactive-profiles.drop-target").waitFor();
  await page.mouse.up();
  await page.setViewportSize({width:1820,height:1450});
  await local.locator("b").filter({hasText:"One"}).waitFor();
  const copy=await page.evaluate(()=>inactiveProfiles()[0].bundle);
  assert.equal(copy.custom.gamepad.bindings.length,24);
  assert.equal(copy.custom.perLedRgb.fps,90);
  assert.equal(copy.custom.fnLighting.length,3);
  assert.equal(copy.native.macros[15].actions.length,64);
  assert.equal(copy.reference,undefined);
  assert.equal(copy.sharedStrip,undefined);
  // Drop on an existing card. Its copy is retained, not overwritten.
  await source(2).dragTo(local.locator(".inactive-profile-card"));
  await local.locator("b").filter({hasText:"Three"}).waitFor();
  await local.locator("[data-save-inactive]").click();
  await local.locator("b").filter({hasText:"Two"}).waitFor();
  assert.deepEqual(await saved(),["One","Three","Two"]);
  assert.deepEqual(await page.evaluate(()=>[board.slot,board.switches,board.writes]),[1,[0,1,2,1],[]]);
  assert.equal(api.requests.length,requests);
  assert.deepEqual(errors,[]);
});

test("browser copies work with cloud offline and reject foreign drags, pending edits and failed reads",async t=>{
  const api=mockApi(), errors=[];
  api.offline=true;
  const page=await browserPage(t,api,errors);
  await connect(page,serialB);
  await waitForStatus(page,"Cloud Configs unavailable");
  const panel=page.locator(".reloaded-inactive-profiles");
  const drop=()=>page.locator('[data-reloaded-slot="3"]').dragTo(panel);
  await panel.evaluate(el=>{
    const dataTransfer=new DataTransfer();
    dataTransfer.setData(reloadedProfileDragType,"3");
    el.dispatchEvent(new DragEvent("drop",{dataTransfer,bubbles:true,cancelable:true}));
  });
  await page.evaluate(()=>{state.profileTransfer={};});
  await drop();
  assert.match(await page.locator("#toast").innerText(),/apply or revert/i);
  assert.deepEqual(await page.evaluate(()=>[board.switches,inactiveProfiles()]),[[],[]]);
  await page.evaluate(()=>{
    state.profileTransfer=null;
    board.old=state.transport.getMacroMode;
    state.transport.getMacroMode=async macroId=>({macroId,valid:true});
  });
  await drop();
  assert.match(await page.locator("#toast").innerText(),/macro header/i);
  assert.deepEqual(await page.evaluate(()=>[board.slot,board.switches,inactiveProfiles()]),[1,[3,1],[]]);
  await page.evaluate(()=>{state.transport.getMacroMode=board.old;});
  await drop();
  await panel.locator("b").filter({hasText:"Four"}).waitFor();
  assert.deepEqual(await page.evaluate(()=>[board.slot,board.switches,board.writes]),[1,[3,1,3,1],[]]);
  await page.evaluate(()=>{
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v) {
      if (k===inactiveProfileStorageKey) throw new DOMException("Storage quota exceeded","QuotaExceededError");
      return set.call(this,k,v);
    };
  });
  await drop();
  assert.match(await page.locator("#toast").innerText(),/quota exceeded/i);
  assert.deepEqual(await page.evaluate(()=>[board.slot,board.writes,inactiveProfiles().map(r=>r.bundle.name)]),[1,[],["Four"]]);
  assert.deepEqual(errors,[]);
});

test("only a new keyboard session marks the cloud open as a connection",async t=>{
  const api=mockApi(), errors=[];
  const page=await browserPage(t,api,errors);
  await connect(page,serialA);
  await waitForStatus(page,"0 of 8");
  api.offline=true;
  const reload=page.locator(".cloud-configs [data-refresh]");
  await reload.click();
  await waitForStatus(page,"Cloud Configs unavailable");
  api.offline=false;
  await reload.click();
  await waitForStatus(page,"0 of 8");
  await connect(page,serialA);
  await waitForStatus(page,"0 of 8");
  assert.deepEqual(api.opens,["?event=connected","","?event=connected"]);
  assert.deepEqual(errors,[]);
});

test("two browsers share only the same serial and require explicit verified replacement",async t=>{
  const api = mockApi(), errors = [];
  const [a,b] = await Promise.all([browserPage(t,api,errors),browserPage(t,api,errors)]);
  await connect(a,serialA,true);
  await waitForStatus(a,"0 of 8");
  assert.equal(await a.locator("[data-reloaded-slot]").count(),4);
  assert.equal(await a.getByText("Drop an onboard profile here").count(),8);
  await a.locator('[data-reloaded-slot="2"]').dragTo(card(a));
  await waitForName(a,"Three");
  assert.deepEqual(await a.evaluate(()=>board.switches),[2,1]);
  const stored = () => api.records.get(serialA+":7").bundle;
  assert.equal(stored().native.macros[15].actions.length,64);
  assert.equal(stored().native.advanced.length,64);
  assert.equal(stored().custom.perLedRgb.fps,90);
  assert.equal(stored().custom.gamepad.bindings.length,24);
  assert.deepEqual(Object.keys(stored().profile.keycodes),["0","1","2","3"]);
  await a.locator('[data-reloaded-slot="0"]').dragTo(card(a));
  await a.getByText("Replace cloud slot 7?").waitFor();
  await a.locator(".cloud-dialog").getByText("Cancel").click();
  await waitForStatus(a,"1 of 8");
  assert.equal(stored().name,"Three");

  await connect(b,serialB);
  await waitForStatus(b,"0 of 8");
  await connect(b,serialA);
  await waitForName(b,"Three");
  assert.equal(api.requests.filter(([method])=>method==="GET").length,0,"listing must be lazy");
  for (const page of [a,b]) {
    await card(page).locator("[data-edit]").click();
    await page.locator(".cloud-dialog [name=name]").fill(page===a ? "Newest" : "Stale");
  }
  await a.locator(".cloud-dialog [name=brightness]").fill("43");
  await submit(a);
  await waitForName(a,"Newest");
  assert.equal(stored().profile.lighting.base.brightness,43);
  assert.equal(stored().sourceLabel,"v0.19.4 Endgame · base v0.1.3.0");
  await submit(b);
  await waitForName(b,"Newest");
  assert.equal(api.requests.filter(([method])=>method==="PUT").length,3,"the stale draft attempted a conditional save");
  assert.deepEqual(api.requests.at(-1),["GET",serialA,"cloud-slots",undefined],"conflict refreshed the list");
  assert.equal(stored().name,"Newest");
  for (const page of [a,b]) assert.deepEqual(await page.evaluate(()=>board.writes),[]);

  await b.evaluate(()=>{
    const save=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
      if (k===inactiveProfileStorageKey && board.full) throw new DOMException("Backup quota exceeded","QuotaExceededError");
      return save.call(this,k,v);
    };
    board.full=true;
  });
  const review = async () => {
    await card(b).dragTo(b.locator('[data-reloaded-slot="3"]'));
    const text=await b.locator(".cloud-dialog").innerText();
    for (const item of ["Replace onboard slot 4?", "v0.19.4 Endgame", "Keyboard · v0.1.3.0", "strip colors", "Skipped", "Per LED RGB"])
      assert.ok(text.includes(item),text);
    assert.deepEqual(await b.evaluate(()=>board.writes),[]);
    await submit(b);
    await waitForStatus(b,"1 of 8");
  };
  await review();
  assert.deepEqual(await b.evaluate(()=>board.writes),[]);
  assert.equal(await b.evaluate(()=>board.slot),1);
  await b.evaluate(()=>{board.full=false;});
  await review();
  const result=await b.evaluate(()=>({writes:board.writes,slot:board.slot,lastRead:board.reads.at(-1),auto:state.autoApply}));
  assert.deepEqual(result,{writes:[
    {kind:"brightness",value:43,slot:3,backup:["Four"]},
    {kind:"name",value:"Newest",slot:3,backup:["Four"]}
  ],slot:1,lastRead:"Newest",auto:true});
  assert.equal(stored().name,"Newest");

  api.offline=true;
  await b.locator(".cloud-configs [data-refresh]").click();
  await waitForStatus(b,"Cloud Configs unavailable");
  assert.equal(await b.locator("[data-load-profile]:enabled").count(),4);
  api.offline=false;
  await b.locator(".cloud-configs [data-refresh]").click();
  await waitForName(b,"Newest");
  await waitForStatus(b,"1 of 8");
  await card(b).locator("[data-delete]").click();
  await submit(b);
  await waitForStatus(b,"0 of 8");
  assert.equal(api.records.size,0);
  assert.deepEqual(errors,[]);
});

test("factory-to-factory button flow, cancelled edits and failed read-back",async t=>{
  const api=mockApi(), errors=[];
  const page=await browserPage(t,api,errors);
  await connect(page,serialB);
  await waitForStatus(page,"0 of 8");
  const choose=async value=>{
    await page.locator(".cloud-dialog select").selectOption(String(value));
    await submit(page);
  };
  await page.locator(".cloud-configs [data-save]").click();
  await choose(2);
  await choose(7);
  await waitForName(page,"Three");
  const saved=api.records.get(serialB+":7");
  assert.equal(saved.bundle.firmware.family,"factory");
  assert.ok(saved.bundle.sharedMain.length);
  await card(page).locator("[data-edit]").click();
  await page.locator(".cloud-dialog [name=name]").fill("Cancelled");
  await page.locator(".cloud-dialog").getByText("Cancel").click();
  await waitForStatus(page,"1 of 8");
  assert.equal(api.records.get(serialB+":7").card.revision,saved.card.revision);
  const restore=async target=>{
    await card(page).locator("[data-load]").click();
    await choose(target);
    const review=await page.locator(".cloud-dialog[open]").filter({hasText:"Replace onboard slot"}).innerText();
    assert.match(review,/Main RGB, strip colors/);
    assert.match(review,/Skipped · none/);
    await submit(page);
    await waitForStatus(page,"1 of 8");
  };
  await restore(0);
  assert.deepEqual(await page.evaluate(()=>board.writes),[{kind:"name",value:"Three",slot:0,backup:["One"]}]);
  // Simulate a device acknowledging a name write without persisting it.
  await page.evaluate(()=>{state.transport.setConfigName=async()=>{};});
  await restore(3);
  assert.match(await page.locator("#toast").innerText(),/Slot 4 may be partially written/);
  assert.deepEqual(await page.evaluate(()=>inactiveProfiles().map(r=>r.bundle.name)),["One","Four"]);
  assert.equal(api.records.get(serialB+":7").card.revision,saved.card.revision);
  assert.deepEqual(errors,[]);
});
