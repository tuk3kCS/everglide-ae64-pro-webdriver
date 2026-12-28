"use strict";

// The inspector is a projection of the active profile. Never write settings or
// start a sensor stream here. A missing hardware read is not a factory default.
const inspectorModes = {
  actuation: "⟦actuation⟧", rt: "⟦rapidTrigger⟧", switches: "⟦inspector.switches⟧",
  remap: "⟦workspace.Remap⟧", advanced: "⟦featureLab⟧", gamepad: "⟦diagnostics.Gamepad⟧",
  calibration: "⟦inspector.calibration⟧", deadZones: "⟦deadZones⟧", rgb: "RGB"
};
const inspectorUI = {mode:"actuation", filter:"", profile:null, transport:null};
const inspectorScale = ["#4494f2","#35c8ca","#65d58d","#f4bf55","#ed727b"];
const inspectorNeutral = "#8392a4";
const inspectorUnknown = "⟦inspector.unread⟧";

function inspectorCalibration(id) {
  if (!connected()) return null;
  const record = state.hardware.performance.get(id);
  if (state.switchAssignmentKeys.has(id) && record?.axisV2Id !== state.profile.performance[id]?.axisV2Id) return null;
  const status = state.hardware.calibrationStatus.get(id) ?? record?.calibrate;
  return [0,1,2].includes(status) ? status : null;
}

function inspectorCode(key, layer) {
  const token = `${layer}:${key.id}`;
  if (connected() && !state.hardware.keycodes.has(token) && !state.dirty.mapping.has(token)) return null;
  return displayedKeycode(key, layer);
}

function inspectorColor(raw) {
  return /^#[a-f0-9]{6}$/i.test(raw) ? raw : inspectorNeutral;
}

const inspectorSpaceId = keys.find(k => k.n === "Space").id;
function inspectorLeds(key) {
  const start = key.id + (key.id > inspectorSpaceId ? 4 : 0);
  const width = key.n === "Space" ? 5 : 1;
  return [0,68].flatMap(bank => Array.from({length:width}, (_,i) => bank + start + i));
}

function inspectorLight(key) {
  const {base, customEnabled, perKey, palette} = state.profile.lighting;
  const split = nsLedCurrent()?.draft;
  if (split?.enabled) {
    const colors = inspectorLeds(key).map(index => inspectorColor(split.colors[index]));
    const name = AE64NSLed.effects.get(Number(split.effect)) || "⟦inspector.split⟧";
    return {colors, name, split:true, effect:Boolean(split.effect)};
  }
  if (!base.open) return {colors:["#000000"], name:"⟦pages.Off⟧", effect:false};
  const custom = customEnabled[key.id];
  const name = custom ? "⟦inspector.custom⟧" : LIGHTING_MODE_OPTIONS.find(item => item.value === Number(base.mode))?.label;
  const color = custom ? perKey[key.id] : Number(base.paletteIndex) === 0
    ? RAINBOW_PREVIEW[key.id % RAINBOW_PREVIEW.length] : palette[base.paletteIndex];
  return {colors:[inspectorColor(color)], name:name || "RGB", effect:!custom};
}

