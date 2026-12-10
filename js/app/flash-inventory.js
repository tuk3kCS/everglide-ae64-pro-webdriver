"use strict";

const flashInventoryFirmware = "0.12.0.1";
const extendedFlashInventoryFirmware = "0.12.0.2";
const flashInventoryNames = { [flashInventoryFirmware]: "v0.12-experimental", [extendedFlashInventoryFirmware]: "v0.12-ex-extended" };
const flashInventoryBase = 0x80020000;
const flashInventoryPageBytes = 4096;
const flashInventoryPageCount = 64;
const extendedFlashPageCount = 224;
const flashInventoryRegions = [
  { id: "application", name: "Active application", first: 0, end: 64 },
  { id: "backup", name: "Updater backup", first: 64, end: 128 },
  { id: "shared", name: "Shared settings", first: 128, end: 132 },
  { id: "gap", name: "Unclassified gap", first: 132, end: 144 },
  { id: "profiles", name: "Profile slots", first: 144, end: 160 },
  { id: "upper", name: "Unclassified upper flash", first: 160, end: 224 },
];
const flashLowRegion = { name: "Low flash and boot area", start: 0x80000000, endExclusive: flashInventoryBase, status: "unscanned" };
const flashInventoryPrefix = [0x10, 0x2a, 1, 0, 0x46, 0x4c, 0x53, 0x31];
const flashInventoryView = { report: null, transport: null, scan: null, message: "", sequence: 0, region: "all" };
const flashHex = (value) => "0x" + value.toString(16).toUpperCase().padStart(8, "0");
const flashInventoryBuild = () => state.hardware.info?.customFirmware;
const flashInventoryAvailable = () => connected() && Object.hasOwn(flashInventoryNames, flashInventoryBuild());
const flashAddress = (index) => flashInventoryBase + flashInventoryPageBytes * index;
const exportableFlashReport = (report) => report?.pages.length > 0 || Boolean(report?.interruptedAt);

