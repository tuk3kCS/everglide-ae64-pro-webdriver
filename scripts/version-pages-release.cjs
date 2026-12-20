"use strict";

const fs = require("node:fs");
const path = require("node:path");

const releaseIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,95}$/;
const githubPagesOrigin = "https://tuk3kcs.github.io";
const githubPagesPath = "/everglide-ae64-pro-webdriver/";
const canonicalOrigin = "https://ae64pro.pages.dev/";
const editions = [
  { file: "index.html", base: "./", route: "" },
  { file: "legacy/index.html", base: "../", route: "legacy/" },
];

function launcher(html, { file, base, route }) {
  // Keep the page title, search metadata and structured data in the public entry.
  const head = html.slice(0, html.indexOf("</head>"))
    .replace(/^[ \t]*<(?:base\b|link rel="stylesheet"\s|script src=)[^\n]*\n/gm, "")
    .replaceAll('href="favicon.', 'href="' + base + 'favicon.');
  return `${head}
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #191a1c; color: #f5f6fa; font: 1rem/1.5 system-ui, sans-serif; }
    main { max-width: 35rem; padding: 1.5rem; text-align: center; }
    h1 { margin: 0; font-size: 1.5rem; }
    p { color: #c2c7d1; }
    nav { display: flex; flex-wrap: wrap; justify-content: center; gap: .5rem 1.5rem; }
    a, #releaseStatus { color: #ffd456; }
    button { padding: .65rem 1rem; background: #ffd456; color: #191a1c; border: 0; border-radius: .5rem; cursor: pointer; font: inherit; }
  </style>
</head>
<body>
  <main>
    <h1>Everglide AE64 Pro Web Driver${route ? " · Legacy Mode" : ""}</h1>
    <p>${route
      ? "Use the classic interface to configure Hall-effect switches, calibrate keys and manage onboard profiles."
      : "AE64 Pro Reloaded is an independent web driver for the Everglide AE64 Pro magnetic keyboard. Remap keys, tune Rapid Trigger and SOCD, customize RGB lighting and update firmware."}</p>
    <p>Connect your keyboard in desktop Chrome or Edge. Settings go directly to the keyboard through WebHID. No account is required.</p>
    <nav>
      <a href="${route ? "../" : "legacy/"}">${route ? "AE64 Pro Reloaded" : "Legacy mode"}</a>
      <a href="https://github.com/tuk3kCS/everglide-ae64-pro-webdriver">Source code and documentation</a>
    </nav>
    <p id="releaseStatus" role="status">Checking for the latest release…</p>
    <button id="retryRelease" type="button" hidden>Try again</button>
    <noscript><p><a href="${canonicalOrigin}${route}">Open the driver on Cloudflare Pages</a>. Enable JavaScript to use the driver.</p></noscript>
  </main>
  <script>
    const releaseStatus = document.querySelector("#releaseStatus");
    const retryRelease = document.querySelector("#retryRelease");
    retryRelease.onclick = () => location.reload();

    async function openLatestRelease() {
      const current = new URL(location.href);
      if (current.origin === ${JSON.stringify(githubPagesOrigin)} &&
          current.pathname.startsWith(${JSON.stringify(githubPagesPath)})) {
        const destination = new URL(${JSON.stringify(route)}, ${JSON.stringify(canonicalOrigin)});
        destination.search = current.search;
        destination.hash = current.hash;
        location.replace(destination);
        return;
      }
      const root = new URL(${JSON.stringify(base)}, location.href);
      const manifest = new URL("release.json", root);
      manifest.searchParams.set("check", Date.now().toString(36));
      const response = await fetch(manifest, { cache: "no-store", signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error("Release check failed.");
      const { release } = await response.json();
      if (typeof release !== "string" || !${releaseIdPattern}.test(release))
        throw new Error("Invalid release identifier.");
      const entry = new URL("_releases/" + release + "/" + ${JSON.stringify(file)}, root);
      entry.search = current.search;
      entry.hash = current.hash;
      location.replace(entry);
    }

    openLatestRelease().catch(() => {
      releaseStatus.textContent = "Could not load the current release. Try again.";
      retryRelease.hidden = false;
    });
  </script>
</body>
</html>
`;
}

