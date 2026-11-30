'use strict';
// Per-game readiness before pressing Play. One question: "can this game start right now?"
// readiness(system, game, opts) -> {
//   ok, state: 'ready' | 'fix',
//   line: { ar, en },                 one line for the game detail dialog
//   fix: { action, arg?, label: { ar, en } } | null,   ONE fix button (the first thing that is wrong)
//   problems: [{ code, subject, ar, en, fix }],         everything that is wrong, in fix order
//   checks: [{ id, ok }],             file, emulator, bios, controller
//   controller: { state: 'ok' | 'unknown', count }      advisory only, never blocks
// }
// Read-only. Nothing is downloaded, written or linked here. BIOS and firmware are checked by fingerprint
// (name, size and officially published hashes, or the MIT RetroBIOS md5 table) through main/lib/biosImport.
// Windows inputs are injectable through opts (same as main/preflight.js) so tests run anywhere.
//   opts.settings, opts.readable, env/platform/appDir/reg/resolveLnk/searchDirs (forwarded to emulator detection)
//   opts.controllers  number of gamepads the renderer has seen (omit when unknown)
//   opts.biosCheck    (biosSystemId, dir) => biosImport report, for tests
//   opts.firmware     (rpcs3Dir) => { installed, version }, for tests
const fs = require('fs');
const path = require('path');
const ctx = require('./ctx');
const { SYSTEMS, EMULATORS } = require('../src/systems');
const { exists } = require('./util');
const { preflight } = require('./preflight');
const { emulatorPath, hleModeOn, playModeOn, effectiveSys } = require('./emulators');
const fw = require('./ps3-firmware');

const BIOS_ID = { ps1: 'ps1', ps2: 'ps2', switch: 'switch' }; // systems whose BIOS is a loose file in biosDir
// Emulators the app can install itself from the official release page (kept in step with handlers/emu-install CATALOG).
const INSTALLABLE_FALLBACK = ['rpcs3', 'pcsx2', 'duckstation', 'ppsspp', 'melonds', 'azahar', 'flycast'];
function installable(id) {
  try { return Object.prototype.hasOwnProperty.call(require('./handlers/emu-install').CATALOG, id); } catch { return INSTALLABLE_FALLBACK.includes(id); }
}

const fill = (s, v) => { let o = s; for (const k of Object.keys(v)) o = o.split('{' + k + '}').join(v[k] == null ? '' : String(v[k])); return o; };
const T = {
  file: { ar: 'مش لاقي ملف اللعبة', en: 'I cannot find the game file', fix: { action: 'rescan', ar: 'حدّث المكتبة', en: 'Refresh library' } },
  unreadable: { ar: 'مش قادر أفتح ملف اللعبة', en: 'I cannot open the game file', fix: { action: 'rescan', ar: 'حدّث المكتبة', en: 'Refresh library' } },
  emu_install: { ar: 'المشغّل {name} مش متثبت', en: '{name} is not installed', fix: { action: 'install-emulator', ar: 'نزّل {name}', en: 'Download {name}' } },
  emu_set: { ar: 'مش لاقي المشغّل {name}', en: 'I cannot find {name}', fix: { action: 'open-settings', ar: 'حدد مكانه', en: 'Set its location' } },
  core: { ar: 'ناقص ملف تشغيل جوه {name}', en: 'RetroArch is missing the {name} core', fix: { action: 'open-emulator', ar: 'افتح RetroArch', en: 'Open RetroArch' } },
  bios_missing: { ar: 'لسه ناقصك ملف BIOS للجهاز ده', en: 'This system still needs a BIOS file', fix: { action: 'import-bios', ar: 'اختار ملفات BIOS بتاعتك', en: 'Choose your BIOS files' } },
  bios_bad: { ar: 'ملف BIOS موجود بس مش مطابق لنسخة معروفة', en: 'A BIOS file is there but it does not match a known copy', fix: { action: 'import-bios', ar: 'اختار ملف تاني', en: 'Choose another file' } },
  keys_missing: { ar: 'لسه ناقصك ملف المفاتيح بتاع سويتش', en: 'The Switch keys file is missing', fix: { action: 'pick-bios-dir', ar: 'اختار فولدر المفاتيح', en: 'Choose the keys folder' } },
  fw_missing: { ar: 'لسه ناقصك فيرموير PS3', en: 'PS3 firmware is not installed yet', fix: { action: 'import-firmware', ar: 'اختار ملف الفيرموير من جهازك', en: 'Import your firmware' } },
  ready: { ar: 'جاهزة، يلا نلعب', en: 'Ready to play' },
  pad_unknown: { ar: 'مش شايف دراع لسه، اضغط أي زرار فيه. الكيبورد شغال.', en: 'No controller seen yet, press any button on it. The keyboard works.' },
};
function item(key, vars, extra) {
  const m = T[key];
  const p = { code: key, ar: fill(m.ar, vars || {}), en: fill(m.en, vars || {}) };
  if (m.fix) p.fix = { action: m.fix.action, label: { ar: fill(m.fix.ar, vars || {}), en: fill(m.fix.en, vars || {}) } };
  return Object.assign(p, extra || {});
}

