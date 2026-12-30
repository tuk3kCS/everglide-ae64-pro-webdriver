"use strict";

// Portable logical records only. Recovery keys, calibration and raw flash addresses
// must never be supplied by an import. A backup covers the current OS bank.
const migrationFormat = "ae64-profile-backup";
const migrationLimit = 8 * 1024 * 1024;
const migrationAxes = ["axisV2Id", "axisRangeMax", "axisCoefficient"];
const migrationSlots = [0, 1, 2, 3];

function migrationSession() {
  if (!connected() || state.bootloaderConnected || state.hardware.info?.boardId !== 0x0030000a)
    throw new Error("⟦profile-migration.ConnectAnAe64ProInNormalModeFirst⟧");
  if (toolOperationBusy() || state.profileNeedsReload || state.calibrationActive || state.calibrationBusy || pendingChangeCount())
    throw new Error("⟦profile-migration.FinishTheCurrentOperationAndApplyOrRevert⟧");
  const firmware = profileFirmwareIdentity();
  if (firmware.family === "unknown" || !migrationBaseSupported(firmware.baseVersion))
    throw new Error("⟦profile-migration.UnableToIdentifyASupportedFirmwareConnectThe⟧");
  return { transport: state.transport, firmware, bank: Number(state.profile.settings.systemMode),
    first: profileBounded(Number(state.profile.profileIndex), 3) };
}

async function checkMigrationSlot(session, slot) {
  const { transport, bank } = session;
  await assertProfileTransferTarget(transport, slot);
  if (await transport.getSystemMode() !== bank || transport !== state.transport || !connected() ||
      !profileCoreEqual(session.firmware, profileFirmwareIdentity()))
    throw new Error("⟦profile-migration.TheKeyboardFirmwareOrOsLayoutChangedReconnect⟧");
}

function migrationBaseSupported(version) {
  return ["0.1.0.0", "0.1.3.0", "0.0.5.0", "0.0.6.0", "0.0.7.0", "0.0.8.0"].includes(version);
}

async function migrationReference(session, target) {
  const { transport } = session, api = window.AE64GamepadProtocol;
  const reference = { reportRate: await transport.getReportRate(), sleepTime: await transport.getLightingSleepTime(),
    shake: await transport.getShakeOptimization() };
  if (target.gamepad?.usbDeviceSwitch) reference.xboxEnabled = (await api.readUsbState(transport)).enabled;
  if (qolAvailable()) {
    const controls = recoveryAvailable() ? await api.readRecovery(transport, state.hardware.info) : await api.qolControls(transport);
    reference.mouseSpeed = controls.mouseSpeed;
    if (controls.preference !== undefined) reference.usbPreference = controls.preference;
  }
  if (typeof reference.shake !== "boolean" || target.gamepad?.usbDeviceSwitch && typeof reference.xboxEnabled !== "boolean")
    throw new Error("⟦profile-migration.IncompleteDevicePreferences⟧");
  profileBounded(reference.reportRate,255);
  profileBounded(reference.sleepTime,65535);
  if (qolAvailable()) profileBounded(reference.mouseSpeed,3000,50);
  if (recoveryAvailable()) profileBounded(reference.usbPreference,2);
  return reference;
}

function migrationSwitch(value) {
  return Object.fromEntries(migrationAxes.map(k => [k, profileBounded(value?.[k], 65535)]));
}

