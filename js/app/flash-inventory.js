"use strict";

const flashInventoryFirmware = "0.12.0.1";
const extendedFlashInventoryFirmware = "0.12.0.2";
const flashReadbackFirmware = "0.12.0.3";
const lowFlashFirmware = "0.12.0.4";
const lowFlashReadbackFirmware = "0.12.0.5";
const flashInventoryNames = {
  [flashInventoryFirmware]: "v0.12-experimental",
  [extendedFlashInventoryFirmware]: "v0.12-ex-extended",
  [flashReadbackFirmware]: "v0.12-ex-readback",
  [lowFlashFirmware]: "v0.12-ex-lowflash",
  [lowFlashReadbackFirmware]: "v0.12-ex-lowreadback",
};
const flashInventoryBase = 0x80020000;
const flashInventoryPageBytes = 4096;
const flashInventoryPageCount = 64;
const extendedFlashPageCount = 224;
const flashReadbackBlockBytes = 52;
const flashReadbackFilename = "ae64-pro-flash-80020000-800fffff.bin";
const lowFlashReadbackFilename = "ae64-pro-flash-80000000-8001ffff.bin";
const flashInventoryRegions = [
  { id: "application", name: "Active application", first: 0, end: 64 },
  { id: "backup", name: "Updater backup", first: 64, end: 128 },
  { id: "shared", name: "Shared settings", first: 128, end: 132 },
  { id: "gap", name: "Unclassified gap", first: 132, end: 144 },
  { id: "profiles", name: "Profile slots", first: 144, end: 160 },
  { id: "upper", name: "Unclassified upper flash", first: 160, end: 224 },
];
const flashLowRegion = { id: "low", name: "Low flash", start: 0x80000000, endExclusive: flashInventoryBase, first: 0, end: 32 };
const lowFlashHeaders = [
  { bit: 1, offset: 0x400, name: "HPM NOR configuration" },
  { bit: 2, offset: 0, name: "HPM boot header" },
  { bit: 4, offset: 0, name: "AE64 application header" },
];
const flashInventoryPrefix = [0x10, 0x2a, 1, 0, 0x46, 0x4c, 0x53, 0x31];
const flashInventoryView = { report: null, bytes: null, transport: null, scan: null, message: "", sequence: 0, region: "all" };
const flashHex = (value) => "0x" + value.toString(16).toUpperCase().padStart(8, "0");
const flashInventoryBuild = () => state.hardware.info?.customFirmware;
const flashInventoryAvailable = () => connected() && Object.hasOwn(flashInventoryNames, flashInventoryBuild());
const flashReadbackAvailable = () => connected() && [flashReadbackFirmware, lowFlashFirmware, lowFlashReadbackFirmware].includes(flashInventoryBuild());
const lowFlashAvailable = () => connected() && [lowFlashFirmware, lowFlashReadbackFirmware].includes(flashInventoryBuild());
const lowFlashReadbackAvailable = () => connected() && flashInventoryBuild() === lowFlashReadbackFirmware;
const flashAddress = (index, base = flashInventoryBase) => base + flashInventoryPageBytes * index;
const exportableFlashReport = (report) => report?.pages.length > 0 || Boolean(report?.interruptedAt);

async function flashInventoryRequest(transport, version, payload, length, beforeSend) {
  const prefix = [...flashInventoryPrefix];
  prefix[2] = version;
  prefix[3] = flashInventoryView.sequence++ & 255;
  const reply = await transport.raw(
    [...prefix, 0, payload.length, ...payload],
    { beforeSend, matcher: (data) => data.length === 64 && prefix.every((byte, i) => data[i] === byte) },
  );
  if (reply[8] === 3) throw new Error("⟦flash-inventory.TheKeyboardIsBusyWithAnotherOperationRun⟧");
  if (reply[8]) throw new Error(`⟦flash-inventory.TheKeyboardRejectedTheFlashRequestStatus¦${reply[8]}⟧`);
  if (reply[9] !== length) throw new Error("⟦flash-inventory.TheKeyboardReturnedAnUnexpectedFlashReport⟧");
  return new DataView(reply.buffer, reply.byteOffset + 10, reply[9]);
}

