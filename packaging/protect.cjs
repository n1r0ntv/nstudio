// Copies dist/ to <out>/dist and scrambles NStudio's own JavaScript so it is hard to read or reuse.
// Third-party bundles (MPL / Apache licensed) are copied unchanged, as their licences expect.
//   node packaging/protect.cjs <repo root> <out folder>
// Needs javascript-obfuscator: development/obfuscator/node_modules (see build-installer.ps1).
"use strict";
const fs = require("fs"), path = require("path");
const [root, out] = process.argv.slice(2).map(p => path.resolve(p));
const Obf = require(path.join(root, "development/obfuscator/node_modules/javascript-obfuscator"));
const VENDOR = new Set(["aac.js", "transformers.min.js", "emoji-data.js"]);
const OPTIONS = {
  compact: true,
  target: "browser",
  renameGlobals: false,          // the scripts share top-level names with each other and with index.html
  identifierNamesGenerator: "hexadecimal",
  stringArray: true, stringArrayThreshold: 0.8, stringArrayEncoding: ["base64"],
  stringArrayRotate: true, stringArrayShuffle: true, stringArrayWrappersCount: 1,
  splitStrings: false,
  controlFlowFlattening: false,  // keeps preview and export speed the same
  deadCodeInjection: false, selfDefending: false, debugProtection: false,
  transformObjectKeys: false, numbersToExpressions: false, unicodeEscapeSequence: false,
  simplify: true, seed: 37,
};
let done = 0, skipped = 0;
// Each script gets its own prefix for the helpers the obfuscator adds at top level,
// so scripts loaded side by side never overwrite each other's helpers.
const prefix = name => "n" + [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36) + "_";
function walk(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) { walk(s, d); continue; }
    if (e.name.endsWith(".js") && !VENDOR.has(e.name) && !e.name.endsWith(".min.js")) {
      const code = fs.readFileSync(s, "utf8");
      fs.writeFileSync(d, Obf.obfuscate(code, { ...OPTIONS, identifiersPrefix: prefix(path.relative(root, s)), seed: done + 37 }).getObfuscatedCode());
      done++;
    } else { fs.copyFileSync(s, d); skipped++; }
  }
}
walk(path.join(root, "dist"), path.join(out, "dist"));
console.log(`Scrambled ${done} scripts, copied ${skipped} other files.`);