function parseMigration(data, session) {
  const all = data?.format === migrationFormat;
  if (all && (data.version !== 1 || data.board !== "0030000a" || !migrationSlots.includes(data.activeSlot)))
    throw new Error("⟦profile-migration.ChooseASupportedAe64ProBackup⟧");
  const profiles = all ? profileItems(data.profiles, 4, (entry, i) => {
    if (entry?.slot !== i) throw new Error("⟦profile-migration.MissingDuplicatedOrReorderedProfileSlots⟧");
    // Early four-slot backups stored split RGB beside each individual profile.
    const bundle = parseProfileForDestination(entry.bundle, session.firmware, entry.led);
    return { slot: i, bundle,
      switches: profileItems(entry.switches, keys.length, migrationSwitch) };
  }) : [{ slot: session.first, bundle: parseProfileForDestination(data, session.firmware) }];
  const from = profiles[0].bundle.firmware;
  const target = session.firmware;
  if (all && profiles.some(p => !profileCoreEqual(p.switches, profiles[0].switches))) {
    for (const p of profiles) {
      p.switches = undefined;
      p.bundle.skippedCustom = [...(p.bundle.skippedCustom || []), "⟦profile-migration.conflictingSwitchSettings⟧"];
    }
  }
  const upgrade = from.baseVersion === "0.1.0.0" && target.baseVersion === "0.1.3.0";
  if (from.family === "unknown" || !migrationBaseSupported(from.baseVersion) ||
      (from.family === "factory" && from.version !== from.baseVersion) ||
      (from.baseVersion !== target.baseVersion && !upgrade && target.family !== "factory"))
    throw new Error("⟦profile-migration.UnsupportedConversionUseTheRegularProfileImportFor⟧");
  for (const { bundle } of profiles) {
    if (!profileCoreEqual(bundle.firmware, from) || !bundle.native.advanced || !bundle.native.macros)
      throw new Error("⟦profile-migration.TheFileMixesFirmwareVersionsOrLacksAdvanced⟧");
    if (bundle.systemMode !== session.bank)
      throw new Error("⟦profile-migration.SwitchToTheBackupS⟧ " + (bundle.systemMode === 1 ? "macOS" : "⟦profile-migration.Windows⟧") + " ⟦profile-migration.LayoutInDeviceSettingsFirst⟧");
    const triples = bundle.native.advanced.filter(record => record.mode === 10);
    // Each group occupies three distinct, reciprocal rows checked by
    // profileAdvancedRecords. Keep the old limit on unqualified targets.
    const maxTripleRows = target.family === "custom" && target.baseVersion === "0.1.3.0" &&
      AE64Protocol.ENDGAME_013.v020.includes(target.version) &&
      !AE64Protocol.ENDGAME_013.withoutTriples.includes(target.version) ? 63 : 12;
    if (triples.length && (from.baseVersion !== "0.1.3.0" || triples.length > maxTripleRows ||
        (target.baseVersion === "0.1.3.0" && !supportsTriple())))
      throw new Error("⟦profile-migration.TheThreeKeySocdGroupsCannotBeTransferred⟧");
  }
  return profiles;
}

// Only restore an unchanged, recognized triple. Never infer a donor or
// automatically restore an estimated curve or ambiguous switch identity.
function migrationSwitchAllowed(sw) {
  return state.switchCatalog.some(item =>
    (!item.origin || item.scope === "shared" || item.scope === "high") &&
    migrationAxes.every(k => Number(item[k]) === sw[k]));
}

function migrationSwitchChanges(entry, target, skipped) {
  if (!entry.switches) return undefined;
  const changes = new Map();
  for (const { id } of keys) {
    const sw = entry.switches[id];
    if (migrationAxes.every(k => sw[k] === target.performance[id][k])) continue;
    if (migrationSwitchAllowed(sw))
      changes.set(id, sw);
    else skipped.add("⟦profile-migration.unknownSwitchSettings⟧");
  }
  return changes;
}