async function readFlashPage(transport, version, index, bytes, checksum, check) {
  for (let block = 0, offset = 0; offset < bytes.length; block++, offset += flashReadbackBlockBytes) {
    const length = Math.min(flashReadbackBlockBytes, bytes.length - offset);
    const reply = await flashInventoryRequest(transport, version, [index, block], length + 2, check);
    if (reply.getUint8(0) !== index || reply.getUint8(1) !== block)
      throw new Error("⟦flash-inventory.TheKeyboardReturnedADifferentFlashBlockThan⟧");
    bytes.set(new Uint8Array(reply.buffer, reply.byteOffset + 2, length), offset);
  }
  check();
  if (window.AE64Firmware.crc32(bytes) !== checksum)
    throw new Error("⟦flash-inventory.TheFlashPageDidNotMatchItsChecksum⟧");
}

function flashInventoryPanel(storageStatus = false) {
  return `<section class="panel diagnostics-flash" aria-labelledby="diagnosticsFlashTitle">
    <div class="panel-head"><div><h2 id="diagnosticsFlashTitle">⟦flash-inventory.FlashInventory⟧</h2>
    <p>⟦flash-inventory.ReadPageChecksumsAndCountBytesOtherThan⟧</p></div></div>
    <label class="field" id="flashInventoryRegionField" hidden><span>⟦flash-inventory.FlashRegion⟧</span>
      <select id="flashInventoryRegion">
        <option value="all">⟦flash-inventory.AllScanRegionsPages⟧</option>
        ${flashInventoryRegions.map(({ id }) => `<option value="${id}">⟦region.${id}⟧</option>`).join("")}
      </select>
    </label>
    <p id="flashInventoryScope" hidden>⟦flash-inventory.TheRegionalScanAndBinaryExportStartAt⟧</p>
    <div class="apply-row">
      <button class="button ghost" type="button" id="flashInventoryStart" disabled>⟦flash-inventory.ScanFlash⟧</button>
      <button class="button ghost" type="button" id="flashInventoryStop" hidden>⟦flash-inventory.StopScan⟧</button>
      <button class="button ghost" type="button" id="flashInventoryExport" disabled>⟦diagnostics.ExportJson⟧</button>
    </div>
    <div id="flashReadbackControls" hidden>
      <p>⟦flash-inventory.ReadAllPagesIntoALocalBinaryThe⟧</p>
      <div class="apply-row">
        <button class="button ghost" type="button" id="flashReadbackStart" disabled>⟦flash-inventory.ReadAllPages⟧</button>
        <button class="button ghost" type="button" id="flashReadbackExport" disabled>⟦flash-inventory.DownloadBinary⟧</button>
      </div>
    </div>
    <div id="lowFlashControls" hidden>
      <p>⟦flash-inventory.CheckPagesAtX80000000X8001ffffForBlankSpace⟧</p>
      <div class="apply-row">
        <button class="button ghost" type="button" id="lowFlashStart" disabled>⟦flash-inventory.ScanLowFlash⟧</button>
        <button class="button ghost" type="button" id="lowFlashReadbackStart" hidden disabled>⟦flash-inventory.ReadAllLowFlashPages⟧</button>
        <button class="button ghost" type="button" id="lowFlashReadbackExport" hidden disabled>⟦flash-inventory.DownloadLowFlashBinary⟧</button>
      </div>
    </div>
    <progress id="flashInventoryProgress" aria-label="⟦flash-inventory.FlashPagesScanned⟧" max="${flashInventoryPageCount}" value="0" hidden></progress>
    <p id="flashInventoryStatus" role="status"></p>
    <div id="flashInventoryResults"></div>
    ${storageStatus ? '<div class="diagnostics-storage"><button class="button ghost" id="readStorageStatus" type="button">⟦flash-inventory.ReadStorageStatus⟧</button><p class="diagnostics-feedback" id="storageStatus" role="status" hidden></p></div>' : ""}
  </section>`;
}

