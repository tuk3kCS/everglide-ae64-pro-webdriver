"use strict";

// Descriptions and control masks come from replay of the factory renderers.
// No effect is simulated in the browser. The optional monitor reads real frames.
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
  return { kind: live ? "live" : "static", draft };
}
function lightingEffectPreviewLabel() {
  if (typeof nsLedActive === "function" && nsLedActive()) {
    const effect = nsLedCurrent().draft.effect;
    return effect ? AE64NSLed.effects.get(effect) + " ⟦lighting-preview.Preview⟧" : "⟦lighting-preview.PerLedRgbStaticLayout⟧";
  }
  return lightingEffectPreviewSource().kind === "live" ? "⟦lightingLive⟧" : "⟦lighting-preview.StaticColorLayout⟧";
}
function syncLightingEffectPreviewStatus() {
  const source = lightingEffectPreviewSource(), badge = document.querySelector("#lightingEffectPreviewStatus");
  if (badge) { badge.textContent = lightingEffectPreviewLabel(); badge.classList.toggle("ready", source.kind === "live"); }
  const note = document.querySelector("#lightingEffectPreviewNote");
  if (note) note.textContent = typeof nsLedActive === "function" && nsLedActive() ? "⟦lighting-preview.KeyHalvesShowALocalPreviewLiveReadings⟧" : source.kind === "live"
    ? "⟦lighting-preview.ReadingColorsFromTheKeyboardPhysicalFnOverlays⟧"
    : "⟦lightingModeHint⟧";
  const liveStatus = document.querySelector("#liveRgbStatus");
  if (liveStatus && source.draft) liveStatus.textContent = "⟦lighting-preview.StagedStatic⟧";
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