// ---- BIOS fingerprint (cached by folder listing so reopening a game card stays instant) ----
const cache = new Map();
function biosVerdict(sys, dir, opts) {
  const id = BIOS_ID[sys.id];
  if (!id) return { state: 'skip' };
  if (!dir || !exists(dir)) return { state: 'missing' };
  let names;
  try {
    names = fs.readdirSync(dir).filter((f) => { try { return fs.statSync(path.join(dir, f)).isFile(); } catch { return false; } });
  } catch { return { state: 'missing' }; }
  if (!names.length) return { state: 'missing' };
  const key = sys.id + '|' + dir + '|' + names.map((n) => { try { const s = fs.statSync(path.join(dir, n)); return n + ':' + s.size + ':' + s.mtimeMs; } catch { return n; } }).join(',');
  if (!opts.biosCheck && cache.has(key)) return cache.get(key);
  let rep;
  try { rep = (opts.biosCheck || require('./lib/biosImport').check)(id, [dir]); } catch { rep = null; }
  let v;
  if (!rep) v = { state: 'missing' };
  else {
    const files = rep.files || [];
    const good = files.filter((f) => f.status === 'ok');
    if (good.length) v = { state: 'ok', known: good.some((f) => !!f.known), files: good.map((f) => f.name).slice(0, 4) };
    else if (files.some((f) => f.status === 'wrong' && f.entry)) v = { state: 'bad' };
    else if (sys.bios && names.some((n) => sys.bios.pattern.test(n))) v = { state: 'bad' };
    else v = { state: 'missing' };
  }
  if (!opts.biosCheck) { if (cache.size > 50) cache.clear(); cache.set(key, v); }
  return v;
}

