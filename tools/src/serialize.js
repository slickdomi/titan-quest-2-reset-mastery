'use strict';

const { writeTypeRef, writeTypeDecl, POLYMORPHIC_CONTAINER_STRUCTS } = require('./properties');

function writePropertyList(w, props) {
  for (const prop of props) {
    if (prop.__end) {
      w.fstring('None');
      continue;
    }
    writeTag(w, prop);
  }
}

function writeTag(w, prop) {
  w.fstring(prop.name);
  w.fstring(prop.type);

  // ByteProperty is fully inline: one type-ref pair then the value
  // directly, no ArrayIndex/Size/HasGuidByte. See readTag for details.
  if (prop.type === 'ByteProperty') {
    writeTypeRef(w, prop.enumName);
    if (!prop.enumName.name || prop.enumName.name === 'None') {
      w.u8(prop.value);
    } else {
      w.fstring(prop.value);
    }
    return;
  }

  switch (prop.type) {
    case 'StructProperty':
      writeTypeRef(w, prop.structName);
      writeTypeRef(w, prop.structPackage);
      break;
    case 'EnumProperty':
      writeTypeRef(w, prop.enumName);
      writeTypeRef(w, prop.enumPackage);
      writeTypeRef(w, prop.underlyingType);
      break;
    case 'ArrayProperty':
    case 'SetProperty':
      writeTypeDecl(w, prop.innerDecl);
      break;
    case 'MapProperty':
      writeTypeDecl(w, prop.keyDecl);
      writeTypeDecl(w, prop.valueDecl);
      break;
    default:
      break;
  }

  w.i32(prop.arrayIndex);

  if (prop.type === 'BoolProperty') {
    // The Size field itself is the boolean value; no separate value byte.
    w.i32(prop.value ? 1 : 0);
    w.u8(prop.hasGuidByte);
    if (prop.hasGuid) w.guid(prop.propGuid);
    return;
  }

  // Size is recomputed from the actual re-serialized value bytes, since we
  // may have modified nested content. Reserve the slot and patch it after.
  const sizeChunkIndex = w.chunks.length;
  w.i32(0); // placeholder

  w.u8(prop.hasGuidByte);
  if (prop.hasGuid) w.guid(prop.propGuid);

  const lenBefore = w.length;
  writeValue(w, prop);
  const size = w.length - lenBefore;
  patchSize(w, sizeChunkIndex, size);
}

function patchSize(w, chunkIndex, size) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setInt32(0, size, true);
  w.chunks[chunkIndex] = b;
}

function writeStructElement(w, el, structName) {
  if (!POLYMORPHIC_CONTAINER_STRUCTS.has(structName)) {
    writePropertyList(w, el.children);
    return;
  }

  w.fstring(el.polyName);
  w.fstring(el.polyPath);
  const sizeChunkIndex = w.chunks.length;
  w.i32(0); // placeholder
  // elementSize is measured from right after itself, so it INCLUDES the
  // hasGuidByte/guid below (matches readStructElement's empirical finding).
  const lenBefore = w.length;
  w.u8(el.hasGuidByte);
  if (el.hasGuid) w.guid(el.propGuid);

  if (el.raw !== null && el.raw !== undefined) {
    w.bytes(el.raw);
  } else {
    writePropertyList(w, el.children);
    if (el.trailingPadding !== null && el.trailingPadding !== undefined) {
      w.bytes(el.trailingPadding);
    }
  }
  const size = w.length - lenBefore;
  patchSize(w, sizeChunkIndex, size);
}

