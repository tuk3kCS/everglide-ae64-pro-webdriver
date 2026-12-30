"use strict";
// Compare all 90 logical pixels and the requested delay on every sampled frame.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const {createHash} = require("node:crypto");
const {references, renderer} = require("../../js/lighting/main-replay.js");
const expected = require("./main-replay-frames.json");
const palette = ["#ff0000","#123456","#ffff00","#0000ff","#ff00ff","#00ffff","#ffffff","#000000"];
let frames = 0;
for (const [key,[version,file,hash]] of Object.entries(references)) {
  const bytes = fs.readFileSync(path.resolve(__dirname,"../../firmware",file));
  assert.equal(createHash("sha256").update(bytes).digest("hex"),hash);
  const image = Uint8Array.from(bytes).buffer;
  const modes = key === "overlap" ? [18,19] : ["max","nozy"].includes(key) ? [19] : Array.from({length:20},(_,i)=>i);
  for (const mode of modes) {
    const digest = createHash("sha256");
    for (const [paletteIndex,speed,direction] of [[0,30,0],[1,100,1]]) {
      const frame = renderer(image,version,{mode,paletteIndex,palette,speed,direction});
      for (let i=0;i<16;i++) {
        const {pixels,delay} = frame(i===1 ? [21] : i===4 ? [24,111] : []);
        assert.equal(pixels.length,90);
        digest.update(Buffer.from([delay])).update(new Uint8Array(pixels.buffer,pixels.byteOffset,pixels.byteLength));
        frames++;
      }
    }
    assert.equal(digest.digest("hex"),expected[key][mode],key+" L"+(mode+1));
  }
}
console.log("PASS",frames,"Main RGB frames including overlapping keys and Space against Unicorn");
