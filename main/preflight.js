// OWNER: backend package G2 (pre-launch checks).
// One function: preflight(system, game, opts) -> list of problems found BEFORE a game launches.
// Every problem carries a stable code plus Arabic and English messages, each with a fix hint:
//   { code, subject, name, path, messages: { en: { text, fix }, ar: { text, fix } } }
// Codes: unknown_system | emulator_missing | core_missing | bios_missing | game_missing | path_unreadable
// All Windows-specific inputs are injectable through `opts` (env, platform, appDir, reg, resolveLnk,
// searchDirs, settings, readable) so tests run anywhere. Read-only: never writes settings or files.
const fs = require('fs');
const path = require('path');
const ctx = require('./ctx');
const { SYSTEMS, EMULATORS } = require('../src/systems');
const { exists } = require('./util');
const { emulatorPath, corePath, hleModeOn, playModeOn, effectiveSys } = require('./emulators');

const CODES = ['unknown_system', 'emulator_missing', 'core_missing', 'bios_missing', 'firmware_missing', 'game_missing', 'path_unreadable', 'dotted_filename'];

// Cores the app can restore by itself: pinned zips shipped in data/cores/ (light set) or the pinned
// buildbot download in data/core-nightly-pins.json (heavy cores download on first launch since v1.0.4).
// A core_missing problem for one of these carries fixAction:'core_restore' so the UI can fix it silently.
let CORE_PINS = null; try { CORE_PINS = require('../data/core-pins.json'); } catch { /* pins file optional */ }
let NIGHTLY_PINS = null; try { NIGHTLY_PINS = require('../data/core-nightly-pins.json'); } catch { /* pins file optional */ }
const coreRestorable = (name) => {
  const k = String(name || '').toLowerCase();
  return !!((CORE_PINS && CORE_PINS.cores && CORE_PINS.cores[k]) || (NIGHTLY_PINS && NIGHTLY_PINS.cores && NIGHTLY_PINS.cores[k]));
};
// Emulators the app can install by itself (one-click catalog: official source, SHA-256 checked).
let INSTALL_CATALOG = null; try { INSTALL_CATALOG = require('./handlers/emu-install').CATALOG; } catch { /* catalog optional */ }
const emuInstallable = (id) => !!(INSTALL_CATALOG && INSTALL_CATALOG[id]);
// A bundled emulator (v1.0.4+ ships a trimmed RetroArch) repairs itself offline: the UI
// gets fixAction:'emu_restore' and one click re-seeds the bundled copy. Bundle beats download.
let BUNDLED = null; try { BUNDLED = require('./bundled'); } catch { /* bundled optional */ }
const emuRestorable = (id) => { try { return !!(BUNDLED && (BUNDLED.manifest().emulators || []).some(e => e && e.id === id)); } catch { return false; } };

