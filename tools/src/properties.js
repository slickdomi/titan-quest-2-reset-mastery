'use strict';

// Generic tagged-property (de)serializer for this game's SaveGame archives.
//
// This is NOT stock Unreal GVAS: the "GrimSave" plugin used by this title
// reorders/extends the standard FPropertyTag layout. Empirically reverse
// engineered (byte-verified against real save files) as:
//
//   Name: FString
//   Type: FString                          (declared property type)
//   [type-specific "type declaration" fields, see below]
//   ArrayIndex: int32                      (NOTE: before Size, unlike stock UE)
//   Size: int32
//   HasGuidByte: 1 byte                    (bit0 = has-guid; other bits unused/unknown, preserved verbatim)
//   [if bit0 set] Guid: 16 bytes
//   Value: Size bytes
//
// A "type reference" (readTypeRef) is a (Number: int32, Name: FString) pair
// -- this engine's encoding of an FName component. A "type declaration"
// (readTypeDecl) is one type reference, PLUS -- if its name is
// "StructProperty" -- two more type-ref pairs for the struct's own
// name+package. How many type-ref pairs a tag carries depends on Type:
//   StructProperty : 2 pairs -> [StructName, StructPackage]
//   EnumProperty   : 3 pairs -> [EnumName, EnumPackage, UnderlyingPropType]
//   ByteProperty   : 2 pairs -> [EnumName, EnumPackage] (or "None" if plain byte)
//   ArrayProperty  : 1 type-decl -> [InnerType] (expands to 3 pairs if inner is StructProperty)
//   SetProperty    : 1 type-decl -> [InnerType]
//   MapProperty    : 2 type-decls -> [KeyType, ValueType]
//
// Arrays/Sets of StructProperty: each element is wrapped as
//   ElementSize: int32
//   ElementHasGuidByte: 1 byte
//   [if struct name is in POLYMORPHIC_CONTAINER_STRUCTS] Name: FString, Path: FString
//   PropertyList (terminated by "None")
// This wrapper lets an element be skipped even if its contents can't be
// parsed. "SaveGameData" is a polymorphic blob container (its Name/Path
// pair says which embedded save-object type follows) discovered empirically
// while locating this title's per-category save blobs (fog of war,
// mastery data, etc).
//
// Robustness strategy: after parsing any Struct/Array/Map/Set/Text value we
// verify our deep parse consumed exactly `Size` bytes (using the *known,
// independently-read* Size field as ground truth). Any mismatch --
// including an exception during parsing -- falls back to treating that
// property's value as an opaque raw byte blob captured verbatim, so
// round-tripping stays byte-perfect even for layouts we don't understand.
// Struct names known to be UE "intrinsic" core structs (Vector, Guid, ...)
// are always treated as opaque since they use fixed binary layouts rather
// than tagged property lists.

let DEBUG = false;
function setDebug(v) { DEBUG = v; }

const INTRINSIC_STRUCTS = new Set([
  'Vector', 'Vector2D', 'Vector3f', 'Vector3d', 'Vector4',
  'Rotator', 'Quat', 'Transform',
  'Guid', 'DateTime', 'Timespan',
  'Color', 'LinearColor',
  'IntPoint', 'IntVector', 'Int32Interval', 'FloatInterval',
  'Box', 'Box2D', 'Plane', 'Matrix',
  'FallbackStruct',
]);

const POLYMORPHIC_CONTAINER_STRUCTS = new Set([
  'SaveGameData',
]);

function readTypeRef(r) {
  const number = r.i32();
  const name = r.fstring();
  return { number, name };
}

function readTypeDecl(r) {
  const ref = readTypeRef(r);
  const decl = { ref, name: ref.name };
  if (ref.name === 'StructProperty') {
    decl.structName = readTypeRef(r);
    decl.structPackage = readTypeRef(r);
  }
  return decl;
}

function writeTypeRef(w, ref) {
  w.i32(ref.number);
  w.fstring(ref.name);
}