function flashInventoryResults(report) {
  if (!report || !report.pages.length && !report.regions) return "";
  const low = report.schema === 3;
  const tailBytes = low ? 0 : report.bankEndExclusive - report.imageEndExclusive;
  const observedTailBytes = report.pages.reduce((total, page) => total + page.tailBytes, 0);
  const nonblankTailBytes = report.pages.reduce((total, page) => total + page.nonblankTailBytes, 0);
  const rows = report.pages.map((page) => {
    const blank = page.nonblankBytes === 0 ? "⟦flash-inventory.Blank⟧" : "⟦flash-inventory.Data⟧";
    const tail = page.tailBytes ? `${page.nonblankTailBytes.toLocaleString()} / ${page.tailBytes.toLocaleString()}` : "—";
    const note = low ? page.headers.map(({ name, address }) => `⟦flash-inventory.At¦${name}¦${flashHex(address)}⟧`).join(", ") || "—" : tail;
    return `<tr><th scope="row">${page.index + 1}</th><td>${flashHex(page.address)}</td><td>${flashHex(page.crc32)}</td>
      <td>${blank} · ${page.nonblankBytes.toLocaleString()}</td><td>${note}</td></tr>`;
  }).join("");
  const regions = report.regions?.map(({ id, first, end, start, endExclusive }) => {
    const pages = report.pages.filter(({ index }) => index >= first && index < end);
    const blank = pages.filter(({ nonblankBytes }) => nonblankBytes === 0).length;
    return `<li><span>⟦region.${id}⟧ · ${flashHex(start)}–${flashHex(endExclusive - 1)}</span>
      <strong>⟦flash-inventory.PagesCheckedBlank¦${pages.length}¦${end - first}¦${blank}⟧</strong></li>`;
  }).join("") || "";
  const applicationScanned = !report.regions || report.regions.some(({ id }) => id === "application");
  return `<ul class="fact-list">
    ${regions}
    ${applicationScanned ? `<li><span>⟦flash-inventory.ApplicationBank⟧</span><strong>${flashHex(report.bankStart)}–${flashHex(report.bankEndExclusive - 1)}</strong></li>
    <li><span>⟦flash-inventory.FirstByteAfterThisFirmwareImage⟧</span><strong>${flashHex(report.imageEndExclusive)}</strong></li>
    <li><span>⟦flash-inventory.BytesAfterImageChecked⟧</span><strong>${observedTailBytes.toLocaleString()} / ${tailBytes.toLocaleString()}</strong></li>
    <li><span>⟦flash-inventory.NonBlankBytesAfterImage⟧</span><strong>${nonblankTailBytes.toLocaleString()}</strong></li>` : ""}
  </ul>
  <details class="flash-inventory-details diagnostics-disclosure"><summary data-keyboard-input="allow">⟦flash-inventory.PageResults⟧</summary>
    <div class="flash-inventory-table"><table>
      <thead><tr><th scope="col">⟦flash-inventory.Page⟧</th><th scope="col">⟦flash-inventory.Address⟧</th><th scope="col">⟦flash-inventory.Crc⟧</th>
      <th scope="col">⟦flash-inventory.StatusNonBlankBytes⟧</th><th scope="col">${low ? "⟦flash-inventory.HeaderCandidates⟧" : "⟦flash-inventory.TailBytesNonBlankChecked⟧"}</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
  </details>`;
}

