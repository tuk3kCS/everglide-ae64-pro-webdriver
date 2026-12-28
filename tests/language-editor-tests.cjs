"use strict";
// Serve a temporary copy. This test never posts to the developer's running editor.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { chromium } = require("playwright");

async function bounded(promise, name) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Timeout waiting for " + name)), 10000);
  });
  try { return await Promise.race([promise, timeout]); }
  finally { clearTimeout(timer); }
}

async function run() {
  const root = path.resolve(__dirname, "..");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ae64-lang-"));
  const xml = path.join(dir, "languages.xml");
  const initial = fs.readFileSync(path.join(root, "languages.xml"), "utf8");
  fs.writeFileSync(xml, initial);
  const server = spawn(process.platform === "win32" ? "python" : "python3", ["-B", "-c",
    "from editor import *; d=Path(os.environ['TEST_DIR']); s=make_server(0,d/'languages.xml',d/'backup'); print(s.host,flush=True); s.serve_forever()"],
    { cwd: path.join(root, "tools/language-editor"), env: { ...process.env, TEST_DIR: dir }, windowsHide: true });
  let browser;
  try {
    const host = (await bounded(Promise.race([
      once(server.stdout, "data"),
      once(server, "exit").then(() => { throw new Error("Editor stopped during startup"); })
    ]), "server startup"))[0].toString().trim();
    const origin = "http://" + host;
    const post = (data, caller = origin) => fetch(origin + "/save", {
      method: "POST", headers: { "Content-Type": "application/json", "X-AE64-Editor": "1", Origin: caller },
      body: JSON.stringify(data)
    });
    const info = await (await fetch(origin + "/catalog")).json();
    const edit = {version: info.version, edits: [{key:"profileNumber", code:"ru", text:"<b> {0} & {0}"}]};
    assert.equal((await post(edit,"https://example.org")).status,403);
    assert.equal((await post(edit)).status,422);
    assert.equal((await post({version:info.version, edits:Object.keys(info.languages).map(code => ({
      key:"profileNumber", code, text:"Test {9}"
    }))})).status,422);
    assert.equal((await fetch(origin + "/languages.xml")).status,404);
    assert.equal((await post({version:info.version,edits:[{key:"profileNumber",code:"vi",text:"\0{0}"}]})).status,422);
    assert.equal(fs.readFileSync(xml,"utf8"),initial);
    browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge" });
    const page = await browser.newPage({ viewport: { width: 1440, height: 848 } });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.setDefaultTimeout(9000);
    await page.goto(origin);
    const saved = () => page.waitForSelector('#status[data-state="ok"]');
    await saved();
    assert.equal(await page.locator("thead th").count(), 5);
    assert.equal(await page.locator("tbody tr").count(), 50);
    if (process.env.EDITOR_SCREENSHOT) await page.screenshot({path:process.env.EDITOR_SCREENSHOT});
    await page.click("#next");
    assert.match(await page.innerText("#counts"),/^51/);
    await page.selectOption("#language","ru");
    assert.equal(await page.locator("thead th").count(), 3);
    await page.fill("#search","profileNumber");
    const field = page.locator('textarea[data-code="ru"][data-key="profileNumber"]');
    await field.fill("Без параметра");
    assert.equal(await page.locator("#save").isDisabled(),true);
    assert.equal(await field.getAttribute("aria-invalid"),"true");
    await page.waitForTimeout(800);
    assert.equal(fs.readFileSync(xml,"utf8"),initial);
    await field.fill("Профиль {0} <тест> &");
    await saved();
    assert.ok(fs.readFileSync(xml, "utf8").includes("Профиль {0} &lt;тест&gt; &amp;"));
    assert.equal(fs.readFileSync(path.join(dir,"backup","previous.xml"),"utf8"),initial);
    await page.click("#undo");
    await saved();
    assert.equal(fs.readFileSync(xml,"utf8"),initial);
    // Edit a second time during a pending response.
    let notify, release;
    const arrived = new Promise(r => { notify = r; });
    const hold = new Promise(r => { release = r; });
    await page.route("**/save", async route => {
      const result = await route.fetch();
      notify();
      await hold;
      await route.fulfill({response: result});
    }, {times:1});
    await field.fill("Вариант {0}");
    await page.keyboard.press("Control+s");
    await bounded(arrived, "autosave");
    await field.fill("Итог {0}");
    release();
    await saved();
    assert.ok(fs.readFileSync(xml,"utf8").includes("Итог {0}"));
    await page.click("#clear");
    await page.selectOption("#filter","edited");
    assert.equal(await page.locator("tbody tr").count(),1);
    const external = fs.readFileSync(xml,"utf8") + "\n";
    fs.writeFileSync(xml,external);
    await field.fill("Не перезаписывать {0}");
    await page.click("#save");
    await page.waitForSelector('#status[data-state="error"]');
    assert.match(await page.innerText("#notice"),/changed on disk/);
    assert.equal(fs.readFileSync(xml,"utf8"),external);
    assert.deepEqual(errors,[]);
    console.log("PASS translation sheet, XML preservation, backups, autosave, input validation, concurrent edits and conflicts");
  } finally {
    await browser?.close();
    server.kill();
    if (server.exitCode === null && server.signalCode === null) await once(server,"exit");
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