// Serve the UI as one release-specific response. Keep separate script elements
// so classic script scopes, strict mode and execution order stay unchanged.
function embedInterface(html, target) {
  const bundled = html.replace(/<link rel="stylesheet" href="([^"]+)">|<script src="([^"]+)"><\/script>/g, (_, css, js) => {
    const file = (css || js).split("?")[0];
    if (!/^[\w/-]+\.(css|js)$/.test(file) || !file.endsWith(css ? ".css" : ".js"))
      throw new Error("Unexpected interface asset: " + file);
    let content = fs.readFileSync(path.join(target, file), "utf8");
    const tag = css ? "style" : "script";
    if (new RegExp("</" + tag, "i").test(content))
      throw new Error("Unsafe inline closing tag in " + file);
    if (css) {
      // Relative font/image paths now resolve from the release root.
      content = content.replace(/url\((["']?)([^"')]+)\1\)/gi, (original, quote, url) => {
        if (/^(?:[a-z]+:|\/|#)/i.test(url)) return original;
        return "url(" + quote + path.posix.join(path.posix.dirname(file), url) + quote + ")";
      });
    }
    return `<${tag} data-source="${file}">\n${content}\n</${tag}>`;
  });
  if (/<script\b[^>]*\bsrc=|<link\b[^>]*rel=["']stylesheet["']/i.test(bundled))
    throw new Error("Unbundled script or stylesheet in Pages entry.");
  return bundled;
}

function pinRuntime(html, { base, route }, release) {
  return html.replace(/^[ \t]*<base\b[^>]*>\r?\n/gm, "")
    .replace("<head>", `<head>
  <base href="${base}">
  <script>
  {
    // Resolve the release's assets before restoring the public address.
    const runtimeRoot = new URL(${JSON.stringify(base)}, location.href);
    document.querySelector("base").href = runtimeRoot.href;
    const publicEntry = new URL(${JSON.stringify(`../../${route}`)}, runtimeRoot);
    globalThis.AE64_PAGES_RELEASE = {
      id: ${JSON.stringify(release)},
      manifest: new URL("../../release.json", runtimeRoot).href,
    };
    publicEntry.search = location.search;
    publicEntry.hash = location.hash;
    history.replaceState(null, "", publicEntry);
  }
  </script>`)
    .replace(/href="legacy\//g, 'href="../../legacy/');
}

function versionPagesRelease(destination, release) {
  if (typeof release !== "string" || !releaseIdPattern.test(release))
    throw new Error("Pass a release identifier with letters, digits and hyphens.");
  const site = path.resolve(destination);
  const releases = path.join(site, "_releases");
  if (fs.existsSync(releases)) throw new Error("Package a fresh site before versioning it.");
  const pages = editions.map((edition) => ({
    ...edition,
    html: fs.readFileSync(path.join(site, edition.file), "utf8"),
  }));
  const alias = fs.readFileSync(path.join(site, "v2/index.html"));
  const about = fs.readFileSync(path.join(site, "about.html"), "utf8")
    .replace("<head>", `<head>\n  <base href="_releases/${release}/">`);
  const publicFiles = new Set(["robots.txt", "sitemap.xml", ".nojekyll"]);
  const runtime = fs.readdirSync(site).filter((name) => !publicFiles.has(name));
  const target = path.join(releases, release);
  fs.mkdirSync(target, { recursive: true });
  for (const name of runtime) fs.renameSync(path.join(site, name), path.join(target, name));
  // Public launchers and redirects need icons before the versioned UI loads.
  for (const icon of ["favicon.ico", "favicon.svg"])
    fs.copyFileSync(path.join(target, icon), path.join(site, icon));

  for (const page of pages) {
    const entry = pinRuntime(page.html, page, release);
    fs.writeFileSync(path.join(target, page.file), embedInterface(entry, target));
    fs.mkdirSync(path.dirname(path.join(site, page.file)), { recursive: true });
    fs.writeFileSync(path.join(site, page.file), launcher(page.html, page));
  }
  fs.mkdirSync(path.join(site, "v2"));
  fs.writeFileSync(path.join(site, "v2/index.html"), alias);
  fs.writeFileSync(path.join(site, "about.html"), about);
  fs.writeFileSync(path.join(site, "release.json"), JSON.stringify({ release }) + "\n");
}

if (require.main === module) {
  const [, , destination, release] = process.argv;
  versionPagesRelease(destination, release);
  console.log(`Packaged GitHub Pages release ${release}.`);
}

module.exports = { versionPagesRelease };