function inspectorRows() {
  const snapshot = gamepadOverviewSnapshot(), model = window.AE64GamepadModel;
  const mapped = new Set([...state.dirty.mapping].map(token => Number(token.split(":")[1])));
  const led = nsLedCurrent();
  const fnEdits = pendingFnLighting().map(layer => fnLightingView.drafts.get(`${fnLightingProfile()}:${layer}`));
  const oldBindings = snapshot.source === "draft" && matchesGamepadDraftTarget()
    ? pendingGamepad.original?.bindings : null;
  return keys.map(key => {
    const id = key.id, perf = state.profile.performance[id];
    const physical = model.KEYS.find(item => item.uiRow === key.uiRow && item.col === key.col);
    const bindings = snapshot.config?.bindings.filter(binding => binding.key === physical?.id) || [];
    const padEdit = oldBindings && JSON.stringify(bindings) !== JSON.stringify(oldBindings.filter(binding => binding.key === physical?.id));
    const fnEdit = fnEdits.some(draft => fnLightingCellIndexes(key).some(i => draft.colors[i] !== draft.originalColors[i]));
    const known = !connected() || state.hardware.performance.has(id) || state.dirty.performance.has(id);
    const advanced = advancedKeyMeta(key);
    const pending = padEdit || fnEdit || state.dirty.performance.has(id) || mapped.has(id) || state.dirty.customLighting.has(id)
      || advanced?.staged || advanced?.removing || state.switchAssignmentKeys.has(id)
      || (led?.draft && inspectorLeds(key).some(i => led.draft.colors[i] !== led.saved.colors[i]));
    const sw = known && switchCatalogEntry(perf.axisV2Id, perf);
    const code = inspectorCode(key, state.profile.layer);
    return {key, perf, known, code, sw, advanced, pending, light:inspectorLight(key),
      calibration:inspectorCalibration(id), snapshot, bindings,
      controllerOnly:bindings.length && snapshot.source === "active" && snapshot.config.mode === "controller",
      dormant:advanced?.feature.code === "SOCD3" && !advanced.staged && !advanced.removing && !supportsTriple()};
  });
}

function inspectorName(row) {
  return !row.known ? inspectorUnknown : row.sw?.name ? localeLiteral(row.sw.name) :
    row.perf.axisV2Id ? `#${row.perf.axisV2Id}` : "⟦pages.Unassigned⟧";
}

function inspectorMark(row, switchColors) {
  const {perf, code, key, sw, advanced, calibration, bindings, snapshot, light} = row;
  const missing = [inspectorUnknown, inspectorNeutral, "—"];
  if (!row.known && ["actuation","deadZones","rt","switches"].includes(inspectorUI.mode)) return missing;
  switch (inspectorUI.mode) {
    case "actuation":
    case "deadZones": {
      const zones = inspectorUI.mode === "deadZones";
      const mm = zones ? Math.max(perf.pressDeadStroke, perf.releaseDeadStroke) : activeActuationDistance(perf);
      const limits = zones ? [0,0.1,0.2,0.5] : [0.5,1,2,3];
      const index = limits.filter(x => mm > x).length;
      const range = index === 0 ? (zones ? "0" : "≤ 0.5") : index === 4 ? "> "+limits[3] : `>${limits[index-1]} – ${limits[index]}`;
      return [range+" mm", inspectorScale[index], Number(mm.toFixed(3)), index];
    }
    case "rt":
      return [["⟦pages.Off⟧", "⟦firmware-page.ContinuousRapidTrigger⟧", "⟦rapidTrigger⟧"][perf.mode] || inspectorUnknown,
        [inspectorNeutral, "#b493ff", "#31c5ac"][perf.mode] || inspectorNeutral, ["—","CRT","RT"][perf.mode] || "—"];
    case "switches": {
      if (!sw) return [inspectorName(row), inspectorNeutral, perf.axisV2Id ? `#${perf.axisV2Id}` : "—"];
      const token = [sw.axisV2Id,sw.axisRangeMax,sw.axisCoefficient].join("/");
      if (!switchColors.has(token)) switchColors.set(token, switchColors.size);
      const index = switchColors.get(token);
      return [`${index+1} · ${inspectorName(row)}`, `hsl(${(166 + index*137.5)%360} 67% 58%)`, index+1];
    }
    case "remap":
      if (code == null) return missing;
      if (code === 0) return ["⟦keycode.0⟧","#ee7479","×"];
      if (code === 1) return ["⟦keycode.1⟧","#ac91ed","↓"];
      return code === defaultKeycode(key) ? ["⟦inspector.base⟧",inspectorNeutral,"—"] :
        ["⟦inspector.mapped⟧","#41c6ad",virtualKeycodeLabel(code,combinationTokenKnown(combinationBaseToken(state.profile.layer,key.id)))];
    case "advanced":
      if (advanced?.removing) return ["⟦pages.RemovalStaged⟧","#ed727b","×"];
      if (advanced) return [advanced.feature.title,advanced.feature.color,advanced.feature.code];
      return connected() && state.hardware.advancedUnread?.has(key.id) ? missing : ["⟦pages.Unassigned⟧",inspectorNeutral,"—"];
    case "gamepad":
      if (!bindings.length) return snapshot.config ? ["⟦pages.Unassigned⟧",inspectorNeutral,"—"] : missing;
      return [snapshot.disabled ? "⟦gamepad-overview.GamepadOff2⟧" : snapshot.config.mode === "controller"
        ? "⟦gamepad-overview.ControllerAssignmentsOnly⟧" : "⟦gamepad-overview.KeyboardController⟧",
        snapshot.disabled ? "#e6995a" : "#62c6ee",""];
    case "calibration":
      return calibration == null ? missing : [calibrationStatusMeta(calibration).label, ["#ed727b","#49ce9b","#60abff"][calibration],["!","✓","+"][calibration]];
    case "rgb":
      return [light.name,light.colors[0],light.split ? "N/S" : light.effect ? "FX" : "RGB"];
  }
}

