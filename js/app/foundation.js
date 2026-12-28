"use strict";

/* AE64 Pro Control — local-first UI for the reverse-engineered WebHID protocol. */
const {
  AE64HidTransport, DEVICE_FILTERS, SAVE_GROUP,
  MATRIX_ROWS, MATRIX_COLS, DECORATIVE_ROWS, DECORATIVE_COLS,
  ADVANCED_MODE, SOCD_MODE, SOCD_PAIR_MODES, LIGHTING_OPEN_MODE,
} = window.AE64Protocol;
const STORAGE_KEY = (globalThis.AE64_STORAGE_PREFIX || "") + "ae64-control-workspace-v3";
const LANGUAGE_KEY = (globalThis.AE64_STORAGE_PREFIX || "") + "ae64-control-language";
// Hosted driver data belongs to the running release. Local installs keep their existing storage.
const driverStorage = globalThis.AE64_PAGES_RELEASE ? (() => {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)) };
})() : localStorage;

const layout = [
  [
    { n: "Esc" },
    { n: "1" },
    { n: "2" },
    { n: "3" },
    { n: "4" },
    { n: "5" },
    { n: "6" },
    { n: "7" },
    { n: "8" },
    { n: "9" },
    { n: "0" },
    { n: "-" },
    { n: "=" },
    { n: "Backspace", u: 2 },
  ],
  [
    { n: "Tab", u: 1.5 },
    { n: "Q" },
    { n: "W" },
    { n: "E" },
    { n: "R" },
    { n: "T" },
    { n: "Y" },
    { n: "U" },
    { n: "I" },
    { n: "O" },
    { n: "P" },
    { n: "[" },
    { n: "]" },
    { n: "\\", u: 1.5 },
  ],
  [
    { n: "Caps", u: 1.75 },
    { n: "A" },
    { n: "S" },
    { n: "D" },
    { n: "F" },
    { n: "G" },
    { n: "H" },
    { n: "J" },
    { n: "K" },
    { n: "L" },
    { n: ";" },
    { n: "'" },
    { n: "Enter", u: 2.25 },
  ],
  [
    { n: "Shift", u: 2 },
    { n: "Z" },
    { n: "X" },
    { n: "C" },
    { n: "V" },
    { n: "B" },
    { n: "N" },
    { n: "M" },
    { n: "," },
    { n: "." },
    { n: "/" },
    { n: "Shift" },
    { n: "↑" },
    { n: "Del" },
  ],
  [
    { n: "Ctrl", u: 1.25 },
    { n: "Win", u: 1.25 },
    { n: "Alt", u: 1.25 },
    { n: "Space", u: 6.25 },
    { n: "Alt" },
    { n: "Fn" },
    { n: "←" },
    { n: "↓" },
    { n: "→" },
  ],
];

// Factory 03:05 layout for board 0030000A, used if layout discovery fails.
// Keep the UI column separate from the sparse sensor column.
const sensorColumns = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13],
  [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
  [0, 1, 2, 6, 9, 10, 12, 13, 14],
];
const keys = layout
  .flatMap((row, uiRow) =>
    row.map((key, col) => ({
      ...key,
      u: key.u || 1,
      uiRow,
      row: uiRow + 1,
      col,
    })),
  )
  .map((key, id) => ({ ...key, id }));
