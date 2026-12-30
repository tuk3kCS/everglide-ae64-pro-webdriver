"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const API = require("./protocol.js");

const root = __dirname;
const { english } = require("./tests/english.cjs");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const APP_FILES = [
  "js/gamepad/model.js",
  "js/gamepad/icons.js",
  "js/gamepad/protocol.js",
  "js/gamepad/template.js",
  "js/gamepad/studio.js",
  "js/firmware/flasher.js",
  "js/firmware/reconnect.js",
  "js/lighting/fn-rgb.js",
  "js/app/foundation.js",
  "js/app/firmware-capabilities.js",
  "js/app/i18n.js",
  "js/app/switches.js",
  "js/app/theme.js",
  "js/app/mapping.js",
  "js/app/key-picker.js",
  "js/app/rappy.js",
  "js/app/mpt.js",
  "js/app/dks.js",
  "js/app/mt-end-toggle.js",
  "js/app/macro.js",
  "js/lighting/ns-led.js",
  "js/lighting/max-preview.js",
  "js/app/max-led.js",
  "js/app/ns-led.js",
  "js/app/lighting-color.js",
  "js/app/gamepad-usb.js",
  "js/app/gamepad-page.js",
  "js/app/gamepad-overview.js",
  "js/app/firmware-page.js",
  "js/app/fn-lighting.js",
  "js/app/lighting-preview.js",
  "js/app/flash-inventory.js",
  "js/app/recovery-setup.js",
  "js/app/diagnostics.js",
  "js/app/socd3.js",
  "js/app/inspector.js",
  "js/app/pages.js",
  "js/app/runtime-diagnostics.js",
  "js/app/scan-rate.js",
  "js/app/interactions.js",
  "js/app/device.js",
  "js/app/live.js",
  "js/app/save-controls.js",
  "js/app/save-drafts.js",
  "js/app/save-batch.js",
  "js/app/profiles.js",
  "js/app/change-review.js",
  "app.js",
];
const equal = (actual, expected, message) => {
  const rendered = JSON.stringify(actual, (_, value) => typeof value === "string" ? english(value) : value);
  if (rendered !== JSON.stringify(expected)) throw new Error(`${message}\nExpected ${JSON.stringify(expected)}\nActual   ${JSON.stringify(actual)}`);
};

class FakeDevice {
  constructor() {
    this.opened = true;
    this.vendorId = 0x1ca6;
    this.productId = 0x300a;
    this.collections = [{ usagePage: 0xffb0, usage: 0x01 }];
    this.listeners = new Map();
    this.sent = [];
    this.pressedKey = { row: 5, col: 5, status: 3 };
    this.currentConfig = 0;
    this.serialByte = 42;
    this.reportRate = 0;
    this.systemMode = 0;
    this.sleepTime = 10;
    this.shake = 0;
    this.advanced = new Map();
    this.macroModes = new Map();
    this.macroData = new Map();
    this.performance = new Map();
  }
  addEventListener(type, listener) { this.listeners.set(type, listener); }
  removeEventListener(type) { this.listeners.delete(type); }
  async close() { this.opened = false; }
  async open() { this.opened = true; }
  reply(bytes) {
    const report = new Uint8Array(64);
    report.set(bytes);
    this.listeners.get("inputreport")?.({ data: new DataView(report.buffer) });
  }
  async sendReport(reportId, bytes) {
    const packet = Array.from(bytes);
    this.sent.push({ reportId, packet });
    const reply = new Uint8Array(64);
    reply[0] = packet[0]; reply[1] = packet[1];
    if (packet[0] === 1 && packet[1] === 2) {
      reply.set([0x00, 0x30, 0x00, 0x0a], 4);
      reply.set([0, 0, 7, 0], 8);
      reply[17] = this.serialByte;
    }
    if (packet[0] === 2 && packet[1] === 3) {
      reply[2] = packet[2];
      if (packet[2] === 0) reply[3] = 4;
      if (packet[2] === 1) reply[3] = this.currentConfig;
      if (packet[2] === 2) {
        this.currentConfig = packet[3];
        reply[3] = this.currentConfig;
      }
    }
    if (packet[0] === 2 && packet[1] === 14) reply.set([16, 0xc0, 0x03], 3);
    if (packet[0] === 2 && packet[1] === 5) {
      if (packet[2] === 2) this.reportRate = packet[3];
      reply[3] = this.reportRate;
    }
    if (packet[0] === 2 && packet[1] === 4 && packet[2] !== 0) {
      if (packet[2] === 2) this.systemMode = packet[3];
      reply[3] = this.systemMode;
    }
    if (packet[0] === 2 && packet[1] === 13) {
      if (packet[2] === 0) this.sleepTime = packet[3] | packet[4] << 8;
      reply[3] = this.sleepTime & 255; reply[4] = this.sleepTime >> 8;
    }
    if (packet[0] === 2 && packet[1] === 16) {
      if (packet[2] === 0) this.shake = packet[3];
      reply[3] = this.shake;
    }
    if (packet[0] === 4 && packet[1] === 1) {
      const stored = this.performance.get(`${packet[2]}:${packet[3]}`);
      if (stored) {
        reply.set(stored);
        reply[0] = 4; reply[1] = 1;
      } else {
        reply[2] = packet[2]; reply[3] = packet[3]; reply[4] = 1;
        reply.set([0xd0, 0x07, 0, 0, 0xd0, 0x07, 0x96, 0, 0x96, 0, 0x64, 0, 0x64, 0, 2, 1, 0x34, 0x12, 0x78, 0x56, 0xbc, 0x9a], 5);
      }
    }
    if (packet[0] === 4 && packet[1] === 2) {
      this.performance.set(`${packet[2]}:${packet[3]}`, packet.slice(0, 27));
      reply.set(packet.slice(0, 27));
    }
    if (packet[0] === 4 && packet[1] === 3) {
      reply[2] = packet[2]; reply[3] = packet[3];
      for (let col = 0; col < 30; col += 1) {
        let value = 0;
        if (packet[2] === 0) value = 700 + packet[3] * 100 + col;
        if (packet[2] === 1 && packet[3] === 1 && col < 2) value = 1200 + col * 1100;
        if (packet[2] === 2 && packet[3] === 1 && col < 2) value = col === 0 ? 2 : 1;
        if (packet[2] === 3 && packet[3] === this.pressedKey.row && col === this.pressedKey.col) value = this.pressedKey.status;
        reply[4 + col * 2] = value & 0xff;
        reply[5 + col * 2] = value >>> 8;
      }
    }
    if (packet[0] === 3 && packet[1] === 1) {
      reply[2] = packet[2]; reply[3] = packet[3];
      for (let col = 0; col < 30; col += 1) {
        const keycode = 0x1000 + packet[2] * 0x100 + packet[3] * 0x10 + col;
        reply[4 + col * 2] = keycode & 0xff;
        reply[5 + col * 2] = keycode >>> 8;
      }
    }
    if (packet[0] === 3 && packet[1] === 3) {
      reply[2] = packet[2]; reply[3] = packet[3]; reply[4] = packet[4];
      const keycode = 0x1000 + packet[2] * 0x100 + packet[3] * 0x10 + packet[4];
      reply[5] = keycode & 0xff; reply[6] = keycode >>> 8;
    }
    if (packet[0] === 2 && packet[1] === 8) {
      reply[3] = 2;
      reply.set([0, 20, 6, 15, 1, 5, 1, 38], 4);
    }
    if (packet[0] === 5 && packet[1] === 1 && packet[3] === 0) {
      reply[2] = packet[2];
      reply.set(packet[2] === 0 ? [3, 19, 100, 0, 1, 7] : [1, 4, 80, 50, 0, 2], 4);
    }
    if (packet[0] === 5 && packet[1] === 3) {
      reply[2] = packet[2]; reply[3] = packet[3];
      for (let index = 0; index < 15; index += 1) reply.set([index + packet[3], 20 + packet[2], 40 + index, 0], 4 + index * 4);
    }
    if (packet[0] === 6 && packet[1] === 1) {
      const stored = this.advanced.get(`${packet[2]}:${packet[3]}`);
      if (stored) {
        reply.set(stored);
        reply[0] = 6; reply[1] = 1;
      }
      else reply.set([6, 1, packet[2], packet[3], 0]);
    }
    if (packet[0] === 6 && packet[1] === 2) {
      const stored = packet.slice(0, 21);
      this.advanced.set(`${packet[2]}:${packet[3]}`, stored);
      this.performance.set(`${packet[2]}:${packet[3]}`, [
        4, 2, packet[2], packet[3], 0,
        0xd0, 0x07, 0, 0, 0xd0, 0x07, 0x96, 0, 0x96, 0,
        0x64, 0, 0x64, 0, 2, 1, 0x34, 0x12, 0x78, 0x56, 0xbc, 0x9a,
      ]);
      reply.set(stored);
    }
    if (packet[0] === 7 && packet[1] === 1) {
      const stored = this.macroModes.get(packet[2]) || [7, 1, packet[2], 0, 0, 0, 1, 0, 0];
      reply.set(stored);
      reply[0] = 7; reply[1] = 1;
    }
    if (packet[0] === 7 && packet[1] === 2) {
      const stored = packet.slice(0, 9);
      this.macroModes.set(packet[2], stored);
      reply.set(stored);
    }
    if (packet[0] === 7 && packet[1] === 3) {
      reply[2] = packet[2]; reply[3] = packet[3];
      reply.set(this.macroData.get(`${packet[2]}:${packet[3]}`) || [], 4);
    }
    if (packet[0] === 7 && packet[1] === 4) {
      this.macroData.set(`${packet[2]}:${packet[3]}`, packet.slice(4, 64));
      reply.set(packet);
    }
    queueMicrotask(() => this.reply(reply));
  }
}

const publicUrl = "https://ae64pro.pages.dev/";
function testSearchMetadata(entry, markup) {
  const home = entry === "index.html";
  const url = home ? publicUrl : publicUrl + "legacy/";
  const head = markup.split("</head>")[0];
  for (const marker of ['name="robots" content="index, follow', 'name="google-site-verification"',
    '<title>Everglide AE64 Pro Web Driver', `property="og:url" content="${url}"`,
    `rel="sitemap" type="application/xml" href="${publicUrl}sitemap.xml"`])
    if (!head.includes(marker)) throw new Error(`${entry} is missing ${marker}`);
  equal(Array.from(head.matchAll(/rel="canonical" href="([^"]+)"/g), m => m[1]), [url], entry + " canonical URL");
  const data = Array.from(head.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g), m => JSON.parse(m[1]));
  equal(data.find(item => item["@type"] === "WebApplication")?.url, url, entry + " application URL");
  if (home) {
    equal(data.find(item => item["@type"] === "WebSite")?.url, publicUrl, "Homepage site identity");
    if (!head.includes(`property="og:image" content="${publicUrl}ae64-pro-remap.png"`))
      throw new Error("Homepage must reference the public preview image.");
  }
}

async function testPagesRelease() {
  const { versionPagesRelease } = require("./scripts/version-pages-release.cjs");
  const site = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "ae64-pages-"));
  const assets = new Map();
  try {
    for (const entry of ["index.html", "legacy/index.html"]) {
      const files = Array.from(read(entry).matchAll(/<(?:link rel="stylesheet" href|script src)="([^"?]+)/g), m => m[1]);
      assets.set(entry, files);
      for (const file of [entry, ...files, "v2/index.html", "about.html", "favicon.ico", "favicon.svg"]) {
        fs.mkdirSync(path.dirname(path.join(site, file)), { recursive: true });
        fs.copyFileSync(path.join(root, file), path.join(site, file));
      }
    }
    versionPagesRelease(site, "release-test");
    // A project site lives under a subdirectory on GitHub Pages.
    const project = new URL("https://example.org/driver/");
    for (const prefix of ["", "_releases/release-test/"]) {
      for (const entry of ["index.html", "legacy/index.html", "v2/index.html", "about.html"]) {
        const head = readSite(prefix + entry).split("</head>")[0];
        const base = new URL(head.match(/<base href="([^"]+)"/)?.[1] || ".", new URL(prefix + entry, project));
        const icons = Array.from(head.matchAll(/<link rel="icon" href="([^"]+)"/g), m => new URL(m[1], base));
        for (const file of ["favicon.ico", "favicon.svg"]) {
          const icon = icons.find(url => url.pathname.endsWith("/" + file));
          if (!icon?.href.startsWith(project.href) ||
              !fs.readFileSync(path.join(site, icon.href.slice(project.href.length))).equals(fs.readFileSync(path.join(root, file))))
            throw new Error(prefix + entry + " must serve " + file + " from the project.");
        }
      }
    }
    for (const [entry, files] of assets) {
      const launcher = readSite(entry);
      const html = readSite("_releases/release-test/" + entry);
      testSearchMetadata(entry, launcher);
      testSearchMetadata(entry, html);
      if (!launcher.includes("<h1>Everglide AE64 Pro Web Driver") || !launcher.includes("WebHID") ||
          !launcher.includes(entry === "index.html" ? '<a href="legacy/">' : '<a href="../">'))
        throw new Error(entry + " must describe the driver and link to the other edition before JavaScript runs.");
      if (!launcher.includes('cache: "no-store"') || !launcher.includes('manifest.searchParams.set("check"'))
        throw new Error("A cached launcher must still check for the current release.");
      const script = launcher.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1];
      const route = entry === "index.html" ? "" : "legacy/";
      for (const [host, relocated] of [
        ["https://tuk3kcs.github.io/everglide-ae64-pro-webdriver/", true],
        [publicUrl, false],
        ["https://everglide-ae64-pro-webdriver.pages.dev/", false],
        ["https://tuk3kcs.github.io/another-project/", false],
      ]) {
        const queryAndTab = "?example=value#firmware";
        const requests = [], navigations = [];
        await vm.runInNewContext(script, {
          URL, Date, AbortSignal,
          document: { querySelector: () => ({}) },
          location: { href: host + route + queryAndTab, replace: url => navigations.push(url.href) },
          fetch: async url => {
            requests.push(url.href);
            return { ok: true, json: async () => ({ release: "release-test" }) };
          },
        });
        equal(navigations, [
          (relocated ? publicUrl + route : host + "_releases/release-test/" + entry) + queryAndTab,
        ], entry + " launcher destination at " + host);
        equal(requests.length, relocated ? 0 : 1, "Release fetch count at " + host);
      }
      equal(Array.from(html.matchAll(/<(?:style|script) data-source="([^"]+)">/g), m => m[1]), files, entry + " must embed every UI asset in order.");
      if (/<script src=|<link rel="stylesheet"/.test(html) || !html.includes('id: "release-test"'))
        throw new Error("The interface must load from a single release.");
      if (entry === "index.html" && !html.includes("url(v2/fonts/"))
        throw new Error("Embedded font paths must resolve from the release root.");
    }
    function readSite(file) { return fs.readFileSync(path.join(site, file), "utf8"); }
  } finally {
    fs.rmSync(site, { recursive: true, force: true });
  }
}

