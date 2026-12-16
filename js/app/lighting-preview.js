"use strict";

// Descriptions and control masks come from replay of the factory renderers.
// No effect is simulated in the browser. The optional monitor reads real frames.
const keyboardEffects = [
  "Steady light across the keys.",
  "A band sweeps across the keyboard.",
  "Light sweeps from row to row.",
  "Light pulses from the center.",
  "A swirl rotates around the center.",
  "Bands sweep diagonally across the keys.",
  "Curved bands move across the keyboard.",
  "All keys brighten and fade together.",
  "Blocks of light shift across the keys.",
  "Light fills the keyboard column by column.",
  "A wave-shaped band moves across the keys.",
  "Two waves alternate across the keys.",
  "Individual keys shimmer independently.",
  "Scattered flashes fade away.",
  "Streaks travel up or down the keys.",
  "A glowing spot moves across the keyboard.",
  "Pressed keys light up and fade.",
  "A press lights nearby keys.",
  "Light spreads both ways along the pressed key’s row.",
  "A diamond of light expands from the pressed key.",
];
const stripEffects = [
  "Steady light around the edge.",
  "A band of light sweeps along the strip.",
  "The whole strip pulses together.",
  "Mirrored bands spread from the center.",
  "Bands of light swirl around the strip.",
];
function lightingPreset(target, mode) {
  const strip = target === "strip", index = Number(mode), description = (strip ? stripEffects : keyboardEffects)[index];
  if (!description) return { description: "Unlisted effect. Behavior is unconfirmed.", speed: true, direction: true };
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
    return effect ? AE64NSLed.effects.get(effect) + " · preview" : "Per LED RGB · static layout";
  }
  return lightingEffectPreviewSource().kind === "live" ? "Live hardware RGB" : "Static color layout";
}
function syncLightingEffectPreviewStatus() {
  const source = lightingEffectPreviewSource(), badge = document.querySelector("#lightingEffectPreviewStatus");
  if (badge) { badge.textContent = lightingEffectPreviewLabel(); badge.classList.toggle("ready", source.kind === "live"); }
  const note = document.querySelector("#lightingEffectPreviewNote");
  if (note) note.textContent = typeof nsLedActive === "function" && nsLedActive() ? "Key halves show a local preview. Live readings apply to the strip." : source.kind === "live"
    ? "Reading colors from the keyboard. Physical Fn overlays may differ."
    : "Apply changes to see the effect on your keyboard.";
  const liveStatus = document.querySelector("#liveRgbStatus");
  if (liveStatus && source.draft) liveStatus.textContent = "STAGED · STATIC";
}

function lightingTunePanel(base, target, area) {
  const prefix = target === "main" ? "lighting" : "strip";
  const effect = lightingPreset(target, base.mode);
  return `<section class="panel lighting-tune-panel"><div class="panel-head"><h2>Effect tuning</h2></div>
    <p class="effect-description">${effect.description}</p>
    ${lightingRange(`${prefix}Brightness`, t("lightingBrightness"), base.brightness, "Dark to bright")}
    ${effect.speed ? lightingRange(`${prefix}Speed`, t("lightingSpeed"), base.speed, "Slow to fast") : ""}
    ${effect.direction ? lightingDirection(base, target) : ""}</section>`;
}