const POWER_ON_SAFE_MODE_KEYCODE = 0xf20b, PROFILE_CYCLE_KEYCODE = 0xf204;
const KEYCODE_GROUPS = {
  keyboard: [
    ["⟦keycode.0⟧", 0],
    ["⟦keycode.1⟧", 1],
    ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"
      .split("")
      .map((label, index) => ({ label, code: 4 + index })),
    ..."1234567890"
      .split("")
      .map((label, index) => ({ label, code: 30 + index })),
    ["Enter", 40],
    ["Escape", 41],
    ["Backspace", 42],
    ["Tab", 43],
    ["Space", 44],
    ["-", 45],
    ["=", 46],
    ["[", 47],
    ["]", 48],
    ["\\", 49],
    ["Non-US # / ~", 50],
    [";", 51],
    ["'", 52],
    ["`", 53],
    [",", 54],
    [".", 55],
    ["/", 56],
    ["⟦keycode.57⟧", 57],
    ...Array.from({ length: 12 }, (_, index) => [`F${index + 1}`, 58 + index]),
    ["⟦keycode.70⟧", 70],
    ["⟦keycode.71⟧", 71],
    ["Pause", 72],
    ["Insert", 73],
    ["Home", 74],
    ["⟦keycode.75⟧", 75],
    ["Delete", 76],
    ["End", 77],
    ["⟦keycode.78⟧", 78],
    ["⟦keycode.79⟧", 79],
    ["⟦keycode.80⟧", 80],
    ["⟦keycode.81⟧", 81],
    ["⟦keycode.82⟧", 82],
    ["⟦keycode.83⟧", 83],
    ["⟦keycode.84⟧", 84],
    ["Numpad *", 85],
    ["⟦keycode.86⟧", 86],
    ["⟦keycode.87⟧", 87],
    ["⟦keycode.88⟧", 88],
    ["⟦keycode.89⟧", 89],
    ["⟦keycode.90⟧", 90],
    ["⟦keycode.91⟧", 91],
    ["⟦keycode.92⟧", 92],
    ["⟦keycode.93⟧", 93],
    ["⟦keycode.94⟧", 94],
    ["⟦keycode.95⟧", 95],
    ["⟦keycode.96⟧", 96],
    ["⟦keycode.97⟧", 97],
    ["⟦keycode.98⟧", 98],
    ["⟦keycode.99⟧", 99],
    ["Non-US \\ / |", 100],
    ["Application", 101],
    ...Array.from({ length: 12 }, (_, index) => [`F${index + 13}`, 104 + index]),
    ["⟦keycode.224⟧", 224],
    ["⟦keycode.225⟧", 225],
    ["⟦keycode.226⟧", 226],
    ["⟦keycode.227⟧", 227],
    ["⟦keycode.228⟧", 228],
    ["⟦keycode.229⟧", 229],
    ["⟦keycode.230⟧", 230],
    ["⟦keycode.231⟧", 231],
  ].map((item) =>
    Array.isArray(item) ? { label: item[0], code: item[1] } : item,
  ),
  system: [
    ["⟦keycode.0x1152⟧", 0x1152],
    ["⟦keycode.0x1329⟧", 0x1329],
    ["⟦keycode.0x1807⟧", 0x1807],
    ["⟦keycode.0x1808⟧", 0x1808],
    ["⟦keycode.0x1815⟧", 0x1815],
  ].map(([label, code]) => ({ label, code })),
  media: [
    ["⟦keycode.0x206f⟧", 0x206f],
    ["⟦keycode.0x2070⟧", 0x2070],
    ["⟦keycode.0x20b5⟧", 0x20b5],
    ["⟦keycode.0x20b6⟧", 0x20b6],
    ["⟦keycode.0x20b7⟧", 0x20b7],
    ["⟦keycode.0x20cd⟧", 0x20cd],
    ["⟦keycode.0x20e2⟧", 0x20e2],
    ["⟦keycode.0x20e9⟧", 0x20e9],
    ["⟦keycode.0x20ea⟧", 0x20ea],
    ["⟦keycode.0x2183⟧", 0x2183],
    ["⟦keycode.0x218a⟧", 0x218a],
    ["⟦keycode.0x2192⟧", 0x2192],
    ["⟦keycode.0x2194⟧", 0x2194],
    ["⟦keycode.0x2223⟧", 0x2223],
  ].map(([label, code]) => ({ label, code })),
  mouse: [
    ["⟦keycode.0x4000⟧", 0x4000],
    ["⟦keycode.0x4100⟧", 0x4100],
    ["⟦keycode.0x4200⟧", 0x4200],
    ["⟦keycode.0x4300⟧", 0x4300],
    ["⟦keycode.0x4400⟧", 0x4400],
    ["⟦keycode.0x4500⟧", 0x4500],
    ["⟦keycode.0x4600⟧", 0x4600],
    ["⟦keycode.0x4700⟧", 0x4700],
    ["⟦keycode.0x4800⟧", 0x4800],
    ["⟦keycode.0x4900⟧", 0x4900],
    ["⟦keycode.0x4a01⟧", 0x4a01],
    ["⟦keycode.0x4b01⟧", 0x4b01],
  ].map(([label, code]) => ({ label, code })),
  firmware: [
    ["⟦keycode.0xf100⟧", 0xf100],
    ["⟦keycode.0xf101⟧", 0xf101],
    ["⟦keycode.0xf102⟧", 0xf102],
    ["⟦keycode.0xf103⟧", 0xf103],
    ["⟦keycode.0xf200⟧", 0xf200],
    ["⟦keycode.0xf201⟧", 0xf201],
    ["⟦keycode.0xf202⟧", 0xf202],
    ["⟦keycode.0xf203⟧", 0xf203],
    ["⟦keycode.PROFILE_CYCLE_KEYCODE⟧", PROFILE_CYCLE_KEYCODE],
    ["⟦keycode.0xf205⟧", 0xf205],
    ["⟦keycode.0xf206⟧", 0xf206],
    ["⟦keycode.0xf207⟧", 0xf207],
    ["⟦keycode.0xf208⟧", 0xf208],
    ["⟦keycode.0xf209⟧", 0xf209],
    ["⟦keycode.0xf20a⟧", 0xf20a],
    ["⟦keycode.POWER_ON_SAFE_MODE_KEYCODE⟧", POWER_ON_SAFE_MODE_KEYCODE],
    ["⟦keycode.0xf20c⟧", 0xf20c],
  ].map(([label, code]) => ({ label, code })),
  lighting: [
    ["⟦keycode.0xf300⟧", 0xf300],
    ["⟦keycode.0xf301⟧", 0xf301],
    ["⟦keycode.0xf302⟧", 0xf302],
    ["⟦keycode.0xf303⟧", 0xf303],
    ["⟦keycode.0xf304⟧", 0xf304],
    ["⟦keycode.0xf305⟧", 0xf305],
    ["⟦keycode.0xf306⟧", 0xf306],
    ["⟦keycode.0xf307⟧", 0xf307],
    ["⟦keycode.0xf308⟧", 0xf308],
    ["⟦keycode.0xf310⟧", 0xf310],
    ["⟦keycode.0xf311⟧", 0xf311],
    ["⟦keycode.0xf312⟧", 0xf312],
    ["⟦keycode.0xf313⟧", 0xf313],
    ["⟦keycode.0xf314⟧", 0xf314],
    ["⟦keycode.0xf315⟧", 0xf315],
    ["⟦keycode.0xf316⟧", 0xf316],
    ["⟦keycode.0xf317⟧", 0xf317],
    ["⟦keycode.0xf318⟧", 0xf318],
    ...Array.from({ length: 2 }, (_, index) => {
      const area = index + 2,
        base = 0xf300 + area * 0x10;
      return [
        ["mode", base],
        ["color", base + 1],
        ["brightness +", base + 2],
        ["brightness -", base + 3],
        ["speed +", base + 4],
        ["speed -", base + 5],
        ["previous mode", base + 6],
        ["on / off", base + 7],
        ["direction", base + 8],
      ].map(([label, code]) => [`Decorative lighting ${area} ${label}`, code]);
    }).flat(),
  ].map(([label, code]) => ({ label, code })),
  macro: Array.from({ length: 16 }, (_, index) => ({
    label: `Macro ${index}`,
    code: 0xf500 + index,
  })),
  connection: [
    ["⟦keycode.0xf401⟧", 0xf401],
    ["⟦keycode.0xf402⟧", 0xf402],
    ["⟦keycode.0xf403⟧", 0xf403],
    ["⟦keycode.0xf404⟧", 0xf404],
    ["⟦keycode.0xf405⟧", 0xf405],
    ["⟦keycode.0xf406⟧", 0xf406],
    ["⟦keycode.0xf407⟧", 0xf407],
  ].map(([label, code]) => ({ label, code })),
  gamepad: [
    ["⟦keycode.0x5310⟧", 0x5310],
    ["⟦keycode.0x5320⟧", 0x5320],
    ["⟦keycode.0x5340⟧", 0x5340],
    ["⟦keycode.0x5380⟧", 0x5380],
    ["⟦keycode.0x5210⟧", 0x5210],
    ["⟦keycode.0x5220⟧", 0x5220],
    ["⟦keycode.0x5304⟧", 0x5304],
    ["⟦keycode.0x5201⟧", 0x5201],
    ["⟦keycode.0x5202⟧", 0x5202],
    ["⟦keycode.0x5204⟧", 0x5204],
    ["⟦keycode.0x5208⟧", 0x5208],
    ["⟦keycode.0x5301⟧", 0x5301],
    ["⟦keycode.0x5302⟧", 0x5302],
    ["⟦keycode.0x5400⟧", 0x5400],
    ["⟦keycode.0x5500⟧", 0x5500],
    ["⟦keycode.0x5240⟧", 0x5240],
    ["⟦keycode.0x5280⟧", 0x5280],
    ["⟦keycode.0x5601⟧", 0x5601],
    ["⟦keycode.0x5602⟧", 0x5602],
    ["⟦keycode.0x5801⟧", 0x5801],
    ["⟦keycode.0x5802⟧", 0x5802],
    ["⟦keycode.0x5a01⟧", 0x5a01],
    ["⟦keycode.0x5a02⟧", 0x5a02],
    ["⟦keycode.0x5c01⟧", 0x5c01],
    ["⟦keycode.0x5c02⟧", 0x5c02],
    ...[
      0xc001, 0xc002, 0xc004, 0xc008, 0xc010, 0xc020, 0xc040, 0xc080,
      0xc101, 0xc102, 0xc104, 0xc108, 0xc200, 0xc201, 0xc400, 0xc401,
      0xc600, 0xc601, 0xc800, 0xc801, 0xca00, 0xca01, 0xcc00, 0xcc01,
      0xce00, 0xcf00, 0xcf01, 0xcf02, 0xcf03, 0xd301, 0xd303, 0xd305,
      0xd307,
    ].map((code, index) => [`Gamepad extended ${index + 1}`, code]),
  ].map(([label, code]) => ({ label, code })),
};
const KEYCODES = Object.values(KEYCODE_GROUPS).flat();
const KEYCODE_LABELS = new Map(
  KEYCODES.map((entry) => [entry.code, entry.label]),
);
// Captured manufacturer enum values. These are protocol values, not array indexes.
const SYSTEM_MODE_OPTIONS = Object.freeze([
  { value: 0, label: "Windows" },
  { value: 1, label: "macOS" },
]);
const POLLING_RATE_OPTIONS = Object.freeze([
  { value: 5, hz: 250 },
  { value: 4, hz: 500 },
  { value: 3, hz: 1000 },
  { value: 2, hz: 2000 },
  { value: 1, hz: 4000 },
  { value: 0, hz: 8000 },
]);
// The generic manufacturer catalog has 23 indexes. This AE64 reports 20 for
// area 0; values 20–22 are exposed as unadvertised experiments with read-back
// verification. Decorative1 continues to follow its reported count of five.
const LIGHTING_MODE_OPTIONS = Object.freeze(
  Array.from({ length: 23 }, (_, value) =>
    Object.freeze({ value, label: `L${value + 1}` }),
  ),
);
const AE64_MAIN_MODE_COUNT = 20;
const AE64_DECORATIVE_MODE_COUNT = 5;
const LIVE_RGB_INTERVAL = 100;

