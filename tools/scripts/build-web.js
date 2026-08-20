'use strict';
const fs = require('fs');
const path = require('path');

const webDir = path.join(__dirname, '..', '..', 'web');
const template = fs.readFileSync(path.join(webDir, 'template.html'), 'utf8');
const bundle = fs.readFileSync(path.join(__dirname, '..', 'out', 'bundle.js'), 'utf8');
const app = fs.readFileSync(path.join(webDir, 'app.js'), 'utf8');

const html = template
  .replace('__BUNDLE__', () => bundle)
  .replace('__APP__', () => app);

const outPath = path.join(webDir, 'index.html');
fs.writeFileSync(outPath, html);
console.log('wrote', outPath, html.length, 'bytes');