// Egyptian Arabic, matching the app's tone. {name}/{path} are filled per problem.
const MESSAGES = {
  unknown_system: {
    en: { text: 'Unknown system "{name}".', fix: 'Re-scan your library from Settings. If it keeps happening, report it to the developers.' },
    ar: { text: 'جهاز مش معروف "{name}".', fix: 'حدّث المكتبة من الإعدادات. ولو المشكلة فضلت، ابعتلنا على الإيميل.' },
  },
  emulator_missing: {
    en: { text: 'The emulator {name} is not installed or could not be found.', fix: 'Install {name} from its official site, then set its path in Settings or add its folder to the doctor\'s search folders.' },
    ar: { text: 'المشغّل {name} مش متثبت أو مش متلاقي على الجهاز.', fix: 'نزّل {name} من موقعه الرسمي، وبعدين حدد مكانه من الإعدادات.' },
  },
  emulator_restorable: {
    en: { text: 'The emulator {name} is not in place.', fix: 'One button: press "Install {name}" below and the app restores its own bundled copy in seconds - no download, no settings.' },
    ar: { text: 'المشغّل {name} مش في مكانه.', fix: 'زرار واحد: دوس «ثبّت {name}» تحت والبرنامج هيرجّعه من النسخة اللي جواه في ثواني، من غير تحميل ولا إعدادات.' },
  },
  core_missing: {
    en: { text: 'The RetroArch core {name} is missing.', fix: 'Open RetroArch and install it from Main Menu > Online Updater > Core Downloader, or copy the core file into RetroArch\'s cores folder.' },
    ar: { text: 'الـ core بتاع RetroArch ({name}) ناقص.', fix: 'افتح RetroArch ونزّله من Main Menu ثم Online Updater ثم Core Downloader، أو انسخ ملف الـ core في فولدر cores بتاع RetroArch.' },
  },
  bios_missing: {
    en: { text: 'This system needs a BIOS file and none was found.', fix: 'Dump the BIOS from your own console (the app never downloads BIOS files) and place it in the BIOS folder set in Settings.' },
    ar: { text: 'الجهاز ده محتاج ملف BIOS (ملف بيشغّل الجهاز القديم) ومالقيناش أي ملف.', fix: 'اطلع ملف BIOS من جهازك إنت (أنا مبنزّلش ملفات BIOS) وحطه في فولدر BIOS اللي محدده في الإعدادات.' },
  },
  firmware_missing: {
    en: { text: 'PlayStation 3 needs the Sony firmware file installed inside RPCS3, and it is not installed yet.', fix: 'One button: the app opens the official PlayStation update page, you download PS3UPDAT.PUP, and the app installs it into RPCS3 by itself the moment it reaches Downloads (the app never downloads firmware).' },
    ar: { text: 'بلايستيشن 3 محتاج ملف الفيرموير بتاع سوني يتثبت جوه RPCS3، وده لسه مش متثبت.', fix: 'زرار واحد: بفتحلك صفحة التحديث الرسمية بتاعة سوني، نزّل ملف PS3UPDAT.PUP، وأول ما يوصل Downloads أنا أثبّته جوه RPCS3 لوحدي (أنا مبنزّلش فيرموير).' },
  },
  game_missing: {
    en: { text: 'The game file was not found: {path}', fix: 'Reconnect the drive that holds your games and re-scan from Settings, or update the game\'s folder if you moved it.' },
    ar: { text: 'ملف اللعبة مش موجود: {path}', fix: 'وصّل الهارد اللي عليه الألعاب واعمل مسح من الإعدادات، أو حدّث فولدر اللعبة لو نقلته.' },
  },
  path_unreadable: {
    en: { text: 'Windows could not read this path: {path}', fix: 'Make sure the file still exists and your user can read it (unplugged drive, permissions, or an online-only cloud file), then try again.' },
    ar: { text: 'الويندوز مش قادر يفتح المكان ده: {path}', fix: 'اتأكد إن الملف لسه موجود وإن حسابك يقدر يقراه (هارد مفصول، صلاحيات، أو ملف سحابي أونلاين بس)، وجرب تاني.' },
  },
  dotted_filename: {
    en: { text: 'Xenia cannot open files whose name contains extra periods: {path}', fix: 'Rename the file and remove the extra periods, keeping only the one before the extension - for example "Halo 3.iso" instead of "Halo.3.iso".' },
    ar: { text: 'زينيا مبيقدرش يفتح ملفات في اسمها نقط زيادة: {path}', fix: 'غيّر اسم الملف وشيل النقط الزيادة، وسيب بس النقطة اللي قبل الامتداد - مثلًا "Halo 3.iso" بدل "Halo.3.iso".' },
  },
};

// split/join instead of replace so paths can never trigger "$&"-style replacement patterns.
const fill = (tpl, vars) => {
  let s = tpl;
  for (const k of Object.keys(vars)) s = s.split('{' + k + '}').join(vars[k] == null ? '' : String(vars[k]));
  return s;
};
function problem(code, vars = {}) {
  const m = MESSAGES[code];
  const out = { code };
  if (vars.subject) out.subject = vars.subject;
  if (vars.name) out.name = String(vars.name);
  if (vars.path) out.path = String(vars.path);
  out.messages = {
    en: { text: fill(m.en.text, vars), fix: fill(m.en.fix, vars) },
    ar: { text: fill(m.ar.text, vars), fix: fill(m.ar.fix, vars) },
  };
  return out;
}

const defaultReadable = (p) => { try { fs.accessSync(p, fs.constants.R_OK); return true; } catch { return false; } };

// Same rule as emulators.biosFor (kept local so G2 needs no changes to B3's exports):
// a required BIOS is present when the system's BIOS folder holds at least one matching file.
function biosInfo(sys, settings) {
  const set = settings || ctx.store.settings || {};
  const dir = (((set.systems || {})[sys.id]) || {}).biosDir || '';
  let found = 0;
  if (dir && exists(dir)) { try { found = fs.readdirSync(dir).filter(f => sys.bios.pattern.test(f)).length; } catch {} }
  return { dir, found };
}

