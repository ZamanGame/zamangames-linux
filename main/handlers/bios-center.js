// BIOS center: one folder in, every system covered. The user points at the folder where he keeps
// the BIOS/keys files he dumped from his own consoles. The app recognizes each file by name, size
// and officially published hashes only (main/lib/biosImport), says which system it belongs to,
// copies each good file into that system's BIOS folder under the correct name, and keeps a
// per-system status board. It never downloads, hosts or links BIOS/firmware/keys.
// Channels:
//   zg:bios-board                    -> per-system status rows
//   zg:bios-scan [paths]             -> recognize the files in a folder (picker when paths omitted)
//   zg:bios-folder-import (paths, assignments) -> copy recognized files; assignments resolve ambiguous picks
'use strict';
const fs = require('fs');
const path = require('path');
const bi = require('../lib/biosImport');
const { SYSTEMS } = require('../../src/systems');

// registry system id -> app system id (src/systems.js)
const REG2APP = { ps1: 'ps1', ps2: 'ps2', ps3: 'ps3', psp: 'psp', 'sega-genesis': 'genesis', atari2600: 'atari', switch: 'switch' };
const APP2REG = Object.fromEntries(Object.entries(REG2APP).map(([r, a]) => [a, r]));
const HASH_ALGOS = ['md5', 'sha1', 'sha256'];
// Never hash huge files (a PS3 firmware PUP is ~200 MB and is recognized by name only).
const MAX_HASH_BYTES = 32 * 1024 * 1024;

function collect(paths) {
  const out = []; const seen = new Set();
  for (const p of Array.isArray(paths) ? paths : []) {
    if (typeof p !== 'string' || !p || p.length > 1000 || p.includes('\0')) continue;
    const abs = path.resolve(p);
    let st; try { st = fs.statSync(abs); } catch { continue; }
    if (st.isDirectory()) {
      for (const c of fs.readdirSync(abs)) {
        const f = path.join(abs, c);
        try { if (fs.statSync(f).isFile() && !seen.has(f)) { seen.add(f); out.push(f); } } catch { /* unreadable, skip */ }
      }
    } else if (st.isFile() && !seen.has(abs)) { seen.add(abs); out.push(abs); }
  }
  out.sort();
  return out;
}

function entryHashes(e) { return HASH_ALGOS.filter((a) => e[a] != null); }

// Content match across every hash-bearing registry entry, regardless of file name.
function contentMatch(reg, digests) {
  return reg.entries.find((e) => {
    const algos = entryHashes(e);
    return algos.length > 0 && algos.every((a) => digests[a].toLowerCase() === String(e[a]).toLowerCase());
  }) || null;
}

function missingBySystem(reg, satisfied) {
  const missing = {};
  const add = (sys, name) => { (missing[sys] = missing[sys] || []).push(name); };
  for (const e of reg.entries) {
    if (e.required && !e.requiredGroup && !satisfied.has(e.id)) add(e.system, e.fileName || e.example || e.namePattern);
  }
  const groups = new Map();
  for (const e of reg.entries) {
    if (!e.requiredGroup) continue;
    if (!groups.has(e.requiredGroup)) groups.set(e.requiredGroup, []);
    groups.get(e.requiredGroup).push(e);
  }
  for (const members of groups.values()) {
    // A group only matters when at least one member is required; fully optional groups never show as missing.
    if (!members.some((e) => e.required)) continue;
    if (members.some((e) => satisfied.has(e.id))) continue;
    add(members[0].system, members.map((e) => e.fileName || e.example || e.namePattern).join(' أو '));
  }
  return missing;
}

/**
 * scan(paths, opts?) - recognize every file in the user's folder against the whole registry.
 * Returns { files: [{name, path, size, verdict, system?, systems?, entryId?, destName?, note?, known?}],
 *           missing: {registrySystemId: [expected names]}, summary }.
 * verdict: ok | ambiguous | corrupt | unmatched. Ambiguous files carry `systems` (candidates) and
 * `entries` (system -> entryId) so the UI can ask "which console is this from?".
 */