function updateFlashInventoryPanel(refreshResults = true) {
  const start = document.querySelector("#flashInventoryStart");
  if (!start) return;
  const available = flashInventoryAvailable();
  const extended = available && flashInventoryBuild() !== flashInventoryFirmware;
  const readback = flashReadbackAvailable();
  const current = available && flashInventoryView.transport === state.transport;
  const lastReport = flashInventoryView.report;
  const report = current || lastReport?.regions ? lastReport : null;
  const scan = flashInventoryView.scan;
  start.disabled = !available || Boolean(scan);
  start.textContent = extended ? "⟦flash-inventory.ScanSelectedFlash⟧" : "⟦flash-inventory.ScanApplicationFlash⟧";
  document.querySelector("#flashInventoryRegionField").hidden = !extended;
  document.querySelector("#flashInventoryScope").hidden = !extended;
  const region = document.querySelector("#flashInventoryRegion");
  region.value = flashInventoryView.region;
  region.disabled = Boolean(scan);
  const stop = document.querySelector("#flashInventoryStop");
  stop.hidden = !scan;
  stop.disabled = !scan || scan.stopped;
  document.querySelector("#flashInventoryExport").disabled = Boolean(scan) || !exportableFlashReport(report);
  const canDownload = !!flashInventoryView.bytes && !scan;
  const lowBinary = canDownload && lastReport?.schema === 3;
  document.querySelector("#flashReadbackControls").hidden = !readback && (!canDownload || lowBinary);
  document.querySelector("#flashReadbackStart").disabled = !readback || Boolean(scan);
  document.querySelector("#flashReadbackExport").disabled = !canDownload || lowBinary;
  document.querySelector("#lowFlashControls").hidden = !lowFlashAvailable() && !lowBinary;
  document.querySelector("#lowFlashStart").disabled = !lowFlashAvailable() || Boolean(scan);
  const lowReadback = lowFlashReadbackAvailable();
  const lowReadbackStart = document.querySelector("#lowFlashReadbackStart");
  lowReadbackStart.hidden = !lowReadback;
  lowReadbackStart.disabled = !lowReadback || Boolean(scan);
  const lowReadbackExport = document.querySelector("#lowFlashReadbackExport");
  lowReadbackExport.hidden = !lowReadback && !lowBinary;
  lowReadbackExport.disabled = !lowBinary;
  const progress = document.querySelector("#flashInventoryProgress");
  progress.hidden = !scan && !report;
  progress.max = scan?.pageCount || report?.pageCount || flashInventoryPageCount;
  progress.value = report?.pages.length || 0;
  const status = document.querySelector("#flashInventoryStatus");
  const message = report && !current ? `⟦flash-inventory.PreviousConnection¦${report.status || flashInventoryView.message}⟧` :
    !available ? "⟦flash-inventory.ConnectAnAe64ProRunningAV0Flash⟧" :
    current ? flashInventoryView.message : "⟦flash-inventory.ReadyToScanFlash⟧";
  if (status.textContent !== (typeof displayText === "function" ? displayText(message) : message)) status.textContent = message;
  if (refreshResults) document.querySelector("#flashInventoryResults").innerHTML = scan ? "" : flashInventoryResults(report);
}