// system: a SYSTEMS entry or its id. game: { path, title?, exe?, args? } (exe overrides detection, like the launcher).
// opts: forwarded to emulator detection (env, platform, appDir, reg, resolveLnk, searchDirs) plus:
//   opts.settings  settings object to read instead of ctx.store.settings
//   opts.readable  (path) => boolean, overrides the default fs.accessSync readability probe
function preflight(system, game, opts = {}) {
  const readable = typeof opts.readable === 'function' ? opts.readable : defaultReadable;
  const sys = typeof system === 'string' ? SYSTEMS.find(s => s.id === system) : system;
  const g = game || {};
  if (!sys || !SYSTEMS.some(s => s.id === sys.id)) {
    return [problem('unknown_system', { subject: 'system', name: (sys && sys.id) || String(system) })];
  }
  const problems = [];
  // No-BIOS modes (PS1 HLE default, PS2 Play!) swap emulator/core/BIOS exactly like launcher.launch;
  // checking the raw definition here demanded a BIOS the launch would never need (the 1.3.5 PS1 bug).
  const settings = opts.settings || ctx.store.settings || {};
  const alt = hleModeOn(sys.id, settings, g.id) || playModeOn(sys.id, settings);
  const eff = alt ? effectiveSys(sys, settings, g.id) : sys;
  const emu = EMULATORS.find(e => e.id === eff.emulator);
  const emuName = emu ? emu.name : eff.emulator;

  // 1. emulator executable (same resolution order as launcher.launch)
  const exe = (eff.emulator === sys.emulator && exists(g.exe)) ? g.exe : emulatorPath(eff.emulator, opts);
  if (!exe) {
    const restorable = emuRestorable(eff.emulator);
    const pr = problem(restorable ? 'emulator_restorable' : 'emulator_missing', { subject: 'emulator', name: emuName });
    if (restorable) { pr.fixAction = 'emu_restore'; pr.emuId = eff.emulator; }
    else if (emuInstallable(eff.emulator)) { pr.fixAction = 'emulator_install'; pr.emuId = eff.emulator; }
    problems.push(pr);
  }
  else if (!readable(exe)) problems.push(problem('path_unreadable', { subject: 'emulator', name: emuName, path: exe }));

  // 2. RetroArch core (only checkable once the emulator is found)
  if (eff.core && exe) {
    const cp = corePath(eff, exe, opts);
    if (!exists(cp)) {
      const pr = problem('core_missing', { subject: 'core', name: eff.core, path: cp });
      if (coreRestorable(eff.core)) pr.fixAction = 'core_restore';
      problems.push(pr);
    }
  }

  // 3. BIOS (independent of the emulator; eff.bios is null in the no-BIOS modes, so they never ask)
  if (eff.bios && eff.bios.required) {
    const b = biosInfo(sys, settings);
    if (!b.found) problems.push(problem('bios_missing', { subject: 'bios', name: sys.id, path: b.dir }));
  }

  // 4. PS3 firmware (Sony's, installed inside RPCS3 by the user - never downloaded by the app).
  // Checked at the moment of need so a PS3 game never dies on RPCS3's own firmware error.
  // opts.ps3Firmware(exe) -> { installed } lets the host check the writable mirror too;
  // the default looks only next to the resolved exe.
  if (exe && sys.biosClass === 'firmware') {
    const fw = require('./ps3-firmware');
    const check = typeof opts.ps3Firmware === 'function' ? opts.ps3Firmware : (x) => fw.readInstalled(path.dirname(x));
    let installed = true;
    if (eff.emulator === 'rpcs3') {
      // Standalone RPCS3 keeps its dev_flash next to its exe.
      try { installed = !!((check(exe) || {}).installed); } catch { installed = true; } // a broken check never blocks a launch
    } else if (eff.emulator === 'retroarch' && eff.core === 'rpcs3_libretro.dll') {
      // The libretro core keeps everything in <RetroArch system>/rpcs3/; a staged
      // PS3UPDAT.PUP counts (the core installs it on first content load). A firmware
      // install the host knows about (standalone mirror) counts too - the app stages
      // it into the core dir at launch.
      let ready = false;
      try { ready = fw.coreReady(require('./lib/emu-bios-wire').raSystemDir(exe)).ready; } catch { ready = false; }
      if (!ready && typeof opts.ps3Firmware === 'function') { try { ready = !!((check(exe) || {}).installed); } catch { ready = true; } }
      installed = ready;
    }
    if (!installed) {
      const pr = problem('firmware_missing', { subject: 'firmware', name: sys.id });
      pr.fixAction = 'ps3fw_import';
      problems.push(pr);
    }
  }

  // 5. the game file itself
  if (!g.path || !exists(g.path)) problems.push(problem('game_missing', { subject: 'game', name: g.title || '', path: g.path || '' }));
  else if (!readable(g.path)) problems.push(problem('path_unreadable', { subject: 'game', name: g.title || '', path: g.path }));

  // 6. Xenia quirk: it silently refuses game files whose name has extra periods before the
  // extension. Catch it here so the user gets a rename hint instead of a silent failure.
  // Standalone Xenia only: the libretro xenia_edge core mounts through RetroArch and has
  // no such quirk, so the RetroArch-first default path is exempt.
  if (sys.id === 'xbox360' && eff.emulator === 'xenia' && g.path && exists(g.path)) {
    const stem = path.basename(g.path, path.extname(g.path));
    if (stem.includes('.')) problems.push(problem('dotted_filename', { subject: 'game', name: g.title || '', path: g.path }));
  }

  return problems;
}

module.exports = { preflight, CODES, MESSAGES, coreRestorable, emuInstallable };