function scan(paths, opts = {}) {
  const reg = bi.loadRegistry(opts.registryPath);
  const files = collect(paths);
  const results = [];
  const satisfied = new Set();

  for (const fp of files) {
    const name = path.basename(fp);
    const size = fs.statSync(fp).size;
    let digests = null; let hashTried = false;
    const needHash = () => {
      if (!hashTried) { hashTried = true; digests = size > MAX_HASH_BYTES ? null : bi.hashFileSync(fp, HASH_ALGOS); }
      return digests;
    };

    const cands = reg.entries.filter((e) => bi.matchByName(name, e));
    if (cands.length) {
      const pass = cands.filter((e) => {
        const algos = entryHashes(e);
        if (!algos.length) return true;
        const h = needHash();
        return !!h && algos.every((a) => h[a].toLowerCase() === String(e[a]).toLowerCase());
      });
      if (!pass.length) {
        results.push({ name, path: fp, size, verdict: 'corrupt', systems: [...new Set(cands.map((e) => e.system))], note: 'الاسم صح بس المحتوى مش مطابق للهاش الرسمي المنشور، غالبا النسخة تالفة أو من إصدار مختلف' });
        continue;
      }
      // Best entry per system: an exact fileName beats a name pattern.
      const bySys = {};
      for (const e of pass) { if (!bySys[e.system] || (e.fileName && !bySys[e.system].fileName)) bySys[e.system] = e; }
      const sysIds = Object.keys(bySys);
      // The known-dump table (MIT metadata) settles ps1-vs-ps2 when the name alone cannot.
      let knownSys = null; let knownHow = null;
      if (sysIds.length > 1 && (sysIds.includes('ps1') || sysIds.includes('ps2'))) {
        const h = needHash();
        if (h) for (const s of sysIds) { const k = bi.lookupKnown(s, fp); if (k) { knownSys = s; knownHow = 'table'; break; } }
        // Sony model numbers: SCPH-1xx..9xxx are PS1/PSone, SCPH-10000..9xxxx are PS2.
        if (!knownSys) {
          const m = /^scph(\d+)/i.exec(name);
          if (m) {
            const n = parseInt(m[1], 10);
            if (n < 10000 && sysIds.includes('ps1')) { knownSys = 'ps1'; knownHow = 'model'; }
            else if (n >= 10000 && sysIds.includes('ps2')) { knownSys = 'ps2'; knownHow = 'model'; }
          }
        }
      }
      if (sysIds.length > 1 && !knownSys) {
        results.push({
          name, path: fp, size, verdict: 'ambiguous', systems: sysIds,
          entries: Object.fromEntries(sysIds.map((s) => [s, bySys[s].id])),
          note: 'الملف ده بيلزم لأكتر من جهاز، اختار هو بتاع أنهي واحد',
        });
        continue;
      }
      const sys = knownSys || sysIds[0];
      const entry = bySys[sys];
      satisfied.add(entry.id);
      results.push({
        name, path: fp, size, verdict: 'ok', system: sys, entryId: entry.id,
        destName: entry.fileName || name, verified: entry.verified,
        note: knownHow === 'table' ? 'اتعرفنا عليه ببصمته من قايمة النسخ المعروفة' : knownHow === 'model' ? 'اتعرفنا عليه من رقم موديل سوني في الاسم' : (entryHashes(entry).length ? 'مطابق للهاش الرسمي المنشور' : (entry.verified ? 'مطابق بالاسم حسب التوثيق الرسمي' : 'مطابق بالاسم بس (غير متأكد من مصدر رسمي)')),
      });
      continue;
    }

    const h = needHash();
    const hit = h ? contentMatch(reg, h) : null;
    if (hit) {
      satisfied.add(hit.id);
      results.push({
        name, path: fp, size, verdict: 'ok', system: hit.system, entryId: hit.id,
        destName: hit.fileName || name, renamed: !!hit.fileName && hit.fileName.toLowerCase() !== name.toLowerCase(),
        verified: hit.verified, note: 'اسمه مختلف بس محتواه مطابق للهاش الرسمي، هيتنسخ بالاسم الصح',
      });
      continue;
    }
    let known = null;
    if (h) for (const s of ['ps1', 'ps2']) { const k = bi.lookupKnown(s, fp); if (k) { known = { sys: s, ...k }; break; } }
    if (known) {
      const entry = reg.entries.find((e) => e.system === known.sys && e.required && !e.requiredGroup) || reg.entries.find((e) => e.system === known.sys);
      if (entry) satisfied.add(entry.id);
      results.push({ name, path: fp, size, verdict: 'ok', system: known.sys, entryId: entry ? entry.id : null, destName: name, verified: false, known: known.desc, note: 'بصمته مطابقة لنسخة معروفة: ' + known.desc });
      continue;
    }
    results.push({ name, path: fp, size, verdict: 'unmatched', note: 'مش ملف BIOS معروف عندنا، هيتساب' });
  }

  const summary = { ok: 0, ambiguous: 0, corrupt: 0, unmatched: 0 };
  for (const r of results) summary[r.verdict] += 1;
  return { files: results, missing: missingBySystem(reg, satisfied), summary };
}

/**
 * applyImport(scanRes, assignments, dirFor, opts?) - copy the recognized files.
 * assignments: {path: registrySystemId} for files whose verdict was 'ambiguous'.
 * dirFor(appSystemId) -> the app's BIOS folder for that system.
 * PS3 firmware (PS3UPDAT.PUP) is never copied: RPCS3 installs it from its own menu.
 * Existing files are never overwritten.
 */