async function flashInventoryRequest(transport, version, page, beforeSend) {
  const prefix = [...flashInventoryPrefix];
  prefix[2] = version;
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
    <div class="panel-head"><div><h2>Flash inventory</h2>
    <p>Read page checksums and count bytes other than 0xFF. Blank pages alone do not establish space that can be reused.</p></div></div>
    <label class="field" id="flashInventoryRegionField" hidden><span>Flash region</span>
      <select id="flashInventoryRegion">
        <option value="all">All scan regions (224 pages)</option>
        ${flashInventoryRegions.map(({ id, name }) => `<option value="${id}">${name}</option>`).join("")}
      </select>
    </label>
    <p id="flashInventoryScope" hidden>Low flash and the boot area, 0x80000000–0x8001FFFF, are outside this scan.</p>
    <div class="apply-row">
      <button class="button ghost" type="button" id="flashInventoryStart" disabled>Scan flash</button>
      <button class="button ghost" type="button" id="flashInventoryStop" hidden>Stop scan</button>
      <button class="button ghost" type="button" id="flashInventoryExport" disabled>Export JSON</button>
    </div>
    <progress id="flashInventoryProgress" aria-label="Flash pages scanned" max="${flashInventoryPageCount}" value="0" hidden></progress>
    <p id="flashInventoryStatus" role="status"></p>
    <div id="flashInventoryResults"></div>
  </section>`;
}

function flashInventoryResults(report) {
  if (!report || !report.pages.length && !report.regions) return "";
  const tailBytes = report.bankEndExclusive - report.imageEndExclusive;
  const observedTailBytes = report.pages.reduce((total, page) => total + page.tailBytes, 0);
  const nonblankTailBytes = report.pages.reduce((total, page) => total + page.nonblankTailBytes, 0);
  const rows = report.pages.map((page) => {
    const blank = page.nonblankBytes === 0 ? "Blank" : "Data";
    const tail = page.tailBytes ? `${page.nonblankTailBytes.toLocaleString()} / ${page.tailBytes.toLocaleString()}` : "—";
    return `<tr><th scope="row">${page.index + 1}</th><td>${flashHex(page.address)}</td><td>${flashHex(page.crc32)}</td>
      <td>${blank} · ${page.nonblankBytes.toLocaleString()}</td><td>${tail}</td></tr>`;
  }).join("");
  const regions = report.regions?.map(({ name, first, end }) => {
    const pages = report.pages.filter(({ index }) => index >= first && index < end);
    const blank = pages.filter(({ nonblankBytes }) => nonblankBytes === 0).length;
    return `<li><span>${name} · ${flashHex(flashAddress(first))}–${flashHex(flashAddress(end) - 1)}</span>
      <strong>${pages.length} / ${end - first} pages checked · ${blank} blank</strong></li>`;
  }).join("") || "";
  const applicationScanned = !report.regions || report.regions.some(({ id }) => id === "application");
  return `<ul class="fact-list">
    ${regions}
    ${applicationScanned ? `<li><span>Application bank</span><strong>${flashHex(report.bankStart)}–${flashHex(report.bankEndExclusive - 1)}</strong></li>
    <li><span>First byte after this firmware image</span><strong>${flashHex(report.imageEndExclusive)}</strong></li>
    <li><span>Bytes after image checked</span><strong>${observedTailBytes.toLocaleString()} / ${tailBytes.toLocaleString()}</strong></li>
    <li><span>Non-blank bytes after image</span><strong>${nonblankTailBytes.toLocaleString()}</strong></li>` : ""}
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
  const extended = available && flashInventoryBuild() === extendedFlashInventoryFirmware;
  const current = available && flashInventoryView.transport === state.transport;
  const lastReport = flashInventoryView.report;
  const report = current || lastReport?.build === extendedFlashInventoryFirmware ? lastReport : null;
  const scan = flashInventoryView.scan;
  start.disabled = !available || Boolean(scan);
  start.textContent = extended ? "Scan selected flash" : "Scan application flash";
  document.querySelector("#flashInventoryRegionField").hidden = !extended;
  document.querySelector("#flashInventoryScope").hidden = !extended;
  const region = document.querySelector("#flashInventoryRegion");
  region.value = flashInventoryView.region;
  region.disabled = Boolean(scan);
  const stop = document.querySelector("#flashInventoryStop");
  stop.hidden = !scan;
  stop.disabled = !scan || scan.stopped;
  document.querySelector("#flashInventoryExport").disabled = Boolean(scan) || !exportableFlashReport(report);
  const progress = document.querySelector("#flashInventoryProgress");
  progress.hidden = !scan && !report;
  progress.max = scan?.pageCount || report?.pageCount || flashInventoryPageCount;
  progress.value = report?.pages.length || 0;
  const status = document.querySelector("#flashInventoryStatus");
  const message = report && !current ? `Previous connection. ${report.status || flashInventoryView.message}` :
    !available ? "Connect an AE64 Pro running v0.12-experimental or v0.12-ex-extended to scan." :
    current ? flashInventoryView.message : "Ready to scan flash.";
  if (status.textContent !== message) status.textContent = message;
  if (refreshResults) document.querySelector("#flashInventoryResults").innerHTML = scan ? "" : flashInventoryResults(report);
}

