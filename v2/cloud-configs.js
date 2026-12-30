"use strict";

globalThis.AE64Cloud = (() => {
  const local = /^http:\/\/(127\.0\.0\.1|localhost):4176$/.test(location.origin);
  const endpoint = local ? "http://127.0.0.1:8787" :
    location.origin === "https://ae64pro.pages.dev" && globalThis.AE64_CLOUD_API;
  const slots = Array.from({length: 8}, (_, i) => i + 1);
  const type = "application/x-ae64-cloud";
  const warning = "⟦cloud-configs.AnyoneWhoKnowsThisSerialIncludingAFuture⟧";
  const bySlot = (ctx, slot) => ctx.cards.find(c => c.slot === slot);
  const label = slot => "⟦profile-migration.Slot⟧ " + (slot + 1) + " · " + (localeLiteral(state.hardware.configNames[slot]) || "⟦profile⟧ " + (slot + 1));
  let current, activeDialog;

  function firmwareLabel() {
    const info = state.hardware.info;
    const name = (info.firmwareDisplay || info.firmware).split(" · ")[0].split(" based on ")[0];
    return name === info.firmware ? "v" + name : name + " · base v" + info.firmware;
  }

  function valid(ctx) {
    return ctx && current === ctx && ctx.transport === state.transport && connected() &&
      ctx.serial === state.hardware.info?.serialHex;
  }
  function guard(ctx) {
    if (!valid(ctx)) throw new Error("⟦cloud-configs.KeyboardChangedReconnectAndTryAgain⟧");
  }
  function disconnect() {
    const slot = current?.writing;
    if (slot) setTimeout(() => showToast("⟦cloud-configs.OnboardSlot⟧ " + slot + " ⟦cloud-configs.MayBePartiallyWrittenTheLocalBackupAnd⟧",true),0);
    current?.abort.abort();
    current = null;
    activeDialog?.close();
    refresh();
  }
  function open() {
    disconnect();
    if (!endpoint || !connected() || state.hardware.info?.runMode !== 0) return;
    const serial = state.hardware.info.serialHex;
    if (!/^[a-f0-9]{24}$/.test(serial) || /^(?:0{24}|f{24})$/.test(serial)) return;
    current = {serial, transport:state.transport, abort:new AbortController(), cards:[], ready:false};
    run(ctx => list(ctx, "open?event=connected"));
  }

  async function api(ctx, path, method = "GET", card, bundle) {
    guard(ctx);
    const headers = {};
    if (card) headers["If-Match"] = '"' + card.revision + '"';
    else if (method === "PUT") headers["If-None-Match"] = "*";
    if (bundle) headers["Content-Type"] = "application/json";
    const controller = new AbortController();
    const abort = () => controller.abort();
    ctx.abort.signal.addEventListener("abort", abort);
    const timeout = setTimeout(abort, 18000);
    let res, data;
    try {
      res = await fetch(endpoint + "/v1/keyboards/" + ctx.serial + "/" + path, {
        headers, method, body: bundle && JSON.stringify(bundle), cache:"no-store",
        credentials:"omit", redirect:"error", referrerPolicy:"no-referrer", signal:controller.signal
      });
      data = await res.json();
    } catch {
      ctx.ready = false;
      throw new Error("⟦cloud-configs.CloudConfigsUnavailableRetry⟧");
    } finally {
      clearTimeout(timeout);
      ctx.abort.signal.removeEventListener("abort", abort);
    }
    guard(ctx);
    if (!res.ok) {
      if (res.status === 409 || res.status === 404 && path.startsWith("cloud-slots/")) return conflict(ctx);
      if (res.status >= 500 || res.status === 429) ctx.ready = false;
      throw new Error(data.error || "⟦cloud-configs.CloudConfigsUnavailableRetry⟧");
    }
    return data;
  }
  async function list(ctx, path = "cloud-slots") {
    const {cards} = await api(ctx, path, path === "cloud-slots" ? "GET" : "POST");
    guard(ctx);
    if (!Array.isArray(cards) || cards.some(c => !slots.includes(c?.slot) || !c.revision))
      throw new Error("⟦cloud-configs.InvalidCloudResponse⟧");
    ctx.cards = cards;
    ctx.ready = true;
  }
  async function conflict(ctx) {
    await list(ctx);
    throw new Error("⟦cloud-configs.CloudSlotChangedCheckTheRefreshedCardsAnd⟧");
  }
  async function run(action) {
    const ctx = current;
    if (!valid(ctx) || ctx.busy) return;
    ctx.busy = true;
    refresh();
    try { await action(ctx); }
    catch (error) { if (valid(ctx)) showToast(error.message,true); }
    finally {
      ctx.busy = false;
      if (current === ctx) refresh();
    }
  }

  function dialog(title, details, submit, fields = "", read = () => true) {
    return new Promise(resolve => {
      const el = activeDialog = document.createElement("dialog");
      el.className = "cloud-dialog";
      el.dataset.keyboardInput = "allow";
      el.setAttribute("aria-label",title);
      el.innerHTML = '<form><h2>' + esc(title) + '</h2><p>' + esc(details) + '</p>' + fields +
        '<div role="alert"></div><footer><button class="button ghost" type="button" autofocus>⟦cancel⟧</button>' +
        '<button type="submit" class="button primary">' + esc(submit) + '</button></footer></form>';
      let value;
      el.querySelector("button").onclick = () => el.close();
      el.querySelector("form").onsubmit = event => {
        event.preventDefault();
        try { value = read(el); el.close(); }
        catch (error) { el.querySelector("[role=alert]").textContent = error.message; }
      };
      el.onclose = () => {
        if (activeDialog === el) activeDialog = null;
        el.remove();
        resolve(value);
      };
      document.body.append(el);
      el.showModal();
    });
  }

  function pick(ctx, toCloud) {
    const options = (toCloud ? slots : state.hardware.configIndexes).map(slot => {
      const text = toCloud ? "⟦cloud-configs.Cloud⟧ " + slot + " · " + (localeLiteral(bySlot(ctx,slot)?.name) || "⟦macro.Empty⟧") : label(slot);
      return '<option value="' + slot + '">' + esc(text) + '</option>';
    });
    return dialog(toCloud ? "⟦cloud-configs.SaveToCloud⟧" : "⟦cloud-configs.LoadToKeyboard⟧", toCloud ? warning : "⟦cloud-configs.ReviewTheReplacementBeforeWriting⟧",
      "⟦cloud-configs.Continue⟧", '<label>⟦cloud-configs.Destination⟧<select>' + options.join("") + '</select></label>', el => Number(el.querySelector("select").value));
  }

  async function put(ctx, slot, card, bundle) {
    const saved = await api(ctx,"cloud-slots/" + slot,"PUT",card,bundle);
    guard(ctx);
    ctx.cards = [...ctx.cards.filter(c => c.slot !== slot), saved];
    showToast("⟦cloud-configs.SavedToCloudSlot⟧ " + slot + ".");
  }

  async function save(ctx, onboard, slot) {
    if (pendingChangeCount()) throw new Error("⟦cloud-configs.ApplyOrRevertOnboardEditsBeforeSavingTo⟧");
    if (slot === undefined) slot = await pick(ctx,true);
    if (!slots.includes(slot)) return;
    const card = bySlot(ctx,slot);
    if (card && !await dialog("⟦cloud-configs.ReplaceCloudSlot⟧ " + slot + "?", localeLiteral(card.name) + " ⟦cloud-configs.willReplace⟧ " + label(onboard) + ".\n\n" + warning,"⟦cloud-configs.ReplaceCloudProfile⟧")) return;
    guard(ctx);
    const session = migrationSession();
    const sourceLabel = firmwareLabel();
    const bundle = await visitMigrationSlots(session,[{slot:onboard}],false,{});
    guard(ctx);
    if (bundle.exportWarning) throw new Error(bundle.exportWarning);
    await put(ctx,slot,card,{...bundle,sourceLabel});
  }

  async function get(ctx,card) {
    const {bundle,revision} = await api(ctx,"cloud-slots/" + card.slot);
    guard(ctx);
    if (revision !== card.revision) return conflict(ctx);
    return {...parseProfileBundle(bundle),switches:profileItems(bundle.switches,keys.length,migrationSwitch),
      reference:bundle.reference,sourceLabel:bundle.sourceLabel};
  }

  // This isolated form never stages a device change, even with Auto Apply enabled.
  async function edit(ctx,card) {
    const draft = await get(ctx,card);
    const lights = draft.profile.lighting;
    const fields = '<label>⟦profileName⟧<input name="name" required maxlength="32" value="' + esc(draft.name) + '"></label>' +
      '<div class="cloud-colors">' + lights.palette.map((color,i) =>
        '<input aria-label="Main color ' + (i+1) + '" type="color" value="' + esc(color) + '">').join("") + '</div>' +
      '<label>⟦cloud-configs.mainBrightness⟧<input name="brightness" type="range" min="0" max="' + Math.max(100, lights.base.brightness) +
      '" value="' + lights.base.brightness + '"></label>';
    const sections = [
      ["⟦cloud-configs.KeymapsAndCombinations⟧",draft.profile,"keycodes"],["⟦cloud-configs.TravelRapidTriggerAndDeadZones⟧",draft.profile,"performance"],
      ["⟦cloud-configs.AdvancedKeys⟧",draft.native,"advanced"],["⟦cloud-configs.MacrosAndDelays⟧",draft.native,"macros"],
      ["⟦cloud-configs.MainEffect⟧",lights,"base"],["⟦lightingDecorative⟧",lights,"decorative"],
      ["Gamepad",draft.custom,"gamepad"],["⟦cloud-configs.FnLighting⟧",draft.custom,"fnLighting"],
      ["⟦cloud-configs.PerKeyRgb⟧",draft.custom,"mainRgb"],["⟦app.PerLedRgb⟧",draft.custom,"perLedRgb"],
      ["⟦cloud-configs.SharedMainRgb⟧",draft,"sharedMain"],["⟦cloud-configs.SharedStripColors⟧",draft,"sharedStrip"],["⟦cloud-configs.SharedSwitches⟧",draft,"switches"]
    ].filter(([,obj,key]) => obj[key] !== undefined);
    const editors = sections.map(([title,obj,key]) =>
      '<details><summary>' + esc(title) + '</summary><textarea spellcheck="false" aria-label="' + esc(title) + '">' +
      esc(JSON.stringify(obj[key],null,2)) + '</textarea></details>').join("");
    const result = await dialog("⟦cloud-configs.EditingCloudSlot⟧ " + card.slot,card.sourceFirmware + "\n⟦cloud-configs.onlyCopy⟧",
      "⟦cloud-configs.SaveCloudChanges⟧", fields + '<small>⟦cloud-configs.AdvancedSettingsJson⟧</small>' + editors, el => {
        const copy = structuredClone(draft);
        const values = [...el.querySelectorAll("textarea")].map((node,i) => {
          try { return JSON.parse(node.value); } catch { throw new Error("⟦cloud-configs.InvalidJsonIn⟧ " + sections[i][0]); }
        });
        sections.forEach(([,obj,key],i) => {
          const group = obj === draft ? copy : obj === draft.profile ? copy.profile : obj === draft.native ?
            copy.native : obj === lights ? copy.profile.lighting : copy.custom;
          group[key] = values[i];
        });
        copy.name = el.querySelector('[name="name"]').value.trim();
        copy.profile.lighting.palette = [...el.querySelectorAll('[type="color"]')].map((node,i) => {
          if (copy.profile.lighting.hues && node.value !== lights.palette[i]) copy.profile.lighting.hues[i] = 0;
          return node.value;
        });
        const brightness = el.querySelector('[name="brightness"]');
        if (brightness.value !== brightness.defaultValue) copy.profile.lighting.base.brightness = Number(brightness.value);
        return {...parseProfileBundle(copy),switches:profileItems(copy.switches,keys.length,migrationSwitch),
          sourceLabel:draft.sourceLabel,reference:draft.reference};
      });
    if (result) await put(ctx,card.slot,card,result);
  }

  async function remove(ctx,card) {
    if (!await dialog("⟦cloud-configs.DeleteCloudSlot⟧ " + card.slot + "?", "⟦cloud-configs.Delete⟧" + localeLiteral(card.name) + "⟦cloud-configs.FromTheSharedCloudCollectionOnboardAndLocal⟧","⟦cloud-configs.Delete2⟧")) return;
    await api(ctx,"cloud-slots/" + card.slot,"DELETE",card);
    guard(ctx);
    ctx.cards = ctx.cards.filter(c => c.slot !== card.slot);
  }

  async function load(ctx,card,slot) {
    if (slot === undefined) slot = await pick(ctx,false);
    if (!migrationSlots.includes(slot)) return;
    guard(ctx);
    const session = migrationSession();
    const source = await get(ctx,card);
    guard(ctx);
    const now = migrationSession();
    if (now.first !== session.first || now.bank !== session.bank) throw new Error("⟦cloud-configs.OnboardProfileChangedTryAgain⟧");
    const [entry] = parseMigration(source,session);
    entry.slot = slot;
    entry.switches = source.switches;
    let reviewed;
    const describe = target => JSON.stringify([target.bundle.name,target.bundle.systemMode,target.bundle.firmware,
      target.bundle.profile,target.bundle.native,target.bundle.custom,
      ...[target.bundle.sharedMain,target.bundle.sharedStrip].map(a=>a?.map(c=>c.custom ? c : null)),
      keys.map(({id})=>migrationSwitch(target.performance[id]))]);
    const result = await visitMigrationSlots(session,[entry],true,{
      async review(entry,target,policy,skipped) {
        guard(ctx);
        reviewed = describe(target);
        const changes = [];
        if (target.switchChanges?.size) changes.push("⟦cloud-configs.switchAssignments⟧");
        if (policy.sharedMain) changes.push("⟦diagnostics.MainRgb⟧");
        if (policy.sharedStrip) changes.push("⟦cloud-configs.stripColors⟧");
        const omit = new Set([...skipped,...policy.skipped]);
        const l = source.profile.lighting;
        if (l.base.mode >= lightingModeCount(0,AE64_MAIN_MODE_COUNT) ||
            l.decorative.base.mode >= lightingModeCount(1,AE64_DECORATIVE_MODE_COUNT)) omit.add("⟦cloud-configs.unsupportedEffects⟧");
        if (!policy.native.macros) omit.add("⟦cloud-configs.macroBindings⟧");
        const conversion = [];
        if (source.firmware.baseVersion !== session.firmware.baseVersion) conversion.push("⟦cloud-configs.LogicalKeyAndLightingRecordsForTheNew⟧");
        if (policy.custom.fnLighting && fnLightingView.caps?.encoding === 1) conversion.push("⟦cloud-configs.FnPaletteToSupportedColors⟧");
        if (source.sharedMain && policy.custom.mainRgb) conversion.push("⟦cloud-configs.SharedMainRgbToPerProfileColors⟧");
        const lines = [
          "⟦cloud-configs.Replace⟧" + localeLiteral(target.bundle.name) + "⟦cloud-configs.With⟧" + localeLiteral(source.name) + "⟦cloud-configs.FromCloudSlot⟧ " + card.slot + "?",
          "⟦cloud-configs.Source⟧ " + card.sourceFirmware + " · " + card.osLayout,
          "⟦cloud-configs.Keyboard⟧ " + firmwareLabel(),
          "⟦cloud-configs.SharedAcrossOnboardSlots⟧ " + (changes.join(", ") || "none"),
          "⟦cloud-configs.Converted⟧ " + (conversion.join(", ") || "none"),
          "⟦cloud-configs.Skipped⟧ " + ([...omit].join(", ") || "none"),
          "⟦cloud-configs.ReferenceOnly⟧ " + migrationReferenceText(source.reference),
          "⟦cloud-configs.TheOutgoingProfileWillBeSavedInInactive⟧"
        ];
        hideProgress();
        const ok = await dialog("⟦cloud-configs.ReplaceOnboardSlot⟧ " + (slot + 1) + "?",lines.join("\n\n"),"⟦cloud-configs.BackUpAndReplace⟧");
        guard(ctx);
        return ok;
      },
      backup(target, reference) {
        guard(ctx);
        if (describe(target) !== reviewed || pendingChangeCount()) throw new Error("⟦cloud-configs.DestinationChangedReviewItAgain⟧");
        const backup = addInactiveProfile({...target.bundle,sourceLabel:firmwareLabel(),reference,
          switches:keys.map(({id})=>migrationSwitch(target.performance[id]))});
        if (!inactiveProfiles().some(r=>r.id===backup.id && profileCoreEqual(r.bundle,backup.bundle)))
          throw new Error("⟦cloud-configs.LocalBackupCouldNotBeVerifiedRestoreStopped⟧");
        ctx.writing = slot + 1;
      }
    }).finally(() => { ctx.writing = null; });
    if (result && valid(ctx)) showToast(result);
  }

  function refresh() {
    const panel = document.querySelector(".cloud-configs");
    if (panel) cards(panel);
  }
  function cards(panel) {
    const ctx = valid(current) ? current : null;
    const enabled = ctx?.ready && !ctx.busy;
    const status = !ctx ? "⟦cloud-configs.ConnectAKeyboardToOpenItsCloudSlots⟧" :
      ctx.busy ? (ctx.ready ? "⟦working⟧" : "⟦cloud-configs.OpeningCloudSlots⟧") :
      ctx.ready ? ctx.cards.length + " of 8 saved" : "⟦cloud-configs.CloudConfigsUnavailableRetry⟧";
    panel.innerHTML = '<div class="panel-head"><div><h2>⟦cloud-configs.CloudConfigs⟧</h2><p>⟦cloud-configs.KeepSpareProfilesOnlineForThisKeyboardConnect⟧</p><p role="status">' + esc(status) +
      '</p></div><div class="cloud-actions"><button class="button ghost small" data-refresh>' +
      (ctx?.ready ? "⟦refresh⟧" : "⟦cloud-configs.Retry⟧") + '</button><button class="button primary small" data-save>⟦cloud-configs.SaveToCloud⟧</button></div></div>' +
      '<p class="cloud-warning">' + esc(warning) + '</p><div class="cloud-grid"></div>';
    const reload = panel.querySelector("[data-refresh]"), upload = panel.querySelector("[data-save]");
    reload.disabled = !ctx || ctx.busy;
    // A cloud retry reopens the workspace without reporting another HID connection.
    reload.onclick = () => run(c => list(c, c.ready ? "cloud-slots" : "open"));
    upload.disabled = !enabled;
    upload.onclick = () => run(async c => {
      const slot = await dialog("⟦cloud-configs.SaveToCloud⟧",warning,"⟦cloud-configs.ChooseCloudSlot⟧",
        '<label>⟦onboardProfile⟧<select>' + state.hardware.configIndexes.map(i =>
          '<option value="'+i+'" '+(i===Number(state.profile.profileIndex)?"selected":"")+'>'+esc(label(i))+'</option>').join("") +
          '</select></label>', el=>Number(el.querySelector("select").value));
      if (slot !== undefined) await save(c,slot);
    });
    for (const slot of slots) {
      const card = ctx && bySlot(ctx,slot);
      const node = document.createElement("article");
      node.dataset.cloudSlot = String(slot);
      node.className = "cloud-card" + (card ? " saved" : "");
      node.innerHTML = '<small>⟦cloud-configs.Cloud⟧ ' + String(slot).padStart(2,"0") + '</small>' + (card ?
        '<b>' + esc(localeLiteral(card.name)) + '</b><span>' + esc(card.sourceFirmware) + '</span><span>' +
        esc(card.osLayout) + ' · ' + esc(new Date(card.updatedAt).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"})) +
        '</span><div class="cloud-actions"><button data-load>⟦cloud-configs.LoadToKeyboard⟧</button><button data-edit>⟦pages.Edit⟧</button><button data-delete>⟦cloud-configs.Delete2⟧</button></div>' :
        '<span>' + (ctx?.ready ? "⟦cloud-configs.DropAnOnboardProfileHere⟧" : "—") + '</span>');
      panel.querySelector(".cloud-grid").append(node);
      if (!card) continue;
      node.draggable = Boolean(enabled);
      node.ondragstart = e => {
        panel.dragged = card;
        e.dataTransfer.setData(type,String(slot));
        e.dataTransfer.effectAllowed = "copy";
      };
      node.ondragend = () => { panel.dragged = null; };
      for (const [name,action] of Object.entries({load,edit,delete:remove})) {
        const button = node.querySelector("[data-"+name+"]");
        button.disabled = !enabled;
        button.onclick = () => run(c=>action(c,card));
      }
    }
    panel.querySelectorAll("button").forEach(button=>button.dataset.keyboardInput="allow");
  }

  function paint(onboard, dragged) {
    if (!endpoint) return;
    const panel = document.createElement("section");
    panel.className = "panel cloud-configs";
    onboard.after(panel);
    cards(panel);
    function receive(container, selector, mime, source, drop) {
      for (const name of ["dragover","dragleave","drop"]) container.addEventListener(name,e=>{
        const card = e.target.closest(selector);
        if (!card) return;
        if (name !== "dragover") card.classList.remove("drop-target");
        if (name === "dragleave" || !valid(current) || !current.ready || current.busy ||
            source() == null || !e.dataTransfer.types.includes(mime)) return;
        e.preventDefault();
        if (name === "dragover") {
          e.dataTransfer.dropEffect = "copy";
          card.classList.add("drop-target");
        } else if (e.dataTransfer.getData(mime) === String(source())) drop(card);
      });
    }
    receive(panel,"[data-cloud-slot]",reloadedProfileDragType,dragged,node=>{
      const slot = dragged();
      run(c=>save(c,slot,Number(node.dataset.cloudSlot)));
    });
    receive(onboard,"[data-reloaded-slot]",type,()=>panel.dragged?.slot,node=>{
      const card = panel.dragged;
      panel.dragged = null;
      run(c=>load(c,card,Number(node.dataset.reloadedSlot)));
    });
  }
  return {open,disconnect,paint};
})();