function applyImport(scanRes, assignments, dirFor, opts = {}) {
  const reg = bi.loadRegistry(opts.registryPath);
  const entriesById = new Map(reg.entries.map((e) => [e.id, e]));
  const out = [];
  for (const f of scanRes.files) {
    let sys = f.system;
    if (f.verdict === 'ambiguous') {
      sys = assignments && assignments[f.path];
      if (!sys || !(f.systems || []).includes(sys)) { out.push({ ...f, copied: false, note: 'متحددش الجهاز، فاتساب' }); continue; }
    } else if (f.verdict !== 'ok') {
      out.push({ ...f, copied: false });
      continue;
    }
    if (sys === 'ps3') {
      out.push({ ...f, system: sys, copied: false, note: 'الفيرموير بيتثبت من جوه RPCS3 نفسه (File ثم Install Firmware)، مش بنسخه' });
      continue;
    }
    const appSys = REG2APP[sys];
    if (!appSys) { out.push({ ...f, system: sys, copied: false, note: 'النظام ده مش متدعم في التطبيق' }); continue; }
    let destName = f.destName || f.name;
    if (f.verdict === 'ambiguous') {
      const entry = entriesById.get((f.entries || {})[sys]);
      destName = (entry && entry.fileName) || f.name;
    }
    const dir = dirFor(appSys);
    if (!dir) { out.push({ ...f, system: sys, copied: false, note: 'مفيش فولدر BIOS متظبط للنظام ده' }); continue; }
    const dest = path.join(dir, destName);
    if (fs.existsSync(dest)) { out.push({ ...f, system: sys, copied: false, dest, note: 'موجود بالفعل في مكانه، منسخناش تاني' }); continue; }
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(f.path, dest);
      out.push({ ...f, system: sys, copied: true, dest, note: 'اتنسخ' });
    } catch {
      out.push({ ...f, system: sys, copied: false, note: 'حصلت مشكلة في النسخ' });
    }
  }
  return out;
}

/**
 * board(opts?) - per-system status for the whole app.
 * opts: { dirFor(appSysId), ps3Status(), registryPath }
 * Row: {id, kind: 'none'|'optional'|'required'|'firmware', ok, present[], missing[], bad[]}.
 */
function board(opts = {}) {
  const rows = [];
  for (const s of SYSTEMS) {
    // Four categories, never lumped together: none | builtin (HLE) | external | firmware/keys.
    let cls = s.biosClass || 'none';
    if (s.id === 'ps1' && opts.hle) cls = 'builtin';
    if (s.id === 'ps3') {
      const st = opts.ps3Status ? opts.ps3Status() : null;
      rows.push({ id: 'ps3', kind: 'firmware', cls: 'firmware', ok: !!(st && st.installed), present: [], missing: okMissing(st), bad: [] });
      continue;
    }
    if (!s.bios) { rows.push({ id: s.id, kind: 'none', cls, ok: true, present: [], missing: [], bad: [] }); continue; }
    if (!s.bios.required) { rows.push({ id: s.id, kind: 'optional', cls, ok: true, present: [], missing: [String(s.bios.pattern)], bad: [] }); continue; }
    const regSys = APP2REG[s.id];
    const dir = opts.dirFor ? opts.dirFor(s.id) : null;
    let present = []; let missing = []; let bad = [];
    const reg = bi.loadRegistry(opts.registryPath);
    if (regSys && dir && fs.existsSync(dir)) {
      let rep = null;
      try { rep = bi.check(regSys, [dir], { registryPath: opts.registryPath }); } catch { rep = null; }
      if (rep) {
        present = rep.files.filter((f) => f.status === 'ok').map((f) => f.name);
        bad = rep.files.filter((f) => f.status === 'wrong').map((f) => f.name);
        const satisfied = new Set(rep.files.filter((f) => f.status === 'ok' && f.entry).map((f) => f.entry.id));
        missing = (missingBySystem(reg, satisfied))[regSys] || [];
      }
    } else if (regSys) {
      missing = (missingBySystem(reg, new Set()))[regSys] || [];
    }
    // ps2 with Play! on and no BIOS is running on the built-in HLE BIOS; with a file (or mode off) it is external-BIOS PCSX2.
    if (s.id === 'ps2') cls = (opts.playMode && !(missing.length === 0 && bad.length === 0 && present.length > 0)) ? 'builtin' : 'external';
    // ps1 with HLE on (the default) and no BIOS is running on the built-in HLE BIOS; with a file (or mode off) it is external-BIOS DuckStation.
    const hasFile = missing.length === 0 && bad.length === 0 && present.length > 0;
    if (s.id === 'ps1') cls = (opts.hle && !hasFile) ? 'builtin' : 'external';
    // OpenBIOS (MIT) is the one legally downloadable PS1 BIOS replacement. Report it separately
    // so the BIOS page can offer a first-class install button without touching the homebrew opt-in.
    let openBios = false;
    if (s.id === 'ps1' && dir) { try { openBios = fs.existsSync(path.join(dir, 'openbios.bin')); } catch { /* unreadable: report missing */ } }
    rows.push({ id: s.id, kind: 'required', cls, ok: hasFile, present, missing, bad, dir: dir || '', openBios, hle: s.id === 'ps1' && !!opts.hle && !hasFile, play: s.id === 'ps2' && !!opts.playMode });
  }
  return rows;
}
function okMissing(st) { return st && st.installed ? [] : ['PS3UPDAT.PUP']; }

