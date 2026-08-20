'use strict';
const fs = require('fs');
const { parseSave, serializeSave } = require('../src/save');
const { getChosenMasteries, resetMasteries } = require('../src/mastery');

const file = process.argv[2];
const outFile = process.argv[3];
const buf = fs.readFileSync(file);

const save = parseSave(buf);
console.log('BEFORE:', JSON.stringify(getChosenMasteries(save), null, 2));

const removed = resetMasteries(save);
console.log('REMOVED:', JSON.stringify(removed, null, 2));

const out = serializeSave(save);
fs.writeFileSync(outFile, Buffer.from(out));
console.log('wrote', outFile, out.length, 'bytes (orig was', buf.length, ')');

// Re-parse the freshly-written file to make sure it's still a valid,
// fully-parseable save (no corruption introduced by the edit).
const save2 = parseSave(fs.readFileSync(outFile));
console.log('AFTER (re-parsed from disk):', JSON.stringify(getChosenMasteries(save2), null, 2));

const top = save2.properties.find(p => p.name === 'm_SerializedSaveGameData');
console.log('top-level struct still parses cleanly:', !top.opaque);
