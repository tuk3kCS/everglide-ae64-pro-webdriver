"use strict";

const SWITCH_CATALOG_PATH = "assets/hall-effect-switches/catalog.json";
const SWITCH_CATALOG_DEVICE = Object.freeze({ boardId: "0030000a", vendorId: "1ca6", productId: "300a" });
const switchUInt16 = (value) => Number.isInteger(value) && value > 0 && value <= 0xffff;
const switchColor = (value) => typeof value === "string" && /^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(value);
const switchImagePath = (value) => typeof value === "string" &&
  /^assets\/(?:images\/he_switch_images|hall-effect-switches\/images)\/(?:[a-z\d_. -]+\/)*[a-z\d_. -]+\.(?:png|jpe?g|webp)$/i.test(value) &&
  !value.split("/").some((part) => part === "." || part === "..");

function validateSwitchCatalog(catalog) {
  if (catalog?.schema !== 1 || !Object.entries(SWITCH_CATALOG_DEVICE).every(([key, value]) => catalog.device?.[key] === value) ||
    !Array.isArray(catalog.switches) || !catalog.switches.length)
    throw new Error("⟦switches.InvalidAe64ProSwitchCatalog⟧");
  const ids = new Set();
  for (const entry of catalog.switches) {
    const { axisV2Id, axisRangeMax, axisCoefficient, vendor, display, image } = entry || {};
    if (![axisV2Id, axisRangeMax, axisCoefficient].every(switchUInt16) || ids.has(axisV2Id))
      throw new Error(`⟦switches.InvalidOrDuplicateFirmwareValuesForSwitch¦${axisV2Id}⟧`);
    ids.add(axisV2Id);
    if (!Number.isSafeInteger(vendor?.id) || vendor.id <= 0 || typeof vendor.name !== "string" || !vendor.name.trim() ||
      typeof vendor.brand !== "string" || !vendor.brand.trim() || (vendor.group !== undefined && typeof vendor.group !== "string") ||
      (vendor.color !== undefined && !switchColor(vendor.color)) || (image !== undefined && !switchImagePath(image)))
      throw new Error(`⟦switches.InvalidVendorOrArtworkDataForSwitch¦${axisV2Id}⟧`);
    if (display !== undefined && (!display || typeof display !== "object" || Array.isArray(display) ||
      Object.keys(display).some((key) => !["name", "brand", "aliases", "color", "image"].includes(key)) ||
      ["name", "brand"].some((key) => display[key] !== undefined && (typeof display[key] !== "string" || !display[key].trim())) ||
      (display.aliases !== undefined && (!Array.isArray(display.aliases) || !display.aliases.every((item) => typeof item === "string" && item.trim()))) ||
      (display.color !== undefined && !switchColor(display.color)) || (display.image !== undefined && !switchImagePath(display.image))))
      throw new Error(`⟦switches.InvalidDisplayDataForSwitch¦${axisV2Id}⟧`);
  }
  return catalog;
}

function switchCatalogEntries(catalog) {
  return validateSwitchCatalog(catalog).switches.map(({ vendor, display = {}, image, ...firmware }) => ({
    ...firmware,
    originalName: vendor.name,
    name: display.name || vendor.name,
    brand: display.brand || vendor.group || vendor.brand,
    aliases: display.aliases || [],
    color: display.color || vendor.color || "",
    image: display.image || image || "",
  }));
}

async function loadSwitchCatalog() {
  state.switchCatalogStatus = "loading";
  state.switchCatalogError = "";
  try {
    const response = await fetch(SWITCH_CATALOG_PATH);
    if (!response.ok) throw new Error(`⟦switches.SwitchCatalogHttp¦${response.status}⟧`);
    state.switchCatalog = switchCatalogEntries(await response.json());
    state.switchCatalogStatus = "ready";
  } catch (error) {
    state.switchCatalog = [];
    state.switchCatalogStatus = "error";
    state.switchCatalogError = error.message;
  }
  if (state.page === "performance") render();
  return state.switchCatalog;
}

