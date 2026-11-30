// Drop-in BIOS folder: one folder the user drops his own dumps into, in any layout. The app scans it
// (name/size/officially published hashes only, via main/lib/biosImport), copies each recognized file
// into the right system's BIOS folder under its correct name, and leaves ambiguous files for the
// BIOS page to ask about. Nothing is ever downloaded, bundled or linked.
'use strict';
const fs = require('fs');
const path = require('path');
const bc = require('../handlers/bios-center');
const pd = require('./portable-data');

// The drop-in folder lives next to the app (<install dir>\BIOS) when the install is portable and
// writable; otherwise it falls back to <userData>\BIOS-Inbox so the flow still works from Program Files.
function dropDir(o) {
  if (o.packaged && o.exeDir && pd.writable(o.exeDir)) return { dir: path.join(o.exeDir, 'BIOS'), portable: true };
  return { dir: path.join(o.userData, 'BIOS-Inbox'), portable: false };
}

function hasFiles(dir) {
  try { return fs.readdirSync(dir).some((n) => { try { return fs.statSync(path.join(dir, n)).isFile(); } catch { return false; } }); }
  catch { return false; }
}

// Scan the drop-in folder and copy every recognized file. Ambiguous files stay put for the BIOS page.
function autoImport(dir, dirFor, opts = {}) {
  const out = { ok: true, scanned: 0, imported: [], ambiguous: 0, unmatched: 0 };
  if (!dir || !hasFiles(dir)) return out;
  const res = bc.scan([dir], opts);
  const files = res.files || [];
  out.scanned = files.length;
  out.ambiguous = files.filter((f) => f.verdict === 'ambiguous').length;
  out.unmatched = files.filter((f) => f.verdict === 'unmatched').length;
  if (!files.some((f) => f.verdict === 'ok')) return out;
  const done = bc.applyImport(res, {}, dirFor, opts);
  out.imported = done.filter((f) => f.copied).map((f) => f.name);
  // Point each touched system at its BIOS folder so launches find the files.
  if (opts.patchSettings) {
    const touched = [...new Set(done.filter((f) => f.copied).map((f) => bc.REG2APP[f.system]).filter(Boolean))];
    for (const appSys of touched) opts.patchSettings({ systems: { [appSys]: { biosDir: dirFor(appSys) } } });
  }
  return out;
}

exports.dropDir = dropDir; exports.autoImport = autoImport; exports.hasFiles = hasFiles;
