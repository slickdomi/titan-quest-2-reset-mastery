'use strict';

// Locates the mastery save-data block inside a parsed PlayerLocal save and
// removes chosen mastery selections so they can be picked again.
//
// Path: top-level "m_SerializedSaveGameData" (StructProperty)
//   -> "DataArray" (ArrayProperty<SaveGameData>, a polymorphic container of
//      per-category embedded save blobs)
//   -> the element whose polyName === "Mastery"
//   -> "m_Masteries" (StructProperty)
//   -> "Masteries" (ArrayProperty<TQ2MasteryInstance>) -- one entry per
//      chosen mastery (2 entries: e.g. Rogue + Spirit)
//
// Removing a mastery means deleting its entry from that "Masteries" array.
// This clears the selection (and all invested ability points recorded
// under it) without touching unrelated data (default abilities, mastery
// slot unlocks, quest tags, etc), and without disturbing any other chosen
// mastery left in place.

function findMasteryArray(save) {
  const top = save.properties.find(p => p.name === 'm_SerializedSaveGameData');
  if (!top || top.opaque || !top.children) {
    throw new Error('m_SerializedSaveGameData not found or unparsed');
  }
  const dataArray = top.children.find(p => p.name === 'DataArray');
  if (!dataArray || dataArray.opaque || !dataArray.elements) {
    throw new Error('DataArray not found or unparsed');
  }
  const masteryEl = dataArray.elements.find(e => e.polyName === 'Mastery');
  if (!masteryEl || masteryEl.opaque || !masteryEl.children) {
    throw new Error('Mastery save-data element not found or unparsed');
  }
  const mMasteries = masteryEl.children.find(p => p.name === 'm_Masteries');
  if (!mMasteries || mMasteries.opaque || !mMasteries.children) {
    throw new Error('m_Masteries not found or unparsed');
  }
  const masteriesArr = mMasteries.children.find(p => p.name === 'Masteries');
  if (!masteriesArr || masteriesArr.opaque) {
    throw new Error('Masteries array not found or unparsed');
  }
  return masteriesArr;
}

function describe(el) {
  const desc = el.children.find(p => p.name === 'pMasteryDescription');
  const invested = el.children.find(p => p.name === 'InvestedMasteryPoints');
  return {
    path: desc ? desc.masteryDescPath : null,
    name: desc ? desc.masteryDescName : null,
    investedMasteryPoints: invested ? invested.value : null,
  };
}

// Returns a summary of currently chosen masteries without modifying
// anything: [{ path, name, investedMasteryPoints }, ...]. Array index
// corresponds to the `index` accepted by removeMasteries below.
function getChosenMasteries(save) {
  const arr = findMasteryArray(save);
  return (arr.elements || []).map(describe);
}

// Mutates `save` in place: deletes the mastery entries at the given
// 0-based `indices` (any iterable of numbers; duplicates/out-of-range
// values are ignored). Returns the summary of exactly what was removed,
// in their original array order.
function removeMasteries(save, indices) {
  const arr = findMasteryArray(save);
  const toRemove = new Set(Array.from(indices, Number));
  const elements = arr.elements || [];

  const removed = [];
  const kept = [];
  elements.forEach((el, i) => {
    if (toRemove.has(i)) removed.push(describe(el));
    else kept.push(el);
  });

  arr.elements = kept;
  arr.count = kept.length;
  return removed;
}

// Convenience wrapper: removes every currently chosen mastery.
function resetMasteries(save) {
  const arr = findMasteryArray(save);
  const allIndices = (arr.elements || []).map((_, i) => i);
  return removeMasteries(save, allIndices);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { findMasteryArray, getChosenMasteries, removeMasteries, resetMasteries };
}