// Compatibility is reference material only. Never pass a record from this
// document to switchCatalogEntries(), assignSwitchProfile() or a HID writer.
const SWITCH_REFERENCE_PATH = "assets/hall-effect-switches/compatibility.json";
const AE64_USB = SWITCH_CATALOG_DEVICE.vendorId + ":" + SWITCH_CATALOG_DEVICE.productId;

function switchReferenceIndex(data, catalog) {
  const reject = () => { throw new Error("⟦reference.unavailable⟧"); };
  if (data?.schema !== 1 || !Array.isArray(data.keyboards) || !Array.isArray(data.profiles) ||
      !Array.isArray(data.groups) || !data.profiles.length) reject();
  const local = new Map(catalog.map(row => [row.axisV2Id, row]));
  const labels = new Map(), boardIds = new Map();
  for (const { usb, board, name, model, alias } of data.keyboards) {
    if (!/^[a-f0-9]{4}:[a-f0-9]{4}$/.test(usb) || labels.has(usb) ||
        !/^[a-f0-9]{8}$/.test(board) || (usb === AE64_USB && board !== SWITCH_CATALOG_DEVICE.boardId) ||
        (name && (typeof name !== "string" || !/^C\d+P\d+$/.test(model)))) reject();
    boardIds.set(usb, board);
    const fallback = alias ? "≈ " + alias + " · USB " + usb : "USB " + usb;
    labels.set(usb, name ? name + " · " + model : fallback);
  }
  if (!labels.has(AE64_USB)) reject();
  const keyboards = [...labels].sort((a, b) => a[1].localeCompare(b[1]));
  const groups = data.groups.map(usb => {
    if (!Array.isArray(usb) || !usb.length || new Set(usb).size !== usb.length ||
        usb.some(id => !labels.has(id))) reject();
    const names = usb.map(id => labels.get(id)).sort((a, b) => a.localeCompare(b));
    return { usb, names, search: names.concat(usb, usb.map(id => boardIds.get(id))).join(" ").toLowerCase() };
  });
  const seen = new Set();
  const rows = data.profiles.map(({ id, name, brand, support, travelUm, local: linked, image }) => {
    const group = groups[support], entry = linked === true ? local.get(id) : null;
    if (!switchUInt16(id) || seen.has(id) || typeof name !== "string" || !name.trim() ||
        typeof brand !== "string" || !Number.isInteger(support) || !group || (linked !== undefined && linked !== true) || !switchUInt16(travelUm) ||
        (image && !new RegExp("^xsyd-" + id + "\\.(?:png|jpg|webp)$").test(image)) ||
        (group.usb.includes(AE64_USB) && !linked) || Boolean(entry) !== Boolean(linked) ||
        (entry && (entry.originalName !== name || entry.axisRangeMax !== travelUm))) reject();
    seen.add(id);
    const title = entry?.name || name;
    const search = [title, name, brand, entry?.brand, ...(entry?.aliases || []), id].join(" ").toLowerCase();
    return { id, name, title, brand: entry && entry.brand !== brand && brand !== "other" ? brand + " / " + entry.brand : entry?.brand || brand, group, travelUm, search,
      image: entry?.image || (image ? "assets/hall-effect-switches/images/" + image : "") };
  });
  rows.sort((a, b) => Number(a.group.usb.includes(AE64_USB)) - Number(b.group.usb.includes(AE64_USB)) ||
    a.brand.localeCompare(b.brand) || a.title.localeCompare(b.title));
  return { keyboards, rows };
}

function switchReferencePanel() {
  return `<details class="switch-reference" id="switchReference" ${state.referenceOpen ? "open" : ""}>
    <summary>⟦reference.title⟧</summary>
    <div class="reference-body"></div>
  </details>`;
}

