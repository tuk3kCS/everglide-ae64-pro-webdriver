"use strict";

function maxLedEditor(s) {
  const d=s.draft;
  const presets=[...AE64NSLed.effects].map(([id,name])=>
    `<option value="${id}" ${d.effect===id?"selected":""}>${id?"L"+id+" · ":""}${name}</option>`).join("");
  const staticPanel=`<section class="panel rgb-editor-panel">
    <div class="panel-head"><h2>LED color</h2><span class="badge ready">RGB888</span></div>
    ${perKeyColorPicker(nsLedColor(),!s.selection.size)}
    <div class="apply-row">${["North","South","Both","None"].map(name=>
      `<button type="button" class="button ghost" data-ns-select="${name}">${name}</button>`).join("")}</div>
  </section>`;
  const motionPanel=`<section class="panel rgb-editor-panel ns-motion">
    <div class="panel-head"><h2>Effect color</h2><span class="badge ready">10 ROWS</span></div>
    <div class="ns-sources">${[false,true].map(paint=>`<button type="button" class="button ghost"
      data-ns-paint="${Number(paint)}" aria-pressed="${paint===d.paint}">
      <i aria-hidden="true" style="background:linear-gradient(100deg,${paint?d.colors.filter((c,i,a)=>a.indexOf(c)===i).slice(0,12).concat(d.colors[135]).join(","):"#ff5265,#ffcb32,#64dc9d,#47b5ff,#ad75ff,#ff5265"})"></i>
      ${paint?"My LED colors":"Spectrum"}</button>`).join("")}</div>
    <p>${d.paint?"The animation follows your static artwork. Black LEDs stay off.":"The animation cycles through the spectrum. Your static artwork stays saved."}</p>
    <div class="apply-row"><button type="button" class="button ghost" id="nsEditStatic">Edit static colors</button>
    <button type="button" class="button ghost" id="nsPause">Pause preview</button></div>
    <p class="capture-note">${d.effect===20?"Click a virtual key to test a ripple. Physical key presses start ripples on the keyboard.":"The keyboard runs the animation on its own after Apply changes."} Live hardware RGB still monitors the strip.</p>
  </section>`;
  return `<div class="lighting-layout reloaded-rgb-editors ns-led-editor ns-max">
    <section class="panel rgb-editor-panel reloaded-effects">
      <div class="panel-head"><h2>Per LED effects</h2><span class="badge">PROFILE ${s.profile+1}</span></div>
      <div class="reloaded-effect-header"><label class="field"><span>Effect preset</span>
        <select id="nsEffect" data-keyboard-input="allow">${presets}</select></label></div>
      <div class="lighting-tune-panel reloaded-effect-parameters">
        <p class="effect-description">${d.effect?keyboardEffects[d.effect-1]:"Select the upper or lower half of a key to paint it. Space has five LEDs on each side."}</p>
        ${lightingRange("nsBrightness",t("lightingBrightness"),d.brightness,"Dark to bright")}
        ${d.effect?lightingRange("nsSpeed",t("lightingSpeed"),d.speed,"Slow to fast"):""}
        ${s.rates?`<fieldset class="ns-refresh" aria-describedby="nsRefreshHint">
          <legend>Refresh per side</legend>
          <div>${AE64NSLed.rates.map(fps=>`<label><input type="radio" name="nsRate" value="${fps}"
            ${d.fps===fps?"checked":""} ${state.writeInFlight?"disabled":""}><span>${fps} Hz</span></label>`).join("")}</div>
          <small id="nsRefreshHint">Higher targets may reduce flicker. Actual rates depend on the effect and keyboard load.
            ${s.rateKey?"This browser restores your choice when you connect.":"Applies until the keyboard restarts."}
            Startup defaults to 60 Hz.</small>
        </fieldset>`:""}
      </div>
      <p>Use Apply changes to save. Auto apply skips per-LED settings.</p>
    </section>${d.effect?motionPanel:staticPanel}</div>`;
}

function maxLedCell(node,rgb) {
  const [r,g,b]=rgb;
  node.style.backgroundColor="rgb("+rgb.join(",")+")";
  node.style.color=r*.30+g*.59+b*.11>145?"#0b1520":"#fff";
}
function bindMaxLed(s) {
  const d=s.draft, effect=document.querySelector("#nsEffect");
  const cells=Array.from(document.querySelectorAll("[data-ns-led]"));
  const rings=[];
  let phase=0,last=performance.now(),paused=matchMedia("(prefers-reduced-motion: reduce)").matches;
  function draw() {
    for (const node of cells)
      maxLedCell(node,AE64MaxPreview.color(d,Number(node.dataset.nsLed),(phase>>8)&255,rings));
  }
  const choose=id=>{
    if (state.writeInFlight) return;
    d.effect=id;
    render();
  };
  effect.addEventListener("change",()=>choose(Number(effect.value)));
  if (s.rates) document.querySelectorAll('input[name="nsRate"]').forEach(radio=>{
    radio.addEventListener("change",()=>{
      if (state.writeInFlight || !radio.checked || nsLedCurrent()!==s) return;
      d.fps=Number(radio.value);
      renderStatus();
    });
  });
  for (const [id,key] of [["nsBrightness","brightness"],["nsSpeed","speed"]]) {
    const slider=document.getElementById(id);
    slider?.addEventListener("input",()=>{
      if (state.writeInFlight) return;
      d[key]=Number(slider.value);
      document.getElementById(id+"Value").value=slider.value;
      draw();renderStatus();
    });
  }
  if (!d.effect) {draw();return false;}
  document.querySelector("#lightingSelectionSummary").textContent="136 LEDs · 10 rows";
  document.querySelector("#nsEditStatic").onclick=()=>choose(0);
  document.querySelectorAll("[data-ns-paint]").forEach(button=>button.onclick=()=>{
    if (state.writeInFlight) return;
    d.paint=button.dataset.nsPaint==="1";
    document.querySelectorAll("[data-ns-paint]").forEach(n=>n.setAttribute("aria-pressed",String(n===button)));
    document.querySelector(".ns-motion > p").textContent=d.paint?
      "The animation follows your static artwork. Black LEDs stay off.":"The animation cycles through the spectrum. Your static artwork stays saved.";
    draw();renderStatus();
  });
  function ripple(i) {
    // The five Space LEDs share one physical source at cell 60.
    const {x,y}=AE64MaxPreview.grid[i>=58&&i<=62?60:i];
    if (rings.length<12) rings.push({x,y:y+4,age:0});
    draw();
  }
  if (d.effect===20) {
    ripple(34);
    for (const node of cells) node.onclick=()=>ripple(Number(node.dataset.nsLed)%68);
  }
  const pause=document.querySelector("#nsPause");
  function tick(now) {
    if (paused || !effect.isConnected || nsLedCurrent()!==s || !nsLedEditing())return;
    if (now-last>=32) {
      const delta=Math.min(100,Math.floor(now-last))*(8+Math.floor(d.speed*2/5));
      last=now;phase+=delta;
      for (const w of rings)w.age+=delta;
      while (rings.length && rings[0].age>=42000)rings.shift();
      draw();
    }
    frame=requestAnimationFrame(tick);
  }
  let frame;
  function playback() {
    pause.textContent=paused?"Play preview":"Pause preview";
    last=performance.now();
    if(frame)cancelAnimationFrame(frame);
    if (!paused)frame=requestAnimationFrame(tick);
  }
  pause.onclick=()=>{paused=!paused;playback();};
  draw();playback();
  return true;
}
