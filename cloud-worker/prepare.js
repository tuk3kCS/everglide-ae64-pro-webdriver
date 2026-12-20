// Share the driver's parser. Build a module from the classic scripts at build time.
// Wrangler drops unrelated UI functions. No dynamic code execution in the Worker.
import { readFileSync, writeFileSync } from "node:fs";
const source = file => readFileSync("../" + file, "utf8");
const imports = ["protocol.js","js/gamepad/model.js","js/gamepad/protocol.js","js/lighting/ns-led.js"]
  .map(file => 'import "../' + file + '";');
const shared = ["fn-lighting", "socd3", "profile-files"].map(file => source("js/app/" + file + ".js"));
writeFileSync("generated.js", [
  ...imports,
  `const window = globalThis;
   const { AE64Protocol, AE64NSLed } = window;
   const { ADVANCED_MODE, SOCD_PAIR_MODES, MATRIX_ROWS, MATRIX_COLS, DECORATIVE_ROWS, DECORATIVE_COLS } = AE64Protocol;
   const MACRO_PROTOCOL_EVENT_LIMIT = AE64Protocol.MACRO_ACTIONS_PER_PAGE * AE64Protocol.MACRO_MAX_PAGES;
   const keys = window.AE64GamepadModel.KEYS;
   const normalizeHex = value => /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;`,
  ...shared,
  "export { parseProfileBundle, profileHasCurves, profileBounded };"
].join("\n"));