const okPaths = (a) => Array.isArray(a) && a.length > 0 && a.length < 500 && a.every((p) => typeof p === 'string' && p.length > 0 && p.length < 1000 && !p.includes('\0'));

exports.scan = scan; exports.applyImport = applyImport; exports.board = board; exports.REG2APP = REG2APP;

exports.register = (ipcMain, api) => {
  const { app, dialog, shell } = require('electron');
  const dropin = require('../lib/bios-dropin');
  const drop = () => dropin.dropDir({ packaged: app.isPackaged, exeDir: app.isPackaged ? path.dirname(process.execPath) : null, userData: app.getPath('userData') });
  const autoImportDrop = () => { const d = drop(); try { fs.mkdirSync(d.dir, { recursive: true }); } catch { /* read-only */ } return dropin.autoImport(d.dir, dirFor, { patchSettings: (x) => api.storage.patchSettings(x) }); };
  // First run and every app start: anything waiting in the drop-in folder gets installed by itself.
  setTimeout(() => { try { const r = autoImportDrop(); if (r.imported.length) console.log('[bios] drop-in imported:', r.imported.join(', ')); } catch (e) { console.warn('[bios] drop-in scan failed:', e && e.message); } }, 2500);
  ipcMain.handle('zg:bios-dropinfo', () => { const d = drop(); try { fs.mkdirSync(d.dir, { recursive: true }); } catch { /* report anyway */ } return { ok: true, dir: d.dir, portable: d.portable }; });
  ipcMain.handle('zg:bios-open-dropdir', () => { const d = drop(); try { fs.mkdirSync(d.dir, { recursive: true }); } catch { /* read-only */ } shell.openPath(d.dir); return { ok: true, dir: d.dir }; });
  ipcMain.handle('zg:bios-auto-import', () => ({ ...autoImportDrop(), rows: board({ dirFor, ps3Status, hle: hleOn(), playMode: playOn() }) }));
  const dirFor = (appSys) => {
    const cur = (((api.ctx.store.settings || {}).systems || {})[appSys] || {}).biosDir;
    return cur || path.join(app.getPath('userData'), 'BIOS', appSys);
  };
  const ps3Status = () => { try { return require('../ps3-firmware').getStatus(); } catch { return null; } };

  const hleOn = () => { try { return ((((api.ctx.store.settings || {}).systems || {}).ps1) || {}).hleMode !== false; } catch { return true; } };
  const playOn = () => { try { return !!((((api.ctx.store.settings || {}).systems || {}).ps2) || {}).playMode; } catch { return false; } };
  // PS1 HLE mode does not change what is on disk, so surface it as a note on the row instead of a green check.
  ipcMain.handle('zg:bios-board', () => ({ ok: true, rows: board({ dirFor, ps3Status, hle: hleOn(), playMode: playOn() }) }));

  ipcMain.handle('zg:bios-scan', async (_e, paths) => {
    let p = paths;
    if (!okPaths(p)) {
      const r = await dialog.showOpenDialog(api.ctx.win, { properties: ['openFile', 'openDirectory', 'multiSelections'] });
      if (r.canceled) return { ok: false, error: 'canceled' };
      p = r.filePaths;
    }
    try { return { ok: true, paths: p, result: scan(p) }; } catch { return { ok: false, error: 'scan_failed' }; }
  });

  ipcMain.handle('zg:bios-folder-import', (_e, paths, assignments) => {
    if (!okPaths(paths)) return { ok: false, error: 'no_paths' };
    try {
      const res = scan(paths);
      const done = applyImport(res, assignments || {}, dirFor);
      const copied = done.filter((f) => f.copied);
      const touched = [...new Set(copied.map((f) => REG2APP[f.system]).filter(Boolean))];
      for (const appSys of touched) api.storage.patchSettings({ systems: { [appSys]: { biosDir: dirFor(appSys) } } });
      return { ok: true, files: done, rows: board({ dirFor, ps3Status }) };
    } catch { return { ok: false, error: 'import_failed' }; }
  });
};
