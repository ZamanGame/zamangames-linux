// App log: plain text, one event per line, local date and time:
//   2026-11-28 16:30:12 [launch] failed id=ps1 reason=...
// Two files in <userData>/logs (app.log and app.log.old), 5 MB in total at most.
// Privacy: the user name inside paths is replaced, keys that would carry file or game names are
// dropped, and settings are logged by key name only. Never throws; logging must never break the app.
const fs = require('fs');
const os = require('os');
const path = require('path');

let file = null;
let dirPath = null;
const TOTAL_MAX = 5 * 1024 * 1024;
const MAX_BYTES = TOTAL_MAX / 2; // rotate at this size; old + current never exceed the total
const DROP_KEYS = new Set(['path', 'file', 'name', 'title', 'exe', 'rom', 'dir', 'folder']);
const pad2 = (n) => String(n).padStart(2, '0');

function stamp(d) {
  d = d || new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function userNames() {
  const out = new Set();
  try { const u = os.userInfo().username; if (u && u.length > 2) out.add(u); } catch { /* none */ }
  try { const h = path.basename(os.homedir()); if (h && h.length > 2) out.add(h); } catch { /* none */ }
  return [...out];
}

function clean(v, max) {
  let s = typeof v === 'string' ? v : (() => { try { return JSON.stringify(v); } catch { return String(v); } })();
  s = String(s == null ? '' : s).replace(/[\r\n]+/g, ' ');
  for (const u of userNames()) s = s.split(u).join('USER');
  return s.slice(0, max || 300);
}

function init(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    dirPath = dir;
    file = path.join(dir, 'app.log');
    rotateIfNeeded();
  } catch { file = null; }
  return file;
}

function rotateIfNeeded() {
  try {
    if (fs.statSync(file).size > MAX_BYTES) {
      try { fs.rmSync(path.join(dirPath, 'app.log.old'), { force: true }); } catch { /* none */ }
      fs.renameSync(file, path.join(dirPath, 'app.log.old'));
    }
  } catch { /* no file yet */ }
}

let sinceCheck = 0;
function log(event, data) {
  if (!file || typeof event !== 'string' || !event) return;
  let line;
  try {
    const dot = event.indexOf('.');
    const cat = dot > 0 ? event.slice(0, dot) : event;
    const what = dot > 0 ? event.slice(dot + 1) : '';
    const parts = [];
    if (data && typeof data === 'object') {
      for (const [k, v] of Object.entries(data)) {
        if (DROP_KEYS.has(k) || v === undefined || v === null || v === '') continue;
        parts.push(`${k}=${clean(v, 300)}`);
      }
    }
    line = `${stamp()} [${clean(cat, 30)}]${what ? ' ' + clean(what, 60) : ''}${parts.length ? ' ' + parts.join(' ') : ''}\n`;
  } catch { return; }
  if (line.length > 1500) line = line.slice(0, 1500) + '\n';
  try {
    fs.appendFileSync(file, line);
    if (++sinceCheck >= 200) { sinceCheck = 0; rotateIfNeeded(); }
  } catch { /* disk full or locked: never break the app */ }
}

const logErr = (event, e) => log(event, { err: String((e && (e.stack || e.message)) || e).slice(0, 500) });

function readAll() {
  let out = '';
  if (!dirPath) return out;
  for (const n of ['app.log.old', 'app.log']) { try { out += fs.readFileSync(path.join(dirPath, n), 'utf8'); } catch { /* missing */ } }
  return out;
}

function tail(n) {
  const lines = readAll().split('\n').filter(Boolean);
  return lines.slice(-Math.max(1, Math.min(2000, n || 200))).join('\n');
}

function sizeBytes() {
  let t = 0;
  for (const n of ['app.log.old', 'app.log']) { try { t += fs.statSync(path.join(dirPath, n)).size; } catch { /* missing */ } }
  return t;
}

// Delete the older file (and empty the current one only when all is true).
function clearOld(all) {
  if (!dirPath) return false;
  try { fs.rmSync(path.join(dirPath, 'app.log.old'), { force: true }); } catch { /* none */ }
  if (all) { try { fs.writeFileSync(file, ''); } catch { /* none */ } }
  return true;
}

// One text file to send: device and version header plus the whole log.
function bundleText(info) {
  const head = [
    'Zaman Games log',
    `created: ${stamp()}`,
    ...Object.entries(info || {}).map(([k, v]) => `${k}: ${clean(v, 200)}`),
    '----',
  ].join('\n');
  return head + '\n' + readAll().split('\n').filter(Boolean).join('\n') + '\n';
}

module.exports = { init, log, logErr, file: () => file, dir: () => dirPath, readAll, tail, sizeBytes, clearOld, bundleText, stamp, TOTAL_MAX };
