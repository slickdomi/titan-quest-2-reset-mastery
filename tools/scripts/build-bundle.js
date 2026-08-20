'use strict';
// Concatenates the isomorphic src/*.js modules into one browser-safe
// script: strips `require(...)` lines (redundant once everything shares
// one scope) and the trailing `module.exports` guard block from each file.
const fs = require('fs');
const path = require('path');

const files = ['reader', 'writer', 'header', 'properties', 'serialize', 'save', 'mastery'];
const srcDir = path.join(__dirname, '..', 'src');

let out = "'use strict';\n";
for (const name of files) {
  let text = fs.readFileSync(path.join(srcDir, name + '.js'), 'utf8');
  text = text.replace(/^const \{[^}]*\} = require\([^)]*\);\n/gm, '');
  // module.exports (bare or guarded) is always the trailing statement(s).
  const cutIdx = text.search(/^(if \(typeof module|module\.exports)/m);
  if (cutIdx >= 0) text = text.slice(0, cutIdx);
  text = text.replace(/^'use strict';\n/, '');
  out += `\n// ---- ${name}.js ----\n` + text;
}

const outPath = process.argv[2] || path.join(__dirname, '..', 'out', 'bundle.js');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, out);
console.log('wrote', outPath, out.length, 'bytes');
