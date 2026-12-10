"use strict";

const flashInventoryFirmware = "0.12.0.1";
const flashInventoryBase = 0x80020000;
const flashInventoryPageBytes = 4096;
const flashInventoryPageCount = 64;
const flashInventoryPrefix = [0x10, 0x2a, 1, 0, 0x46, 0x4c, 0x53, 0x31];
const flashInventoryView = { report: null, transport: null, scan: null, message: "", sequence: 0 };
const flashHex = (value) => "0x" + value.toString(16).toUpperCase().padStart(8, "0");
const flashInventoryAvailable = () => connected() && state.hardware.info?.customFirmware === flashInventoryFirmware;

async function flashInventoryRequest(transport, page, beforeSend) {
  const prefix = [...flashInventoryPrefix];
  prefix[3] = flashInventoryView.sequence++ & 255;
  const reply = await transport.raw(
    page === undefined ? [...prefix, 0, 0] : [...prefix, 0, 1, page],
    { beforeSend, matcher: (data) => data.length === 64 && prefix.every((byte, i) => data[i] === byte) },
  );
  if (reply[8] === 3) throw new Error("The keyboard is busy with another operation. Run the scan again after it finishes.");
  if (reply[8]) throw new Error(`The keyboard rejected the flash request (status ${reply[8]}).`);
  if (reply[9] !== (page === undefined ? 16 : 13)) throw new Error("The keyboard returned an unexpected flash report.");
  return new DataView(reply.buffer, reply.byteOffset + 10, reply[9]);
}

function flashInventoryPanel() {
  return `<section class="panel full-span">
    <div class="panel-head"><div><h2>Application flash inventory</h2>
    <p>Read checksums and blank status for 64 pages in the application bank. A blank page alone does not establish that it can be reused.</p></div></div>
    <div class="apply-row">
      <button class="button ghost" type="button" id="flashInventoryStart" disabled>Scan application flash</button>
      <button class="button ghost" type="button" id="flashInventoryStop" hidden>Stop scan</button>
      <button class="button ghost" type="button" id="flashInventoryExport" disabled>Export JSON</button>
    </div>
    <progress id="flashInventoryProgress" aria-label="Application flash pages scanned" max="${flashInventoryPageCount}" value="0" hidden></progress>
    <p id="flashInventoryStatus" role="status"></p>
    <div id="flashInventoryResults"></div>
  </section>`;
}

function flashInventoryResults(report) {
  if (!report?.pages.length) return "";
  const tailBytes = report.bankEndExclusive - report.imageEndExclusive;
  const observedTailBytes = report.pages.reduce((total, page) => total + page.tailBytes, 0);
  const nonblankTailBytes = report.pages.reduce((total, page) => total + page.nonblankTailBytes, 0);
  const rows = report.pages.map((page) => {
    const blank = page.nonblankBytes === 0 ? "Blank" : "Data";
    const tail = page.tailBytes ? `${page.nonblankTailBytes.toLocaleString()} / ${page.tailBytes.toLocaleString()}` : "—";
    return `<tr><th scope="row">${page.index + 1}</th><td>${flashHex(page.address)}</td><td>${flashHex(page.crc32)}</td>
      <td>${blank} · ${page.nonblankBytes.toLocaleString()}</td><td>${tail}</td></tr>`;
  }).join("");
  return `<ul class="fact-list">
    <li><span>Application bank</span><strong>${flashHex(report.bankStart)}–${flashHex(report.bankEndExclusive - 1)}</strong></li>
    <li><span>First byte after this firmware image</span><strong>${flashHex(report.imageEndExclusive)}</strong></li>
    <li><span>Bytes after image checked</span><strong>${observedTailBytes.toLocaleString()} / ${tailBytes.toLocaleString()}</strong></li>
    <li><span>Non-blank bytes after image</span><strong>${nonblankTailBytes.toLocaleString()}</strong></li>
  </ul>
  <details class="flash-inventory-details"><summary>Page results</summary>
    <div class="flash-inventory-table"><table>
      <thead><tr><th scope="col">Page</th><th scope="col">Address</th><th scope="col">CRC-32</th>
      <th scope="col">Status · non-blank bytes</th><th scope="col">Tail bytes non-blank / checked</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
  </details>`;
}

