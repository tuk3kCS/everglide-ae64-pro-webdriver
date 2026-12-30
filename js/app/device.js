"use strict";

/**
 * AE64 Pro Control — device session.
 *
 * Loaded as an ordered classic script. Top-level declarations are shared
 * with the other application files; keep the order in index.html intact.
 * Owns workspace transitions, WebHID connection, device reads, and verification helpers.
 */

async function selectKey(id) {
  state.profile.selected = id;
  render();
  if (!connected()) return;
  try {
    await readSelectedKey();
    if (selectedKey().id === id) render();
  } catch (error) {
    showToast(error.message, true);
  }
}
function recordKeycodeRead(layer, id, keycode) {
  const token = `${layer}:${id}`;
  state.hardware.keycodes.set(token, keycode);
  // Dirty tokens keep their pre-edit baseline until the layout save commits.
  if (state.dirty.mapping.has(token)) return;
  state.profile.keycodes[layer][id] = keycode;
  // A connection or slot change adopts the full profile only after validation.
  if (!state.connecting && !state.profileNeedsReload) state.original.keycodes[layer][id] = keycode;
}
async function readFnLayerTarget() {
  if (!connected()) return null;
  const fn = keys.find((key) => key.n === "Fn"), result = await state.transport.getKeyCode(position(fn), 0);
  recordKeycodeRead(0, fn.id, result.keycode);
  return result.keycode;
}
function stopProfilePolling() {
  if (state.timers.profile) clearTimeout(state.timers.profile);
  state.timers.profile = null;
  state.timers.profileGeneration += 1;
}
async function syncPhysicalProfile() {
  const foreground = () => typeof settingsWindowFocused !== "function" || settingsWindowFocused();
  if (!foreground() || !connected() || toolOperationBusy() || pendingChangeCount()) return false;
  const transport = state.transport, generation = state.timers.profileGeneration;
  const index = Number(await transport.getCurrentConfig());
  if (!foreground() || transport !== state.transport || generation !== state.timers.profileGeneration || toolOperationBusy() || pendingChangeCount()) return false;
  if (index === Number(state.profile.profileIndex) && !state.profileNeedsReload) return false;
  if (!state.hardware.configIndexes.includes(index)) return false;
  state.profileSyncInFlight = true;
  stopPolling();
  renderStatus();
  try {
    await reloadProfileFromDevice(index);
    log("Physical profile switch detected", index);
    showToast(`⟦device.ProfileLoadedFromKeyboard¦${index + 1}⟧`);
    return true;
  } finally {
    state.profileSyncInFlight = false;
    render();
  }
}
function startProfilePolling() {
  stopProfilePolling();
  if (!connected()) return;
  const generation = state.timers.profileGeneration;
  const read = async () => {
    if (generation !== state.timers.profileGeneration || !connected()) return;
    try {
      await syncPhysicalProfile();
      if (generation === state.timers.profileGeneration && typeof refreshRecovery === "function") await refreshRecovery();
      if (generation === state.timers.profileGeneration && typeof maybeRefreshOnboardSettings === "function")
        await maybeRefreshOnboardSettings();
    } catch (error) {
      log("Physical profile check failed", error.message);
    }
    if (generation === state.timers.profileGeneration && connected())
      state.timers.profile = setTimeout(read, 250);
  };
  read();
}
function openWorkspace() {
  saveUI.home = false;
  document.querySelector("#topbar").classList.add("hidden");
  document.querySelector("main").classList.add("hidden");
  document.querySelector("#workspace").classList.remove("hidden");
  render();
  window.scrollTo({ top: 0 });
}
async function returnHome() {
  if (toolOperationBusy()) return;
  saveUI.home = true;
  pauseAutoApply();
  disposeGamepadPage();
  if (state.calibrationActive || state.calibrationBusy) await stopCalibration(true);
  stopPolling();
  stopProfilePolling();
  document.querySelector("#workspace").classList.add("hidden");
  syncScanRatePolling();
  document.querySelector("#topbar").classList.remove("hidden");
  document.querySelector("main").classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function showToast(message, isError = false) {
  const node = document.querySelector("#toast");
  node.textContent = message;
  node.classList.toggle("error", isError);
  node.classList.add("show");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => node.classList.remove("show"), 3600);
}
function showProgress(title, detail = "") {
  document.querySelector("#progressTitle").textContent = title;
  document.querySelector("#progressDetail").textContent = detail;
  document.querySelector("#progressOverlay").classList.remove("hidden");
}
function hideProgress() {
  document.querySelector("#progressOverlay").classList.add("hidden");
}
async function optional(label, operation, fallback = null) {
  try {
    return await operation();
  } catch (error) {
    log(`${label} unavailable`, error.message);
    return fallback;
  }
}

