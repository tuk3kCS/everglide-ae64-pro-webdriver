"use strict";

// Portable logical records only. Recovery keys, calibration and raw flash addresses
// must never be supplied by an import. A backup covers the current OS bank.
const migrationFormat = "ae64-profile-backup";
const migrationLimit = 8 * 1024 * 1024;
const migrationAxes = ["axisV2Id", "axisRangeMax", "axisCoefficient"];
const migrationSlots = [0, 1, 2, 3];

function migrationSession() {
  if (!connected() || state.bootloaderConnected || state.hardware.info?.boardId !== 0x0030000a)
    throw new Error("Connect an AE64 Pro in normal mode first.");
  if (toolOperationBusy() || state.profileNeedsReload || state.calibrationActive || state.calibrationBusy || pendingChangeCount())
    throw new Error("Finish the current operation and apply or revert all edits first.");
  const firmware = profileFirmwareIdentity();
  if (firmware.family === "unknown" || !migrationBaseSupported(firmware.baseVersion))
    throw new Error("Unable to identify a supported firmware. Connect the AE64 Pro again.");
  return { transport: state.transport, firmware, bank: Number(state.profile.settings.systemMode),
    first: profileBounded(Number(state.profile.profileIndex), 3) };
}

async function checkMigrationSlot(session, slot) {
  const { transport, bank } = session;
  await assertProfileTransferTarget(transport, slot);
  if (await transport.getSystemMode() !== bank || transport !== state.transport || !connected() ||
      !profileCoreEqual(session.firmware, profileFirmwareIdentity()))
    throw new Error("The keyboard, firmware or OS layout changed. Reconnect and try again.");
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
    throw new Error("Incomplete device preferences.");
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
    throw new Error("Choose a supported AE64 Pro backup.");
  const profiles = all ? profileItems(data.profiles, 4, (entry, i) => {
    if (entry?.slot !== i) throw new Error("Missing, duplicated or reordered profile slots.");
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
      p.bundle.skippedCustom = [...(p.bundle.skippedCustom || []), "conflicting device-wide switch settings"];
    }
  }
  const upgrade = from.baseVersion === "0.1.0.0" && target.baseVersion === "0.1.3.0";
  if (from.family === "unknown" || !migrationBaseSupported(from.baseVersion) ||
      (from.family === "factory" && from.version !== from.baseVersion) ||
      (from.baseVersion !== target.baseVersion && !upgrade && target.family !== "factory"))
    throw new Error("Unsupported conversion. Use the regular profile import for a downgrade or older base.");
  for (const { bundle } of profiles) {
    if (!profileCoreEqual(bundle.firmware, from) || !bundle.native.advanced || !bundle.native.macros)
      throw new Error("The file mixes firmware versions or lacks advanced keys or macros.");
    if (bundle.systemMode !== session.bank)
      throw new Error("Switch to the backup’s " + (bundle.systemMode === 1 ? "macOS" : "Windows") + " layout in Device Settings first.");
    const triples = bundle.native.advanced.filter(record => record.mode === 10);
    // Each group occupies three distinct, reciprocal rows checked by
    // profileAdvancedRecords. Keep the old limit on unqualified targets.
    const maxTripleRows = target.family === "custom" && target.version === "0.20.0.0" &&
      target.baseVersion === "0.1.3.0" ? 63 : 12;
    if (triples.length && (from.baseVersion !== "0.1.3.0" || triples.length > maxTripleRows ||
        (target.baseVersion === "0.1.3.0" && !supportsTriple())))
      throw new Error("The three-key SOCD groups cannot be transferred to this firmware.");
  }
  return profiles;
}

function migrationSwitchChanges(entry, target, skipped) {
  if (!entry.switches) return undefined;
  const changes = new Map();
  for (const { id } of keys) {
    const sw = entry.switches[id];
    if (migrationAxes.every(k => sw[k] === target.performance[id][k])) continue;
    if (state.switchCatalog.some(item => migrationAxes.every(k => Number(item[k]) === sw[k])))
      changes.set(id, sw);
    else skipped.add("unrecognized switch settings");
  }
  return changes;
}

