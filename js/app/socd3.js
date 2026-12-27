"use strict";

// Match manufacturer SOCDV2 records. Never infer a group from a lone record.
const tripleFeature = {code:"SOCD3", title:"Three-key SOCD", mode:10, color:"#15b59a", ready:true,
  body:"Choose one output from three keys, or cancel overlapping presses."};
const tripleRules = [
  "The newest press wins. Same-scan ties use the firmware’s matrix order.",
  "A wins while held. Otherwise the newest press wins.",
  "B wins while held. Otherwise the newest press wins.",
  "Only a single held key produces output."
];
function canReadTriple() {
  const info=state.hardware.info;
  return connected() && info?.boardId===0x0030000a && info.firmware==="0.1.3.0" && info.runMode===0;
}
function supportsTriple() {
  return canReadTriple() && !AE64Protocol.ENDGAME_013.withoutTriples.includes(state.hardware.info.customFirmware);
}
function continuousRtControl(mode) {
  const info=state.hardware.info;
  if (!connected() || !["0.1.0.0","0.1.3.0"].includes(info?.firmware)) return "";
  return `<label class="switch-row independent-rt-toggle"><span><b>Continuous Rapid Trigger</b>
    <small>Stay armed until full release. When off, moving above the actuation point resets Rapid Trigger.</small></span>
    <input class="toggle" id="continuousRt" type="checkbox" ${Number(mode)===1?"checked":""}></label>`;
}
function tripleIds(anchor,record) {
  return [anchor,...(record.members || record.partners.map(p=>keyAtFirmwarePosition(p.row,p.col)?.id))];
}
function tripleGroup(id,table) {
  const row=table.get(id);
  if(row?.mode!==10) return null;
  const candidates=tripleIds(id,row);
  if(candidates.some(i=>!keys[i]) || new Set(candidates).size!==3) return null;
  // For symmetric policies A/B may be interchangeable. Use a stable physical
  // order so every member leads to the same editor and priority labels.
  for(const anchor of candidates.sort((a,b)=>a-b)) {
    const r=table.get(anchor);
    if(r?.mode!==10 || !tripleRules[r.socdMode] || r.extra>50) continue;
    const d=tripleDraft(anchor,r);
    if(new Set(d.ids).size!==3 || !d.ids.includes(id)) continue;
    if (AE64Protocol.socdTripleRows(d.socdMode).every(({order,mode})=>{
      const first=d.ids[order[0]], mirror=table.get(first);
      return mirror?.mode===10 && mirror.socdMode===mode && mirror.extra===d.extra &&
        order.every((j,i)=>tripleIds(first,mirror)[i]===d.ids[j] && mirror.keycodes[i]===d.keycodes[j]);
    })) return d;
  }
  return null;
}
function tripleOwner(id) {
  for (const [anchor,r] of state.hardware.advancedByKey)
    if (r.mode===10 && tripleIds(anchor,r).includes(id)) return anchor;
  return null;
}
function appendTriple(id,seen,entries) {
  if(seen.has(id)) return;
  const group=tripleGroup(id,state.hardware.advancedByKey), ids=group?.ids || [id];
  ids.forEach(i=>seen.add(i));
  entries.push({feature:tripleFeature,ids,keys:ids.map(i=>keys[i]),staged:false,
    details:group?(supportsTriple()?tripleDetails(group):"Inactive on this firmware · remove to reassign"):"Incomplete group · remove before editing",editable:Boolean(group) && supportsTriple(),
    removing:ids.some(i=>state.dirty.advancedRemovals.has(i))});
}
function tripleDetails(record) {
  return (SOCD_MODES[record.socdMode]?.name || "Unknown strategy") + " · " +
    record.keycodes.map(c=>keycodeLabel(c)).join(" / ") + " · " + record.extra + " ms";
}
function tripleDraft(anchor,record) {
  return {feature:"SOCD3", ids:tripleIds(anchor,record), keycodes:[...record.keycodes],
    socdMode:record.socdMode,extra:record.extra,anchor};
}
function tripleConflict(draft,table) {
  if (!supportsTriple()) return "This firmware does not support three-key SOCD.";
  if (draft.ids.some(id=>!keys[id]) || new Set(draft.ids).size!==3) return "Choose three different keys.";
  const current=draft.anchor===null?null:tripleGroup(draft.anchor,table);
  if (draft.anchor!==null && !current) return "The original group changed. Reload the keyboard.";
  if ([...draft.ids,...(current?.ids||[])].some(id=>state.dirty.advancedRemovals.has(id))) return "Undo the pending removal first.";
  if (!Number.isInteger(draft.extra) || draft.extra<0 || draft.extra>50) return "Delay must be 0 to 50 ms.";
  for (const [id,r] of table) {
    if (current?.ids.includes(id)) continue;
    const occupied=r.mode===10 ? tripleIds(id,r) : [id];
    if (occupied.some(i=>draft.ids.includes(i))) return "One of these keys already has an advanced assignment. Remove it and apply first.";
  }
  if (draft.keycodes.some(c=>!Number.isInteger(c)||c<=0||c>4095) || !tripleRules[draft.socdMode])
    return "Select valid keyboard actions and a strategy.";
  return "";
}
function openTriple(anchor=null) {
  if (!supportsTriple()) return;
  const existing=state.hardware.advancedByKey.get(anchor);
  if (existing?.mode===10) state.advancedDraft=tripleGroup(anchor,state.hardware.advancedByKey);
  else if (!restoreStagedAdvanced("SOCD3")) {
    const available=keys.filter(k=>!state.hardware.advancedByKey.has(k.id) && tripleOwner(k.id)===null &&
      defaultKeycode(k)>1 && defaultKeycode(k)<256);
    const preferred=["A","S","D"].map(n=>available.find(k=>k.n===n)).filter(Boolean);
    const members=[...new Set([...preferred,...available])].slice(0,3);
    if (members.length!==3) return showToast("Free three keys first.",true);
    state.advancedDraft={feature:"SOCD3",ids:members.map(k=>k.id),keycodes:members.map(k=>defaultKeycode(k)),
      extra:0,socdMode:0,anchor:null};
  }
  state.socdPickerSlot=state.advancedDraft.anchor===null?0:1;
  renderTriple();
  openDialog(document.querySelector("#socdConfigDialog"));
}
function renderTriple() {
  const d=state.advancedDraft, slot=state.socdPickerSlot;
  const body=document.querySelector("#socdConfigBody");
  document.querySelector("#socdConfigTitle").textContent="Three-key SOCD";
  const group=d.anchor===null?null:tripleGroup(d.anchor,state.hardware.advancedByKey);
  const eligible=k=> {
    const owner=tripleOwner(k.id);
    return group?.ids.includes(k.id) || (owner===null && !state.hardware.advancedByKey.has(k.id));
  };
  const choices=KEYCODE_GROUPS.keyboard.filter(x=>x.code>1 && x.code<256);
  const slots=d.ids.map((id,i)=>{
    const code=d.keycodes[i], locked=i===0 && d.anchor!==null;
    const actions=[...new Set([code,...choices.map(c=>c.code)])].map(c=>
      `<option value="${c}" ${c===code?"selected":""}>${esc(keycodeLabel(c))}</option>`).join("");
    return `<div class="triple-slot"><button type="button" data-triple-slot="${i}" class="button ghost"
      aria-pressed="${i===slot}" ${locked?"disabled":""}>${"ABC"[i]} · ${esc(keys[id]?.n || "?")}</button>
      <label class="field"><span>Output ${"ABC"[i]}</span><select data-triple-output="${i}">${actions}</select></label></div>`;
  }).join("");
  const rules=SOCD_MODES.map((rule,i)=>`<button type="button" class="socd-mode ${i===d.socdMode?"active":""}"
    data-triple-rule="${i}" aria-pressed="${i===d.socdMode}"><b>${rule.name}</b><small>${tripleRules[i]}</small></button>`).join("");
  renderAdvancedEditor(body,`<div class="socd-editor"><p>${d.anchor===null?
    "Select a slot, then a physical key. Each key can send a different output.":
    "Key A identifies this group. Remove this group first to change A."}</p>
    <div class="triple-slots">${slots}</div>
    ${advancedKeyboard({attribute:"triple-key",label:"Three-key SOCD",selected:d.ids,eligible})}
    <div class="socd-mode-grid">${rules}</div>
    <label class="field"><span>Delay (0–50 ms)</span><input id="tripleDelay" type="number" min="0" max="50" step="1" value="${d.extra}"></label>
    <div class="apply-row"><button class="button primary" type="button" id="stageTriple">Stage three-key SOCD</button></div></div>`);
  body.querySelectorAll("[data-triple-slot]").forEach(b=>b.onclick=()=>{
    state.socdPickerSlot=Number(b.dataset.tripleSlot);renderTriple();
  });
  body.querySelectorAll("[data-triple-output]").forEach(b=>b.onchange=()=>{
    d.keycodes[Number(b.dataset.tripleOutput)]=Number(b.value);
  });
  body.querySelectorAll("[data-triple-key]").forEach(b=>b.onclick=()=>{
    const id=Number(b.dataset.tripleKey), other=d.ids.indexOf(id);
    if (id===d.anchor) return;
    if (other>=0) {
      [d.ids[slot],d.ids[other]]=[d.ids[other],d.ids[slot]];
      [d.keycodes[slot],d.keycodes[other]]=[d.keycodes[other],d.keycodes[slot]];
    } else {
      d.ids[slot]=id;
      d.keycodes[slot]=defaultKeycode(keys[id]);
    }
    state.socdPickerSlot=Math.min(2,slot+1);renderTriple();
  });
  body.querySelectorAll("[data-triple-rule]").forEach(b=>b.onclick=()=>{
    d.socdMode=Number(b.dataset.tripleRule);renderTriple();
  });
  body.querySelector("#tripleDelay").oninput=e=>{d.extra=e.target.valueAsNumber;};
  body.querySelector("#stageTriple").onclick=()=>{
    const error=tripleConflict(d,state.hardware.advancedByKey);
    if(error) return showToast(error,true);
    stageAdvancedDraft();
    document.querySelector("#socdConfigDialog").close();
    render();
    showToast("Three-key SOCD staged. Apply changes to save.");
  };
}
function bindTripleEditor() {
  document.querySelector('[data-advanced-config="SOCD3"]')?.addEventListener("click",()=>openTriple());
  document.querySelectorAll("[data-edit-triple]").forEach(button=>button.onclick=()=>openTriple(Number(button.dataset.editTriple)));
}

