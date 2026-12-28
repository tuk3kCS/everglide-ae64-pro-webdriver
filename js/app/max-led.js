"use strict";

function maxLedEditor(s) {
  const d=s.draft;
  const presets=[...AE64NSLed.effects].map(([id,name])=>
    `<option value="${id}" ${d.effect===id?"selected":""}>${id?"L"+id+" · ":""}${name}</option>`).join("");
  const staticPanel=`<section class="panel rgb-editor-panel">
    <div class="panel-head"><h2>⟦max-led.LedColor⟧</h2><span class="badge ready">⟦max-led.Rgb888⟧</span></div>
    ${perKeyColorPicker(nsLedColor(),!s.selection.size)}
    <div class="apply-row">${["North","South","Both","None"].map(name=>
      `<button type="button" class="button ghost" data-ns-select="${name}">⟦ledSide.${name}⟧</button>`).join("")}</div>
  </section>`;
  const motionPanel=`<section class="panel rgb-editor-panel ns-motion">
    <div class="panel-head"><h2>⟦max-led.EffectColor⟧</h2><span class="badge ready">⟦max-led.Rows⟧</span></div>
    <div class="ns-sources">${[false,true].map(paint=>`<button type="button" class="button ghost"
      data-ns-paint="${Number(paint)}" aria-pressed="${paint===d.paint}">
      <i aria-hidden="true" style="background:linear-gradient(100deg,${paint?d.colors.filter((c,i,a)=>a.indexOf(c)===i).slice(0,12).concat(d.colors[135]).join(","):"#ff5265,#ffcb32,#64dc9d,#47b5ff,#ad75ff,#ff5265"})"></i>
      ${paint?"⟦max-led.MyLedColors⟧":"⟦max-led.Spectrum⟧"}</button>`).join("")}</div>
    <p>${d.paint?"⟦max-led.TheAnimationFollowsYourStaticArtworkBlackLeds⟧":"⟦max-led.TheAnimationCyclesThroughTheSpectrumYourStatic⟧"}</p>
    <div class="apply-row"><button type="button" class="button ghost" id="nsEditStatic">⟦max-led.EditStaticColors⟧</button>
    <button type="button" class="button ghost" id="nsPause">⟦max-led.PausePreview⟧</button></div>
    <p class="capture-note">⟦max-led.LiveHardwareRgbStillMonitorsTheStrip¦${d.effect===20?"⟦max-led.ClickAVirtualKeyToTestARipple⟧":"⟦max-led.TheKeyboardRunsTheAnimationOnItsOwn⟧"}⟧</p>
  </section>`;
  return `<div class="lighting-layout reloaded-rgb-editors ns-led-editor ns-max">
    <section class="panel rgb-editor-panel reloaded-effects">
      <div class="panel-head"><h2>⟦max-led.PerLedEffects⟧</h2><span class="badge">⟦max-led.Profile¦${s.profile+1}⟧</span></div>
      <div class="reloaded-effect-header"><label class="field"><span>⟦max-led.EffectPreset⟧</span>
        <select id="nsEffect" data-keyboard-input="allow">${presets}</select></label></div>
      <div class="lighting-tune-panel reloaded-effect-parameters">
        <p class="effect-description">${d.effect?keyboardEffects[d.effect-1]:"⟦max-led.SelectTheUpperOrLowerHalfOfA⟧"}</p>
        ${lightingRange("nsBrightness",t("lightingBrightness"),d.brightness,"⟦lighting-preview.DarkToBright⟧")}
        ${d.effect?lightingRange("nsSpeed",t("lightingSpeed"),d.speed,"⟦lighting-preview.SlowToFast⟧"):""}
        ${s.rates?`<fieldset class="ns-refresh" aria-describedby="nsRefreshHint">
          <legend>⟦max-led.RefreshPerSide⟧</legend>
          <div>${AE64NSLed.rates.map(fps=>`<label><input type="radio" name="nsRate" value="${fps}"
            ${d.fps===fps?"checked":""} ${state.writeInFlight?"disabled":""}><span>⟦max-led.Hz¦${fps}⟧</span></label>`).join("")}</div>
          <small id="nsRefreshHint">⟦max-led.HigherTargetsMayReduceFlickerActualRatesDepend⟧
            ${s.rateKey?"⟦max-led.ThisBrowserRestoresYourChoiceWhenYouConnect⟧":"⟦max-led.AppliesUntilTheKeyboardRestarts⟧"}
            ⟦max-led.StartupDefaultsToHz⟧</small>
        </fieldset>`:""}
      </div>
      <p>⟦max-led.UseApplyChangesToSaveAutoApplySkips⟧</p>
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
  let phase=0,last=performance.now(),paused=matchMedia("⟦max-led.PrefersReducedMotionReduce⟧").matches;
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
  document.querySelector("#lightingSelectionSummary").textContent="⟦max-led.LedsRows⟧";
  document.querySelector("#nsEditStatic").onclick=()=>choose(0);
  document.querySelectorAll("[data-ns-paint]").forEach(button=>button.onclick=()=>{
    if (state.writeInFlight) return;
    d.paint=button.dataset.nsPaint==="1";
    document.querySelectorAll("[data-ns-paint]").forEach(n=>n.setAttribute("aria-pressed",String(n===button)));
    document.querySelector(".ns-motion > p").textContent=d.paint?
      "⟦max-led.TheAnimationFollowsYourStaticArtworkBlackLeds⟧":"⟦max-led.TheAnimationCyclesThroughTheSpectrumYourStatic⟧";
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
    pause.textContent=paused?"⟦max-led.PlayPreview⟧":"⟦max-led.PausePreview⟧";
    last=performance.now();
    if(frame)cancelAnimationFrame(frame);
    if (!paused)frame=requestAnimationFrame(tick);
  }
  pause.onclick=()=>{paused=!paused;playback();};
  draw();playback();
  return true;
}