// Visit slots through the public profile selector. Never switch OS banks or
// switch back over a user's physical profile change.
async function visitMigrationSlots(session, profiles, restoring, single = null) {
  if (single && (profiles.length !== 1 || !migrationSlots.includes(profiles[0].slot)))
    throw new Error("⟦profile-migration.ChooseOneOnboardSlot⟧");
  // Local copies carry only swappable slot settings. Cloud captures also
  // include switch assignments and shared settings for restore review.
  const slotOnly = !restoring && single?.slotOnly;
  const { first, transport } = session;
  const completed = [], saved = [], skipped = new Set();
  let active = first, failed, failureSlot, reference, writing = false, cancelled = false;
  state.profileRestoreInFlight = true;
  clearTimeout(state.timers.autoApply);
  stopPolling();
  stopProfilePolling();
  renderStatus();
  const select = async slot => {
    await checkMigrationSlot(session, active);
    if (active !== slot) {
      await transport.switchConfig(slot);
      active = slot;
      await checkMigrationSlot(session, slot);
    }
  };
  try {
    showProgress(restoring ? "⟦profile-migration.CheckingBackup⟧" : "⟦profile-migration.BackingUpProfiles⟧", "⟦profile-migration.KeepTheKeyboardConnectedAndDoNotChange⟧");
    if (!profileCoreEqual(await transport.getConfigList(), migrationSlots))
      throw new Error("⟦profile-migration.ExpectedFourOnboardProfiles⟧");
    for (const entry of profiles) {
      const { slot } = entry;
      await select(slot);
      showProgress(restoring ? "⟦profile-migration.CheckingBackup⟧" : "⟦profile-migration.BackingUpProfiles⟧", "⟦profile-migration.ReadingSlot⟧ " + (slot + 1) + " ⟦profile-migration.Of⟧");
      const target = await readOnboardProfileBundle(transport, slot, { includeShared: !slotOnly, backup: !restoring && !single, strict: Boolean(single) });
      if (slotOnly) {
        saved.push({ slot, bundle: target.bundle });
      } else if (!restoring) {
        if (single || slot === first) reference = single ? await readProfilePart("⟦profile-migration.DevicePreferences⟧", () => migrationReference(session,target)) : await migrationReference(session,target);
        saved.push({ slot, bundle: target.bundle, switches: keys.map(({ id }) => migrationSwitch(target.performance[id])) });
      } else {
        const policy = profileImportPolicy(entry.bundle, target.bundle, { migration: true });
        target.switchChanges = migrationSwitchChanges(entry, target, skipped);
        await validateProfileTransfer(policy, target, transport);
        if (single) {
          await checkMigrationSlot(session, slot);
          if (!await single.review(entry, target, policy, skipped)) { cancelled = true; break; }
        }
      }
      await checkMigrationSlot(session, slot);
    }
    if (restoring && !cancelled) {
      for (const entry of profiles) {
        const { slot, bundle } = entry;
        await select(slot);
        showProgress("⟦profile-migration.RestoringProfiles⟧", "⟦profile-migration.RestoringSlot⟧ " + (slot + 1) + ".");
        // Fetch a fresh revision and shared RGB after earlier slots have been saved.
        const target = await readOnboardProfileBundle(transport, slot, { includeShared: true, strict:Boolean(single) });
        await checkMigrationSlot(session, slot);
        if (single) {
          const reference = await readProfilePart("⟦profile-migration.DevicePreferences⟧", () => migrationReference(session,target));
          await checkMigrationSlot(session, slot);
          single.backup(target, reference);
        }
        writing = true;
        target.switchChanges = migrationSwitchChanges(entry, target, skipped);
        for (const reason of await stageProfileBundle(bundle, target, transport, slot, { migration: true })) skipped.add(reason);
        if (target.switchChanges?.size) state.profileTransfer ||= {transport, slot, auto:false};
        for (const [id, sw] of target.switchChanges || []) {
          Object.assign(state.profile.performance[id], sw);
          state.switchAssignmentKeys.add(id);
          state.dirty.performance.add(id);
        }

        await checkMigrationSlot(session, slot);
        if (pendingChangeCount() && !await applyChanges({ restoringProfile: true }))
          throw new Error("⟦profile-migration.TheDriverCouldNotVerifyTheWrite⟧");
        await checkMigrationSlot(session, slot);
        completed.push(slot + 1);
      }
    }
  } catch (error) {
    failed = error;
    failureSlot = active;
    if (writing && state.transport === transport) {
      state.profileTransfer = null;
      clearDirty();
      revertFnLighting();
      revertGamepadChange();
      revertNsLed();
    }
  } finally {
    try {
      if (transport === state.transport && connected()) {
        await select(first);
        if (writing) {
          state.profileSyncInFlight = true;
          await reloadProfileFromDevice(first);
        }
      } else throw new Error("⟦profile-migration.KeyboardDisconnected⟧");
    } catch (error) {
      if (transport === state.transport) state.profileNeedsReload = true;
      failed ||= error;
    } finally {
      state.profileSyncInFlight = false;
      state.profileRestoreInFlight = false;
      hideProgress();
      render();
      if (connected()) startProfilePolling();
    }
  }
  if (failed) {
    if (!writing) throw failed;
    const detail = failureSlot === undefined ? "⟦profile-migration.CouldNotReloadTheOriginalProfile⟧" :
      "⟦profile-migration.Slot⟧ " + (failureSlot + 1) + " ⟦profile-migration.MayBePartiallyWritten⟧";
    throw new Error("⟦profile-migration.RestoreStoppedCompletedSlots⟧ " + (completed.join(", ") || "none") + ". " + detail + " " + failed.message);
  }
  if (cancelled) return null;
  if (restoring) return "⟦profile-migration.RestoredSlots⟧ " + completed.join(", ") + ". " +
    (skipped.size ? "⟦profile-files.Skipped2⟧ " + [...skipped].join(", ") + ". " : "") + "⟦profile-migration.CheckSwitchCalibrationAndDeviceSettings⟧";
  if (slotOnly) return saved[0].bundle;
  if (single) return { ...saved[0].bundle, switches: saved[0].switches, reference };
  const backup = { format: migrationFormat, version: 1, board: "0030000a", exportedAt: new Date().toISOString(),
    activeSlot: first, reference, profiles: saved };
  parseMigration(backup, session);
  return backup;
}