async function scanFlashInventory() {
  if (!flashInventoryAvailable() || flashInventoryView.scan) return;
  const transport = state.transport;
  const build = flashInventoryBuild(), extended = build === extendedFlashInventoryFirmware;
  const version = extended ? 2 : 1;
  const regions = extended && flashInventoryView.region === "all" ? flashInventoryRegions :
    [flashInventoryRegions.find(({ id }) => id === (extended ? flashInventoryView.region : "application"))];
  const scan = { stopped: false, pageCount: regions.reduce((total, { first, end }) => total + end - first, 0) };
  const check = () => {
    if (scan.stopped) throw new Error("Scan stopped.");
    if (state.page !== "diagnostics") throw new Error("Scan stopped after leaving Diagnostics.");
    if (transport !== state.transport || !flashInventoryAvailable() || flashInventoryBuild() !== build) throw new Error("Scan interrupted by a connection change.");
    if (toolOperationBusy()) throw new Error("Scan interrupted by another keyboard operation.");
  };
  Object.assign(flashInventoryView, { scan, transport, report: null, message: "Scanning flash…" });
  updateFlashInventoryPanel();
  try {
    check();
    const info = await flashInventoryRequest(transport, version, undefined, check);
    check();
    const bankStart = info.getUint32(0, true), pageBytes = info.getUint32(4, true);
    const addressablePageCount = info.getUint32(8, true), imageEndExclusive = info.getUint32(12, true);
    const bankEndExclusive = flashAddress(flashInventoryPageCount);
    if (bankStart !== flashInventoryBase || pageBytes !== flashInventoryPageBytes ||
        addressablePageCount !== (extended ? extendedFlashPageCount : flashInventoryPageCount) ||
        imageEndExclusive <= bankStart || imageEndExclusive > bankEndExclusive || imageEndExclusive % 8)
      throw new Error("The keyboard reported an unexpected application bank layout.");
    const report = { schema: version, firmware: flashInventoryNames[build], build, scannedAt: new Date().toISOString(),
      bankStart, bankEndExclusive, imageEndExclusive, pageBytes, pageCount: scan.pageCount, complete: false, pages: [] };
    if (extended) Object.assign(report, { scanWindowEndExclusive: flashAddress(addressablePageCount),
      regions: regions.map((region) => ({ ...region, start: flashAddress(region.first), endExclusive: flashAddress(region.end) })),
      excludedRegions: [flashLowRegion] });
    flashInventoryView.report = report;
    const firstPage = regions[0].first, endPage = regions.at(-1).end;
    for (let index = firstPage; index < endPage; index++) {
      scan.page = index;
      const page = await flashInventoryRequest(transport, version, index, check);
      check();
      const address = flashAddress(index);
      const tailBytes = index < flashInventoryPageCount ? Math.min(pageBytes, Math.max(0, address + pageBytes - imageEndExclusive)) : 0;
      const nonblankBytes = page.getUint32(5, true), nonblankTailBytes = page.getUint32(9, true);
      if (page.getUint8(0) !== index || nonblankBytes > pageBytes || nonblankTailBytes > Math.min(tailBytes, nonblankBytes) ||
          nonblankBytes - nonblankTailBytes > pageBytes - tailBytes)
        throw new Error(`The keyboard returned invalid data for page ${index + 1}.`);
      report.pages.push({ index, address, crc32: page.getUint32(1, true), nonblankBytes, tailBytes, nonblankTailBytes });
      updateFlashInventoryPanel(false);
    }
    report.complete = true;
    flashInventoryView.message = `Scan complete. ${scan.pageCount} pages checked.`;
  } catch (error) {
    flashInventoryView.message = error.message;
    if (extended && Number.isInteger(scan.page)) {
      const address = flashAddress(scan.page);
      flashInventoryView.report.interruptedAt = { index: scan.page, address };
      flashInventoryView.message += ` First unconfirmed page starts at ${flashHex(address)}.`;
    }
  } finally {
    if (flashInventoryView.report) flashInventoryView.report.status = flashInventoryView.message;
    flashInventoryView.scan = null;
    updateFlashInventoryPanel();
  }
}

function bindFlashInventory() {
  document.querySelector("#flashInventoryRegion")?.addEventListener("change", (event) => {
    const { value } = event.target;
    if (value === "all" || flashInventoryRegions.some(({ id }) => id === value)) flashInventoryView.region = value;
  });
  document.querySelector("#flashInventoryStart")?.addEventListener("click", scanFlashInventory);
  document.querySelector("#flashInventoryStop")?.addEventListener("click", () => {
    const scan = flashInventoryView.scan;
    if (scan) scan.stopped = true;
    updateFlashInventoryPanel(false);
  });
  document.querySelector("#flashInventoryExport")?.addEventListener("click", () => {
    const report = flashInventoryView.report;
    const current = flashInventoryAvailable() && flashInventoryView.transport === state.transport;
    if ((current || report?.build === extendedFlashInventoryFirmware) && exportableFlashReport(report) && !flashInventoryView.scan)
      downloadJson(report.schema === 2 ? "ae64-pro-extended-flash-inventory.json" : "ae64-pro-flash-inventory.json", report);
  });
  updateFlashInventoryPanel();
}
