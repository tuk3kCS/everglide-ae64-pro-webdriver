"use strict";
const $ = selector => document.querySelector(selector);
const size = 50;
const slotList = text => (text?.match(/\{[0-9]+\}/g) || []).sort().join(" ");
const section = key => key.includes(".") ? key.split(".")[0] : "common";
const cellId = (code, key) => code + "/" + key;
let languages, codes, keys, version, original, page = 0, visible = [];
let working = false, conflict = false, timer, error = "", loaded = false;
const pending = new Map(), historyStack = [], invalid = new Map();
const node = (type, text) => {
  const el = document.createElement(type);
  if (text !== undefined) el.textContent = text;
  return el;
};
function read(code, key) {
  return languages[code].values[key] ?? "";
}
function issue(key) {
  if (!read("en", key).trim()) return "English cannot be empty.";
  const expected = slotList(original.en.values[key]);
  for (const code of codes) {
    const value = read(code, key);
    if (value && !value.trim()) return code + " contains only spaces.";
    if (value && slotList(value) !== expected)
      return code + (expected ? " needs " + expected : " has an unexpected placeholder.");
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) return "Remove control characters.";
  }
  return "";
}
function validate(key) {
  const message = issue(key);
  if (message) invalid.set(key, message);
  else invalid.delete(key);
}
function updateStatus() {
  const problem = error || (invalid.size ? "Check placeholders or empty source text in " + invalid.size + " row(s). Autosave is paused." : "");
  $("#notice").textContent = problem;
  $("#notice").hidden = !problem;
  const label = $("#status");
  label.dataset.state = problem ? "error" : working || pending.size ? "pending" : "ok";
  label.textContent = problem ? "Needs attention" : working ? "Saving…" : pending.size ? pending.size + " unsaved" : "All changes saved";
  $("#save").disabled = !pending.size || working || conflict || !!invalid.size;
  $("#undo").disabled = !historyStack.length || working || conflict;
  $("#reload").disabled = working;
}
function highlight() {
  for (const field of document.querySelectorAll("textarea")) {
    const {code, key} = field.dataset;
    const cell = field.parentElement;
    const message = invalid.get(key);
    cell.classList.toggle("dirty", pending.has(cellId(code, key)));
    const bad = message && (message.startsWith(code + " ") || code === "en");
    cell.classList.toggle("invalid", !!bad);
    field.setAttribute("aria-invalid", String(!!bad));
    cell.dataset.error = bad ? message : "";
  }
  updateStatus();
}
function mark(code, key, text) {
  const values = languages[code].values;
  values[key] = text || (key === "grammar.pluralSuffix" ? "" : null);
  pending.set(cellId(code, key), {code, key, text});
  validate(key);
  if (!conflict) error = "";
  highlight();
  clearTimeout(timer);
  if (!conflict && !invalid.size) timer = setTimeout(save, 700);
}
async function save() {
  clearTimeout(timer);
  if (conflict || working || invalid.size || !pending.size) return;
  const edits = [...pending.values()];
  working = true;
  error = "";
  updateStatus();
  try {
    const response = await fetch("/save", {
      method: "POST", headers: {"Content-Type": "application/json", "X-AE64-Editor":"1"},
      body: JSON.stringify({version, edits})
    });
    const result = await response.json();
    if (!response.ok) {
      conflict = response.status === 409;
      throw new Error(result.error || "Save failed.");
    }
    version = result.version;
    for (const edit of edits) {
      const id = cellId(edit.code, edit.key);
      if (pending.get(id) === edit) pending.delete(id);
    }
    if (pending.size) timer = setTimeout(save, 300);
  } catch (e) {
    error = e.message + (conflict ? " Copy any unsaved text before reloading." : " Your edits are still here.");
  } finally {
    working = false;
    highlight();
  }
}
function rows() {
  const query = $("#search").value.trim().toLowerCase(), group = $("#group").value;
  const filter = $("#filter").value, targets = visible.filter(code => code !== "en");
  return keys.filter(key => {
    if (group && section(key) !== group) return false;
    if (filter === "issues" && !invalid.has(key)) return false;
    if (filter === "edited" && !codes.some(c => read(c,key) !== (original[c].values[key] ?? ""))) return false;
    if (filter === "missing" && !targets.some(c => languages[c].values[key] == null)) return false;
    if (filter === "same" && !targets.some(c => read(c,key) === read("en",key))) return false;
    return !query || key.toLowerCase().includes(query) || visible.some(c => read(c,key).toLowerCase().includes(query));
  });
}
function fieldFor(code, key) {
  const field = node("textarea");
  field.rows = 2;
  field.value = read(code, key);
  field.dataset.code = field.lang = code;
  field.dataset.key = key;
  field.setAttribute("aria-label", languages[code].name + " / " + key);
  field.placeholder = key === "grammar.pluralSuffix" ? "Intentionally empty" : "English fallback";
  let session;
  field.onfocus = () => { session = null; };
  field.oninput = () => {
    if (!session || historyStack.at(-1) !== session) {
      session = {code, key, text: read(code, key)};
      historyStack.push(session);
    }
    mark(code, key, field.value);
  };
  return field;
}
function render(reset = false) {
  if (!loaded) return;
  if (reset) page = 0;
  const selected = $("#language").value;
  visible = selected ? ["en", selected] : codes;
  const matches = rows(), total = matches.length;
  page = Math.max(0, Math.min(page, Math.ceil(total / size) - 1));
  const start = page * size;
  const header = node("tr");
  header.append(node("th", "String key"));
  for (const code of visible) {
    const th = node("th", languages[code].name);
    th.append(node("span", code));
    header.append(th);
  }
  $("thead").replaceChildren(header);
  const fragment = document.createDocumentFragment();
  for (const key of matches.slice(start, start + size)) {
    const tr = node("tr"), th = node("th");
    th.scope = "row";
    th.title = key;
    th.append(node("b", section(key)), document.createTextNode(key.includes(".") ? key.slice(key.indexOf(".")+1) : key));
    tr.append(th);
    for (const code of visible) {
      const td = node("td");
      td.append(fieldFor(code, key));
      tr.append(td);
    }
    fragment.append(tr);
  }
  $("tbody").replaceChildren(fragment);
  $("#empty").hidden = !!total;
  $("#counts").textContent = (total ? (start+1) + "–" + Math.min(start+size,total) + " of " : "") +
    total.toLocaleString("en") + " rows  ·  " + visible.length + " languages";
  $("#page").textContent = "Page " + (page+1) + " of " + Math.max(1,Math.ceil(total/size));
  $("#prev").disabled = !page;
  $("#next").disabled = start+size >= total;
  $(".scroll").scrollTop = 0;
  highlight();
}
async function load() {
  if (working || (pending.size && !confirm("Discard unsaved edits and reload languages.xml?"))) return;
  clearTimeout(timer);
  working = true;
  $("main").inert = true;
  $("#reload").disabled = true;
  try {
    const response = await fetch("/catalog");
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not load languages.xml");
    ({languages, version} = result);
    original = structuredClone(languages);
    codes = ["en", ...Object.keys(languages).filter(c => c !== "en")];
    keys = Object.keys(languages.en.values);
    pending.clear();
    invalid.clear();
    historyStack.length = 0;
    conflict = false;
    error = "";
    for (const key of keys) validate(key);
    $("#language").replaceChildren(new Option("All languages", ""));
    for (const c of codes.slice(1)) $("#language").add(new Option(languages[c].name, c));
    $("#group").replaceChildren(new Option("All sections", ""));
    for (const name of [...new Set(keys.map(section))].sort()) $("#group").add(new Option(name, name));
    loaded = true;
    render(true);
  } catch (e) { error = e.message; }
  finally { working = false; $("main").inert = false; updateStatus(); }
}
function clearFilters() {
  for (const field of document.querySelectorAll("input,select")) field.value = "";
  render(true);
}
$("#save").onclick = save;
$("#reload").onclick = load;
$("#clear").onclick = clearFilters;
$("#undo").onclick = () => {
  const edit = historyStack.pop();
  if (!edit) return;
  mark(edit.code, edit.key, edit.text);
  if (!rows().includes(edit.key) || !visible.includes(edit.code)) clearFilters();
  page = Math.floor(rows().indexOf(edit.key) / size);
  render();
  document.querySelector('textarea[data-key="' + edit.key + '"][data-code="' + edit.code + '"]')?.focus();
};
$("#search").oninput = () => render(true);
for (const select of document.querySelectorAll("select")) select.onchange = () => render(true);
$("#prev").onclick = () => { page--; render(); };
$("#next").onclick = () => { page++; render(); };
document.addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    save();
  } else if (event.key === "/" && !event.target.matches("textarea,input,select")) {
    event.preventDefault();
    $("#search").focus();
  }
});
window.addEventListener("beforeunload", event => {
  if (working || pending.size) {
    event.preventDefault();
    event.returnValue = "";
  }
});
load();
