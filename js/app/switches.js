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

// Normalize display and search only. Keep the factory brand and every calibration variant intact.
function switchBrandLabel(brand, name) {
  if (/^(kaihua|kailh|凯华)$/i.test(brand) || (brand === "other" && /^Kailh\b/i.test(name))) return "Kailh";
  return brand;
}

function switchBrandAliases(brand) {
  return brand === "Kailh" ? ["KaiHua", "凯华"] : [];
}

function switchCatalogEntries(catalog) {
  return validateSwitchCatalog(catalog).switches.map(({ vendor, display = {}, image, ...firmware }) => {
    const name = display.name || vendor.name;
    const brand = switchBrandLabel(display.brand || vendor.group || vendor.brand, name);
    return {
      ...firmware,
      vendorId: vendor.id,
      originalName: vendor.name,
      name,
      brand,
      aliases: [...(display.aliases || []), ...switchBrandAliases(brand)],
      color: display.color || vendor.color || "",
      image: display.image || image || "",
    };
  });
}

const SWITCH_EXTENSION_PATH = "assets/hall-effect-switches/extensions.json";

function extendedSwitchEntries(catalog, base) {
  const invalid = () => { throw new Error("⟦imports.unavailable⟧"); };
  if (catalog?.schema !== 1 || catalog.device !== AE64_USB || !catalog.sources) invalid();
  const used = new Set(base.map(row => row.axisV2Id));
  const vendors = new Set(base.map(row => row.vendorId));
  const entries = switchCatalogEntries({ schema: 1, device: SWITCH_CATALOG_DEVICE, switches: catalog.switches });
  return entries.map(entry => {
    const { axisV2Id, axisRangeMax, axisCoefficient, sources, inputCurve } = entry;
    if (used.has(axisV2Id) || vendors.has(entry.vendorId) || axisV2Id < 4096 ||
        axisRangeMax < 1000 || axisRangeMax > 5000 || axisCoefficient < 4096 ||
        !Array.isArray(sources) || !sources.length) invalid();
    vendors.add(entry.vendorId);
    const boards = sources.map(usb => {
      const info = catalog.sources[usb];
      if (!/^[a-f0-9]{4}:[a-f0-9]{4}$/.test(usb) || usb === AE64_USB ||
          typeof info?.label !== "string" || !info.label || /[⟦⟧¦]/.test(info.label) ||
          !Number.isInteger(info.shared) || !Number.isInteger(info.matched) ||
          info.shared < 1 || info.matched < 0 || info.matched > info.shared ||
          (info.matched < info.shared) !== Boolean(info.model) ||
          Boolean(info.model) !== Boolean(inputCurve)) invalid();
      return { ...info, usb };
    });
    const origin = boards[0];
    if (origin.model) {
      const { offsetUm, multiplier, validation } = origin.model;
      if (!Array.isArray(inputCurve) || inputCurve.length !== 2 || !inputCurve.every(switchUInt16) ||
          !Number.isInteger(offsetUm) || !Number.isFinite(multiplier) || multiplier <= 0 ||
          inputCurve[0] + offsetUm !== axisRangeMax || Math.round(inputCurve[1] * multiplier) !== axisCoefficient ||
          (validation !== null && (!Number.isFinite(validation?.rmsUm) || !Number.isFinite(validation?.worstUm)))) invalid();
    }
    const result = { ...entry, origin, boards, scope: origin.model ? "converted" : "shared" };
    if (origin.model) for (const board of boards) {
      const variant = switchForBoard(result, board.usb);
      const check = board.model.validation;
      if (!Number.isInteger(variant.axisRangeMax) || variant.axisRangeMax < 1000 || variant.axisRangeMax > 5000 ||
          !switchUInt16(variant.axisCoefficient) || variant.axisCoefficient < 4096 ||
          (check !== null && (!Number.isFinite(check?.rmsUm) || !Number.isFinite(check?.worstUm) || check.rmsUm < 0 || check.worstUm < check.rmsUm))) invalid();
    }
    return result;
  });
}

