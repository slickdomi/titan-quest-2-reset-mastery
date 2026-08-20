'use strict';
const fs = require('fs');
const { parseSave, serializeSave } = require('../src/save');
const { getChosenMasteries, removeMasteries } = require('../src/mastery');

const file = process.argv[2];
const buf = fs.readFileSync(file);

const save = parseSave(buf);
const before = getChosenMasteries(save);
console.log('BEFORE:', JSON.stringify(before));
if (before.length < 2) {
  console.error('This test expects a fixture with at least 2 chosen masteries.');
  process.exit(1);
}

// Remove only the first one, keep the rest.
const removed = removeMasteries(save, [0]);
console.log('REMOVED:', JSON.stringify(removed));

const outBytes = serializeSave(save);
const verify = parseSave(outBytes);
const after = getChosenMasteries(verify);
console.log('AFTER:', JSON.stringify(after));

if (after.length !== before.length - 1) {
  throw new Error(`expected ${before.length - 1} remaining masteries, got ${after.length}`);
}
if (removed[0].name !== before[0].name) {
  throw new Error('removed the wrong mastery');
}
if (after[0].name !== before[1].name) {
  throw new Error('the kept mastery does not match what should have remained');
}
console.log('selective removal test PASSED');