function writeTypeDecl(w, decl) {
  writeTypeRef(w, decl.ref);
  if (decl.ref.name === 'StructProperty') {
    writeTypeRef(w, decl.structName);
    writeTypeRef(w, decl.structPackage);
  }
}

function readPropertyList(r) {
  const props = [];
  for (;;) {
    const name = r.fstring();
    if (name === 'None' || name === '') {
      props.push({ __end: true, name: 'None' });
      break;
    }
    const type = r.fstring();
    const prop = readTag(r, name, type);
    props.push(prop);
  }
  return props;
}

function readTag(r, name, type) {
  const prop = { name, type };

  // ByteProperty is fully inline (like BoolProperty): one type-ref pair for
  // enumName, then the value directly -- NO ArrayIndex/Size/HasGuidByte at
  // all. Empirically discovered: a plain (non-enum) byte property showed
  // just [enumName.number=0][enumName.name=""(len=1, just a null)][1 raw
  // value byte] with zero bytes of tag epilogue before the next property.
  if (type === 'ByteProperty') {
    prop.enumName = readTypeRef(r);
    prop.size = 0;
    prop.valueStart = r.off;
    if (!prop.enumName.name || prop.enumName.name === 'None') {
      prop.value = r.u8();
    } else {
      prop.value = r.fstring();
    }
    prop.raw = null;
    return prop;
  }

  switch (type) {
    case 'StructProperty':
      prop.structName = readTypeRef(r);
      prop.structPackage = readTypeRef(r);
      break;
    case 'EnumProperty':
      prop.enumName = readTypeRef(r);
      prop.enumPackage = readTypeRef(r);
      prop.underlyingType = readTypeRef(r);
      break;
    case 'ArrayProperty':
      prop.innerDecl = readTypeDecl(r);
      break;
    case 'SetProperty':
      prop.innerDecl = readTypeDecl(r);
      break;
    case 'MapProperty':
      prop.keyDecl = readTypeDecl(r);
      prop.valueDecl = readTypeDecl(r);
      break;
    default:
      break;
  }

  prop.arrayIndex = r.i32();
  prop.size = r.i32();

  // BoolProperty has no separate inline value byte -- the Size field
  // itself IS the boolean value (0/1), then goes straight to HasGuidByte.
  // Empirically verified: no room for an extra byte between Size and the
  // next property's name.
  if (type === 'BoolProperty') {
    prop.boolValue = !!prop.size;
  }

  prop.hasGuidByte = r.u8();
  prop.hasGuid = (prop.hasGuidByte & 1) !== 0;
  if (prop.hasGuid) prop.propGuid = r.guid();

  prop.valueStart = r.off;
  prop.raw = null;
  prop.value = null;

  if (type === 'BoolProperty') {
    prop.value = prop.boolValue;
  } else {
    parseValue(r, prop);
  }

  return prop;
}

function parseValue(r, prop) {
  const { type, size } = prop;
  const valueEnd = prop.valueStart + size;

  try {
    switch (type) {
      case 'IntProperty': prop.value = r.i32(); break;
      case 'Int8Property': prop.value = r.i8(); break;
      case 'Int16Property': prop.value = r.i16(); break;
      case 'Int64Property': prop.value = r.i64(); break;
      case 'UInt32Property': prop.value = r.u32(); break;
      case 'UInt16Property': prop.value = r.u16(); break;
      case 'UInt64Property': prop.value = r.u64(); break;
      case 'FloatProperty': prop.value = r.f32(); break;
      case 'DoubleProperty': prop.value = r.f64(); break;
      case 'StrProperty': prop.value = r.fstring(); break;
      case 'NameProperty': prop.value = r.fstring(); break;
      case 'EnumProperty':
        prop.value = r.fstring();
        break;
      case 'TextProperty':
        prop.raw = r.bytes(size);
        break;
      case 'StructProperty':
        parseStructValue(r, prop, valueEnd);
        break;
      case 'ArrayProperty':
        parseArrayValue(r, prop, valueEnd);
        break;
      case 'SetProperty':
        parseSetValue(r, prop, valueEnd);
        break;
      case 'MapProperty':
        parseMapValue(r, prop, valueEnd);
        break;
      case 'ObjectProperty':
      case 'SoftObjectProperty':
      case 'SoftClassProperty':
      case 'InterfaceProperty':
        prop.raw = r.bytes(size);
        break;
      default:
        prop.raw = r.bytes(size);
        break;
    }
  } catch (e) {
    prop.parseError = String(e && e.stack || e);
  }

  if (r.off !== valueEnd) {
    if (DEBUG) {
      console.error(
        `MISMATCH ${prop.name} [${prop.type}] valueStart=${prop.valueStart} size=${size} ` +
        `expectedEnd=${valueEnd} gotOff=${r.off}` +
        (prop.parseError ? `\n  parseError: ${prop.parseError.split('\n')[0]}` : '')
      );
    }
    r.off = prop.valueStart;
    prop.raw = r.bytes(size);
    prop.value = null;
    prop.children = undefined;
    prop.elements = undefined;
    prop.entries = undefined;
    prop.opaque = true;
    r.off = valueEnd;
  }
}

