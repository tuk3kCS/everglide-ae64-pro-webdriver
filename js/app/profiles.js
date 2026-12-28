"use strict";

/**
 * AE64 Pro Control — writes and profiles.
 *
 * Loaded as an ordered classic script. Top-level declarations are shared
 * with the other application files; keep the order in index.html intact.
 * Reviews staged changes, performs verified writes, switches profiles, and imports or exports JSON.
 */

const AUTO_APPLY_KEY = (globalThis.AE64_STORAGE_PREFIX || "") + "ae64-control-auto-apply-v1";
Object.assign(state, {
  autoApply: driverStorage.getItem(AUTO_APPLY_KEY) === "true",
  writeInFlight: false,
});
state.timers.autoApply = null;
let autoApplyPointer = null;

function pendingChangeCount({ writable = false, automatic = false } = {}) {
  const fn = typeof pendingFnLighting === "function" ? pendingFnLighting().length : 0;
  const gamepad = typeof pendingGamepad !== "undefined" && pendingGamepad && (!writable || canApplyGamepadChange()) && (!automatic || pendingGamepad.auto);
  return dirtyCount() + Number(!automatic && typeof nsLedPending === "function" && nsLedPending()) + fn + Number(Boolean(gamepad)) + Number(Boolean(state.profileTransfer));
}
function autoApplyReady() {
  return state.autoApply && connected() && pendingChangeCount({ writable: true, automatic: true }) &&
    !toolOperationBusy() && !state.calibrationActive && !state.calibrationBusy &&
    !state.profileNeedsReload && state.profileTransfer?.auto !== false && autoApplyPointer === null && !document.querySelector("dialog[open]")?.open;
}

function toggleAdvancedRemoval(value) {
  const ids = String(value).split(",").map(Number)
      .filter((id) => keys.some((key) => key.id === id)),
    expanded = new Set(ids);
  ids.forEach((id) => {
    const record = state.hardware.advancedByKey.get(id);
    if (![ADVANCED_MODE.SOCD, ADVANCED_MODE.RS].includes(Number(record?.mode))) return;
    const partner = keyAtFirmwarePosition(record.pairedRow, record.pairedCol);
    if (partner) expanded.add(partner.id);
  });
  if (!expanded.size) return;
  const resolved = [...expanded],
    undo = resolved.every((id) => state.dirty.advancedRemovals.has(id));
  if (undo) resolved.forEach((id) => state.dirty.advancedRemovals.delete(id));
  else {
    const stagedKeys = advancedDraftKeyIds(state.stagedAdvancedDraft ?? state.advancedDraft);
    if (state.dirty.advanced && resolved.every((id) => stagedKeys.includes(id)) && stagedKeys.every((id) => resolved.includes(id))) {
      clearStagedAdvanced();
      render();
      showToast("⟦profiles.StagedAdvancedAssignmentDiscarded⟧");
      return;
    }
    resolved.forEach((id) => {
      if (state.hardware.advancedByKey.has(id)) state.dirty.advancedRemovals.add(id);
    });
  }
  render();
  showToast(undo
    ? "⟦profiles.AdvancedAssignmentRemovalCanceled⟧"
    : state.dirty.advancedRemovals.size
      ? "⟦profiles.AdvancedAssignmentRemovalStagedApplyChangesToWrite⟧"
      : "⟦profiles.StagedAdvancedAssignmentDiscarded⟧");
}

function scheduleAutoApply() {
  clearTimeout(state.timers.autoApply);
  state.timers.autoApply = null;
  if (!autoApplyReady()) return;
  state.timers.autoApply = setTimeout(flushAutoApply, 100);
}
async function flushAutoApply() {
  state.timers.autoApply = null;
  if (!autoApplyReady()) return false;
  return applyChanges({ automatic: true });
}
function setAutoApply(enabled) {
  state.autoApply = Boolean(enabled);
  driverStorage.setItem(AUTO_APPLY_KEY, String(state.autoApply));
  if (!state.autoApply) {
    clearTimeout(state.timers.autoApply);
    state.timers.autoApply = null;
  }
  renderStatus();
  showToast(
    state.autoApply
      ? connected()
        ? "⟦profiles.AutoApplyEnabledCompletedEditsAreSavedAutomatically⟧"
        : "⟦profiles.AutoApplyEnabledConnectTheKeyboardToSave⟧"
      : "⟦profiles.AutoApplyDisabledChangesWillRemainStagedUntil⟧",
  );
}

