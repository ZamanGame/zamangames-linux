#!/usr/bin/env node
// scripts/px2rem.js — QA helper: convert hardcoded px lengths to rem so the UI scale
// (html font-size = --ds-root x --ds-ui-scale) reaches every size.
//
// Policy (matches qa/check.js scanSources):
//   - convert every Npx / N.Npx length to rem (N / 16, up to 4 decimals, trimmed)
//   - skip 0px and 1px (hairlines) and lines that contain a @media condition
//   - skip the root-size definitions themselves (--ds-root: ...px)
//   - font-size values snap to the nearest step of the type scale
//     (.75/.8125/.875/1/1.25/1.5/2 rem) so computed sizes stay on-scale (check c2)
//   - in .js/.html only style="..." attribute contents and style.cssText='...' are touched
//
// Usage: node scripts/px2rem.js [--write] <file...>
// Without --write it prints the planned changes (file:line old -> new) and exits 0.
'use strict';
const fs = require('fs');

const SCALE = [0.75, 0.8125, 0.875, 1, 1.25, 1.5, 2];
const SKIP = new Set([0, 1]); // hairlines / zero

const toRem = (px) => {
  const v = px / 16;
  return String(Number(v.toFixed(4))) + 'rem';
};
const snapFont = (px) => {
  const v = px / 16;
  let best = SCALE[0];
  for (const s of SCALE) if (Math.abs(s - v) <= Math.abs(best - v)) best = s; // ties round up
  return String(best) + 'rem';
};

function convertText(text, isFontSize) {
  return text.replace(/(-?\d*\.?\d+)px\b/g, (m, raw) => {
    const v = parseFloat(raw);
    if (SKIP.has(Math.abs(v))) return m;
    return isFontSize ? snapFont(v) : toRem(v);
  });
}

function convertLine(line) {
  if (/@media/.test(line)) return null; // breakpoints stay px
  if (/--ds-root\s*:/.test(line)) return null; // the scale base itself
  let out = line;
  // font-size gets the scale snap; property name may sit earlier on the same line
  if (/font-size\s*:/.test(out)) {
    out = out.replace(/(font-size\s*:[^;}]*?)(-?\d*\.?\d+)px\b/g, (m, pre, raw) => {
      const v = parseFloat(raw);
      if (SKIP.has(Math.abs(v))) return m;
      return pre + snapFont(v);
    });
    out = out.replace(/(-?\d*\.?\d+)px\b/g, (m, raw) => {
      const v = parseFloat(raw);
      if (SKIP.has(Math.abs(v))) return m;
      return toRem(v);
    });
    return out === line ? null : out;
  }
  const next = convertText(out, false);
  return next === line ? null : next;
}

function processCss(src) {
  const lines = src.split('\n');
  const changes = [];
  let inComment = false;
  const out = lines.map((line, i) => {
    // crude block-comment tracking so we never rewrite inside comments
    let cleaned = '';
    for (let k = 0; k < line.length; k++) {
      if (inComment) { if (line[k] === '*' && line[k + 1] === '/') { inComment = false; k++; } continue; }
      if (line[k] === '/' && line[k + 1] === '*') { inComment = true; k++; continue; }
      cleaned += line[k];
    }
    if (!cleaned.trim()) return line;
    const converted = convertLine(line);
    if (converted !== null) changes.push({ line: i + 1, old: line.trim(), next: converted.trim() });
    return converted === null ? line : converted;
  });
  return { out: out.join('\n'), changes };
}

function processJs(src) {
  // only inside style="..." / style='...' attributes and style.cssText assignments
  const changes = [];
  const re = /(style(?:=|\.cssText\s*=\s*)(["']))([^]*?)\2/g;
  const out = src.replace(re, (m, open, _q, body, offset) => {
    const next = convertText(body, false);
    if (next !== body) {
      const line = src.slice(0, offset).split('\n').length;
      changes.push({ line, old: body.trim(), next: next.trim() });
    }
    return open + next + _q;
  });
  return { out, changes };
}

const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const write = process.argv.includes('--write');
let total = 0;
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  const { out, changes } = /\.css$/.test(f) ? processCss(src) : processJs(src);
  total += changes.length;
  for (const c of changes) console.log(`${f}:${c.line}: ${c.old}  ->  ${c.next}`);
  if (write && changes.length) fs.writeFileSync(f, out);
}
console.log(`px2rem: ${total} change(s)${write ? ' written' : ' (dry run)'}`);