function parseStructValue(r, prop, valueEnd) {
  const structName = prop.structName && prop.structName.name;
  if (INTRINSIC_STRUCTS.has(structName)) {
    prop.raw = r.bytes(prop.size);
    return;
  }
  if (structName === 'GameplayTagContainer') {
    const count = r.i32();
    const tags = [];
    for (let i = 0; i < count; i++) tags.push(r.fstring());
    prop.gameplayTags = tags;
    return;
  }
  if (structName === 'TQ2MasteryDescriptionPtr') {
    // A soft-pointer-like reference to a mastery Data Asset: asset path,
    // short name, and a trailing int32 (always observed as 0).
    prop.masteryDescPath = r.fstring();
    prop.masteryDescName = r.fstring();
    prop.masteryDescTrailer = r.i32();
    return;
  }
  prop.children = readPropertyList(r);
}

function readStructElement(r, structName) {
  const el = {};
  el.raw = null;
  el.trailingPadding = null;

  if (!POLYMORPHIC_CONTAINER_STRUCTS.has(structName)) {
    // Plain (non-polymorphic) struct array elements are just bare,
    // back-to-back property lists -- no per-element size/guid wrapper.
    // We have no independent size to bound this element, so a parse
    // failure here can't be locally recovered; it propagates up and the
    // enclosing ArrayProperty's own Size will catch it and fall back to
    // opaque for the whole array.
    el.children = readPropertyList(r);
    return el;
  }

  // Polymorphic containers (e.g. "SaveGameData") carry a Name/Path pair
  // identifying the embedded save-object type, then a self-describing
  // size wrapper so the entry can be skipped even if unparseable.
  el.polyName = r.fstring();
  el.polyPath = r.fstring();
  el.elementSize = r.i32();
  // Unlike the outer property tag's Size (measured after HasGuid/Guid),
  // elementSize here is measured from right after itself -- it INCLUDES
  // the hasGuidByte (and guid, if present). Empirically verified against
  // real save bytes.
  const elementSizeFieldEnd = r.off;
  const elementValueEnd = elementSizeFieldEnd + el.elementSize;
  el.hasGuidByte = r.u8();
  el.hasGuid = (el.hasGuidByte & 1) !== 0;
  if (el.hasGuid) el.propGuid = r.guid();
  const elementValueStart = r.off;
  try {
    el.children = readPropertyList(r);
  } catch (e) {
    el.parseError = String(e && e.stack || e);
  }
  if (r.off !== elementValueEnd) {
    if (DEBUG) {
      console.error(
        `ELEMENT MISMATCH struct=${structName} valueStart=${elementValueStart} size=${el.elementSize} ` +
        `expectedEnd=${elementValueEnd} gotOff=${r.off}` +
        (el.parseError ? `\n  parseError: ${el.parseError.split('\n')[0]}` : '')
      );
    }
    if (!el.parseError && el.children && r.off >= elementValueStart && r.off <= elementValueEnd) {
      // Children parsed cleanly but left a small gap before the element's
      // declared end (observed: reserved/padding bytes). Preserve verbatim
      // rather than discarding the successfully-parsed structure.
      el.trailingPadding = r.bytes(elementValueEnd - r.off);
    } else {
      r.off = elementValueStart;
      el.raw = r.bytes(elementValueEnd - elementValueStart);
      el.children = undefined;
      el.opaque = true;
      r.off = elementValueEnd;
    }
  }
  el.elementValueStart = elementValueStart;
  return el;
}

