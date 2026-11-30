// Portable data: when the app is packaged and its own folder is writable, ALL app data
// (settings, library, covers, caches, logs, Chromium profile) lives in <install dir>\Data and
// nothing is written to %APPDATA%. When the folder is locked (e.g. Program Files), we keep the
// classic AppData location and tell the user why. Pure logic here is unit-tested; main.js wires it.
'use strict';
const fs = require('fs');
const path = require('path');

function writable(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, '.zg-wtest-' + process.pid);
    fs.writeFileSync(f, '');
    fs.unlinkSync(f);
    return true;
  } catch { return false; }
}

// Move oldDir's contents into newDir. Per-entry rename (instant on the same volume, the usual
// C: -> C: case); a cross-drive entry is copied then removed. Returns what happened.
function migrate(oldDir, newDir) {
  const out = { moved: [], failed: [] };
  if (!oldDir || !newDir || oldDir === newDir || !fs.existsSync(oldDir)) return out;
  fs.mkdirSync(newDir, { recursive: true });
  for (const name of fs.readdirSync(oldDir)) {
    const from = path.join(oldDir, name); const to = path.join(newDir, name);
    if (fs.existsSync(to)) continue; // never clobber existing portable data
    try {
      fs.renameSync(from, to);
      out.moved.push(name);
    } catch {
      try { fs.cpSync(from, to, { recursive: true }); fs.rmSync(from, { recursive: true, force: true }); out.moved.push(name); }
      catch { out.failed.push(name); }
    }
  }
  return out;
}

/**
 * choose({ packaged, exeDir, appDataDir, dataDirName }) -> decision for app.setPath('userData').
 * { userData, portable, blocked, migrateFrom } — migrateFrom is the AppData dir to pull in when it
 * already holds data and the portable dir is fresh.
 */
function choose(o) {
  const roaming = path.join(o.appDataDir, o.dataDirName);
  if (!o.packaged || !o.exeDir) return { userData: roaming, portable: false, blocked: false, migrateFrom: null };
  const target = path.join(o.exeDir, 'Data');
  if (!writable(o.exeDir)) return { userData: roaming, portable: false, blocked: true, migrateFrom: null };
  const fresh = !fs.existsSync(path.join(target, 'data.json'));
  return { userData: target, portable: true, blocked: false, migrateFrom: fresh ? roaming : null };
}

exports.writable = writable; exports.migrate = migrate; exports.choose = choose;
