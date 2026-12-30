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
  async function send(method,slot,headers={},data,serial=id,country) {
    const route = String(slot).startsWith("open") ? slot : "cloud-slots"+(slot===null?"":"/"+slot);
    const req=new Request("https://api.test/v1/keyboards/"+serial+"/"+route,
      {method,headers:{Origin:origin,"Content-Type":"application/json",...headers},body:data});
    if (country !== undefined) Object.defineProperty(req,"cf",{value:{country}});
    const res=await handle(req,env,()=>db);
    assert.equal(res.headers.get("Cache-Control"),"no-store");
    return {status:res.status,...await res.json()};
  }
  const open=country=>send("POST","open",{},undefined,id,country);
  const keyboards=db.collection("keyboards");
  const getRecord=()=>keyboards.findOne({_id:id});
  const connected="open?event=connected";
  const since=Date.now();
  for (const r of await Promise.all([1,2].map(()=>send("POST",connected,{},'{"lastConnectedAt":"2099-01-01"}',other))))
    assert.deepEqual(r,{status:200,cards:[]});
  const firstConnection=await keyboards.findOne({_id:other});
  assert.ok(firstConnection.lastConnectedAt instanceof Date);
  assert.ok(+firstConnection.lastConnectedAt >= since && +firstConnection.lastConnectedAt <= Date.now());
  for(const r of await Promise.all([open("VN"),open("US"),open("VN")]))
    assert.deepEqual(r,{status:200,cards:[]});
  assert.equal(await keyboards.countDocuments(),2);
  const initial=await getRecord();
  assert.deepEqual(initial.countries.slice().sort(),["US","VN"]);
  assert.deepEqual(Object.keys(initial).sort(),["_id","countries","createdAt"]);
  for (const country of [undefined,null,"XX","T1","ZZ","USA","",["CA"],"VN"]) await open(country);
  await send("POST","open",{"CF-IPCountry":"FR","CF-Connecting-IP":"192.0.2.1"},'{"country":"GB"}');
  await send("GET",null,{},undefined,id,"DE");
  assert.equal((await send("POST","open",{Origin:"https://evil.invalid"},undefined,id,"CA")).status,403);
  assert.deepEqual(await getRecord(),initial);
  const oldId="cd".repeat(12), createdAt=new Date(0);
  await keyboards.insertOne({_id:oldId,createdAt});
  await send("POST","open",{},undefined,oldId,"JP");
  assert.deepEqual(await keyboards.findOne({_id:oldId}),{_id:oldId,createdAt,countries:["JP"]});
  await keyboards.updateOne({_id:id},{$set:{lastConnectedAt:createdAt}});
  assert.equal((await send("POST",connected,{Origin:"https://evil.invalid"})).status,403);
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
  const {cards}=await open("CA");
  const updated=await getRecord();
  assert.deepEqual(updated.countries.sort(),["CA","US","VN"]);
  assert.deepEqual(updated.createdAt,initial.createdAt);
  assert.deepEqual(updated.lastConnectedAt,createdAt,"profile operations and plain opens leave the connection date alone");
  const reconnected=await send("POST",connected);
  assert.deepEqual(reconnected,{status:200,cards});
  const latest=await getRecord();
  assert.ok(latest.lastConnectedAt > createdAt);
  assert.deepEqual(latest.createdAt,initial.createdAt);
  assert.deepEqual(latest.countries.sort(),updated.countries);
  assert.deepEqual(await keyboards.findOne({_id:other}),firstConnection);
  assert.equal(cards.length,8);
  assert.ok(!cards.some(card=>"bundle" in card));
  assert.deepEqual((await send("GET",8)).bundle,JSON.parse(body));
  assert.deepEqual((await send("POST","open",{},undefined,other)).cards,[]);
  assert.equal((await send("GET",8,{},undefined,other)).status,404);
  assert.deepEqual((await keyboards.findOne({_id:other})).countries,[]);
  env.OPEN_LIMIT.limit=async()=>({success:false});
  assert.equal((await send("POST",connected)).status,429);
  assert.deepEqual((await getRecord()).lastConnectedAt,latest.lastConnectedAt);
  assert.equal((await open("JP")).status,429);
  assert.deepEqual((await getRecord()).countries.sort(),updated.countries);
  env.SLOT_LIMIT.limit=async()=>({success:false});
  assert.equal((await send("GET",1)).status,429);
});