async function scanFlashInventory(mode = "inventory") {
  const lowReadback = mode === "low-readback";
  const readback = lowReadback || mode === "readback", low = lowReadback || mode === "low";
  if (!flashInventoryAvailable() || flashInventoryView.scan ||
      (lowReadback && !lowFlashReadbackAvailable()) ||
      (mode === "readback" && !flashReadbackAvailable()) || (mode === "low" && !lowFlashAvailable())) return;
  const transport = state.transport;
  const build = flashInventoryBuild(), extended = build !== flashInventoryFirmware;
  const version = low ? (readback ? 5 : 4) : readback ? 3 : extended ? 2 : 1;
  const regions = low ? [flashLowRegion] :
    (readback || (extended && flashInventoryView.region === "all")) ? flashInventoryRegions :
    [flashInventoryRegions.find(({ id }) => id === (extended ? flashInventoryView.region : "application"))];
  const base = low ? flashLowRegion.start : flashInventoryBase;
  const scan = { stopped: false, pageCount: regions.reduce((total, { first, end }) => total + end - first, 0) };
  const check = () => {
    if (scan.stopped) throw new Error("⟦flash-inventory.FlashReadStopped⟧");
    if (state.page !== "diagnostics") throw new Error("⟦flash-inventory.FlashReadStoppedAfterLeavingDiagnostics⟧");
    if (transport !== state.transport || !flashInventoryAvailable() || flashInventoryBuild() !== build) throw new Error("⟦flash-inventory.FlashReadInterruptedByAConnectionChange⟧");
    if (toolOperationBusy()) throw new Error("⟦flash-inventory.FlashReadInterruptedByAnotherKeyboardOperation⟧");
  };
  const message = readback ? "⟦flash-inventory.ReadingAndVerifyingFlashBytes⟧" : low ? "⟦flash-inventory.ScanningLowFlash⟧" : "⟦flash-inventory.ScanningFlash⟧";
  Object.assign(flashInventoryView, { scan, transport, report: null, bytes: null, message });
  updateFlashInventoryPanel();
  try {
    check();
    const info = await flashInventoryRequest(transport, version, [], 16, check);
    check();
    const bankStart = info.getUint32(0, true), pageBytes = info.getUint32(4, true);
    const addressablePageCount = info.getUint32(8, true), imageEndExclusive = info.getUint32(12, true);
    const bankEndExclusive = flashAddress(low ? flashLowRegion.end : flashInventoryPageCount, base);
    const expectedPageCount = low ? flashLowRegion.end : extended ? extendedFlashPageCount : flashInventoryPageCount;
    const imageBoundaryValid = low ? imageEndExclusive === 0 :
      imageEndExclusive > bankStart && imageEndExclusive <= bankEndExclusive && imageEndExclusive % 8 === 0;
    if (bankStart !== base || pageBytes !== flashInventoryPageBytes || addressablePageCount !== expectedPageCount || !imageBoundaryValid)
      throw new Error("⟦flash-inventory.TheKeyboardReportedAnUnexpectedFlashLayout⟧");
    const report = { schema: low ? 3 : extended ? 2 : 1, firmware: flashInventoryNames[build], build, scannedAt: new Date().toISOString(),
      bankStart, bankEndExclusive, imageEndExclusive, pageBytes, pageCount: scan.pageCount, complete: false, pages: [] };
    if (low) report.regions = regions;
    else if (extended) Object.assign(report, { scanWindowEndExclusive: flashAddress(addressablePageCount),
      regions: regions.map((region) => ({ ...region, start: flashAddress(region.first), endExclusive: flashAddress(region.end) })),
      excludedRegions: [{ name: flashLowRegion.name, start: flashLowRegion.start, endExclusive: flashLowRegion.endExclusive, status: "unscanned" }] });
    const bytes = readback ? new Uint8Array(addressablePageCount * pageBytes) : null;
    if (readback) report.readback = { start: bankStart, endExclusive: flashAddress(addressablePageCount, base), bytesVerified: 0 };
    flashInventoryView.report = report;
    const firstPage = regions[0].first, endPage = regions.at(-1).end;
    for (let index = firstPage; index < endPage; index++) {
      scan.page = index;
      const page = await flashInventoryRequest(transport, version, [index], low ? 14 : 13, check);
      check();
      const address = flashAddress(index, base);
      const tailBytes = !low && index < flashInventoryPageCount ? Math.min(pageBytes, Math.max(0, address + pageBytes - imageEndExclusive)) : 0;
      const nonblankBytes = page.getUint32(5, true), nonblankTailBytes = page.getUint32(9, true);
      if (page.getUint8(0) !== index || nonblankBytes > pageBytes || nonblankTailBytes > Math.min(tailBytes, nonblankBytes) ||
          nonblankBytes - nonblankTailBytes > pageBytes - tailBytes)
        throw new Error(`⟦flash-inventory.TheKeyboardReturnedInvalidDataForPage¦${index + 1}⟧`);
      const crc32 = page.getUint32(1, true);
      if (bytes) {
        await readFlashPage(transport, version, index, bytes.subarray(index * pageBytes, (index + 1) * pageBytes), crc32, check);
        report.readback.bytesVerified += pageBytes;
      }
      const result = { index, address, crc32, nonblankBytes, tailBytes, nonblankTailBytes };
      if (low) {
        const flags = page.getUint8(13);
        if ((flags & (index === 0 ? ~5 : index === 1 ? ~6 : ~4)) || (flags && nonblankBytes === 0))
          throw new Error("⟦flash-inventory.TheKeyboardReturnedInvalidHeaderCandidates⟧");
        result.headers = lowFlashHeaders.filter(({ bit }) => flags & bit).map(({ offset, name }) => ({ name, address: address + offset }));
      }
      report.pages.push(result);
      updateFlashInventoryPanel(false);
    }
    report.complete = true;
    flashInventoryView.bytes = bytes;
    flashInventoryView.message = readback ? `⟦flash-inventory.ReadbackCompleteBytesVerified¦${bytes.length.toLocaleString()}⟧` :
      `⟦flash-inventory.ScanCompletePagesChecked¦${scan.pageCount}⟧`;
  } catch (error) {
    flashInventoryView.message = error.message;
    if (extended && Number.isInteger(scan.page)) {
      const address = flashAddress(scan.page, base);
      flashInventoryView.report.interruptedAt = { index: scan.page, address };
      flashInventoryView.message += ` ⟦flash-inventory.FirstUnconfirmedPageStartsAt¦${flashHex(address)}⟧`;
    }
  } finally {
    if (flashInventoryView.report) flashInventoryView.report.status = flashInventoryView.message;
    flashInventoryView.scan = null;
    updateFlashInventoryPanel();
  }
}

