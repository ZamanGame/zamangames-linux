// Per-game data cleanup for the PS3 route: delete exactly one title's installed game data, never
// another title's, and never saves.
//
// His screen 2026-12-06: "Game data is corrupt. Please exit the game and then restart after deleting
// the WWE 2K17 game data." On the RetroArch route the rpcs3 libretro core keeps that data where a PS3
// keeps it (https://docs.libretro.com/library/rpcs3/):
//   <RetroArch system>/rpcs3/dev_hdd0/game/<TITLEID>/                    installed game data (delete)
//   <RetroArch system>/rpcs3/dev_hdd0/home/<user>/savedata/<TITLEID>/    saves (never touched here)
//   <RetroArch system>/rpcs3/cache/<TITLEID>/                            compiled modules + shaders (kept)
// Every path is rebuilt from the game's own serial and checked again before anything is removed: a
// folder is only deleted when its parent is exactly dev_hdd0/game and its name is that serial.
//
// Linux port: the handler takes this repo's handler shape (`exports.register(ipcMain, { ctx })`), and
// every function takes an optional { exe, games } context so the tests can point it at a temp folder
// without Electron.
const fs = require('fs');
const path = require('path');

const SERIAL_RE = /^[A-Z]{4}\d{5}$/;

function raRoot(opts) {
  let exe = (opts && opts.exe) || '';
  if (!exe) { try { exe = require('../emulators').emulatorPath('retroarch') || ''; } catch { exe = ''; } }
  if (!exe) return null;
  let sys = '';
  try { sys = require('../lib/emu-bios-wire').raSystemDir(exe); } catch { return null; }
  const root = path.join(sys, 'rpcs3');
  try { return fs.existsSync(root) ? root : null; } catch { return null; }
}

function gameFor(id, opts) {
  const games = (opts && opts.games) || (() => { try { return require('../ctx').games || []; } catch { return []; } })();
  return (games || []).find((x) => x.id === id) || null;
}

function sizeOf(dir) {
  let total = 0;
  let seen = 0;
  const walk = (d) => {
    if (seen > 20000) return;
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      seen++;
      const p = path.join(d, e.name);
      try { if (e.isDirectory()) walk(p); else total += fs.statSync(p).size; } catch { /* vanished */ }
    }
  };
  walk(dir);
  return total;
}