function parseArrayValue(r, prop, valueEnd) {
  const count = r.i32();
  prop.count = count;
  if (prop.innerDecl.name === 'StructProperty') {
    const structName = prop.innerDecl.structName && prop.innerDecl.structName.name;
    if (INTRINSIC_STRUCTS.has(structName)) {
      throw new Error('array-of-intrinsic-struct not supported: ' + structName);
    }
    prop.elements = [];
    for (let i = 0; i < count; i++) {
      prop.elements.push(readStructElement(r, structName));
    }
  } else {
    prop.elements = [];
    for (let i = 0; i < count; i++) {
      prop.elements.push(readPrimitiveValue(r, prop.innerDecl.name));
    }
  }
}

function parseSetValue(r, prop, valueEnd) {
  const numToRemove = r.i32();
  const count = r.i32();
  prop.numToRemove = numToRemove;
  prop.count = count;
  if (prop.innerDecl.name === 'StructProperty') {
    const structName = prop.innerDecl.structName && prop.innerDecl.structName.name;
    if (INTRINSIC_STRUCTS.has(structName)) {
      throw new Error('set-of-intrinsic-struct not supported: ' + structName);
    }
    prop.elements = [];
    for (let i = 0; i < count; i++) {
      prop.elements.push(readStructElement(r, structName));
    }
  } else {
    prop.elements = [];
    for (let i = 0; i < count; i++) {
      prop.elements.push(readPrimitiveValue(r, prop.innerDecl.name));
    }
  }
}

function parseMapValue(r, prop, valueEnd) {
  const numToRemove = r.i32();
  const count = r.i32();
  prop.numToRemove = numToRemove;
  prop.count = count;
  prop.entries = [];
  for (let i = 0; i < count; i++) {
    const key = readMapEntryValue(r, prop.keyDecl);
    const value = readMapEntryValue(r, prop.valueDecl);
    prop.entries.push({ key, value });
  }
}

function readMapEntryValue(r, decl) {
  if (decl.name === 'StructProperty') {
    const structName = decl.structName && decl.structName.name;
    if (INTRINSIC_STRUCTS.has(structName)) {
      throw new Error('map-of-intrinsic-struct not supported: ' + structName);
    }
    return readStructElement(r, structName);
  }
  return readPrimitiveValue(r, decl.name);
}

function readPrimitiveValue(r, typeName) {
  switch (typeName) {
    case 'IntProperty': return r.i32();
    case 'Int8Property': return r.i8();
    case 'Int16Property': return r.i16();
    case 'Int64Property': return r.i64();
    case 'UInt32Property': return r.u32();
    case 'UInt16Property': return r.u16();
    case 'UInt64Property': return r.u64();
    case 'FloatProperty': return r.f32();
    case 'DoubleProperty': return r.f64();
    case 'BoolProperty': return !!r.u8();
    case 'StrProperty': return r.fstring();
    case 'NameProperty': return r.fstring();
    case 'ByteProperty': return r.u8();
    case 'EnumProperty': return r.fstring();
    case 'ObjectProperty': return r.fstring();
    case 'SoftObjectProperty': return r.fstring();
    default:
      throw new Error('unsupported primitive type: ' + typeName);
  }
}

module.exports = {
  readPropertyList, readTag, readTypeRef, readTypeDecl, writeTypeRef, writeTypeDecl,
  readStructElement, setDebug,
  INTRINSIC_STRUCTS, POLYMORPHIC_CONTAINER_STRUCTS,
};
