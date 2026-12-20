"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), vm = require("node:vm");
const { ensureProject, prepareSite, projects } = require("../../scripts/cloudflare-pages.cjs");
const { sourceKit } = require("../../scripts/package-firmware.cjs");
const source = fs.readFileSync(require.resolve("../../js/firmware/flasher.js"), "utf8");
const env = { CLOUDFLARE_PROJECT: "ae64pro", CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), CLOUDFLARE_API_TOKEN: "fixture" };
const project = env.CLOUDFLARE_PROJECT;
const info = { name: project, production_branch: "main", subdomain: project + ".pages.dev" };
const reply = (result, status = 200) => ({ status, ok: status === 200, json: async () => ({ success: status === 200, result }) });

async function test() {
  const calls = [];
  const origin = await ensureProject(env, async (url, options) => {
    assert.equal(options.redirect, "error");
    calls.push(options.method || "GET");
    if (options.method === "POST") {
      assert.ok(url.endsWith("/pages/projects"));
      assert.deepEqual(JSON.parse(options.body), { name: project, production_branch: "main" });
    } else assert.ok(url.endsWith("/pages/projects/" + project));
    return calls.length === 1 ? reply(null, 404) : reply(info);
  });
  assert.deepEqual(calls, ["GET", "POST", "GET"]);
  assert.equal(origin, "https://" + info.subdomain);
  assert.deepEqual(projects, ["ae64pro", "everglide-ae64-pro-webdriver"]);
  for (const name of projects) {
    const subdomain = name + ".pages.dev";
    const found = await ensureProject({ ...env, CLOUDFLARE_PROJECT: name }, async () =>
      reply({ ...info, name, subdomain }));
    assert.equal(found, "https://" + subdomain);
  }
  await assert.rejects(ensureProject({ ...env, CLOUDFLARE_PROJECT: "other" }, async () => assert.fail()), /project/);
  await assert.rejects(ensureProject({ CLOUDFLARE_PROJECT: project }, async () => assert.fail()), /secrets/);
  await assert.rejects(ensureProject(env, async (_, opts) => {
    assert.ok(!opts.method);
    return reply(null, 403);
  }), /HTTP 403/);
  for (const override of [{ source: { type: "github" } }, { production_branch: "dev" },
    { name: "other" }, { subdomain: "ae64pro-123.pages.dev" }, { subdomain: projects[1] + ".pages.dev" },
    { subdomain: "preview." + info.subdomain }, { subdomain: info.subdomain + ".example.org" }])
    await assert.rejects(ensureProject(env, async () => reply({ ...info, ...override })), /Expected|Unexpected/);

  const site = fs.mkdtempSync(path.join(os.tmpdir(), "ae64-cf-"));
  try {
    const root = path.join(site, "_releases/test");
    const scripts = ["index.html", "legacy/index.html", "js/firmware/flasher.js"];
    const archive = path.join(root, "firmware", sourceKit.file);
    fs.writeFileSync(path.join(site, "release.json"), JSON.stringify({ release: "test" }));
    const homepage = '<head><meta name="google-site-verification" content="existing"></head>';
    const tag = '<meta name="google-site-verification" content="R3_jZZciW0_Ok8cyaW-a2UIBmVvXuW6cJAQMxNv4x3g" />';
    for (const host of ["https://" + projects[1] + ".pages.dev", origin]) {
      fs.writeFileSync(path.join(site, "index.html"), homepage);
      for (const name of [...scripts, "firmware/" + sourceKit.file]) {
        fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
        fs.writeFileSync(path.join(root, name), name === "index.html" ? homepage + source : source);
      }
      prepareSite(site, host);
      for (const dir of [site, root]) {
        const head = fs.readFileSync(path.join(dir, "index.html"), "utf8").split("</head>")[0];
        assert.ok(head.includes('content="existing"'));
        assert.equal(head.includes(tag), host === origin);
      }
      assert.ok(!fs.existsSync(archive));
    }
    for (const name of scripts) {
      const app = { AE64Protocol: {} };
      const code = fs.readFileSync(path.join(root, name), "utf8");
      vm.runInNewContext(name === "index.html" ? code.split("</head>")[1] : code, app);
      assert.equal(app.AE64Firmware.sourceKitIncluded, false);
      for (const route of ["/", "/legacy/", "/_releases/test/"]) {
        app.location = new URL(origin + route);
        assert.ok(app.AE64Firmware.testFirmwares().length > 0);
        assert.equal(app.AE64Firmware.localDevelopmentDownloads().length, 0);
      }
      for (const url of ["https://preview." + info.subdomain, "http://" + info.subdomain,
        origin + ".example.org", origin + ":8443", "https://other.pages.dev", "https://" + projects[1] + ".pages.dev"]) {
        app.location = new URL(url);
        assert.equal(app.AE64Firmware.testFirmwares().length, 0);
      }
    }
  } finally {
    fs.rmSync(site, { recursive: true, force: true });
  }
  console.log("Cloudflare Pages project, packaging and origin tests passed.");
}
test().catch(error => { console.error(error); process.exitCode = 1; });