function readiness(system, game, opts = {}) {
  const sys = typeof system === 'string' ? SYSTEMS.find((s) => s.id === system) : system;
  const g = game || {};
  const settings = opts.settings || ctx.store.settings || {};
  const popts = Object.assign({}, opts, { settings });
  const problems = [];
  const checks = [];
  const add = (id, ok) => checks.push({ id, ok });

  if (!sys) {
    return { ok: false, state: 'fix', line: { ar: 'مش عارف الجهاز ده', en: 'I do not know this system' }, fix: null, problems: [], checks: [], controller: { state: 'unknown', count: null } };
  }
  // No-BIOS modes (PS1 HLE default, PS2 Play!) swap emulator/core/BIOS, same as preflight and launch.
  const alt = hleModeOn(sys.id, settings) || playModeOn(sys.id, settings);
  const eff = alt ? effectiveSys(sys, settings) : sys;
  const emu = EMULATORS.find((e) => e.id === eff.emulator);
  const emuName = emu ? emu.name : eff.emulator;

  // file, emulator, core: preflight already resolves these the same way launch does. Its name-only BIOS check is replaced below.
  const pre = preflight(sys, g, popts).filter((p) => p.code !== 'bios_missing');
  const has = (code, subject) => pre.some((p) => p.code === code && (!subject || p.subject === subject));
  const gameMissing = has('game_missing'); const gameUnread = has('path_unreadable', 'game');
  if (gameMissing) problems.push(item('file', null, { subject: 'game' }));
  else if (gameUnread) problems.push(item('unreadable', null, { subject: 'game' }));
  add('file', !gameMissing && !gameUnread);

  const emuMissing = has('emulator_missing');
  if (emuMissing) problems.push(item(installable(eff.emulator) ? 'emu_install' : 'emu_set', { name: emuName }, { subject: 'emulator', fix_arg: eff.emulator }));
  else if (has('path_unreadable', 'emulator')) problems.push(item('emu_set', { name: emuName }, { subject: 'emulator' }));
  if (has('core_missing')) problems.push(item('core', { name: eff.core }, { subject: 'core' }));
  add('emulator', !pre.some((p) => ['emulator_missing', 'core_missing'].includes(p.code) || (p.code === 'path_unreadable' && p.subject === 'emulator')));

  // BIOS by fingerprint (eff.bios is null in the no-BIOS modes, so they never ask)
  let biosOk = true;
  if (eff.bios && eff.bios.required && BIOS_ID[sys.id]) {
    const dir = (((settings.systems || {})[sys.id]) || {}).biosDir || '';
    const v = biosVerdict(sys, dir, opts);
    if (v.state === 'missing') { biosOk = false; problems.push(item(sys.id === 'switch' ? 'keys_missing' : 'bios_missing', null, { subject: 'bios' })); }
    else if (v.state === 'bad') { biosOk = false; problems.push(item(sys.id === 'switch' ? 'keys_missing' : 'bios_bad', null, { subject: 'bios' })); }
  }
  // PS3 has no loose BIOS: RPCS3 installs the user's own firmware file
  if (sys.id === 'ps3' && !emuMissing) {
    const exe = exists(g.exe) ? g.exe : emulatorPath(eff.emulator, popts);
    let st = { installed: false };
    if (exe) {
      if (eff.emulator === 'retroarch' && typeof opts.firmware !== 'function') {
        // RetroArch-first default: the core keeps firmware in <RetroArch system>/rpcs3/;
        // installed or staged (PUP awaiting first boot) both count.
        const cr = fw.coreReady(require('./lib/emu-bios-wire').raSystemDir(exe));
        st = { installed: cr.ready, version: cr.version };
      } else st = (opts.firmware || fw.readInstalled)(path.dirname(exe));
    }
    if (!st.installed) { biosOk = false; problems.push(item('fw_missing', null, { subject: 'bios' })); }
  }
  add('bios', biosOk);

  // controller: advisory. The keyboard always works, so this never blocks Play.
  const count = Number.isFinite(opts.controllers) ? opts.controllers : null;
  const controller = { state: count > 0 ? 'ok' : 'unknown', count };
  add('controller', count > 0);

  // order the single button: file first, then emulator, then bios (matches what the user can fix fastest)
  const rank = { game: 0, emulator: 1, core: 2, bios: 3 };
  problems.sort((a, b) => (rank[a.subject] ?? 9) - (rank[b.subject] ?? 9));
  const first = problems[0] || null;
  const ok = problems.length === 0;
  const extra = problems.length > 1 ? { ar: ` وفاضل ${problems.length - 1 === 1 ? 'حاجة كمان' : 'حاجات كمان'}`, en: ` and ${problems.length - 1} more` } : null;
  let line;
  if (ok) line = { ar: controller.state === 'ok' ? T.ready.ar : T.ready.ar + '. ' + T.pad_unknown.ar, en: controller.state === 'ok' ? T.ready.en : T.ready.en + '. ' + T.pad_unknown.en };
  else line = { ar: first.ar + (extra ? extra.ar : ''), en: first.en + (extra ? extra.en : '') };
  const fix = first && first.fix ? Object.assign({}, first.fix, first.fix_arg ? { arg: first.fix_arg } : {}) : null;
  return { ok, state: ok ? 'ready' : 'fix', line, fix, problems: problems.map(({ code, subject, ar, en, fix: f }) => ({ code, subject, ar, en, fix: f })), checks, controller };
}

function forGame(game, opts = {}) {
  const g = game || {};
  const sys = SYSTEMS.find((s) => s.id === g.system);
  return readiness(sys, g, opts);
}

module.exports = { readiness, forGame, T };