function exportFlashBinary(low) {
  const { bytes, report, scan } = flashInventoryView;
  if (bytes && !scan && (report.schema === 3) === low)
    downloadBlob(low ? lowFlashReadbackFilename : flashReadbackFilename, new Blob([bytes], { type: "application/octet-stream" }));
}

function bindFlashInventory() {
  document.querySelector("#flashInventoryRegion")?.addEventListener("change", (event) => {
    const { value } = event.target;
    if (value === "all" || flashInventoryRegions.some(({ id }) => id === value)) flashInventoryView.region = value;
  });
  document.querySelector("#flashInventoryStart")?.addEventListener("click", () => scanFlashInventory());
  document.querySelector("#flashReadbackStart")?.addEventListener("click", () => scanFlashInventory("readback"));
  document.querySelector("#lowFlashStart")?.addEventListener("click", () => scanFlashInventory("low"));
  document.querySelector("#lowFlashReadbackStart")?.addEventListener("click", () => scanFlashInventory("low-readback"));
  document.querySelector("#flashReadbackExport")?.addEventListener("click", () => exportFlashBinary(false));
  document.querySelector("#lowFlashReadbackExport")?.addEventListener("click", () => exportFlashBinary(true));
  document.querySelector("#flashInventoryStop")?.addEventListener("click", () => {
    const scan = flashInventoryView.scan;
    if (scan) scan.stopped = true;
    updateFlashInventoryPanel(false);
  });
  document.querySelector("#flashInventoryExport")?.addEventListener("click", () => {
    const report = flashInventoryView.report;
    const current = flashInventoryAvailable() && flashInventoryView.transport === state.transport;
    if ((current || report?.regions) && exportableFlashReport(report) && !flashInventoryView.scan) {
      const filename = report.schema === 3 ? (report.readback ? "ae64-pro-low-flash-readback.json" : "ae64-pro-low-flash-inventory.json") :
        report.readback ? "ae64-pro-flash-readback.json" : report.schema === 2 ? "ae64-pro-extended-flash-inventory.json" : "ae64-pro-flash-inventory.json";
      downloadJson(filename, report);
    }
  });
  updateFlashInventoryPanel();
}