function updateFlashInventoryPanel(refreshResults = true) {
  const start = document.querySelector("#flashInventoryStart");
  if (!start) return;
  const available = flashInventoryAvailable();
  const current = available && flashInventoryView.transport === state.transport;
  const report = current ? flashInventoryView.report : null;
  const scan = flashInventoryView.scan;
  start.disabled = !available || Boolean(scan);
  const stop = document.querySelector("#flashInventoryStop");
  stop.hidden = !scan;
  stop.disabled = !scan || scan.stopped;
  document.querySelector("#flashInventoryExport").disabled = Boolean(scan) || !report?.pages.length;
  const progress = document.querySelector("#flashInventoryProgress");
  progress.hidden = !scan && !report;
  progress.value = report?.pages.length || 0;
  const status = document.querySelector("#flashInventoryStatus");
  const message = !available ? "Connect an AE64 Pro running v0.12-experimental to scan." :
    current ? flashInventoryView.message : "Ready to scan the application bank.";
  if (status.textContent !== message) status.textContent = message;
  if (refreshResults) document.querySelector("#flashInventoryResults").innerHTML = scan ? "" : flashInventoryResults(report);
}

async function scanApplicationFlash() {
  if (!flashInventoryAvailable() || flashInventoryView.scan) return;
  const transport = state.transport;
  const scan = { stopped: false };
  const check = () => {
    if (scan.stopped) throw new Error("Scan stopped.");
    if (state.page !== "diagnostics") throw new Error("Scan stopped after leaving Diagnostics.");
    if (transport !== state.transport || !flashInventoryAvailable()) throw new Error("Scan interrupted by a connection change.");
    if (toolOperationBusy()) throw new Error("Scan interrupted by another keyboard operation.");
  };
  Object.assign(flashInventoryView, { scan, transport, report: null, message: "Scanning application flash…" });
  updateFlashInventoryPanel();
  try {
    check();
    const info = await flashInventoryRequest(transport, undefined, check);
    check();
    const bankStart = info.getUint32(0, true), pageBytes = info.getUint32(4, true);
    const pageCount = info.getUint32(8, true), imageEndExclusive = info.getUint32(12, true);
    const bankEndExclusive = bankStart + pageBytes * pageCount;
    if (bankStart !== flashInventoryBase || pageBytes !== flashInventoryPageBytes || pageCount !== flashInventoryPageCount ||
        imageEndExclusive <= bankStart || imageEndExclusive > bankEndExclusive || imageEndExclusive % 8)
      throw new Error("The keyboard reported an unexpected application bank layout.");
    const report = { schema: 1, firmware: "v0.12-experimental", build: flashInventoryFirmware, scannedAt: new Date().toISOString(),
      bankStart, bankEndExclusive, imageEndExclusive, pageBytes, pageCount, complete: false, pages: [] };
    flashInventoryView.report = report;
    for (let index = 0; index < pageCount; index++) {
      const page = await flashInventoryRequest(transport, index, check);
      check();
      const address = bankStart + index * pageBytes;
      const tailBytes = Math.min(pageBytes, Math.max(0, address + pageBytes - imageEndExclusive));
      const nonblankBytes = page.getUint32(5, true), nonblankTailBytes = page.getUint32(9, true);
      if (page.getUint8(0) !== index || nonblankBytes > pageBytes || nonblankTailBytes > Math.min(tailBytes, nonblankBytes) ||
          nonblankBytes - nonblankTailBytes > pageBytes - tailBytes)
        throw new Error(`The keyboard returned invalid data for page ${index + 1}.`);
      report.pages.push({ index, address, crc32: page.getUint32(1, true), nonblankBytes, tailBytes, nonblankTailBytes });
      updateFlashInventoryPanel(false);
    }
    report.complete = true;
    flashInventoryView.message = `Scan complete. ${pageCount} pages checked.`;
  } catch (error) {
    flashInventoryView.message = error.message;
  } finally {
    if (flashInventoryView.report) flashInventoryView.report.status = flashInventoryView.message;
    flashInventoryView.scan = null;
    updateFlashInventoryPanel();
  }
}

function bindFlashInventory() {
  document.querySelector("#flashInventoryStart")?.addEventListener("click", scanApplicationFlash);
  document.querySelector("#flashInventoryStop")?.addEventListener("click", () => {
    const scan = flashInventoryView.scan;
    if (scan) scan.stopped = true;
    updateFlashInventoryPanel(false);
  });
  document.querySelector("#flashInventoryExport")?.addEventListener("click", () => {
    const report = flashInventoryView.report;
    if (flashInventoryAvailable() && flashInventoryView.transport === state.transport && report?.pages.length && !flashInventoryView.scan)
      downloadJson("ae64-pro-flash-inventory.json", report);
  });
  updateFlashInventoryPanel();
}