function inspectorWarnings(rows) {
  const entries = [
    ["pending","⟦pendingChanges⟧", r => r.pending],
    ["calibration","⟦uncalibrated⟧", r => r.calibration === 0],
    ["converted","⟦inspector.estimates⟧", r => r.sw?.scope === "converted"],
    ["unsupported","⟦imports.unsupported⟧", r => r.sw?.scope === "unsupported"],
    ["controller","⟦gamepad-overview.ControllerAssignmentsOnly⟧", r => r.controllerOnly],
    ["dormant","⟦inspector.dormant⟧", r => r.dormant]
  ];
  return entries.map(([id,label,test]) => ({id,label,ids:new Set(rows.filter(test).map(r => r.key.id))}))
    .filter(entry => entry.ids.size);
}

function inspectorBoard(rows, warning) {
  const colors = new Map(), legend = new Map();
  const layer = Number(state.profile.layer), mode = inspectorUI.mode;
  const keyboard = layout.map((_,r) => `<div class="keyboard-row">${rows.filter(({key}) => key.uiRow === r).map(row => {
    const {key, light} = row;
    const [label, color, detail, rank] = inspectorMark(row,colors);
    const selected = selectedKey().id === key.id;
    if (!legend.has(label)) legend.set(label, {color, rank, count:0});
    legend.get(label).count++;
    const title = `${key.n} · ${label}${["actuation","deadZones"].includes(mode) && row.known ? " · "+detail+" mm" : ""}`;
    const mark = mode === "gamepad" ? overviewGamepadKeyBadge(key,row.snapshot) : "";
    const samples = mode === "rgb" ? inspectorSwatches(light) : "";
    return `<button type="button" class="key inspector-key${selected ? " selected" : ""}${row.pending ? " dirty" : ""}${warning && !warning.ids.has(key.id) ? " dim" : ""}" data-key="${key.id}" aria-pressed="${selected}" aria-label="${esc(title)}" title="${esc(title)}" style="--u:${key.u};--tone:${color}">
      <b>${esc(key.n)}</b>${samples || mark || `<span>${esc(detail)}</span>`}</button>`;
  }).join("")}</div>`).join("");
  const labels = [...legend].sort((a,b) => (a[1].rank ?? 6) - (b[1].rank ?? 6));
  const hints = {actuation:"⟦inspector.distance⟧", deadZones:"⟦inspector.larger⟧", rgb:"⟦inspector.rgbHint⟧",
    remap:"⟦inspector.mapHint⟧", calibration:"⟦inspector.calHint⟧", switches:"⟦inspector.switchHint⟧"};
  return `<section class="panel layout-board inspector-board">
    <div class="inspector-map-head"><h2>${inspectorModes[mode]}</h2>
      <span>${hints[mode] || "⟦inspector.select⟧"}</span></div>
    <div class="keyboard-wrap"><div class="keyboard" aria-label="⟦pages.Ae64ProKeyboard⟧">${keyboard}</div></div>
    <div class="inspector-legend">${labels.map(([label,entry]) => `<span><i style="--tone:${entry.color}"></i>${esc(label)} <b>${entry.count}</b></span>`).join("")}</div>
    ${layerBar(layer ? "⟦inspector.layerHint⟧" : "⟦inspector.select⟧")}
  </section>`;
}