async function connectKeyboard(device = null, { silent = false, choose = false, restarting = false } = {}) {
  if (state.writeInFlight && !restarting) return false;
  if (firmwareView.detecting) await firmwareView.detectionDone;
  if (state.firmwareBusy || state.gamepadBusy || state.fnLightingBusy || state.connecting || state.profileSyncInFlight || state.profileRestoreInFlight) return false;
  if (!choose && state.bootloaderConnected && state.transport?.connected && (!device || state.transport.device === device)) return true;
  const recovering = state.bootloaderConnected || firmwareView.recoveryRequired;
  state.connecting = true;
  state.bootloaderConnected = false;
  const targetDevice = choose ? null : device || state.knownDevice;
  if (!silent)
    showProgress(
      targetDevice ? "⟦device.OpeningAe64Pro⟧" : "⟦device.ConnectingToAe64Pro⟧",
      targetDevice
        ? "⟦device.OpeningYourPreviouslyAuthorizedKeyboard⟧"
        : "⟦device.ChooseTheCa6AConfigurationInterface⟧",
    );
  try {
    stopProfilePolling();
    if (!restarting) parkBeforeConnect();
    resetFnLightingCapability();
    if (typeof nsLedSession !== "undefined") nsLedSession = null;
    if (state.transport) await state.transport.close();
    state.transport = targetDevice
      ? new AE64HidTransport(targetDevice, { allowBootloader: true })
      : await AE64HidTransport.request({ allowBootloader: true });
    if (targetDevice) await state.transport.open();
    const connectionInfo = await state.transport.getDeviceInfo();
    state.hardware.recovery = null;
    state.hardware.powerOnSafeMode = null;
    state.hardware.powerOnSafeModeCapture = null;
    if (connectionInfo.boardId !== window.AE64Firmware.BOARD || ![0, 255].includes(connectionInfo.runMode))
      throw new Error("⟦device.ThisDeviceIsNotASupportedAe64Pro⟧");
    if (connectionInfo.runMode === 255) {
      enterFirmwareRecovery(state.transport, connectionInfo); return true;
    }
    await optional("open-web-driver handshake", () =>
      state.transport.openWebDriver(),
    );
    if (powerOnSafeModeAvailable(connectionInfo)) {
      const transport = state.transport;
      const boot = await optional("⟦device.PowerOnSafeMode⟧", () => window.AE64GamepadProtocol.readPowerOnSafeMode(transport));
      const capture = boot && await optional("⟦device.SafeModeAcquisition⟧", () => window.AE64GamepadProtocol.readSafeModeCapture(transport));
      if (transport === state.transport) {
        state.hardware.powerOnSafeMode = boot;
        state.hardware.powerOnSafeModeCapture = capture;
      }
    }
    if (window.AE64GamepadProtocol?.supportsRecovery?.(connectionInfo)) {
      const transport = state.transport;
      state.hardware.recovery = await optional("⟦device.RecoveryVerification⟧", () =>
        window.AE64GamepadProtocol.readRecovery(transport, connectionInfo));
    }
    const [
      protocol,
      info,
      feature,
      precision,
      configIndexes,
      currentConfig,
      systemModes,
      systemMode,
      reportRates,
      reportRate,
      sleepTime,
      shake,
      axisLibrary,
      lightingAreas,
      doubleLighting,
    ] = await Promise.all([
      state.transport.getProtocolVersion(),
      Promise.resolve(connectionInfo),
      state.transport.getDeviceFeature(),
      state.transport.getRtPrecision(),
      optional(
        "⟦device.ConfigList⟧",
        () => state.transport.getConfigList(),
        [0, 1, 2, 3],
      ),
      state.transport.getCurrentConfig(),
      optional("⟦device.SystemModes⟧", () => state.transport.getSystemModes(), []),
      optional("⟦device.SystemMode⟧", () => state.transport.getSystemMode(), 0),
      optional("⟦device.ReportRates⟧", () => state.transport.getReportRates(), []),
      optional("⟦device.ReportRate⟧", () => state.transport.getReportRate(), 0),
      optional(
        "⟦device.LightingSleep⟧",
        () => state.transport.getLightingSleepTime(),
        10,
      ),
      optional(
        "⟦device.ShakeOptimization⟧",
        () => state.transport.getShakeOptimization(),
        false,
      ),
      optional("⟦device.AxisLibrary⟧", () => state.transport.getAxisLibrary(), []),
      optional("⟦device.LightingAreas⟧", () => state.transport.getLightingAreas(), []),
      optional(
        "⟦device.DoubleLighting⟧",
        () => state.transport.getDoubleLighting(),
        false,
      ),
    ]);
    if (info.boardIdHex.toUpperCase() !== "0030000A")
      throw new Error(
        `⟦device.UnexpectedBoardIdWritesRefused¦${info.boardIdHex}⟧`,
      );
    const layoutStyle = await optional("⟦device.KeyLayoutStyle⟧", () =>
      Promise.all(
        [0, 1, 2, 3, 4, 5].map((row) => state.transport.getKeyLayoutStyle(row)),
      ),
    );
    state.knownDevice = state.transport.device;
    state.hardware.keycodes.clear();
    state.hardware.advancedByKey.clear();
    state.hardware.macros?.clear();
    state.hardware.macroSpace = null;
    state.macroDraft = null;
    Object.assign(state.hardware, {
      protocol,
      info,
      feature,
      precision,
      configIndexes: configIndexes.length ? configIndexes : [0, 1, 2, 3],
      systemModes,
      reportRates,
      axisLibrary,
      lightingAreas,
      doubleLighting: Boolean(doubleLighting),
      customMatrix: null,
      decorativeMatrix: null,
      liveMatrix: null,
      liveStrip: null,
      advanced: null,
      layoutStyle,
      keyPositions: firmwareKeyPositions(layoutStyle),
    });
    if (!state.hardware.configIndexes.includes(currentConfig))
      throw new Error("⟦device.TheKeyboardReportedAnInvalidOnboardProfile⟧");
    state.hardware.keycodes.clear();
    state.profile.profileIndex = currentConfig;
    state.profileNeedsReload = false;
    state.profileTransfer = null;
    keys.forEach((key) => { state.profile.lighting.customEnabled[key.id] = false; });
    state.profile.lighting.decorative.customEnabled.fill(false);
    state.advancedDraft = defaultSocdDraft();
    state.hardware.performance.clear();
    state.switchAssignmentsStatus = "idle";
    state.switchAssignmentsError = "";
    state.profile.settings = { systemMode, reportRate, sleepTime, shake };
    state.hardware.configNames = await Promise.all(
      state.hardware.configIndexes.map((index) =>
        optional(
          `⟦device.ProfileName¦${index + 1}⟧`,
          () => state.transport.getConfigName(index),
          `Profile ${index + 1}`,
        ),
      ),
    );
    if (await readKeymapLayer(state.profile.layer) !== keys.length)
      throw new Error("⟦device.TheFullKeymapCouldNotBeReadReconnect⟧");
    await optional("⟦device.FnLayerTarget⟧", readFnLayerTarget);
    await readSelectedKey();
    await optional(
      "⟦device.CalibrationStatus⟧",
      () => readAllPerformanceRecords({ renderDuringLoad: false }),
      0,
    );
    await optional(
      "⟦device.AdvancedKeyAssignments⟧",
      () => readAllAdvancedRecords({ renderDuringLoad: false }),
      0,
    );
    if (connectionInfo.customFirmware) await probeFnLighting(state.transport);
    if (typeof readLightingProfiles === "function") await readLightingProfiles({ force: true, renderAfter: false });
    if (connectionInfo.nsLed) await loadNsLed();
    if (await state.transport?.getCurrentConfig() !== currentConfig)
      throw new Error("⟦device.TheOnboardProfileChangedWhileConnectingReconnectTo⟧");
    state.original = clone(state.profile);
    clearDirty();
    if (!restarting) await compareParkedDraft();
    log("Connected", {
      boardId: info.boardIdHex,
      firmware: info.firmware,
      customFirmware: info.customFirmware,
      protocol,
      lightingAreas,
      doubleLighting: Boolean(doubleLighting),
      automatic: Boolean(targetDevice),
      remappedPositions: state.hardware.keyPositions.size,
    });
    firmwareView.recoveryRequired = false; firmwareView.recoveryMessage = "";
    if (recovering && firmwareView.phase === "error") firmwareProgress({ phase: "idle", percent: 0, detail: "⟦device.KeyboardApplicationReconnected⟧" });
    openWorkspace();
    if (typeof resetSettingsRefreshClock === "function") resetSettingsRefreshClock();
    startProfilePolling();
    if (typeof pendingGamepad !== "undefined" && pendingGamepad && state.page !== "gamepad")
      refreshGamepadOverview(true);
    globalThis.AE64Cloud?.open();
    if (!saveUI.parked && !saveUI.restored) showConnectionRecommendations();
    showToast(`⟦device.Ae64ProConnectedFirmware¦${info.firmwareDisplay || info.firmware}⟧`);
    return true;
  } catch (error) {
    log("Connection failed", error.message);
    if (state.transport) await state.transport.close().catch(() => undefined);
    state.transport = null;
    state.bootloaderConnected = Boolean(recovering);
    stopProfilePolling();
    if (targetDevice === state.knownDevice) state.knownDevice = null;
    if (!silent) showToast(`⟦device.CouldNotConnect¦${error.message}⟧`, true);
    renderStatus();
    return false;
  } finally {
    state.connecting = false;
    if (!silent) hideProgress();
    if (isFirmwarePage()) render();
    else renderStatus();
  }
}
async function detectKnownKeyboard() {
  if (
    !AE64HidTransport.supported() ||
    typeof navigator.hid.getDevices !== "function"
  )
    return;
  try {
    const devices = (await navigator.hid.getDevices()).filter(window.AE64FirmwareReconnect.eligible);
    devices.sort((a, b) => Number(b.collections.some((c) => c.usagePage === 0xff80)) - Number(a.collections.some((c) => c.usagePage === 0xff80)));
    state.knownDevice = devices[0] || null;
    if (state.knownDevice) log("Authorized keyboard detected");
    for (const device of devices) { await detectFirmwareRecovery(device); if (state.transport?.connected || state.connecting) break; }
  } catch (error) {
    log("Keyboard detection failed", error.message);
  }
}
async function reconnectAfterPollingRateChange(original, preferred, request) {
  const expectedRate = Number(request.profile.settings.reportRate);
  showProgress(
    "⟦device.ReconnectingAe64Pro⟧",
    "⟦device.WaitingForTheKeyboardToRestartAfterThe⟧",
  );
  try {
    const reconnector = new window.AE64FirmwareReconnect.Reconnector({
      getDevices: async () => (await navigator.hid.getDevices()).filter(isAe64Device),
      inspect: inspectFirmwareDevice,
      checkIdentity: window.AE64Firmware.checkIdentity,
      timeout: 10000,
    });
    const { transport } = await reconnector.wait({ mode: 0, original, preferred });
    const device = transport.device;
    await transport.close();
    if (!await connectKeyboard(device, { silent: true, restarting: true }))
      throw new Error("⟦device.TheOriginalKeyboardCouldNotFinishReconnecting⟧");
    const observed = await state.transport.getReportRate();
    if (!matchesSaveTarget(request.target))
      throw new Error("⟦save.wrongTarget¦" + (request.target.slot + 1) + "⟧");
    state.original.settings.reportRate = state.profile.settings.reportRate = observed;
    if (observed !== expectedRate)
      throw new Error("⟦device.TheKeyboardReconnectedWithADifferentPollingRate⟧");
    showToast("⟦device.PollingRateChangedAndVerifiedOnTheKeyboard⟧");
    return true;
  } catch (error) {
    log("Automatic polling-rate reconnect failed", error.message);
    if (connected() && matchesSaveTarget(request.target)) {
      state.profile.settings.reportRate = expectedRate;
      state.dirty.settings.add("reportRate");
    } else {
      request.reason = error.message;
      saveUI.parked = request;
    }
    render();
    showToast(connected() ? error.message : "⟦device.PollingRateCouldNotBeVerifiedReconnectThe⟧", true);
    return false;
  } finally {
    hideProgress();
  }
}
async function readSelectedKey() {
  if (!connected()) return;
  const key = selectedKey(), transport = state.transport, profile = state.profile.profileIndex,
    layer = state.profile.layer;
  const [performance, keyRecord] = await Promise.all([
    transport.getPerformance(position(key)),
    transport.getKeyCode(position(key), layer),
  ]);
  if (transport !== state.transport || profile !== state.profile.profileIndex) return;
  state.hardware.performance.set(key.id, performance);
  recordKeycodeRead(layer, key.id, keyRecord.keycode);
  if (!state.dirty.performance.has(key.id)) {
    state.profile.performance[key.id] = { ...performance };
    state.original.performance[key.id] = { ...performance };
  }
  log("Selected key read", {
    key: key.n,
    row: key.row,
    col: key.col,
    layer,
  });
}
async function readAllPerformanceRecords({ renderDuringLoad = true } = {}) {
  if (!connected() || state.switchAssignmentsStatus === "loading") return 0;
  const transport = state.transport, profile = state.profile.profileIndex;
  const current = () => transport === state.transport && profile === state.profile.profileIndex;
  const targets = keys.filter(
    (key) =>
      !state.hardware.performance.has(key.id) &&
      !state.dirty.performance.has(key.id),
  );
  if (!targets.length) {
    state.switchAssignmentsStatus = "ready";
    state.switchAssignmentsError = "";
    return 0;
  }
  state.switchAssignmentsStatus = "loading";
  state.switchAssignmentsError = "";
  if (renderDuringLoad) render();
  try {
    const results = await Promise.allSettled(
      targets.map(async (key) => [
        key,
        await transport.getPerformance(position(key)),
      ]),
    );
    if (!current()) return 0;
    let loaded = 0;
    const failed = [];
    results.forEach((result, index) => {
      if (result.status !== "fulfilled") {
        failed.push(targets[index].n);
        return;
      }
      const [key, performance] = result.value;
      state.hardware.performance.set(key.id, performance);
      if (!state.dirty.performance.has(key.id)) {
        state.profile.performance[key.id] = { ...performance };
        state.original.performance[key.id] = { ...performance };
      }
      loaded += 1;
    });
    if (failed.length)
      throw new Error(
        `⟦device.CouldNotReadSwitchAssignmentsForKey¦${failed.length}¦${failed.length === 1 ? "" : "⟦grammar.pluralSuffix⟧"}⟧`,
      );
    state.switchAssignmentsStatus = "ready";
    log("All switch assignments read", { keys: loaded });
    return loaded;
  } catch (error) {
    state.switchAssignmentsStatus = "error";
    state.switchAssignmentsError = error.message;
    throw error;
  } finally {
    if (renderDuringLoad && current()) render();
  }
}
async function readKeymapLayer(layer = state.profile.layer) {
  if (!connected()) return 0;
  const transport = state.transport, profile = state.profile.profileIndex,
    resolvedLayer = Number(layer),
    rows = [...new Set(keys.map((key) => position(key).row))];
  const records = await Promise.allSettled(
    rows.map((row) => transport.getKeyLayout(resolvedLayer, row)),
  );
  if (transport !== state.transport || profile !== state.profile.profileIndex) return 0;
  let loaded = 0;
  records.forEach((record, rowIndex) => {
    if (record.status !== "fulfilled") return;
    const row = rows[rowIndex],
      keycodes = record.value.keycodes;
    keys.filter((key) => position(key).row === row).forEach((key) => {
      const keycode = keycodes[position(key).col];
      if (!Number.isInteger(keycode)) return;
      recordKeycodeRead(resolvedLayer, key.id, keycode);
      loaded += 1;
    });
  });
  if (!loaded) throw new Error(`⟦device.CouldNotReadLayer¦${resolvedLayer + 1}⟧`);
  log("Keymap layer read", { layer: resolvedLayer, keys: loaded });
  return loaded;
}
function clearStagedAdvanced() {
  state.dirty.advanced = false;
  state.stagedAdvancedDraft = null;
}
function clearDirty() {
  state.dirty.performance.clear();
  state.switchAssignmentKeys.clear();
  state.dirty.mapping.clear();
  state.dirty.customLighting.clear();
  state.dirty.decorativeLighting.clear();
  state.dirty.settings.clear();
  state.dirty.lightingBase = false;
  state.dirty.lightingPalette = false;
  state.dirty.decorativeBase = false;
  state.dirty.decorativePalette = false;
  clearStagedAdvanced();
  state.dirty.macro = false;
  state.dirty.advancedRemovals.clear();
}
function performanceReadbackComparison(expected, actual, verifyAxis = false) {
  const hard = [],
    normalized = [],
    rapidTrigger = [1,2].includes(Number(expected.mode)),
    labels = {
      mode: "⟦comparison.mode⟧",
      normalPress: "⟦comparison.normalPress⟧",
      normalRelease: "⟦comparison.normalRelease⟧",
      rtFirstTouch: "⟦device.RtFirstTouch⟧",
      rtPress: "⟦device.RtPress⟧",
      rtRelease: "⟦device.RtRelease⟧",
      pressDeadStroke: "⟦comparison.pressDeadStroke⟧",
      releaseDeadStroke: "⟦comparison.releaseDeadStroke⟧",
      axisV2Id: "⟦device.SwitchAxisId⟧",
      axisRangeMax: "⟦comparison.axisRangeMax⟧",
      axisCoefficient: "⟦comparison.axisCoefficient⟧",
    },
    integerFields = new Set([
      "mode",
      "axisV2Id",
      "axisRangeMax",
      "axisCoefficient",
    ]),
    differs = (field) =>
      integerFields.has(field)
        ? Number(expected[field]) !== Number(actual[field])
        : !closeEnough(expected[field], actual[field]),
    describe = (field) =>
      `${labels[field]} ${Number(expected[field])}→${Number(actual[field])}`;

  const strictTuning = rapidTrigger
    ? ["mode", "rtFirstTouch", "rtPress", "rtRelease"]
    : ["mode", "normalPress"];
  strictTuning.forEach((field) => {
    if (differs(field)) hard.push(describe(field));
  });
  ["normalRelease", "pressDeadStroke", "releaseDeadStroke"].forEach(
    (field) => {
      if (differs(field)) normalized.push(describe(field));
    },
  );
  if (verifyAxis) {
    if (differs("axisV2Id")) hard.push(describe("axisV2Id"));
    else {
      const destination = state.switchCatalog?.some(row => row.origin && row.axisV2Id === Number(expected.axisV2Id)) ? hard : normalized;
      for (const field of ["axisRangeMax", "axisCoefficient"])
        if (differs(field)) destination.push(describe(field));
    }
  }
  return { valid: hard.length === 0, hard, normalized };
}
function verifyLightingBase(expected, actual) {
  const expectedOpenMode = expected.open
    ? Number(expected.openMode || LIGHTING_OPEN_MODE.LOWER)
    : LIGHTING_OPEN_MODE.OFF;
  return (
    Number(actual.openMode) === expectedOpenMode &&
    ["mode", "brightness", "speed", "direction", "paletteIndex"].every(
      (field) => Number(actual[field]) === Number(expected[field]),
    )
  );
}
