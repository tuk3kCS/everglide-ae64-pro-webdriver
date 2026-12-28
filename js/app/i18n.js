"use strict";

// Resolve catalog references only at the display boundary. Never parse translations
// as HTML or use a reverse lookup against arbitrary profile names or key labels.
// A device name is data, even if it happens to contain our delimiters.
// Only use this at display sites, never in a saved value or an input.value.
function localeLiteral(value) {
  if (typeof value !== "string" || !/[⟦⟧¦]/.test(value)) return value;
  return value.replace(/[⟦⟧¦]/g, char => "⟦.literal¦" + char.charCodeAt(0) + "⟧");
}
function resolveLocaleReferences(value, english, format) {
  if (!english || !value?.includes("⟦")) return value;
  // Work from the inside out. Store resolved values separately so that the
  // translator cannot inject a second reference or break a surrounding one.
  const rendered = [];
  const expand = s => s.replace(/\u0001(\d+)\u0002/g, (_, i) => rendered[i] ?? "");
  let text = value;
  for (let level = 0; level < 16 && text.includes("⟦"); level++) {
    const next = text.replace(/⟦([\w.-]+)((?:¦[^⟧⟦]*)?)⟧/g, (token, key, values) => {
      if (key === ".literal" && /^¦(10214|10215|166)$/.test(values)) {
        return "\u0001" + (rendered.push(String.fromCharCode(Number(values.slice(1)))) - 1) + "\u0002";
      }
      if (!Object.hasOwn(english, key)) return token;
      const args = values ? values.slice(1).split("¦").map(expand) : [];
      return "\u0001" + (rendered.push(format(key, ...args)) - 1) + "\u0002";
    });
    if (next === text) break;
    text = next;
  }
  return expand(text);
}

const AE64Locale = (() => {
  const attributes = ["label", "aria-label", "aria-description", "aria-valuetext", "title", "alt",
    "placeholder", "data-tooltip", "data-hint", "data-title", "data-help", "data-tip"];
  const originals = new WeakMap();
  let catalog = Object.create(null);
  let language = "en";
  let observer;
  let ready;
  const slots = text => [...new Set(text.match(/\{\d+\}/g) || [])].sort().join();
  function parse(source) {
    const xml = new DOMParser().parseFromString(source, "application/xml");
    if (xml.doctype || xml.documentElement.localName !== "translations" || xml.querySelector("parsererror"))
      throw new Error("languages.xml");
    const result = Object.create(null);
    for (const block of xml.documentElement.children) {
      const code = block.getAttribute("code");
      if (!/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(code || "") || result[code])
        throw new Error("languages.xml / " + code);
      const strings = result[code] = Object.create(null);
      strings.languageName = block.getAttribute("name") || code;
      for (const item of block.children) {
        const key = item.getAttribute("key");
        if (item.localName !== "string" || !/^[a-zA-Z0-9_.-]+$/.test(key || "") ||
            item.childElementCount || Object.hasOwn(strings, key))
          throw new Error("languages.xml / " + code + " / " + key);
        // Intentionally empty grammar fragments differ from untranslated entries.
        if (item.getAttribute("empty") === "true") strings[key] = "";
        else if (item.textContent) strings[key] = item.textContent;
      }
    }
    if (!result.en?.language) throw new Error("languages.xml / en");
    for (const [code, strings] of Object.entries(result)) {
      if (code === "en") continue;
      for (const key of Object.keys(strings)) {
        if (key !== "languageName" && (!result.en[key] || slots(strings[key]) !== slots(result.en[key])))
          delete strings[key];
      }
    }
    return result;
  }
  function has(key) { return Object.hasOwn(catalog.en || {}, key); }
  function format(key, ...args) {
    const template = catalog[language]?.[key] ?? catalog.en?.[key];
    if (template == null) return key;
    return template.replace(/\{(\d+)\}/g, (match, i) => args[i] ?? match);
  }
  const resolve = value => resolveLocaleReferences(value, catalog.en, format);
  function bind(node, attr, current) {
    const old = originals.get(node)?.get(attr);
    const source = old && old.result === current ? old.source : current;
    if (!source?.includes("⟦")) {
      if (old) originals.get(node).delete(attr);
      return;
    }
    const result = resolve(source);
    if (!originals.has(node)) originals.set(node, new Map());
    originals.get(node).set(attr, { source, result });
    if (result !== current) {
      if (attr) node.setAttribute(attr, result);
      else node.nodeValue = result;
    }
  }
  function visit(node) {
    if (node.nodeType === 3) {
      if (!originals.has(node) && !node.nodeValue.includes("⟦")) return;
      if (!node.parentElement?.closest("script,style,textarea,pre,code,[data-no-i18n]"))
        bind(node, "", node.nodeValue);
    } else if (node.nodeType === 1 && !node.closest("[data-no-i18n]")) {
      for (const attr of attributes)
        if (node.hasAttribute(attr)) bind(node, attr, node.getAttribute(attr));
    }
  }
  function translate(root = document.body) {
    if (!root || !catalog.en || !document.createTreeWalker) return;
    visit(root);
    if (root.nodeType === 3) return;
    const walk = document.createTreeWalker(root, 5);
    while (walk.nextNode()) visit(walk.currentNode);
  }
  function select(code) {
    language = catalog[code] ? code : "en";
    document.documentElement.lang = language;
    const titleKey = document.documentElement.dataset.localeTitle;
    if (titleKey && has(titleKey)) document.title = format(titleKey);
    document.querySelectorAll(".language-select").forEach(select => {
      select.replaceChildren(...Object.entries(catalog).map(([id, strings]) =>
        new Option(strings.languageName, id, false, id === language)));
      select.setAttribute("aria-label", format("language"));
    });
    translate();
    if (!observer) {
      observer = new MutationObserver(records => {
        for (const record of records) {
          if (record.type === "childList") record.addedNodes.forEach(translate);
          else visit(record.target);
        }
      });
      observer.observe(document.body, { childList: true, characterData: true,
        attributes: true, attributeFilter: attributes, subtree: true });
    }
    return language;
  }
  async function read() {
    const url = new URL("languages.xml", document.baseURI);
    const cacheKey = "ae64.locale." + url.href;
    try {
      const response = await fetch(url.href, { cache: "no-store", signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const source = await response.text();
      catalog = parse(source);
      try { sessionStorage.setItem(cacheKey, source); } catch {}
    } catch (err) {
      console.warn("languages.xml", err);
      try { catalog = parse(sessionStorage.getItem(cacheKey) || ""); } catch {
        const retry = document.createElement("button");
        retry.className = "button primary";
        retry.textContent = "⚠ languages.xml ↻";
        retry.onclick = () => location.reload();
        document.body.replaceChildren(retry);
        throw err;
      }
    } finally {
      document.documentElement.removeAttribute("data-locale-loading");
    }
    return catalog;
  }
  return { has, format, resolve, select, translate, parse, load: () => ready ||= read() };
})();

function translateRenderedContent(root) { AE64Locale.translate(root); }
function translatePatternValue(value) { return AE64Locale.resolve(value); }
async function loadLanguages() {
  if (typeof DOMParser === "undefined") return;
  state.translations = await AE64Locale.load();
  state.language = AE64Locale.select(state.language);
}
function setLanguage(language) {
  if (!Object.hasOwn(state.translations, language)) return;
  state.language = AE64Locale.select(language);
  driverStorage.setItem(LANGUAGE_KEY, state.language);
}

if (typeof module !== "undefined" && module.exports) module.exports = { resolveLocaleReferences, localeLiteral };
