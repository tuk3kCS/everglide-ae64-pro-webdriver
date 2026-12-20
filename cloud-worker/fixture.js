import {readFileSync} from "node:fs";
import {parseProfileBundle} from "./generated.js";
export function fixture(actions = 64) {
  const data = JSON.parse(readFileSync(new URL("../assets/profiles/typing.json",import.meta.url)));
  data.firmware = {family:"custom",version:"0.19.4.0",baseVersion:"0.1.3.0"};
  data.custom.perLedRgb = {enabled:true,paint:true,effect:0,speed:50,brightness:100,fps:90,colors:Array(136).fill("#235689")};
  data.native.advanced = Array.from({length:64},(_,id)=>({id,mode:1,keycodes:[4,5,6,7],travels:[1,2,3,4],deadzones:[0.1,0.2]}));
  data.native.macros = actions ? Array.from({length:16},(_,macroId)=>({macroId,mode:4,repeatCount:65535,
    actions:Array.from({length:actions},(_,i)=>({pressed:i%2===0,delay:32767,keycode:65535}))})) : [];
  return JSON.parse(JSON.stringify({...parseProfileBundle(data),sourceLabel:"v0.19.4 Endgame · base v0.1.3.0",
    switches:Array(64).fill({axisV2Id:1,axisRangeMax:3600,axisCoefficient:0}),
    reference:{reportRate:1,sleepTime:10,shake:false}}));
}
