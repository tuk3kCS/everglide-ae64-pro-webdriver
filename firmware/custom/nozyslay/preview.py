"""Generate the local comparison from actual emulated frame buffers, without WebHID."""
import base64
import json
from verify import Board, STOCK, PATCH, KEYS, HERE, check, sha

check(PATCH)
events = {0: 44, 10: 52, 20: 68}  # W, P, G in sparse 21-column native records
labels = "Esc 1 2 3 4 5 6 7 8 9 0 - = Bksp Tab Q W E R T Y U I O P [ ] \\ Caps A S D F G H J K L ; ' Enter Shift Z X C V B N M , . / Shift ↑ Del Ctrl Win Alt Space Alt Fn ← ↓ →".split()
assert len(labels) == len(KEYS) == 64
frames = []
for data in [STOCK, PATCH]:
    board = Board(data)
    colors = bytearray()
    for t in range(86):
        if t in events:
            board.key(events[t], 1)
        if t-1 in events:
            board.key(events[t-1], 11)
        pixels = board.frame()
        for slot in KEYS:
            row, col = divmod(slot, 21)
            i = 4 * (15*row + col)
            colors.extend(pixels[i:i+3])
    frames.append(base64.b64encode(colors).decode())

html = """<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AE64 Pro · L20 comparison</title>
<style>
*{box-sizing:border-box}body{background:#151619;color:#fafafa;margin:0;font:15px system-ui}
main{width:min(96%,1240px);margin:4vh auto}h1{font-size:clamp(23px,4vw,34px);margin:6px 0}
small,b{color:#ffda72;letter-spacing:.08em}p{color:#bac0ca;margin:8px 0 20px;line-height:1.55}
section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
article,nav{padding:16px;background:#222429;border:1px solid #383c44;border-radius:14px}
h2{font-size:18px;margin:0 0 4px}article p{font-size:14px}
.keys{background:#0d0e10;border-radius:8px;padding:7px;container-type:inline-size}
.row,nav{display:flex;gap:4px}.row+.row{margin-top:4px}
i{display:grid;place-items:center;min-width:0;flex:1;border-radius:4px;height:6cqw;min-height:19px;
 font:600 clamp(7px,1.7cqw,12px) system-ui;color:#eee;background:var(--rgb);text-shadow:0 1px 3px #000,0 0 3px #000}
.hit{outline:2px solid white}nav{margin:14px 0;align-items:center;gap:14px;flex-wrap:wrap}
button{font:inherit;color:#eee;border:1px solid #51535b;border-radius:7px;background:#30323a;padding:7px 13px;cursor:pointer}
#play{background:#ffd456;color:#17181a;font-weight:700;min-width:85px}
input{accent-color:#ffd456;flex:1;min-width:100px}output{font-variant-numeric:tabular-nums;min-width:82px}
footer{color:#939aa7;font-size:13px;line-height:1.6}code{overflow-wrap:anywhere}
@media(max-width:850px){section{grid-template-columns:1fr}article p{margin-bottom:10px}main{margin:12px auto}nav{gap:7px}}
</style>
<main><small>AE64 PRO &nbsp; / &nbsp; ISSUE #49</small><h1>L20 ripple comparison</h1>
<p>Watch W, then P, then G. Pause and drag the slider to compare the same frame on both keyboards.</p>
<section>
<article><h2>Factory v0.1.0.0</h2><p>Each press replaces the previous wave.</p><div class="keys"></div></article>
<article><h2>v0.1.0.0-NozySlay</h2><p>Earlier waves keep moving as new ones begin.</p><div class="keys"></div></article>
</section>
<nav><button id="play">Play</button><input aria-label="Effect frame" id="time" type="range" min="0" max="85" value="24"><output></output><span>Jump to</span>
<button data-t="0">W</button><button data-t="10">P</button><button data-t="20">G</button></nav>
<footer>Emulated L20 output before the LED compositor. Playback slowed for inspection. One sample per key, including the center LED of Space. Physical timing and brightness may differ.<br>
Image SHA-256 &nbsp;<code>HASH</code></footer></main>
<script>
const frames=DATA.map(atobSafe), names=LABELS, slots=SLOTS, events=EVENTS;
function atobSafe(value){return atob(value)}
const boards=[...document.querySelectorAll(".keys")].map(box=>{
  let row;
  return names.map((name,k)=>{
    if(k===0||Math.floor(slots[k]/21)!==Math.floor(slots[k-1]/21)){
      row=document.createElement("div");row.className="row";box.append(row);
    }
    const key=document.createElement("i");key.textContent=name;row.append(key);
    key.style.flex=({13:2,14:1.5,27:1.5,28:1.75,40:2.25,41:2,55:1.25,56:1.25,57:1.25,58:6.25})[k]||1;
    return key;
  });
});
const time=document.querySelector("#time"),play=document.querySelector("#play");
function draw(t){
  time.value=t;document.querySelector("output").textContent="Frame "+t;
  boards.forEach((board,i)=>board.forEach((key,k)=>{
    const o=3*(t*64+k), f=frames[i], r=f.charCodeAt(o), g=f.charCodeAt(o+1), b=f.charCodeAt(o+2);
    key.style.setProperty("--rgb",r+g+b?"rgb("+[r,g,b].join(",")+")":"#272a30");
    key.classList.toggle("hit",slots[k]===events[t]);
  }));
}
let timer;
function pause(){clearInterval(timer);timer=null;play.textContent="Play"}
play.onclick=()=>{if(timer)return pause();play.textContent="Pause";timer=setInterval(()=>draw((+time.value+1)%86),80)};
time.oninput=()=>{pause();draw(+time.value)};
document.querySelectorAll("[data-t]").forEach(button=>button.onclick=()=>{pause();draw(+button.dataset.t)});
draw(+time.value);
</script></html>"""
for key, value in [("SLOTS", KEYS), ("EVENTS",events), ("LABELS",labels), ("DATA",frames)]:
    html = html.replace(key, json.dumps(value))
target = HERE.parents[2] / "dist" / "nozyslay.html"
target.parent.mkdir(exist_ok=True)
target.write_text(html.replace("HASH", sha(PATCH)), encoding="utf8")
print(target)