function summarizeChanges() {
  const changes = [],
    names = (ids) => {
      const labels = [...ids]
        .map((id) => keys[Number(String(id).split(":").at(-1))]?.n)
        .filter(Boolean);
      return labels.length <= 5
        ? labels.join(", ")
        : `⟦profiles.More¦${labels.slice(0, 5).join(", ")}¦${labels.length - 5}⟧`;
    };
  if (state.dirty.performance.size)
    changes.push(
      `⟦profiles.PerformanceSettingsKey¦${state.dirty.performance.size}¦${state.dirty.performance.size === 1 ? "" : "⟦grammar.pluralSuffix⟧"}¦${names(state.dirty.performance)}⟧`,
    );
  if (state.switchAssignmentKeys.size) {
    const assignments = new Map();
    [...state.switchAssignmentKeys].forEach((id) => {
      const performance = state.profile.performance[id],
        profile = switchCatalogEntry(performance.axisV2Id, performance),
        label = profile?.origin
          ? `${profile.name} #${profile.axisV2Id} · ${switchSourceNote(profile)}`
          : profile?.name || `⟦mpt.Axis¦${performance.axisV2Id}⟧`;
      assignments.set(label, (assignments.get(label) || 0) + 1);
    });
    changes.push(
      `⟦profiles.MagneticSwitch¦${[...assignments].map(([label, count]) => `⟦profiles.Key¦${label}¦${count}¦${count === 1 ? "" : "⟦grammar.pluralSuffix⟧"}⟧`).join(", ")}⟧`,
    );
  }
  if (state.dirty.mapping.size)
    changes.push(
      `⟦profiles.KeyAssignmentsMapping¦${state.dirty.mapping.size}¦${state.dirty.mapping.size === 1 ? "" : "⟦grammar.pluralSuffix⟧"}¦${names(state.dirty.mapping)}⟧`,
    );
  if (state.dirty.lightingBase) {
    const base = state.profile.lighting.base,
      reported = lightingModeCount(0, AE64_MAIN_MODE_COUNT),
      experimental = Number(base.mode) >= reported ? " ⟦profiles.Experimental⟧" : "";
    changes.push(
      `⟦profiles.MainRgbLBrightnessSpeedNorthSouth¦${Number(base.mode) + 1}¦${experimental}¦${base.brightness}¦${base.speed}¦${Number(base.openMode) & LIGHTING_OPEN_MODE.UPPER ? "⟦status.on⟧" : "⟦status.off⟧"}¦${Number(base.openMode) & LIGHTING_OPEN_MODE.LOWER ? "⟦status.on⟧" : "⟦status.off⟧"}⟧`,
    );
  }
  if (state.dirty.lightingPalette)
    changes.push("⟦profiles.MainRgbEightColorPalette⟧");
  if (state.dirty.customLighting.size)
    changes.push(
      `⟦profiles.PerKeyRgbLedOverride¦${state.dirty.customLighting.size}¦${state.dirty.customLighting.size === 1 ? "" : "⟦grammar.pluralSuffix⟧"}⟧`,
    );
  if (state.dirty.decorativeBase) {
    const base = state.profile.lighting.decorative.base;
    changes.push(
      `⟦profiles.Decorative1LBrightnessSpeed¦${Number(base.mode) + 1}¦${base.brightness}¦${base.speed}⟧`,
    );
  }
  if (state.dirty.decorativePalette)
    changes.push("⟦profiles.Decorative1EightColorPalette⟧");
  if (state.dirty.decorativeLighting.size)
    changes.push(
      `⟦profiles.Decorative1PerimeterLedOverride¦${state.dirty.decorativeLighting.size}¦${state.dirty.decorativeLighting.size === 1 ? "" : "⟦grammar.pluralSuffix⟧"}⟧`,
    );
  if (state.dirty.advanced) {
    const draft = state.stagedAdvancedDraft ?? state.advancedDraft;
    if (draft.feature === "SOCD3") changes.push("⟦profiles.ThreeKeySocd⟧ "+tripleDetails(draft));
    else if (draft.feature === "MPT") changes.push(`⟦profiles.Mpt¦${keys[Number(draft.hostId)]?.n || "⟦profiles.HostKey⟧"}¦${multipointDraftDetails(draft)}⟧`);
    else if (draft.feature === "DKS") changes.push(`⟦profiles.Dks¦${keys[Number(draft.hostId)]?.n || "⟦profiles.HostKey⟧"}¦${dksDraftDetails(draft)}⟧`);
    else if (["MT", "TGL", "END"].includes(draft.feature)) changes.push(`${simpleAdvancedSpec(draft.feature).title}: ${keys[Number(draft.hostId)]?.n || "⟦profiles.HostKey⟧"}, ${simpleAdvancedDraftDetails(draft)}`);
    else {
      const keyA = keys[draft.keyAId],
      keyB = keys[draft.keyBId],
      feature = draft.feature === "RS" ? "RS" : "SOCD",
      behavior = feature === "RS" ? "⟦profiles.deeperKeyWins⟧" : SOCD_MODES[Number(draft.socdMode)]?.name || `⟦profiles.Mode¦${draft.socdMode}⟧`;
      changes.push(`⟦profiles.MsDelay¦${feature}¦${keyA?.n || "⟦keyA⟧"}¦${keyB?.n || "⟦keyB⟧"}¦${behavior}¦${Number(draft.delay) || 0}⟧`);
    }
  }
  if (state.dirty.macro && state.macroDraft)
    changes.push(state.macroDraft.removeSlot
      ? `⟦profiles.MacroClearOnboardSequenceBindingsRemain¦${Number(state.macroDraft.slot)}⟧`
      : `⟦profiles.Macro¦${keys[Number(state.macroDraft.hostId)]?.n || "⟦profiles.HostKey⟧"}¦${macroDraftDetails(state.macroDraft)}⟧`);
  if (state.dirty.advancedRemovals.size)
    changes.push(
      `⟦profiles.RemoveAdvancedAssignmentsFromKey¦${state.dirty.advancedRemovals.size}¦${state.dirty.advancedRemovals.size === 1 ? "" : "⟦grammar.pluralSuffix⟧"}¦${names(state.dirty.advancedRemovals)}⟧`,
    );
  for (const field of state.dirty.settings) {
    const value = state.profile.settings[field];
    if (field === "systemMode")
      changes.push(
        `⟦profiles.SystemMode¦${SYSTEM_MODE_OPTIONS.find((option) => option.value === Number(value))?.label || `⟦profiles.Value¦${value}⟧`}⟧`,
      );
    if (field === "reportRate")
      changes.push(
        `⟦profiles.PollingRateHzKeyboardReconnectRequired¦${(POLLING_RATE_OPTIONS.find((option) => option.value === Number(value))?.hz || value).toLocaleString()}⟧`,
      );
    if (field === "sleepTime")
      changes.push(
        `⟦profiles.RgbSleepMinute¦${value}¦${Number(value) === 1 ? "" : "⟦grammar.pluralSuffix⟧"}⟧`,
      );
    if (field === "shake")
      changes.push(`⟦profiles.ShakeOptimization¦${value ? "⟦status.on⟧" : "⟦status.off⟧"}⟧`);
  }
  if (typeof nsLedPending === "function" && nsLedPending()) describeLedChanges(changes);
  if (typeof pendingFnLighting === "function")
    for (const layer of pendingFnLighting()) changes.push(`⟦profiles.FnPerKeyRgb¦${layer}⟧`);
  if (typeof canApplyGamepadChange === "function" && canApplyGamepadChange()) changes.push("⟦profiles.GamepadAssignmentsAndTuning⟧");
  const transfer = state.profileTransfer;
  if (transfer?.advanced) changes.push("⟦profiles.RestoreOnboardAdvancedKeys⟧");
  if (transfer?.macros) changes.push("⟦profiles.RestoreOnboardMacroSequences⟧");
  if (transfer?.mainRgb || transfer?.sharedMain) changes.push("⟦profiles.RestoreMainPerKeyRgb⟧");
  if (transfer?.name) changes.push(`⟦profiles.RenameTheOnboardProfileTo¦${localeLiteral(transfer.name)}⟧`);
  return changes;
}
function openDialog(dialog) {
  if (typeof dialog?.showModal === "function") dialog.showModal();
  else dialog?.setAttribute?.("open", "");
}
function closeDialog(dialog) {
  if (typeof dialog?.close === "function") dialog.close();
  else dialog?.removeAttribute?.("open");
}
function requestApplyChanges() {
  if (toolOperationBusy()) return;
  stageFnReleaseMappings();
  if (!pendingChangeCount({ writable: true })) return;
  if (!connected())
    return showToast(
      "⟦profiles.ConnectTheAe64ProBeforeApplyingChangesStaged⟧",
      true,
    );
  const dialog = document.querySelector("#applyReviewDialog"),
    list = document.querySelector("#applyReviewList");
  list.innerHTML = summarizeChanges()
    .map((change) => `<li>${esc(change)}</li>`)
    .join("");
  openDialog(dialog);
}