function writeValue(w, prop) {
  if (prop.raw !== null && prop.raw !== undefined) {
    w.bytes(prop.raw);
    return;
  }
  switch (prop.type) {
    case 'IntProperty': w.i32(prop.value); break;
    case 'Int8Property': w.i8(prop.value); break;
    case 'Int16Property': w.i16(prop.value); break;
    case 'Int64Property': w.i64(prop.value); break;
    case 'UInt32Property': w.u32(prop.value); break;
    case 'UInt16Property': w.u16(prop.value); break;
    case 'UInt64Property': w.u64(prop.value); break;
    case 'FloatProperty': w.f32(prop.value); break;
    case 'DoubleProperty': w.f64(prop.value); break;
    case 'StrProperty': w.fstring(prop.value); break;
    case 'NameProperty': w.fstring(prop.value); break;
    case 'ByteProperty':
      if (!prop.enumName || prop.enumName.name === 'None' || prop.enumName.name === '') w.u8(prop.value);
      else w.fstring(prop.value);
      break;
    case 'EnumProperty':
      w.fstring(prop.value);
      break;
    case 'TextProperty':
      w.bytes(prop.raw);
      break;
    case 'StructProperty':
      if (prop.gameplayTags) {
        w.i32(prop.gameplayTags.length);
        for (const tag of prop.gameplayTags) w.fstring(tag);
      } else if (prop.masteryDescPath !== undefined) {
        w.fstring(prop.masteryDescPath);
        w.fstring(prop.masteryDescName);
        w.i32(prop.masteryDescTrailer);
      } else {
        writePropertyList(w, prop.children);
      }
      break;
    case 'ArrayProperty':
      writeArrayValue(w, prop);
      break;
    case 'SetProperty':
      writeSetValue(w, prop);
      break;
    case 'MapProperty':
      writeMapValue(w, prop);
      break;
    default:
      w.bytes(prop.raw);
      break;
  }
}

function writeArrayValue(w, prop) {
  w.i32(prop.count);
  if (prop.innerDecl.name === 'StructProperty') {
    const structName = prop.innerDecl.structName && prop.innerDecl.structName.name;
    for (const el of prop.elements) {
      writeStructElement(w, el, structName);
    }
  } else {
    for (const el of prop.elements) {
      writePrimitiveValue(w, prop.innerDecl.name, el);
    }
  }
}

function writeSetValue(w, prop) {
  w.i32(prop.numToRemove);
  w.i32(prop.count);
  if (prop.innerDecl.name === 'StructProperty') {
    const structName = prop.innerDecl.structName && prop.innerDecl.structName.name;
    for (const el of prop.elements) {
      writeStructElement(w, el, structName);
    }
  } else {
    for (const el of prop.elements) {
      writePrimitiveValue(w, prop.innerDecl.name, el);
    }
  }
}

function writeMapValue(w, prop) {
  w.i32(prop.numToRemove);
  w.i32(prop.count);
  for (const e of prop.entries) {
    writeMapEntryValue(w, prop.keyDecl, e.key);
    writeMapEntryValue(w, prop.valueDecl, e.value);
  }
}

function writeMapEntryValue(w, decl, value) {
  if (decl.name === 'StructProperty') {
    const structName = decl.structName && decl.structName.name;
    writeStructElement(w, value, structName);
  } else {
    writePrimitiveValue(w, decl.name, value);
  }
}

function writePrimitiveValue(w, typeName, value) {
  switch (typeName) {
    case 'IntProperty': w.i32(value); return;
    case 'Int8Property': w.i8(value); return;
    case 'Int16Property': w.i16(value); return;
    case 'Int64Property': w.i64(value); return;
    case 'UInt32Property': w.u32(value); return;
    case 'UInt16Property': w.u16(value); return;
    case 'UInt64Property': w.u64(value); return;
    case 'FloatProperty': w.f32(value); return;
    case 'DoubleProperty': w.f64(value); return;
    case 'BoolProperty': w.u8(value ? 1 : 0); return;
    case 'StrProperty': w.fstring(value); return;
    case 'NameProperty': w.fstring(value); return;
    case 'ByteProperty': w.u8(value); return;
    case 'EnumProperty': w.fstring(value); return;
    case 'ObjectProperty': w.fstring(value); return;
    case 'SoftObjectProperty': w.fstring(value); return;
    default:
      throw new Error('unsupported primitive type on write: ' + typeName);
  }
}

module.exports = { writePropertyList, writeTag };
