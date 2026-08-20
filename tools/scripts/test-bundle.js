'use strict';
const fs = require('fs');
const path = require('path');

const bundleSrc = fs.readFileSync(path.join(__dirname, '..', 'out', 'bundle.js'), 'utf8');
const factory = new Function(bundleSrc + `
  return { parseSave, serializeSave, resetMasteries, getChosenMasteries };
`);
const { parseSave, serializeSave, resetMasteries, getChosenMasteries } = factory();

const file = process.argv[2];
const nodeBuf = fs.readFileSync(file);
// Force a plain Uint8Array copy (not a Node Buffer) to prove the bundle
// has zero dependency on Node's Buffer, exactly like a browser's
// File.arrayBuffer() -> Uint8Array would hand it in.
const bytes = new Uint8Array(nodeBuf.length);
bytes.set(nodeBuf);
if (bytes.constructor.name !== 'Uint8Array') throw new Error('not a plain Uint8Array');

const save = parseSave(bytes);
console.log('BEFORE:', JSON.stringify(getChosenMasteries(save)));

const removed = resetMasteries(save);
console.log('REMOVED:', JSON.stringify(removed));

const outBytes = serializeSave(save);
console.log('output constructor:', outBytes.constructor.name, 'length:', outBytes.length);

const save2 = parseSave(outBytes);
console.log('AFTER:', JSON.stringify(getChosenMasteries(save2)));

const top = save2.properties.find(p => p.name === 'm_SerializedSaveGameData');
console.log('re-parses cleanly:', !top.opaque);
