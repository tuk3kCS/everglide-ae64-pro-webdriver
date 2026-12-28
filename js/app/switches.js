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
  // Match the UR prefix without reclassifying TTC Uranus.
  if (/^UR\b/i.test(name)) return "UR Studio";
  if (/^OKT\b/i.test(name)) return "OKT";
  if (/^Huano\b/i.test(name)) return "Huano";
  if (/^Ou?temu\b/i.test(name)) return "Outemu";
  if (/^(kaihua|kailh|凯华)$/i.test(brand) || (brand === "other" && /^Kailh\b/i.test(name))) return "Kailh";
  return brand;
}

function switchBrandAliases(brand) {
  if (brand === "Outemu") return ["Otemu", "高特"];
  return brand === "Kailh" ? ["KaiHua", "凯华"] : [];
}

function switchCatalogEntries(catalog) {
  return validateSwitchCatalog(catalog).switches.map(({ vendor, display = {}, image, ...firmware }) => {
    const name = display.name || vendor.name;
    const brand = switchBrandLabel(display.brand || vendor.group || vendor.brand, name);
    return {
      ...firmware,
      vendorId: vendor.id,
      flux: vendor.magneticFlux,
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

// A donor can have a fitted model even when the selected curve is unchanged.
// These two 3.42 mm listings have uncertain identity. Keep existing settings
// readable, but never substitute them for native #13665 and #13681.
const ambiguousSwitchIds = new Set([22752, 22768]);

function switchProfileScope(entry) {
  if (!entry.origin) return "ae64";
  if (ambiguousSwitchIds.has(entry.axisV2Id)) return "unsupported";
  const { matched, shared } = entry.origin;
  if (entry.inputCurve && (entry.axisRangeMax !== entry.inputCurve[0] ||
      entry.axisCoefficient !== entry.inputCurve[1])) return "converted";
  if (matched === shared) return "shared";
  return shared >= 30 && matched * 100 >= shared * 95 ? "high" : "unsupported";
}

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
    const result = { ...entry, origin, boards };
    result.scope = switchProfileScope(result);
    if (origin.model) for (const board of boards) {
      const variant = switchForBoard(result, board.usb);
      const check = board.model.validation;
      if (!Number.isInteger(board.model.offsetUm) || !Number.isFinite(board.model.multiplier) ||
          board.model.multiplier <= 0 || !Number.isInteger(variant.axisRangeMax) || variant.axisRangeMax < 1000 || variant.axisRangeMax > 5000 ||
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
  const variant = { ...entry, origin,
    axisRangeMax: entry.inputCurve[0] + offsetUm,
    axisCoefficient: Math.round(entry.inputCurve[1] * multiplier) };
  variant.scope = switchProfileScope(variant);
  return variant;
}

function switchForSettings(entry, settings) {
  if (!entry?.origin || !settings) return entry;
  const matches = item => item && Number(settings.axisRangeMax) === item.axisRangeMax &&
    Number(settings.axisCoefficient) === item.axisCoefficient;
  if (entry.origin.model) {
    const preferred = switchForBoard(entry, state.switchDonor);
    // The keyboard stores only a triple. A source filter cannot demote an
    // already saved curve when a weaker donor happens to use the same values.
    if (matches(preferred) && preferred.scope !== "unsupported") return preferred;
    if (matches(entry)) return entry;
    for (const board of entry.boards) {
      const variant = switchForBoard(entry, board.usb);
      if (matches(variant)) return variant;
    }
    return null;
  }
  return matches(entry) ? entry : null;
}

function showsSwitchSources(groups) {
  return groups.has("high") || groups.has("converted") || groups.has("unsupported");
}

function switchDonorPicker() {
  const sources = new Map();
  for (const row of state.switchCatalog) {
    if (row.origin?.model && !ambiguousSwitchIds.has(row.axisV2Id))
      for (const board of row.boards) sources.set(board.usb, board);
  }
  const options = [...sources.values()].sort((a, b) => b.shared - a.shared || a.label.localeCompare(b.label));
  return `<label class="switch-donor">⟦imports.board⟧ <select id="switchDonor" data-keyboard-input="allow">
    <option value="">⟦imports.best⟧</option>
    ${options.map(b => `<option value="${b.usb}" ${state.switchDonor === b.usb ? "selected" : ""}>${esc(b.label)} · ${b.usb} · ${b.matched}/${b.shared}</option>`).join("")}
  </select></label>`;
}


function verifyStagedSwitch(desired) {
  const entry = switchCatalogEntry(desired.axisV2Id, desired);
  if (!entry || entry.scope === "unsupported" || entry.axisRangeMax !== desired.axisRangeMax ||
      entry.axisCoefficient !== desired.axisCoefficient)
    throw new Error("⟦imports.invalid⟧");
}

function switchSourceNote(entry) {
  if (!entry?.origin) return "";
  const { label, shared, matched, model } = entry.origin;
  const summary = `⟦imports.source¦${label}¦${matched}¦${shared}⟧`;
  if (entry.scope === "unsupported") return switchUnverifiedReason(entry);
  if (!model || entry.scope === "high") return summary;
  const validation = model.validation;
  const result = validation
    ? `⟦imports.error¦${validation.rmsUm}¦${validation.worstUm}⟧`
    : "⟦imports.uncertain⟧";
  return `${summary} · ${entry.inputCurve[0]} → ${entry.axisRangeMax} µm · C ${entry.inputCurve[1]} → ${entry.axisCoefficient} · ${result}`;
}

// Reference records have no assignable axisV2Id, even when the same switch
// has a different calibration in the AE64 catalog. Only reuse display data.
function unsupportedSwitchEntries(records, assignable) {
  const ids = new Set(assignable.map(row => row.axisV2Id));
  const vendors = new Map(assignable.map(row => [row.vendorId, row]));
  return records.map(({ id, vendorId, originalName, brand, travelUm, coefficient, flux, boards }) => {
    if (!switchUInt16(id) || ids.has(id) || !switchUInt16(travelUm) || !switchUInt16(coefficient) ||
        !Number.isInteger(vendorId) || !Number.isFinite(flux) || typeof originalName !== "string" ||
        typeof brand !== "string" || !Array.isArray(boards) || !boards.length ||
        boards.some(board => !/^[a-f0-9]{4}:[a-f0-9]{4}$/.test(board.usb) || typeof board.label !== "string"))
      throw new Error("⟦imports.unavailable⟧");
    ids.add(id);
    const related = vendors.get(vendorId);
    return { scope: "unsupported", id, originalName, travelUm, coefficient, flux, boards,
      relatedId: related?.axisV2Id, name: related?.name || originalName,
      brand: related?.brand || switchBrandLabel(brand, originalName),
      color: related?.color, image: related?.image, aliases: related?.aliases || [] };
  });
}

const SWITCH_GROUPS = [
  ["ae64", "⟦imports.catalog⟧", "⟦imports.catalogHelp⟧"],
  ["shared", "⟦imports.shared⟧", "⟦imports.sharedHelp⟧"],
  ["high", "⟦imports.high⟧", "⟦imports.highHelp⟧"],
  ["converted", "⟦imports.converted⟧", "⟦imports.convertedHelp⟧"],
  ["unsupported", "⟦imports.unsupported⟧", "⟦imports.unsupportedHelp⟧"],
];

function switchScopeLabel(entry) {
  return SWITCH_GROUPS.find(([scope]) => scope === (entry.scope ?? "ae64"))[1];
}

function switchUnverifiedReason(entry) {
  if (ambiguousSwitchIds.has(entry.axisV2Id ?? entry.id)) return "⟦imports.ambiguous⟧";
  if (entry.origin) return "⟦imports.weak⟧";
  return entry.relatedId ? `⟦imports.variant¦${entry.relatedId}⟧` : "⟦imports.unmatched⟧";
}

// Count each switch once, independent of source filters and calibration variants.
function switchBrandGroups(catalog) {
  const counts = new Map();
  for (const { brand } of catalog) counts.set(brand, (counts.get(brand) || 0) + 1);
  // The two Mount Tai models have a dedicated UGAMING filter.
  return brand => brand === "UGAMING" || counts.get(brand) > 2 ? brand : "other";
}

// The generator orders each model family by source priority. A donor can
// change its calibration, so compare the resolved values on every render.
function uniqueSwitchRows(rows, groups, current = null) {
  const byId = new Map(rows.map(row => [row.axisV2Id ?? row.id, row]));
  const hidden = new Set();
  for (const group of groups) {
    const preferred = new Map();
    for (const id of group) {
      const row = byId.get(id);
      if (!row) continue;
      const travel = row.axisRangeMax ?? row.travelUm;
      const coefficient = row.axisCoefficient ?? row.coefficient;
      if (!switchUInt16(travel) || !switchUInt16(coefficient)) continue;
      const curve = travel * 65536 + coefficient;
      const previous = preferred.get(curve);
      const selected = current?.axisV2Id === id && current.axisRangeMax === travel &&
        current.axisCoefficient === coefficient && row.scope !== "unsupported";
      if (previous === undefined || selected ||
          (byId.get(previous).scope === "unsupported" && row.scope !== "unsupported")) {
        if (previous !== undefined) hidden.add(previous);
        preferred.set(curve, id);
      } else hidden.add(id);
    }
  }
  return rows.filter(row => !hidden.has(row.axisV2Id ?? row.id));
}

// Resolve the source before counting or filtering. Only the resulting curve
// determines whether the card is an estimate, an import, or view-only.
function switchSourceRows(donor = state.switchDonor) {
  const rows = [];
  for (const item of state.switchCatalog) {
    const entry = ambiguousSwitchIds.has(item.axisV2Id) ? item : switchForBoard(item, donor);
    if (!entry) continue;
    if (entry.scope !== "unsupported") {
      rows.push(entry);
      continue;
    }
    const { axisV2Id: id, axisRangeMax: travelUm, axisCoefficient: coefficient, ...info } = entry;
    rows.push({ ...info, id, travelUm, coefficient, boards: ambiguousSwitchIds.has(id) ? info.boards : [info.origin] });
  }
  return rows.concat(state.unsupportedSwitches);
}

function switchScopeRows(sources = switchSourceRows()) {
  const rows = sources.filter(entry => state.switchScopes.has(entry.scope ?? "ae64"));
  const groupFor = switchBrandGroups(state.switchCatalog);
  return rows.map(entry => ({ ...entry, brandGroup: groupFor(entry.brand) }));
}

// A shared SVG keeps the housing unchanged and inherits only the stem color.
function switchPlaceholder(color) {
  const style = switchColor(color) ? ` style="--switch-stem:${color}"` : "";
  return `<svg class="switch-placeholder" viewBox="0 0 395 410" aria-hidden="true"${style}>
    <use href="assets/hall-effect-switches/images/placeholder_switch.svg#switch"></use>
  </svg>`;
}

function switchArtwork(entry, lazy = false) {
  if (!entry?.image) return switchPlaceholder(entry?.color);
  return `<img src="${esc(entry.image)}" alt="" data-switch-image="${esc(entry.color || "")}"${lazy ? ' loading="lazy" decoding="async"' : ""}>`;
}

// Capture errors from lazily loaded cards and dynamically paged reference rows.
if (typeof document !== "undefined") document.addEventListener("error", ({ target }) => {
  if (target.matches?.("img[data-switch-image]"))
    target.outerHTML = switchPlaceholder(target.dataset.switchImage);
}, true);

// A catalog detail can have multiple modeled curves. Compare the entire staged triple.
function selectedSwitchSummary() {
  const ids = selectedKeyIds();
  if (!ids.length) return { current: null, summary: "" };
  if (connected() && ids.some(id => !state.hardware.performance.has(id) && !state.switchAssignmentKeys.has(id))) {
    const message = ["loading","idle"].includes(state.switchAssignmentsStatus)
      ? "⟦pages.Reading⟧" : "⟦pages.SomeAssignmentsCouldNotBeRead⟧";
    return { current: null, summary: `<b>${message}</b>` };
  }
  const profiles = ids.map(id => state.profile.performance[id]);
  const variants = new Set(profiles.map(p => [p.axisV2Id, p.axisRangeMax, p.axisCoefficient].join("/")));
  if (variants.size > 1)
    return { current: null, summary: `<b>⟦selection.mixedSwitches¦${variants.size}⟧</b>` };
  const settings = profiles[0];
  const current = switchCatalogEntry(settings.axisV2Id, settings);
  const image = `<span class="switch-card-media">${switchArtwork(current)}</span>`;
  if (!current) return { current: null, summary: `${image}<b>⟦pages.UnknownAxis¦${Number(settings.axisV2Id) || 0}⟧</b>` };
  const source = switchScopeLabel(current);
  const states = typeof inspectorCalibration === "function" ? new Set(ids.map(inspectorCalibration)) : new Set();
  const status = [...states][0];
  const calibration = ids.some(id => state.switchAssignmentKeys.has(id))
    ? "⟦selection.recalibrate⟧"
    : states.size === 1 && status != null ? calibrationStatusMeta(status).label : "";
  return { current, summary: `${image}<div class="switch-profile-copy">
    <b>${esc(current.name)}</b>
    <small>⟦pages.MmTravelCoefficient¦${current.brand === "other" ? "⟦reference.other⟧" : esc(current.brand)}¦${(current.axisRangeMax / 1000).toFixed(3)}¦${current.axisCoefficient}⟧ · ${source}${calibration ? " · " + calibration : ""}</small>
    ${current.origin ? `<small class="switch-source">${esc(switchSourceNote(current))}</small>` : ""}
  </div>` };
}

function switchSelectorControls() {
  const { current, summary } = selectedSwitchSummary(),
    query = state.switchSearch.trim().toLowerCase(),
    sources = switchSourceRows(),
    candidates = switchScopeRows(sources),
    deduplicate = items => state.hideSwitchDuplicates ? uniqueSwitchRows(items, state.switchDuplicateGroups, current) : items,
    brands = [...new Set(candidates.map((entry) => entry.brandGroup))].sort(
      (a, b) => Number(a === "other") - Number(b === "other") || a.localeCompare(b),
    ),
    matches = !query ? candidates : candidates.filter((entry) => {
      const haystack = [entry.brand, entry.name, entry.originalName, ...entry.aliases,
          ...(entry.boards || []).flatMap(board => [board.label, board.usb])]
          .join(" ")
          .toLowerCase();
      return /^#?\d{4,5}$/.test(query)
        ? (entry.axisV2Id ?? entry.id) === Number(query.replace("#", "")) : haystack.includes(query);
    }),
    rows = deduplicate(matches),
    visible = state.switchBrand === "all" ? rows : deduplicate(matches.filter(entry => entry.brandGroup === state.switchBrand));
  if (state.switchCatalogStatus === "loading")
    return `${selectionContext()}<div class="switch-catalog-state"><span class="spinner"></span><b>⟦switchCatalogLoading⟧</b></div>`;
  if (state.switchCatalogStatus === "error")
    return `${selectionContext()}<div class="switch-catalog-state error"><b>⟦switchCatalogUnavailable⟧</b><small>${esc(state.switchCatalogError || "⟦switchCatalogLoadFailed⟧")}</small></div>`;
  const cards = visible
    .map((entry) => {
      const media = `<span class="switch-card-media">${switchArtwork(entry, true)}</span>`,
        coefficient = entry.axisCoefficient ?? entry.coefficient,
        brand = entry.brand === "other" ? "⟦reference.other⟧" : esc(entry.brand),
        travel = ((entry.axisRangeMax ?? entry.travelUm) / 1000).toFixed(3),
        curve = `<em title="⟦pages.MmTravelCoefficient¦${brand}¦${travel}¦${coefficient}⟧">${brand}<br>⟦diagnostics.Mm¦${travel}⟧ · C&nbsp;${coefficient}</em>`,
        original = entry.name !== entry.originalName
          ? `<small title="⟦pages.VendorName⟧">${esc(entry.originalName)}</small>`
          : "";
      if (entry.scope === "unsupported") {
        const keyboards = esc(`⟦imports.listedBy⟧ (${entry.boards.length})\n${entry.boards.map(switchBoardLabel).join("\n")}`);
        return `<button class="switch-catalog-card switch-inspect" type="button" data-inspect-id="${entry.id}" aria-haspopup="dialog" style="--switch-color:${esc(entry.color || "var(--mint)")}">
          ${media}
          <span class="switch-card-copy"><b>${esc(entry.name)}</b>${original}
          ${curve}
          <small>⟦imports.unsupported⟧</small></span>
          <span class="switch-warning" role="img" aria-label="${keyboards}" data-tooltip="${keyboards}" data-origin="unsupported">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
              <rect x="1.5" y="5" width="21" height="14" rx="2.5"/>
              <path d="M5 9h.2m3.2 0h.2m3.2 0h.2m3.2 0h.2m3.2 0h.2M5 12h.2m3.2 0h.2m3.2 0h.2m3.2 0h.2m3.2 0h.2M8 15h8"/>
            </svg>
          </span>
          <span class="switch-card-status">⟦pages.Id¦${entry.id}⟧</span>
        </button>`;
      }
      const active = current !== null && current.axisV2Id === entry.axisV2Id && (!entry.origin ||
        (current.axisRangeMax === entry.axisRangeMax && current.axisCoefficient === entry.axisCoefficient));
      const estimated = entry.scope === "converted";
      const high = entry.scope === "high";
      const notice = estimated ? "⟦imports.converted⟧\n⟦imports.estimateWarning⟧"
        : high ? "⟦imports.high⟧\n⟦imports.highWarning⟧" : "⟦imports.shared⟧\n⟦imports.warning⟧";
      const note = entry.origin ? esc(`${notice}\n${switchSourceNote(entry)}`) : "";
      const converted = estimated && state.switchScopes.size > 1
        ? '<small class="switch-converted">⟦imports.converted⟧</small>' : "";
      const warning = note ? `<span class="switch-warning" role="img" aria-label="${note}" data-tooltip="${note}" data-origin="${entry.scope}">${estimated ? "!" : high ? "≈" : "⚠️"}</span>` : "";
      return `<button class="switch-catalog-card ${active ? "active" : ""}" style="--switch-color:${esc(entry.color || "var(--mint)")}" type="button" data-axis-v2-id="${entry.axisV2Id}" aria-pressed="${active}">${media}<span class="switch-card-copy"><b>${esc(entry.name)}</b>${original}${curve}${converted}</span>${warning}<span class="switch-card-status">${active ? "⟦reference.selected⟧" : `⟦pages.Id¦${entry.axisV2Id}⟧`}</span></button>`;
    })
    .join("");
  const hasSources = state.switchCatalog.some(row => row.origin);
  const readStatus = connected() && state.switchAssignmentsStatus !== "ready"
    ? `<div class="switch-assignment-read ${state.switchAssignmentsStatus}"><span class="spinner"></span><div><b>${state.switchAssignmentsStatus === "error" ? "⟦pages.SomeAssignmentsCouldNotBeRead⟧" : "⟦pages.ReadingAllSwitchAssignments⟧"}</b><small>${state.switchAssignmentsStatus === "error" ? esc(state.switchAssignmentsError) : "⟦pages.TheKeyboardMapWillUpdateOnceSelectingIndividual⟧"}</small></div></div>`
    : "";
  return `<div class="switch-selection-row">
    <div class="switch-selector-summary" aria-label="⟦pages.CurrentSwitchProfile⟧">${summary}${selectionContext()}</div>
  </div>
  ${readStatus}${switchSections(sources, deduplicate, hasSources)}
  <div class="switch-catalog-toolbar" data-keyboard-input="allow" ${state.switchScopes.size ? "" : "hidden"}>
    <div class="switch-brand-tabs" role="group" aria-label="⟦pages.MagneticSwitchBrand⟧">
      ${["all", ...brands].map(brand => {
        const label = brand === "all" ? "⟦pages.All⟧" : brand === "other" ? "⟦reference.other⟧" : esc(brand);
        const active = state.switchBrand === brand;
        const count = brand === "all" ? rows.length : rows.filter(entry => entry.brandGroup === brand).length;
        return `<button type="button" data-switch-brand="${esc(brand)}" aria-pressed="${active}" class="${active ? "active" : ""}">${label} <span>${count}</span></button>`;
      }).join("")}
    </div>
  </div>
  <div class="switch-catalog-grid">${!state.switchScopes.size ? '<div class="switch-catalog-empty">⟦imports.empty⟧</div>' :
    cards || '<div class="switch-catalog-empty"><b>⟦switchNoMatches⟧</b><small>⟦tryBrandSearch⟧</small></div>'}</div><div id="switchOriginTip" role="tooltip" popover="auto"></div>
  <dialog id="switchInspection" data-keyboard-input="allow" class="app-dialog compact-dialog" aria-labelledby="switchInspectionName">
    <form method="dialog">
      <span class="eyebrow">⟦imports.unsupported⟧</span>
      <h2 id="switchInspectionName"></h2>
      <p data-specs></p><p data-reason></p>
      <strong>⟦reference.keyboard⟧</strong><ul></ul>
      <div class="dialog-actions"><button class="button secondary" autofocus>⟦close⟧</button></div>
    </form>
  </dialog>
  <div class="switch-selector-note"><b>⟦firmwareBehavior⟧</b><span>⟦pages.SelectingAProfileStagesItsDetailedAxisId⟧</span></div>
  ${hasSources && showsSwitchSources(state.switchScopes) ? switchDonorPicker() : ""}
  ${switchReferencePanel()}`;
}

function switchBoardLabel({ usb, label }) {
  return label === "USB " + usb ? label : `${label} · ${usb}`;
}

function inspectSwitch(id) {
  const entry = switchSourceRows().find(row => row.scope === "unsupported" && row.id === id);
  if (!entry) return;
  const dialog = document.querySelector("#switchInspection");
  dialog.querySelector("h2").textContent = `${entry.name} · #${id}`;
  const brand = entry.brand === "other" ? "⟦reference.other⟧" : localeLiteral(entry.brand);
  dialog.querySelector("[data-specs]").textContent = translatePatternValue(
    `⟦pages.MmTravelCoefficient¦${brand}¦${(entry.travelUm / 1000).toFixed(3)}¦${entry.coefficient}⟧ · ⟦imports.flux¦${entry.flux}⟧`);
  dialog.querySelector("[data-reason]").textContent = translatePatternValue(switchUnverifiedReason(entry));
  dialog.querySelector("ul").replaceChildren(...entry.boards.map(board => {
    const li = document.createElement("li");
    li.textContent = switchBoardLabel(board);
    return li;
  }));
  dialog.showModal();
}

function bindSwitchSelector() {
  bindSwitchReference();
  bindSwitchWarnings();
  document.querySelector("#hideSwitchDuplicates")?.addEventListener("change", event => {
    state.hideSwitchDuplicates = event.target.checked;
    render();
    document.querySelector("#hideSwitchDuplicates")?.focus({ preventScroll: true });
  });
  document.querySelector("#switchDonor")?.addEventListener("change", event => {
    state.switchDonor = event.target.value;
    // A different source can turn an unchanged curve into an estimate or a
    // view-only record. Reveal the selected source even if its group was off.
    if (state.switchDonor) {
      for (const entry of switchSourceRows()) {
        if (entry.origin?.usb === state.switchDonor && !ambiguousSwitchIds.has(entry.id))
          state.switchScopes.add(entry.scope);
      }
    }
    state.switchBrand = "all";
    state.switchSearch = "";
    render();
    document.querySelector("#switchDonor")?.focus({ preventScroll: true });
  });
  document
    .querySelector("#switchSearch")
    ?.addEventListener("input", (event) => {
      const { value, selectionStart, selectionEnd } = event.target;
      state.switchSearch = value;
      render();
      const search = document.querySelector("#switchSearch");
      search?.focus({ preventScroll: true });
      search?.setSelectionRange(selectionStart, selectionEnd);
    });
  document.querySelectorAll("[data-switch-scope]").forEach(button =>
    button.addEventListener("click", () => {
      const group = button.dataset.switchScope;
      if (group === "all") {
        state.switchScopes = allSwitchesShown() ? new Set() : new Set(SWITCH_GROUPS.map(([id]) => id));
        state.switchBrand = "all";
        state.switchSearch = "";
        state.switchDonor = "";
      } else {
        if (!state.switchScopes.delete(group)) state.switchScopes.add(group);
        if (!showsSwitchSources(state.switchScopes)) state.switchDonor = "";
        if (state.switchBrand !== "all" && !switchScopeRows().some(row => row.brandGroup === state.switchBrand))
          state.switchBrand = "all";
      }
      render();
      document.querySelector(`[data-switch-scope="${group}"]`)?.focus({ preventScroll: true });
    }),
  );
  document.querySelectorAll("[data-switch-brand]").forEach((button) =>
    button.addEventListener("click", () => {
      state.switchBrand = button.dataset.switchBrand;
      render();
      document.querySelector('[data-switch-brand][aria-pressed="true"]')?.focus({ preventScroll: true });
    }),
  );
  document.querySelectorAll("[data-inspect-id]").forEach(button =>
    button.addEventListener("click", () => inspectSwitch(Number(button.dataset.inspectId))));
  document.querySelectorAll("[data-axis-v2-id]").forEach((button) =>
    button.addEventListener("click", () =>
      assignSwitchProfile(Number(button.dataset.axisV2Id)),
    ),
  );
}

function bindSwitchWarnings() {
  const tip = document.querySelector("#switchOriginTip");
  const scopes = document.querySelectorAll("[data-switch-scope][aria-description]");
  if (!tip?.showPopover) {
    scopes.forEach(button => { button.title = button.getAttribute("aria-description"); });
    document.querySelectorAll(".switch-warning").forEach(icon => {
      icon.title = icon.dataset.tooltip;
      if (icon.dataset.origin === "unsupported") return;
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
    const scope = icon.dataset.switchScope;
    tip.dataset.origin = scope || icon.dataset.origin;
    tip.classList.remove("switch-board-list");
    tip.textContent = scope
      ? icon.firstChild.textContent.trim() + "\n" + icon.getAttribute("aria-description")
      : icon.dataset.tooltip;
    tip.showPopover();
    if (icon.dataset.origin === "unsupported" && tip.scrollHeight > tip.clientHeight)
      tip.classList.add("switch-board-list");
    const box = icon.getBoundingClientRect();
    const x = Math.min(window.innerWidth - tip.offsetWidth - 12, box.left + (box.width - tip.offsetWidth) / 2);
    const top = box.top - tip.offsetHeight - 8;
    tip.style.left = Math.max(12, x) + "px";
    const below = Math.min(box.bottom + 8, window.innerHeight - tip.offsetHeight - 8);
    tip.style.top = Math.max(8, top >= 8 ? top : below) + "px";
  }
  scopes.forEach(button => {
    button.addEventListener("pointerenter", event => {
      if (event.pointerType !== "touch") show(button);
    });
    button.addEventListener("focus", () => {
      if (button.matches(":focus-visible")) show(button);
    });
    const dismiss = () => { if (activeIcon === button) hide(); };
    button.addEventListener("pointerleave", dismiss);
    button.addEventListener("blur", dismiss);
    button.addEventListener("keydown", event => { if (event.key === "Escape") dismiss(); });
  });
  const grid = tip.previousElementSibling;
  grid.addEventListener("scroll", () => {
    if (!activeIcon || activeIcon.dataset.switchScope) return;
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
    // A tap on the keyboard icon opens the card's full, scrollable list.
    if (icon?.dataset.origin === "unsupported") return hide();
    if (icon) {
      event.stopPropagation();
      show(icon);
    }
  }, true);
}

// All first clears narrower filters. Once the full list is shown, it clears the selection.
function allSwitchesShown() {
  return SWITCH_GROUPS.every(([id]) => state.switchScopes.has(id)) &&
    state.switchBrand === "all" && !state.switchSearch.trim() && !state.switchDonor;
}

function switchSections(sources, deduplicate, hasSources) {
  const groups = state.switchScopes;
  const search = groups.size
    ? `<input class="search-input" id="switchSearch" type="search" aria-label="⟦switchSearch⟧" placeholder="⟦switchSearch⟧" value="${esc(state.switchSearch)}">`
    : "";
  if (!hasSources)
    return (state.switchExtensionError ? '<p class="switch-source-warning">⟦imports.unavailable⟧</p>' : "") + search;
  const counts = { all: deduplicate(state.switchDonor ? switchSourceRows("") : sources).length };
  // Cross-category duplicates only compete within the selected categories.
  const selected = deduplicate(sources.filter(entry => groups.has(entry.scope ?? "ae64")));
  for (const [id] of SWITCH_GROUPS) {
    const inGroup = entry => (entry.scope ?? "ae64") === id;
    counts[id] = groups.has(id) ? selected.filter(inGroup).length : deduplicate(sources.filter(inGroup)).length;
  }
  const buttons = [["all", "⟦pages.All⟧"], ...SWITCH_GROUPS].map(([id, label, help]) => {
    const active = id === "all" ? allSwitchesShown() : groups.has(id);
    return `<button type="button" class="button secondary" data-switch-scope="${id}"${help ? ` aria-description="${help}"` : ""} aria-pressed="${active}">${label} <span>${counts[id]}</span></button>`;
  }).join("");
  const hint = groups.has("converted") || state.switchDonor ? "⟦imports.modelNote⟧" : groups.size === 1 && groups.has("shared") ? "⟦imports.exactNote⟧" : "";
  return `<div class="switch-scopes" role="group" data-keyboard-input="allow" aria-label="⟦imports.scope⟧">${buttons}
    <div class="switch-scope-tools">
      ${search}
      <label class="switch-duplicates" title="⟦imports.duplicateHint⟧"><input id="hideSwitchDuplicates" type="checkbox" ${state.hideSwitchDuplicates ? "checked" : ""}>⟦imports.hideDuplicates⟧</label>
    </div>
  </div>
    ${hint ? `<p class="switch-source-warning">${hint}</p>` : ""}`;
}

async function loadSwitchCatalog() {
  state.switchCatalogStatus = "loading";
  state.switchCatalogError = "";
  try {
    const response = await fetch(SWITCH_CATALOG_PATH);
    if (!response.ok) throw new Error(`⟦switches.SwitchCatalogHttp¦${response.status}⟧`);
    state.switchCatalog = switchCatalogEntries(await response.json());
    state.unsupportedSwitches = [];
    state.switchDuplicateGroups = [];
    state.switchExtensionError = false;
    try {
      const extra = await fetch(SWITCH_EXTENSION_PATH);
      if (!extra.ok) throw new Error("⟦imports.unavailable⟧");
      const data = await extra.json();
      const rows = extendedSwitchEntries(data, state.switchCatalog);
      state.unsupportedSwitches = unsupportedSwitchEntries(data.unsupported || [], state.switchCatalog.concat(rows));
      if (Array.isArray(data.duplicateGroups) &&
          data.duplicateGroups.every(group => Array.isArray(group) && group.every(switchUInt16)))
        state.switchDuplicateGroups = data.duplicateGroups;
      state.switchCatalog.push(...rows);
    } catch {
      state.switchExtensionError = true;
      state.switchScopes = new Set(["ae64"]);
      state.switchDonor = "";
      state.switchSearch = "";
      state.switchBrand = "all";
    }
    state.switchCatalogStatus = "ready";
  } catch (error) {
    state.switchCatalog = [];
    state.switchCatalogStatus = "error";
    state.switchCatalogError = error.message;
  }
  if (state.page === "performance" || state.page === "overview") render();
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
  // An alternate calibration can omit the brand prefix in its original name.
  const vendors = new Map(catalog.map(row => [row.vendorId, row]));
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
  const rows = data.profiles.map(({ id, vendor, name, brand, support, travelUm, local: linked, image }) => {
    const group = groups[support], entry = linked === true ? local.get(id) : null;
    if (!switchUInt16(id) || seen.has(id) || typeof name !== "string" || !name.trim() ||
        typeof brand !== "string" || !Number.isInteger(support) || !group || (linked !== undefined && linked !== true) || !switchUInt16(travelUm) ||
        (image && !new RegExp("^xsyd-" + id + "\\.(?:png|jpg|webp)$").test(image)) ||
        (group.usb.includes(AE64_USB) && !linked) || Boolean(entry) !== Boolean(linked) ||
        (entry && (entry.originalName !== name || entry.axisRangeMax !== travelUm))) reject();
    seen.add(id);
    const extension = !linked && local.get(id)?.origin ? local.get(id) : null;
    const title = entry?.name || extension?.name || name;
    const label = extension?.brand || switchBrandLabel(brand, vendors.get(vendor)?.name ?? title);
    const search = [title, name, brand, label, ...switchBrandAliases(label), entry?.brand, ...(entry?.aliases || extension?.aliases || []), id].join(" ").toLowerCase();
    return { id, name, title, brand: entry && entry.brand !== label && label !== "other" ? label + " / " + entry.brand : entry?.brand || label, group, travelUm, search,
      color: entry?.color || extension?.color || vendors.get(vendor)?.color,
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
      list.innerHTML = hits.slice(start, end).map(row => {
        const { title, name, brand, id, travelUm, group } = row;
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
          <div>${switchArtwork(row, true)}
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
  module.exports = { SWITCH_CATALOG_PATH, SWITCH_CATALOG_DEVICE, switchColor, validateSwitchCatalog, switchReferenceIndex, switchCatalogEntries, extendedSwitchEntries, unsupportedSwitchEntries, switchBrandGroups, switchForBoard, switchProfileScope, uniqueSwitchRows };