function bindSwitchReference() {
  const panel = document.querySelector("#switchReference");
  const body = panel?.querySelector?.(".reference-body");
  if (!body) return;
  const text = value => esc(localeLiteral(value));
  const pageSize = 24;
  const display = ({ keyboards, rows }) => {
    body.innerHTML = `<p>⟦reference.explain⟧ ⟦reference.alias⟧</p>
      <div class="reference-filters">
        <input type="search" class="search-input" placeholder="⟦reference.search⟧" aria-label="⟦reference.search⟧">
        <select aria-label="⟦reference.keyboard⟧">
          <option value="">⟦reference.all⟧</option>
          ${keyboards.map(([usb, label]) => `<option value="${usb}">${text(label)}</option>`).join("")}
        </select>
      </div>
      <div class="reference-meta"><span aria-live="polite"></span>
        <button type="button" class="button secondary" data-prev>⟦reference.prev⟧</button>
        <button type="button" class="button secondary" data-next>⟦reference.next⟧</button>
      </div><div class="reference-results"></div>`;
    const filter = body.querySelector("select"), search = body.querySelector("input");
    const prev = body.querySelector("[data-prev]"), next = body.querySelector("[data-next]");
    search.value = state.referenceSearch;
    filter.value = state.referenceKeyboard;
    const draw = (offset) => {
      state.referenceSearch = search.value;
      state.referenceKeyboard = filter.value;
      const query = search.value.trim().toLowerCase();
      const exactId = /^#?\d{4,5}$/.test(query) ? Number(query.replace("#", "")) : 0;
      const hits = rows.filter(row => (!filter.value || row.group.usb.includes(filter.value)) &&
        (exactId ? row.id === exactId : !query || row.search.includes(query) || row.group.search.includes(query)));
      state.referenceOffset = offset < hits.length ? offset : 0;
      const start = state.referenceOffset, end = Math.min(hits.length, start + pageSize);
      prev.disabled = !start;
      next.disabled = end === hits.length;
      body.querySelector(".reference-meta span").textContent = hits.length
        ? `⟦reference.count¦${start + 1}¦${end}¦${hits.length}⟧` : "⟦switchNoMatches⟧";
      const list = body.querySelector(".reference-results");
      list.innerHTML = hits.slice(start, end).map(({ title, name, brand, id, travelUm, group, image }) => {
        const names = group.names.map(text);
        if (filter.value) {
          const chosen = text(filter.selectedOptions[0].textContent);
          const pos = names.indexOf(chosen);
          if (pos > 0) names.unshift(...names.splice(pos, 1));
        }
        const devices = names.length > 2
          ? `<details><summary>${names.slice(0, 2).join(", ")} · +${names.length - 2}</summary>${names.slice(2).join(", ")}</details>`
          : names.join(", ");
        return `<article>
          <div>${image ? `<img src="${esc(image)}" alt="" width="44" height="44" loading="lazy">` : ""}
            <div><b>${text(title)}</b> ${name !== title ? text(name) : ""}
            <small>${brand === "other" ? "⟦reference.other⟧" : text(brand)} · #${id} · ${(travelUm / 1000).toFixed(3)} mm</small></div></div>
          <div>${devices}</div></article>`;
      }).join("");
      list.scrollTop = 0;
      translateRenderedContent(body);
    };
    search.oninput = filter.onchange = () => draw(0);
    next.onclick = () => draw(state.referenceOffset + pageSize);
    prev.onclick = () => draw(Math.max(0, state.referenceOffset - pageSize));
    draw(state.referenceOffset);
  };
  const open = async () => {
    state.referenceOpen = panel.open;
    if (!panel.open || body.childElementCount) return;
    body.textContent = "⟦switchCatalogLoading⟧";
    translateRenderedContent(body);
    try {
      state.referenceRequest ||= fetch(SWITCH_REFERENCE_PATH).then(response => {
        if (!response.ok) throw new Error("⟦reference.unavailable⟧");
        return response.json();
      }).then(data => switchReferenceIndex(data, state.switchCatalog));
      const index = await state.referenceRequest;
      if (panel.isConnected && !body.childElementCount) display(index);
    } catch {
      state.referenceRequest = null;
      body.textContent = "⟦reference.unavailable⟧";
      translateRenderedContent(body);
    }
  };
  panel.ontoggle = open;
  if (panel.open) open();
}


if (typeof module !== "undefined" && module.exports)
  module.exports = { SWITCH_CATALOG_PATH, SWITCH_CATALOG_DEVICE, switchColor, validateSwitchCatalog, switchReferenceIndex, switchCatalogEntries };