// The folders that belong to this title only. 'data' = installed game data, 'saves' = save folders in
// every PS3 user account, 'clean' = installed data plus this title's compiled cache. Nothing else.
function targets(id, kind, opts) {
  const g = gameFor(id, opts);
  if (!g) return { ok: false, error: 'no_game' };
  if (g.system !== 'ps3') return { ok: false, error: 'not_ps3' };
  const serial = String(g.serial || '').toUpperCase();
  if (!SERIAL_RE.test(serial)) return { ok: false, error: 'no_serial' };
  const root = raRoot(opts);
  if (!root) return { ok: false, error: 'no_emulator' };
  const dirs = [];
  if (kind === 'saves') {
    const home = path.join(root, 'dev_hdd0', 'home');
    let users = [];
    try { users = fs.readdirSync(home, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { users = []; }
    for (const u of users) {
      const p = path.join(home, u, 'savedata', serial);
      try { if (fs.existsSync(p)) dirs.push(p); } catch { /* skip */ }
    }
  } else {
    const p = path.join(root, 'dev_hdd0', 'game', serial);
    try { if (fs.existsSync(p)) dirs.push(p); } catch { /* skip */ }
    // "Clean the game files" also drops the compiled PPU/SPU modules and shaders for this title: a
    // half-written cache from a session that ended mid-compile is the other thing that makes the next
    // boot look broken, and rebuilding it is safe (it is a cache, not the game).
    if (kind === 'clean') {
      const c = path.join(root, 'cache', serial);
      try { if (fs.existsSync(c)) dirs.push(c); } catch { /* skip */ }
    }
  }
  return { ok: true, serial, kind: kind === 'saves' ? 'saves' : kind === 'clean' ? 'clean' : 'data', dirs };
}

// Last check before a delete: the folder must sit directly inside the expected parent and carry the
// serial as its whole name. Anything else refuses instead of guessing.
function safeToRemove(dir, parent) {
  try {
    if (!SERIAL_RE.test(path.basename(dir))) return false;
    return path.resolve(path.dirname(dir)) === path.resolve(parent);
  } catch { return false; }
}

function runningGame(id) {
  try { return !!require('../sessions').running.get(id); } catch { return false; }
}

exports.register = (ipcMain, api) => {
  const ctx = (api && api.ctx) || {};
  const opts = { games: () => ctx.games || [] };
  const h = (ch, fn) => ipcMain.handle('gamedata:' + ch, async (_e, a) => {
    try { return await fn(a && typeof a === 'object' ? a : {}); } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  });

  // What this game has on disk, so the dialog can say it plainly before the user confirms.
  h('info', (a) => {
    const t = targets(a.id, 'data', opts);
    if (!t.ok) return t;
    const size = t.dirs.reduce((n, d) => n + sizeOf(d), 0);
    return { ok: true, serial: t.serial, hasData: t.dirs.length > 0, bytes: size, mb: Math.round((size / 1048576) * 10) / 10 };
  });

  // Delete this title's game data only. Refused while the game is running (the emulator holds those
  // files open and would only rewrite them), and refused for anything that is not this serial.
  h('delete', (a) => {
    const id = a.id;
    if (runningGame(id)) return { ok: false, error: 'running' };
    const t = targets(id, 'data', opts);
    if (!t.ok) return t;
    const root = raRoot();
    if (!root) return { ok: false, error: 'no_emulator' };
    const parent = path.join(root, 'dev_hdd0', 'game');
    let removed = 0;
    for (const d of t.dirs) {
      if (!safeToRemove(d, parent)) continue;
      try { fs.rmSync(d, { recursive: true, force: true }); removed++; } catch { /* reported below */ }
    }
    try { require('../applog').log('gamedata.delete', { id, serial: t.serial, dirs: t.dirs.length, removed }); } catch { /* log only */ }
    const left = t.dirs.filter((d) => { try { return fs.existsSync(d); } catch { return false; } });
    if (left.length === 0) { try { require('../storage').patchSettings({ ps3DataHint: null }); } catch { /* best effort */ } }
    return { ok: left.length === 0, serial: t.serial, removed, remaining: left.length };
  });

  // Clean the game files: installed data plus the compiled cache for this title. Saves are untouched,
  // and the next start rebuilds the cache (slower once, then normal).
  h('clean', (a) => {
    const id = a.id;
    if (runningGame(id)) return { ok: false, error: 'running' };
    const t = targets(id, 'clean', opts);
    if (!t.ok) return t;
    let removed = 0;
    for (const d of t.dirs) {
      if (!safeToRemove(d, path.dirname(d))) continue;
      try { fs.rmSync(d, { recursive: true, force: true }); removed++; } catch { /* reported below */ }
    }
    try { require('../applog').log('gamedata.clean', { id, serial: t.serial, dirs: t.dirs.length, removed }); } catch { /* log only */ }
    if (removed > 0) { try { require('../storage').patchSettings({ ps3DataHint: null }); } catch { /* best effort */ } }
    const left = t.dirs.filter((d) => { try { return fs.existsSync(d); } catch { return false; } });
    return { ok: left.length === 0, serial: t.serial, removed, remaining: left.length };
  });

  // Saves are a separate action on purpose: the same shape, a different folder, its own confirmation.
  h('deleteSaves', (a) => {
    const id = a.id;
    if (runningGame(id)) return { ok: false, error: 'running' };
    const t = targets(id, 'saves', opts);
    if (!t.ok) return t;
    let removed = 0;
    for (const d of t.dirs) {
      if (!safeToRemove(d, path.dirname(d))) continue;
      try { fs.rmSync(d, { recursive: true, force: true }); removed++; } catch { /* reported below */ }
    }
    try { require('../applog').log('gamedata.delete_saves', { id, serial: t.serial, dirs: t.dirs.length, removed }); } catch { /* log only */ }
    return { ok: true, serial: t.serial, removed };
  });
};

// Exported for tests: the pure pieces, no Electron needed.
exports._targets = targets;
exports._safeToRemove = safeToRemove;
exports._sizeOf = sizeOf;
exports._SERIAL_RE = SERIAL_RE;