async function renewProfileWriteLease(lease) {
  if (lease.error) throw lease.error;
  if (lease.pending) return lease.pending;
  const start = performance.now();
  if (start < lease.renewAt) return;
  lease.pending = window.AE64GamepadProtocol.updateProfileWriteLease(lease.transport, lease.slot, lease.token, true);
  try {
    await lease.pending;
    lease.safeUntil = start + 4000;
    lease.renewAt = start + 1500;
  } finally { lease.pending = null; }
}

function maintainProfileWriteLease(lease) {
  if (!lease.active) return;
  lease.timer = setTimeout(async () => {
    try {
      await renewProfileWriteLease(lease);
      maintainProfileWriteLease(lease);
    } catch (error) { lease.error = error; }
  }, Math.max(0, lease.renewAt - performance.now()));
}

async function applyChanges({ automatic = false, restoringProfile = false } = {}) {
  if (toolOperationBusy({ allowProfileRestore: restoringProfile }) || state.profileNeedsReload || state.calibrationActive || state.calibrationBusy) return false;
  clearTimeout(state.timers.autoApply);
  state.timers.autoApply = null;
  stageFnReleaseMappings();
  if (!pendingChangeCount({ writable: true, automatic })) return false;
  if (!connected()) {
    showToast(
      "⟦profiles.TheKeyboardDisconnectedBeforeWritingStagedChangesAre⟧",
      true,
    );
    return false;
  }
  state.writeInFlight = true;
  renderStatus();
  stopPolling();
  stopProfilePolling();
  showProgress(
    automatic ? "⟦profiles.AutoApplyingChanges⟧" : "⟦profiles.ApplyingStagedChanges⟧",
    "⟦profiles.ReadingExistingRecordsAndPreservingFirmwareOwnedFields⟧",
  );
  let profileWriteLease = null, nativeWriter;
  try {
    for (const id of state.switchAssignmentKeys) verifyStagedSwitch(state.profile.performance[id]);
    const transport = state.transport, profileIndex = Number(state.profile.profileIndex), transfer = state.profileTransfer;
    const mappingCode = (token) => {
      const [layer, id] = token.split(":").map(Number);
      return state.profile.keycodes[layer][id];
    };
    const mappingTokens = [...state.dirty.mapping];
    const unsupported = mappingTokens.find((token) => !keymapCodeSupported(mappingCode(token)));
    if (unsupported) throw new Error(`⟦profiles.RequiresCompatibleAe64ProFirmwareRemoveTheStaged¦${keycodeLabel(mappingCode(unsupported))}⟧`);
    const isSafeModeMapping = (token) => Number(mappingCode(token)) === POWER_ON_SAFE_MODE_KEYCODE ||
      state.hardware.keycodes.get(token) === POWER_ON_SAFE_MODE_KEYCODE;
    const safeModeMappingChanged = powerOnSafeModeAvailable() && mappingTokens.some(isSafeModeMapping);
    const assertSafeModeOsBank = async () => {
      if (Number(await transport.getSystemMode()) !== Number(state.profile.settings.systemMode))
        throw new Error("⟦profiles.TheKeyboardOsLayoutChangedReconnectBeforeApplying⟧");
    };
    if (transfer && (transfer.transport !== transport || transfer.slot !== profileIndex))
      throw new Error("⟦profiles.TheImportedSettingsBelongToADifferentKeyboard⟧");
    if (transfer && typeof pendingGamepad !== "undefined" && pendingGamepad && !canApplyGamepadChange())
      throw new Error("⟦profiles.TheKeyboardSGamepadSettingsMustBeRead⟧");
    if (state.dirty.customLighting.size && expectsProfileMainRgb()) requireProfileMainRgb();
    if (await transport.getCurrentConfig() !== profileIndex || transport !== state.transport)
      throw new Error("⟦profiles.TheOnboardProfileChangedReturnToTheStaged⟧");
    if (transport.nativeAutosave) { nativeWriter=transport; transport.nativeWriteSlot=profileIndex; }
    if (typeof guardTripleEdits==="function") await guardTripleEdits(transport,profileIndex);
    if (profileCycleAvailable()) {
      const [token] = crypto.getRandomValues(new Uint32Array(1));
      profileWriteLease = { transport, slot: profileIndex, token: token || 1, renewAt: -Infinity, active: true };
      await renewProfileWriteLease(profileWriteLease);
      state.profileWriteLease = profileWriteLease;
      transport.profileWriteGuard = (request) => {
        if (request[0] === 0x10 && request[1] === window.AE64GamepadProtocol.CMD.PROFILE_WRITE_LEASE) return;
        if (!profileWriteLease.active || profileWriteLease.error || performance.now() >= profileWriteLease.safeUntil ||
            transport !== state.transport || Number(state.profile.profileIndex) !== profileIndex) {
          throw new Error("⟦profiles.TheActiveProfileWriteReservationExpiredOrThe⟧");
        }
      };
      maintainProfileWriteLease(profileWriteLease);
    }
    if (safeModeMappingChanged) await prepareSafeModeKeymapWrites(mappingTokens, mappingCode, assertSafeModeOsBank);
    if (transfer) await applyProfileNativeRecords(transport, profileIndex, transfer);
    const performanceIds = [...state.dirty.performance],
      performanceNormalizations = [];
    for (let index = 0; index < performanceIds.length; index += 1) {
      const id = performanceIds[index],
        key = keys[id];
      document.querySelector("#progressDetail").textContent =
        `⟦profiles.PerformanceOf¦${index + 1}¦${performanceIds.length}¦${key.n}⟧`;
      if (transfer || profileWriteLease) await assertProfileTransferTarget(transport, profileIndex);
      const current =
        state.hardware.performance.get(id) ||
        (await state.transport.getPerformance(position(key)));
      const desired = {
        ...current,
        ...state.profile.performance[id],
        axis: current.axis,
        calibrate: current.calibrate,
        ...(state.switchAssignmentKeys.has(id)
          ? {}
          : {
              axisV2Id: current.axisV2Id,
              axisRangeMax: current.axisRangeMax,
              axisCoefficient: current.axisCoefficient,
            }),
      };
      if (state.switchAssignmentKeys.has(id)) verifyStagedSwitch(desired);
      await state.transport.setPerformance(position(key), desired);
      const verified = await state.transport.getPerformance(position(key)),
        comparison = performanceReadbackComparison(
          desired,
          verified,
          state.switchAssignmentKeys.has(id),
        );
      if (!comparison.valid)
        throw new Error(
          `⟦profiles.PerformanceVerificationFailedFor¦${key.n}¦${comparison.hard.join(", ")}⟧`,
        );
      if (comparison.normalized.length) {
        const warning = `${key.n}: ${comparison.normalized.join(", ")}`;
        performanceNormalizations.push(warning);
        log("Firmware normalized performance read-back", warning);
      }
      state.profile.performance[id] = verified;
      state.hardware.performance.set(id, verified);
    }
    if (performanceIds.length) await state.transport.saveParameters(SAVE_GROUP.PERFORMANCE);
    if (transport.nativeAutosave && performanceIds.length) await verifyNativePerformance(transport,profileIndex,performanceIds);
    // Write and verify the shared macro slot before publishing a layer mapping
    // that can invoke it. A failed sequence therefore cannot leave a host key
    // pointing at a partially written slot.
    if (state.dirty.macro) await applyMacroDraft(state.macroDraft);
    for (let index = 0; index < mappingTokens.length; index += 1) {
      const [layer, id] = mappingTokens[index].split(":").map(Number),
        key = keys[id],
        expected = state.profile.keycodes[layer][id];
      document.querySelector("#progressDetail").textContent =
        `⟦profiles.KeyMappingOf¦${index + 1}¦${mappingTokens.length}¦${key.n}⟧`;
      if (transfer || profileCycleAvailable()) await assertProfileTransferTarget(transport, profileIndex);
      if (safeModeMappingChanged && isSafeModeMapping(mappingTokens[index])) await assertSafeModeOsBank();
      await state.transport.setKeyCode(position(key), expected, layer);
      const verified = await state.transport.getKeyCode(position(key), layer);
      if (verified.keycode !== expected)
        throw new Error(`⟦profiles.MappingVerificationFailedFor¦${key.n}⟧`);
      state.hardware.keycodes.set(`${layer}:${id}`, expected);
    }
    if (mappingTokens.length) {
      if (transfer || profileCycleAvailable()) await assertProfileTransferTarget(transport, profileIndex);
      if (safeModeMappingChanged) await assertSafeModeOsBank();
      await state.transport.saveParameters(SAVE_GROUP.LAYOUT);
    }
    const advancedRemovalKeys = [...state.dirty.advancedRemovals]
      .map((id) => keys[Number(id)])
      .filter(Boolean);
    if (advancedRemovalKeys.length) {
      const tuningSnapshots = new Map();
      for (let index = 0; index < advancedRemovalKeys.length; index += 1) {
        const key = advancedRemovalKeys[index];
        document.querySelector("#progressDetail").textContent =
          `⟦profiles.RemovingAdvancedAssignmentOf¦${index + 1}¦${advancedRemovalKeys.length}¦${key.n}⟧`;
        tuningSnapshots.set(key.id,await state.transport.getPerformance(position(key)));
        if (transport.nativeAutosave) await assertProfileTransferTarget(transport, profileIndex);
        await state.transport.clearAdvancedKey(position(key));
        const verified = await state.transport.getAdvancedKey(position(key));
        if (Number(verified.mode) !== ADVANCED_MODE.NONE)
          throw new Error(`⟦profiles.AdvancedRemovalVerificationFailedFor¦${key.n}⟧`);
        state.hardware.advancedByKey.delete(key.id);
      }
      await state.transport.saveParameters(SAVE_GROUP.ADVANCED);
      for (const key of advancedRemovalKeys) {
        const expected = tuningSnapshots.get(key.id),
          current = await state.transport.getPerformance(position(key)),
          desired = {
            ...current,
            ...expected,
            axis: current.axis,
            calibrate: current.calibrate,
          };
        await state.transport.setPerformance(position(key), desired);
        const restored = await state.transport.getPerformance(position(key)),
          comparison = performanceReadbackComparison(desired, restored, true);
        if (!comparison.valid)
          throw new Error(
            `⟦profiles.AdvancedAssignmentWasRemovedButTuningCouldNot¦${key.n}¦${comparison.hard.join(", ")}⟧`,
          );
        if (comparison.normalized.length) {
          const warning = `${key.n}: ${comparison.normalized.join(", ")}`;
          performanceNormalizations.push(warning);
          log("Firmware normalized advanced-removal Hall read-back", warning);
        }
        state.profile.performance[key.id] = restored;
        state.hardware.performance.set(key.id, restored);
      }
      await state.transport.saveParameters(SAVE_GROUP.PERFORMANCE);
      const selectedAdvancedKey = keys.find((key) => {
        const address = position(key);
        return (
          Number(address.row) === Number(state.hardware.advanced?.row) &&
          Number(address.col) === Number(state.hardware.advanced?.col)
        );
      });
      if (selectedAdvancedKey && state.dirty.advancedRemovals.has(selectedAdvancedKey.id))
        state.hardware.advanced = null;
    }
    if (state.dirty.advanced) {
      const draft = state.stagedAdvancedDraft ?? state.advancedDraft;
      if (draft.feature === "SOCD3") await applyTriple(draft,transport,profileIndex);
      else if (draft.feature === "MPT") await applyMultipointDraft(draft, performanceNormalizations);
      else if (draft.feature === "DKS") await applyDynamicKeystrokeDraft(draft, performanceNormalizations);
      else if (["MT", "TGL", "END"].includes(draft.feature)) await applySimpleAdvancedDraft(draft, performanceNormalizations);
      else {
        const keyA = keys[draft.keyAId],
        keyB = keys[draft.keyBId],
        feature = draft.feature === "RS" ? "RS" : "SOCD",
        advancedMode = feature === "RS" ? ADVANCED_MODE.RS : ADVANCED_MODE.SOCD;
      if (!keyA || !keyB || keyA.id === keyB.id)
        throw new Error(`⟦profiles.RequiresTwoDifferentPhysicalKeys¦${feature}⟧`);
      document.querySelector("#progressDetail").textContent =
        `⟦profiles.CheckingAnd¦${feature}¦${keyA.n}¦${keyB.n}⟧`;
      const firstPosition = position(keyA),
        secondPosition = position(keyB),
        [currentA, currentB, tuningA, tuningB] = await Promise.all([
          state.transport.getAdvancedKey(firstPosition),
          state.transport.getAdvancedKey(secondPosition),
          state.transport.getPerformance(firstPosition),
          state.transport.getPerformance(secondPosition),
        ]),
        pairedWith = (record, target) =>
          Number(record.pairedRow) === Number(target.row) &&
          Number(record.pairedCol) === Number(target.col),
        compatible = (record, target) =>
          Number(record.mode) === ADVANCED_MODE.NONE ||
          (Number(record.mode) === advancedMode && pairedWith(record, target));
      if (!compatible(currentA, secondPosition))
        throw new Error(`⟦profiles.AlreadyHasAnotherAdvancedAssignmentClearItBefore¦${keyA.n}¦${feature}⟧`);
      if (!compatible(currentB, firstPosition))
        throw new Error(`⟦profiles.AlreadyHasAnotherAdvancedAssignmentClearItBefore¦${keyB.n}¦${feature}⟧`);
      const keycodes = Array.isArray(draft.keycodes)
          ? draft.keycodes
          : [displayedKeycode(keyA, 0), displayedKeycode(keyB, 0)],
        socdMode = Number(draft.socdMode),
        delay = Math.round(clamp(draft.delay, 0, 50));
      if (feature === "RS")
        await state.transport.setRappySnappyPair({ first: firstPosition, second: secondPosition, keycodes, delay });
      else
        await state.transport.setSocdPair({ first: firstPosition, second: secondPosition, keycodes, delay, mode: socdMode });
      await state.transport.saveParameters(SAVE_GROUP.ADVANCED);
      const [verifiedA, verifiedB] = await Promise.all([
          state.transport.getAdvancedKey(firstPosition),
          state.transport.getAdvancedKey(secondPosition),
        ]),
        pairModes = SOCD_PAIR_MODES[socdMode],
        verified =
          verifiedA.mode === advancedMode &&
          verifiedB.mode === advancedMode &&
          pairedWith(verifiedA, secondPosition) &&
          pairedWith(verifiedB, firstPosition) &&
          (feature === "RS" || (verifiedA.socdMode === pairModes[0] && verifiedB.socdMode === pairModes[1])) &&
          verifiedA.delay === delay &&
          verifiedB.delay === delay &&
          verifiedA.keycodes[0] === keycodes[0] &&
          verifiedA.keycodes[1] === keycodes[1] &&
          verifiedB.keycodes[0] === keycodes[1] &&
          verifiedB.keycodes[1] === keycodes[0];
      if (!verified) throw new Error(`⟦mt-end-toggle.ReadBackVerificationFailed¦${feature}⟧`);
      state.hardware.advanced = verifiedA;
      state.hardware.advancedByKey.set(keyA.id, verifiedA);
      state.hardware.advancedByKey.set(keyB.id, verifiedB);
      state.advancedDraft = { ...draft, feature, delay, socdMode, keycodes: [...keycodes] };
      document.querySelector("#progressDetail").textContent =
        `⟦profiles.RestoringHallTuningForAnd¦${feature}¦${keyA.n}¦${keyB.n}⟧`;
      for (const key of [keyA, keyB]) {
        const expected = key.id === keyA.id ? tuningA : tuningB,
          current = await state.transport.getPerformance(position(key)),
          desired = {
            ...current,
            ...expected,
            axis: current.axis,
            calibrate: current.calibrate,
          };
        await state.transport.setPerformance(position(key), desired);
        const restored = await state.transport.getPerformance(position(key)),
          comparison = performanceReadbackComparison(desired, restored, true);
        if (!comparison.valid)
          throw new Error(
            `⟦profiles.PreservedThePairButCouldNotRestoreTuning¦${feature}¦${key.n}¦${comparison.hard.join(", ")}⟧`,
          );
        if (comparison.normalized.length) {
          const warning = `${key.n}: ${comparison.normalized.join(", ")}`;
          performanceNormalizations.push(warning);
          log(`Firmware normalized ${feature} Hall read-back`, warning);
        }
        state.profile.performance[key.id] = restored;
        state.hardware.performance.set(key.id, restored);
      }
      await state.transport.saveParameters(SAVE_GROUP.PERFORMANCE);
      }
    }
    if (transfer) await assertProfileTransferTarget(transport, profileIndex);
    if (state.dirty.lightingBase || state.dirty.lightingPalette) {
      if (state.dirty.lightingBase) {
        await state.transport.setLightingBase(state.profile.lighting.base, 0);
        const verified = await state.transport.getLightingBase(0);
        if (!verifyLightingBase(state.profile.lighting.base, verified)) {
          const expectedMode = Number(state.profile.lighting.base.mode),
            reported = lightingModeCount(0, AE64_MAIN_MODE_COUNT);
          if (
            expectedMode >= reported &&
            Number(verified.mode) !== expectedMode
          )
            throw new Error(
              `⟦profiles.FirmwareRejectedExperimentalLItReadBackL¦${expectedMode + 1}¦${Number(verified.mode) + 1}⟧`,
            );
          throw new Error("⟦profiles.MainLightingReadBackVerificationFailed⟧");
        }
        state.profile.lighting.base = {
          ...state.profile.lighting.base,
          ...verified,
        };
      }
      if (state.dirty.lightingPalette)
        await writeProfilePalette(transport, 0, state.profile.lighting.palette, transfer);
      await state.transport.saveParameters(SAVE_GROUP.LIGHTING);
      await rememberAppliedPalette(transport, 0, state.profile.lighting, state.original.lighting, state.dirty.lightingPalette);
    }
    if (state.dirty.customLighting.size || transfer?.mainRgb || transfer?.sharedMain) {
      const profile = Number(state.profile.profileIndex),
        client = expectsProfileMainRgb() ? requireProfileMainRgb() : null,
        scoped = client ? await client.read(profile, 0) : null,
        restored = transfer?.mainRgb || transfer?.sharedMain,
        matrix = restored?.slice() || scoped?.matrix || (state.hardware.customMatrix || await readMainRgbMatrix(transport)).slice();
      const cells = new Set(restored ? restored.map((_, index) => index) : []);
      for (const id of state.dirty.customLighting) {
        const key = keys[id],
          matrixIndexes = lightingMatrixIndexes(key),
          color = hexToRgb(state.profile.lighting.perKey[id]);
        if (!matrixIndexes.length)
          throw new Error(`⟦profiles.CustomLightingMatrixPositionIsUnavailableFor¦${key.n}⟧`);
        if (scoped && matrixIndexes.some((index) => index % MATRIX_COLS >= scoped.cols))
          throw new Error(`⟦profiles.ThisFirmwareHasNoMainRgbCellFor¦${key.n}⟧`);
        color.custom = Boolean(state.profile.lighting.customEnabled[id]);
        matrixIndexes.forEach((matrixIndex) => {
          cells.add(matrixIndex);
          matrix[matrixIndex] = { ...color };
        });
      }
      if (scoped) {
        const result = await client.write(profile, 0, { matrix, enabled: true, revision: scoped.revision });
        state.hardware.customMatrix = result.matrix;
      } else {
        await transport.writeCustomLighting(matrix, MATRIX_ROWS, MATRIX_COLS, 0);
        await transport.saveParameters(SAVE_GROUP.LIGHTING);
        await verifyLightingOverrides(transport, 0, cells, matrix);
        state.hardware.customMatrix = matrix;
      }
      rememberAppliedColors([...cells].filter((cell) => matrix[cell].custom).map((cell) => rgbToHex(matrix[cell])));
    }
    if (transfer) await assertProfileTransferTarget(transport, profileIndex);
    if (state.dirty.decorativeBase || state.dirty.decorativePalette) {
      const decorative = state.profile.lighting.decorative;
      if (state.dirty.decorativeBase) {
        await state.transport.setLightingBase(decorative.base, 1);
        const verified = await state.transport.getLightingBase(1);
        if (!verifyLightingBase(decorative.base, verified))
          throw new Error("⟦profiles.Decorative1BaseReadBackVerificationFailed⟧");
        decorative.base = { ...decorative.base, ...verified };
      }
      if (state.dirty.decorativePalette)
        await writeProfilePalette(transport, 1, decorative.palette, transfer);
      await state.transport.saveParameters(SAVE_GROUP.LIGHTING);
      await rememberAppliedPalette(transport, 1, decorative, state.original.lighting.decorative, state.dirty.decorativePalette);
    }
    if (state.dirty.decorativeLighting.size) {
      const decorative = state.profile.lighting.decorative;
      if (!state.hardware.decorativeMatrix)
        state.hardware.decorativeMatrix =
          await state.transport.readCustomLighting(
            DECORATIVE_ROWS,
            DECORATIVE_COLS,
            1,
          );
      const matrix = state.hardware.decorativeMatrix.slice();
      for (const index of state.dirty.decorativeLighting) {
        const color = hexToRgb(decorative.perLed[index]);
        color.custom = Boolean(decorative.customEnabled[index]);
        matrix[index] = color;
      }
      await state.transport.writeCustomLighting(
        matrix,
        DECORATIVE_ROWS,
        DECORATIVE_COLS,
        1,
      );
      await state.transport.saveParameters(SAVE_GROUP.LIGHTING);
      await verifyLightingOverrides(transport, 1, state.dirty.decorativeLighting, matrix);
      state.hardware.decorativeMatrix = matrix;
      rememberAppliedColors([...state.dirty.decorativeLighting].filter((index) => matrix[index].custom).map((index) => rgbToHex(matrix[index])));
    }
    const settingsToWrite = [...state.dirty.settings],
      pollingRateChanged = settingsToWrite.includes("reportRate"),
      previousRate = state.original?.settings.reportRate,
      requestedRate = Number(state.profile.settings.reportRate);
    for (const field of settingsToWrite.filter((field) => field !== "reportRate")) {
      const commands = {
        systemMode: ["setSystemMode", "getSystemMode", Number],
        sleepTime: ["setLightingSleepTime", "getLightingSleepTime", Number],
        shake: ["setShakeOptimization", "getShakeOptimization", Boolean],
      }[field];
      if (!commands) continue;
      const [write, read, normalize] = commands, value = normalize(state.profile.settings[field]);
      await transport[write](value);
      if (normalize(await transport[read]()) !== value)
        throw new Error(`⟦profiles.DidNotMatchTheKeyboardSReadBack¦${field}⟧`);
    }
    if (settingsToWrite.includes("systemMode") && powerOnSafeModeAvailable()) await readSelectedOsKeymap();
    // The controller restarts its HID interface immediately after this write.
    // Keep it last, then close our old session instead of issuing any stale
    // commands while the keyboard re-enumerates.
    let restartIdentity;
    if (pollingRateChanged) {
      restartIdentity = window.AE64Firmware.decodeInfo(await transport.raw([1, 2]));
      window.AE64Firmware.checkIdentity(restartIdentity, 0);
    }
    if (nativeWriter || profileWriteLease) await assertProfileTransferTarget(transport, profileIndex);
    state.original = clone(state.profile);
    if (pollingRateChanged) state.original.settings.reportRate = previousRate;
    clearDirty();
    if (pollingRateChanged) state.dirty.settings.add("reportRate");
    driverStorage.setItem(STORAGE_KEY, JSON.stringify(state.profile));
    if (!automatic && typeof nsLedPending === "function" && nsLedPending()) await applyNsLed(transport, profileIndex);
    const pendingLayers = typeof pendingFnLighting === "function" ? pendingFnLighting() : [];
    if (pendingLayers.length) await applyFnLighting(transport, profileIndex, pendingLayers);
    if (typeof pendingGamepad !== "undefined" && pendingGamepad && (!automatic || pendingGamepad.auto))
      await applyGamepadChange(transport, profileIndex);
    if (transfer) {
      await assertProfileTransferTarget(transport, profileIndex);
      if (transfer.name) {
        await transport.setConfigName(profileIndex, transfer.name);
        const verified = await transport.getConfigName(profileIndex);
        if (verified !== transfer.name) throw new Error("⟦profiles.TheImportedProfileNameCouldNotBeVerified⟧");
        state.hardware.configNames[profileIndex] = verified;
      }
      state.profileTransfer = null;
    }
    if (pollingRateChanged) {
      await transport.setReportRate(requestedRate);
      state.dirty.settings.delete("reportRate");
      if (state.transport === transport) state.transport = null;
      await transport.close().catch((error) =>
        log("Polling-rate session close failed", error.message),
      );
      log("Polling rate changed; reconnect required");
      const reconnected = await reconnectAfterPollingRateChange(restartIdentity, transport.device, requestedRate);
      if (!reconnected) throw new Error("⟦profiles.TheRequestedPollingRateCouldNotBeVerified⟧");
      return true;
    }
    log("Staged changes applied and verified");
    const normalizationNote = performanceNormalizations.length
      ? ` ⟦profiles.FirmwareNormalizedKey¦${performanceNormalizations.length}¦${performanceNormalizations.length === 1 ? "" : "⟦grammar.pluralSuffix⟧"}¦${performanceNormalizations.slice(0, 2).join("; ")}¦${performanceNormalizations.length > 2 ? `⟦profiles.More2¦${performanceNormalizations.length - 2}⟧` : ""}⟧`
      : "";
    showToast(
      `${transport.nativeAutosave ? "⟦profiles.SettingsReadBackTheKeyboardSavesAutomatically⟧" : automatic ? "⟦profiles.AutoApplyWroteAndVerifiedTheCompletedEdit⟧" : "⟦profiles.ChangesWrittenCommittedAndVerifiedOnTheAe64⟧"}${normalizationNote}`,
    );
    return true;
  } catch (error) {
    log("Apply failed", error.message);
    if (automatic) {
      state.autoApply = false;
      driverStorage.setItem(AUTO_APPLY_KEY, "false");
    }
    showToast(
      `${automatic ? "⟦profiles.AutoApplyWasDisabled⟧" : "⟦profiles.ApplyStopped⟧"}: ${error.message}`,
      true,
    );
    return false;
  } finally {
    if (nativeWriter) delete nativeWriter.nativeWriteSlot;
    if (profileWriteLease) {
      state.profileWriteLease = null;
      profileWriteLease.active = false;
      clearTimeout(profileWriteLease.timer);
      await profileWriteLease.pending?.catch(() => {});
      profileWriteLease.transport.profileWriteGuard = null;
      if (profileWriteLease.transport.connected) {
        try {
          const { transport, slot, token } = profileWriteLease;
          await window.AE64GamepadProtocol.updateProfileWriteLease(transport, slot, token, false);
        } catch (error) { log("Profile write lease release", error.message); }
      }
    }
    state.writeInFlight = false;
    hideProgress();
    if (connected()) startProfilePolling();
    render();
  }
}