// Visual order follows the keyboard case. The protocol index still travels
// clockwise: top 27…37,0,1; right 2…6; bottom 7…20; left 21…26.
const DECORATIVE_LAYOUT = Object.freeze({
  top: Object.freeze([27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 0, 1]),
  right: Object.freeze([2, 3, 4, 5, 6]),
  bottom: Object.freeze([20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7]),
  left: Object.freeze([26, 25, 24, 23, 22, 21]),
});

const defaultPerformance = () => ({
  mode: 0,
  normalPress: 2,
  normalRelease: 0,
  rtFirstTouch: 2,
  rtPress: 0.15,
  rtRelease: 0.15,
  pressDeadStroke: 0.1,
  releaseDeadStroke: 0.1,
  axis: 0,
  calibrate: 0,
  axisV2Id: 0,
  axisRangeMax: 0,
  axisCoefficient: 0,
});
function defaultKeycode(key) {
  const aliases = {
    Esc: 41,
    Backspace: 42,
    Tab: 43,
    Caps: 57,
    Enter: 40,
    Del: 76,
    "←": 80,
    "↓": 81,
    "↑": 82,
    "→": 79,
    Space: 44,
  };
  if (key.uiRow === 3 && key.col === 0) return 225;
  if (key.uiRow === 3 && key.col === 11) return 229;
  if (key.uiRow === 4 && key.col === 0) return 224;
  if (key.uiRow === 4 && key.col === 1) return 227;
  if (key.uiRow === 4 && key.col === 2) return 226;
  if (key.uiRow === 4 && key.col === 4) return 230;
  if (key.n === "Fn") return 0xf102;
  return (
    aliases[key.n] ?? KEYCODES.find((entry) => entry.label === key.n)?.code ?? 0
  );
}
const defaultPalette = () => [
  "#ff0000",
  "#00ff00",
  "#ffff00",
  "#0000ff",
  "#ff00ff",
  "#00ffff",
  "#ffffff",
  "#000000",
];
const defaultProfile = () => ({
  schema: 4,
  selected: 15,
  layer: 0,
  profileIndex: 0,
  performance: Object.fromEntries(
    keys.map((key) => [key.id, defaultPerformance()]),
  ),
  keycodes: Object.fromEntries(
    Array.from({ length: 4 }, (_, layerIndex) => [
      layerIndex,
      Object.fromEntries(keys.map((key) => [key.id, defaultKeycode(key)])),
    ]),
  ),
  combinationBases: {}, macroBases: {},
  lighting: {
    base: {
      open: true,
      openMode: LIGHTING_OPEN_MODE.BOTH,
      mode: 1,
      brightness: 80,
      speed: 50,
      direction: 0,
      paletteIndex: 0,
    },
    palette: defaultPalette(),
    perKey: Object.fromEntries(keys.map((key) => [key.id, "#73f0c0"])),
    customEnabled: Object.fromEntries(keys.map((key) => [key.id, false])),
    decorative: {
      base: {
        open: true,
        openMode: LIGHTING_OPEN_MODE.LOWER,
        mode: 0,
        brightness: 80,
        speed: 50,
        direction: 0,
        paletteIndex: 0,
      },
      palette: defaultPalette(),
      perLed: Array.from({ length: DECORATIVE_COLS }, () => "#73f0c0"),
      customEnabled: Array.from({ length: DECORATIVE_COLS }, () => false),
    },
  },
  settings: { systemMode: 0, reportRate: 0, sleepTime: 10, shake: false },
});
function defaultSocdDraft() {
  return { feature: "SOCD", keyAId: keys.find((key) => key.n === "A")?.id ?? keys[0].id,
    keyBId: keys.find((key) => key.n === "D")?.id ?? keys[1].id,
    delay: 0, socdMode: SOCD_MODE.LAST_OVERRIDE, keycodes: null };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
// Search against what the language picker currently displays.
function displayText(value) {
  return typeof AE64Locale === "undefined" ? value : AE64Locale.resolve(value);
}
function esc(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, Number(value)));
}
function closeEnough(a, b) {
  return Math.abs(Number(a) - Number(b)) <= 0.0011;
}
function hexToRgb(hex) {
  const value = String(hex).replace("#", "");
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16),
    custom: true,
  };
}
function rgbToHex(color) {
  return `#${[color.r, color.g, color.b]
    .map((value) =>
      Number(value || 0)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}
function normalizeHex(value) {
  const hex = String(value || "")
    .trim()
    .replace(/^#/, "");
  return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex.toLowerCase()}` : null;
}
function selectedKey() {
  return keys.find((key) => key.id === Number(state.profile.selected)) || keys[0];
}
function firmwareKeyPositions(layoutStyle) {
  const positions = new Map();
  if (!Array.isArray(layoutStyle)) return positions;
  const visualRows = new Map();
  layoutStyle.forEach((styleRow, firmwareRow) => {
    (styleRow || []).forEach((style, firmwareCol) => {
      if (!Number(style?.ratio) || !Number.isFinite(Number(style?.row))) return;
      const row = Number(style.row);
      if (!visualRows.has(row)) visualRows.set(row, []);
      visualRows.get(row).push({
        firmwareRow,
        firmwareCol,
        visualCol: Number(style.col),
      });
    });
  });
  const groupedRows = [...visualRows.entries()].sort(([a], [b]) => a - b);
  if (
    groupedRows.length === layout.length &&
    groupedRows.every(
      ([, entries], index) => entries.length === layout[index].length,
    )
  ) {
    groupedRows.forEach(([, entries], uiRow) => {
      entries
        .sort((a, b) => a.visualCol - b.visualCol)
        .forEach(({ firmwareRow, firmwareCol }, visualCol) => {
          const key = keys.find(
            (candidate) =>
              candidate.uiRow === uiRow && candidate.col === visualCol,
          );
          if (key)
            positions.set(key.id, { row: firmwareRow, col: firmwareCol });
        });
    });
    return positions;
  }
  if (layoutStyle.length !== layout.length) return positions;
  layoutStyle.forEach((styleRow, uiRow) => {
    const row = layout[uiRow];
    const firmwareSlots = (styleRow || [])
      .map((style, col) => ({ style, col }))
      .filter(({ style }) => Number(style?.ratio) > 0);
    if (firmwareSlots.length !== row?.length) return;
    firmwareSlots.forEach(({ col }, visualCol) => {
      const key = keys.find(
        (candidate) =>
          candidate.uiRow === uiRow && candidate.col === visualCol,
      );
      if (key) positions.set(key.id, { row: uiRow + 1, col });
    });
  });
  return positions;
}
function position(key = selectedKey()) {
  return state.hardware.keyPositions.get(key.id) || { row: key.row, col: sensorColumns[key.uiRow][key.col] };
}
function lightingMatrixIndex(key = selectedKey()) {
  const address = position(key);
  return lightingCellIndex(Number(address.row), Number(address.col));
}
function lightingMatrixIndexes(key = selectedKey()) {
  const address = position(key), row = Number(address.row), col = Number(address.col), offsets = key?.n === "Space" ? [-2, -1, 0, 1, 2] : [0];
  return [...new Set(offsets.map((offset) => lightingCellIndex(row, col + offset)).filter((index) => index !== null))];
}
function lightingCellIndex(row, col) {
  const index = row * MATRIX_COLS + col;
  return Number.isInteger(row) && Number.isInteger(col) && index >= 0 && index < MATRIX_ROWS * MATRIX_COLS ? index : null;
}
function mergeDecorative(base, saved = {}) {
  return {
    ...base,
    ...saved,
    base: { ...base.base, ...saved.base },
    palette: Array.from({ length: 8 }, (_, index) => saved.palette?.[index] || base.palette[index]),
    perLed: Array.from({ length: DECORATIVE_COLS }, (_, index) => saved.perLed?.[index] || base.perLed[index]),
    customEnabled: Array.from({ length: DECORATIVE_COLS }, (_, index) =>
      Boolean(saved.customEnabled?.[index]),
    ),
  };
}
function loadSavedProfile() {
  const base = defaultProfile();
  try {
    const saved = JSON.parse(driverStorage.getItem(STORAGE_KEY));
    if (!saved || ![3, 4].includes(saved.schema)) return base;
    return {
      ...base,
      ...saved,
      schema: 4,
      performance: { ...base.performance, ...saved.performance },
      keycodes: Object.fromEntries(
        Array.from({ length: 4 }, (_, i) => [
          i,
          { ...base.keycodes[i], ...saved.keycodes?.[i] },
        ]),
      ),
      combinationBases: { ...base.combinationBases, ...saved.combinationBases }, macroBases: { ...base.macroBases, ...saved.macroBases },
      lighting: {
        ...base.lighting,
        ...saved.lighting,
        base: { ...base.lighting.base, ...saved.lighting?.base },
        perKey: { ...base.lighting.perKey, ...saved.lighting?.perKey },
        customEnabled: {
          ...base.lighting.customEnabled,
          ...saved.lighting?.customEnabled,
        },
        decorative: mergeDecorative(
          base.lighting.decorative,
          saved.lighting?.decorative,
        ),
      },
      settings: { ...base.settings, ...saved.settings },
    };
  } catch {
    return base;
  }
}

