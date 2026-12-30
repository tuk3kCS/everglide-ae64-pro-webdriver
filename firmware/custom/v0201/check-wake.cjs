// Mock WebHID only. SPDX-License-Identifier: MIT
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({channel:'msedge'});
  try {
    const p = await browser.newPage({acceptDownloads:true});
    p.on('pageerror', e => {throw e});
    await p.addInitScript(() => {
      const h = new EventTarget(), d = new EventTarget();
      window.dev = d;
      window.choices = 0;
      Object.assign(d, {
        vendorId:0x1ca6, productId:0x300a, collections:[{usagePage:0xffb0, usage:1}],
        opened:false,
        async open() {
          if (window.failure === 'open') await new Promise(r => window.releaseOpen = r);
          d.opened = true;
        },
        async close() {
          if (window.failure === 'close') throw Error('close failed');
          d.opened = false;
        },
        async sendReport(id,q) {
          window.sent.push([q[0],q[1],q[8],q[9]]);
          if (window.failure === 'reply') return;
          const a = q.slice();
          if (a[0] === 1) {
            a.set([10,0,48,0,0,1,3,0],4);
            a.set([65,69,54,52,1,0,20,window.patch,window.alt?1:0],48);
          }
          if (a[0] === 16) {
            a[9] = ({63:24,56:36,57:54,66:44})[a[1]];
            a[10] = a[1] === 56 ? 1 : 2;
            if (a[1] === 66) {a[10]=1; a[22]=7; a[50]=6}
            if (a[1] === 63) a[27] = window.alt ? 1 : 2;
          }
          if (a[0] === 17) {
            a.set([0,78,83,2],5);
            a.set([76,71,84,49,2],16);
          }
          d.dispatchEvent(Object.assign(new Event('inputreport'), {data:new DataView(a.buffer)}));
        }
      });
      h.requestDevice = async () => { window.choices++; return [d] };
      h.getDevices = async () => window.multiple ? [d,d] : [d];
      Object.defineProperty(navigator,'hid',{value:h});
    });
    await p.goto(pathToFileURL(path.join(__dirname,'AE64-Wake.html')).href);
    const buttons = p.locator('[data-test]');
    for (const patch of [0,1]) {
      for (const [i,mode] of [[0,'Managed'],[1,'Factory'],[2,'timed out']]) {
        await p.evaluate(([i,patch]) => {
          window.sent=[]; window.patch=patch; window.alt=i===1;
          window.failure=i===2?'reply':''; window.multiple=i===1;
        },[i,patch]);
        await buttons.nth(i).click();
        await p.waitForFunction(() => !document.querySelector('button').disabled);
        const v = await p.evaluate(() => ({
          result:JSON.parse(log.textContent)[0], open:window.dev.opened, sent:window.sent
        }));
        assert(!v.open);
        if (i===2) { assert(v.result.result.includes(mode)); continue }
        assert.equal(v.result.active,mode);
        assert(v.result.lamp);
        assert.equal(Boolean(v.result.chooser),true);
        assert.equal(v.sent.filter(q=>q[0]===16 && q[1]===66).length,patch);
        if (patch) {
          assert.equal(v.result.wake.signals,7);
          assert.equal(v.result.wake.droppedPortEvents,6);
        }
      }
    }
    await p.evaluate(() => {window.failure='open'});
    await buttons.first().click();
    await p.waitForFunction(() => JSON.parse(log.textContent)[0].openPending);
    assert(await buttons.first().isDisabled());
    await p.evaluate(() => window.releaseOpen());
    await p.waitForFunction(() => !document.querySelector('button').disabled);
    assert.equal(await p.evaluate(() => window.dev.opened), false);
    await p.evaluate(() => {window.failure='close'});
    await buttons.first().click();
    await p.waitForFunction(() => JSON.parse(log.textContent)[0].closeFailed);
    assert(await buttons.first().isDisabled());
    const download = p.waitForEvent('download',{timeout:4000});
    await p.locator('#save').click();
    const file = await download;
    assert.equal(file.suggestedFilename(),'ae64-wake.json');
    const rows = JSON.parse(require('node:fs').readFileSync(await file.path(),'utf8'));
    assert.deepEqual(rows,await p.evaluate(()=>JSON.parse(log.textContent).reverse()));
    console.log('PASS mock WebHID both variants, v020 and v0201, timeouts, chooser, close and JSON');
  } finally {
    await browser.close();
  }
})();
