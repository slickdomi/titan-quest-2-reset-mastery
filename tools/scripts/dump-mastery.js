'use strict';
const fs = require('fs');
const { parseSave } = require('../src/save');

const file = process.argv[2];
const buf = fs.readFileSync(file);
const save = parseSave(buf);

const top = save.properties.find(p => p.name === 'm_SerializedSaveGameData');
const dataArray = top.children.find(p => p.name === 'DataArray');
const masteryEl = dataArray.elements.find(e => e.polyName === 'Mastery');

function summarize(props, depth) {
  const pad = '  '.repeat(depth);
  for (const p of props) {
    if (p.__end) continue;
    let extra = '';
    if (p.type === 'IntProperty' || p.type === 'FloatProperty' || p.type === 'BoolProperty' || p.type === 'StrProperty' || p.type === 'NameProperty') {
      extra = ` = ${JSON.stringify(p.value)}`;
    } else if (p.type === 'ByteProperty') {
      extra = ` = ${JSON.stringify(p.value)} (enum=${p.enumName.name})`;
    } else if (p.type === 'EnumProperty') {
      extra = ` = ${JSON.stringify(p.value)}`;
    } else if (p.type === 'ArrayProperty') {
      extra = ` count=${p.count}${p.opaque ? ' OPAQUE' : ''}`;
    } else if (p.type === 'StructProperty') {
      if (p.masteryDescPath !== undefined) extra = ` path=${p.masteryDescPath} name=${p.masteryDescName}`;
      else if (p.gameplayTags) extra = ` tags=${JSON.stringify(p.gameplayTags)}`;
      else if (p.opaque) extra = ' OPAQUE';
    }
    console.log(`${pad}${p.name} [${p.type}]${extra}`);
    if (p.type === 'StructProperty' && p.children) summarize(p.children, depth + 1);
    if (p.type === 'ArrayProperty' && p.elements && p.innerDecl.name === 'StructProperty') {
      p.elements.forEach((el, i) => {
        console.log(`${pad}  [${i}]${el.polyName ? ' poly=' + el.polyName : ''}`);
        if (el.children) summarize(el.children, depth + 2);
      });
    }
  }
}

console.log('=== Mastery element children ===');
summarize(masteryEl.children, 0);
