"use strict";

// Descriptions and control masks come from replay of the factory renderers.
// A clean live matrix takes precedence over replay of the Main lighting routines.
const keyboardEffects = [
  "⟦lighting-preview.SteadyLightAcrossTheKeys⟧",
  "⟦lighting-preview.ABandSweepsAcrossTheKeyboard⟧",
  "⟦lighting-preview.LightSweepsFromRowToRow⟧",
  "⟦lighting-preview.LightPulsesFromTheCenter⟧",
  "⟦lighting-preview.ASwirlRotatesAroundTheCenter⟧",
  "⟦lighting-preview.BandsSweepDiagonallyAcrossTheKeys⟧",
  "⟦lighting-preview.CurvedBandsMoveAcrossTheKeyboard⟧",
  "⟦lighting-preview.AllKeysBrightenAndFadeTogether⟧",
  "⟦lighting-preview.BlocksOfLightShiftAcrossTheKeys⟧",
  "⟦lighting-preview.LightFillsTheKeyboardColumnByColumn⟧",
  "⟦lighting-preview.AWaveShapedBandMovesAcrossTheKeys⟧",
  "⟦lighting-preview.TwoWavesAlternateAcrossTheKeys⟧",
  "⟦lighting-preview.IndividualKeysShimmerIndependently⟧",
  "⟦lighting-preview.ScatteredFlashesFadeAway⟧",
  "⟦lighting-preview.StreaksTravelUpOrDownTheKeys⟧",
  "⟦lighting-preview.AGlowingSpotMovesAcrossTheKeyboard⟧",
  "⟦lighting-preview.PressedKeysLightUpAndFade⟧",
  "⟦lighting-preview.APressLightsNearbyKeys⟧",
  "⟦lighting-preview.LightSpreadsBothWaysAlongThePressedKey⟧",
  "⟦lighting-preview.ADiamondOfLightExpandsFromThePressed⟧",
];
const stripEffects = [
  "⟦lighting-preview.SteadyLightAroundTheEdge⟧",
  "⟦lighting-preview.ABandOfLightSweepsAlongTheStrip⟧",
  "⟦lighting-preview.TheWholeStripPulsesTogether⟧",
  "⟦lighting-preview.MirroredBandsSpreadFromTheCenter⟧",
  "⟦lighting-preview.BandsOfLightSwirlAroundTheStrip⟧",
];
function lightingPreset(target, mode) {
  const strip = target === "strip", index = Number(mode), description = (strip ? stripEffects : keyboardEffects)[index];
  if (!description) return { description: "⟦lighting-preview.UnlistedEffectBehaviorIsUnconfirmed⟧", speed: true, direction: true };
  return { description, speed: strip ? index !== 0 : ![0, 16].includes(index),
    direction: (strip ? [1, 3, 4] : [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 14]).includes(index) };
}

function lightingEffectPreviewSource() {
  const draft = Boolean(state.dirty.lightingBase || state.dirty.lightingPalette ||
    state.dirty.decorativeBase || state.dirty.decorativePalette);
  const live = !draft && !isFnLightingTab() && state.liveLighting && connected() && Array.isArray(state.hardware.liveMatrix);
  const mode = Number(state.profile?.lighting?.base.mode);
  const main = state.page === "lighting" && state.lightingTab === "main" && keyboardEffects[mode] &&
    !(typeof nsLedActive === "function" && nsLedActive());
  return { kind: live ? "live" : main ? "replay" : "static", draft };
}
function lightingEffectPreviewLabel() {
  if (typeof nsLedActive === "function" && nsLedActive()) {
    const effect = nsLedCurrent().draft.effect;
    return effect ? AE64NSLed.effects.get(effect) + " ⟦lighting-preview.Preview⟧" : "⟦lighting-preview.PerLedRgbStaticLayout⟧";
  }
  const source = lightingEffectPreviewSource();
  if (source.kind === "replay") return source.draft ? "⟦lighting-preview.MainDraft⟧" : "⟦lighting-preview.MainPreview⟧";
  return source.kind === "live" ? "⟦lightingLive⟧" : "⟦lighting-preview.StaticColorLayout⟧";
}
function syncLightingEffectPreviewStatus() {
  const source = lightingEffectPreviewSource(), badge = document.querySelector("#lightingEffectPreviewStatus");
  if (badge) { badge.textContent = lightingEffectPreviewLabel(); badge.classList.toggle("ready", source.kind === "live"); }
  const note = document.querySelector("#lightingEffectPreviewNote");
  if (badge && source.kind === "replay") {
    syncMainReplay(badge, note);
    return;
  }
  stopMainReplay();
  if (note) note.textContent = typeof nsLedActive === "function" && nsLedActive() ? "⟦lighting-preview.KeyHalvesShowALocalPreviewLiveReadings⟧" : source.kind === "live"
    ? "⟦lighting-preview.ReadingColorsFromTheKeyboardPhysicalFnOverlays⟧"
    : "⟦lightingModeHint⟧";
  const liveStatus = document.querySelector("#liveRgbStatus");
  if (liveStatus && source.draft) liveStatus.textContent = "⟦lighting-preview.StagedStatic⟧";
}

