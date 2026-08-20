'use strict';

const { Reader } = require('./reader');
const { Writer } = require('./writer');
const { parseHeader, writeHeader } = require('./header');
const { readPropertyList } = require('./properties');
const { writePropertyList } = require('./serialize');

function parseSave(buf) {
  const r = new Reader(buf);
  const header = parseHeader(r);
  const properties = readPropertyList(r);
  const trailing = r.bytes(r.remaining());
  return { header, properties, trailing };
}

function serializeSave(save) {
  const w = new Writer();
  writeHeader(w, save.header);
  writePropertyList(w, save.properties);
  w.bytes(save.trailing);
  return w.toBuffer();
}

module.exports = { parseSave, serializeSave };