const state = {
  page: "overview",
  firmwareBusy: false, gamepadBusy: false, fnLightingBusy: false, bootloaderConnected: false, connecting: false,
  profileSyncInFlight: false, profileRestoreInFlight: false, profileNeedsReload: false,
  performanceTab: "trigger",
  performanceWorkspace: "tuning", showNormalReleaseExperimental: false,
  deadZoneMemory: new Map(), switchAssignmentKeys: new Set(),
  switchCatalog: [], unsupportedSwitches: [], switchCatalogStatus: "loading", switchCatalogError: "",
  switchAssignmentsStatus: "idle", switchAssignmentsError: "",
  switchDuplicateGroups: [], hideSwitchDuplicates: true,
  switchBrand: "all", switchSearch: "", switchScopes: new Set(["ae64", "shared", "high"]), switchDonor: "", switchExtensionError: false,
  referenceOpen: false, referenceRequest: null, referenceKeyboard: "", referenceSearch: "", referenceOffset: 0,
  lightingTab: "main",
  stripSelected: 0,
  lightingSelectedKeys: new Set(),
  stripSelection: new Set([0]),
  selectionDrag: null,
  liveLighting: true, livePressDistance: false, livePressSelectionOnly: false, calibrationActive: false, calibrationBusy: false, theme: "mint",
  mappingGroup: "keyboard",
  mappingSearch: "",
  rtIndependentKeys: new Set(), advancedDraft: defaultSocdDraft(), stagedAdvancedDraft: null, socdPickerSlot: 0,
  calibrationPromptedProfiles: new WeakMap(), profile: loadSavedProfile(),
  original: null,
  transport: null,
  knownDevice: null,
  translations: { en: Object.create(null) },
  language: driverStorage.getItem(LANGUAGE_KEY) || "en",
  hardware: {
    info: null,
    recovery: null,
    powerOnSafeMode: null,
    powerOnSafeModeCapture: null,
    feature: null,
    protocol: null,
    precision: 0.001,
    configIndexes: [0, 1, 2, 3],
    configNames: ["Profile 1", "Profile 2", "Profile 3", "Profile 4"],
    systemModes: [],
    reportRates: [],
    axisLibrary: [],
    lightingAreas: [],
    doubleLighting: false,
    customMatrix: null,
    decorativeMatrix: null,
    liveMatrix: null,
    liveStrip: null,
    liveUpdatedAt: 0,
    advanced: null, advancedByKey: new Map(), macroSpace: null,
    layoutStyle: null,
    keyPositions: new Map(),
    travelValues: new Map(), calibrationAdc: new Map(), calibrationRoute: new Map(), calibrationStatus: new Map(), fnPressed: false, fnStatus: 0, fnLayer: 0, fnTriggerId: null,
    performance: new Map(),
    keycodes: new Map(),
    logs: [],
  },
  dirty: {
    performance: new Set(),
    mapping: new Set(),
    lightingBase: false,
    lightingPalette: false,
    customLighting: new Set(),
    decorativeBase: false,
    decorativePalette: false,
    decorativeLighting: new Set(),
    settings: new Set(), advanced: false, advancedRemovals: new Set(),
  },
  timers: {
    travel: null, travelGeneration: 0,
    lighting: null,
    lightingGeneration: 0,
  calibration: null, calibrationGeneration: 0,
    profile: null, profileGeneration: 0,
  },
  toastTimer: null,
};
state.lightingSelectedKeys.add(Number(state.profile.selected));
state.original = clone(state.profile);
const t = (key) => '⟦' + key + '⟧';
const connected = () => Boolean(state.transport?.connected && !state.firmwareBusy && !state.bootloaderConnected);
function displayedKeycode(key, layer = state.profile.layer) {
  const resolvedLayer = Number(layer),
    token = `${resolvedLayer}:${key.id}`;
  if (!state.dirty.mapping.has(token) && state.hardware.keycodes.has(token))
    return state.hardware.keycodes.get(token);
  return state.profile.keycodes[resolvedLayer][key.id];
}
const isAe64Device = (device) =>
  DEVICE_FILTERS.some(
    (filter) =>
      device?.vendorId === filter.vendorId &&
      device?.productId === filter.productId &&
      device.collections?.some(
        (collection) =>
          collection.usagePage === filter.usagePage &&
          collection.usage === filter.usage,
      ),
  );
const dirtyCount = () =>
  state.dirty.performance.size +
  state.dirty.mapping.size +
  state.dirty.customLighting.size +
  state.dirty.decorativeLighting.size +
  Number(state.dirty.lightingBase) +
  Number(state.dirty.lightingPalette) +
  Number(state.dirty.decorativeBase) +
  Number(state.dirty.decorativePalette) +
  state.dirty.settings.size +
  Number(state.dirty.macro) +
  Number(state.dirty.advanced) + state.dirty.advancedRemovals.size;
const lightingKeyIds = () =>
  [...state.lightingSelectedKeys]
    .filter((id) => keys[id])
    .sort((a, b) => a - b);
const stripLedIds = () =>
  [...state.stripSelection]
    .filter((index) => index >= 0 && index < DECORATIVE_COLS)
    .sort((a, b) => a - b);
function lightingAnchorKey() {
  return (
    keys.find((key) => key.id === Number(state.profile.selected)) ||
    keys[lightingKeyIds().at(-1)] ||
    keys[0]
  );
}
function log(message, details) {
  state.hardware.logs.unshift({
    time: new Date().toISOString(),
    message,
    ...(details === undefined ? {} : { details }),
  });
  state.hardware.logs = state.hardware.logs.slice(0, 80);
}