function inspectorSwatches(light) {
  return `<span class="inspector-swatches" style="--width:${light.split ? light.colors.length / 2 : 1}" aria-hidden="true">${light.colors.map(color => `<i style="--tone:${color}"></i>`).join("")}</span>`;
}

function inspectorDetails(row) {
  const {key,known,perf,advanced,light,sw,calibration} = row;
  const line = (title,value) => `<div class="inspector-fact"><span>${title}</span><strong>${esc(value)}</strong></div>`;
  const edit = (id,label) => `<button class="inspector-edit" data-inspector-edit="${id}" type="button">${label}<span aria-hidden="true">↗</span></button>`;
  const layers = ["⟦label.main⟧","Fn1","Fn2","Fn3"];
  const trigger = !known ? inspectorUnknown : Number(perf.mode) === 1 ? "⟦firmware-page.ContinuousRapidTrigger⟧" : Number(perf.mode) === 2 ? "⟦state.enabled⟧" : "⟦pages.Off⟧";
  const codes = layers.map((_,index) => inspectorCode(key,index));
  const summary = advanced ? `${advanced.feature.title}${advanced.partner ? " · "+advanced.partner : ""}${advanced.removing ? " · ⟦pages.RemovalStaged⟧" : ""}` :
    connected() && state.hardware.advancedUnread?.has(key.id) ? inspectorUnknown : "⟦pages.Unassigned⟧";
  return `<aside class="panel inspector-details" aria-label="⟦selectedKey⟧">
    <div class="inspector-key-heading"><kbd>${esc(key.n)}</kbd><div><span>⟦selectedKey⟧</span><strong>${esc(codes[state.profile.layer] == null ? inspectorUnknown : keycodeLabel(codes[state.profile.layer]))}</strong></div>
      ${row.pending ? '<i class="inspector-change" title="⟦pendingChanges⟧"></i>' : ""}</div>
    <section>${edit("switches","⟦workspace.MagneticSwitches⟧")}
      <div class="inspector-switch">${switchArtwork(sw)}<div><strong>${esc(inspectorName(row))}</strong>
      <small>${sw ? `#${sw.axisV2Id} · ${switchScopeLabel(sw)}` : ""}</small></div></div>
      ${line("⟦diagnostics.Travel⟧",known && perf.axisRangeMax ? (perf.axisRangeMax/1000).toFixed(2)+" mm" : inspectorUnknown)}
      ${line("⟦inspector.calibration⟧",calibration == null ? inspectorUnknown : calibrationStatusMeta(calibration).label)}
    </section>
    <section>${edit("performance","⟦workspace.QuickSettings⟧")}
      ${line("⟦actuation⟧", known ? activeActuationDistance(perf).toFixed(3)+" mm" : inspectorUnknown)}
      ${line("⟦rapidTrigger⟧",trigger)}
      ${known && perf.mode ? line("⟦inspector.pressRelease⟧",`${perf.rtPress.toFixed(3)} / ${perf.rtRelease.toFixed(3)} mm`) : ""}
      ${line("⟦inspector.zones⟧",known ? `${perf.pressDeadStroke.toFixed(2)} / ${perf.releaseDeadStroke.toFixed(2)} mm` : inspectorUnknown)}
    </section>
    <section>${edit("keymap","⟦workspace.Remap⟧")}
      ${codes.map((code,index) => line(layers[index],code == null ? inspectorUnknown : keycodeLabel(code))).join("")}
      ${codes.includes(null) ? '<button class="button ghost small" type="button" data-inspector-read>⟦inspector.read⟧</button>' : ""}
    </section>
    <section>${edit("advanced","⟦workspace.AdvancedKeys⟧")}<strong>${esc(summary)}</strong></section>
    <section>${edit("gamepad","⟦diagnostics.Gamepad⟧")}${overviewGamepadSelectedKey(key,row.snapshot) || (row.snapshot.config ? "⟦pages.Unassigned⟧" : inspectorUnknown)}</section>
    <section>${edit("lighting","⟦panels.RgbSettings⟧")}<div class="inspector-light">${inspectorSwatches(light)}${esc(light.name)}</div></section>
  </aside>`;
}

function overviewPage() {
  if (inspectorUI.profile !== state.profile.profileIndex || inspectorUI.transport !== state.transport) {
    inspectorUI.filter = "";
    inspectorUI.profile = state.profile.profileIndex;
    inspectorUI.transport = state.transport;
  }
  const rows = inspectorRows(), warnings = inspectorWarnings(rows);
  const current = warnings.find(item => item.id === inspectorUI.filter);
  if (!current) inspectorUI.filter = "";
  return `<div class="keyboard-inspector">
    <div class="inspector-toolbar">
      <div class="inspector-title"><h2>⟦workspace.DeviceOverview⟧</h2><span class="badge ${connected() ? "ready" : ""}">${connected() ? "⟦badge.hardware⟧" : "⟦badge.offline⟧"}</span></div>
      <div class="inspector-modes" role="group" aria-label="⟦inspector.maps⟧">
        ${Object.entries(inspectorModes).map(([id,name]) => `<button type="button" data-inspector-mode="${id}" aria-pressed="${inspectorUI.mode === id}">${name}</button>`).join("")}
      </div>
    </div>
    <div class="inspector-grid">
      <div class="inspector-main">${inspectorBoard(rows,current)}
        ${warnings.length ? `<section class="panel inspector-review"><h3>⟦inspector.review⟧</h3><div>${warnings.map(item => `<button type="button" data-inspector-warning="${item.id}" aria-pressed="${current === item}"><strong>${item.ids.size}</strong>${item.label}</button>`).join("")}
          ${current ? '<button type="button" data-inspector-warning="">⟦inspector.showAll⟧</button>' : ""}</div></section>` : ""}
      </div>
      ${inspectorDetails(rows[selectedKey().id])}
    </div>
  </div>`;
}

function bindInspector() {
  const root = document.querySelector(".keyboard-inspector");
  root.addEventListener("click", async event => {
    const button = event.target.closest("button");
    if (!button || toolOperationBusy()) return;
    const data = button.dataset;
    if (data.inspectorMode) {
      inspectorUI.mode = data.inspectorMode;
      inspectorUI.filter = "";
      render();
    } else if (data.inspectorWarning !== undefined) {
      const id = data.inspectorWarning;
      inspectorUI.filter = inspectorUI.filter === id ? "" : id;
      if (inspectorUI.filter) {
        const warning = inspectorWarnings(inspectorRows()).find(item => item.id === id);
        const first = warning?.ids.values().next().value;
        if (first != null) commitKeySelection(new Set([first]), first);
        inspectorUI.mode = ({calibration:"calibration", converted:"switches", unsupported:"switches", controller:"gamepad", dormant:"advanced"})[id] || inspectorUI.mode;
      }
      render();
    } else if (data.inspectorRead !== undefined) {
      const target = state.transport, profile = state.profile;
      showProgress("⟦inspector.read⟧","⟦interactions.LoadingAllPhysicalKeyAssignmentsFromTheKeyboard⟧");
      try {
        for (let i=0; i<4 && state.transport === target && profile === state.profile; i++)
          if (keys.some(key => inspectorCode(key,i) == null) && await readKeymapLayer(i) !== keys.length)
            throw new Error(`⟦device.CouldNotReadLayer¦${i+1}⟧`);
      } catch (error) { showToast(error.message,true); }
      finally { hideProgress(); render(); }
    } else if (data.inspectorEdit) {
      const key = selectedKey(), page = data.inspectorEdit;
      commitKeySelection(new Set([key.id]), key.id);
      if (page === "performance") return openActuationTuning();
      if (page === "switches") {
        const nav = document.querySelector('#sideNav [data-view="switches"]');
        if (nav) return nav.click();
        state.performanceWorkspace = "switches";
        state.page = "performance";
      } else {
        if (page === "lighting") {
          state.lightingTab = "perKey";
          state.lightingSelectedKeys = new Set([key.id]);
          if (nsLedActive()) nsLedCurrent().selection = new Set(inspectorLeds(key));
        }
        if (page === "gamepad") {
          const physical = window.AE64GamepadModel.KEYS.find(k => k.uiRow === key.uiRow && k.col === key.col);
          inspectorGamepadKey = physical?.id;
        }
        state.page = page;
      }
      render();
    }
  });
}
