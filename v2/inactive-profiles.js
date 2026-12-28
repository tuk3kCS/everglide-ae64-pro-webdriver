"use strict";

const inactiveProfileStorageKey = (globalThis.AE64_STORAGE_PREFIX || "") + "inactive-profiles-v1";
const inactiveProfileDragType = "application/x-ae64-inactive-profile";

function inactiveProfiles() {
  const encoded = localStorage.getItem(inactiveProfileStorageKey);
  const entries = encoded === null ? [] : JSON.parse(encoded);
  if (!Array.isArray(entries) || entries.some((entry) => typeof entry?.id !== "string" || !entry.bundle?.firmware))
    throw new Error("⟦inactive-profiles.TheInactiveProfileLibraryCouldNotBeRead⟧");
  return entries;
}

function updateInactiveProfiles(edit) {
  localStorage.setItem(inactiveProfileStorageKey, JSON.stringify(edit(inactiveProfiles())));
}

function addInactiveProfile(bundle) {
  const record = { id: crypto.randomUUID(), bundle };
  updateInactiveProfiles((entries) => [...entries, record]);
  return record;
}

function removeInactiveProfile(id) {
  updateInactiveProfiles((entries) => entries.filter((entry) => entry.id !== id));
}

function inactiveProfileCanSwap(bundle) {
  const current = profileFirmwareIdentity();
  return !incompatibleTripleProfile(bundle, current) && current.family !== "unknown" && bundle.firmware.family === current.family &&
    bundle.firmware.baseVersion === current.baseVersion &&
    bundle.systemMode === Number(state.profile.settings.systemMode) &&
    (current.family !== "custom" || (profileHasCurves(current.version) && fnLightingAvailable() && profileMainRgbAvailable() &&
      Boolean(bundle.custom?.fnLighting && bundle.custom?.mainRgb && bundle.custom?.gamepad)));
}

async function saveInactiveProfile(slot) {
  try {
    const session = migrationSession();
    const bundle = await visitMigrationSlots(session, [{ slot }], false, { slotOnly: true });
    if (bundle.exportWarning) throw new Error(bundle.exportWarning);
    addInactiveProfile(bundle);
    render();
    showToast(bundle.name + " ⟦inactive-profiles.SavedInThisBrowser⟧");
  } catch (error) { showToast("⟦inactive-profiles.CouldNotSaveTheInactiveProfile⟧ " + error.message, true); }
}

async function importInactiveProfile(file) {
  try {
    const bundle = parseProfileBundle(await readProfileFile(file));
    addInactiveProfile(bundle);
    render();
    showToast(bundle.name + " ⟦inactive-profiles.SavedInInactiveProfiles⟧");
  } catch (error) { showToast(error.message, true); }
}

async function swapInactiveProfile(id, slot) {
  if (!state.hardware.configIndexes.includes(slot)) return;
  let backup;
  try {
    const record = inactiveProfiles().find((entry) => entry.id === id);
    if (!record) throw new Error("⟦inactive-profiles.ThatInactiveProfileIsNoLongerInThe⟧");
    const incoming = parseProfileBundle(record.bundle);
    if (!inactiveProfileCanSwap(incoming)) throw new Error("⟦inactive-profiles.ThisProfileCannotSwapOntoTheConnectedFirmware⟧");
    await withOnboardProfileRead("⟦inactive-profiles.PreparingProfileSwap⟧", slot, async (transport) => {
      const target = await readOnboardProfileBundle(transport, slot);
      await stageProfileBundle(incoming, target, transport, slot, { swap: true, beforeStage: () => {
        if (!inactiveProfiles().some((entry) => entry.id === id)) throw new Error("⟦inactive-profiles.ThatInactiveProfileWasRemovedInAnotherTab⟧");
        backup = addInactiveProfile(target.bundle);
      } });
    }, { switchSlot: true });
    if (pendingChangeCount() && !await applyChanges())
      throw new Error("⟦inactive-profiles.TheKeyboardDidNotVerifyTheSwapBoth⟧");
    // Slot swaps don't apply device-wide fields. Retain full cloud restore backups.
    if (!record.bundle.reference) removeInactiveProfile(id);
    showToast(incoming.name + " ⟦inactive-profiles.LoadedInSlot⟧ " + (slot + 1) + ". " + backup.bundle.name + " ⟦inactive-profiles.IsNowInactive⟧");
  } catch (error) {
    showToast(error.message, true);
  } finally { render(); }
}