// Keep file contents in memory only until review is closed. No automatic restore.
function migrationNotice(text, failed = false) {
  const status = document.querySelector("#profileMigrationStatus");
  if (status) {
    status.textContent = text;
    status.classList.toggle("firmware-error", failed);
  }
  showToast(text, failed);
}

async function backupFirmwareProfiles() {
  try {
    const session = migrationSession();
    const backup = await visitMigrationSlots(session, migrationSlots.map(slot => ({ slot })), false);
    const name = "ae64-" + session.firmware.version + "-" + (session.bank === 1 ? "macos" : "windows") +
      "-" + backup.exportedAt.replace(/[:.]/g, "-") + ".json";
    if (new Blob([JSON.stringify(backup, null, 2)]).size > migrationLimit)
      throw new Error("⟦profile-migration.ThisBackupExceedsMibExportIndividualProfilesInstead⟧");
    downloadJson(name, backup);
    const warnings = backup.profiles.filter(p => p.bundle.exportWarning).map(p => "⟦profile-migration.Slot⟧ " + (p.slot + 1) + " · " + p.bundle.exportWarning);
    migrationNotice("⟦profile-migration.CheckDownloadsFor⟧ " + name + ". " + warnings.join(" "), warnings.length > 0);
  } catch (error) { migrationNotice("⟦profile-migration.BackupStopped⟧ " + error.message, true); }
}

function migrationSummary(profiles, session) {
  const skips = new Set(), info = state.hardware.info;
  const destination = { firmware: session.firmware, systemMode: session.bank, custom: {} };
  if (fnLightingAvailable()) destination.custom.fnLighting = true;
  if (profileMainRgbAvailable()) destination.custom.mainRgb = true;
  else if (!expectsProfileMainRgb()) destination.sharedMain = true;
  if (session.firmware.family === "custom" && profileHasCurves(session.firmware.version)) destination.custom.gamepad = true;
  if (info.nsLed) destination.custom.perLedRgb = { lightingFlags: typeof nsLedCurrent === "function" ? nsLedCurrent()?.saved?.lightingFlags : undefined, fps: NS_LED_RATE_FIRMWARE.has(info.customFirmware) ? 60 : undefined };
  for (const { bundle, switches } of profiles) {
    const policy = profileImportPolicy(bundle, destination, { migration: true });
    for (const label of policy.skipped) skips.add(label);

    if (switches?.some(sw => !migrationSwitchAllowed(sw)))
      skips.add("⟦profile-migration.SwitchesOutsideTheCurrentCatalog⟧");
    if ([bundle.profile.lighting, bundle.profile.lighting.decorative].some((light, area) =>
      light.base.mode >= lightingModeCount(area, area ? AE64_DECORATIVE_MODE_COUNT : AE64_MAIN_MODE_COUNT)))
      skips.add("⟦profile-migration.UnsupportedRgbEffects⟧");
  }
  return [...skips];
}