function switchForBoard(entry, usb) {
  if (!entry?.origin?.model || !usb) return entry;
  const origin = entry.boards.find(source => source.usb === usb);
  if (!origin) return null;
  const { offsetUm, multiplier } = origin.model;
  return { ...entry, origin,
    axisRangeMax: entry.inputCurve[0] + offsetUm,
    axisCoefficient: Math.round(entry.inputCurve[1] * multiplier) };
}

function switchForSettings(entry, settings) {
  if (!entry?.origin || !settings) return entry;
  const matches = item => item && Number(settings.axisRangeMax) === item.axisRangeMax &&
    Number(settings.axisCoefficient) === item.axisCoefficient;
  if (entry.origin.model) {
    const preferred = switchForBoard(entry, state.switchDonor);
    if (matches(preferred)) return preferred;
    for (const board of entry.boards) {
      const variant = switchForBoard(entry, board.usb);
      if (matches(variant)) return variant;
    }
    return null;
  }
  return matches(entry) ? entry : null;
}

function switchDonorPicker() {
  const sources = new Map();
  for (const row of state.switchCatalog) {
    if (row.scope === "converted")
      for (const board of row.boards) sources.set(board.usb, board);
  }
  const options = [...sources.values()].sort((a, b) => b.shared - a.shared || a.label.localeCompare(b.label));
  return `<label class="switch-donor">⟦imports.board⟧ <select id="switchDonor">
    <option value="">⟦imports.best⟧</option>
    ${options.map(b => `<option value="${b.usb}" ${state.switchDonor === b.usb ? "selected" : ""}>${esc(b.label)} · ${b.usb} · ${b.matched}/${b.shared}</option>`).join("")}
  </select></label>`;
}


function verifyStagedSwitch(desired) {
  const entry = switchCatalogEntry(desired.axisV2Id, desired);
  if (!entry || entry.axisRangeMax !== desired.axisRangeMax ||
      entry.axisCoefficient !== desired.axisCoefficient)
    throw new Error("⟦imports.invalid⟧");
}

function switchSourceNote(entry) {
  if (!entry?.origin) return "";
  const { label, shared, matched, model } = entry.origin;
  const summary = `⟦imports.source¦${label}¦${matched}¦${shared}⟧`;
  if (!model) return summary;
  const validation = model.validation;
  const result = validation
    ? `⟦imports.error¦${validation.rmsUm}¦${validation.worstUm}⟧`
    : "⟦imports.uncertain⟧";
  return `${summary} · ${entry.inputCurve[0]} → ${entry.axisRangeMax} µm · C ${entry.inputCurve[1]} → ${entry.axisCoefficient} · ${result}`;
}