// The v0.19+ wave renderer is shared by both Endgame variants. NozySlay
// reports the same identity as stock 010, so L20 can be selected explicitly.
function mainReplayReference(info, mode, nozy) {
  if (mode >= 18 && (AE64Protocol.ENDGAME_013.all.includes(info?.customFirmware) ||
      info?.customFirmware === "0.17.6.0")) return "overlap";
  if (info?.firmware === "0.1.0.0" && mode === 19) {
    if (info.nsLed) return "max";
    if (nozy && !info.customFirmware) return "nozy";
  }
  return info?.firmware || "0.1.3.0";
}
let mainReplay;
// Rebuilding the editor for a palette or direction change should preserve
// the user's preview choices, without saving anything to the profile.
const replayPreferences = new WeakMap();
function stopMainReplay() {
  if (!mainReplay) return;
  mainReplay.stop();
  mainReplay = null;
}
function syncMainReplay(badge, note) {
  const light = state.profile.lighting, {base} = light;
  const mode = Number(base.mode), reactive = mode >= 16;
  const status = document.querySelector("#liveRgbStatus");
  if (status && lightingEffectPreviewSource().draft) status.textContent = "⟦lighting-preview.MainDraft⟧";
  if (mainReplay?.badge === badge) {
    mainReplay.update();
    return;
  }
  stopMainReplay();
  const board = badge.closest(".unified-lighting-preview");
  const controls = document.createElement("div");
  controls.className = "main-preview-controls";
  badge.before(controls);
  const info = state.hardware.info;
  const session = info || state.profile;
  if (!replayPreferences.has(session))
    replayPreferences.set(session,{paused:matchMedia("(prefers-reduced-motion: reduce)").matches});
  const preferences = replayPreferences.get(session);
  if (base.open && mode === 19 && info?.firmware === "0.1.0.0" && !info.customFirmware && !info.nsLed) {
    controls.innerHTML = '<label><input type="checkbox" id="previewNozy">NozySlay</label>';
  }
  const nozy = controls.querySelector("input");
  if (nozy) nozy.checked = Boolean(preferences.nozy);
  const play = document.createElement("button");
  play.className = "button ghost";
  play.type = "button";
  play.id = "mainReplayPlay";
  play.hidden = mode === 0 || !base.open;
  controls.append(play);
  board.classList.toggle("reactive-preview",reactive && base.open);
  const targets = [];
  for (const node of board.querySelectorAll(".lighting-preview [data-key]")) {
    const key = keys[Number(node.dataset.key)];
    const fixed = light.customEnabled[key.id] ? parseInt(light.perKey[key.id].slice(1),16) : null;
    const add = (el, index, property) => {
      const cell = Math.floor(index / MATRIX_COLS) * 15 + index % MATRIX_COLS;
      if (index !== null && index % MATRIX_COLS < 15 && cell < 90)
        targets.push({el,cell,property,fixed});
    };
    add(node,lightingMatrixIndex(key),"--key-color");
    for (const dot of node.querySelectorAll("[data-spacebar-led-index]"))
      add(dot,Number(dot.dataset.spacebarLedIndex),"--space-led-color");
  }
  let worker, pixels, failed = false, busy = false, animation, due = 0, delay = 16;
  let paused = preferences.paused;
  let visible = true, nextDemo = 0, demo = 0, initialPress = false;
  const presses = new Set();
  function paint() {
    if (!pixels) return;
    const level = base.open ? Number(base.brightness)/100 : 0;
    for (const target of targets) {
      const {el,property,cell,fixed} = target;
      const color = fixed ?? pixels[cell];
      const rgb = (Math.round((color >>> 16 & 255)*level) << 16) |
        (Math.round((color >>> 8 & 255)*level) << 8) | Math.round((color & 255)*level);
      if (target.last === rgb) continue;
      target.last = rgb;
      el.style.setProperty(property,"#" + rgb.toString(16).padStart(6,"0"));
    }
  }
  function refresh() {
    badge.textContent = failed ? "⟦lighting-preview.StaticColorLayout⟧" : lightingEffectPreviewLabel();
    play.textContent = paused ? "⟦max-led.PlayPreview⟧" : "⟦max-led.PausePreview⟧";
    note.dataset.previewKind = "main";
    note.textContent = failed ? "⟦lighting-preview.ReplayUnavailable⟧" :
      reactive && base.open ? (paused ? "⟦lighting-preview.TryPaused⟧" : "⟦lighting-preview.TryKeys⟧") : "⟦lighting-preview.MainNote⟧";
    paint();
  }
  function schedule() {
    if (!busy && !animation && visible && worker && mode !== 0 && (!paused || presses.size || initialPress))
      animation = requestAnimationFrame(tick);
  }
  function tick(now) {
    animation = 0;
    if (!badge.isConnected || lightingEffectPreviewSource().kind !== "replay") return stopMainReplay();
    if (!visible || (paused && !presses.size && !initialPress)) return;
    if (now < due && !presses.size) return schedule();
    if (reactive && now >= nextDemo && !presses.size) {
      presses.add([49, 25, 52, 111][demo++ % 4]);
      nextDemo = now + 1050;
    }
    // Advance native effect time, independent of monitor refresh. Discard
    // accumulated delay after a long stall rather than replaying a backlog.
    const steps = paused ? 8 : Math.min(8,1+Math.floor(Math.max(0,now-due)/delay));
    due = Math.max(due + steps*delay,now);
    busy = true;
    initialPress = false;
    worker.postMessage({steps,pressed:[...presses],speed:Number(base.speed)});
    presses.clear();
  }
  function click(event) {
    const node = event.target.closest("[data-key]");
    if (!node || !reactive || !worker) return;
    presses.add(lightingMatrixIndex(keys[Number(node.dataset.key)]));
    nextDemo = performance.now() + 3000;
    schedule();
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    due = performance.now();
    schedule();
  });
  observer.observe(board);
  board.addEventListener("click",click);
  play.onclick = () => {
    preferences.paused = paused = !paused;
    due = performance.now();
    refresh();
    schedule();
  };
  function fail() {
    failed = true;
    worker?.terminate();
    worker = null;
    play.hidden = true;
    board.classList.remove("reactive-preview");
    refresh();
  }
  function start() {
    worker?.terminate();
    cancelAnimationFrame(animation);
    animation = 0;
    busy = true;
    failed = false;
    play.hidden = mode === 0 || !base.open;
    board.classList.toggle("reactive-preview",reactive && base.open);
    nextDemo = 0;
    initialPress = reactive;
    pixels = null;
    presses.clear();
    try {
      const instance = worker = new Worker(new URL("js/lighting/main-replay.js",document.baseURI));
      instance.onerror = () => { if (worker === instance) fail(); };
      instance.onmessage = ({data}) => {
        if (worker !== instance || !badge.isConnected) return;
        if (data.failed) return fail();
        if (!pixels) {
          due = performance.now();
        }
        busy = false;
        pixels = data.pixels;
        delay = data.delay;
        paint();
        schedule();
      };
      instance.postMessage({reference:mainReplayReference(info,mode,nozy?.checked),
        settings:{mode,speed:Number(base.speed),direction:Number(base.direction),
          paletteIndex:Number(base.paletteIndex),palette:light.palette}});
    } catch { fail(); }
  }
  mainReplay = {badge,update() {
    if (failed) badge.textContent = "⟦lighting-preview.StaticColorLayout⟧";
    else paint();
  },stop() {
    observer.disconnect();
    worker?.terminate();
    worker = null;
    cancelAnimationFrame(animation);
    board.removeEventListener("click",click);
    board.classList.remove("reactive-preview");
    controls.remove();
    delete note.dataset.previewKind;
  }};
  if (nozy) nozy.onchange = () => { preferences.nozy = nozy.checked; start(); refresh(); };
  if (base.open) start();
  else pixels = new Uint32Array(90);
  refresh();
}

function lightingTunePanel(base, target, area) {
  const prefix = target === "main" ? "lighting" : "strip";
  const effect = lightingPreset(target, base.mode);
  return `<section class="panel lighting-tune-panel"><div class="panel-head"><h2>⟦effectTuning⟧</h2></div>
    <p class="effect-description">${effect.description}</p>
    ${lightingRange(`${prefix}Brightness`, t("lightingBrightness"), base.brightness, "⟦lighting-preview.DarkToBright⟧")}
    ${effect.speed ? lightingRange(`${prefix}Speed`, t("lightingSpeed"), base.speed, "⟦lighting-preview.SlowToFast⟧") : ""}
    ${effect.direction ? lightingDirection(base, target) : ""}</section>`;
}