async function main() {
  await testPagesRelease();
  for (const file of ["protocol.js", ...APP_FILES]) new Function(read(file));
  const reloaded = read("index.html");
  const html = read("legacy/index.html");
  const app = APP_FILES.map(read).join("\n");
  const displaySource = english(app);
  const xml = read("languages.xml");
  const gitignore = read(".gitignore");
  const pagesWorkflow = read(path.join(".github", "workflows", "pages.yml"));
  if (!gitignore.split(/\r?\n/).includes("*.har"))
    throw new Error("HAR captures must be ignored so deployment never depends on research files.");
  const tutorialVideos = [
    "dynamic_keystroke.webm", "end_key.webm", "modtap.webm",
    "multipoint_trigger.webm", "rs-Ck_H-6K8.webm", "socd_a-priority.webm",
    "socd_b-priority.webm", "socd_last-override.webm", "socd_neutral.webm",
    "toggle.webm",
  ];
  const downloadedVideos = fs.readdirSync(path.join(root, "assets", "tutorial-videos"))
    .filter((name) => name.endsWith(".webm")).sort();
  equal(downloadedVideos, tutorialVideos.slice().sort(), "The manufacturer tutorial-video inventory is incomplete.");
  tutorialVideos.forEach((name) => {
    const bytes = fs.readFileSync(path.join(root, "assets", "tutorial-videos", name));
    if (bytes.length < 10000 || bytes.subarray(0, 4).toString("hex") !== "1a45dfa3")
      throw new Error(`Tutorial video ${name} is truncated or is not WebM.`);
  });
  for (const action of ["actions/checkout@v6", "actions/configure-pages@v6", "actions/upload-pages-artifact@v5", "actions/deploy-pages@v5"])
    if (!pagesWorkflow.includes(action)) throw new Error(`GitHub Pages workflow is missing ${action}.`);
  for (const file of ["index.html", "styles.css", "protocol.js", "app.js", "languages.xml", "about.html", "robots.txt", "sitemap.xml", "favicon.ico", "favicon.svg", "js/app/*.js", "assets/images/axis.png", "assets/images/he_switch_images", "assets/hall-effect-switches/catalog.json", "assets/tutorial-videos/*.webm"])
    if (!pagesWorkflow.includes(file)) throw new Error(`GitHub Pages artifact omits ${file}.`);
  if (!pagesWorkflow.includes("cp index.html styles.css protocol.js app.js languages.xml about.html robots.txt sitemap.xml _site/") || !pagesWorkflow.includes("cp js/app/*.js _site/js/app/") || !pagesWorkflow.includes("cp assets/images/axis.png _site/assets/images/") || !pagesWorkflow.includes("cp -R assets/images/he_switch_images _site/assets/images/") || !pagesWorkflow.includes("node scripts/sync-switch-catalog.cjs --validate") || !pagesWorkflow.includes("cp assets/hall-effect-switches/catalog.json _site/assets/hall-effect-switches/") || !pagesWorkflow.includes("cp assets/tutorial-videos/*.webm _site/assets/tutorial-videos/") || !pagesWorkflow.includes("path: _site"))
    throw new Error("GitHub Pages must upload the isolated runtime-only artifact.");
  if (!pagesWorkflow.includes("cp assets/profiles/typing.json _site/assets/profiles/"))
    throw new Error("GitHub Pages must include the Typing restore preset.");
  if (!pagesWorkflow.includes("cp -R v2 _site/v2") || !pagesWorkflow.includes("cp -R legacy _site/legacy"))
    throw new Error("GitHub Pages must include the Reloaded assets, V2 alias and Legacy entry.");
  if (!pagesWorkflow.includes("node scripts/version-pages-release.cjs _site"))
    throw new Error("GitHub Pages must package release-specific runtime URLs.");
  for (const privatePath of ["xsyd.top HAR files", "xsyd.top.har", "captured_usb_packets.pcapng", "tasks.txt", "ae64pro.txt", ".openai"])
    if (pagesWorkflow.includes(privatePath)) throw new Error(`GitHub Pages workflow publishes non-runtime content: ${privatePath}.`);

  if (!reloaded.includes('data-edition="reloaded"') || !reloaded.includes('id="legacyModeLink" href="legacy/"') || !html.includes('<base href="../">'))
    throw new Error("Reloaded and Legacy must resolve from the root and legacy routes.");
  testSearchMetadata("index.html", reloaded);
  testSearchMetadata("legacy/index.html", html);
  if (!pagesWorkflow.includes("cp assets/showcase/showcase2.png _site/ae64-pro-remap.png") || !fs.existsSync(path.join(root, "assets/showcase/showcase2.png")))
    throw new Error("Pages must package the social preview at a stable URL.");
  const robots = read("robots.txt"), sitemap = read("sitemap.xml");
  if (!robots.includes("User-agent: *") || !robots.includes("Allow: /") || !robots.includes(`${publicUrl}sitemap.xml`)) throw new Error("robots.txt must allow crawling and advertise the sitemap.");
  equal(Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), m => m[1]), [publicUrl, publicUrl + "legacy/"], "Sitemap must list both canonical driver URLs.");
  for (const [entry, markup] of [["index.html", reloaded], ["legacy/index.html", html]]) {
    if (!markup.includes('id="heroConnect"') || !markup.includes('id="applyButton"'))
      throw new Error(`Required connect/apply controls are missing from ${entry}.`);
    const scriptPaths = Array.from(markup.matchAll(/<script src="([^"?]+)(?:\?[^"]*)?"><\/script>/g), (match) => match[1]);
    let previousScript = -1;
    for (const file of ["protocol.js", ...APP_FILES]) {
      const position = scriptPaths.indexOf(file);
      if (position <= previousScript) throw new Error(`Application script order in ${entry} is invalid at ${file}.`);
      previousScript = position;
    }
  }
  for (const file of APP_FILES) {
    const lines = read(file).split(/\r?\n/).length;
    if (lines > 1000) throw new Error(`${file} has ${lines} lines; split application modules must stay below 1,000.`);
  }
  for (const control of ['id="quickProfileSelect"', 'id="quickProfileRename"', 'id="autoApplyToggle"', 'id="applyReviewDialog"', 'id="profileRenameDialog"', 'id="advancedInfoDialog"', 'id="socdConfigDialog"', 'id="socdConfigBody"', 'id="rsConfigDialog"', 'id="rsConfigBody"', 'id="mptConfigDialog"', 'id="mptConfigBody"', 'id="mptKeyPickerDialog"', 'id="mptKeyPickerBody"', 'id="advancedKeyPickerDialog"', 'id="advancedKeyPickerBody"', 'id="combinationConfigDialog"', 'id="combinationConfigBody"', 'id="mappingPickerDialog"', 'id="mappingPickerBody"', 'id="calibrationRecommendationDialog"'])
    if (!html.includes(control)) throw new Error(`Profile/apply workflow omitted ${control}.`);
  for (const removedId of ['id="profileSelect"', 'id="workspaceConnectButton"']) if (html.includes(removedId)) throw new Error(`Header control remains: ${removedId}.`);
  for (const sidebarControl of ['id="backHomeButton"', 'class="sidebar-controls sidebar-preferences"', 'id="sidebarThemeSelect"', 'class="language-select"']) if (!html.includes(sidebarControl)) throw new Error(`Sidebar control is missing: ${sidebarControl}.`);
  for (const removedSidebarControl of ['id="layerControl"', 'id="layerSelect"', 'sidebar-language-control']) if (html.includes(removedSidebarControl)) throw new Error(`Removed sidebar layer/language layout remains: ${removedSidebarControl}.`);
  if (html.indexOf('class="sidebar-profile"') > html.indexOf('id="sideNav"')) throw new Error("Quick profiles must appear above Overview in the sidebar.");
  if (html.indexOf('sidebar-preferences') < html.indexOf('class="sidebar-note"')) throw new Error("Language and theme selection must remain at the bottom of the sidebar.");
  for (const removedId of ['id="demoButton"', 'id="heroDemo"', 'id="features"', 'id="protocol"']) if (html.includes(removedId)) throw new Error(`Removed landing-page section remains: ${removedId}.`);
  if (!displaySource.includes("navigator.hid.getDevices") || !displaySource.includes("detectKnownKeyboard") || !displaySource.includes("state.knownDevice")) throw new Error("Known WebHID devices are not detected for direct connection.");
  if (!xml.includes('<language code="en"') || !xml.includes('<language code="vi"')) throw new Error("English and Vietnamese XML languages are required.");
  const languageBlocks = Object.fromEntries(
    [...xml.matchAll(/<language code="([^"]+)"[^>]*>([\s\S]*?)<\/language>/g)].map((match) => [
      match[1],
      [...match[2].matchAll(/<string key="([^"]+)"/g)].map((entry) => entry[1]),
    ]),
  );
  equal([...languageBlocks.en].sort(), [...languageBlocks.vi].sort(), "Every XML language must expose the same translation keys.");
  if (languageBlocks.en.length < 300 || new Set(languageBlocks.en).size !== languageBlocks.en.length)
    throw new Error("Language XML must retain the expanded, duplicate-free application catalog.");
  if (!html.includes('data-page="about"') || html.indexOf('data-page="about"') < html.indexOf('data-page="diagnostics"')) throw new Error("About Us must appear below Diagnostics.");
  if (!read("about.html").includes("This file owns the About Us page")) throw new Error("About Us must remain a directly authorable HTML document.");
  for (const key of ["autoApply", "experimental", "autoApplyHint", "autoApplyActive"]) if (!xml.includes(`key="${key}"`)) throw new Error(`Language XML omitted ${key}.`);
  for (const feature of ["DKS", "MPT", "MT", "TGL", "END", "SOCD", "RS", "MACRO", "COMBO"]) if (!displaySource.includes(`\"${feature}\"`)) throw new Error(`Advanced feature ${feature} is not visible.`);
  for (const page of ["gamepad", "firmware"]) if (!html.includes(`data-page="${page}"`)) throw new Error(`Missing integrated ${page} tab.`);
  if (fs.existsSync(path.join(root, "gamepad/index.html")) || html.includes('href="gamepad/"')) throw new Error("The retired standalone gamepad page remains.");
  if (!displaySource.includes("Hardware Solution") || !displaySource.includes("Software Solution") || !displaySource.includes("https://github.com/z750sasr/he-kb-analog-mapper")) throw new Error("Gamepad solution choices are missing.");
  if (!pagesWorkflow.includes("package-firmware.cjs") || !pagesWorkflow.includes("js/gamepad/*.js")) throw new Error("Pages deployment omits gamepad assets or firmware files.");

  const elements = new Map();
  const documentListeners = new Map();
  const windowListeners = new Map();
  const makeElement = (selector) => {
    if (elements.has(selector)) return elements.get(selector);
    const node = {
      get innerHTML() { return this._html || ""; }, set innerHTML(value) { this._html = english(value); },
      get textContent() { return this._text || ""; }, set textContent(value) { this._text = english(value); }, value: "", disabled: false, dataset: {}, files: [],
      classList: { add() {}, remove() {}, toggle() {}, contains() { return true; } },
      style: { setProperty() {} }, addEventListener() {}, setAttribute() {}, removeAttribute() {}, querySelectorAll() { return []; }, click() {}, focus() {} };
    elements.set(selector, node);
    return node;
  };
  const browser = {
    console, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, DataView, Promise, Math, Number, String, Boolean, Object, Array, Set, Map, JSON, Error, Date, RegExp, Blob, URL,
    localStorage: { getItem() { return null; }, setItem() {} },
    navigator: { hid: { addEventListener() {} } },
    document: {
      documentElement: { dataset: {}, style: {}, setAttribute() {} },
      addEventListener(type, listener) {
        if (!documentListeners.has(type)) documentListeners.set(type, []);
        documentListeners.get(type).push(listener);
      },
      removeEventListener() {},
      querySelector: makeElement,
      querySelectorAll(selector) {
        if (selector === ".language-select") return [makeElement("language-1"), makeElement("language-2")];
        if (selector.includes("#connectButton")) return [makeElement("connect-buttons")];
        return [];
      },
    },
    fetch: async () => ({ ok: false, status: 404 }),
    performance: { now: (() => { let value = 1000; return () => (value += 12); })() },
    addEventListener(type, listener) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(listener);
    },
    removeEventListener(type, listener) {
      windowListeners.set(type, (windowListeners.get(type) || []).filter((item) => item !== listener));
    },
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {}, queueMicrotask(callback) { callback(); },
    scrollTo() {},
  };
  browser.window = browser;
  browser.AE64Protocol = API;
  browser.english = english;
  vm.createContext(browser);
  vm.runInContext(app, browser, { filename: "app.js" });
  browser.displayText = english; // No DOMParser or network in this VM.
  equal(vm.runInContext("translatePatternValue('Layer 2')", browser), "Layer 2", "A slow language request must not expose the layerNumber translation key.");
  // A connection must reset staged edits even with an older cached key picker.
  const resetState = vm.runInContext("state", browser);
  resetState.dirty.advanced = true;
  resetState.stagedAdvancedDraft = { feature: "SOCD" };
  vm.runInNewContext(read("js/app/device.js") + "\nclearDirty();", { state: resetState });
  equal([resetState.dirty.advanced, resetState.stagedAdvancedDraft], [false, null], "Connection reset must be independent of the Advanced Keys editor.");
  for (const type of ["keydown", "keypress", "keyup"])
    if (documentListeners.get(type)?.length !== 1) throw new Error(`Page-level ${type} suppression is not installed.`);
  const blockedKeyboardEvent = {
    target: { closest() { return null; } },
    prevented: false,
    stopped: false,
    preventDefault() { this.prevented = true; },
    stopImmediatePropagation() { this.stopped = true; },
  };
  documentListeners.get("keydown")[0](blockedKeyboardEvent);
  equal([blockedKeyboardEvent.prevented, blockedKeyboardEvent.stopped], [true, true], "Physical key strokes must not scroll or activate page controls.");
  const searchKeyboardEvent = {
    target: { closest() { return {}; } },
    prevented: false,
    stopped: false,
    preventDefault() { this.prevented = true; },
    stopImmediatePropagation() { this.stopped = true; },
  };
  documentListeners.get("keydown")[0](searchKeyboardEvent);
  equal([searchKeyboardEvent.prevented, searchKeyboardEvent.stopped], [false, false], "The mapping search field must remain keyboard-enabled.");
  if (!/<input\b[^>]*id="quickProfileName"[^>]*data-keyboard-input="allow"/.test(html))
    throw new Error("The quick profile rename dialog must allow typing.");
  const calibrationButtonPointer = {
    button: 0,
    target: { closest() { return null; } },
    currentTarget: { contains() { return true; } },
    prevented: false,
    preventDefault() { this.prevented = true; },
  };
  vm.runInContext("state.keySelectionDrag = null", browser);
  browser.calibrationButtonPointer = calibrationButtonPointer;
  vm.runInContext("beginKeySelection(calibrationButtonPointer)", browser);
  equal([calibrationButtonPointer.prevented, vm.runInContext("state.keySelectionDrag", browser)], [false, null], "The calibration button must not be intercepted by keyboard marquee selection.");
  const renderedKeys = (elements.get("#heroKeyboard").innerHTML.match(/class="key /g) || []).length;
  if (renderedKeys !== 64) throw new Error(`Browser bootstrap rendered ${renderedKeys} keys instead of 64.`);
  const autoToggleState = vm.runInContext(`(state.dirty.lightingBase = true, setAutoApply(true), [state.autoApply, document.querySelector("#autoApplyToggle").checked, document.querySelector("#applyButton").disabled])`, browser);
  equal(autoToggleState, [true, true, false], "Enabling Auto Apply keeps pending edits available for manual review.");
  vm.runInContext("clearDirty(); setAutoApply(false)", browser);
  const advancedMarkup = english(vm.runInContext("advancedPage()", browser));
  if ((advancedMarkup.match(/data-feature-info=/g) || []).length !== 9)
    throw new Error("Every advanced feature and placeholder must expose an information button.");
  for (const required of ["Macros", "Key Combination", 'data-advanced-config="DKS"', 'data-advanced-config="MPT"', 'data-advanced-config="SOCD"', 'data-advanced-config="RS"', 'data-advanced-config="MACRO"', 'data-advanced-config="COMBO"'])
    if (!advancedMarkup.includes(required)) throw new Error(`Advanced/SOCD UI omitted ${required}.`);
  if (advancedMarkup.includes('class="panel full-span warning-card"')) throw new Error("The removed Advanced warning panel returned.");
  if ((advancedMarkup.match(/<button[^>]+data-advanced-config=/g) || []).length !== 9)
    throw new Error("All nine Advanced features must expose a Configure button.");
  const advancedOrder = ["SOCD", "DKS", "MACRO", "RS", "MT", "TGL", "MPT", "END", "COMBO"];
  equal([...advancedMarkup.matchAll(/data-advanced-config="(\w+)"/g)].map(m => m[1]), advancedOrder);
  equal([...advancedMarkup.matchAll(/<use href="v2\/advanced-icons\.svg#(\w+)"/g)].map(m => m[1]), advancedOrder);
  equal([...read("v2/advanced-icons.svg").matchAll(/<symbol id="(\w+)"/g)].map(m => m[1]).sort(),
    [...advancedOrder, "SOCD3"].sort(), "Advanced feature glyphs must include both SOCD layouts.");
  const advancedFeatureColors = vm.runInContext("ADVANCED_FEATURES.map(({ code, color }) => [code, color])", browser);
  if (new Set(advancedFeatureColors.map(([, color]) => color)).size !== 9 || advancedFeatureColors.some(([, color]) => !advancedMarkup.includes(`style="--advanced-color:${color}"`)))
    throw new Error("Each compact Advanced feature must expose its own distinct keyboard-indicator color.");
  if (advancedMarkup.includes('id="socdKeyA"')) throw new Error("SOCD configuration must not remain expanded in the Advanced page.");
  for (const removed of ["Selected-key record", 'id="readMacroSpace"', 'class="raw-output"'])
    if (advancedMarkup.includes(removed)) throw new Error(`Advanced page retained unnecessary selected-record diagnostics: ${removed}.`);
  if (!advancedMarkup.includes('class="panel layout-board full-span')) throw new Error("Advanced keyboard must use the full page width after removing selected-record diagnostics.");
  if (advancedMarkup.includes("POC · RESEARCH")) throw new Error("The implemented Macro feature is still labeled as research-only.");
  const macroUi = vm.runInContext(`(() => {
    state.macroDraft = macroDraftForSlot(2, { hostId: 0, layer: 0 });
    state.macroDraft.actions = [{ pressed: true, keycode: 4, delay: 10 }, { pressed: false, keycode: 4, delay: 25 }];
    const markup = macroEditor(), guide = english(macroFeatureInfo().body);
    return {
      slots: (markup.match(/data-macro-slot=/g) || []).length,
      hosts: (markup.match(/data-macro-host=/g) || []).length,
      layers: (markup.match(/data-macro-layer=/g) || []).length,
      modes: (markup.match(/data-macro-mode=/g) || []).length,
      rows: (markup.match(/data-macro-row=/g) || []).length,
      nativeSelect: markup.includes("<select"),
      controls: ["toggleMacroRecording", "readMacroSlot", "clearMacroSlot", "stageMacro", "applyMacroBatchDelay"].every((id) => markup.includes('id="' + id + '"')),
      guide: ["15 records", "65535", "32767", "no separate Macro WebM"].every((text) => guide.includes(text)),
      storedRepeats: [macroStoredRepeat({ mode: 0, repeatCount: 99999 }), macroStoredRepeat({ mode: 5, repeatCount: 2 })],
      limit: macroActionLimit(),
    };
  })()`, browser);
  equal(macroUi, { slots: 16, hosts: 64, layers: 4, modes: 6, rows: 2, nativeSelect: false, controls: true, guide: true, storedRepeats: [9999, 65535], limit: 944 }, "Macro UI must expose all slots, six captured playback modes, recording/edit controls, and the original capacity/timing rules.");
  browser.macroDown = { type: "keydown", code: "KeyQ", repeat: false, preventDefault() {}, stopImmediatePropagation() {} };
  browser.macroUp = { type: "keyup", code: "KeyQ", repeat: false, preventDefault() {}, stopImmediatePropagation() {} };
  const macroRecorder = vm.runInContext(`(() => {
    state.macroDraft.actions = []; startMacroRecording();
    recordMacroKeyboardEvent(macroDown); recordMacroKeyboardEvent(macroUp); stopMacroRecording();
    return [state.macroRecording, state.macroDraft.actions.map((action) => [action.keycode, action.pressed, action.delay]), macroKeyboardEventKeycode({ code: "ControlRight" }), macroKeyboardEventKeycode({ code: "F24" })];
  })()`, browser);
  equal(macroRecorder, [false, [[20, true, 1], [20, false, 12]], 228, 115], "Macro recorder must capture timed down/up events and distinguish right-side modifiers and F24.");
  const macroBindingRoundTrip = vm.runInContext(`(() => {
    const savedProfile = clone(state.profile), savedOriginal = clone(state.original), savedSelected = new Set(state.selectedKeys), savedLayer = state.profile.layer;
    state.profile = defaultProfile(); state.original = clone(state.profile); state.selectedKeys = new Set([0]); clearDirty();
    const original = displayedKeycode(keys[0], 0);
    state.macroDraft = { feature: "MACRO", hostId: 0, layer: 0, slot: 3, mode: 1, repeatCount: 2, valid: false, loaded: false, removeSlot: false, actions: [{ pressed: true, keycode: 4, delay: 1 }, { pressed: false, keycode: 4, delay: 25 }] };
    stageMacro();
    const staged = state.profile.keycodes[0][0], base = state.profile.macroBases["0:0:0"], entries = macroAssignmentEntries();
    removeMacroAssignment("0:0");
    const restored = state.profile.keycodes[0][0], remaining = macroAssignmentEntries().length;
    state.profile = savedProfile; state.original = savedOriginal; state.selectedKeys = savedSelected; state.profile.layer = savedLayer; state.macroDraft = null; clearDirty();
    return { original, staged, base, entries: entries.length, details: entries[0]?.details, restored, remaining };
  })()`, browser);
  equal(macroBindingRoundTrip, { original: 41, staged: 0xf503, base: 41, entries: 1, details: "Main · Macro 3 · sequence staged", restored: 41, remaining: 0 }, "Macro binding staging/removal must preserve the replaced layer mapping.");
  const mptEditorCheck = vm.runInContext(`(() => {
    state.profile.performance[0].axisRangeMax = 3331;
    state.profile.performance[0].axisV2Id = 0;
    state.advancedDraft = defaultMultipointDraft(0);
    state.advancedDraft.keycodes = [41, 58, 0];
    state.advancedDraft.depths = [.5, 1, 1.5];
    const markup = multipointEditor();
    const initialBounds = [0, 1, 2].map((index) => multipointDepthBounds(index));
    setMultipointDepth(0, 1);
    setMultipointDepth(2, 3.3);
    setMultipointDepth(1, 3.3);
    setMultipointDepth(0, 3.2);
    return {
      hostKeys: (markup.match(/data-mpt-host=/g) || []).length,
      widths: (markup.match(/style="--u:/g) || []).length,
      sliders: (markup.match(/data-mpt-depth=/g) || []).length,
      maxTravel: multipointTravelLimit(keys[0]),
      initialBounds,
      clampedDepths: state.advancedDraft.depths,
      allowed: [MPT_CAPTURED_BASIC_CODES.length, MPT_CAPTURED_EXTENDED_CODES.length, MPT_ALLOWED_CODES.size],
      excludes: [0, 1, 40, 42, 79, 0x20cd, 0x4100, 0xf101].every((code) => !MPT_ALLOWED_CODES.has(code)),
    };
  })()`, browser);
  equal(mptEditorCheck, { hostKeys: 64, widths: 64, sliders: 3, maxTravel: 3.3, initialBounds: [{ min: .1, max: .9 }, { min: .6, max: 1.4 }, { min: 1.1, max: 3.3 }], clampedDepths: [3.1, 3.2, 3.3], allowed: [49, 57, 106], excludes: true }, "MPT must use the selected switch travel, three ordered 0.1 mm sliders, and the captured compatible key subset.");
  const mptPickerCheck = vm.runInContext(`(() => {
    state.advancedDraft = { feature: "MPT", hostId: 0, keycodes: [41, 58, 0], depths: [.5, 1, 1.5] };
    openMultipointKeyPicker(2);
    state.advancedKeyPickerGroup = "basic"; renderAdvancedKeyPicker();
    const basic = document.querySelector("#advancedKeyPickerBody").innerHTML;
    state.advancedKeyPickerGroup = "extended"; renderAdvancedKeyPicker();
    const extended = document.querySelector("#advancedKeyPickerBody").innerHTML;
    return [(basic.match(/data-advanced-picker-code=/g) || []).length, (extended.match(/data-advanced-picker-code=/g) || []).length, basic.includes("media, mouse, lighting"), extended.includes("IN USE")];
  })()`, browser);
  equal(mptPickerCheck, [49, 57, true, true], "MPT key-value popup must list the captured remap subset and prevent duplicate stage outputs.");
  const dksCaptureRules = vm.runInContext(`(() => {
    const savedInfo = state.hardware.info, savedProfileCode = state.profile.keycodes[0][0], savedHardwareCode = state.hardware.keycodes.get("0:0");
    state.profile.keycodes[0][0] = 224; state.hardware.keycodes.set("0:0", 224);
    const hostChecks = [dksHostEligible(keys[0]), DKS_CAPTURED_HOST_CODES.length, [4, 40, 115, 224, 231].every((code) => DKS_HOST_CODE_SET.has(code)), [0, 1, 116, 223, 232].every((code) => !DKS_HOST_CODE_SET.has(code))];
    state.hardware.info = { ...(savedInfo || {}), firmware: "1.1.2.9" };
    const legacyGroups = dksKeyGroups().map(({ id, codes }) => [id, codes.length]);
    state.hardware.info = { ...(savedInfo || {}), firmware: "1.1.3.0" };
    const expandedGroups = dksKeyGroups().map(({ id, codes }) => [id, codes.length]);
    state.advancedDraft = { feature: "DKS", hostId: 0, keycodes: [0x4100, 0, 0, 0], travels: [0, 0, 0, 0], dbs: [1.5, 3] };
    state.dksKeyPickerSlot = 0; state.dksKeyPickerGroup = "mouse"; renderDksKeyPicker();
    const picker = document.querySelector("#mptKeyPickerBody").innerHTML;
    state.hardware.info = savedInfo; state.profile.keycodes[0][0] = savedProfileCode;
    if (savedHardwareCode === undefined) state.hardware.keycodes.delete("0:0"); else state.hardware.keycodes.set("0:0", savedHardwareCode);
    return { hostChecks, legacyGroups, expandedGroups, mouseOptions: (picker.match(/data-dks-keycode=/g) || []).length, masks: [normalizeDksMask(0x08), normalizeDksMask(0x10), normalizeDksMask(0x18), normalizeDksMask(0xff)], limit: dksTravelLimit(keys[0]) };
  })()`, browser);
  equal(dksCaptureRules, { hostChecks: [true, 120, true, true], legacyGroups: [["basic", 49], ["extended", 50]], expandedGroups: [["basic", 49], ["extended", 57], ["mouse", 12]], mouseOptions: 12, masks: [0, 0, 0x18, 0xff], limit: 3.3 }, "DKS must mirror the original host/output palettes, firmware gate, fixed threshold range, and paired turnaround bits.");
  if (read("js/app/dks.js").includes("if (!state.advancedDraft.travels[slot])")) throw new Error("Choosing a DKS output must not silently enable P1; original lifecycle cells start independently off.");
  const mptTutorial = vm.runInContext("multipointFeatureInfo()", browser);
  mptTutorial.body = english(mptTutorial.body);
  for (const excerpt of ["three independent trigger depths", "stage-switching latency below 1 ms", "project cars", "multipoint_trigger.webm"])
    if (!mptTutorial.body.toLowerCase().includes(excerpt)) throw new Error(`MPT manufacturer tutorial omitted ${excerpt}.`);
  const combinationCodec = vm.runInContext(`(() => {
    const captured = combinationKeycode([1, 2, 4, 8], 4);
    const extended = combinationKeycode(COMBINATION_MODIFIERS.map(({ value }) => value), 4);
    return {
      captured,
      capturedCount: decodeCombinationKeycode(captured).modifiers.length,
      extended,
      guardedExtended: decodeCombinationKeycode(extended),
      explicitExtendedCount: decodeCombinationKeycode(extended, true).modifiers.length,
    };
  })()`, browser);
  equal(combinationCodec, { captured: 0x0f04, capturedCount: 4, extended: 0xff04, guardedExtended: null, explicitExtendedCount: 8 }, "AE64 combinations must encode one modifier byte plus one trigger while guarding ambiguous extended masks.");
  const combinationMarkup = english(vm.runInContext(`(syncCombinationDraft(0, 0), combinationEditor())`, browser));
  if ((combinationMarkup.match(/data-combination-host=/g) || []).length !== 64 || (combinationMarkup.match(/style="--u:/g) || []).length !== 64)
    throw new Error("Key Combination must render all 64 physical host keys with correct widths.");
  if ((combinationMarkup.match(/data-combination-modifier=/g) || []).length !== 8 || (combinationMarkup.match(/data-combination-layer=/g) || []).length !== 4)
    throw new Error("Key Combination must expose eight HID modifiers and all four layers.");
  for (const required of ['id="openCombinationTriggerPicker"', 'class="advanced-key-value assigned"', 'id="stageCombination"', "Simultaneous, not sequenced"])
    if (!combinationMarkup.includes(required)) throw new Error(`Key Combination editor omitted ${required}.`);
  if (combinationMarkup.includes('<select')) throw new Error("Key Combination must use the shared key picker rather than a native select.");
  const simplePickerMarkup = english(vm.runInContext(`(() => {
    const result = {};
    for (const feature of ["MT", "TGL", "END"]) {
      state.advancedDraft = simpleAdvancedDefaultDraft(feature, 0);
      const editor = simpleAdvancedEditor();
      result[feature] = [(editor.match(/data-simple-output-picker=/g) || []).length, editor.includes("<select"), editor.includes("advanced-key-value")];
    }
    return result;
  })()`, browser));
  equal(simplePickerMarkup, { MT: [2, false, true], TGL: [1, false, true], END: [2, false, true] }, "Mod-Tap, Toggle and End Trigger must share the popup key-value workflow.");
  const combinationRoundTrip = vm.runInContext(`(() => {
    const savedProfile = clone(state.profile), savedOriginal = clone(state.original), savedSelected = new Set(state.selectedKeys), savedLayer = state.profile.layer;
    state.profile = defaultProfile(); state.original = clone(state.profile); state.selectedKeys = new Set([0]); clearDirty();
    const original = displayedKeycode(keys[0], 0);
    state.combinationDraft = { hostId: 0, layer: 0, modifiers: COMBINATION_MODIFIERS.map(({ value }) => value), trigger: 4 };
    stageCombination();
    const staged = state.profile.keycodes[0][0], base = state.profile.combinationBases["0:0:0"], entries = combinationAssignmentEntries();
    state.profile.profileIndex = 1;
    const otherProfileEntries = combinationAssignmentEntries().length;
    state.profile.profileIndex = 0;
    removeCombinationAssignment("0:0");
    const restored = state.profile.keycodes[0][0], remaining = combinationAssignmentEntries().length;
    state.profile = savedProfile; state.original = savedOriginal; state.selectedKeys = savedSelected; state.profile.layer = savedLayer; clearDirty();
    return { original, staged, base, entries: entries.length, otherProfileEntries, details: entries[0]?.details, restored, remaining };
  })()`, browser);
  equal(combinationRoundTrip, { original: 41, staged: 0xff04, base: 41, entries: 1, otherProfileEntries: 0, details: "Main · L Ctrl + L Shift + L Alt + L GUI + R Ctrl + R Shift + R Alt + R GUI + A", restored: 41, remaining: 0 }, "Extended Key Combination staging/removal must preserve the replaced mapping locally and isolate its metadata by profile.");
  const combinationGuide = english(vm.runInContext("combinationFeatureInfo().body", browser));
  for (const required of ["Pick the host", "Build the report", "Understand timing", "Test safely", "same report"])
    if (!combinationGuide.includes(required)) throw new Error(`Generated Key Combination tutorial omitted ${required}.`);
  vm.runInContext("openSocdConfiguration()", browser);
  const socdConfigMarkup = elements.get("#socdConfigBody").innerHTML;
  for (const required of ['data-socd-picker-slot="0"', 'data-socd-picker-slot="1"', 'id="stageSocd"', "Last Override", "A Priority", "B Priority", "Neutral"])
    if (!socdConfigMarkup.includes(required)) throw new Error(`SOCD configuration dialog omitted ${required}.`);
  if ((socdConfigMarkup.match(/data-socd-picker-key=/g) || []).length !== 64)
    throw new Error("SOCD configuration must display all 64 physical keys instead of dropdown lists.");
  if ((socdConfigMarkup.match(/style="--u:/g) || []).length !== 64)
    throw new Error("SOCD configuration must preserve every key's physical width unit.");
  if (socdConfigMarkup.includes('id="socdKeyA"') || socdConfigMarkup.includes('id="socdKeyB"'))
    throw new Error("SOCD key dropdowns remain in the configuration dialog.");
  const stagedPair = vm.runInContext(`(() => {
    state.advancedDraft = simpleAdvancedDefaultDraft("END", 0);
    openSocdConfiguration();
    const pair = defaultSocdDraft();
    const markup = socdEditor();
    stageSocdPair();
    const before = summarizeChanges();
    openMultipointConfiguration();
    const intact = JSON.stringify(before) === JSON.stringify(summarizeChanges());
    openSocdConfiguration();
    const result = [markup.includes("pair-A"), markup.includes("pair-B"), intact,
      state.advancedDraft.keyAId === pair.keyAId, state.advancedDraft.keyBId === pair.keyBId];
    clearDirty();
    return result;
  })()`, browser);
  equal(stagedPair, [true, true, true, true, true], "Switching editors must show a valid SOCD pair and keep the staged pair intact.");
  const socdPickerBehavior = vm.runInContext(`(() => {
    state.advancedDraft = defaultSocdDraft();
    state.socdPickerSlot = 0;
    const originalB = state.advancedDraft.keyBId;
    const replacement = keys.find((key) => key.id !== state.advancedDraft.keyAId && key.id !== originalB).id;
    selectSocdPickerKey(replacement);
    const afterFirst = [state.advancedDraft.keyAId, state.advancedDraft.keyBId, state.socdPickerSlot];
    selectSocdPickerKey(replacement);
    const afterSwap = [state.advancedDraft.keyAId, state.advancedDraft.keyBId, state.socdPickerSlot];
    state.advancedDraft = defaultSocdDraft();
    state.socdPickerSlot = 0;
    return { originalB, replacement, afterFirst, afterSwap };
  })()`, browser);
  equal(socdPickerBehavior.afterFirst, [socdPickerBehavior.replacement, socdPickerBehavior.originalB, 1], "Choosing Key A must advance the keyboard picker to Key B.");
  equal(socdPickerBehavior.afterSwap, [socdPickerBehavior.originalB, socdPickerBehavior.replacement, 1], "Choosing the other slot's key must swap the SOCD pair instead of duplicating it.");
  vm.runInContext("openRappySnappyConfiguration()", browser);
  const rsConfigMarkup = elements.get("#rsConfigBody").innerHTML;
  for (const required of ['data-rs-picker-slot="0"', 'data-rs-picker-slot="1"', 'id="rsDelay"', 'id="stageRs"', "deeper key active", "full bottom-out"])
    if (!rsConfigMarkup.includes(required)) throw new Error(`Rappy Snappy configuration dialog omitted ${required}.`);
  if ((rsConfigMarkup.match(/data-rs-picker-key=/g) || []).length !== 64 || (rsConfigMarkup.match(/style="--u:/g) || []).length !== 64)
    throw new Error("Rappy Snappy must display all 64 physical keys with their real widths.");
  const rsPickerBehavior = vm.runInContext(`(() => {
    state.advancedDraft = defaultRappySnappyDraft(); state.socdPickerSlot = 0;
    const originalB = state.advancedDraft.keyBId;
    const replacement = keys.find((key) => key.id !== state.advancedDraft.keyAId && key.id !== originalB).id;
    selectRappySnappyPickerKey(replacement);
    const afterFirst = [state.advancedDraft.keyAId, state.advancedDraft.keyBId, state.socdPickerSlot];
    selectRappySnappyPickerKey(replacement);
    const afterSwap = [state.advancedDraft.keyAId, state.advancedDraft.keyBId, state.socdPickerSlot];
    state.advancedDraft = defaultSocdDraft(); state.socdPickerSlot = 0;
    return { originalB, replacement, afterFirst, afterSwap };
  })()`, browser);
  equal(rsPickerBehavior.afterFirst, [rsPickerBehavior.replacement, rsPickerBehavior.originalB, 1], "Choosing RS Key A must advance the keyboard picker to Key B.");
  equal(rsPickerBehavior.afterSwap, [rsPickerBehavior.originalB, rsPickerBehavior.replacement, 1], "Choosing the other RS slot's key must swap the pair instead of duplicating it.");
  const rsGuide = english(vm.runInContext("rappySnappyFeatureInfo().body", browser));
  for (const required of ["迅洁 (RS)", "pressed farther", "pressed completely", "Valorant", "rs-Ck_H-6K8.webm"])
    if (!rsGuide.includes(required)) throw new Error(`Manufacturer-derived RS tutorial omitted ${required}.`);
  const pairColors = vm.runInContext(`(() => {
    const saved = state.hardware.advancedByKey;
    state.hardware.advancedByKey = new Map();
    const pairs = [["SOCD", 0, 1], ["SOCD", 2, 3], ["RS", 4, 5], ["RS", 6, 7]];
    for (const [feature, first, second] of pairs) {
      for (const [id, partner] of [[second, first], [first, second]]) {
        const address = position(keys[partner]);
        state.hardware.advancedByKey.set(id, {
          mode: ADVANCED_MODE[feature], pairedRow: address.row, pairedCol: address.col,
        });
      }
    }
    const { byKey } = advancedPairStyles();
    const original = pairs.map(([, id]) => byKey.get(id).color);
    state.hardware.advancedByKey = new Map([...state.hardware.advancedByKey].reverse());
    const reordered = advancedPairStyles().byKey;
    const markup = keyboardHtml(), assignments = advancedAssignmentsPanel(), dialog = socdEditor();
    state.hardware.advancedByKey = saved;
    return [
      pairs.every(([, a, b]) => byKey.get(a) === byKey.get(b)),
      new Set(original).size,
      pairs.every(([, id]) => reordered.get(id).color === byKey.get(id).color),
      ["S1", "S2", "R1", "R2"].every((label) =>
        markup.split('data-pair="' + label + '"').length === 3 &&
        assignments.includes('>' + label + '</span>') && dialog.split('>' + label + '</span>').length === 3),
    ];
  })()`, browser);
  equal(pairColors, [true, 4, true, true], "Pairs need matching colors and labels in every keyboard and assignment row, independent of read order.");
  const advancedIndicatorCoverage = vm.runInContext(`(() => {
    const saved = state.hardware.advancedByKey;
    state.hardware.advancedByKey = new Map(ADVANCED_FEATURES.filter((feature) => feature.mode).map((feature, index) => [keys[index].id, { mode: feature.mode }]));
    state.page = "advanced";
    const markup = keyboardHtml();
    const indicators = ADVANCED_FEATURES.filter((feature) => feature.mode).map((feature) => [feature.code, markup.includes('data-advanced-indicator="' + feature.code + '"'), markup.includes('--advanced-color:' + feature.color)]);
    state.hardware.advancedByKey = saved;
    return indicators;
  })()`, browser);
  if (advancedIndicatorCoverage.some(([, badge, color]) => !badge || !color))
    throw new Error(`Firmware-backed Advanced key indicators are incomplete: ${JSON.stringify(advancedIndicatorCoverage)}.`);
  for (const video of ["socd_last-override.webm", "socd_a-priority.webm", "socd_b-priority.webm", "socd_neutral.webm"])
    if (!displaySource.includes(video)) throw new Error(`SOCD information dialog omitted ${video}.`);
  const calibrationNeed = vm.runInContext(`(() => {
    state.hardware.performance.clear();
    keys.forEach((key) => state.hardware.performance.set(key.id, { calibrate: 1 }));
    state.hardware.performance.set(keys[3].id, { calibrate: 0 });
    const result = calibrationRecommendation();
    state.hardware.performance.clear();
    return [result.needed, result.checked, result.uncalibrated.map((key) => key.n)];
  })()`, browser);
  equal(calibrationNeed, [true, 64, ["3"]], "Calibration recommendation must follow the per-key performance calibrate byte.");
  if (!displaySource.includes("selectMappingLayer") || displaySource.includes("#layerSelect")) throw new Error("Layer selection must use the Key Mapping page's layer row.");
  const settingsEnums = vm.runInContext(`({
    systems: SYSTEM_MODE_OPTIONS.map(({ value, label }) => [value, label]),
    polling: POLLING_RATE_OPTIONS.map(({ value, hz }) => [value, hz]),
    lightingModes: LIGHTING_MODE_OPTIONS.map(({ value, label }) => [value, label]),
    customDefaults: Object.values(defaultProfile().lighting.customEnabled),
    decorativeDefaults: defaultProfile().lighting.decorative.customEnabled,
    decorativeLayout: Object.fromEntries(Object.entries(DECORATIVE_LAYOUT).map(([side, indexes]) => [side, Array.from(indexes)])),
    rowUnits: layout.map((row) => row.reduce((sum, key) => sum + (key.u || 1), 0)),
    vendorKeycodes: {
      fn1: KEYCODE_LABELS.get(0xf101),
      fn2: KEYCODE_LABELS.get(0xf102),
      leftAlt: KEYCODE_LABELS.get(0x00e2),
      mute: KEYCODE_LABELS.get(0x20e2),
      mouseLeft: KEYCODE_LABELS.get(0x4100),
      lightingToggle: KEYCODE_LABELS.get(0xf307),
      fnDefault: defaultKeycode(keys.find((key) => key.n === "Fn")),
    },
    selectorCoverage: {
      empty: KEYCODE_LABELS.get(0),
      transparent: KEYCODE_LABELS.get(1),
      decorative2: KEYCODE_LABELS.get(0xf320),
      decorative3: KEYCODE_LABELS.get(0xf338),
      macroCount: KEYCODE_GROUPS.macro.length,
      connectionCount: KEYCODE_GROUPS.connection.length,
      gamepadCount: KEYCODE_GROUPS.gamepad.length,
      gamepadDpadRight: KEYCODE_LABELS.get(0x5208),
    },
    selectableGroups: KEYMAP_SELECTABLE_GROUPS,
    keyboardCodes: KEYCODE_GROUPS.keyboard.map(({ code }) => code),
    keyboardCodes: KEYCODE_GROUPS.keyboard.map(({ code }) => code),
    vendorCatalog: Object.fromEntries(
      ["system", "media", "mouse", "firmware", "lighting"].map((group) => [
        group,
        KEYCODE_GROUPS[group].map(({ code }) => code),
      ]),
    ),
    shiftedRowPositions: (() => {
      const style = layout.map((row, firmwareRow) =>
        row.map((_, visualCol) => ({ row: firmwareRow, col: visualCol, ratio: 4 })),
      );
      style[3] = [{ ratio: 0 }, ...layout[3].map((_, visualCol) => ({ row: 3, col: visualCol, ratio: 4 }))];
      style[4] = [{ ratio: 0 }, ...layout[4].map((_, visualCol) => ({ row: 4, col: visualCol, ratio: 4 }))];
      const positions = firmwareKeyPositions(style);
      return [
        positions.get(keys.find((key) => key.uiRow === 3 && key.col === 0).id),
        positions.get(keys.find((key) => key.uiRow === 3 && key.col === 13).id),
        positions.get(keys.find((key) => key.uiRow === 4 && key.col === 0).id),
        positions.get(keys.find((key) => key.uiRow === 4 && key.col === 8).id),
      ];
    })(),
    shiftedLightingIndexes: (() => {
      const saved = state.hardware.keyPositions;
      const style = layout.map((row, firmwareRow) =>
        row.map((_, visualCol) => ({ row: firmwareRow, col: visualCol, ratio: 4 })),
      );
      style[3] = [{ ratio: 0 }, ...layout[3].map((_, visualCol) => ({ row: 3, col: visualCol, ratio: 4 }))];
      style[4] = [{ ratio: 0 }, ...layout[4].map((_, visualCol) => ({ row: 4, col: visualCol, ratio: 4 }))];
      state.hardware.keyPositions = firmwareKeyPositions(style);
      const result = [
        keys.find((key) => key.uiRow === 3 && key.col === 13),
        keys.find((key) => key.uiRow === 4 && key.col === 4),
        keys.find((key) => key.uiRow === 4 && key.col === 5),
        keys.find((key) => key.uiRow === 4 && key.col === 8),
      ].map((key) => lightingMatrixIndex(key));
      state.hardware.keyPositions = saved;
      return result;
    })(),
    spacebarLightingIndexes: lightingMatrixIndexes(keys.find((key) => key.n === "Space")),
  })`, browser);
  equal(settingsEnums.systems, [[0, "Windows"], [1, "macOS"]], "System-mode labels no longer match the manufacturer enum.");
  equal(settingsEnums.polling, [[5, 250], [4, 500], [3, 1000], [2, 2000], [1, 4000], [0, 8000]], "Polling-rate labels no longer match the manufacturer enum.");
  equal(settingsEnums.lightingModes, Array.from({ length: 23 }, (_, value) => [value, `L${value + 1}`]), "The generic lighting catalog must remain L1-L23.");
  if (settingsEnums.customDefaults.some(Boolean)) throw new Error("Per-key custom overrides must be disabled by default.");
  if (settingsEnums.decorativeDefaults.length !== 38 || settingsEnums.decorativeDefaults.some(Boolean)) throw new Error("Decorative1 must default to 38 inherited LEDs.");
  equal(settingsEnums.decorativeLayout, {
    top: [27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 0, 1],
    right: [2, 3, 4, 5, 6],
    bottom: [20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7],
    left: [26, 25, 24, 23, 22, 21],
  }, "Decorative1 physical perimeter order changed.");
  const perimeterIndexes = Object.values(settingsEnums.decorativeLayout).flat().sort((a, b) => a - b);
  equal(perimeterIndexes, Array.from({ length: 38 }, (_, index) => index), "Decorative1 perimeter must contain every protocol index exactly once.");
  equal(settingsEnums.rowUnits, [15, 15, 15, 15, 15], "Keyboard rows no longer occupy the same 15-unit width.");
  equal(settingsEnums.vendorKeycodes, {
    fn1: "Switch Fn1 layer",
    fn2: "Switch Fn2 layer",
    leftAlt: "Left Alt",
    mute: "Mute",
    mouseLeft: "Mouse Left",
    lightingToggle: "Lighting on / off",
    fnDefault: 0xf102,
  }, "Vendor keycodes must match the values captured from the original driver.");
  const compactKeyLabels = vm.runInContext(`(() => {
    const savedProfile = state.profile, savedPage = state.page;
    state.profile = defaultProfile(); state.page = "keymap";
    const defaults = keyboardHtml();
    state.profile.keycodes[0][0] = 0xf205;
    state.profile.keycodes[0][1] = 225;
    const remapped = english(keyboardHtml());
    const result = {
      labels: [virtualKeycodeLabel(34), virtualKeycodeLabel(225), virtualKeycodeLabel(0xf205)],
      mediaLabels: [virtualKeycodeLabel(0x20e9), virtualKeycodeLabel(0x20ea), virtualKeycodeLabel(0x20cd), virtualKeycodeLabel(0x20b5), virtualKeycodeLabel(0x2192)],
      mouseLabels: [virtualKeycodeLabel(0x4600), virtualKeycodeLabel(0x4a01)],
      lightingLabels: [virtualKeycodeLabel(0xf302), virtualKeycodeLabel(0xf314), virtualKeycodeLabel(0xf328)],
      shiftedNumber: defaults.includes('<span class="mapped">5/%</span>'),
      compactProfile: remapped.includes('<span class="mapped">P1</span>'),
      compactShift: remapped.includes('<span class="mapped">LShift</span>'),
      fullTitle: remapped.includes('Esc · Switch to configuration 1'),
    };
    state.profile = savedProfile; state.page = savedPage;
    return result;
  })()`, browser);
  equal(compactKeyLabels, {
    labels: ["5/%", "LShift", "P1"],
    mediaLabels: ["Vol +", "Vol -", "Play/Ps", "Next", "Calc"],
    mouseLabels: ["M ←", "Whl +"],
    lightingLabels: ["RGB Br +", "D1 Spd +", "D2 Dir"],
    shiftedNumber: true,
    compactProfile: true,
    compactShift: true,
    fullTitle: true,
  }, "Virtual key mapping labels must use intentional compact names and retain the full assignment in the title.");
  equal(settingsEnums.selectorCoverage, {
    empty: "Unassigned",
    transparent: "Transparent Key",
    decorative2: "Decorative lighting 2 mode",
    decorative3: "Decorative lighting 3 direction",
    macroCount: 16,
    connectionCount: 7,
    gamepadCount: 58,
    gamepadDpadRight: "Gamepad D-pad Right",
  }, "Known unsupported keycodes must retain labels when read from hardware.");
  equal(settingsEnums.selectableGroups, ["keyboard", "media", "mouse", "firmware", "lighting"], "Only verified keymap groups may be selected for writing.");
  for (const unsupportedKeyboardCode of [102, 103, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 133, 134, 153, 154, 155, 156, 157, 158, 159, 160, 161, 162, 163, 164])
    if (settingsEnums.keyboardCodes.includes(unsupportedKeyboardCode)) throw new Error(`Non-standard keyboard mapping remains selectable: ${unsupportedKeyboardCode}.`);
  for (const unsupportedKeyboardCode of [102, 103, 120, 121, 122, 123, 124, 125, 126, 133, 134, 160, 161])
    if (settingsEnums.keyboardCodes.includes(unsupportedKeyboardCode)) throw new Error(`Non-Windows, non-standard keyboard mapping remains selectable: ${unsupportedKeyboardCode}.`);
  const legacyCatalog = { ...settingsEnums.vendorCatalog,
    firmware: settingsEnums.vendorCatalog.firmware.filter((code) => ![0xf204, 0xf20b].includes(code)) };
  equal(settingsEnums.vendorCatalog.firmware.filter((code) => [0xf204, 0xf20b].includes(code)), [0xf204, 0xf20b],
    "Profile Cycle and Power-on Safe Mode must each have one custom catalog entry.");
  equal(legacyCatalog, {
    system: [0x1152, 0x1329, 0x1807, 0x1808, 0x1815],
    media: [0x206f, 0x2070, 0x20b5, 0x20b6, 0x20b7, 0x20cd, 0x20e2, 0x20e9, 0x20ea, 0x2183, 0x218a, 0x2192, 0x2194, 0x2223],
    mouse: [0x4000, 0x4100, 0x4200, 0x4300, 0x4400, 0x4500, 0x4600, 0x4700, 0x4800, 0x4900, 0x4a01, 0x4b01],
    firmware: [0xf100, 0xf101, 0xf102, 0xf103, 0xf200, 0xf201, 0xf202, 0xf203, 0xf205, 0xf206, 0xf207, 0xf208, 0xf209, 0xf20a, 0xf20c],
    lighting: [0xf300, 0xf301, 0xf302, 0xf303, 0xf304, 0xf305, 0xf306, 0xf307, 0xf308, 0xf310, 0xf311, 0xf312, 0xf313, 0xf314, 0xf315, 0xf316, 0xf317, 0xf318, 0xf320, 0xf321, 0xf322, 0xf323, 0xf324, 0xf325, 0xf326, 0xf327, 0xf328, 0xf330, 0xf331, 0xf332, 0xf333, 0xf334, 0xf335, 0xf336, 0xf337, 0xf338],
  }, "Every supported non-keyboard keycode must match the original-driver HAR catalog.");
  equal(settingsEnums.shiftedRowPositions, [
    { row: 3, col: 1 },
    { row: 3, col: 14 },
    { row: 4, col: 1 },
    { row: 4, col: 9 },
  ], "Firmware layout metadata must correct leading blank slots without moving the visible keys.");
  equal(settingsEnums.shiftedLightingIndexes, [77, 89, 90, 93], "Custom RGB matrix writes must use firmware layout positions, not visual key columns.");
  equal(settingsEnums.spacebarLightingIndexes, [109, 110, 111, 112, 113], "Space must use the five RGB cells around the factory sensor column.");
  const settingsMarkup = english(vm.runInContext("settingsPage()", browser));
  if (!/<input\b[^>]*id="profileName"[^>]*data-keyboard-input="allow"/.test(settingsMarkup))
    throw new Error("The Settings profile name field must allow typing.");
  if (!settingsMarkup.includes('id="reconnectKeyboard"')) throw new Error("Offline device settings must provide an in-workspace reconnect action.");
  for (const required of ['class="settings-page"', 'id="systemMode"', 'id="reportRate"', 'id="profileName"', 'data-theme-choice="mint"', 'data-theme-choice="dark"', 'data-theme-choice="light"'])
    if (!settingsMarkup.includes(required)) throw new Error(`Device settings overhaul omitted ${required}.`);
  if ((settingsMarkup.match(/data-profile-slot=/g) || []).length !== 4) throw new Error("All four profile numbers in Device Settings must be clickable.");
  const themeState = vm.runInContext(`(setTheme("light"), [state.theme, document.documentElement.dataset.theme, document.documentElement.style.colorScheme])`, browser);
  equal(themeState, ["light", "light", "light"], "Appearance switching must update state and the document immediately.");
  vm.runInContext('applyTheme("mint")', browser);
  const overviewMarkup = english(vm.runInContext("overviewPage()", browser));
  for (const required of ['class="layer-bar full-span"', 'data-layer="0"', 'data-layer="1"', 'data-layer="2"', 'data-layer="3"', '>Main</button>', '>Fn3</button>'])
    if (!overviewMarkup.includes(required)) throw new Error(`Overview layer row omitted ${required}.`);
  if ((overviewMarkup.match(/data-layer=/g) || []).length !== 4) throw new Error("Overview must render exactly four in-page layer choices.");
  const keymapMarkup = english(vm.runInContext(`(state.mappingGroup = "combination", keymapPage())`, browser));
  if (!keymapMarkup.includes('class="keymap-assignment-workspace"')) throw new Error("Key Mapping assignment controls must use the panel-free workspace layout.");
  for (const removedGroup of ["macro", "connection", "gamepad", "combination"])
    if (keymapMarkup.includes(`data-mapping-group="${removedGroup}"`)) throw new Error(`Unsupported keymap group remains selectable: ${removedGroup}.`);
  const keymapPickerCatalog = vm.runInContext(`(() => { state.mappingPickerGroup = "keyboard"; state.mappingKeyboardGroup = "basic"; state.mappingSearch = ""; renderMappingPicker(); return document.querySelector("#mappingPickerBody").innerHTML; })()`, browser);
  for (const requiredKeycode of [0, 1])
    if (!keymapPickerCatalog.includes(`data-mapping-picker-keycode="${requiredKeycode}"`)) throw new Error(`Required special mapping is unavailable: ${requiredKeycode}.`);
  for (const removedControl of ["Associated keys", "Trigger key", "Apply combination"])
    if (keymapMarkup.includes(removedControl)) throw new Error(`Unsupported combination editor remains visible: ${removedControl}.`);
  for (const required of ['class="layer-bar full-span"', 'data-layer="0"', 'data-layer="1"', 'data-layer="2"', 'data-layer="3"', '>Main</button>', '>Fn3</button>'])
    if (!keymapMarkup.includes(required)) throw new Error(`Key Mapping layer row omitted ${required}.`);
  if ((keymapMarkup.match(/data-layer=/g) || []).length !== 4) throw new Error("Key Mapping must render exactly four in-page layer choices.");
  for (const group of ["Basic keys", "F1–F24", "Navigation", "Numpad", "Modifiers"])
    if (!displaySource.includes(group)) throw new Error(`Grouped keyboard keymap picker omitted ${group}.`);
  const mappingPickerMarkup = english(vm.runInContext(`(() => { state.mappingPickerGroup = "keyboard"; state.mappingKeyboardGroup = "function"; state.mappingSearch = ""; renderMappingPicker(); return document.querySelector("#mappingPickerBody").innerHTML; })()`, browser));
  if (!mappingPickerMarkup.includes('data-mapping-keyboard-group="function"') || !mappingPickerMarkup.includes("F1")) throw new Error("Keyboard mapping popup did not render its grouped function-key list.");
  const crossCategorySearch = vm.runInContext(`(() => {
    const queries = [" Numpad Enter ", "volume up", "mouse wheel back", "switch fn2 layer", "lighting direction", "macro", "unassigned", "empty key", "transparent"];
    return queries.map((query) => mappingPickerEntries("keyboard", query).map(({ code }) => code));
  })()`, browser);
  equal(crossCategorySearch, [[88], [0x20e9], [0x4b01], [0xf102], [0xf308, 0xf318], [], [0], [0], [1]],
    "Keymap search must find actions outside the active category and preserve the selectable catalog.");
  const multipleSelection = vm.runInContext(`(() => {
    state.profile.selected = 2;
    state.selectedKeys = new Set([1, 2]);
    stagePerformance("normalPress", 1.25);
    const performanceMulti = english(performancePage()).includes("2 keys selected");
    state.remapProfile = null; // entering Remap from Performance
    keymapPage();
    const isolated = state.selectedKeys.size === 1 && state.selectedKeys.has(2);
    state.selectedKeys = new Set([1, 2]);
    const keymapMulti = english(keymapPage()).includes("2 keys selected");
    state.remapProfile = null;
    const result = [performanceMulti, isolated, keymapMulti, [...state.selectedKeys], state.profile.performance[1].normalPress, state.profile.performance[2].normalPress];
    clearDirty();
    return result;
  })()`, browser);
  equal(multipleSelection, [true, true, true, [1,2], 1.25, 1.25], "Remap must retain its own group without inheriting a Performance selection.");
  const performanceWorkflow = vm.runInContext(`(() => {
    state.page = "performance";
    state.profile.selected = 0;
    state.selectedKeys = new Set([0]);
    state.rtIndependentKeys.clear();
    state.showNormalReleaseExperimental = false;
    Object.assign(state.profile.performance[0], {
      mode: 0, normalPress: 1.25, normalRelease: 0.75,
      rtFirstTouch: 1.8, rtPress: 0.12, rtRelease: 0.12,
    });
    const standard = english(performanceControls());
    state.showNormalReleaseExperimental = true;
    const experimentalRelease = english(performanceControls());
    setRapidTriggerForSelection(true);
    const rapid = english(performanceControls());
    state.profile.performance[0].rtRelease = 0.28;
    state.rtIndependentKeys.add(rtIndependenceToken(0));
    const independent = english(performanceControls());
    setRtIndependenceForSelection(false);
    const linked = english(performanceControls());
    const result = {
      standard: standard.includes('id="actuationDistance"') && standard.includes('value="1.25"') && standard.includes('id="normalReleaseExperiment"') && !standard.includes('id="rtPress"') && !standard.includes('id="normalRelease"'),
      experimentalRelease: experimentalRelease.includes('id="normalRelease"') && experimentalRelease.includes('value="0.75"') && experimentalRelease.includes("Experimental fixed-mode release value"),
      rapid: rapid.includes('id="actuationDistance"') && rapid.includes('value="1.8"') && rapid.includes('min="0.001"') && rapid.includes('step="0.001"') && rapid.includes('id="rtPress"') && rapid.includes('id="rtRelease"') && rapid.includes('id="syncRt"') && rapid.includes('type="checkbox" checked'),
      precision: standard.includes('min="0.001"') && standard.includes('step="0.001"') && (stagePerformance("normalPress", 0.001), state.profile.performance[0].normalPress === 0.001),
      typable: standard.includes('id="actuationDistance" type="number" inputmode="decimal"') && standard.includes('data-keyboard-input="allow"'),
      noContinuousClaim: !rapid.includes("Continuous Rapid Trigger"),
      independent: independent.includes('id="syncRt"') && !independent.includes('id="syncRt" class="toggle" type="checkbox" checked') && independent.includes('id="rtRelease"') && independent.includes('value="0.28"'),
      linked: linked.includes('id="rtRelease"') && linked.includes('disabled') && state.profile.performance[0].rtPress === state.profile.performance[0].rtRelease,
      normalReleasePreserved: state.profile.performance[0].normalRelease,
    };
    state.showNormalReleaseExperimental = false;
    clearDirty();
    return result;
  })()`, browser);
  equal(performanceWorkflow, {
    standard: true, experimentalRelease: true, rapid: true, precision: true, typable: true, noContinuousClaim: true, independent: true,
    linked: true, normalReleasePreserved: 0.75,
  }, "Performance workflow must expose normalRelease experimentally and use intuitive synced or independent RT sensitivity.");
  const performanceReadback = vm.runInContext(`(() => {
    const expected = {
      mode: 0, normalPress: 1.2, normalRelease: 0.3,
      rtFirstTouch: 1.8, rtPress: 0.12, rtRelease: 0.12,
      pressDeadStroke: 0, releaseDeadStroke: 0,
      axisV2Id: 4352, axisRangeMax: 3440, axisCoefficient: 19100,
    };
    const normalized = performanceReadbackComparison(expected, {
      ...expected, normalRelease: 0.25, rtPress: 0.2,
      pressDeadStroke: 0.01, axisRangeMax: 3430,
    }, true);
    const rejectedTuning = performanceReadbackComparison(expected, {
      ...expected, normalPress: 1.3,
    }, false);
    const rejectedAxis = performanceReadbackComparison(expected, {
      ...expected, axisV2Id: 4608,
    }, true);
    return { normalized, rejectedTuning, rejectedAxis };
  })()`, browser);
  equal(performanceReadback, {
    normalized: {
      valid: true,
      hard: [],
      normalized: [
        "experimental normal release 0.3→0.25",
        "top dead zone 0→0.01",
        "switch range 3440→3430",
      ],
    },
    rejectedTuning: {
      valid: false,
      hard: ["actuation 1.2→1.3"],
      normalized: [],
    },
    rejectedAxis: {
      valid: false,
      hard: ["switch axis ID 4352→4608"],
      normalized: [],
    },
  }, "Performance verification must reject active-setting or switch-identity failures while accepting authoritative firmware normalization.");
  const deadZoneWorkflow = vm.runInContext(`(() => {
    state.profile.selected = 0;
    state.selectedKeys = new Set([0]);
    Object.assign(state.profile.performance[0], { pressDeadStroke: 0.22, releaseDeadStroke: 0.31 });
    setDeadZonesForSelection(false);
    const off = english(performanceControls());
    const zeroed = [state.profile.performance[0].pressDeadStroke, state.profile.performance[0].releaseDeadStroke];
    setDeadZonesForSelection(true);
    const restored = [state.profile.performance[0].pressDeadStroke, state.profile.performance[0].releaseDeadStroke];
    const result = {
      off: off.includes('id="deadZoneToggle"') && off.includes('value="0"') && off.includes("disabled"),
      zeroed,
      restored,
    };
    clearDirty();
    return result;
  })()`, browser);
  equal(deadZoneWorkflow, { off: true, zeroed: [0, 0], restored: [0.22, 0.31] }, "Disabling dead zones must write zero to both fields and restore the prior values when re-enabled.");
  const performanceIndicators = vm.runInContext(`(() => {
    state.page = "performance";
    const saved = clone(state.profile.performance);
    keys.forEach((key) => Object.assign(state.profile.performance[key.id], {
      mode: 0, normalPress: 2, pressDeadStroke: 0, releaseDeadStroke: 0,
    }));
    state.profile.performance[0].normalPress = 1.23;
    const actuationOnly = keyboardHtml();
    Object.assign(state.profile.performance[0], { mode: 1, rtFirstTouch: 1.45 });
    state.profile.performance[1].pressDeadStroke = 0.1;
    const flagged = keyboardHtml();
    state.profile.performance = saved;
    return {
      actuationOnly: actuationOnly.includes('<strong>1.230</strong><small>mm</small>') && !actuationOnly.includes('performance-flag'),
      rt: flagged.includes('class="performance-flag rt"'),
      dz: flagged.includes('class="performance-flag dz"'),
      values: (flagged.match(/class="performance-actuation"/g) || []).length,
    };
  })()`, browser);
  equal(performanceIndicators, { actuationOnly: true, rt: true, dz: true, values: 64 }, "The performance keyboard must show actuation values plus RT and DZ corner indicators.");
  const switchKeyboard = vm.runInContext(`(() => {
    state.page = "performance";
    state.performanceWorkspace = "switches";
    state.livePressDistance = true;
    state.switchCatalog = [{ axisV2Id: 4352, name: "Gateron Qilin HE" }];
    keys.forEach((key) => Object.assign(state.profile.performance[key.id], {
      axisV2Id: 4352, mode: 1, rtFirstTouch: 1.45,
      pressDeadStroke: 0.1, releaseDeadStroke: 0.1,
    }));
    const markup = keyboardHtml();
    state.performanceWorkspace = "tuning";
    state.livePressDistance = false;
    return {
      names: (markup.match(/class="switch-key-name"/g) || []).length,
      named: markup.includes("Gateron Qilin HE"),
      actuation: markup.includes("performance-actuation"),
      rtOrDz: markup.includes("performance-flag"),
      travel: markup.includes("press-distance-fill"),
    };
  })()`, browser);
  equal(switchKeyboard, { names: 64, named: true, actuation: false, rtOrDz: false, travel: false }, "Switch Selector mode must replace every virtual-key tuning indicator with its assigned switch name.");
  for (const label of ["Windows", "macOS", "250 Hz", "500 Hz", "1,000 Hz", "2,000 Hz", "4,000 Hz", "8,000 Hz"]) if (!settingsMarkup.includes(label)) throw new Error(`Device settings omitted mapped label ${label}.`);
  const limitedSystemMarkup = english(vm.runInContext(`(state.hardware.systemModes = [0], settingsPage())`, browser));
  if (!limitedSystemMarkup.includes("macOS")) throw new Error("macOS must remain selectable even when the device capability reply lists only Windows.");
  const livePressMarkup = english(vm.runInContext(`(() => {
    state.page = "performance";
    state.performanceWorkspace = "tuning";
    state.livePressDistance = true;
    state.selectedKeys = new Set([0]);
    state.switchCatalog = [];
    state.profile.performance[0].axisRangeMax = 3310;
    return performancePage();
  })()`, browser));
  for (const required of ['id="livePressDistanceToggle"', 'id="livePressPanel"', 'assets/images/axis.png', 'id="livePressValue"', 'id="pressedKeyList"', 'class="axis-actuation-marker"', 'id="livePressActuation"', 'Actuation tuning', 'Magnetic Switch Selector'])
    if (!livePressMarkup.includes(required)) throw new Error(`Live press distance omitted ${required}.`);
  equal(
    [...livePressMarkup.matchAll(/class="tuning-column-head"><h3 id="[^"]+">([^<]+)<\/h3>/g)].map((match) => match[1]),
    ["Actuation Point", "Rapid Trigger", "Deadzones"],
    "Actuation Tuning must show the three editors in order.",
  );
  if (livePressMarkup.includes('class="calibration-board-guide"')) throw new Error("Calibration legend must stay hidden until calibration starts.");
  for (const removedPerformanceTab of ['data-performance-tab=', 'Switch axis', '>Calibration</button>'])
    if (livePressMarkup.includes(removedPerformanceTab)) throw new Error(`Removed Performance tab remains: ${removedPerformanceTab}.`);
  if ((livePressMarkup.match(/data-travel-tick=/g) || []).length !== 35 || !livePressMarkup.includes('data-travel-max="3.310"') || !livePressMarkup.includes('>3.31</span>'))
    throw new Error("The switch gauge must use the focused key's exact 3.310 mm travel, with 0.1 mm ticks plus the exact endpoint.");
  if (!livePressMarkup.includes('class="press-distance-fill"')) throw new Error("The virtual keyboard must render a per-key live travel fill.");
  const focusRules = vm.runInContext(`(() => {
    state.hardware.travelValues.set(0, 500);
    state.hardware.travelValues.set(1, 2400);
    state.hardware.travelValues.set(2, 1800);
    state.selectedKeys = new Set();
    state.livePressSelectionOnly = false;
    const all = liveTravelTarget();
    state.selectedKeys = new Set([0, 2]);
    state.livePressSelectionOnly = true;
    const selected = liveTravelTarget();
    state.livePressSelectionOnly = false;
    return [[all.key.id, all.raw, all.travelMax, all.selectedCount], [selected.key.id, selected.raw, selected.travelMax, selected.selectedCount]];
  })()`, browser);
  equal(focusRules, [[1, 2400, 4, 0], [2, 1800, 4, 2]], "The live gauge must follow the furthest key globally or within a multi-key selection.");
  const calibrationMarkup = english(vm.runInContext(`(() => {
    state.calibrationActive = true;
    state.hardware.calibrationAdc.set(0, 913);
    state.hardware.calibrationRoute.set(0, 2000);
    state.hardware.calibrationStatus.set(0, 2);
    return performancePage();
  })()`, browser));
  for (const required of ['id="calibrationToggle"', 'class="calibration-fill"', 'class="calibration-adc"', '>913</span>', 'Live calibration matrix', 'Calibration status colors'])
    if (!calibrationMarkup.includes(required)) throw new Error(`Firmware calibration view omitted ${required}.`);
  if (calibrationMarkup.includes('class="calibration-state"')) throw new Error("Calibration keys must use status color instead of status text.");
  if ((calibrationMarkup.match(/calibration-key/g) || []).length !== 64) throw new Error("Calibration must annotate all 64 physical keys.");
  vm.runInContext("state.calibrationActive = false", browser);
  browser.switchCatalogSource = JSON.parse(read("assets/hall-effect-switches/catalog.json"));
  browser.switchCatalogSource.switches.find((entry) => entry.axisV2Id === 4352).display = {
    name: "Gateron Qilin HE",
    aliases: ["Kirin"],
    image: "assets/hall-effect-switches/images/qilin.webp",
  };
  const switchSelector = vm.runInContext(`(() => {
    state.switchCatalog = switchCatalogEntries(switchCatalogSource);
    state.switchCatalogStatus = "ready";
    state.performanceWorkspace = "switches";
    state.switchBrand = "all";
    state.switchSearch = "";
    state.selectedKeys = new Set([0, 1]);
    state.profile.selected = 0;
    const markup = performancePage();
    assignSwitchProfile(4352);
    const assigned = [0, 1].map((id) => ({
      id: state.profile.performance[id].axisV2Id,
      range: state.profile.performance[id].axisRangeMax,
      coefficient: state.profile.performance[id].axisCoefficient,
      tracked: state.switchAssignmentKeys.has(id),
    }));
    const result = {
      count: state.switchCatalog.length,
      cards: (markup.match(/data-axis-v2-id=/g) || []).length,
      tabs: markup.includes('data-performance-workspace="tuning"') && markup.includes('data-performance-workspace="switches"'),
      override: markup.includes("Gateron Qilin HE") && markup.includes("qilin.webp"),
      importedPhoto: markup.includes("assets/images/he_switch_images/8208.webp"),
      automaticImage: markup.includes("assets/images/he_switch_images/13184.webp"),
      unionwell: state.switchCatalog.filter((entry) => entry.brand === "Unionwell / Greetech").length,
      review: english(summarizeChanges()).some((entry) => entry.includes("Magnetic switch: Gateron Qilin HE (2 keys)")),
      assigned,
    };
    state.performanceWorkspace = "tuning";
    clearDirty();
    return result;
  })()`, browser);
  equal(switchSelector, {
    count: browser.switchCatalogSource.switches.length, cards: browser.switchCatalogSource.switches.length, tabs: true, override: true, importedPhoto: true, automaticImage: true, unionwell: 10, review: true,
    assigned: [
      { id: 4352, range: 3440, coefficient: 19100, tracked: true },
      { id: 4352, range: 3440, coefficient: 19100, tracked: true },
    ],
  }, "The magnetic switch selector must load the local catalog and stage the original driver's three axis metadata fields.");
  const completeSwitchRead = await vm.runInContext(`(async () => {
    const savedTransport = state.transport,
      savedPerformance = clone(state.profile.performance),
      savedHardware = new Map(state.hardware.performance),
      savedPage = state.page,
      savedWorkspace = state.performanceWorkspace;
    state.page = "overview";
    state.performanceWorkspace = "switches";
    state.hardware.performance.clear();
    state.switchAssignmentsStatus = "idle";
    state.switchCatalog = [
      { axisV2Id: 4352, name: "Gateron Qilin HE", color: "#44dd99", axisRangeMax: 3440 },
      { axisV2Id: 4608, name: "Gateron Jade HE", color: "#ff77bb", axisRangeMax: 3400 },
    ];
    state.transport = {
      connected: true,
      getPerformance: async (address) => {
        const key = keys.find((candidate) => {
          const mapped = position(candidate);
          return mapped.row === address.row && mapped.col === address.col;
        });
        return {
          ...state.profile.performance[key.id],
          axisV2Id: key.id % 2 ? 4352 : 4608,
          axisRangeMax: key.id % 2 ? 3440 : 3400,
          axisCoefficient: key.id % 2 ? 19100 : 18800,
        };
      },
    };
    const loaded = await readAllPerformanceRecords();
    state.switchCatalog = [
      { axisV2Id: 4352, name: "Gateron Qilin HE", color: "#44dd99", axisRangeMax: 3440 },
      { axisV2Id: 4608, name: "Gateron Jade HE", color: "#ff77bb", axisRangeMax: 3400 },
    ];
    state.page = "performance";
    const markup = keyboardHtml();
    const result = {
      loaded,
      cached: state.hardware.performance.size,
      ready: state.switchAssignmentsStatus,
      named: !markup.includes("Unassigned") && markup.includes("Gateron Qilin HE") && markup.includes("Gateron Jade HE"),
      colored: markup.includes("--switch-color:#44dd99") && markup.includes("--switch-color:#ff77bb"),
    };
    state.transport = savedTransport;
    state.profile.performance = savedPerformance;
    state.hardware.performance = savedHardware;
    state.page = savedPage;
    state.performanceWorkspace = savedWorkspace;
    state.switchAssignmentsStatus = "idle";
    return result;
  })()`, browser);
  equal(completeSwitchRead, { loaded: 64, cached: 64, ready: "ready", named: true, colored: true }, "Switch Selector must read and color all 64 assigned switch records without requiring individual key clicks.");
  if (!vm.runInContext("aboutPage()", browser).includes('src="about.html"')) throw new Error("About Us must render the author-owned HTML document.");
  vm.runInContext("state.livePressDistance = false; state.page = 'overview'", browser);
  const lightingMarkup = english(vm.runInContext(`(state.page = "lighting", state.lightingTab = "main", lightingPage())`, browser));
  for (const required of ['data-lighting-tab="main"', 'data-lighting-tab="perKey"', 'data-lighting-tab="strip"', '>Keyboard</button>', '>Per-key</button>', '>Light strip</button>', 'Unified live lighting', 'Keyboard + light strip', 'data-lighting-mode="19"', 'data-lighting-mode="20"', 'data-lighting-mode="21"', 'data-lighting-mode="22"', 'id="lightingBrightness"', 'id="lightingSpeed"', 'data-lighting-direction="0"', 'data-lighting-direction="1"', 'id="paletteColor"', 'id="upperLighting"', 'id="lowerLighting"', 'id="lightingLive"', 'class="rainbow'])
    if (!lightingMarkup.includes(required)) throw new Error(`Lighting overhaul omitted ${required}.`);
  if ((lightingMarkup.match(/data-spacebar-led-index=/g) || []).length !== 5 || !lightingMarkup.includes('class="spacebar-lighting-leds"'))
    throw new Error("Lighting preview must expose Space as five RGB cells without adding mapping keys.");
  for (const required of ['palette-editor enhanced-palette-editor', 'color-preview ', 'color-channel-grid editable-color-channels', 'id="paletteHex"', 'id="paletteRgbR" type="number"', 'id="paletteRgbG" type="number"', 'id="paletteRgbB" type="number"', 'Recently Used'])
    if (!lightingMarkup.includes(required)) throw new Error(`Lighting palette beautification omitted ${required}.`);
  const colorHistory = vm.runInContext(`(() => {
    rememberAppliedColors(Array.from({ length: 9 }, (_, index) => "#00000" + index));
    rememberAppliedColors(["#000004", "#AA00FF", "invalid"]);
    return [...readRecentLightingColors()];
  })()`, browser);
  equal(colorHistory, ["#000004", "#aa00ff", "#000000", "#000001", "#000002", "#000003", "#000005", "#000006"], "Recently Used must keep eight distinct normalized colors, moving reuse to the front.");
  if ((lightingMarkup.match(/data-keyboard-input="allow"/g) || []).length < 4) throw new Error("Palette HEX/RGB fields must remain typable while keyboard-test suppression is active.");
  if ((lightingMarkup.match(/class="decorative-frame"/g) || []).length !== 1) throw new Error("Lighting must render exactly one unified keyboard-and-strip preview.");
  const lightingCommand = lightingMarkup.match(/<section class="panel lighting-command">[\s\S]*?<\/section>/)?.[0] || "";
  const powerControls = ['id="lightingLive"', 'id="lightingOpen"', 'id="upperLighting"', 'id="lowerLighting"'];
  if (!powerControls.every((id, index) => lightingCommand.includes(id) && (index === 0 || lightingCommand.indexOf(id) > lightingCommand.indexOf(powerControls[index - 1])))) throw new Error("Live RGB, keyboard power and both LED-bank switches must appear in order in the Lighting command panel.");
  if (lightingMarkup.includes('class="panel full-span area-power-panel"')) throw new Error("Keyboard lighting must not retain an empty power panel after moving the switches.");
  for (const removedLightingPanel of ['dual-lighting-card', 'fn-lighting-card', 'fnLightingStatus', 'class="panel full-span capture-note experimental-note"'])
    if (lightingMarkup.includes(removedLightingPanel)) throw new Error(`Removed Lighting panel remains: ${removedLightingPanel}.`);
  if (!lightingMarkup.includes("UNADVERTISED") || lightingMarkup.includes("L21–L23 are experimental")) throw new Error("Unadvertised modes must remain labeled without an always-visible warning.");
  const experimentalLightingMarkup = english(vm.runInContext(`(state.profile.lighting.base.mode = 20, lightingPage())`, browser));
  if (!experimentalLightingMarkup.includes('class="capture-note experimental-note lighting-mode-warning"') || !experimentalLightingMarkup.includes("L21–L23 are experimental")) throw new Error("Selecting L21–L23 must reveal the contextual warning inside Lighting mode.");
  if (experimentalLightingMarkup.indexOf("lighting-mode-grid") > experimentalLightingMarkup.indexOf("lighting-mode-warning")) throw new Error("The experimental warning must appear below the Lighting mode grid.");
  vm.runInContext("state.profile.lighting.base.mode = 1", browser);
  const fnMappingRules = vm.runInContext(`(() => {
    const saved = clone(state.profile.keycodes), inheritedKey = keys[0], trigger = keys[8];
    state.hardware.keycodes.clear();
    state.profile.keycodes[0][inheritedKey.id] = 4;
    state.profile.keycodes[1][inheritedKey.id] = 1;
    state.profile.keycodes[2][inheritedKey.id] = 5;
    state.profile.keycodes[3][inheritedKey.id] = 4;
    state.profile.keycodes[0][trigger.id] = 0xf101;
    const result = [
      fnLightingKeyMeta(inheritedKey, 1),
      fnLightingKeyMeta(inheritedKey, 2),
      fnLightingKeyMeta(inheritedKey, 3),
      fnTriggerMappings().find((entry) => entry.key.id === trigger.id)?.layer,
    ];
    state.profile.keycodes = saved;
    state.hardware.keycodes.clear();
    return result;
  })()`, browser);
  equal(fnMappingRules, [
    { raw: 1, inherited: 4, resolved: 4, override: false },
    { raw: 5, inherited: 4, resolved: 5, override: true },
    { raw: 4, inherited: 5, resolved: 4, override: true },
    1,
  ], "Fn lighting must inherit transparent keys and identify only changed non-empty mappings as overrides.");
  for (const invalid of ["Effect 0", ">Left<", ">Right<"])
    if (lightingMarkup.includes(invalid)) throw new Error(`Lighting UI still exposes an invalid mapping: ${invalid}.`);
  const perKeyMarkup = english(vm.runInContext(`(state.lightingTab = "perKey", lightingPage())`, browser));
  for (const required of ['id="keyCustomEnabled"', 'id="keyColorSurface"', 'id="keyColorHue"', 'id="keyColorHex"', 'id="keyColorR" type="number"', 'id="keyColorG" type="number"', 'id="keyColorB" type="number"', 'data-key-color-preset=', 'id="loadCustomLighting"', 'id="clearKeyColor"', 'id="clearAllKeyColors"'])
    if (!perKeyMarkup.includes(required)) throw new Error(`Per-key lighting editor omitted ${required}.`);
  if ((perKeyMarkup.match(/data-keyboard-input="allow"/g) || []).length < 4) throw new Error("Per-key HEX/RGB fields must remain typable while keyboard-test suppression is active.");
  if (perKeyMarkup.includes('id="keyColor" type="color"')) throw new Error("Per-key lighting must not invoke the operating system's native color popup.");
  if ((perKeyMarkup.match(/class="decorative-frame"/g) || []).length !== 1 || !perKeyMarkup.includes("rectangular marquee") || !perKeyMarkup.includes('class="lighting-selection-marquee"')) throw new Error("Per-key must reuse the unified preview and explain rectangular marquee selection.");
  const perKeyMultiMarkup = english(vm.runInContext(`(state.lightingSelectedKeys = new Set([0, 1, 2]), lightingPage())`, browser));
  if (!perKeyMultiMarkup.includes("3 keys") || !perKeyMultiMarkup.includes("3 SELECTED")) throw new Error("Per-key multi-selection is not reflected in its editor.");
  const perKeyImmediatePreview = vm.runInContext(`(() => {
    state.lightingSelectedKeys = new Set([0, 1]);
    const staged = stagePerKeyPreviewColor("#ff3300");
    const result = [staged, state.profile.lighting.perKey[0], state.profile.lighting.perKey[1], state.profile.lighting.customEnabled[0], state.dirty.customLighting.has(0), state.dirty.customLighting.has(1)];
    clearDirty();
    return result;
  })()`, browser);
  equal(perKeyImmediatePreview, [true, "#ff3300", "#ff3300", true, true, true], "Per-key color changes must stage and preview all selected keys immediately.");
  const stripMarkup = english(vm.runInContext(`(state.lightingTab = "strip", state.profile.lighting.decorative.base.mode = 1, lightingPage())`, browser));
  for (const required of ['id="stripBrightness"', 'id="stripSpeed"', 'id="stripPaletteColor"', 'id="stripPaletteRgbR" type="number"', 'id="stripPaletteRgbG" type="number"', 'id="stripPaletteRgbB" type="number"', 'id="stripCustomEnabled"', 'id="stripColorHex"', 'id="stripColorChannelR" type="number"', 'id="stripColorChannelG" type="number"', 'id="stripColorChannelB" type="number"', 'id="loadStripLighting"', 'data-lighting-mode="4"'])
    if (!stripMarkup.includes(required)) throw new Error(`Decorative1 editor omitted ${required}.`);
  if ((stripMarkup.match(/data-keyboard-input="allow"/g) || []).length < 8) throw new Error("Light-strip palette and selected-LED HEX/RGB fields must remain typable while keyboard-test suppression is active.");
  if ((stripMarkup.match(/data-strip-led=/g) || []).length !== 38) throw new Error("Decorative1 must render all 38 addressable LEDs.");
  if ((stripMarkup.match(/class="decorative-frame"/g) || []).length !== 1 || !stripMarkup.includes("rectangular marquee over any of the four sides")) throw new Error("Light strip must reuse the unified preview and scope marquee selection to its four sides.");
  for (const side of ["top", "right", "bottom", "left"]) if (!stripMarkup.includes(`data-strip-side="${side}"`)) throw new Error(`Decorative1 omitted its ${side} physical side.`);
  if ((stripMarkup.match(/class="key /g) || []).length !== 64) throw new Error("Decorative1 perimeter must surround the live 64-key preview.");
  const stripMultiMarkup = english(vm.runInContext(`(state.stripSelection = new Set([2, 3, 4, 5]), lightingPage())`, browser));
  if (!stripMultiMarkup.includes("4 light strip LEDs selected") || !stripMultiMarkup.includes("4 SELECTED")) throw new Error("Light-strip multi-selection is not reflected in its editor.");
  const stripTypedColor = vm.runInContext(`(() => {
    const staged = stageStripPreviewColor("#123abc"), result = [staged, state.profile.lighting.decorative.perLed[2], state.profile.lighting.decorative.perLed[5], state.profile.lighting.decorative.customEnabled[2], state.dirty.decorativeLighting.has(5)];
    clearDirty(); return result;
  })()`, browser);
  equal(stripTypedColor, [true, "#123abc", "#123abc", true, true], "Typed strip HEX/RGB colors must stage every selected perimeter LED immediately.");
  for (const selectionFeature of ["beginLightingSelection", "updateLightingMarquee", "marqueeSelection", "event.ctrlKey", "bindLightingSelection"])
    if (!displaySource.includes(selectionFeature)) throw new Error(`Lighting selection omitted ${selectionFeature}.`);
  const marqueeSets = vm.runInContext(`([
    [...marqueeSelection(new Set([1, 2]), [2, 3], true)].sort((a, b) => a - b),
    [...marqueeSelection(new Set([1, 2]), [4, 5], false)].sort((a, b) => a - b),
  ])`, browser);
  equal(marqueeSets, [[1, 3], [4, 5]], "Lighting marquee must replace normally and toggle with Ctrl.");
  const changeSummary = english(vm.runInContext(`(state.dirty.lightingBase = true, state.profile.lighting.base.mode = 20, summarizeChanges())`, browser));
  if (!changeSummary.some((entry) => entry.includes("L21") && entry.includes("experimental"))) throw new Error("Apply review must identify experimental lighting changes.");
  vm.runInContext("clearDirty()", browser);
  if (displaySource.includes("Workspace saved in this browser. Connect to write it to the keyboard.")) throw new Error("Disconnected Apply must not masquerade as an onboard save.");
  if (!displaySource.includes("requestApplyChanges") || !displaySource.includes("summarizeChanges")) throw new Error("Apply review-confirm-write workflow is missing.");
  for (const autoApplyFeature of ["scheduleAutoApply", "flushAutoApply", "setAutoApply", "automatic = false"])
    if (!displaySource.includes(autoApplyFeature)) throw new Error(`Experimental auto apply omitted ${autoApplyFeature}.`);
  const css = read("styles.css");
  if (!css.includes("calc((var(--unit) + var(--key-gap)) * var(--u) - var(--key-gap))")) throw new Error("Wide keys do not compensate for the grid gaps they span.");
  for (const layoutRule of ['grid-template-areas: ". top ." "left keyboard right" ". bottom ."', ".lighting-context-perKey .unified-lighting-preview [data-strip-led]", ".lighting-context-strip .unified-lighting-preview [data-key]", ".lighting-selection-marquee"])
    if (!css.includes(layoutRule)) throw new Error(`Unified preview selection/layout scoping omitted ${layoutRule}.`);
  for (const themeRule of [':root[data-theme="dark"]', ':root[data-theme="light"]', "select:focus-visible", ".theme-choice.active", "--key-start", "--keyboard-deck", ".sidebar-preferences", ".layer-tabs", ".axis-actuation-marker", ".performance-workspace-tabs", ".switch-catalog-grid", ".profile-slot-row button", ".combination-modifier-grid", ".combination-report-diagram", ".mpt-stage-stack", ".mpt-key-grid", "grid-template-columns: repeat(6, minmax(0, 1fr))"])
    if (!css.includes(themeRule)) throw new Error(`Appearance/select styling omitted ${themeRule}.`);

  equal(API.DEVICE_FILTERS, [{ vendorId: 0x1ca6, productId: 0x300a, usagePage: 0xffb0, usage: 1 }], "WebHID filter changed.");
  equal(API.LIGHTING_OPEN_MODE, { OFF: 0, LOWER: 1, UPPER: 2, BOTH: 3 }, "Upper/lower lighting bit mapping changed.");
  equal(API.SOCD_MODE, { LAST_OVERRIDE: 0, A_PRIORITY: 1, B_PRIORITY: 2, NEUTRAL: 3 }, "SOCD mode mapping changed.");
  equal(API.SOCD_PAIR_MODES, [[0, 0], [1, 2], [2, 1], [3, 3]], "SOCD reciprocal mode bytes changed.");
  if (API.DECORATIVE_ROWS !== 1 || API.DECORATIVE_COLS !== 38) throw new Error("Decorative1 geometry changed.");
  equal(API.le16(0x1234), [0x34, 0x12], "Little-endian codec failed.");
  const encodedColors = API.encodeColors([{ r: 0x11, g: 0x22, b: 0x33, custom: true }]);
  equal(encodedColors.slice(0, 4), [0x33, 0x22, 0x11, 0xff], "Custom RGB must use B,G,R,flag order.");

  const device = new FakeDevice();
  const transport = new API.AE64HidTransport(device);
  await transport.open();
  const info = await transport.getDeviceInfo();
  if (info.boardIdHex !== "0030000a" || info.firmware !== "0.0.7.0") throw new Error("Device information decoder failed.");
  const socdReplies = await transport.setSocdPair({
    first: { row: 1, col: 2 }, second: { row: 1, col: 4 },
    keycodes: [4, 7], delay: 12, mode: API.SOCD_MODE.A_PRIORITY,
  });
  equal(device.sent.at(-2).packet.slice(0, 14), [6, 2, 1, 2, 6, 1, 4, 4, 0, 7, 0, 12, 0, 1], "SOCD Key A packet changed.");
  equal(device.sent.at(-1).packet.slice(0, 14), [6, 2, 1, 4, 6, 1, 2, 7, 0, 4, 0, 12, 0, 2], "SOCD Key B reciprocal packet changed.");
  equal(socdReplies.map(({ pairedCol, socdMode }) => [pairedCol, socdMode]), [[4, 1], [2, 2]], "SOCD write replies did not decode as a reciprocal pair.");
  const rsReplies = await transport.setRappySnappyPair({
    first: { row: 2, col: 3 }, second: { row: 2, col: 5 },
    keycodes: [4, 7], delay: 9,
  });
  equal(device.sent.at(-2).packet.slice(0, 13), [6, 2, 2, 3, 7, 2, 5, 4, 0, 7, 0, 9, 0], "RS Key A packet changed.");
  equal(device.sent.at(-1).packet.slice(0, 13), [6, 2, 2, 5, 7, 2, 3, 7, 0, 4, 0, 9, 0], "RS Key B reciprocal packet changed.");
  equal(rsReplies.map(({ type, pairedCol, delay }) => [type, pairedCol, delay]), [["RS", 5, 9], ["RS", 3, 9]], "RS write replies did not decode as a reciprocal pair.");
  const mptReply = await transport.setMultipointTrigger({
    position: { row: 3, col: 4 }, keycodes: [4, 58, 0], depths: [.5, 1.2, 3.3],
  });
  equal(device.sent.at(-1).packet.slice(0, 17), [6, 2, 3, 4, 2, 4, 0, 58, 0, 0, 0, 0xf4, 0x01, 0xb0, 0x04, 0xe4, 0x0c], "MPT mode-2 packet changed.");
  equal([mptReply.type, mptReply.keycodes, mptReply.depths], ["MPT", [4, 58, 0], [.5, 1.2, 3.3]], "MPT write reply did not decode three outputs and depths.");
  const dksReply = await transport.setDynamicKeystroke({
    position: { row: 4, col: 5 }, keycodes: [4, 5, 6, 7], travels: [10, 120, 120, 10], dbs: [.2, 3.4],
  });
  equal(device.sent.at(-1).packet.slice(0, 21), [6, 2, 4, 5, 1, 4, 0, 5, 0, 6, 0, 7, 0, 10, 120, 120, 10, 0xc8, 0, 0x48, 0x0d], "DKS mode-1 packet changed.");
  equal([dksReply.type, dksReply.keycodes, dksReply.travels, dksReply.deadzones], ["DKS", [4, 5, 6, 7], [10, 120, 120, 10], [.2, 3.4]], "DKS write reply did not decode four stages.");
  const mtReply = await transport.setModTap({ position: { row: 6, col: 7 }, keycodes: [4, 224], delay: 180 });
  equal(device.sent.at(-1).packet.slice(0, 11), [6, 2, 6, 7, 3, 4, 0, 224, 0, 180, 0], "Mod-Tap mode-3 packet changed.");
  equal([mtReply.type, mtReply.keycodes, mtReply.time], ["MT", [4, 224], 180], "Mod-Tap write reply did not decode tap/hold outputs and threshold.");
  const toggleReply = await transport.setToggleKey({ position: { row: 6, col: 8 }, keycode: 5, delay: 240 });
  equal(device.sent.at(-1).packet.slice(0, 9), [6, 2, 6, 8, 4, 5, 0, 240, 0], "Toggle mode-4 packet changed.");
  equal([toggleReply.type, toggleReply.keycode, toggleReply.time], ["TGL", 5, 240], "Toggle write reply did not decode output and delay.");
  const endReply = await transport.setEndKey({ position: { row: 6, col: 9 }, keycodes: [6, 7], delay: 25 });
  equal(device.sent.at(-1).packet.slice(0, 11), [6, 2, 6, 9, 5, 6, 0, 7, 0, 25, 0], "End mode-5 packet changed.");
  equal([endReply.type, endReply.keycodes, endReply.delay], ["END", [6, 7], 25], "End write reply did not decode press/release outputs and delay.");
  await transport.setMacroData({ macroId: 2, actions: [{ pressed: true, keycode: 4, delay: 1 }, { pressed: false, keycode: 4, delay: 25 }] });
  equal(device.sent.at(-1).packet.slice(0, 12), [7, 4, 2, 0, 4, 0, 1, 0x80, 4, 0, 25, 0], "Macro action-packet packing changed.");
  let macroDelayRejected = false;
  try { await transport.setMacroData({ macroId: 2, actions: [{ pressed: true, keycode: 4, delay: 32768 }] }); }
  catch (error) { macroDelayRejected = /32767/.test(english(error.message)); }
  if (!macroDelayRejected) throw new Error("Macro protocol must reject the original UI's off-by-one 32768 ms value instead of wrapping it.");
  const macroMode = await transport.setMacroMode({ macroId: 2, valid: true, actionCount: 2, repeatCount: 3, mode: 1 });
  equal([macroMode.macroId, macroMode.valid, macroMode.actionCount, macroMode.repeatCount, macroMode.mode], [2, true, 2, 3, 1], "Macro mode packet decode failed.");
  const pagedMacroActions = Array.from({ length: 31 }, (_, index) => ({ pressed: index % 2 === 0, keycode: 4 + (index % 20), delay: index + 1 }));
  const beforePagedWrite = device.sent.length;
  const writtenPages = await transport.setMacroActions({ macroId: 4, actions: pagedMacroActions });
  const pagedWritePackets = device.sent.slice(beforePagedWrite).filter(({ packet }) => packet[0] === 7 && packet[1] === 4);
  equal([API.MACRO_ACTIONS_PER_PAGE, writtenPages, pagedWritePackets.map(({ packet }) => packet[3]), pagedWritePackets.map(({ packet }) => packet.slice(4).filter(Boolean).length > 0)], [15, 3, [0, 1, 2], [true, true, true]], "Macro sequences must be written as page-numbered groups of 15 events.");
  const pagedMacroRead = await transport.getMacroActions(4, pagedMacroActions.length);
  equal(pagedMacroRead, pagedMacroActions.map(({ pressed, delay, keycode }) => ({ pressed, delay, keycode })), "Multi-page macro read-back must trim padding and preserve every action.");
  device.advanced.clear();
  device.performance.clear();
  browser.injectedTransport = transport;
  browser.pagedMacroActions = pagedMacroActions;
  const appliedMacro = await vm.runInContext(`(() => {
    state.transport = injectedTransport;
    state.macroDraft = { feature: "MACRO", hostId: 0, layer: 0, slot: 5, mode: 5, repeatCount: 2, valid: true, loaded: false, removeSlot: false, actions: pagedMacroActions };
    state.dirty.macro = true;
    return applyMacroDraft(state.macroDraft).then(() => {
      const cached = state.hardware.macros.get(5);
      const result = [cached.valid, cached.actionCount, cached.repeatCount, cached.mode, cached.actions.length];
      clearDirty(); return result;
    });
  })()`, browser);
  equal(appliedMacro, [true, 31, 65535, 5, 31], "Applying a hold macro must write every page, store the infinite-repeat sentinel, and verify the complete slot.");
  const clearedMacro = await vm.runInContext(`(() => {
    state.macroDraft = { feature: "MACRO", hostId: 0, layer: 0, slot: 6, mode: 1, repeatCount: 2, valid: true, loaded: true, removeSlot: true, actions: [] };
    state.dirty.macro = true;
    return applyMacroDraft(state.macroDraft).then(() => {
      const cached = state.hardware.macros.get(6);
      const result = [cached.valid, cached.actionCount, cached.repeatCount, cached.mode, cached.actions.length];
      clearDirty(); return result;
    });
  })()`, browser);
  equal(clearedMacro, [true, 0, 2, 1, 0], "Clearing macro data must preserve a valid slot and its playback settings while removing all events.");
  vm.runInContext("state.transport = injectedTransport; state.page = 'overview'; state.liveLighting = false; state.autoApply = true; state.profile.settings.sleepTime = 12; state.dirty.settings.add('sleepTime')", browser);
  const autoApplied = await vm.runInContext("flushAutoApply().then((ok) => [ok, dirtyCount(), state.autoApply, state.original.settings.sleepTime])", browser);
  equal(autoApplied, [true, 0, true, 12], "Experimental auto apply must write, verify, and clear a completed edit.");
  device.currentConfig = 2;
  const physicalProfileSync = await vm.runInContext("syncPhysicalProfile().then((changed) => [changed, state.profile.profileIndex, state.original.profileIndex])", browser);
  equal(physicalProfileSync, [true, 2, 2], "A physical profile switch must reload the active profile without a key press.");
  const nativeKeymapRead = transport.getKeyLayout.bind(transport);
  transport.getKeyLayout = (layer, row) => row === 3 ? Promise.reject(new Error("Keymap row unavailable")) : nativeKeymapRead(layer, row);
  device.currentConfig = 1;
  const incompleteProfile = await vm.runInContext("syncPhysicalProfile().catch(() => [state.profileNeedsReload, state.original.profileIndex])", browser);
  equal(incompleteProfile, [true, 2], "A partial keymap must leave the profile pending and preserve the confirmed baseline.");
  transport.getKeyLayout = nativeKeymapRead;
  const recoveredProfile = await vm.runInContext("syncPhysicalProfile().then((changed) => [changed, state.profileNeedsReload, state.original.profileIndex])", browser);
  equal(recoveredProfile, [true, false, 1], "The poller must retry an incomplete read even when the profile index matches.");
  vm.runInContext("state.profile.settings.sleepTime = 13; state.dirty.settings.add('sleepTime')", browser);
  device.currentConfig = 2;
  const pendingPacket = device.sent.length;
  equal(await vm.runInContext("applyChanges().then((ok) => [ok, dirtyCount()])", browser), [false, 1], "Apply must preserve staged edits after a physical profile switch.");
  equal(device.sent.slice(pendingPacket).map(({ packet }) => packet.slice(0, 3)), [[2, 3, 1]], "A profile mismatch must stop Apply before the first settings write.");
  vm.runInContext("revertChanges()", browser);
  await vm.runInContext("syncPhysicalProfile()", browser);
  vm.runInContext("state.transport = injectedTransport; state.profile.keycodes[2][0] = 0xbeef; state.dirty.mapping.add('2:0')", browser);
  const loadedLayerKeys = await vm.runInContext("readKeymapLayer(2)", browser);
  if (loadedLayerKeys !== 64) throw new Error(`Layer read loaded ${loadedLayerKeys} keys instead of 64.`);
  const layerReadback = vm.runInContext("[state.profile.keycodes[2][0], state.profile.keycodes[2][1], state.profile.keycodes[2][63], state.hardware.keycodes.get('2:63')]", browser);
  equal(layerReadback, [0xbeef, 0x1211, 0x125e, 0x125e], "Layer read must use the sparse factory column and preserve staged edits.");
  const displayedReadback = vm.runInContext(`(() => {
    const key = keys[1], token = "2:" + key.id;
    state.profile.keycodes[2][key.id] = 0xbeef;
    const hardwareValue = displayedKeycode(key, 2);
    state.dirty.mapping.add(token);
    const stagedValue = displayedKeycode(key, 2);
    state.dirty.mapping.delete(token);
    return [hardwareValue, stagedValue];
  })()`, browser);
  equal(displayedReadback, [0x1211, 0xbeef], "The keyboard preview must show refreshed hardware values unless an edit is staged.");
  vm.runInContext("clearDirty()", browser);

  const arbitraryFnAddress = vm.runInContext(`(() => {
    const trigger = keys[8], changed = keys[9], physicalFn = keys.find((key) => key.n === "Fn");
    state.hardware.keycodes.clear();
    keys.forEach((key) => {
      state.hardware.keycodes.set("0:" + key.id, key.id === physicalFn.id ? 0 : defaultKeycode(key));
      state.hardware.keycodes.set("1:" + key.id, 1);
    });
    state.hardware.keycodes.set("0:" + trigger.id, 0xf101);
    state.hardware.keycodes.set("1:" + changed.id, 0x20e9);
    return { ...position(trigger), id: trigger.id, changedId: changed.id };
  })()`, browser);
  device.pressedKey = { row: arbitraryFnAddress.row, col: arbitraryFnAddress.col, status: 3 };
  const liveFnState = await vm.runInContext("readFnLightingState()", browser);
  equal(liveFnState, { status: 3, layer: 1, triggerId: arbitraryFnAddress.id }, "Live Fn monitoring must follow any physical key mapped to an Fn layer, not only the key named Fn.");
  const appliedFnState = vm.runInContext(`(() => {
    updateFnLightingState(${liveFnState.status}, ${liveFnState.layer}, ${liveFnState.triggerId});
    const meta = fnLightingKeyMeta(keys[${arbitraryFnAddress.changedId}], state.hardware.fnLayer);
    return [state.hardware.fnPressed, state.hardware.fnLayer, state.hardware.fnTriggerId, meta.override, meta.resolved];
  })()`, browser);
  equal(appliedFnState, [true, 1, arbitraryFnAddress.id, true, 0x20e9], "The live Fn layer must expose changed mappings while preserving their firmware framebuffer colors.");
  const fnStatusRows = device.sent.filter(({ packet }) => packet[0] === 4 && packet[1] === 3 && packet[2] === 3).slice(-1).map(({ packet }) => packet[3]);
  equal(fnStatusRows, [arbitraryFnAddress.row], "Fn monitoring should read only rows containing active-layer trigger mappings.");
  vm.runInContext("updateFnLightingState(0); state.hardware.keycodes.clear()", browser);
  device.pressedKey = { row: 5, col: 5, status: 3 };

  const performance = await transport.getPerformance({ row: 2, col: 3 });
  if (performance.mode !== 1 || performance.normalPress !== 2 || performance.rtPress !== 0.15 || performance.axisV2Id !== 0x1234) throw new Error("Performance decoder failed.");
  await transport.setPerformance({ row: 2, col: 3 }, performance);
  const write = device.sent.at(-1).packet;
  equal(write.slice(0, 7), [4, 2, 2, 3, 1, 0xd0, 0x07], "Performance write header/actuation encoding failed.");
  await transport.setPerformance({ row: 2, col: 3 }, { ...performance, normalPress: 0.001 });
  equal(device.sent.at(-1).packet.slice(5, 7), [1, 0], "Performance protocol must preserve a 0.001 mm actuation value.");
  if (write.length !== 64) throw new Error("Every HID report must be zero-padded to 64 bytes.");
  vm.runInContext("state.transport = injectedTransport; state.page = 'performance'; state.livePressDistance = true; state.hardware.keyPositions.clear()", browser);
  await vm.runInContext("startTravel()", browser);
  const liveTravel = vm.runInContext("[state.hardware.travelValues.get(0), state.hardware.travelValues.get(1)]", browser);
  equal(liveTravel, [1200, 2300], "Live press distance must retain simultaneous per-key Route values.");
  const routeRows = device.sent.filter(({ packet }) => packet[0] === 4 && packet[1] === 3 && packet[2] === 1).slice(-6).map(({ packet }) => packet[3]);
  equal(routeRows, [0, 1, 2, 3, 4, 5], "Live press distance must sample all six firmware rows.");
  vm.runInContext("state.livePressDistance = false; stopTravelPolling(true); state.page = 'overview'", browser);
  vm.runInContext("state.page = 'performance'; state.transport = injectedTransport", browser);
  await vm.runInContext("startCalibration()", browser);
  vm.runInContext("stopCalibrationPolling()", browser);
  await vm.runInContext("startCalibrationPolling()", browser);
  const calibrationValues = vm.runInContext("[state.hardware.calibrationAdc.get(0), state.hardware.calibrationRoute.get(0), state.hardware.calibrationStatus.get(0), state.hardware.calibrationStatus.get(1)]", browser);
  equal(calibrationValues, [800, 1200, 2, 1], "Calibration must combine ADC, Route, and Calibrate matrices for every key.");
  for (const type of [0, 1, 2]) {
    const rows = device.sent.filter(({ packet }) => packet[0] === 4 && packet[1] === 3 && packet[2] === type).slice(-6).map(({ packet }) => packet[3]);
    equal(rows, [0, 1, 2, 3, 4, 5], `Calibration axis-data type ${type} must sample all six firmware rows.`);
  }
  await vm.runInContext("stopCalibration(true)", browser);
  if (!device.sent.some(({ packet }) => packet[0] === 2 && packet[1] === 6 && packet[2] === 0) || !device.sent.some(({ packet }) => packet[0] === 2 && packet[1] === 6 && packet[2] === 1)) throw new Error("Calibration start/end commands changed.");
  if (!device.sent.some(({ packet }) => packet[0] === 2 && packet[1] === 2 && packet[2] === 1)) throw new Error("Calibration save group changed.");
  vm.runInContext("state.page = 'overview'", browser);
  await transport.setKeyCode({ row: 1, col: 2 }, 0x1234, 3);
  equal(device.sent.at(-1).packet.slice(0, 7), [3, 4, 3, 1, 2, 0x34, 0x12], "Four-layer keycode write encoding failed.");
  await transport.setKeyCode({ row: 1, col: 2 }, 0xff04, 2);
  equal(device.sent.at(-1).packet.slice(0, 7), [3, 4, 2, 1, 2, 0x04, 0xff], "Extended combination keycode packet encoding failed.");
  await transport.saveParameters(API.SAVE_GROUP.LAYOUT);
  equal(device.sent.at(-1).packet.slice(0, 3), [2, 2, 4], "Layout save group changed.");
  await transport.setCustomLightingPacket(2, [{ r: 0x11, g: 0x22, b: 0x33, custom: true }]);
  equal(device.sent.at(-1).packet.slice(0, 8), [5, 4, 0, 2, 0x33, 0x22, 0x11, 0xff], "Custom-light packet changed.");
  await transport.setCustomLightingPacket(3, [{ r: 0x11, g: 0x22, b: 0x33, custom: false }]);
  equal(device.sent.at(-1).packet.slice(0, 8), [5, 4, 0, 3, 0x33, 0x22, 0x11, 0x00], "Cleared custom-light overrides must use flag 0.");
  const lightingAreas = await transport.getLightingAreas();
  equal(lightingAreas, [{ index: 0, count: 20, rows: 6, cols: 15 }, { index: 1, count: 5, rows: 1, cols: 38 }], "Lighting-area capability decoder failed.");
  const lightingBase = await transport.getLightingBase(0);
  equal(lightingBase, { area: 0, open: true, openMode: 3, mode: 19, brightness: 100, speed: 0, direction: 1, paletteIndex: 7 }, "Main-light base decoder failed.");
  await transport.setLightingBase(lightingBase, 0);
  equal(device.sent.at(-1).packet.slice(0, 10), [5, 2, 0, 0, 3, 19, 100, 0, 1, 7], "Main-light dual-LED packet mapping failed.");
  await transport.setLightingBase({ ...lightingBase, openMode: API.LIGHTING_OPEN_MODE.UPPER }, 0);
  equal(device.sent.at(-1).packet.slice(0, 5), [5, 2, 0, 0, 2], "North-facing-only lighting must encode value 2.");
  await transport.setLightingBase({ ...lightingBase, openMode: API.LIGHTING_OPEN_MODE.LOWER }, 0);
  equal(device.sent.at(-1).packet.slice(0, 5), [5, 2, 0, 0, 1], "South-facing-only lighting must encode value 1.");
  const decorativeBase = await transport.getLightingBase(1);
  equal(decorativeBase, { area: 1, open: true, openMode: 1, mode: 4, brightness: 80, speed: 50, direction: 0, paletteIndex: 2 }, "Decorative1 base decoder failed.");
  await transport.setCustomLightingPacket(2, [{ r: 1, g: 2, b: 3, custom: true }], 1);
  equal(device.sent.at(-1).packet.slice(0, 8), [5, 4, 1, 2, 3, 2, 1, 0xff], "Decorative1 custom packet changed.");
  const liveStrip = await transport.readLiveLighting(1, 38, 1);
  if (liveStrip.length !== 38 || liveStrip[0].r !== 40 || liveStrip[15].r !== 40) throw new Error("Live Decorative1 framebuffer decoding failed.");
  vm.runInContext(`(() => {
    state.transport = injectedTransport;
    state.page = "advanced";
    state.autoApply = false;
    state.profile.performance[0] = { ...state.profile.performance[0], mode: 0, normalPress: 1.11 };
    state.profile.performance[1] = { ...state.profile.performance[1], mode: 0, normalPress: 1.37 };
    state.hardware.performance.set(0, state.profile.performance[0]);
    state.hardware.performance.set(1, state.profile.performance[1]);
    state.hardware.advancedByKey.clear();
    state.advancedDraft = { keyAId: 0, keyBId: 1, delay: 5, socdMode: SOCD_MODE.NEUTRAL, keycodes: [41, 30] };
    state.dirty.advanced = true;
  })()`, browser);
  const socdPositions = vm.runInContext("[position(keys[0]), position(keys[1])]", browser);
  await transport.setPerformance(socdPositions[0], vm.runInContext("state.profile.performance[0]", browser));
  await transport.setPerformance(socdPositions[1], vm.runInContext("state.profile.performance[1]", browser));
  const socdApplied = await vm.runInContext("applyChanges().then((ok) => [ok, dirtyCount(), state.hardware.advanced.type, state.hardware.advanced.delay])", browser);
  equal(socdApplied, [true, 0, "SOCD", 5], "Apply must write, commit, and verify a complete SOCD pair.");
  const preservedSocdPerformance = await Promise.all(socdPositions.map((position) => transport.getPerformance(position)));
  equal(preservedSocdPerformance.map(({ mode, normalPress }) => [mode, normalPress]), [[0, 1.11], [0, 1.37]], "SOCD must restore both keys' existing Hall actuation tuning after the firmware resets the pair.");
  const socdIndicators = vm.runInContext(`(() => {
    state.page = "advanced";
    const markup = keyboardHtml();
    return [(markup.match(/class="advanced-indicator"/g) || []).length, state.hardware.advancedByKey.size, markup.includes('data-advanced-indicator="SOCD"'), english(markup).includes("SOCD Resolution enabled with")];
  })()`, browser);
  equal(socdIndicators, [2, 2, true, true], "Both keys in a verified SOCD pair must show its color-coded keyboard indicator.");
  const assignmentMarkup = english(vm.runInContext("advancedAssignmentsPanel()", browser));
  if ((assignmentMarkup.match(/data-advanced-assignment="SOCD"/g) || []).length !== 1 || !assignmentMarkup.includes('data-remove-advanced="0,1"'))
    throw new Error("A reciprocal SOCD pair must appear once in the assigned-feature list with a removal option.");
  if (!device.sent.some(({ packet }) => packet[0] === 2 && packet[1] === 2 && packet[2] === API.SAVE_GROUP.ADVANCED))
    throw new Error("SOCD Apply did not commit advanced save group 5.");
  const removalStaged = vm.runInContext(`(() => {
    toggleAdvancedRemoval("0,1");
    const markup = advancedAssignmentsPanel();
    return [dirtyCount(), state.dirty.advancedRemovals.size, english(markup).includes("Removal staged"), english(markup).includes("Undo removal"), english(summarizeChanges()).some((item) => item.includes("Remove advanced assignments"))];
  })()`, browser);
  equal(removalStaged, [2, 2, true, true, true], "Advanced assignment removal must remain staged and visible until Apply.");
  const removedSocd = await vm.runInContext("applyChanges().then((ok) => [ok, dirtyCount(), state.hardware.advancedByKey.size])", browser);
  equal(removedSocd, [true, 0, 0], "Applying a SOCD removal must clear both reciprocal records and the assignment list cache.");
  const clearedSocdRecords = await Promise.all(socdPositions.map((position) => transport.getAdvancedKey(position)));
  equal(clearedSocdRecords.map(({ mode }) => mode), [API.ADVANCED_MODE.NONE, API.ADVANCED_MODE.NONE], "SOCD removal did not clear both hardware records.");
  const preservedAfterRemoval = await Promise.all(socdPositions.map((position) => transport.getPerformance(position)));
  equal(preservedAfterRemoval.map(({ normalPress }) => normalPress), [1.11, 1.37], "Removing SOCD must preserve both keys' Hall tuning.");
  vm.runInContext(`(() => {
    state.profile.performance[2] = { ...state.profile.performance[2], mode: 0, normalPress: .83 };
    state.profile.performance[3] = { ...state.profile.performance[3], mode: 0, normalPress: 1.72 };
    state.hardware.performance.set(2, state.profile.performance[2]);
    state.hardware.performance.set(3, state.profile.performance[3]);
    state.advancedDraft = { feature: "RS", keyAId: 2, keyBId: 3, delay: 9, socdMode: SOCD_MODE.LAST_OVERRIDE, keycodes: [30, 31] };
    state.dirty.advanced = true;
  })()`, browser);
  const rsPositions = vm.runInContext("[position(keys[2]), position(keys[3])]", browser);
  await transport.setPerformance(rsPositions[0], vm.runInContext("state.profile.performance[2]", browser));
  await transport.setPerformance(rsPositions[1], vm.runInContext("state.profile.performance[3]", browser));
  const rsSummary = english(vm.runInContext("summarizeChanges()", browser));
  if (!rsSummary.some((item) => item.includes("RS:") && item.includes("deeper key wins"))) throw new Error("Apply review must describe the staged RS pair.");
  const rsApplied = await vm.runInContext("applyChanges().then((ok) => [ok, dirtyCount(), state.hardware.advanced.type, state.hardware.advanced.delay])", browser);
  equal(rsApplied, [true, 0, "RS", 9], "Apply must write, commit, and verify a complete Rappy Snappy pair.");
  const preservedRsPerformance = await Promise.all(rsPositions.map((position) => transport.getPerformance(position)));
  equal(preservedRsPerformance.map(({ mode, normalPress }) => [mode, normalPress]), [[0, .83], [0, 1.72]], "RS must restore both keys' existing Hall actuation tuning after the firmware resets the pair.");
  const rsIndicators = vm.runInContext(`(() => {
    state.page = "advanced";
    const keyboard = english(keyboardHtml()), assignments = english(advancedAssignmentsPanel());
    return [(keyboard.match(/data-advanced-indicator="RS"/g) || []).length, keyboard.includes("Rappy Snappy enabled with"), (assignments.match(/data-advanced-assignment="RS"/g) || []).length, assignments.includes('data-remove-advanced="2,3"'), assignments.includes("Deeper key wins")];
  })()`, browser);
  equal(rsIndicators, [2, true, 1, true, true], "A verified RS pair must show two colored indicators and one removable assignment entry.");
  vm.runInContext('toggleAdvancedRemoval("2,3")', browser);
  const removedRs = await vm.runInContext("applyChanges().then((ok) => [ok, dirtyCount(), state.hardware.advancedByKey.size])", browser);
  equal(removedRs, [true, 0, 0], "Applying an RS removal must clear both reciprocal records.");
  const preservedAfterRsRemoval = await Promise.all(rsPositions.map((position) => transport.getPerformance(position)));
  equal(preservedAfterRsRemoval.map(({ normalPress }) => normalPress), [.83, 1.72], "Removing RS must preserve both keys' Hall tuning.");
  vm.runInContext(`(() => {
    state.profile.keycodes[0][4] = 4; state.hardware.keycodes.set("0:4", 4);
    state.profile.performance[4] = { ...state.profile.performance[4], mode: 0, normalPress: 1.23, axisRangeMax: 3331 };
    state.hardware.performance.set(4, state.profile.performance[4]);
    state.advancedDraft = { feature: "MPT", hostId: 4, keycodes: [4, 58, 0], depths: [.5, 1.2, 3.3] };
    state.dirty.advanced = true;
  })()`, browser);
  const mptPosition = vm.runInContext("position(keys[4])", browser);
  await transport.setPerformance(mptPosition, vm.runInContext("state.profile.performance[4]", browser));
  const mptSummary = english(vm.runInContext("summarizeChanges()", browser));
  if (!mptSummary.some((item) => item.includes("MPT:") && item.includes("@ 0.5 mm") && item.includes("@ 1.2 mm"))) throw new Error("Apply review must describe the staged MPT outputs and depths.");
  const mptApplied = await vm.runInContext("applyChanges().then((ok) => [ok, dirtyCount(), state.hardware.advanced?.type || null, state.hardware.advanced?.depths || null])", browser);
  equal(mptApplied, [true, 0, "MPT", [.5, 1.2, 3.3]], "Apply must write, commit, and verify Multi-Point Trigger.");
  const preservedMptPerformance = await transport.getPerformance(mptPosition);
  equal([preservedMptPerformance.mode, preservedMptPerformance.normalPress, preservedMptPerformance.axisRangeMax], [0, 1.23, 3331], "MPT must restore the host key's Hall and switch-selector tuning after firmware reset.");
  const mptIndicators = vm.runInContext(`(() => {
    state.page = "advanced";
    const keyboard = english(keyboardHtml()), assignments = english(advancedAssignmentsPanel());
    return [(keyboard.match(/data-advanced-indicator="MPT"/g) || []).length, (assignments.match(/data-advanced-assignment="MPT"/g) || []).length, assignments.includes('data-remove-advanced="4"'), assignments.includes("@ 0.5 mm"), !assignments.includes("@ 3.3 mm")];
  })()`, browser);
  equal(mptIndicators, [1, 1, true, true, true], "MPT must show one colored keyboard indicator and one removable two-stage assignment.");
  vm.runInContext('toggleAdvancedRemoval("4")', browser);
  const removedMpt = await vm.runInContext("applyChanges().then((ok) => [ok, dirtyCount(), state.hardware.advancedByKey.size])", browser);
  equal(removedMpt, [true, 0, 0], "Applying an MPT removal must clear its single hardware record.");
  const preservedAfterMptRemoval = await transport.getPerformance(mptPosition);
  equal(preservedAfterMptRemoval.normalPress, 1.23, "Removing MPT must preserve the host key's Hall tuning.");
  const dksUi = vm.runInContext(`(() => {
    state.profile.keycodes[0][5] = 5; state.hardware.keycodes.set("0:5", 5);
    state.profile.performance[5] = { ...state.profile.performance[5], mode: 0, normalPress: .91, axisRangeMax: 3331 };
    state.hardware.performance.set(5, state.profile.performance[5]);
    state.advancedDraft = { feature: "DKS", hostId: 5, keycodes: [4, 5, 0, 0], travels: [0x83, 0x3c, 0, 0], dbs: [.8, 3.2] };
    const markup = english(dksEditor());
    return [(markup.match(/data-dks-point=/g) || []).length, markup.includes("Action lifecycle"), markup.includes("Shallow point · db1"), markup.includes("Deep point · db2"), DKS_TIMELINE_POINTS[3].mask, dksPointActive(0x18, 3)];
  })()`, browser);
  equal(dksUi, [28, true, true, true, 0x18, true], "DKS editor must expose four actions across the captured seven-cell lifecycle and merged bottom mask.");
  const dksPosition = vm.runInContext("position(keys[5])", browser);
  await transport.setPerformance(dksPosition, vm.runInContext("state.profile.performance[5]", browser));
  vm.runInContext("state.dirty.advanced = true", browser);
  const dksSummary = english(vm.runInContext("summarizeChanges()", browser));
  if (!dksSummary.some((item) => item.includes("DKS:") && item.includes("A1") && item.includes("P1 shallow press"))) throw new Error("Apply review must describe DKS actions using the original lifecycle labels rather than raw trigger bytes.");
  const dksApplied = await vm.runInContext("applyChanges().then((ok) => [ok, dirtyCount(), state.hardware.advanced?.type || null, state.hardware.advanced?.travels || null, state.hardware.advanced?.deadzones || null])", browser);
  equal(dksApplied, [true, 0, "DKS", [0x83, 0x3c, 0, 0], [.8, 3.2]], "Apply must write and read back the complete DKS lifecycle record.");
  const preservedDksPerformance = await transport.getPerformance(dksPosition);
  equal([preservedDksPerformance.normalPress, preservedDksPerformance.axisRangeMax], [.91, 3331], "DKS must restore the host key's Hall and switch-selector tuning after firmware reset.");
  const dksIndicators = vm.runInContext(`(() => {
    state.page = "advanced";
    const keyboard = english(keyboardHtml()), assignments = english(advancedAssignmentsPanel());
    return [(keyboard.match(/data-advanced-indicator="DKS"/g) || []).length, (assignments.match(/data-advanced-assignment="DKS"/g) || []).length, assignments.includes('data-remove-advanced="5"'), english(assignments).includes("P1 shallow press")];
  })()`, browser);
  equal(dksIndicators, [1, 1, true, true], "Verified DKS must show one colored keyboard indicator and one removable lifecycle assignment.");
  vm.runInContext('toggleAdvancedRemoval("5")', browser);
  const removedDks = await vm.runInContext("applyChanges().then((ok) => [ok, dirtyCount(), state.hardware.advancedByKey.size])", browser);
  equal(removedDks, [true, 0, 0], "Applying a DKS removal must clear its hardware record.");
  const otherKeyboard = new FakeDevice(), restartedKeyboard = new FakeDevice();
  otherKeyboard.serialByte = 43;
  restartedKeyboard.currentConfig = device.currentConfig;
  restartedKeyboard.reportRate = 3;
  browser.navigator.hid.getDevices = async () => [otherKeyboard, restartedKeyboard];
  vm.runInContext("state.transport = injectedTransport; state.profile.settings.reportRate = 3; state.dirty.settings.add('reportRate')", browser);
  equal(await vm.runInContext("applyChanges()", browser), true, "Apply must verify the requested polling rate after restart.");
  if (!device.sent.some(({ packet }) => JSON.stringify(packet.slice(0, 4)) === JSON.stringify([2, 5, 2, 3]))) throw new Error("Polling-rate write encoding changed.");
  equal(vm.runInContext("state.transport.device", browser) === restartedKeyboard, true, "Polling-rate reconnect must follow the original identity even when another authorized keyboard appears first.");
  equal([device.opened, otherKeyboard.opened], [false, false], "Polling-rate reconnect must close the old session and the unrelated probe.");

  if (device.sent.some(({ packet }) => packet[0] === 8)) throw new Error("Ordinary configuration sent a firmware command without starting an update.");
  console.log("Smoke test passed: WebHID packets, RGB mappings, Pages packaging, languages, integrated tools, and update isolation verified.");
}

main().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
