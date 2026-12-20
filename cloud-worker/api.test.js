import {test} from "node:test";
import assert from "node:assert/strict";
import {MongoMemoryServer} from "mongodb-memory-server-core";
import {MongoClient} from "mongodb";
import {fixture} from "./fixture.js";
import {handle} from "./worker.js";
import {maxBytes,validate} from "./schema.js";

test("measured maximum, invalid and empty banks",()=>{
  for (const n of [0,64,3840]) {
    const profile = fixture(n);
    const size = Buffer.byteLength(JSON.stringify(validate(profile)));
    console.log(n, "actions per macro", size,"bytes");
    assert.ok(size<maxBytes);
  }
  for (const mutate of [b=>delete b.native.macros,b=>delete b.profile.keycodes[3],b=>b.custom.perLedRgb.colors.pop(),
      b=>b.native.macros[0].actions[1].delay=32768,b=>b.switches.pop(),b=>b.systemMode=3,b=>b.usb=true,b=>delete b.custom.perLedRgb,b=>delete b.custom.perLedRgb.fps,
      b=>b.native.macros[0].actions=[],b=>b.reference.usbPreference=999]) {
    const b=fixture(); mutate(b); assert.throws(()=>validate(b));
  }
});
test("MongoDB atomic registration, listing, conflicts, deletion and isolation",async t=>{
  const mongo=await MongoMemoryServer.create({binary:{version:"8.2.11"}});
  const client = new MongoClient(mongo.getUri());
  t.after(async()=>{ await client.close(); await mongo.stop(); });
  const db=client.db("ae64"), id="01".repeat(12), other="ab".repeat(12);
  const limit=async()=>({success:true}), env={OPEN_LIMIT:{limit},SLOT_LIMIT:{limit}};
  const origin="https://ae64pro.pages.dev", body=JSON.stringify(fixture()), create={"If-None-Match":"*"};
  const match=revision=>({"If-Match":'"'+revision+'"'});
  async function send(method,slot,headers={},data,serial=id) {
    const route = slot==="open" ? slot : "cloud-slots"+(slot===null?"":"/"+slot);
    const req=new Request("https://api.test/v1/keyboards/"+serial+"/"+route,
      {method,headers:{Origin:origin,"Content-Type":"application/json",...headers},body:data});
    const res=await handle(req,env,()=>db);
    assert.equal(res.headers.get("Cache-Control"),"no-store");
    return {status:res.status,...await res.json()};
  }
  const open=()=>send("POST","open");
  for(const r of await Promise.all([open(),open(),open()])) assert.deepEqual(r.cards,[]);
  assert.equal(await db.collection("keyboards").countDocuments(),1);
  assert.equal((await send("POST","open",{},undefined,"AB".repeat(12))).status,404);
  assert.equal((await send("GET",null,{Origin:"https://evil.invalid"})).status,403);
  for (const n of [0,9,"01",-1]) assert.equal((await send("PUT",n,create,body)).status,404);
  assert.equal((await send("PUT",1,create,"{}")).status,400);
  assert.equal((await send("PUT",1,create," ".repeat(maxBytes+1))).status,413);
  assert.equal((await send("PUT",1,{},body)).status,428);
  const race=async headers=>Promise.all([send("PUT",1,headers,body),send("PUT",1,headers,body)]);
  const first=await race(create);
  assert.deepEqual(first.map(r=>r.status).sort(),[201,409]);
  const rev=first.find(r=>r.revision).revision;
  const second=await race(match(rev));
  assert.deepEqual(second.map(r=>r.status).sort(),[200,409]);
  const next=second.find(r=>r.revision).revision;
  assert.notEqual(next,rev);
  assert.equal((await send("DELETE",1,match(rev))).status,409);
  assert.equal((await send("DELETE",1,match(next))).status,200);
  assert.equal((await send("GET",1)).status,404);
  for(let n=1;n<=8;n++) assert.equal((await send("PUT",n,create,body)).status,201);
  assert.equal((await send("PUT",1,match(next),body)).status,409);
  const {cards}=await open();
  assert.equal(cards.length,8);
  assert.ok(!cards.some(card=>"bundle" in card));
  assert.deepEqual((await send("GET",8)).bundle,JSON.parse(body));
  assert.deepEqual((await send("POST","open",{},undefined,other)).cards,[]);
  assert.equal((await send("GET",8,{},undefined,other)).status,404);
  env.SLOT_LIMIT.limit=async()=>({success:false});
  assert.equal((await send("GET",1)).status,429);
});
