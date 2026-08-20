'use strict';
// Generates synthetic, entirely made-up save files for testing and as
// public repo fixtures -- no real player data involved. These are built
// directly from the writer side of the library (not derived from any real
// save), constructed just accurately enough to exercise the same parser
// code paths as a real Data_PlayerLocal.sav: header, nested StructProperty,
// the polymorphic DataArray/SaveGameData container, EnumProperty/
// ByteProperty inline encoding, TQ2MasteryDescriptionPtr, and the
// mastery-reset lookup path itself.
const fs = require('fs');
const path = require('path');
const { Writer } = require('../src/writer');
const { writeHeader } = require('../src/header');
const { writePropertyList } = require('../src/serialize');

function ref(number, name) { return { number, name }; }

function typeDecl(name, structName, structPackage) {
  const decl = { ref: ref(1, name), name };
  if (name === 'StructProperty') {
    decl.structName = ref(1, structName);
    decl.structPackage = ref(1, structPackage);
  }
  return decl;
}

function intProp(name, value) {
  return { name, type: 'IntProperty', arrayIndex: 0, hasGuidByte: 0, hasGuid: false, value };
}

function boolProp(name, value) {
  return { name, type: 'BoolProperty', arrayIndex: 0, hasGuidByte: 0, hasGuid: false, value };
}

function byteProp(name, value) {
  return { name, type: 'ByteProperty', enumName: ref(0, ''), value };
}

function enumProp(name, enumName, enumPackage, underlyingType, value) {
  return {
    name, type: 'EnumProperty',
    enumName: ref(2, enumName), enumPackage: ref(1, enumPackage), underlyingType: ref(0, underlyingType),
    arrayIndex: 0, hasGuidByte: 0, hasGuid: false, value,
  };
}

function masteryDescProp(name, path_, shortName) {
  return {
    name, type: 'StructProperty',
    structName: ref(1, 'TQ2MasteryDescriptionPtr'), structPackage: ref(1, '/Script/TQ2Gameplay'),
    arrayIndex: 0, hasGuidByte: 0, hasGuid: false,
    masteryDescPath: path_, masteryDescName: shortName, masteryDescTrailer: 0,
  };
}

function structProp(name, structName, structPackage, children) {
  return {
    name, type: 'StructProperty',
    structName: ref(1, structName), structPackage: ref(1, structPackage),
    arrayIndex: 0, hasGuidByte: 0, hasGuid: false,
    children,
  };
}

const END = { __end: true, name: 'None' };

function masteryInstance(pathSuffix, investedPoints) {
  return {
    children: [
      masteryDescProp('pMasteryDescription', `/JsonData/TQ2/Masteries/da_mastery_${pathSuffix}`, `da_mastery_${pathSuffix}`),
      intProp('Tears', 0),
      intProp('InvestedMasteryPoints', investedPoints),
      END,
    ],
  };
}

// masteryNames: array of {suffix, points} -- one per chosen mastery.
function buildMasterySave({ masteryNames, activePoints, passivePoints, masteryPoints }) {
  const masteriesArray = {
    name: 'Masteries', type: 'ArrayProperty',
    innerDecl: typeDecl('StructProperty', 'TQ2MasteryInstance', '/Script/TQ2Gameplay'),
    arrayIndex: 0, hasGuidByte: 0, hasGuid: false,
    count: masteryNames.length,
    elements: masteryNames.map(m => masteryInstance(m.suffix, m.points)),
  };

  const mMasteries = structProp('m_Masteries', 'TQ2MasterySaveData', '/Script/TQ2Gameplay', [
    byteProp('SaveOptions', 0),
    masteriesArray,
    intProp('ActivePoints', activePoints),
    intProp('PassivePoints', passivePoints),
    intProp('MasteryPoints', masteryPoints),
    boolProp('IsMasteryUpgradingUnlocked', false),
    END,
  ]);

  const masteryElement = {
    polyName: 'Mastery',
    polyPath: '/Script/TQ2Gameplay.TQ2MasterySaveGame',
    hasGuidByte: 0, hasGuid: false,
    children: [mMasteries, END],
  };

  const dataArray = {
    name: 'DataArray', type: 'ArrayProperty',
    innerDecl: typeDecl('StructProperty', 'SaveGameData', '/Script/GrimSave'),
    arrayIndex: 0, hasGuidByte: 0, hasGuid: false,
    count: 1,
    elements: [masteryElement],
  };

  const category = enumProp('Category', 'ESaveGameCategories', '/Script/GrimSave', 'ByteProperty', 'ESaveGameCategories::PlayerLocal');

  const topStruct = structProp('m_SerializedSaveGameData', 'SerializedSaveGameData', '/Script/GrimSave', [
    category, dataArray, END,
  ]);

  const header = {
    magic: 'GVAS',
    saveGameFileVersion: 3,
    packageFileVersionUE4: 522,
    packageFileVersionUE5: 1018,
    engineVersion: { major: 5, minor: 7, patch: 4, changelist: 0x80021698, branch: '++TQ2S+tq2-beta-no-binaries' },
    customVersionFormat: 3,
    customVersions: [],
    saveGameClassName: '/Script/GrimSave.GrimSaveGameData',
    extraFlagByte: 0,
  };

  const w = new Writer();
  writeHeader(w, header);
  writePropertyList(w, [topStruct, END]);
  w.bytes(new Uint8Array(4)); // trailing bytes (unused/opaque in real files too)
  return w.toBuffer();
}

const outDir = process.argv[2] || path.join(__dirname, '..', '..', 'fixtures');
fs.mkdirSync(outDir, { recursive: true });

const withMasteries = buildMasterySave({
  masteryNames: [{ suffix: 'rogue', points: 0 }, { suffix: 'spirit', points: 35 }],
  activePoints: 5, passivePoints: 3, masteryPoints: 0,
});
const noMasteries = buildMasterySave({
  masteryNames: [],
  activePoints: 8, passivePoints: 8, masteryPoints: 2,
});

const f1 = path.join(outDir, 'FakeHero_2024-01-01--00-00-00_Data_PlayerLocal.sav');
const f2 = path.join(outDir, 'FreshHero_2024-01-01--00-00-00_Data_PlayerLocal.sav');
fs.writeFileSync(f1, Buffer.from(withMasteries));
fs.writeFileSync(f2, Buffer.from(noMasteries));
console.log('wrote', f1, withMasteries.length, 'bytes (2 masteries chosen: rogue, spirit)');
console.log('wrote', f2, noMasteries.length, 'bytes (no masteries chosen)');
