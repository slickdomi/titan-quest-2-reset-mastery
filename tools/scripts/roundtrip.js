'use strict';
const fs = require('fs');
const properties = require('../src/properties');
if (process.env.DEBUG_PROPS) properties.setDebug(true);
const { parseSave, serializeSave } = require('../src/save');

const file = process.argv[2];
const buf = fs.readFileSync(file);

let save;
try {
  save = parseSave(buf);
} catch (e) {
  console.log('PARSE FAILED:', e.stack);
  process.exit(1);
}

console.log('top-level property count:', save.properties.length);
for (const p of save.properties) {
  if (p.__end) continue;
  console.log(
    `  ${p.name}  [${p.type}]  size=${p.size}` +
    (p.opaque ? '  OPAQUE' : '') +
    (p.parseError ? `  ERROR=${p.parseError.split('\n')[0]}` : '') +
    (p.structName ? `  struct=${p.structName}` : '')
  );
}
console.log('trailing bytes:', save.trailing.length);

const out = serializeSave(save);
const match = Buffer.compare(out, buf) === 0;
console.log('ROUNDTRIP MATCH:', match, 'outLen=', out.length, 'origLen=', buf.length);
if (!match) {
  const n = Math.min(out.length, buf.length);
  for (let i = 0; i < n; i++) {
    if (out[i] !== buf[i]) {
      console.log('first diff at byte', i, 'orig=', buf[i], 'out=', out[i]);
      console.log('context orig:', buf.subarray(Math.max(0,i-16), i+16).toString('hex'));
      console.log('context out :', out.subarray(Math.max(0,i-16), i+16).toString('hex'));
      break;
    }
  }
}