// Reject stale or overlapping writes before mutating the board, including attempts
// to replace only part of a mirrored group with a single-key assignment.
async function guardTripleEdits(transport,slot) {
  if (!canReadTriple() || (!state.dirty.advanced && !state.dirty.advancedRemovals.size)) return;
  const cached=state.hardware.advancedByKey, current=new Map();
  for (const key of keys) {
    const p=position(key), r=await transport.getAdvancedKey(p);
    if (r.row!==p.row || r.col!==p.col || r.mode===255) throw new Error("Invalid advanced key response.");
    if (r.mode) current.set(key.id,r);
    if ((r.mode===10 || cached.get(key.id)?.mode===10) &&
        JSON.stringify(current.get(key.id))!==JSON.stringify(cached.get(key.id)))
      throw new Error("The onboard SOCD settings changed. Reload the profile before editing.");
  }
  await assertProfileTransferTarget(transport,slot);
  if (!state.dirty.advanced) return;
  const d=state.stagedAdvancedDraft??state.advancedDraft;
  if(d.feature==="SOCD3") {
    const error=tripleConflict(d,current);
    if(error) throw new Error(error);
  } else if(advancedDraftKeyIds(d).some(id=>tripleOwner(id)!==null)) {
    throw new Error("Remove the existing three-key SOCD group and apply first.");
  }
}