function paintInactiveProfiles(panel, dragged) {
  const section = document.createElement("section");
  section.className = "panel reloaded-inactive-profiles";
  section.innerHTML = '<div class="panel-head"><div><h2>⟦inactive-profiles.InactiveProfiles⟧</h2><p>⟦inactive-profiles.KeepSpareProfilesInThisBrowserOnlyDrag⟧</p></div>' +
    '<div class="inactive-profile-actions"><button class="button ghost small" type="button" data-save-inactive data-keyboard-input="allow">⟦inactive-profiles.SaveActiveProfile⟧</button>' +
    '<button class="button ghost small" type="button" data-import-inactive data-keyboard-input="allow">⟦inactive-profiles.AddJson⟧</button>' +
    '<input type="file" accept=".json,application/json" data-inactive-file hidden></div></div>' +
    '<div class="inactive-profile-list"></div>';
  panel.after(section);
  const list = section.querySelector(".inactive-profile-list"), save = section.querySelector("[data-save-inactive]"), file = section.querySelector("[data-inactive-file]");
  save.disabled = !connected() || toolOperationBusy() || Boolean(pendingChangeCount());
  if (connected() && pendingChangeCount()) save.title = "⟦inactive-profiles.ApplyOrRevertYourChangesFirst⟧";
  save.addEventListener("click", () => saveInactiveProfile(Number(state.profile.profileIndex)));

  // Only accept a drag that started on this page's onboard list. Recheck
  // the payload on drop, when the browser allows access to its contents.
  const source = (event) => {
    const slot = dragged();
    return slot !== null && state.hardware.configIndexes.includes(slot) &&
      event.dataTransfer.types.includes(reloadedProfileDragType) ? slot : null;
  };
  section.addEventListener("dragover", (event) => {
    if (source(event) === null || !connected() || toolOperationBusy()) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    section.classList.add("drop-target");
  });
  section.addEventListener("dragleave", (event) => {
    if (!section.contains(event.relatedTarget)) section.classList.remove("drop-target");
  });
  section.addEventListener("drop", (event) => {
    section.classList.remove("drop-target");
    const slot = source(event);
    if (slot === null || event.dataTransfer.getData(reloadedProfileDragType) !== String(slot)) return;
    event.preventDefault();
    saveInactiveProfile(slot);
  });
  section.querySelector("[data-import-inactive]").addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const [selected] = file.files;
    file.value = "";
    if (selected) await importInactiveProfile(selected);
  });

  let entries;
  try { entries = inactiveProfiles(); }
  catch (error) {
    list.textContent = error.message;
    return;
  }
  if (!entries.length) {
    list.innerHTML = '<p class="inactive-profile-empty">⟦inactive-profiles.DropAProfileHereOrAddAJson⟧</p>';
    return;
  }
  const slots = reloadedProfileSlots(), names = state.hardware.configNames;
  for (const { id, bundle } of entries) {
    const eligible = inactiveProfileCanSwap(bundle);
    const enabled = eligible && !toolOperationBusy() && !pendingChangeCount();
    const card = document.createElement("article");
    card.className = "reloaded-profile-card inactive-profile-card";
    card.dataset.inactiveProfile = id;
    card.draggable = enabled;
    card.innerHTML = '<span class="reloaded-profile-icon" aria-hidden="true">⌨</span>' +
      '<span class="reloaded-profile-label"><b>' + esc(localeLiteral(bundle.name)) + '</b><small class="profile-firmware">' + esc(profileFirmwareLabel(bundle.firmware)) + '</small></span>' +
      '<div class="inactive-profile-actions">' +
      (eligible ? '<select data-inactive-slot data-keyboard-input="allow" aria-label="⟦inactive-profiles.destination¦' + esc(localeLiteral(bundle.name)) + '⟧" ' + (enabled ? '' : 'disabled') + '>' +
        slots.map((slot) => '<option value="' + slot + '"' + (slot === Number(state.profile.profileIndex) ? ' selected' : '') + '>⟦profile-migration.Slot⟧ ' + (slot + 1) +
          ' · ' + esc(localeLiteral(names[slot]) || '⟦profile⟧ ' + (slot + 1)) + '</option>').join("") +
        '</select><button class="button ghost small" type="button" data-inactive-swap data-keyboard-input="allow" ' + (enabled ? '' : 'disabled') + '>⟦inactive-profiles.swap⟧</button>'
        : '<small class="inactive-profile-compat">' + (connected() ? "⟦inactive-profiles.UnavailableForThisFirmwareOrSystemMode⟧" : "⟦inactive-profiles.ConnectACompatibleKeyboardToSwap⟧") + '</small>') +
      '<button class="button ghost small" type="button" data-inactive-download data-keyboard-input="allow" aria-label="⟦inactive-profiles.download¦' + esc(localeLiteral(bundle.name)) + '⟧">⟦pages.DownloadJson⟧</button>' +
      '<button class="button ghost small inactive-profile-delete" type="button" data-inactive-delete data-keyboard-input="allow" aria-label="⟦inactive-profiles.delete¦' + esc(localeLiteral(bundle.name)) + '⟧">⟦cloud-configs.Delete2⟧</button></div>' +
      (enabled ? '<span class="reloaded-profile-grip" aria-hidden="true">⠿</span>' : "");
    card.querySelector("[data-inactive-download]").addEventListener("click", () => downloadJson(profileFileName(bundle.name), bundle));
    card.querySelector("[data-inactive-delete]").addEventListener("click", () => {
      if (toolOperationBusy()) return;
      try { removeInactiveProfile(id); render(); showToast(bundle.name + " ⟦inactive-profiles.RemovedFromInactiveProfiles⟧"); }
      catch (error) { showToast(error.message, true); }
    });
    card.querySelector("[data-inactive-swap]")?.addEventListener("click", () => swapInactiveProfile(id, Number(card.querySelector("[data-inactive-slot]").value)));
    card.addEventListener("dragstart", (event) => {
      if (!enabled || toolOperationBusy() || event.target.closest("button, select")) return event.preventDefault();
      event.dataTransfer.setData(inactiveProfileDragType, id);
      event.dataTransfer.effectAllowed = "move";
      card.classList.add("dragging");
    });
    card.addEventListener("dragend", () => {
      card.classList.remove("dragging");
      panel.querySelector(".drop-target")?.classList.remove("drop-target");
    });
    list.append(card);
  }
}

window.addEventListener("storage", (event) => {
  if ((event.key === inactiveProfileStorageKey || event.key === null) &&
      document.querySelector('[data-view="profiles"] .reloaded-inactive-profiles') && !toolOperationBusy()) render();
});