function switchSelectorControls() {
  const selected = selectedKey(),
    performance = state.profile.performance[selected.id],
    current = switchCatalogEntry(performance.axisV2Id, performance),
    currentPending =
      connected() &&
      ["idle", "loading"].includes(state.switchAssignmentsStatus) &&
      !state.hardware.performance.has(selected.id) &&
      !state.dirty.performance.has(selected.id),
    query = state.switchSearch.trim().toLowerCase(),
    scope = state.switchScope || "ae64",
    rows = state.switchCatalog.filter(entry => scope === "ae64" ? entry.scope !== "converted" : entry.scope === scope)
      .map(entry => switchForBoard(entry, scope === "converted" ? state.switchDonor : "")).filter(Boolean),
    brands = [...new Set(rows.map((entry) => entry.brand))].sort(
      (a, b) => a.localeCompare(b),
    ),
    visible = rows.filter((entry) => {
      const inBrand = state.switchBrand === "all" || entry.brand === state.switchBrand,
        haystack = [entry.name, entry.originalName, entry.brand, ...entry.aliases,
          ...(entry.boards || []).flatMap(board => [board.label, board.usb])]
          .join(" ")
          .toLowerCase();
      return inBrand && (/^#?\d{4,5}$/.test(query)
        ? entry.axisV2Id === Number(query.replace("#", "")) : !query || haystack.includes(query));
    });
  if (state.switchCatalogStatus === "loading")
    return `${selectedCard()}<div class="switch-catalog-state"><span class="spinner"></span><b>⟦switchCatalogLoading⟧</b></div>`;
  if (state.switchCatalogStatus === "error")
    return `${selectedCard()}<div class="switch-catalog-state error"><b>⟦switchCatalogUnavailable⟧</b><small>${esc(state.switchCatalogError || "⟦switchCatalogLoadFailed⟧")}</small></div>`;
  const cards = visible
    .map((entry) => {
      const active = current?.axisV2Id === entry.axisV2Id && (!entry.origin ||
        (current.axisRangeMax === entry.axisRangeMax && current.axisCoefficient === entry.axisCoefficient)),
        photo = entry.image ? `<img src="${esc(entry.image)}" alt="${esc(entry.name)}" loading="lazy" decoding="async" data-switch-image>` : "",
        placeholder = `<i class="switch-placeholder" data-switch-image-placeholder ${photo ? "hidden" : ""}><span></span></i>`,
        original = entry.name !== entry.originalName
          ? `<small title="⟦pages.VendorName⟧">${esc(entry.originalName)}</small>`
          : "";
      const note = entry.origin ? esc(`⟦imports.warning⟧ ${switchSourceNote(entry)}`) : "";
      const warning = note ? `<span class="switch-warning" role="img" aria-label="${note}" data-tooltip="${note}">⚠️</span>` : "";
      return `<button class="switch-catalog-card ${active ? "active" : ""}" style="--switch-color:${esc(entry.color || "var(--mint)")}" type="button" data-axis-v2-id="${entry.axisV2Id}" aria-pressed="${active}"><span class="switch-card-media">${photo}${placeholder}</span><span class="switch-card-copy"><b>${esc(entry.name)}</b>${original}<em>⟦mpt.Mm2¦${entry.brand === "other" ? "⟦reference.other⟧" : esc(entry.brand)}¦${(entry.axisRangeMax / 1000).toFixed(3)}⟧</em></span>${warning}<span class="switch-card-status">${active ? "⟦reference.selected⟧" : `⟦pages.Id¦${entry.axisV2Id}⟧`}</span></button>`;
    })
    .join("");
  const readStatus = connected() && state.switchAssignmentsStatus !== "ready"
    ? `<div class="switch-assignment-read ${state.switchAssignmentsStatus}"><span class="spinner"></span><div><b>${state.switchAssignmentsStatus === "error" ? "⟦pages.SomeAssignmentsCouldNotBeRead⟧" : "⟦pages.ReadingAllSwitchAssignments⟧"}</b><small>${state.switchAssignmentsStatus === "error" ? esc(state.switchAssignmentsError) : "⟦pages.TheKeyboardMapWillUpdateOnceSelectingIndividual⟧"}</small></div></div>`
    : "";
  return `<div class="switch-selection-row">
    ${selectedCard()}
    <div class="switch-selector-summary"><div><span>⟦pages.CurrentSwitchProfile⟧</span><b>${currentPending ? "⟦pages.Reading⟧" : current ? esc(current.name) : `⟦pages.UnknownAxis¦${Number(performance.axisV2Id) || 0}⟧`}</b><small>${currentPending ? "⟦pages.LoadingTheSelectedKeySSwitchRecordFrom⟧" : current ? `⟦pages.MmTravelCoefficient¦${esc(current.brand)}¦${(current.axisRangeMax / 1000).toFixed(3)}¦${current.axisCoefficient}⟧` : "⟦pages.TheKeyboardReportedAxisIdIsNotPresent⟧"}</small>${current?.origin ? `<small class="switch-source">${esc(switchSourceNote(current))}</small>` : ""}</div><span class="badge ${current ? "ready" : "experimental"}">⟦fn-lighting.Selected⟧ ${selectedKeyIds().length}</span></div>
  </div>
  ${readStatus}${switchReferencePanel()}${switchSections(scope)}<div class="switch-catalog-toolbar"><input class="search-input" id="switchSearch" type="search" placeholder="⟦switchSearch⟧" value="${esc(state.switchSearch)}"><div class="switch-brand-tabs" role="tablist" aria-label="⟦pages.MagneticSwitchBrand⟧"><button type="button" data-switch-brand="all" class="${state.switchBrand === "all" ? "active" : ""}">⟦pages.All⟧ <span>${rows.length}</span></button>${brands.map((brand) => `<button type="button" data-switch-brand="${esc(brand)}" class="${state.switchBrand === brand ? "active" : ""}">${brand === "other" ? "⟦reference.other⟧" : esc(brand)} <span>${rows.filter((entry) => entry.brand === brand).length}</span></button>`).join("")}</div></div><div class="switch-catalog-grid">${cards || '<div class="switch-catalog-empty"><b>⟦switchNoMatches⟧</b><small>⟦tryBrandSearch⟧</small></div>'}</div><div id="switchOriginTip" role="tooltip" popover="auto"></div><div class="switch-selector-note"><b>⟦firmwareBehavior⟧</b><span>⟦pages.SelectingAProfileStagesItsDetailedAxisId⟧</span></div>`;
}

