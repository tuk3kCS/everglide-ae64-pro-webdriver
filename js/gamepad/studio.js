/* Original independent configuration UI. No firmware flashing. SPDX-License-Identifier: MIT */
(function () {
  "use strict";
  function mount(root, options = {}) {
  let disposed = false;
  // Demo edits live only in this mount. A connected editor needs an onboard
  // baseline before any change can replace the complete controller profile.
  const demo = Boolean(options.demo);
  let initializing = options.sharedApply && !demo;
  const editorLocked = () => options.sharedApply && !demo &&
    (!profileLoaded || !transport?.connected || transport !== getTransport());
  const getTransport = options.getTransport || (() => null);
  const storage = options.storage || localStorage;
  const M = window.AE64GamepadModel, $ = (id) => root.querySelector(`#${id}`), STORAGE = (globalThis.AE64_STORAGE_PREFIX || "") + "ae64-gamepad-studio-v1";
  const icon = (control) => window.AE64ControllerIcons.html(control);
  const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  let config = M.emptyProfile(), selectedKey = 15, selectedControl = null, transport = getTransport(), capabilities = null, busy = false, profileLoaded = false;
  let deviceLimits = [], travelGeneration = 0, travelError = "", travelRead = null;
  let usbState = null, usbSwitchPending = false, usbSwitchError = "";
  let hasLocalDraft = false, hardwareProfile = null;
  let selectedPoint = 0, curveDrag = null;
  const rangeFields = ["startMm", "endMm", "maxTravelMm"], signature = (b) => [b.key, ...rangeFields.map((field) => b[field])];
  const graph = $("curveGraph"), chart = { left: 33, bottom: 145, width: 279, height: 130 };
  const coordinates = ([x, y]) => [chart.left + x * chart.width / M.CURVE_MAX, chart.bottom - y * chart.height / M.CURVE_MAX];
  const plotPoints = (points) => [[0, 0], [points[0][0], 0], ...points, [M.CURVE_MAX, points[3][1]]];
  const formatTravel = (mm) => mm.toFixed(3);
  const pointTravel = (binding, x) => binding.startMm + (binding.endMm - binding.startMm) * x / M.CURVE_MAX;
  const travelBounds = (points, i) => [i === 0 ? 0 : points[i - 1][0] + 1, i === 3 ? M.CURVE_MAX : points[i + 1][0] - 1];
  const profileFingerprint = (value) => JSON.stringify([value.mode, value.transport, value.bindings, value.sticks]);
  const legacyDefault = (b) => b.startMm === 0.5 && b.endMm === 3.5 && b.maxTravelMm === 4;
  let automaticTravel = new Set(M.CONTROLS.map((c) => c.id));
  let automaticMaximum = new Set(automaticTravel);
  try {
    // Only restore an explicitly pending edit for this device and slot.
    const saved = !demo && (!options.sharedApply || options.preserveDraft) && storage.getItem(STORAGE);
    if (saved) {
      const value = JSON.parse(saved); config = M.validate(value); hasLocalDraft = options.preserveDraft || !value.keyboardFingerprint || profileFingerprint(config) !== value.keyboardFingerprint;
      automaticTravel = new Set(config.bindings.filter((b) => Array.isArray(value.automaticTravel)
        ? value.automaticTravel.some((item) => item?.control === b.control && JSON.stringify(item.values) === JSON.stringify(signature(b)))
        : legacyDefault(b)).map((b) => b.control));
      automaticMaximum = new Set(config.bindings.filter((b) => Array.isArray(value.automaticMaximum)
        ? value.automaticMaximum.some((item) => item?.control === b.control && item.key === b.key && item.maxTravelMm === b.maxTravelMm)
        : b.maxTravelMm === 4 || automaticTravel.has(b.control)).map((b) => b.control));
    }
  } catch (_) { /* Keep a safe local default when an old draft is invalid. */ }
  const selection = options.selection;
  if (selection && M.KEYS[selection.key]) {
    selectedKey = selection.key;
    selectedControl = config.bindings.find((b) => b.key === selectedKey)?.control || null;
    if (selectedControl === selection.control) selectedPoint = selection.point;
  }
  function notify(message, error = false) { if (!disposed) options.notify?.(message, error); }
  function setBusy(value) { busy = value; if (!disposed) options.onBusy?.(value); }

  function persist() {
    if (disposed || demo || (options.sharedApply && (!hardwareProfile || transport !== getTransport()))) return;
    try { storage.setItem(STORAGE, JSON.stringify({ ...config, keyboardFingerprint: hardwareProfile ? profileFingerprint(hardwareProfile) : null, automaticTravel: config.bindings.filter((b) => automaticTravel.has(b.control)).map((b) => ({ control: b.control, values: signature(b) })), automaticMaximum: config.bindings.filter((b) => automaticMaximum.has(b.control)).map((b) => ({ control: b.control, key: b.key, maxTravelMm: b.maxTravelMm })) })); } catch (_) { notify("⟦studio.ThisBrowserCouldNotSaveTheGamepadDraft⟧", true); } }
  function keyTravel(key) {
    if (key === null) return null;
    const selected = options.getKeyTravel?.(M.KEYS[key]), known = deviceLimits.find((item) => item.key === key) || selected;
    return Number.isInteger(known?.maxTravelUm) && known.maxTravelUm >= 10 && known.maxTravelUm <= 10000 ? known : null;
  }
  function useAutomaticTravel() {
    const next = M.validate(config);
    for (const b of next.bindings) {
      if (!b.curve) continue;
      const known = keyTravel(b.key);
      if (automaticTravel.has(b.control) && known) Object.assign(b, M.defaultTravel(known.maxTravelUm / 1000));
      else if (known) {
        const maximum = known.maxTravelUm / 1000;
        if (b.startMm >= maximum) throw new Error(`⟦studio.LowerStartBelowTheKeyboardSMmTravel¦${M.KEYS[b.key].label}¦${maximum.toFixed(2)}⟧`);
        if (automaticMaximum.has(b.control) || b.maxTravelMm > maximum) b.maxTravelMm = maximum;
        b.endMm = Math.min(b.endMm, b.maxTravelMm);
      }
    }
    config = M.validate(next);
  }
  async function refreshTravelDefaults() {
    if (travelRead) return travelRead;
    const pending = readTravelDefaults(); travelRead = pending;
    try { return await pending; }
    finally { if (travelRead === pending) travelRead = null; }
  }
  async function readTravelDefaults() {
    const connection = getTransport(), token = ++travelGeneration;
    const canRead = connection?.connected && (options.readKeyTravel || connection.getPerformance);
    if (canRead) {
      $("travelSyncStatus").textContent = "⟦studio.ReadingKeyboardTravelLimitsAutomatically⟧";
      const missing = M.KEYS.filter((key) => !deviceLimits.some((item) => item.key === key.id));
      const results = await Promise.allSettled(missing.map(async (key) => {
        const value = options.readKeyTravel ? await options.readKeyTravel(key, connection) : { key: key.id, maxTravelUm: (await connection.getPerformance(key)).axisRangeMax };
        if (!Number.isInteger(value?.maxTravelUm) || value.maxTravelUm < 10 || value.maxTravelUm > 10000) throw new Error(`⟦studio.SwitchTravelIsUnavailable¦${key.label}⟧`);
        return value;
      }));
      if (disposed || token !== travelGeneration || connection !== getTransport() || !connection.connected) return;
      for (const result of results) if (result.status === "fulfilled") {
        deviceLimits = deviceLimits.filter((item) => item.key !== result.value.key);deviceLimits.push(result.value);
      }
      if (missing.length) travelError = results.find((result) => result.status === "rejected")?.reason?.message || "";
    }
    if (disposed || token !== travelGeneration) return;
    try { useAutomaticTravel(); } catch (error) { travelError = error.message; }
    if (options.sharedApply && hardwareProfile && draftDiffersFromKeyboard()) hasLocalDraft = true;
    persist(); render();
    $("travelSyncStatus").textContent = travelError ? `⟦studio.SomeTravelLimitsNeedAttention¦${travelError}⟧`
      : canRead ? `⟦studio.TravelLimitsReadAutomaticallyKeysAdjustedRangesAre¦${deviceLimits.length}⟧`
      : connection?.connected ? "⟦studio.UsingAvailableSwitchSettingsThisConnectionCannotRead⟧" : "⟦studio.TravelLimitsWillBeReadAutomaticallyWhenThe⟧";
  }
  const binding = () => config.bindings.find((b) => b.control === selectedControl);
  function compatible() { return Boolean(!usbSwitchPending && transport?.connected && capabilities?.verified === true && capabilities.curvePoints === true && capabilities.protocolVersion === 1 && capabilities.boardId === 0x0030000A && (config.mode === "off" || capabilities.transports?.[config.transport] === true)); }
  function usbSwitchSupported() { return Boolean(transport?.connected && capabilities?.verified === true && capabilities.protocolVersion === 1 && capabilities.boardId === 0x0030000a && capabilities.usbDeviceSwitch === true); }
  function draftDiffersFromKeyboard() { return Boolean(hardwareProfile && profileFingerprint(config) !== profileFingerprint(hardwareProfile)); }
  // This module also runs without the full driver in the standalone fixtures.
  function updateLabel(node, text) {
    const visible = typeof displayText === "function" ? displayText(text) : text;
    if (node.textContent !== visible) node.textContent = text;
  }
  function updateUsbSwitch() {
    const supported = usbSwitchSupported(), toggle = $("usbDeviceEnabled"), restriction = options.usbSwitchRestriction?.();
    const hint = $("usbDeviceHint");
    hint.hidden = !supported || Boolean(restriction || usbSwitchPending || usbSwitchError || !usbState);
    hint.textContent = capabilities?.usbDevicePersistent
      ? "⟦studio.AChangeReconnectsUsbBrieflyTheKeyboardSaves⟧"
      : "⟦studio.AChangeReconnectsUsbBrieflyAndLastsUntil⟧";
    toggle.checked = Boolean(usbState && (usbSwitchPending ? usbState.targetEnabled : usbState.enabled));
    toggle.disabled = busy || usbSwitchPending || Boolean(restriction) || !supported || !usbState || usbState.phase !== 0;
    const diagnostics = $("readControllerDiagnostics"), diagnosticStatus = $("controllerDiagnosticsStatus");
    const tuning = $("controllerReportSettings");
    if (tuning) {
      tuning.hidden = !supported || !capabilities?.reportTuning;
      tuning.classList.toggle("hidden", tuning.hidden);
      $("setControllerReportRate").disabled = tuning.hidden || busy || usbSwitchPending || !$("controllerReportRate").value;
    }
    if (diagnostics) {
      diagnostics.hidden = !supported || !capabilities?.diagnostics;
      diagnostics.disabled = busy || usbSwitchPending;
      if (diagnostics.hidden && diagnosticStatus) diagnosticStatus.hidden = true;
    }
    const status = $("usbDeviceStatus");
    const message = restriction || (usbSwitchPending ? "⟦studio.ReconnectingUsb⟧"
      : usbSwitchError ? `⟦studio.XboxDeviceStateUnavailable¦${usbSwitchError}⟧`
      : !supported ? transport?.connected ? "⟦studio.RequiresCompatibleCustomFirmware⟧" : ""
      : !usbState ? "⟦studio.ReadingDeviceState⟧" : "");
    updateLabel(status, message);
    status.hidden = !message;
  }
  function updateCompatibility() {
    updateUsbSwitch();
    $("connect").hidden = Boolean(options.sharedApply || transport?.connected);
    $("deviceStatus").hidden = !profileLoaded || !transport?.connected;
    if (!options.sharedApply) $("apply").disabled = !compatible() || busy;
    const banner = $("compatibility"); banner.classList.remove("warning");
    let title = "⟦studio.KeyboardDisconnected⟧", text = "";
    if (options.sharedApply) {
      for (const area of root.querySelectorAll(".gp-settings, .gp-board, .assignment-head, #gamepadSetup, #gamepadTuning"))
        area.inert = editorLocked();
    }
    if (demo) title = "⟦gp.demo⟧";
    else if (editorLocked()) {
      title = initializing ? "⟦gp.loading⟧" : "⟦gp.readFailed⟧";
      banner.classList.toggle("warning", !initializing);
    } else if (transport?.connected && !capabilities?.verified) { title = "⟦studio.CustomGamepadFirmwareRequired⟧"; banner.classList.add("warning"); }
    else if (capabilities?.verified && capabilities.curvePoints !== true) { title = "⟦studio.FourPointCurvesRequireCustomFirmwareV0Or⟧"; banner.classList.add("warning"); }
    else if (capabilities?.verified && !compatible()) { title = "⟦studio.ThisControllerTypeIsUnavailableOnTheConnected⟧"; text = config.transport === "xinput" ? "⟦studio.NativeXboxXinputSupportIsRequiredForThis⟧" : "⟦studio.TheConnectedFirmwareDoesNotAdvertiseAUsb⟧"; banner.classList.add("warning"); }
    else if (compatible()) {
      title = "⟦studio.KeyboardConnected⟧";
      text = capabilities.persistent ? "" : "⟦studio.MappingsSaveForThisPoweredSession⟧";
      if (draftDiffersFromKeyboard()) {
        title = "⟦studio.LocalDraftDiffersFromKeyboard⟧";
        text = options.sharedApply ? "⟦studio.UseApplyChangesToSaveThisDraftOr⟧" : "⟦studio.ApplyToKeyboardToSaveThisDraft⟧";
        banner.classList.add("warning");
      }
    }
    const heading = banner.querySelector("strong"), detail = banner.querySelector("p");
    updateLabel(heading, title);
    updateLabel(detail, text);
    detail.hidden = !text;
  }
  function renderKeyboard() {
    const focused = document.activeElement?.closest?.("#keyboard [data-key]")?.dataset.key;
    const keyboard = $("keyboard"), count = $("mappedCount");
    const assignments = new Map(config.bindings.filter((b) => b.key !== null).map((b) => [b.key, b.control]));
    keyboard.innerHTML = M.ROWS.map((_, row) => `<div class="keyboard-row">${M.KEYS.filter((k) => k.uiRow === row).map((k) => {
      const control = assignments.get(k.id);
      const name = control ? M.CONTROL.get(control).label : "⟦controller.unassigned⟧";
      const label = k.label === "Backspace" ? "Bksp" : k.label;
      return `<button type="button" class="key${control ? " bound" : ""}${selectedKey === k.id ? " selected" : ""}" style="--u:${k.width}" data-key="${k.id}" data-keyboard-input="allow" aria-label="${escape(k.label)}, ${escape(name)}" aria-pressed="${selectedKey === k.id}"><span class="physical-label">${escape(label)}</span>${control ? `<small>${icon(control)}</small>` : ""}</button>`;
    }).join("")}</div>`).join("");
    options.onKeyboardRender?.(keyboard);
    if (focused !== undefined) keyboard.querySelector(`[data-key="${Number(focused)}"]`)?.focus({ preventScroll: true });
    updateLabel(count, `⟦pages.Assigned¦${assignments.size}⟧`);
  }
  function renderControls() {
    const focused = M.CONTROL.get(document.activeElement?.closest?.("#controlPicker [data-control]")?.dataset.control);
    const picker = $("controlPicker");
    // Ordered as on a controller. The centre of each stick is its press action.
    const groups = [
      ["⟦studio.Stick¦⟦stick.left⟧⟧", ["LY+","LX-","L3","LX+","LY-"]],
      ["⟦studio.Stick¦⟦stick.right⟧⟧", ["RY+","RX-","R3","RX+","RY-"]],
      ["⟦gp.dpad⟧", ["DPAD_UP","DPAD_LEFT","DPAD_RIGHT","DPAD_DOWN"]],
      ["⟦gp.buttons⟧", ["Y","X","B","A"]],
      ["⟦gp.shoulders⟧", ["LT","RT","LB","RB","BACK","START"]],
    ];
    picker.innerHTML = groups.map(([title, ids]) => `<div class="panel control-group" role="group" aria-label="${title}">
      <h3>${title}</h3>
      <div class="control-actions gp-count-${ids.length}">${ids.map(id => {
        const entry = M.CONTROL.get(id);
        const binding = config.bindings.find((item) => item.control === entry.id);
        const key = binding.key === null ? null : M.KEYS[binding.key];
        return `<button type="button" data-control="${entry.id}" data-keyboard-input="allow" draggable="true" class="control-action${selectedControl === entry.id ? " active" : ""}${key ? " assigned" : ""}" title="${escape(entry.label)}" aria-label="${escape(entry.label)}${key ? `⟦studio.AssignedTo¦${escape(key.label)}⟧` : ""}" aria-pressed="${selectedControl === entry.id}">${icon(entry.id)}${key ? `<kbd>${escape(key.label === "Backspace" ? "Bksp" : key.label)}</kbd>` : ""}</button>`;
      }).join("")}</div>
    </div>`).join("");
    if (focused) picker.querySelector(`[data-control="${focused.id}"]`)?.focus({ preventScroll: true });
  }
  function renderEditor() {
    const b = binding(), control = M.CONTROL.get(selectedControl), key = M.KEYS[selectedKey];
    $("selectedKeyName").textContent = key.label;
    $("clearBinding").disabled = !config.bindings.some((item) => item.key === selectedKey);
    const limit = keyTravel(selectedKey);
    $("deviceTravel").textContent = limit ? limit.switchName ? `⟦studio.UsingMmAvailableSwitchTravel¦${limit.switchName}¦${(limit.maxTravelUm / 1000).toFixed(2)}⟧` : `⟦studio.KeyboardReportsMmFor¦${(limit.maxTravelUm / 1000).toFixed(2)}¦${key.label}⟧` : "⟦studio.ChooseASwitchInPerformanceOrConnectThe⟧";
    $("editorError").textContent = travelError;
    if (!b || !control) {
      $("selectedAction").textContent = "⟦studio.UnassignedKey⟧";
      $("selectedHint").textContent = `⟦studio.ChooseAControllerActionFor¦${key.label}⟧`;
      $("analogEditor").hidden = $("digitalEditor").hidden = true;
      $("tuningControl").textContent = "—";
      $("tuningLead").textContent = "⟦studio.SelectAnAssignedKeyOrChooseAController⟧";
      for (const id of rangeFields) $(id).value = "";
      return;
    }
    const digital = control.kind === "button";
    $("selectedAction").textContent = b.key === selectedKey ? control.label : `⟦studio.Assign¦${control.label}⟧`;
    $("selectedHint").textContent = b.key === selectedKey ? (digital ? "⟦studio.UsesTheKeySActuationAndRapidTrigger⟧" : "⟦studio.UsesTheKeySAnalogTravel⟧") : `⟦studio.ChooseAControllerActionFor¦${key.label}⟧`;
    $("analogEditor").hidden = digital; $("digitalEditor").hidden = !digital;
    $("tuningControl").textContent = selectedControl;
    $("tuningLead").textContent = digital ? "⟦studio.ADigitalControllerButtonFollowsTheKeyboardS⟧" : "⟦studio.SetTheTravelWindowAndShapeItsController⟧";
    if (digital) return;
    rangeFields.forEach((id) => { $(id).value = formatTravel(b[id]); });
    const maximum = limit ? Math.min(b.maxTravelMm, limit.maxTravelUm / 1000) : b.maxTravelMm;
    $("startMm").max = $("endMm").max = String(maximum);
    if (b.endMm > maximum) $("editorError").textContent = `⟦studio.LowerFullOutputToMmOrLessTo¦${formatTravel(maximum)}⟧`;
    drawCurve(b, curveDrag?.control === b.control ? curveDrag.points : b.curve);
  }
  function renderSticks() {
    const focused = document.activeElement?.closest?.("#stickSettings :is(input, select)")?.id;
    $("stickSettings").innerHTML = config.sticks.map((s, i) => `<div class="stick-setting">
      <strong>⟦studio.Stick¦${i ? "⟦stick.right⟧" : "⟦stick.left⟧"}⟧</strong>
      <label><input id="stickCircle${i}" class="toggle" type="checkbox" data-stick-circle="${i}" data-keyboard-input="allow" ${s.circular ? "checked" : ""}>⟦studio.CircularGate⟧</label>
      <label class="setting-policy">⟦studio.OpposingDirections⟧<select id="stickPolicy${i}" data-stick-policy="${i}" data-keyboard-input="allow">
        <option value="difference" ${s.opposition === "difference" ? "selected" : ""}>⟦studio.SubtractTravelLevels⟧</option>
        <option value="neutral" ${s.opposition === "neutral" ? "selected" : ""}>⟦studio.NeutralWhenBothPressed⟧</option>
        <option value="deeper" ${s.opposition === "deeper" ? "selected" : ""}>⟦studio.HigherOutputWins⟧</option>
      </select></label>
      <div class="setting-deadzone"><label for="stickDeadzone${i}">⟦studio.RadialDeadZone⟧</label>
        <input id="stickDeadzone${i}" type="range" data-stick-deadzone="${i}" data-keyboard-input="allow" min="0" max="0.94" step="0.01" value="${s.deadzone}" ${!s.circular ? "disabled" : ""}><output for="stickDeadzone${i}">${Math.round(s.deadzone * 100)}%</output>
      </div>
    </div>`).join("");
    if (focused) $(focused)?.focus({ preventScroll: true });
  }
  function drawCurve(b, points) {
    const preset = M.curvePreset(points), plot = plotPoints(points).map(coordinates);
    $("curveDescription").textContent = preset?.label || "⟦gamepad-overview.Custom⟧";
    $("curveLine").setAttribute("points", plot.join(" "));
    $("curveArea").setAttribute("d", `M${plot.join(" L")} L312 145 Z`);
    $("curveMin").textContent = `⟦diagnostics.Mm¦${formatTravel(b.startMm)}⟧`;
    $("curveMax").textContent = `⟦diagnostics.Mm¦${formatTravel(b.endMm)}⟧`;
    for (const button of root.querySelectorAll("[data-curve]")) {
      const active = button.dataset.curve === preset?.id;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
    for (const handle of root.querySelectorAll("[data-curve-point]")) {
      const i = Number(handle.dataset.curvePoint), [x, y] = coordinates(points[i]);
      const depth = formatTravel(pointTravel(b, points[i][0]));
      const label = `⟦studio.PointMmOutputOf¦${i + 1}¦${depth}¦${points[i][1]}¦${M.CURVE_MAX}⟧`;
      handle.setAttribute("cx", x);
      handle.setAttribute("cy", y);
      handle.setAttribute("aria-label", label);
      handle.classList.toggle("active", i === selectedPoint);
      handle.querySelector("title").textContent = label;
    }
    const [x, y] = points[selectedPoint], [min, max] = travelBounds(points, selectedPoint), travel = $("curvePointTravel");
    $("curvePoint").value = String(selectedPoint);
    travel.min = formatTravel(pointTravel(b, min));
    travel.max = formatTravel(pointTravel(b, max));
    travel.value = formatTravel(pointTravel(b, x));
    $("curvePointOutput").value = String(y);
  }
  function moveCurvePoint(points, i, x, y) {
    const [left, right] = travelBounds(points, i);
    points[i] = [M.clamp(Math.round(x), left, right), M.clamp(Math.round(y), 0, M.CURVE_MAX)];
  }
  function setCurve(points) {
    const b = binding();
    if (b?.curve && JSON.stringify(points) !== JSON.stringify(b.curve))
      change((next) => { next.bindings.find((item) => item.control === b.control).curve = points; });
    else if (b?.curve) drawCurve(b, b.curve);
  }
  function render() {
    $("profileName").value = config.name; $("outputMode").value = config.mode; $("transportMode").value = config.transport;
    renderKeyboard(); renderControls(); renderEditor(); renderSticks(); updateCompatibility();
  }
  function change(mutator, fullRender = false) {
    if (disposed || editorLocked()) return false;
    if (options.canEdit?.() === false) { notify("⟦studio.RevertTheDraftForThePreviousKeyboardOr⟧", true); render(); return false; }
    const previous = config, next = JSON.parse(JSON.stringify(config)); mutator(next);
    try { config = M.validate(next); hasLocalDraft = true; persist(); options.onDraft?.(config, previous); if (fullRender) render(); else { renderKeyboard(); renderControls(); renderEditor(); updateCompatibility(); } return true; }
    catch (error) { $("editorError").textContent = error.message; return false; }
  }
  function stopLive() {} // Retained for the shared connection handoff API.
  async function refreshCapabilities() {
    transport = getTransport(); capabilities = null; profileLoaded = false; usbState = null; usbSwitchPending = false; usbSwitchError = ""; hardwareProfile = null;
    if (!transport?.connected || options.canProbeGamepad?.() === false) { options.onCapabilities?.(null); updateCompatibility(); return; }
    const connection = transport;
    try {
      const found = await window.AE64GamepadProtocol.probe(connection);
      if (disposed || connection !== getTransport()) return;
      capabilities = found?.verified ? found : null;
    } catch (_) { if (disposed || connection !== getTransport()) return; capabilities = null; }
    if (!disposed) {
      if (usbSwitchSupported() && typeof window.AE64GamepadProtocol.readUsbState === "function") {
        try {
          const found = await window.AE64GamepadProtocol.readUsbState(connection);
          if (disposed || connection !== getTransport()) return;
          usbState = found; usbSwitchPending = found.phase !== 0;
        } catch (error) { if (disposed || connection !== getTransport()) return; usbSwitchError = error.message; }
      }
      options.onCapabilities?.(capabilities); $("deviceStatus").textContent = "⟦studio.SharedAe64ProConnection⟧"; updateCompatibility();
      if (!usbSwitchPending && capabilities?.verified && capabilities.curvePoints === true && capabilities.protocolVersion === 1 && capabilities.boardId === 0x0030000a && capabilities.transports?.xinput) await readKeyboardProfile();
    }
  }
  async function connect() {
    if (busy || disposed || getTransport()?.connected) return;
    await options.onConnect?.();
    if (disposed) return;
    await refreshCapabilities();
    if (!profileLoaded) await refreshTravelDefaults();
  }
  async function changeUsbDevice() {
    if (disposed || busy || usbSwitchPending || options.usbSwitchRestriction?.() || !usbSwitchSupported() || !usbState || usbState.phase !== 0) { updateCompatibility(); return; }
    const enabled = Boolean($("usbDeviceEnabled").checked), connection = transport, previousCaps = capabilities, revision = usbState.revision;
    usbState = { ...usbState, targetEnabled: enabled }; usbSwitchPending = true; usbSwitchError = "";
    stopLive(true); setBusy(true); updateCompatibility();
    try {
      if (typeof options.onUsbDeviceChange === "function") {
        const result = await options.onUsbDeviceChange(enabled);
        if (disposed) return;
        if (result?.verified !== true || result.enabled !== enabled || !getTransport()?.connected) throw new Error("⟦studio.UsbReconnectDidNotConfirmTheRequestedXbox⟧");
        transport = getTransport(); capabilities = previousCaps;
        usbState = { enabled, targetEnabled: enabled, phase: 0, revision: Number.isInteger(result.revision) ? result.revision : revision };
        usbSwitchPending = false;
        notify(`⟦studio.XboxControllerDeviceAndVerifiedAfterUsbReconnect¦${enabled ? "⟦state.enabled⟧" : "⟦state.disabled⟧"}¦${capabilities?.usbDevicePersistent ? " ⟦studio.ThePreferenceIsSaved⟧" : " ⟦studio.ThisSettingLastsUntilPowerIsDisconnected⟧"}⟧`);
      } else {
        const result = await window.AE64GamepadProtocol.setUsbEnabled(connection, enabled, revision);
        if (disposed) return;
        usbState = result;
        if (result.phase === 0 && result.enabled === enabled && connection === getTransport() && connection.connected) {
          const verified = await window.AE64GamepadProtocol.readUsbState(connection);
          if (disposed) return;
          if (connection !== getTransport() || !connection.connected || verified.phase !== 0 || verified.enabled !== enabled) throw new Error("⟦studio.XboxDeviceStateCouldNotBeVerified⟧");
          usbState = verified; usbSwitchPending = false;
          notify(`⟦studio.XboxControllerDeviceIsAlready¦${enabled ? "⟦state.enabled⟧" : "⟦state.disabled⟧"}⟧`);
        } else notify("⟦studio.XboxDeviceChangeAcceptedWaitingForUsbReconnect⟧");
      }
    } catch (error) {
      if (!disposed) {
        usbState = null; usbSwitchPending = false; usbSwitchError = error.message;
        transport = getTransport(); capabilities = transport?.connected ? previousCaps : null;
        notify(`⟦studio.XboxDeviceChangeWasNotConfirmed¦${error.message}⟧`, true);
      }
    } finally { setBusy(false); if (!disposed) updateCompatibility(); }
  }
  async function readKeyboardProfile() {
    if (busy || disposed || !getTransport()?.connected || options.canProbeGamepad?.() === false) return;
    setBusy(true); stopLive(true); updateCompatibility();
    const fingerprint = JSON.stringify(config), connection = getTransport();
    try {
      transport = getTransport();
      const result = await window.AE64GamepadProtocol.read(transport);
      if (disposed || connection !== getTransport() || !connection.connected) return;
      const observed = M.validate(result.config), preserveDraft = hasLocalDraft || JSON.stringify(config) !== fingerprint;
      options.onRead?.(observed, transport);
      hardwareProfile = observed; capabilities = result; deviceLimits = [];
      options.onCapabilities?.(capabilities);
      if (!preserveDraft) {
        config = M.validate(observed); automaticTravel = new Set(config.bindings.filter(legacyDefault).map((b) => b.control)); automaticMaximum = new Set(config.bindings.filter((b) => b.maxTravelMm === 4).map((b) => b.control));
        if (options.sharedApply || selectedControl) selectedControl = config.bindings.find((b) => b.key === selectedKey)?.control || null;
      }
      hasLocalDraft = draftDiffersFromKeyboard();
      if (usbSwitchSupported() && typeof window.AE64GamepadProtocol.readUsbState === "function" && !usbState) {
        try {
          const found = await window.AE64GamepadProtocol.readUsbState(connection);
          if (disposed || connection !== getTransport() || !connection.connected) return;
          usbState = found; usbSwitchPending = found.phase !== 0; usbSwitchError = "";
        } catch (error) { if (disposed || connection !== getTransport()) return; usbState = null; usbSwitchError = error.message; }
      }
      const original = JSON.stringify(config); await refreshTravelDefaults(); if (disposed || connection !== getTransport() || !connection.connected) return;
      profileLoaded = true; $("deviceStatus").textContent = preserveDraft ? "⟦studio.KeyboardProfileReadLocalDraftPreserved⟧" : "⟦studio.KeyboardGamepadProfileLoaded⟧";
      if (preserveDraft && draftDiffersFromKeyboard()) notify("⟦studio.KeyboardProfileReadYourLocalDraftWasPreserved⟧");
      else if (original !== JSON.stringify(config)) notify("⟦studio.DefaultTravelWindowsNowMatchYourSwitchesApply⟧");
      if (options.sharedApply && draftDiffersFromKeyboard() && !preserveDraft)
        options.onDraft?.(config, hardwareProfile, { automatic: false });
    } catch (error) { if (!disposed && connection === getTransport()) notify(`⟦studio.CouldNotReadTheOnboardGamepadProfileThe¦${error.message}⟧`, true); }
    finally { setBusy(false); if (!disposed) updateCompatibility(); }
  }
  $("keyboard").addEventListener("click", (event) => { const key = event.target.closest("[data-key]"); if (!key) return; selectedKey = Number(key.dataset.key); const current = config.bindings.find((b) => b.key === selectedKey); selectedControl = current?.control || null; renderKeyboard(); renderControls(); renderEditor(); });
  function assignControl(control, key = selectedKey) {
    if (disposed || editorLocked() || !M.KEYS[key] || !M.CONTROL.has(control)) return;
    selectedKey = key;
    selectedControl = control;
    change((next) => {
      next.bindings.forEach((item) => { if (item.key === key) item.key = null; });
      const nextBinding = next.bindings.find((item) => item.control === control);
      const known = keyTravel(key);
      nextBinding.key = key;
      if (!known || !nextBinding.curve) return;
      const maximum = known.maxTravelUm / 1000;
      if (automaticTravel.has(control)) Object.assign(nextBinding, M.defaultTravel(maximum));
      else {
        nextBinding.maxTravelMm = maximum;
        nextBinding.endMm = Math.min(nextBinding.endMm, maximum);
        nextBinding.startMm = Math.min(nextBinding.startMm, Math.max(0, nextBinding.endMm - 0.001));
      }
    });
    refreshTravelDefaults();
  }
  function removeAssignment(key = selectedKey) {
    if (disposed || editorLocked() || !M.KEYS[key] || !config.bindings.some((item) => item.key === key)) return;
    const restoreFocus = document.activeElement === $("clearBinding");
    selectedKey = key;
    selectedControl = null;
    if (change((next) => next.bindings.forEach((item) => { if (item.key === key) item.key = null; })) && restoreFocus)
      $("keyboard").querySelector(`[data-key="${key}"]`)?.focus({ preventScroll: true });
  }
  $("controlPicker").addEventListener("click", (event) => assignControl(event.target.closest("[data-control]")?.dataset.control));
  $("clearBinding").addEventListener("click", () => removeAssignment());
  for (const id of ["startMm", "endMm", "maxTravelMm"]) $(id).addEventListener("change", () => {
    if (!binding()) return;
    const values = Object.fromEntries(["startMm", "endMm", "maxTravelMm"].map((field) => [field, Number($(field).value)]));
    if (change((next) => Object.assign(next.bindings.find((b) => b.control === selectedControl), values))) { automaticTravel.delete(selectedControl); if (id === "maxTravelMm") automaticMaximum.delete(selectedControl); persist(); }
  });
  $("curveSelector").innerHTML = M.CURVE_PRESETS.map(({ id, label, points }) =>
    `<button type="button" data-curve="${id}" data-keyboard-input="allow" aria-pressed="false"><svg viewBox="0 0 44 24" aria-hidden="true"><polyline points="${plotPoints(points).map(([x, y]) => [2 + 40 * x / M.CURVE_MAX, 22 - 20 * y / M.CURVE_MAX]).join(" ")}"></polyline></svg><span>${label}</span></button>`).join("");
  $("curveSelector").addEventListener("click", (event) => {
    const preset = M.CURVE_PRESETS.find(({ id }) => id === event.target.closest("[data-curve]")?.dataset.curve);
    if (preset) setCurve(preset.points);
  });
  $("curvePoint").addEventListener("change", (event) => {
    selectedPoint = Number(event.target.value);
    const b = binding();
    if (b?.curve) drawCurve(b, b.curve);
  });
  for (const id of ["curvePointTravel", "curvePointOutput"]) $(id).addEventListener("change", (event) => {
    const b = binding(), value = event.target.valueAsNumber;
    if (!b?.curve) return;
    if (!Number.isFinite(value)) { drawCurve(b, b.curve); return; }
    const points = b.curve.slice(), [x, y] = points[selectedPoint], travelEdit = id === "curvePointTravel";
    if (travelEdit && value === Number(formatTravel(pointTravel(b, x)))) { drawCurve(b, b.curve); return; }
    const anchorX = travelEdit ? (M.um(value) - M.um(b.startMm)) * M.CURVE_MAX / (M.um(b.endMm) - M.um(b.startMm)) : x;
    moveCurvePoint(points, selectedPoint, anchorX, travelEdit ? y : value);
    setCurve(points);
  });
  $("curvePointTravel").addEventListener("keydown", (event) => {
    const b = binding();
    if (!b?.curve || busy || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const points = b.curve.slice(), [x, y] = points[selectedPoint];
    moveCurvePoint(points, selectedPoint, x + (event.key === "ArrowUp" ? 1 : -1) * (event.shiftKey ? 10 : 1), y);
    setCurve(points);
  });
  graph.addEventListener("pointerdown", (event) => {
    const handle = event.target.closest("[data-curve-point]"), b = binding();
    if (!handle || event.button !== 0 || curveDrag || busy || !b?.curve || options.canEdit?.() === false) return;
    selectedPoint = Number(handle.dataset.curvePoint);
    curveDrag = { pointer: event.pointerId, control: b.control, point: selectedPoint, points: b.curve.slice() };
    graph.setPointerCapture(event.pointerId);
    drawCurve(b, b.curve);
  });
  graph.addEventListener("pointermove", (event) => {
    if (!curveDrag || curveDrag.pointer !== event.pointerId) return;
    const b = binding(), matrix = graph.getScreenCTM();
    if (!matrix || b?.control !== curveDrag.control) return;
    const point = graph.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const { x, y } = point.matrixTransform(matrix.inverse());
    moveCurvePoint(curveDrag.points, curveDrag.point, (x - chart.left) * M.CURVE_MAX / chart.width, (chart.bottom - y) * M.CURVE_MAX / chart.height);
    drawCurve(b, curveDrag.points);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) graph.addEventListener(type, (event) => {
    if (!curveDrag || curveDrag.pointer !== event.pointerId) return;
    const { points, control } = curveDrag, b = binding();
    curveDrag = null;
    if (b?.control !== control) return;
    if (type === "pointerup") setCurve(points);
    else drawCurve(b, b.curve);
  });
  graph.addEventListener("keydown", (event) => {
    const handle = event.target.closest("[data-curve-point]"), b = binding();
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, -1], ArrowUp: [0, 1] }[event.key];
    if (!handle || !direction || !b?.curve || busy) return;
    event.preventDefault();
    selectedPoint = Number(handle.dataset.curvePoint);
    const points = b.curve.slice(), [x, y] = points[selectedPoint], step = event.shiftKey ? 10 : 1;
    moveCurvePoint(points, selectedPoint, x + direction[0] * step, y + direction[1] * step);
    setCurve(points);
  });
  $("stickSettings").addEventListener("change", (event) => { const el = event.target; if (el.dataset.stickCircle !== undefined) change((next) => { const s = next.sticks[Number(el.dataset.stickCircle)]; s.circular = el.checked; if (!s.circular) s.deadzone = 0; }, true); else if (el.dataset.stickPolicy !== undefined) change((next) => { next.sticks[Number(el.dataset.stickPolicy)].opposition = el.value; }, true); else if (el.dataset.stickDeadzone !== undefined) change((next) => { next.sticks[Number(el.dataset.stickDeadzone)].deadzone = Number(el.value); }, true); });
  $("stickSettings").addEventListener("input", (event) => { const el = event.target; if (el.dataset.stickDeadzone !== undefined) el.nextElementSibling.textContent = `${Math.round(Number(el.value) * 100)}%`; });
  $("profileName").addEventListener("change", () => change((next) => { next.name = $("profileName").value.trim(); }));
  $("outputMode").addEventListener("change", () => { stopLive(true); change((next) => { next.mode = $("outputMode").value; }); });
  $("transportMode").addEventListener("change", () => change((next) => { next.transport = $("transportMode").value; }));
  $("connect").addEventListener("click", connect);
  $("usbDeviceEnabled").addEventListener("change", changeUsbDevice);
  $("readControllerDiagnostics")?.addEventListener("click", async () => {
    if (!capabilities?.diagnostics || busy || usbSwitchPending || !transport?.connected) return;
    const connection = transport, status = $("controllerDiagnosticsStatus");
    status.hidden = false;status.textContent = "⟦studio.ReadingControllerDiagnostics⟧";
    try {
      const d = await window.AE64GamepadProtocol.readDiagnostics(connection);
      if (disposed || transport !== connection) return;
      const facts = document.createElement("dl");
      const addFacts = (rows) => {
        for (const [label, value] of rows) {
          const term = document.createElement("dt"), detail = document.createElement("dd");
          term.textContent = label;
          detail.textContent = value;
          facts.append(term, detail);
        }
      };
      const outcomes = ["⟦protocol.Idle⟧", "⟦diagnostics.Pending⟧", "⟦protocol.UsbConfigured⟧", "⟦protocol.AckTimedOut⟧", "⟦protocol.EndpointFlushFailed⟧", "⟦protocol.UsbConfigurationTimedOut⟧", "⟦protocol.StorageFailed⟧"];
      status.textContent = `⟦studio.Profile¦${d.profile + 1}¦${outcomes[d.outcome] || d.outcomeLabel}¦${d.needsRelease ? " ⟦studio.WaitingForRelease⟧" : ""}⟧`;
      addFacts([
        ["⟦studio.XboxDevice⟧", `⟦studio.NowNextBoot¦${d.enabled ? "⟦pages.On⟧" : "⟦pages.Off⟧"}¦${d.savedEnabled ? "⟦pages.On⟧" : "⟦pages.Off⟧"}⟧`],
        ["⟦studio.SubmittedCompleted⟧", `${d.submissions} / ${d.completions}`],
        ["⟦studio.BusyChecks⟧", d.busy],
        ["⟦studio.RejectedSubmissions⟧", d.rejections],
        ["⟦studio.UnexpectedCallbacks⟧", d.unexpectedCompletions],
        ["⟦studio.InvalidFramesEvaluations⟧", `${d.invalidFrames} / ${d.evaluations}`],
        ["⟦studio.WatchdogResets⟧", d.watchdogs],
      ]);
      status.append(facts);
      if (capabilities.reportTuning) {
        const tuning = await window.AE64GamepadProtocol.reportTuning(connection);
        await new Promise((resolve) => setTimeout(resolve, 500));
        if (disposed || transport !== connection || busy || usbSwitchPending) return;
        const later = await window.AE64GamepadProtocol.reportTuning(connection);
        if (disposed || transport !== connection || busy || usbSwitchPending) return;
        const elapsed = (later.tick - tuning.tick) >>> 0;
        const rate = elapsed ? Math.round(((later.completions - tuning.completions) >>> 0) * 1000 / elapsed) : null;
        $("controllerReportRate").value = String(later.rate);
        updateUsbSwitch();
        addFacts([
          ["⟦studio.ReportTarget⟧", `⟦max-led.Hz¦${later.rate}⟧`],
          ["⟦studio.SampledCompletionCallbacks⟧", rate === null ? "⟦diagnostics.Unavailable⟧" : `${rate}/s`],
          ["⟦runtime-diagnostics.QueueDepthPeak⟧", `${later.depth}/8 · ${later.highWater}`],
          ["⟦studio.QueueOverflows⟧", later.overflows],
          ["⟦studio.DiscardedReports⟧", later.discarded],
          ["⟦studio.ExpiryResets⟧", later.expirations],
        ]);
      }
    } catch (error) {
      if (!disposed && transport === connection) status.textContent = error.message;
    }
  });
  $("controllerReportRate")?.addEventListener("change", updateUsbSwitch);
  $("setControllerReportRate")?.addEventListener("click", async () => {
    const rate = Number($("controllerReportRate").value);
    if (!rate || !capabilities?.reportTuning || busy || usbSwitchPending || !transport?.connected) return;
    stopLive(true);setBusy(true);updateCompatibility();
    try {
      const confirmed = await window.AE64GamepadProtocol.reportTuning(transport, rate);
      if (!disposed) notify(`⟦studio.ControllerReportTargetSetToHzForThis¦${confirmed.rate}⟧`);
    } catch (error) {
      if (!disposed) notify(error.message, true);
    } finally {
      setBusy(false);if (!disposed) updateCompatibility();
    }
  });
  if (options.sharedApply) $("apply").parentElement?.remove();
  else $("apply").addEventListener("click", async () => {
    if (!compatible() || busy || !window.AE64GamepadProtocol?.upload) return;
    stopLive(true); setBusy(true); updateCompatibility();
    const snapshot = M.validate(config), fingerprint = JSON.stringify(snapshot);
    try { const result = await window.AE64GamepadProtocol.upload(transport, snapshot, options.getUploadOptions?.()); if (result?.verified === true) { hardwareProfile = M.validate(snapshot); hasLocalDraft = draftDiffersFromKeyboard(); persist(); options.onApplied?.(snapshot, transport); } notify(JSON.stringify(config) !== fingerprint ? "⟦studio.TheEarlierProfileWasAppliedYourNewerEdits⟧" : (result?.persistent === true ? "⟦studio.ProfileAppliedAndSavedToTheKeyboard⟧" : "⟦studio.ProfileAppliedForThisSessionKeepAnExported⟧")); }
    catch (error) { $("editorError").textContent = error.message; notify(error.rejected ? error.message : `⟦studio.ProfileNotAppliedOrConfirmed¦${error.message}⟧`, true); }
    finally { setBusy(false); if (!disposed) updateCompatibility(); }
  });
  const onDisconnect = (event) => {
    if (disposed || event.device !== transport?.device) return;
    stopLive(true); transport = null; capabilities = null; profileLoaded = false; deviceLimits = []; travelGeneration++; usbState = null; options.onCapabilities?.(null); updateCompatibility();
    if (!usbSwitchPending) notify("⟦studio.KeyboardDisconnectedProfileAndTravelLimitsWillBe⟧");
  };
  navigator.hid?.addEventListener("disconnect", onDisconnect);
  root.querySelectorAll("[data-gamepad-performance]").forEach((link) => link.addEventListener("click", (event) => { event.preventDefault(); options.onNavigate?.("performance"); }));
  try { useAutomaticTravel(); } catch (error) { travelError = error.message; } render();
  const ready = (async () => {
    await refreshCapabilities();
    initializing = false;
    if (disposed) return;
    updateCompatibility();
    if (!profileLoaded && !editorLocked()) await refreshTravelDefaults();
  })();
  return {
    ready,
    assignControl,
    removeAssignment,
    getSelection: () => ({ key: selectedKey, control: selectedControl, point: selectedPoint }),
    isBusy: () => busy,
    acceptBackgroundSave(saved, connection) {
      if (disposed || demo || connection !== getTransport()) return;
      hardwareProfile = M.validate(saved);
      hasLocalDraft = draftDiffersFromKeyboard();
      persist();
      updateCompatibility();
    },
    acceptSettingsRefresh(result, usb, connection) {
      if (disposed || demo || initializing || busy || !connection?.connected || connection !== getTransport() || curveDrag) return;
      const previousLimits = deviceLimits, previousError = travelError, priorUsb = usbState;
      const before = profileFingerprint(config), previousHardware = hardwareProfile && profileFingerprint(hardwareProfile);
      if (options.getKeyTravel) {
        travelGeneration++;
        deviceLimits = M.KEYS.map((key) => options.getKeyTravel(key)).filter((limit) =>
          Number.isInteger(limit?.maxTravelUm) && limit.maxTravelUm >= 10 && limit.maxTravelUm <= 10000);
        travelError = deviceLimits.length === M.KEYS.length ? "" : "⟦studio.SomeSwitchTravelLimitsAreUnavailable⟧";
        $("travelSyncStatus").textContent = travelError || `⟦studio.TravelLimitsReadAutomaticallyKeys¦${deviceLimits.length}⟧`;
      }
      if (result) {
        const observed = M.validate(result.config);
        if (!hasLocalDraft && !draftDiffersFromKeyboard() && before !== profileFingerprint(observed)) {
          config = observed;
          automaticTravel = new Set(config.bindings.filter(legacyDefault).map((b) => b.control));
          automaticMaximum = new Set(config.bindings.filter((b) => b.maxTravelMm === 4).map((b) => b.control));
          selectedControl = config.bindings.find((b) => b.key === selectedKey)?.control || null;
        }
        transport = connection;
        hardwareProfile = observed;
        capabilities = result;
        profileLoaded = true;
        hasLocalDraft = draftDiffersFromKeyboard();
        options.onCapabilities?.(capabilities);
        $("deviceStatus").textContent = hasLocalDraft ? "⟦studio.KeyboardProfileReadLocalDraftPreserved⟧" : "⟦studio.KeyboardGamepadProfileLoaded⟧";
      }
      if (usb) { usbState = usb; usbSwitchPending = usb.phase !== 0; usbSwitchError = ""; }
      const profileChanged = result && (before !== profileFingerprint(config) || previousHardware !== profileFingerprint(hardwareProfile));
      if (profileChanged) persist();
      if (profileChanged || previousError !== travelError || JSON.stringify(priorUsb) !== JSON.stringify(usbState) ||
          JSON.stringify(previousLimits) !== JSON.stringify(deviceLimits)) render();
      else updateCompatibility();
    },
    stopLive: () => { if (!disposed) stopLive(true); },
    dispose() {
      if (disposed) return;
      if (busy) setBusy(false);
      disposed = true; travelGeneration++;
      navigator.hid?.removeEventListener("disconnect", onDisconnect);
      // The main application owns and retains the shared HID transport.
    },
  };
  }
  window.AE64GamepadStudio = Object.freeze({ mount });
})();