async function applyTriple(d,transport,slot) {
  if (!supportsTriple()) throw new Error("This firmware does not support three-key SOCD.");
  const previous=d.anchor===null?[]:tripleGroup(d.anchor,state.hardware.advancedByKey).ids;
  const removed=previous.filter(id=>!d.ids.includes(id));
  const all=[...d.ids,...removed], saved=new Map();
  for(const id of all) saved.set(id,await transport.getPerformance(position(keys[id])));
  await assertProfileTransferTarget(transport,slot);
  const verifySlot=()=>assertProfileTransferTarget(transport,slot);
  for (const id of removed) {
    await verifySlot();
    await transport.clearAdvancedKey(position(keys[id]));
  }
  await transport.setSocdTriple({...d,positions:d.ids.map(id=>position(keys[id]))},verifySlot);
  async function checkGroup() {
    const result=new Map();
    for(const id of all) {
      const p=position(keys[id]), r=await transport.getAdvancedKey(p);
      if (r.row!==p.row || r.col!==p.col || (removed.includes(id) && r.mode!==0))
        throw new Error("Three-key SOCD member readback mismatch. Reload before editing.");
      if(r.mode===10) result.set(id,r);
    }
    const first=result.get(d.ids[0]);
    if(!tripleGroup(d.ids[0],result) || first.extra!==d.extra || first.socdMode!==d.socdMode ||
      !first.keycodes.every((c,i)=>c===d.keycodes[i]) || !tripleIds(d.ids[0],first).every((id,i)=>id===d.ids[i]))
      throw new Error("Three-key SOCD readback mismatch. Reload before editing.");
    return result;
  }
  await checkGroup();
  for(const [id,original] of saved) {
    const p=position(keys[id]), now=await transport.getPerformance(p);
    if(performanceReadbackComparison(original,now,true).valid &&
       original.pressDeadStroke===now.pressDeadStroke && original.releaseDeadStroke===now.releaseDeadStroke) continue;
    await assertProfileTransferTarget(transport,slot);
    await transport.setPerformance(p,{...original,calibrate:now.calibrate,axis:now.axis});
  }
  await transport.saveParameters(SAVE_GROUP.ADVANCED);
  await verifyNativePerformance(transport,slot,all,saved);
  const result=await checkGroup();
  for(const id of removed) state.hardware.advancedByKey.delete(id);
  for(const [id,r] of result) state.hardware.advancedByKey.set(id,r);
  state.hardware.advanced=result.get(d.ids[0]);
  state.advancedDraft=tripleGroup(d.ids[0],result);
}
async function verifyNativePerformance(transport,slot,ids,saved=state.hardware.performance) {
  await assertProfileTransferTarget(transport,slot);
  for(const id of ids) {
    const current=await transport.getPerformance(position(keys[id]));
    if(!performanceReadbackComparison(saved.get(id),current,true).valid)
      throw new Error("Hall settings changed after the save interval on "+keys[id].n+".");
  }
  await assertProfileTransferTarget(transport,slot);
}