function revertChanges() {
  if (toolOperationBusy()) return;
  clearTimeout(state.timers.autoApply);
  state.timers.autoApply = null;
  state.profileTransfer = null;
  state.profile = clone(state.original);
  state.advancedDraft = defaultSocdDraft();
  state.macroDraft = null;
  if (Number(state.hardware.advanced?.mode) === ADVANCED_MODE.MPT) {
    const record = state.hardware.advanced,
      host = keys.find((key) => { const address = position(key); return address.row === record.row && address.col === record.col; });
    if (host) state.advancedDraft = multipointDraftFromRecord(host, record);
  } else if ([ADVANCED_MODE.MT, ADVANCED_MODE.TGL, ADVANCED_MODE.END].includes(Number(state.hardware.advanced?.mode))) {
    const record = state.hardware.advanced,
      host = keys.find((key) => { const address = position(key); return address.row === record.row && address.col === record.col; });
    if (host) state.advancedDraft = simpleAdvancedDraftFromRecord(host, record);
  } else if ([ADVANCED_MODE.SOCD, ADVANCED_MODE.RS].includes(Number(state.hardware.advanced?.mode))) {
    const record = state.hardware.advanced,
      first = keys.find((key) => {
        const address = position(key);
        return address.row === record.row && address.col === record.col;
      }),
      second = keys.find((key) => {
        const address = position(key);
        return address.row === record.pairedRow && address.col === record.pairedCol;
      });
    if (first && second)
      state.advancedDraft = {
        feature: record.mode === ADVANCED_MODE.RS ? "RS" : "SOCD",
        keyAId: first.id,
        keyBId: second.id,
        delay: record.delay,
        socdMode: record.mode === ADVANCED_MODE.SOCD ? record.socdMode : SOCD_MODE.LAST_OVERRIDE,
        keycodes: [...record.keycodes],
      };
  }
  clearDirty();
  if (typeof revertNsLed === "function") revertNsLed();
  const refreshFn = typeof revertFnLighting === "function" && revertFnLighting();
  if (typeof revertGamepadChange === "function") revertGamepadChange();
  render();
  if (refreshFn && connected()) readLightingProfiles({ force: true });
  showToast("⟦profiles.StagedChangesReverted⟧");
}
async function reloadProfileFromDevice(index) {
  const transport = state.transport;
  state.profileNeedsReload = true;
  state.profile.profileIndex = index;
  state.hardware.advanced = null;
  state.hardware.advancedByKey.clear();
  state.advancedDraft = defaultSocdDraft();
  state.hardware.macros?.clear();
  state.hardware.macroSpace = null;
  state.macroDraft = null;
  state.hardware.keycodes.clear();
  state.hardware.performance.clear();
  state.switchAssignmentsStatus = "idle";
  state.switchAssignmentsError = "";
  keys.forEach((key) => { state.profile.lighting.customEnabled[key.id] = false; });
  state.profile.lighting.decorative.customEnabled.fill(false);
  Object.assign(state.hardware, {
    customMatrix: null, decorativeMatrix: null, liveMatrix: null, liveStrip: null,
  });
  if (await readKeymapLayer(state.profile.layer) !== keys.length)
    throw new Error("⟦profiles.TheFullKeymapCouldNotBeReadRetrying⟧");
  await optional("⟦device.FnLayerTarget⟧", readFnLayerTarget);
  await readSelectedKey();
  await optional("⟦device.CalibrationStatus⟧", () => readAllPerformanceRecords({ renderDuringLoad: false }), 0);
  await optional("⟦device.AdvancedKeyAssignments⟧", () => readAllAdvancedRecords({ renderDuringLoad: false }), 0);
  if (typeof readLightingProfiles === "function") await readLightingProfiles({ force: true, renderAfter: false });
  if (state.hardware.info?.nsLed) await loadNsLed();
  if (transport !== state.transport || await transport.getCurrentConfig() !== index || transport !== state.transport)
    throw new Error("⟦profiles.TheOnboardProfileChangedWhileItWasBeing⟧");
  state.original = clone(state.profile);
  state.profileNeedsReload = false;
  clearDirty();
  maybeShowCalibrationRecommendation();
}
async function switchProfile(index) {
  if (toolOperationBusy()) return;
  if (state.calibrationActive || state.calibrationBusy) await stopCalibration(true);
  if (pendingChangeCount()) {
    showToast("⟦profiles.ApplyOrRevertChangesBeforeSwitchingProfiles⟧", true);
    renderToolbar();
    return;
  }
  if (connected()) {
    if (toolOperationBusy()) return;
    state.profileSyncInFlight = true;
    stopPolling();
    stopProfilePolling();
    renderStatus();
    showProgress("⟦profiles.SwitchingProfile⟧", `⟦profiles.LoadingProfile¦${index + 1}⟧`);
    try {
      const transport = state.transport;
      await transport.switchConfig(index);
      const activeIndex = await transport.getCurrentConfig();
      if (transport !== state.transport) throw new Error("⟦profiles.TheKeyboardDisconnectedWhileSwitchingProfiles⟧");
      if (!state.hardware.configIndexes.includes(activeIndex)) throw new Error("⟦profiles.TheKeyboardReportedAnInvalidProfile⟧");
      if (activeIndex !== Number(state.profile.profileIndex) || state.profileNeedsReload) await reloadProfileFromDevice(activeIndex);
      if (activeIndex !== index) throw new Error(`⟦profiles.TheKeyboardStayedOnProfile¦${activeIndex + 1}⟧`);
      log("Profile switched", index);
      showToast(
        `⟦profiles.ProfileLoadedLiveRgbReadbackHasRestarted¦${index + 1}⟧`,
      );
    } catch (error) {
      showToast(error.message, true);
    } finally {
      state.profileSyncInFlight = false;
      hideProgress();
      render();
      startProfilePolling();
    }
  } else {
    state.profile.profileIndex = index;
    state.original = clone(state.profile);
    render();
  }
}
async function renameProfile(name) {
  name = String(name || "").trim();
  if (!name) {
    showToast("⟦profiles.ProfileNameCannotBeEmpty⟧", true);
    return false;
  }
  if (!connected()) {
    showToast("⟦profiles.ConnectToRenameAnOnboardProfile⟧", true);
    return false;
  }
  try {
    await state.transport.setConfigName(state.profile.profileIndex, name);
    const verified = await state.transport.getConfigName(
      state.profile.profileIndex,
    );
    state.hardware.configNames[state.profile.profileIndex] = verified;
    render();
    showToast(`⟦profiles.ProfileRenamedTo¦${localeLiteral(verified)}⟧`);
    return true;
  } catch (error) {
    showToast(error.message, true);
    return false;
  }
}
async function saveProfileName() {
  return renameProfile(document.querySelector("#profileName").value);
}
function openProfileRename() {
  if (!connected())
    return showToast("⟦profiles.ConnectToRenameAnOnboardProfile⟧", true);
  const input = document.querySelector("#quickProfileName");
  input.value =
    state.hardware.configNames[state.profile.profileIndex] ||
    `Profile ${state.profile.profileIndex + 1}`;
  openDialog(document.querySelector("#profileRenameDialog"));
  input.focus();
}

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
function downloadJson(filename, value) {
  downloadBlob(filename, new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }));
}
function exportProfile() {
  if (connected() && typeof chooseExportScope === "function") return chooseExportScope();
  downloadJson("ae64-pro-profile.json", {
    format: "ae64-control-profile",
    version: 1,
    device: { vendorId: "1CA6", productId: "300A" },
    exportedAt: new Date().toISOString(),
    profile: state.profile,
  });
  showToast("⟦profiles.ProfileExported⟧");
}
function exportLog() {
  downloadJson("ae64-pro-session-log.json", {
    device: state.hardware.info,
    logs: state.hardware.logs,
  });
  showToast("⟦profiles.SessionLogExported⟧");
}
async function importProfile(file) {
  if (toolOperationBusy()) return;
  const transport = state.transport, profile = state.profile.profileIndex;
  try {
    const data = typeof readProfileFile === "function" ? await readProfileFile(file, { allowFull: true }) : JSON.parse(await file.text());
    if (toolOperationBusy() || transport !== state.transport || profile !== state.profile.profileIndex) return;
    if (data?.format === "ae64-profile-backup") return reviewFirmwareBackup(file, data);
    if (data?.format === "ae64-fn-rgb") {
      stageFnLightingBackup(data, data.layer);
      showToast(`⟦profiles.FnColorsStagedForTheActiveProfile¦${data.layer}⟧`);
      return;
    }
    if (data?.schema === "ae64-gamepad") {
      await importGamepadBackup(data);
      return;
    }
    if (data?.format === "ae64-control-profile" && data.version !== 1) {
      if (typeof importProfileBundle !== "function") throw new Error("⟦profiles.ThisProfileVersionNeedsTheNewerDriver⟧");
      await importProfileBundle(data);
      return;
    }
    if (pendingChangeCount()) throw new Error("⟦profiles.ApplyOrRevertChangesBeforeImportingAnotherProfile⟧");
    const imported = data.profile || data;
    if (!imported.performance || !imported.keycodes || !imported.lighting)
      throw new Error("⟦profiles.NotAnAe64ControlProfile⟧");
    const safeModeError = powerOnSafeModeKeymapError(imported.keycodes);
    if (safeModeError) throw new Error(safeModeError);
    if (!keymapCodeSupported(POWER_ON_SAFE_MODE_KEYCODE) && Object.values(imported.keycodes).some((mappings) =>
      Object.values(mappings).some((code) => Number(code) === POWER_ON_SAFE_MODE_KEYCODE)))
      throw new Error("⟦profiles.PowerOnSafeModeRequiresCompatibleAe64Pro⟧");
    const base = defaultProfile();
    state.profile = {
      ...base,
      ...imported,
      profileIndex: profile,
      schema: base.schema,
      settings: state.profile.settings,
      performance: { ...base.performance, ...imported.performance },
      keycodes: Object.fromEntries(
        Array.from({ length: 4 }, (_, i) => [
          i,
          { ...base.keycodes[i], ...imported.keycodes?.[i] },
        ]),
      ),
      combinationBases: {
        ...base.combinationBases,
        ...imported.combinationBases,
      },
      lighting: {
        ...base.lighting,
        ...imported.lighting,
        base: { ...base.lighting.base, ...imported.lighting.base },
        perKey: { ...base.lighting.perKey, ...imported.lighting.perKey },
        customEnabled: {
          ...base.lighting.customEnabled,
          ...imported.lighting.customEnabled,
        },
        decorative: mergeDecorative(
          base.lighting.decorative,
          imported.lighting.decorative,
        ),
      },
    };
    keys.forEach((key) => {
      state.dirty.performance.add(key.id);
      state.dirty.customLighting.add(key.id);
      for (let layer = 0; layer < 4; layer += 1)
        state.dirty.mapping.add(`${layer}:${key.id}`);
    });
    stageFnReleaseMappings();
    for (let index = 0; index < DECORATIVE_COLS; index += 1)
      state.dirty.decorativeLighting.add(index);
    state.dirty.lightingBase = true;
    state.dirty.lightingPalette = true;
    state.dirty.decorativeBase = true;
    state.dirty.decorativePalette = true;
    render();
    showToast(
      state.autoApply
        ? "⟦profiles.ProfileImportedAutoApplyWillSaveItWhen⟧"
        : "⟦profiles.ProfileImportedAndStagedReviewBeforeApplying⟧",
    );
  } catch (error) {
    showToast(`⟦profiles.ImportFailed¦${error.message}⟧`, true);
  }
}
