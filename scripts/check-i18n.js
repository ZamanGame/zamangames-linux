// CI lint: every I18N key must exist in both the ar and the en block of each renderer file.
// GH.t(k) has no fallback, so a missing key renders as literal "undefined" in the UI.
// Extraction is a small tokenizer (strings, template literals, comments, nested braces) -
// regexes false-positive on files like detail.js. Exits 1 and prints the divergent keys.
'use strict';
const fs = require('fs'), path = require('path');
const srcDir = path.join(__dirname, '..', 'src');

// Split source into the bodies of Object.assign(I18N.ar, { ... }) / (I18N.en, { ... }).
function blocks(src) {
  const out = {};
  for (const lang of ['ar', 'en']) {
    const marker = 'Object.assign(I18N.' + lang;
    let from = 0, bodies = [];
    for (;;) {
      const i = src.indexOf(marker, from); if (i < 0) break;
      const open = src.indexOf('{', i); if (open < 0) break;
      let depth = 0, j = open;
      for (; j < src.length; j++) {
        const c = src[j], p = src[j - 1];
        if (c === '`' && p !== '\\') { j = skipTemplate(src, j); continue; }
        if ((c === '"' || c === "'") && p !== '\\') { j = skipString(src, j); continue; }
        if (c === '/' && src[j + 1] === '/') { j = src.indexOf('\n', j); if (j < 0) j = src.length; continue; }
        if (c === '/' && src[j + 1] === '*') { const e = src.indexOf('*/', j); j = e < 0 ? src.length : e + 1; continue; }
        if (c === '{') depth++;
        else if (c === '}') { depth--; if (!depth) break; }
      }
      bodies.push(src.slice(open + 1, j)); from = j;
    }
    out[lang] = bodies.join('\n');
  }
  return out;
}
function skipString(src, i) { const q = src[i]; for (i++; i < src.length; i++) { if (src[i] === '\\') i++; else if (src[i] === q) break; } return i; }
function skipTemplate(src, i) {
  for (i++; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') { i++; continue; }
    if (c === '`') break;
    if (c === '$' && src[i + 1] === '{') { // nested expression: skip to its matching brace
      let depth = 1; i += 2;
      for (; i < src.length && depth; i++) {
        const d = src[i];
        if (d === '`') { i = skipTemplate(src, i); continue; }
        if (d === '"' || d === "'") { i = skipString(src, i); continue; }
        if (d === '{') depth++; else if (d === '}') depth--;
      }
      i--;
    }
  }
  return i;
}
function keysOf(body) {
  // Top-level `key:` entries only (depth 0, outside strings/templates).
  const keys = new Set(); let depth = 0, i = 0;
  while (i < body.length) {
    const c = body[i];
    if (c === '`') { i = skipTemplate(body, i); i++; continue; }
    if (c === '"' || c === "'") { i = skipString(body, i); i++; continue; }
    if (c === '/' && body[i + 1] === '/') { const e = body.indexOf('\n', i); i = e < 0 ? body.length : e; continue; }
    if (c === '/' && body[i + 1] === '*') { const e = body.indexOf('*/', i); i = e < 0 ? body.length : e + 2; continue; }
    if (c === '{' || c === '[' || c === '(') depth++;
    else if (c === '}' || c === ']' || c === ')') depth--;
    else if (!depth) {
      const m = /^[ \t]*([A-Za-z_]\w*)[ \t]*:/.exec(body.slice(i));
      if (m && !/^(true|false|null|undefined|new|return)$/.test(m[1])) { keys.add(m[1]); i += m[0].length; continue; }
    }
    i++;
  }
  return keys;
}

const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.js$/.test(e.name) && e.name !== 'app.bundle.js') files.push(p); } })(srcDir);
let bad = 0;
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  if (!src.includes('Object.assign(I18N.')) continue;
  const b = blocks(src), ar = keysOf(b.ar), en = keysOf(b.en);
  const onlyAr = [...ar].filter(k => !en.has(k)), onlyEn = [...en].filter(k => !ar.has(k));
  if (onlyAr.length || onlyEn.length) {
    bad = 1;
    console.log(path.relative(srcDir, f) + ':');
    if (onlyAr.length) console.log('  ar-only: ' + onlyAr.join(', '));
    if (onlyEn.length) console.log('  en-only: ' + onlyEn.join(', '));
  }
}
if (bad) { console.log('\ni18n parity: FAILED'); process.exit(1); }
console.log('i18n parity: OK (' + files.length + ' files scanned)');
