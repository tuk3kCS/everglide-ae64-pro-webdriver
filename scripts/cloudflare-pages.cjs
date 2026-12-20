"use strict";
const fs = require("node:fs");
const path = require("node:path");

const projects = Object.freeze(["ae64pro", "everglide-ae64-pro-webdriver"]);

async function ensureProject({ CLOUDFLARE_PROJECT: project, CLOUDFLARE_ACCOUNT_ID: id, CLOUDFLARE_API_TOKEN: token }, request = fetch) {
  if (!projects.includes(project)) throw new Error("Unexpected Cloudflare Pages project.");
  if (!/^[a-f0-9]{32}$/i.test(id) || !token)
    throw new Error("Check the CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN repository secrets.");
  const endpoint = "https://api.cloudflare.com/client/v4/accounts/" + id + "/pages/projects";
  const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
  const get = () => request(endpoint + "/" + project, { headers, redirect: "error" });
  let response = await get();
  if (response.status === 404) {
    response = await request(endpoint, {
      method: "POST", headers, redirect: "error",
      body: JSON.stringify({ name: project, production_branch: "main" }),
    });
    if (response.ok) response = await get();
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.success) {
    const code = Number(body.errors?.[0]?.code) || "unknown";
    throw new Error("Cloudflare Pages HTTP " + response.status + " (code " + code +
      "). Check the account ID and API token with Cloudflare Pages Edit permission.");
  }
  const info = body.result;
  if (info?.name !== project || info.production_branch !== "main" || info.source?.type)
    throw new Error("Expected a Direct Upload project with production branch main.");
  if (info.subdomain !== project + ".pages.dev")
    throw new Error("Unexpected Cloudflare Pages production hostname.");
  return "https://" + info.subdomain;
}

// Work only on the unpacked copy of the tested GitHub Pages artifact.
function prepareSite(site, origin) {
  const { sourceKit } = require("./package-firmware.cjs");
  const { release } = JSON.parse(fs.readFileSync(path.join(site, "release.json"), "utf8"));
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,95}$/.test(release)) throw new Error("Invalid release ID.");
  const root = path.join(site, "_releases", release);
  // Keep this Search Console verification on the primary host, before and after launch.
  if (origin === "https://ae64pro.pages.dev") {
    const tag = '<meta name="google-site-verification" content="R3_jZZciW0_Ok8cyaW-a2UIBmVvXuW6cJAQMxNv4x3g" />';
    for (const dir of [site, root]) {
      const home = path.join(dir, "index.html");
      const html = fs.readFileSync(home, "utf8");
      if (!html.includes("</head>")) throw new Error("Missing homepage head in " + home);
      fs.writeFileSync(home, html.replace("</head>", "  " + tag + "\n</head>"));
    }
  }
  const marker = "const cloudflareOrigin = null;";
  for (const file of ["index.html", "legacy/index.html", "js/firmware/flasher.js"]) {
    const target = path.join(root, file);
    const code = fs.readFileSync(target, "utf8");
    if (code.split(marker).length !== 2) throw new Error("Missing or duplicate origin marker in " + file);
    fs.writeFileSync(target, code.replace(marker, "const cloudflareOrigin = " + JSON.stringify(origin) + ";"));
  }
  // The source kit exceeds the 25 MiB asset limit. All flashable images stay in place.
  fs.unlinkSync(path.join(root, "firmware", sourceKit.file));
  fs.writeFileSync(path.join(site, "_headers"), "/release.json\n  Cache-Control: no-store\n");
  fs.writeFileSync(path.join(site, "404.html"), "<title>Not found</title><a href='/'>Open the web driver</a>\n");
}

async function main() {
  const project = process.env.CLOUDFLARE_PROJECT;
  const origin = await ensureProject(process.env);
  prepareSite("_site", origin);
  fs.appendFileSync(process.env.GITHUB_OUTPUT, "project=" + project + "\norigin=" + origin + "\n");
  console.log("Cloudflare production site " + origin);
}

if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
module.exports = { projects, ensureProject, prepareSite };
