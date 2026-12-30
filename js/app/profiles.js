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
  if (automatic) return automaticBlocked() ? 0 : dirtyCount() + fn + Number(automaticGamepadReady()) - Number(state.dirty.settings.has("reportRate"));
  const gamepad = typeof pendingGamepad !== "undefined" && pendingGamepad && (!writable || canApplyGamepadChange());
  const local = !writable && typeof saveUI !== "undefined" && (saveUI.parked || saveUI.detached?.led || saveUI.detached?.fn.length);
  const count = dirtyCount() + Number(typeof nsLedPending === "function" && nsLedPending()) + fn + Number(Boolean(gamepad));
  return count || Number(Boolean(state.profileTransfer || local));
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
  if (!pendingChangeCount() || typeof openChangeReview !== "function") return;
  if (saveUI.parked || saveUI.issue?.uncertain) return;
  openChangeReview();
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
  if (saveUI.parked || (saveUI.issue?.uncertain && !restoringProfile)) return false;
  const batch = beginSaveBatch(automatic), work = batch.work;
  Object.assign(saveUI, {undo:null, progress:"", background:automatic, saved:false});
  state.writeInFlight = true;
  renderStatus();
  stopPolling();
  stopProfilePolling();
  if (!automatic) showProgress(
    "⟦profiles.ApplyingStagedChanges⟧",
    "⟦profiles.ReadingExistingRecordsAndPreservingFirmwareOwnedFields⟧",
  );
  let profileWriteLease = null, nativeWriter;
  try {
    for (const id of work.switchAssignmentKeys) verifyStagedSwitch(work.profile.performance[id]);
    const transport = state.transport, profileIndex = Number(work.profile.profileIndex), transfer = state.profileTransfer;
    const mappingCode = (token) => {
      const [layer, id] = token.split(":").map(Number);
      return work.profile.keycodes[layer][id];
    };
    const mappingTokens = [...work.dirty.mapping];
    const unsupported = mappingTokens.find((token) => !keymapCodeSupported(mappingCode(token)));
    if (unsupported) throw new Error(`⟦profiles.RequiresCompatibleAe64ProFirmwareRemoveTheStaged¦${keycodeLabel(mappingCode(unsupported))}⟧`);
    const isSafeModeMapping = (token) => Number(mappingCode(token)) === POWER_ON_SAFE_MODE_KEYCODE ||
      state.hardware.keycodes.get(token) === POWER_ON_SAFE_MODE_KEYCODE;
    const safeModeMappingChanged = powerOnSafeModeAvailable() && mappingTokens.some(isSafeModeMapping);
    const assertSafeModeOsBank = async () => {
      if (Number(await transport.getSystemMode()) !== Number(work.profile.settings.systemMode))
        throw new Error("⟦profiles.TheKeyboardOsLayoutChangedReconnectBeforeApplying⟧");
    };
    if (transfer && (transfer.transport !== transport || transfer.slot !== profileIndex))
      throw new Error("⟦profiles.TheImportedSettingsBelongToADifferentKeyboard⟧");
    if (transfer && typeof pendingGamepad !== "undefined" && pendingGamepad && !canApplyGamepadChange())
      throw new Error("⟦profiles.TheKeyboardSGamepadSettingsMustBeRead⟧");
    if (work.dirty.customLighting.size && expectsProfileMainRgb()) requireProfileMainRgb();
    if (await transport.getCurrentConfig() !== profileIndex || transport !== state.transport)
      throw new Error("⟦profiles.TheOnboardProfileChangedReturnToTheStaged⟧");
    if (transport.nativeAutosave) { nativeWriter=transport; transport.nativeWriteSlot=profileIndex; }
    if ((mappingTokens.length || automatic || saveUI.issue || saveUI.restored) && typeof transport.getSystemMode === "function" &&
        Number(await transport.getSystemMode()) !== Number(state.original.settings.systemMode))
      throw new Error("⟦profiles.TheKeyboardOsLayoutChangedReconnectBeforeApplying⟧");
    if (!automatic && typeof guardTripleEdits==="function") await guardTripleEdits(transport,profileIndex);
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
    if (transfer) {
      batch.start("⟦import⟧");
      await applyProfileNativeRecords(transport, profileIndex, transfer);
    }
    const performanceIds = [...work.dirty.performance],
      performanceNormalizations = [];
    if (performanceIds.length) batch.start("⟦performance⟧");
    for (let index = 0; index < performanceIds.length; index += 1) {
      const id = performanceIds[index],
        key = keys[id];
      document.querySelector("#progressDetail").textContent =
        `⟦profiles.PerformanceOf¦${index + 1}¦${performanceIds.length}¦${key.n}⟧`;
      if (transfer || profileWriteLease) await assertProfileTransferTarget(transport, profileIndex);
      const current =
        state.hardware.performance.get(id) ||
        (await transport.getPerformance(position(key)));
      const desired = {
        ...current,
        ...work.profile.performance[id],
        axis: current.axis,
        calibrate: current.calibrate,
        ...(work.switchAssignmentKeys.has(id)
          ? {}
          : {
              axisV2Id: current.axisV2Id,
              axisRangeMax: current.axisRangeMax,
              axisCoefficient: current.axisCoefficient,
            }),
      };
      if (work.switchAssignmentKeys.has(id)) verifyStagedSwitch(desired);
      if (automatic) (batch.sent.performance ??= {})[id] = desired;
      await transport.setPerformance(position(key), desired);
      const verified = await transport.getPerformance(position(key)),
        comparison = performanceReadbackComparison(
          desired,
          verified,
          work.switchAssignmentKeys.has(id),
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
      work.profile.performance[id] = verified;
      state.hardware.performance.set(id, clone(verified));
    }
    if (performanceIds.length) await transport.saveParameters(SAVE_GROUP.PERFORMANCE);
    if (transport.nativeAutosave && performanceIds.length) await verifyNativePerformance(transport,profileIndex,performanceIds);
    if (performanceIds.length) batch.performance(performanceIds);
    // Write and verify the shared macro slot before publishing a layer mapping
    // that can invoke it. A failed sequence therefore cannot leave a host key
    // pointing at a partially written slot.
    if (work.dirty.macro) {
      batch.start("⟦onboardMacroLibrary⟧");
      await applyMacroDraft(state.macroDraft);
      work.dirty.macro = false;
      batch.done();
    }
    if (mappingTokens.length) batch.start("⟦keymap⟧");
    for (let index = 0; index < mappingTokens.length; index += 1) {
      const [layer, id] = mappingTokens[index].split(":").map(Number),
        key = keys[id],
        expected = work.profile.keycodes[layer][id];
      document.querySelector("#progressDetail").textContent =
        `⟦profiles.KeyMappingOf¦${index + 1}¦${mappingTokens.length}¦${key.n}⟧`;
      if (transfer || profileCycleAvailable()) await assertProfileTransferTarget(transport, profileIndex);
      if (safeModeMappingChanged && isSafeModeMapping(mappingTokens[index])) await assertSafeModeOsBank();
      await transport.setKeyCode(position(key), expected, layer);
      const verified = await transport.getKeyCode(position(key), layer);
      if (verified.keycode !== expected)
        throw new Error(`⟦profiles.MappingVerificationFailedFor¦${key.n}⟧`);
      state.hardware.keycodes.set(`${layer}:${id}`, expected);
    }
    if (mappingTokens.length) {
      if (transfer || profileCycleAvailable()) await assertProfileTransferTarget(transport, profileIndex);
      if (safeModeMappingChanged) await assertSafeModeOsBank();
      await transport.saveParameters(SAVE_GROUP.LAYOUT);
      batch.mapping(mappingTokens);
    }
    const advancedRemovalKeys = [...work.dirty.advancedRemovals]
      .map((id) => keys[Number(id)])
      .filter(Boolean);
    if (advancedRemovalKeys.length) {
      batch.start("⟦featureLab⟧");
      const tuningSnapshots = new Map();
      for (let index = 0; index < advancedRemovalKeys.length; index += 1) {
        const key = advancedRemovalKeys[index];
        document.querySelector("#progressDetail").textContent =
          `⟦profiles.RemovingAdvancedAssignmentOf¦${index + 1}¦${advancedRemovalKeys.length}¦${key.n}⟧`;
        tuningSnapshots.set(key.id,await transport.getPerformance(position(key)));
        if (transport.nativeAutosave) await assertProfileTransferTarget(transport, profileIndex);
        await transport.clearAdvancedKey(position(key));
        const verified = await transport.getAdvancedKey(position(key));
        if (Number(verified.mode) !== ADVANCED_MODE.NONE)
          throw new Error(`⟦profiles.AdvancedRemovalVerificationFailedFor¦${key.n}⟧`);
        state.hardware.advancedByKey.delete(key.id);
      }
      await transport.saveParameters(SAVE_GROUP.ADVANCED);
      for (const key of advancedRemovalKeys) {
        const expected = tuningSnapshots.get(key.id),
          current = await transport.getPerformance(position(key)),
          desired = {
            ...current,
            ...expected,
            axis: current.axis,
            calibrate: current.calibrate,
          };
        await transport.setPerformance(position(key), desired);
        const restored = await transport.getPerformance(position(key)),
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
        work.profile.performance[key.id] = restored;
        state.hardware.performance.set(key.id, clone(restored));
      }
      await transport.saveParameters(SAVE_GROUP.PERFORMANCE);
      const selectedAdvancedKey = keys.find((key) => {
        const address = position(key);
        return (
          Number(address.row) === Number(state.hardware.advanced?.row) &&
          Number(address.col) === Number(state.hardware.advanced?.col)
        );
      });
      if (selectedAdvancedKey && work.dirty.advancedRemovals.has(selectedAdvancedKey.id))
        state.hardware.advanced = null;
    }
    if (advancedRemovalKeys.length) {
      work.dirty.advancedRemovals.clear();
      batch.done();
    }
    if (work.dirty.advanced) {
      batch.start("⟦featureLab⟧");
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
        await transport.setRappySnappyPair({ first: firstPosition, second: secondPosition, keycodes, delay });
      else
        await transport.setSocdPair({ first: firstPosition, second: secondPosition, keycodes, delay, mode: socdMode });
      await transport.saveParameters(SAVE_GROUP.ADVANCED);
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
          current = await transport.getPerformance(position(key)),
          desired = {
            ...current,
            ...expected,
            axis: current.axis,
            calibrate: current.calibrate,
          };
        await transport.setPerformance(position(key), desired);
        const restored = await transport.getPerformance(position(key)),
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
        work.profile.performance[key.id] = restored;
        state.hardware.performance.set(key.id, clone(restored));
      }
      await transport.saveParameters(SAVE_GROUP.PERFORMANCE);
      }
    }
    if (transfer) await assertProfileTransferTarget(transport, profileIndex);
    if (work.dirty.advanced) { clearStagedAdvanced(); batch.done(); }
    if (work.dirty.lightingBase || work.dirty.lightingPalette) {
      batch.start("⟦lighting⟧");
      if (work.dirty.lightingBase) {
        if (automatic) batch.sent.lightingBase = work.profile.lighting.base;
        await transport.setLightingBase(work.profile.lighting.base, 0);
        const verified = await transport.getLightingBase(0);
        if (!verifyLightingBase(work.profile.lighting.base, verified)) {
          const expectedMode = Number(work.profile.lighting.base.mode),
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
        work.profile.lighting.base = {
          ...work.profile.lighting.base,
          ...verified,
        };
      }
      if (work.dirty.lightingPalette) {
        if (automatic) batch.sent.lightingPalette = clone(work.profile.lighting.palette);
        await writeProfilePalette(transport, 0, work.profile.lighting.palette, transfer);
      }
      await transport.saveParameters(SAVE_GROUP.LIGHTING);
      await rememberAppliedPalette(transport, 0, work.profile.lighting, state.original.lighting, work.dirty.lightingPalette);
      batch.lighting(false, false);
    }
    if (work.dirty.customLighting.size || transfer?.mainRgb || transfer?.sharedMain) {
      batch.start("⟦lightingPerKey⟧");
      const profile = Number(work.profile.profileIndex),
        client = expectsProfileMainRgb() ? requireProfileMainRgb() : null,
        scoped = client ? await client.read(profile, 0) : null,
        restored = transfer?.mainRgb || transfer?.sharedMain,
        matrix = restored?.slice() || scoped?.matrix || (state.hardware.customMatrix || await readMainRgbMatrix(transport)).slice();
      const cells = new Set(restored ? restored.map((_, index) => index) : []);
      for (const id of work.dirty.customLighting) {
        const key = keys[id],
          matrixIndexes = lightingMatrixIndexes(key),
          color = hexToRgb(work.profile.lighting.perKey[id]);
        if (!matrixIndexes.length)
          throw new Error(`⟦profiles.CustomLightingMatrixPositionIsUnavailableFor¦${key.n}⟧`);
        if (scoped && matrixIndexes.some((index) => index % MATRIX_COLS >= scoped.cols))
          throw new Error(`⟦profiles.ThisFirmwareHasNoMainRgbCellFor¦${key.n}⟧`);
        color.custom = Boolean(work.profile.lighting.customEnabled[id]);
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
      batch.lighting(false, true);
      rememberAppliedColors([...cells].filter((cell) => matrix[cell].custom).map((cell) => rgbToHex(matrix[cell])));
    }
    if (transfer) await assertProfileTransferTarget(transport, profileIndex);
    if (work.dirty.decorativeBase || work.dirty.decorativePalette) {
      batch.start("⟦lightingDecorative⟧");
      const decorative = work.profile.lighting.decorative;
      if (work.dirty.decorativeBase) {
        if (automatic) batch.sent.decorativeBase = decorative.base;
        await transport.setLightingBase(decorative.base, 1);
        const verified = await transport.getLightingBase(1);
        if (!verifyLightingBase(decorative.base, verified))
          throw new Error("⟦profiles.Decorative1BaseReadBackVerificationFailed⟧");
        decorative.base = { ...decorative.base, ...verified };
      }
      if (work.dirty.decorativePalette) {
        if (automatic) batch.sent.decorativePalette = clone(decorative.palette);
        await writeProfilePalette(transport, 1, decorative.palette, transfer);
      }
      await transport.saveParameters(SAVE_GROUP.LIGHTING);
      await rememberAppliedPalette(transport, 1, decorative, state.original.lighting.decorative, work.dirty.decorativePalette);
      batch.lighting(true, false);
    }
    if (work.dirty.decorativeLighting.size) {
      batch.start("⟦lightingDecorative⟧");
      const decorative = work.profile.lighting.decorative;
      if (!state.hardware.decorativeMatrix)
        state.hardware.decorativeMatrix =
          await transport.readCustomLighting(
            DECORATIVE_ROWS,
            DECORATIVE_COLS,
            1,
          );
      const matrix = state.hardware.decorativeMatrix.slice();
      for (const index of work.dirty.decorativeLighting) {
        const color = hexToRgb(decorative.perLed[index]);
        color.custom = Boolean(decorative.customEnabled[index]);
        matrix[index] = color;
      }
      await transport.writeCustomLighting(
        matrix,
        DECORATIVE_ROWS,
        DECORATIVE_COLS,
        1,
      );
      await transport.saveParameters(SAVE_GROUP.LIGHTING);
      await verifyLightingOverrides(transport, 1, work.dirty.decorativeLighting, matrix);
      state.hardware.decorativeMatrix = matrix;
      rememberAppliedColors([...work.dirty.decorativeLighting].filter((index) => matrix[index].custom).map((index) => rgbToHex(matrix[index])));
      batch.lighting(true, true);
    }
    const settingsToWrite = [...work.dirty.settings],
      pollingRateChanged = settingsToWrite.includes("reportRate"),
      previousRate = state.original?.settings.reportRate,
      requestedRate = Number(work.profile.settings.reportRate);
    for (const field of settingsToWrite.filter((field) => field !== "reportRate")) {
      const commands = {
        systemMode: ["setSystemMode", "getSystemMode", Number],
        sleepTime: ["setLightingSleepTime", "getLightingSleepTime", Number],
        shake: ["setShakeOptimization", "getShakeOptimization", Boolean],
      }[field];
      if (!commands) continue;
      const [write, read, normalize] = commands, value = normalize(work.profile.settings[field]);
      const label = {systemMode:"⟦save.os⟧", sleepTime:"⟦save.sleep⟧", shake:"⟦save.shake⟧"}[field];
      batch.start(label, {field, read, normalize});
      await transport[write](value);
      if (normalize(await transport[read]()) !== value)
        throw new Error(`⟦profiles.DidNotMatchTheKeyboardSReadBack¦${field}⟧`);
      batch.acceptSetting(field);
    }
    if (settingsToWrite.includes("systemMode") && powerOnSafeModeAvailable()) {
      batch.start("⟦keymap⟧");
      await readSelectedOsKeymap();
      batch.done();
    }
    // The controller restarts its HID interface immediately after this write.
    // Keep it last, then close our old session instead of issuing any stale
    // commands while the keyboard re-enumerates.
    let restartIdentity;
    if (pollingRateChanged) {
      restartIdentity = window.AE64Firmware.decodeInfo(await transport.raw([1, 2]));
      window.AE64Firmware.checkIdentity(restartIdentity, 0);
    }
    if (nativeWriter || profileWriteLease) await assertProfileTransferTarget(transport, profileIndex);
    if (!automatic) {
      state.original = clone(state.profile);
      if (pollingRateChanged) state.original.settings.reportRate = previousRate;
      clearDirty();
      if (pollingRateChanged) state.dirty.settings.add("reportRate");
    }
    driverStorage.setItem(STORAGE_KEY, JSON.stringify(state.original));
    if (!automatic && typeof nsLedPending === "function" && nsLedPending()) {
      batch.start("⟦app.PerLedRgb⟧");
      await applyNsLed(transport, profileIndex);
      batch.done();
    }
    for (const {layer, value} of batch.layers) {
      batch.start("Fn" + layer + " RGB");
      if (automatic) batch.sent.fn = {layer, value};
      await applyFnLighting(transport, profileIndex, [layer], automatic ? value : null);
      batch.done();
    }
    if (batch.gamepad || (!automatic && typeof pendingGamepad !== "undefined" && pendingGamepad && canApplyGamepadChange())) {
      batch.start("⟦diagnostics.Gamepad⟧");
      batch.sent.gamepad = true;
      saveUI.uploadingGamepad = true;
      try {
        await applyGamepadChange(transport, profileIndex, batch.gamepad);
      } finally {
        saveUI.uploadingGamepad = false;
      }
      batch.done();
    }
    if (transfer) {
      await assertProfileTransferTarget(transport, profileIndex);
      if (transfer.name) {
        batch.start("⟦rename⟧");
        await transport.setConfigName(profileIndex, transfer.name);
        const verified = await transport.getConfigName(profileIndex);
        if (verified !== transfer.name) throw new Error("⟦profiles.TheImportedProfileNameCouldNotBeVerified⟧");
        state.hardware.configNames[profileIndex] = verified;
      }
      state.profileTransfer = null;
    }
    if (pollingRateChanged) {
      batch.start("⟦save.rate⟧");
      await transport.setReportRate(requestedRate);
      state.dirty.settings.delete("reportRate");
      if (state.transport === transport) state.transport = null;
      await transport.close().catch((error) =>
        log("Polling-rate session close failed", error.message),
      );
      log("Polling rate changed; reconnect required");
      const reconnected = await reconnectAfterPollingRateChange(restartIdentity, transport.device, requestedRate);
      if (!reconnected) throw new Error("⟦profiles.TheRequestedPollingRateCouldNotBeVerified⟧");
      saveUI.issue = null;
      return true;
    }
    Object.assign(saveUI, {issue:null, hold:false, restored:false, saved:true});
    log("Staged changes applied and verified");
    const normalizationNote = performanceNormalizations.length
      ? ` ⟦profiles.FirmwareNormalizedKey¦${performanceNormalizations.length}¦${performanceNormalizations.length === 1 ? "" : "⟦grammar.pluralSuffix⟧"}¦${performanceNormalizations.slice(0, 2).join("; ")}¦${performanceNormalizations.length > 2 ? `⟦profiles.More2¦${performanceNormalizations.length - 2}⟧` : ""}⟧`
      : "";
    if (!automatic || normalizationNote) showToast(
      `${transport.nativeAutosave ? "⟦profiles.SettingsReadBackTheKeyboardSavesAutomatically⟧" : automatic ? "⟦profiles.AutoApplyWroteAndVerifiedTheCompletedEdit⟧" : "⟦profiles.ChangesWrittenCommittedAndVerifiedOnTheAe64⟧"}${normalizationNote}`,
    );
    return true;
  } catch (error) {
    log("Apply failed", error.message);
    if (!restoringProfile) {
      await batch.failed(error);
      if (!saveUI.issue && saveUI.saved) return true;
    }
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
    state.writeInFlight = saveUI.background = false;
    if (!automatic) hideProgress();
    if (connected()) startProfilePolling();
    if (automatic) {
      renderStatus();
      if (state.livePressDistance && state.page === "performance") startTravel();
      if (state.liveLighting && state.page === "lighting") startLightingLive();
    } else render();
  }
}

function revertChanges() {
  if (toolOperationBusy()) return;
  Object.assign(saveUI, {hold:false, saved:false, restored:false, issue:null});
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
  saveUI.saved = false;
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
    saveUI.detached = null;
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
    saveUI.hold = true;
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
    showToast("⟦profiles.ProfileImportedAndStagedReviewBeforeApplying⟧");
  } catch (error) {
    showToast(`⟦profiles.ImportFailed¦${error.message}⟧`, true);
  }
}
