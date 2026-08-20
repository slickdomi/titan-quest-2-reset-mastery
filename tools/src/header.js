'use strict';

// Parses the GVAS SaveGame header (UE4/UE5 "tagged property" save format).
// Structure (SaveGameFileVersion >= 3, i.e. FPackageFileVersion split UE4/UE5):
//   char[4]   Magic "GVAS"
//   int32     SaveGameFileVersion
//   int32     PackageFileVersionUE4
//   int32     PackageFileVersionUE5   (only if SaveGameFileVersion >= 3)
//   uint16 x3 EngineVersion Major/Minor/Patch
//   uint32    EngineVersion Changelist
//   FString   EngineVersion Branch
//   int32     CustomVersionFormat
//   int32     CustomVersions Count
//   [ Guid(16) + int32 Version ] * Count
//   FString   SaveGameClassName

function parseHeader(r) {
  const magicBytes = r.bytes(4);
  let magic = '';
  for (let i = 0; i < magicBytes.length; i++) magic += String.fromCharCode(magicBytes[i]);
  if (magic !== 'GVAS') {
    throw new Error(`Not a GVAS save file (magic=${JSON.stringify(magic)})`);
  }
  const saveGameFileVersion = r.i32();
  const packageFileVersionUE4 = r.i32();
  let packageFileVersionUE5 = 0;
  if (saveGameFileVersion >= 3) {
    packageFileVersionUE5 = r.i32();
  }
  const engineVersion = {
    major: r.u16(),
    minor: r.u16(),
    patch: r.u16(),
    changelist: r.u32(),
    branch: r.fstring(),
  };
  const customVersionFormat = r.i32();
  const customVersionsCount = r.i32();
  const customVersions = [];
  for (let i = 0; i < customVersionsCount; i++) {
    customVersions.push({ key: r.guid(), version: r.i32() });
  }
  const saveGameClassName = r.fstring();

  // This title's custom "GrimSave" plugin writes one extra byte after the
  // stock GVAS header (SaveGameClassName), ahead of the top-level property
  // list. Observed value is always 0 so far; likely an "is compressed" or
  // similar flag. We round-trip it verbatim without assuming its meaning.
  const extraFlagByte = r.u8();

  return {
    magic,
    saveGameFileVersion,
    packageFileVersionUE4,
    packageFileVersionUE5,
    engineVersion,
    customVersionFormat,
    customVersions,
    saveGameClassName,
    extraFlagByte,
  };
}

function writeHeader(w, h) {
  const magicBytes = new Uint8Array(h.magic.length);
  for (let i = 0; i < h.magic.length; i++) magicBytes[i] = h.magic.charCodeAt(i) & 0xff;
  w.bytes(magicBytes);
  w.i32(h.saveGameFileVersion);
  w.i32(h.packageFileVersionUE4);
  if (h.saveGameFileVersion >= 3) {
    w.i32(h.packageFileVersionUE5);
  }
  w.u16(h.engineVersion.major);
  w.u16(h.engineVersion.minor);
  w.u16(h.engineVersion.patch);
  w.u32(h.engineVersion.changelist);
  w.fstring(h.engineVersion.branch);
  w.i32(h.customVersionFormat);
  w.i32(h.customVersions.length);
  for (const cv of h.customVersions) {
    w.bytes(cv.key);
    w.i32(cv.version);
  }
  w.fstring(h.saveGameClassName);
  w.u8(h.extraFlagByte);
}

module.exports = { parseHeader, writeHeader };
