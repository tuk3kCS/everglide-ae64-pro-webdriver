"use strict";

// Keep unsaved split-bank data scoped to this transport and this board slot.
// Native 64-key overrides remain intact when switching in either direction.
let nsLedSession = null;
function nsLedCurrent() {
  return nsLedSession && nsLedSession.transport === state.transport && connected() &&
    nsLedSession.profile === Number(state.profile.profileIndex) ? nsLedSession : null;
}
function nsLedActive() { return Boolean(nsLedCurrent()?.draft?.enabled); }
function nsLedEditing() { return nsLedActive() && state.lightingTab === "perKey"; }
function nsPalettePending() {
  const session = nsLedCurrent();
  return !!session?.draft && (session.draft.enabled !== session.saved.enabled ||
    ["effect","brightness","speed","paint"].some(k => session.draft[k] !== session.saved[k]) ||
    session.draft.colors.some((value, i) => session.saved.colors[i] !== value));
}
function nsLedPending() {
  const s = nsLedCurrent();
  return nsPalettePending() || (!!s?.draft && (s.draft.fps !== s.saved.fps || s.draft.lightingFlags !== s.saved.lightingFlags));
}
const pcOffLightingLabel = "Keep lights on when PC is off";
function describeLedChanges(changes) {
  const s = nsLedCurrent();
  if (nsPalettePending() || s.draft.fps !== s.saved.fps) changes.push("Per LED RGB · colors, effects or refresh rate");
  if (s.draft.lightingFlags !== s.saved.lightingFlags) {
    if ((s.draft.lightingFlags ^ s.saved.lightingFlags) & 1) changes.push("Keep effect on Fn " + (s.draft.lightingFlags & 1 ? "on" : "off"));
    if ((s.draft.lightingFlags ^ s.saved.lightingFlags) & 2) changes.push(pcOffLightingLabel + (s.draft.lightingFlags & 2 ? " · Enabled" : " · Disabled"));
  }
}
function nsRateKey(info) {
  const uid = info.uidHex;
  return typeof uid === "string" && /^[0-9a-f]{24}$/i.test(uid) && !/^(0{24}|f{24})$/i.test(uid)
    ? "ae64.led.fps.v1." + uid.toLowerCase() + "." : "";
}
async function restoreNsRates(s) {
  const current = await s.client.readRate(s.profile);
  let active = current;
  if (s.rateKey) for (let slot=0; slot<4; slot++) {
    let preferred;
    try { preferred = localStorage.getItem(s.rateKey + slot); }
    catch { s.rateKey = ""; break; }
    const fps = AE64NSLed.rates.find(value => String(value) === preferred);
    if (!fps) continue;
    const observed = slot===s.profile ? current : await s.client.readRate(slot);
    if (fps !== observed) await s.client.setRate(slot, fps);
    if (slot===s.profile) active = fps;
  }
  return active;
}
function createNsLedSession(transport, profile) {
  const info = state.hardware.info;
  const rates = !!info.nsLedMax && NS_LED_RATE_FIRMWARE.has(info.customFirmware);
  const session = { rates, rateKey:rates ? nsRateKey(info) : "", profile, transport,
    max: !!state.hardware.info.nsLedMax, selection: new Set(), error: "", draft: null };
  session.client = AE64NSLed.client(transport, profile, () => {
    if (session !== nsLedCurrent()) throw new Error("LED session changed. Reconnect or reload the onboard profile.");
  }, session.max, rates, info.customFirmware);
  return session;
}
function defaultNsLedColors() {
  // Keep the first preview dim when there is no saved palette.
  const colors = Array(136).fill("#000000");
  colors[0] = "#180000";
  colors[68] = "#000018";
  return colors;
}
async function loadNsLed() {
  nsLedSession = null;
  if (!state.hardware.info?.nsLed || !connected()) return;
  const session = nsLedSession = createNsLedSession(state.transport, Number(state.profile.profileIndex));
  try {
    const data = await session.client.read();
    if (session.rates) {
      try { data.fps = state.profileRestoreInFlight ? await session.client.readRate(session.profile) : await restoreNsRates(session); }
      catch (error) {
        if (session !== nsLedCurrent()) return;
        session.rates = false;
        session.error = "Refresh rate unavailable. Reconnect to retry.";
        log("Per LED refresh unavailable", error.message);
      }
    }
    if (session !== nsLedCurrent()) return;
    if (!data.colors.length) data.colors = defaultNsLedColors();
    session.saved = data;
    session.draft = clone(data);
    if (data.enabled) state.lightingTab = "perKey";
  } catch (error) {
    if (session !== nsLedCurrent()) return;
    session.error = error.message;
    log("NS-LED read failed", error.message);
  }
}
async function applyNsLed(transport, profile) {
  const s = nsLedCurrent();
  if (!s?.draft || transport !== s.transport || profile !== s.profile)
    throw new Error("Reload the active LED profile first.");
  const target = clone(s.draft);
  const verified = nsPalettePending() ? await s.client.save(target) : clone(s.saved);
  if (target.lightingFlags !== s.saved.lightingFlags) {
    await s.client.setLighting(s.saved.lightingFlags, target.lightingFlags);
    verified.lightingFlags = s.saved.lightingFlags = target.lightingFlags;
  }
  if (s.rates) {
    if (target.fps !== s.saved.fps) {
      await s.client.setRate(profile, target.fps);
      if (s.rateKey) {
        try { localStorage.setItem(s.rateKey + profile, String(target.fps)); }
        catch { s.rateKey = ""; }
      }
    }
    verified.fps = target.fps;
  }
  if (nsLedCurrent() !== s || await transport.getCurrentConfig() !== profile || nsLedCurrent() !== s)
    throw new Error("Profile changed during LED verification. Reconnect to check the saved colors.");
  s.saved = verified;
  rememberAppliedColors([...new Set(target.colors)].slice(0, 8));
}
function revertNsLed() {
  const s = nsLedCurrent();
  if (!s?.saved) return;
  s.draft = clone(s.saved);
  if (s.saved.enabled) state.lightingTab = "perKey";
}
function lightingBehaviorControls() {
  const s = nsLedCurrent();
  if (s?.saved?.lightingFlags === undefined) return "";
  const sleep = Number(state.profile.settings.sleepTime);
  const timing = sleep ? "Sleeps after " + sleep + (sleep === 1 ? " minute" : " minutes") : "Sleep timer off";
  const toggle = (bit, name, hint) => `<label class="lighting-power" title="${esc(hint)}">
    <span><b>${name}</b><small>${esc(hint)}</small></span>
    <input class="toggle" type="checkbox" data-light-option="${bit}" aria-label="${name}"
      ${s.draft.lightingFlags & bit ? "checked" : ""} ${state.writeInFlight ? "disabled" : ""}></label>`;
  return toggle(1, "Keep effect on Fn", "Keep the main effect while Fn 1–3 are held. Saved Fn colors stay intact.") +
    toggle(2, pcOffLightingLabel, "The USB port must stay powered after shutdown. " + timing + ". Change the RGB sleep timer in Settings.") +
    (s.draft.lightingFlags & 2 ? `<small class="lamp-note">Requires USB power after shutdown. ${timing}. Adjust the RGB sleep timer in Settings. Lights turn off during USB suspend.</small>` : "");
}
function nsLedToggle() {
  const s = nsLedCurrent();
  if (!s) return "";
  return `<label class="lighting-power" title="${esc(s.error || "Configure separate north and south colors")}">
    <span><b>Per LED RGB</b><small>Experimental · 136 LEDs</small></span>
    <input type="checkbox" id="nsLedEnabled" class="toggle" ${s.draft?.enabled ? "checked" : ""} ${s.draft ? "" : "disabled"}></label>
    ${lightingBehaviorControls()}${s.error ? `<small role="alert">${esc(s.error)}</small>` : ""}`;
}
function nsLedColor() {
  const s = nsLedCurrent();
  return s.draft.colors[[...s.selection].at(-1) ?? 0];
}
function nsLedInk(hex) {
  const {r,g,b} = hexToRgb(hex);
  return r*0.30 + g*0.59 + b*0.11 > 145 ? "#0b1520" : "#fff";
}
function nsLedBoard() {
  const s = nsLedCurrent();
  let cursor = 0;
  return `<div class="keyboard ns-led-board" aria-label="North above south · individual LEDs">${layout.map((row, r) =>
    `<div class="keyboard-row">${keys.filter(k => k.uiRow === r).map(key => {
      const width = key.n === "Space" ? 5 : 1, start = cursor;
      cursor += width;
      const cells = [0,1].map(bank => Array.from({length:width}, (_, part) => {
        const i = bank*68 + start + part, color = s.draft.colors[i];
        const name = width === 5 ? "Space " + (part+1) : key.n;
        const label = (bank ? "South" : "North") + " · " + name;
        return `<button type="button" data-ns-led="${i}" aria-label="${esc(label)}" title="${esc(label)}"
          aria-pressed="${!s.draft.effect && s.selection.has(i)}" style="background:${color};color:${nsLedInk(color)}"
          ${nsLedEditing() && (!s.draft.effect || s.draft.effect === 20) ? "" : "disabled"}>${esc(name)}</button>`;
      }).join("")).join("");
      return `<div class="key ns-led-key" style="--u:${key.u};--cells:${width}">${cells}</div>`;
    }).join("")}</div>`).join("")}</div>`;
}
function nsLedEditor() {
  const s = nsLedCurrent(), count = s.selection.size;
  if (s.max) return maxLedEditor(s);
  return `<div class="lighting-layout reloaded-rgb-editors ns-led-editor">
    <section class="panel rgb-editor-panel"><div class="panel-head"><h2>LED color</h2><span class="badge ready">RGB888</span></div>
      ${perKeyColorPicker(nsLedColor(), !count)}</section>
    <section class="panel rgb-editor-panel"><div class="panel-head"><h2>North &amp; south</h2><span class="badge">PROFILE ${s.profile+1}</span></div>
      <p>Choose the top half for north and the bottom half for south. Each side of Space has five LEDs.</p>
      <div class="apply-row">${["North","South","Both","None"].map(name=>`<button type="button" class="button ghost" data-ns-select="${name}">${name}</button>`).join("")}</div>
      <p>Use Apply changes to save this profile. Auto apply skips these LEDs. The strip keeps its own settings.</p>
      <p class="capture-note">Test with dim colors first. Per LED RGB bypasses Main brightness, bank controls and status overlays. Switching targets 60 Hz per side and may flicker. Turn it off and apply to restore Main effects.</p>
    </section></div>`;
}
function stageNsLed(color) {
  const s = nsLedCurrent();
  if (!s?.selection.size || s.draft.effect || state.writeInFlight) return false;
  for (const i of s.selection) {
    s.draft.colors[i] = color;
    const cell = document.querySelector(`[data-ns-led="${i}"]`);
    if (cell && s.max) maxLedCell(cell,AE64MaxPreview.color(s.draft,i,0,[]));
    else if (cell) { cell.style.background = color; cell.style.color = nsLedInk(color); }
  }
  updatePerKeyColorPicker(color);
  renderStatus();
  return true;
}
function markNsLed(selection) {
  const s = nsLedCurrent();
  s.selection = selection;
  document.querySelectorAll("[data-ns-led]").forEach(node =>
    node.setAttribute("aria-pressed",String(selection.has(Number(node.dataset.nsLed)))));
  const summary = document.querySelector("#lightingSelectionSummary");
  if (summary) summary.textContent = selection.size + " of 136 LEDs selected";
}
function bindNsLed() {
  document.querySelectorAll("[data-light-option]").forEach(input => input.addEventListener("change", () => {
    const s = nsLedCurrent(), bit = Number(input.dataset.lightOption);
    if (s?.saved?.lightingFlags === undefined || state.writeInFlight || ![1, 2].includes(bit)) return;
    s.draft.lightingFlags = input.checked ? s.draft.lightingFlags | bit : s.draft.lightingFlags & ~bit;
    render();
  }));
  document.querySelector("#nsLedEnabled")?.addEventListener("change", event => {
    const s = nsLedCurrent();
    if (!s?.draft || state.writeInFlight) return;
    s.draft.enabled = event.target.checked;
    state.lightingTab = s.draft.enabled ? "perKey" : "main";
    render();
  });
  if (!nsLedEditing()) return;
  if (nsLedCurrent().max && bindMaxLed(nsLedCurrent())) return;
  markNsLed(nsLedCurrent().selection);
  document.querySelectorAll("[data-ns-select]").forEach(button => button.addEventListener("click", () => {
    const bank = button.dataset.nsSelect;
    markNsLed(new Set(Array.from({length:136}, (_,i)=>i).filter(i=>bank==="Both" || bank===(i<68?"North":"South"))));
    render();
  }));
  document.querySelectorAll("[data-ns-led]").forEach(button => button.addEventListener("click", e => {
    if (e.detail) return;
    markNsLed(marqueeSelection(nsLedCurrent().selection,[Number(button.dataset.nsLed)],e.ctrlKey||e.metaKey));
    render();
  }));
}