function bindSwitchSelector() {
  bindSwitchReference();
  bindSwitchWarnings();
  document.querySelector("#switchDonor")?.addEventListener("change", event => {
    state.switchDonor = event.target.value;
    state.switchBrand = "all";
    state.switchSearch = "";
    render();
  });
  document
    .querySelector("#switchSearch")
    ?.addEventListener("input", (event) => {
      state.switchSearch = event.target.value;
      render();
      const search = document.querySelector("#switchSearch");
      search?.focus();
      search?.setSelectionRange(search.value.length, search.value.length);
    });
  document.querySelectorAll("[data-switch-scope]").forEach(button =>
    button.addEventListener("click", () => {
      state.switchScope = button.dataset.switchScope;
      state.switchBrand = "all";
      state.switchSearch = "";
      render();
    }),
  );
  document.querySelectorAll("[data-switch-brand]").forEach((button) =>
    button.addEventListener("click", () => {
      state.switchBrand = button.dataset.switchBrand;
      render();
    }),
  );
  document.querySelectorAll("[data-axis-v2-id]").forEach((button) =>
    button.addEventListener("click", () =>
      assignSwitchProfile(Number(button.dataset.axisV2Id)),
    ),
  );
  document.querySelectorAll("[data-switch-image]").forEach((image) => {
    const showPlaceholder = () => {
      image.hidden = true;
      const placeholder = image.parentElement?.querySelector(
        "[data-switch-image-placeholder]",
      );
      if (placeholder) placeholder.hidden = false;
    };
    image.addEventListener("error", showPlaceholder, { once: true });
    if (image.complete && !image.naturalWidth) showPlaceholder();
  });
}