function migrationReferenceText(reference) {
  if (!reference) return "";
  const parts = [], rate = POLLING_RATE_OPTIONS.find(option => option.value === reference.reportRate);
  if (rate) parts.push(rate.hz + " ⟦profile-migration.Hz⟧");
  if (Number.isInteger(reference.sleepTime)) parts.push("⟦profile-migration.RgbSleep⟧ " + reference.sleepTime + " min");
  if (typeof reference.shake === "boolean") parts.push("⟦profile-migration.shake⟧ " + (reference.shake ? "⟦status.on⟧" : "⟦status.off⟧"));
  if (typeof reference.xboxEnabled === "boolean") parts.push("⟦profile-migration.Xbox⟧ " + (reference.xboxEnabled ? "⟦status.on⟧" : "⟦status.off⟧"));
  if (Number.isInteger(reference.mouseSpeed)) parts.push("⟦profile-migration.mouse⟧ " + reference.mouseSpeed + " ⟦profile-migration.CountsS⟧");
  if ([1,2].includes(reference.usbPreference)) parts.push(reference.usbPreference === 1 ? "⟦firmware-page.FactoryUsb⟧" : "⟦firmware-page.ManagedUsb⟧");
  return parts.join(" · ");
}

async function reviewFirmwareBackup(file, parsed) {
  if (!file) return;
  try {
    if (file.size > migrationLimit) throw new Error("⟦profile-migration.ChooseABackupSmallerThanMib⟧");
    const session = migrationSession();
    const data = parsed ?? JSON.parse(await file.text());
    const profiles = parseMigration(data, session);
    const skipped = migrationSummary(profiles, session);
    const reference = migrationReferenceText(data.reference);
    const source = profileFirmwareLabel(profiles[0].bundle.firmware);
    const dialog = document.createElement("dialog");
    dialog.className = "app-dialog";
    dialog.setAttribute("aria-labelledby", "migrationTitle");
    dialog.setAttribute("data-keyboard-input", "allow");
    dialog.innerHTML = `<form method="dialog">
      <div class="dialog-copy">
        <h2 id="migrationTitle">⟦profile-migration.ConvertAndRestoreProfiles⟧</h2>
        <p>${esc(source)} → ${esc(profileFirmwareLabel(session.firmware))} · ${session.bank === 1 ? "macOS" : "Windows"}</p>
        <ul>${profiles.map(({slot, bundle}) => `<li>⟦profile-migration.SlotMacrosAdvancedKeys¦${slot + 1}¦${esc(localeLiteral(bundle.name))}¦${bundle.native.macros.length}¦${bundle.native.advanced.length}⟧</li>`).join("")}</ul>
        <p>⟦profile-migration.TheseSlotsWillBeOverwrittenIncludingKeymapsTuning⟧</p>
        ${profiles[0].switches ? "<p>⟦profile-migration.RecognizedSwitchAssignmentsWillAlsoBeRestoredYou⟧</p>" : ""}
        ${skipped.length ? `<p><strong>⟦profile-files.Skipped2⟧</strong> · ${esc(skipped.join(", "))}</p>` : ""}
        ${reference ? `<p><strong>⟦profile-migration.ReferenceOnly⟧</strong> · ${esc(reference)}</p>` : ""}
        <p>⟦profile-migration.KeepTheKeyboardConnectedAndDoNotChange2⟧</p>
      </div>
      <div class="dialog-actions">
        <button class="button ghost" value="cancel" autofocus>⟦cancel⟧</button>
        <button class="button primary" value="restore">⟦profile-migration.Restore¦${profiles.length === 4 ? "⟦profile-migration.AllFourProfiles⟧" : "⟦grammar.slot⟧ " + (session.first + 1)}⟧</button>
      </div>
    </form>`;
    dialog.addEventListener("close", async () => {
      dialog.remove();
      if (dialog.returnValue !== "restore") return;
      try {
        const current = migrationSession();
        if (current.transport !== session.transport || current.first !== session.first || current.bank !== session.bank ||
            !profileCoreEqual(current.firmware, session.firmware))
          throw new Error("⟦profile-migration.TheDestinationChangedChooseTheFileAgain⟧");
        migrationNotice(await visitMigrationSlots(session, profiles, true));
      } catch (error) { migrationNotice(error.message, true); }
    }, { once: true });
    document.body.append(dialog);
    openDialog(dialog);
  } catch (error) { migrationNotice("⟦profile-migration.BackupNotLoaded⟧ " + error.message, true); }
}
