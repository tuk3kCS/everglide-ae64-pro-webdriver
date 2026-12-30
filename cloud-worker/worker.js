import { MongoClient } from "mongodb";
import { validate, maxBytes } from "./schema.js";

const canonical = "https://ae64pro.pages.dev";
const cardFields = { projection: { _id:0, slot:1, name:1, sourceFirmware:1, baseFirmware:1, osLayout:1, revision:1, updatedAt:1 } };
const conflict = { error: "Slot changed in another browser. Review the updated card and try again." };

// Only accept country codes from Cloudflare's edge metadata. Exclude unknown (XX),
// Tor (T1), and unassigned codes. Never persist the IP used for rate limiting.
const countries = new Set(`
AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ
BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ
CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ
DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR
GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY
HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP
KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY
MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ
NA NC NE NF NG NI NL NO NP NR NU NZ OM
PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW
SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ
TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ
UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW
`.trim().split(/\s+/));

async function upload(request) {
  if (!request.body || !/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type") || "")) return 415;
  if (Number(request.headers.get("Content-Length")) > maxBytes) return 413;
  const reader = request.body.getReader(), decoder = new TextDecoder("utf-8",{fatal:true});
  let size = 0, text = "";
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) { await reader.cancel(); return 413; }
    text += decoder.decode(value,{stream:true});
  }
  return validate(JSON.parse(text + decoder.decode()));
}

export async function handle(request, env, connect) {
  const origin = request.headers.get("Origin");
  const headers = new Headers({"Cache-Control":"no-store", Vary:"Origin"});
  const reply = (body,status=200) => Response.json(body,{status,headers});
  const error = (status,message) => reply({error:message},status);
  if (!(env.ORIGINS || canonical).split(",").includes(origin)) return error(403,"Origin denied");
  headers.set("Access-Control-Allow-Origin",origin);
  headers.set("Access-Control-Allow-Headers","Content-Type, If-Match, If-None-Match");
  headers.set("Access-Control-Allow-Methods","POST, GET, PUT, DELETE, OPTIONS");
  const url = new URL(request.url);
  const match = /^\/v1\/keyboards\/([a-f0-9]{24})\/(open|cloud-slots(?:\/([1-8]))?)$/.exec(url.pathname);
  if (!match || /^(0{24}|f{24})$/.test(match[1])) return error(404,"Invalid workspace or slot");
  const [,keyboardId,route,num] = match, slot = Number(num), method = request.method;
  if (method === "OPTIONS") return new Response(null,{status:204,headers});
  const open = route === "open";
  if (!(open ? ["POST"] : num ? ["GET","PUT","DELETE"] : ["GET"]).includes(method)) return error(405,"Method not allowed");
  try {
    const limiter = open ? env.OPEN_LIMIT : env.SLOT_LIMIT;
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    if (!(await limiter.limit({key:ip})).success) return error(429,"Too many requests. Retry shortly.");
    const create = request.headers.get("If-None-Match") === "*";
    const revision = /^"([0-9a-f-]{36})"$/.exec(request.headers.get("If-Match"))?.[1];
    let bundle;
    if (method === "PUT" || method === "DELETE") {
      if (create ? method !== "PUT" || request.headers.has("If-Match") :
          !revision || request.headers.has("If-None-Match")) return error(428,"Specify one revision or create only");
      if (method === "PUT") {
        try { bundle = await upload(request); }
        catch { return error(400,"Invalid or incomplete AE64 profile"); }
        if (typeof bundle === "number") return error(bundle,"Expected a JSON profile up to 4 MiB");
      }
    }
    const db = await connect(), keyboards = db.collection("keyboards"), profiles = db.collection("cloud_profiles");
    const _id = keyboardId + ":" + slot;
    if (open) {
      const country = request.cf?.country;
      const observed = countries.has(country) ? [country] : [];
      await keyboards.updateOne({_id:keyboardId}, {
        $setOnInsert:{createdAt:new Date()},
        // Timestamp only normal connection events. MongoDB supplies the UTC date.
        ...(url.searchParams.get("event") === "connected" ? {$currentDate:{lastConnectedAt:true}} : {}),
        $addToSet:{countries:{$each:observed}}
      }, {upsert:true});
    }
    if (!num) {
      const ids = Array.from({length:8},(_,i)=>keyboardId+":"+(i+1));
      return reply({cards:await profiles.find({_id:{$in:ids}},cardFields).sort({slot:1}).toArray()});
    }
    if (method === "GET") {
      const found = await profiles.findOne({_id},{projection:{_id:0,bundle:1,revision:1}});
      return found ? reply(found) : error(404,"This cloud slot is empty");
    }
    if (method === "DELETE") {
      const result = await profiles.deleteOne({_id,revision});
      return result.deletedCount ? reply({deleted:true}) : reply(conflict,409);
    }
    const {family,version,baseVersion} = bundle.firmware;
    const label = family === "factory" ? (["v0.1.0.0-NS-LED","v0.1.0.0-NzySL-Max"].includes(bundle.sourceLabel.split(" · ")[0]) &&
      bundle.custom.perLedRgb ? bundle.sourceLabel.split(" · ")[0] + " · base v" + baseVersion : "v" + baseVersion) :
      "v" + version.replace(/^(\d+\.\d+\.\d+)\.0$/, "$1") + (version.startsWith("0.19.") ? " Endgame" : "") + " · base v" + baseVersion;
    const card = {slot,name:bundle.name,sourceFirmware:label,baseFirmware:baseVersion,
      osLayout:bundle.systemMode === 1 ? "macOS" : "Windows", revision:crypto.randomUUID(),updatedAt:new Date()};
    const doc = {_id,keyboardId,...card,bundle};
    if (create) {
      if (!await keyboards.findOne({_id:keyboardId})) return error(404,"Open the workspace first");
      try { await profiles.insertOne(doc); }
      catch (err) { if (err.code === 11000) return reply(conflict,409); throw err; }
    } else if (!(await profiles.replaceOne({_id,revision},doc)).matchedCount) return reply(conflict,409);
    return reply(card,create ? 201 : 200);
  } catch { return error(503,"Cloud Configs unavailable"); }
}

export default {
  async fetch(request, env, ctx) {
    let client;
    const response = await handle(request,env,async () => {
      client = new MongoClient(env.MONGODB_URI,{maxPoolSize:1,serverSelectionTimeoutMS:6000,connectTimeoutMS:5000});
      await client.connect();
      return client.db("ae64");
    });
    if (client) ctx.waitUntil(client.close());
    return response;
  }
};