function bindSwitchWarnings() {
  const tip = document.querySelector("#switchOriginTip");
  if (!tip?.showPopover) {
    document.querySelectorAll(".switch-warning").forEach(icon => {
      icon.title = icon.dataset.tooltip;
      icon.addEventListener("click", event => {
        event.stopPropagation();
        showToast(translatePatternValue(icon.dataset.tooltip));
      });
    });
    return;
  }
  let activeIcon;
  const hide = () => {
    activeIcon = null;
    tip.hidePopover();
  };
  function show(icon) {
    activeIcon = icon;
    tip.textContent = icon.dataset.tooltip;
    tip.showPopover();
    const box = icon.getBoundingClientRect();
    const x = Math.min(window.innerWidth - tip.offsetWidth - 12, box.right - tip.offsetWidth / 2);
    const top = box.top - tip.offsetHeight - 8;
    tip.style.left = Math.max(12, x) + "px";
    tip.style.top = (top >= 8 ? top : box.bottom + 8) + "px";
  }
  const grid = tip.previousElementSibling;
  grid.addEventListener("scroll", () => {
    if (!activeIcon) return;
    // Focusing a card can scroll it into view just after pointerover or focusin.
    const area = grid.getBoundingClientRect();
    const box = activeIcon.getBoundingClientRect();
    if (box.bottom > area.top && box.top < area.bottom &&
        (activeIcon.matches(":hover") || activeIcon.closest("button")?.matches(":focus-visible"))) show(activeIcon);
    else hide();
  }, { passive: true });
  grid.addEventListener("keydown", event => {
    if (event.key === "Escape") hide();
  });
  grid.addEventListener("pointerover", event => {
    const icon = event.target.closest(".switch-warning");
    if (icon) show(icon);
  });
  grid.addEventListener("pointerout", event => {
    if (event.target.closest(".switch-warning")) hide();
  });
  grid.addEventListener("focusin", event => {
    const icon = event.target.querySelector(".switch-warning");
    if (icon && event.target.matches(":focus-visible")) show(icon);
  });
  grid.addEventListener("focusout", hide);
  grid.addEventListener("click", event => {
    const icon = event.target.closest(".switch-warning");
    if (icon) {
      event.stopPropagation();
      show(icon);
    }
  }, true);
}

function switchSections(scope) {
  const tabs = [["ae64", "⟦imports.catalog⟧"], ["shared", "⟦imports.shared⟧"], ["converted", "⟦imports.converted⟧"]];
  if (!state.switchCatalog.some(row => row.origin))
    return state.switchExtensionError ? '<p class="switch-source-warning">⟦imports.unavailable⟧</p>' : "";
  const count = id => state.switchCatalog.filter(row => id === "ae64" ? row.scope !== "converted" : row.scope === id).length;
  const hint = scope === "shared" ? "⟦imports.exactNote⟧" : scope === "converted" ? "⟦imports.modelNote⟧" : "";
  return `<div class="switch-scopes" role="group" aria-label="⟦imports.scope⟧">${tabs.map(([value, title]) =>
    `<button type="button" class="button secondary" data-switch-scope="${value}" aria-pressed="${scope === value}">${title} <span>${count(value)}</span></button>`
  ).join("")}</div>${scope === "converted" ? switchDonorPicker() : ""}${hint ? `<p class="switch-source-warning">${hint}</p>` : ""}`;
}


async function loadSwitchCatalog() {
  state.switchCatalogStatus = "loading";
  state.switchCatalogError = "";
  try {
    const response = await fetch(SWITCH_CATALOG_PATH);
    if (!response.ok) throw new Error(`⟦switches.SwitchCatalogHttp¦${response.status}⟧`);
    state.switchCatalog = switchCatalogEntries(await response.json());
    state.switchExtensionError = false;
    try {
      const extra = await fetch(SWITCH_EXTENSION_PATH);
      if (!extra.ok) throw new Error("⟦imports.unavailable⟧");
      const rows = extendedSwitchEntries(await extra.json(), state.switchCatalog);
      state.switchCatalog.push(...rows);
    } catch {
      state.switchExtensionError = true;
      state.switchScope = "ae64";
      state.switchBrand = "all";
    }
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
    const extension = !linked && local.get(id)?.origin ? local.get(id) : null;
    const title = entry?.name || extension?.name || name;
    const label = switchBrandLabel(brand === "other" && extension ? extension.brand : brand, title);
    const search = [title, name, brand, label, ...switchBrandAliases(label), entry?.brand, ...(entry?.aliases || extension?.aliases || []), id].join(" ").toLowerCase();
    return { id, name, title, brand: entry && entry.brand !== label && label !== "other" ? label + " / " + entry.brand : entry?.brand || label, group, travelUm, search,
      image: entry?.image || extension?.image || (image ? "assets/hall-effect-switches/images/" + image : "") };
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
  module.exports = { SWITCH_CATALOG_PATH, SWITCH_CATALOG_DEVICE, switchColor, validateSwitchCatalog, switchReferenceIndex, switchCatalogEntries, extendedSwitchEntries, switchForBoard };