// Visit slots through the public profile selector. Never switch OS banks or
// switch back over a user's physical profile change.
async function visitMigrationSlots(session, profiles, restoring, single = null) {
  if (single && (profiles.length !== 1 || !migrationSlots.includes(profiles[0].slot)))
    throw new Error("Choose one onboard slot.");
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
    showProgress(restoring ? "Checking backup" : "Backing up profiles", "Keep the keyboard connected and do not change profiles.");
    if (!profileCoreEqual(await transport.getConfigList(), migrationSlots))
      throw new Error("Expected four onboard profiles.");
    for (const entry of profiles) {
      const { slot } = entry;
      await select(slot);
      showProgress(restoring ? "Checking backup" : "Backing up profiles", "Reading slot " + (slot + 1) + " of 4.");
      const target = await readOnboardProfileBundle(transport, slot, { includeShared: !slotOnly, backup: !restoring && !single, strict: Boolean(single) });
      if (slotOnly) {
        saved.push({ slot, bundle: target.bundle });
      } else if (!restoring) {
        if (single || slot === first) reference = single ? await readProfilePart("Device preferences", () => migrationReference(session,target)) : await migrationReference(session,target);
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
        showProgress("Restoring profiles", "Restoring slot " + (slot + 1) + ".");
        // Fetch a fresh revision and shared RGB after earlier slots have been saved.
        const target = await readOnboardProfileBundle(transport, slot, { includeShared: true, strict:Boolean(single) });
        await checkMigrationSlot(session, slot);
        if (single) {
          const reference = await readProfilePart("Device preferences", () => migrationReference(session,target));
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
          throw new Error("The driver could not verify the write.");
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
      } else throw new Error("Keyboard disconnected.");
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
    const detail = failureSlot === undefined ? "Could not reload the original profile." :
      "Slot " + (failureSlot + 1) + " may be partially written.";
    throw new Error("Restore stopped. Completed slots " + (completed.join(", ") || "none") + ". " + detail + " " + failed.message);
  }
  if (cancelled) return null;
  if (restoring) return "Restored slots " + completed.join(", ") + ". " +
    (skipped.size ? "Skipped " + [...skipped].join(", ") + ". " : "") + "Check switch calibration and device settings.";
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
      throw new Error("This backup exceeds 8 MiB. Export individual profiles instead.");
    downloadJson(name, backup);
    const warnings = backup.profiles.filter(p => p.bundle.exportWarning).map(p => "Slot " + (p.slot + 1) + " · " + p.bundle.exportWarning);
    migrationNotice("Check Downloads for " + name + ". " + warnings.join(" "), warnings.length > 0);
  } catch (error) { migrationNotice("Backup stopped. " + error.message, true); }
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

    if (switches?.some(sw => !state.switchCatalog.some(item => migrationAxes.every(k => Number(item[k]) === sw[k]))))
      skips.add("switches outside the current catalog");
    if ([bundle.profile.lighting, bundle.profile.lighting.decorative].some((light, area) =>
      light.base.mode >= lightingModeCount(area, area ? AE64_DECORATIVE_MODE_COUNT : AE64_MAIN_MODE_COUNT)))
      skips.add("unsupported RGB effects");
  }
  return [...skips];
}

function migrationReferenceText(reference) {
  if (!reference) return "";
  const parts = [], rate = POLLING_RATE_OPTIONS.find(option => option.value === reference.reportRate);
  if (rate) parts.push(rate.hz + " Hz");
  if (Number.isInteger(reference.sleepTime)) parts.push("RGB sleep " + reference.sleepTime + " min");
  if (typeof reference.shake === "boolean") parts.push("shake optimization " + (reference.shake ? "on" : "off"));
  if (typeof reference.xboxEnabled === "boolean") parts.push("Xbox " + (reference.xboxEnabled ? "on" : "off"));
  if (Number.isInteger(reference.mouseSpeed)) parts.push("mouse " + reference.mouseSpeed + " counts/s");
  if ([1,2].includes(reference.usbPreference)) parts.push(reference.usbPreference === 1 ? "Factory USB" : "Managed USB");
  return parts.join(" · ");
}

async function reviewFirmwareBackup(file, parsed) {
  if (!file) return;
  try {
    if (file.size > migrationLimit) throw new Error("Choose a backup smaller than 8 MiB.");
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
        <h2 id="migrationTitle">Convert and restore profiles?</h2>
        <p>${esc(source)} → ${esc(profileFirmwareLabel(session.firmware))} · ${session.bank === 1 ? "macOS" : "Windows"}</p>
        <ul>${profiles.map(({slot, bundle}) => `<li>Slot ${slot + 1} · ${esc(bundle.name)} · ${bundle.native.macros.length} macros · ${bundle.native.advanced.length} advanced keys</li>`).join("")}</ul>
        <p>These slots will be overwritten, including keymaps, tuning, macros and compatible lighting. Shared colors can affect other slots. Restore only trusted files.</p>
        ${profiles[0].switches ? "<p>Recognized switch assignments will also be restored. You may need to recalibrate.</p>" : ""}
        ${skipped.length ? `<p><strong>Skipped</strong> · ${esc(skipped.join(", "))}</p>` : ""}
        ${reference ? `<p><strong>Reference only</strong> · ${esc(reference)}</p>` : ""}
        <p>Keep the keyboard connected and do not change profiles. A failed write can leave a partial restore. Check calibration and device-wide settings separately.</p>
      </div>
      <div class="dialog-actions">
        <button class="button ghost" value="cancel" autofocus>Cancel</button>
        <button class="button primary" value="restore">Restore ${profiles.length === 4 ? "all four profiles" : "slot " + (session.first + 1)}</button>
      </div>
    </form>`;
    dialog.addEventListener("close", async () => {
      dialog.remove();
      if (dialog.returnValue !== "restore") return;
      try {
        const current = migrationSession();
        if (current.transport !== session.transport || current.first !== session.first || current.bank !== session.bank ||
            !profileCoreEqual(current.firmware, session.firmware))
          throw new Error("The destination changed. Choose the file again.");
        migrationNotice(await visitMigrationSlots(session, profiles, true));
      } catch (error) { migrationNotice(error.message, true); }
    }, { once: true });
    document.body.append(dialog);
    openDialog(dialog);
  } catch (error) { migrationNotice("Backup not loaded. " + error.message, true); }
}
