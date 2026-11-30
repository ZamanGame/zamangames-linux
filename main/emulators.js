// OWNER: backend package B3 (emulator detection, launch templates, per-system args, BIOS checks, doctor).
// All Windows-specific inputs (env, registry, shortcuts, app dir) can be injected through `opts` so tests run anywhere.
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const ctx = require('./ctx');
const { SYSTEMS, EMULATORS } = require('../src/systems');
const { exists } = require('./util');

// ---------- settings helpers ----------
const doctorCfg = (settings) => ((settings || ctx.store.settings || {}).doctor) || {};
function isEnabled(sys, settings) {
  const v = (doctorCfg(settings).enabled || {})[sys.id];
  return typeof v === 'boolean' ? v : !sys.optional;
}
// Integrator hook: state().systems = enabledSystems(SYSTEMS, settings).map(...)
function enabledSystems(list = SYSTEMS, settings) { return list.filter(s => isEnabled(s, settings)); }
const searchDirsOf = (settings) => (doctorCfg(settings).searchDirs || []).filter(d => typeof d === 'string' && d);

// ---------- detection ----------
const parts = (rel) => rel.split(/[\\/]+/).filter(Boolean);
const joinRel = (base, rel) => path.join(base, ...parts(rel));
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

// Linux has no registry or Start Menu: a native emulator is found on PATH or in a standard
// install dir, under the Linux executable names (not the Windows .exe names in systems.js).
const LINUX_BIN = {
  retroarch: ['retroarch'], eden: ['eden'], duckstation: ['duckstation-qt'], pcsx2: ['pcsx2-qt'],
  rpcs3: ['rpcs3'], ppsspp: ['PPSSPPSDL', 'ppsspp'], melonds: ['melonDS'], azahar: ['azahar'],
  flycast: ['flycast'], mgba: ['mgba-qt'], stella: ['stella'], play: ['Play'],
};
function linuxExec(names, env = process.env) {
  const dirs = String(env.PATH || '').split(':').filter(Boolean).concat(['/usr/bin', '/usr/local/bin', '/opt/retroarch']);
  for (const d of dirs) for (const n of names) {
    const p = path.join(d, n);
    try { const st = fs.statSync(p); if (st.isFile() && (st.mode & 0o111)) return p; } catch { /* next candidate */ }
  }
  return null;
}

function defaultReg(key, valueName) {
  // reg query "<key>" /ve  -> "(Default)    REG_SZ    C:\path\app.exe". Array args, no shell.
  try {
    const args = ['query', key].concat(valueName ? ['/v', valueName] : ['/ve']);
    const out = cp.execFileSync('reg', args, { encoding: 'utf8', timeout: 4000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const m = out.split(/\r?\n/).map(l => l.match(/REG_(?:EXPAND_)?SZ\s+(.+)$/)).find(Boolean);
    return m ? m[1].trim().replace(/^"(.*)"$/, '$1') : null;
  } catch { return null; }
}
function defaultResolveLnk(lnk) {
  try {
    const out = cp.execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command',
      '(New-Object -ComObject WScript.Shell).CreateShortcut($env:GH_LNK).TargetPath'],
    { encoding: 'utf8', timeout: 6000, windowsHide: true, env: { ...process.env, GH_LNK: lnk }, stdio: ['ignore', 'pipe', 'ignore'] });
    return out.trim() || null;
  } catch { return null; }
}
// Async twins of the two sync Windows probes: same commands and timeouts, but the event loop
// stays alive. The background refresh and the detect button use these so the window never freezes.
function execFileText(file, args, o) {
  return new Promise((resolve) => {
    let child;
    try { child = cp.execFile(file, args, { encoding: 'utf8', timeout: o.timeout, windowsHide: true, env: o.env, maxBuffer: 256 * 1024 }, (e, stdout) => resolve(e ? null : String(stdout || ''))); }
    catch { return resolve(null); }
    if (!child) resolve(null);
  });
}
async function regQueryAsync(key, valueName) {
  const out = await execFileText('reg', ['query', key].concat(valueName ? ['/v', valueName] : ['/ve']), { timeout: 4000, env: process.env });
  if (!out) return null;
  const m = out.split(/\r?\n/).map(l => l.match(/REG_(?:EXPAND_)?SZ\s+(.+)$/)).find(Boolean);
  return m ? m[1].trim().replace(/^"(.*)"$/, '$1') : null;
}
async function resolveLnkAsync(lnk) {
  const out = await execFileText('powershell', ['-NoProfile', '-NonInteractive', '-Command',
    '(New-Object -ComObject WScript.Shell).CreateShortcut($env:GH_LNK).TargetPath'],
    { timeout: 6000, env: { ...process.env, GH_LNK: lnk } });
  const t = (out || '').trim();
  return t || null;
}
function listLnk(dir, depth = 0, out = []) {
  if (depth > 3) return out;
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) listLnk(f, depth + 1, out);
    else if (/\.lnk$/i.test(e.name)) out.push(f);
  }
  return out;
}
// Returns { path, source } or null. source: setting | portable | searchDir | appPaths | startMenu | standard
function detectInfo(emuId, opts = {}) {
  const emu = EMULATORS.find(e => e.id === emuId);
  if (!emu) return null;
  const env = opts.env || process.env;
  const platform = opts.platform || process.platform;
  const exeNames = [...new Set(emu.candidates.map(c => parts(c).pop()))];
  // A manually downloaded emulator usually sits in a versioned folder the user never renamed
  // ("PPSSPP-v1.20.3-Windows-x64" in Downloads). Scan one level of subfolders whose name starts
  // with the emulator id, in addition to the fixed candidate layouts.
  const subPrefix = new RegExp('^' + emu.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const tryBases = (bases, source, withNames) => {
    for (const b of bases.filter(Boolean)) {
      for (const rel of emu.candidates) { const p = joinRel(b, rel); if (exists(p)) return { path: p, source }; }
      if (withNames) for (const n of exeNames) {
        for (const p of [path.join(b, n), path.join(b, emu.name, n), path.join(b, emu.id, n)]) if (exists(p)) return { path: p, source };
      }
      let subs; try { subs = fs.readdirSync(b, { withFileTypes: true }); } catch { subs = []; }
      for (const s of subs) {
        let dir = false; try { dir = s.isDirectory(); } catch { dir = false; }
        if (!dir || !subPrefix.test(s.name) || s.name.toLowerCase() === emu.id.toLowerCase() || s.name === emu.name) continue;
        for (const n of exeNames) { const p = path.join(b, s.name, n); if (exists(p)) return { path: p, source }; }
      }
    }
    return null;
  };
  // 1. portable folders next to the app
  const appDir = opts.appDir || env.PORTABLE_EXECUTABLE_DIR || (process.execPath ? path.dirname(process.execPath) : '');
  const portable = [];
  if (appDir) portable.push(appDir, path.join(appDir, 'emulators'), path.join(appDir, 'Emulators'), path.join(appDir, 'resources', 'Emulators'), path.dirname(appDir), path.join(path.dirname(appDir), 'Emulators'));
  let r = tryBases(portable, 'portable', true); if (r) return r;
  // 2. user-chosen search folders (also searched one level down)
  const sd = opts.searchDirs || [];
  const sdAll = [];
  for (const d of sd) { sdAll.push(d); try { for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) sdAll.push(path.join(d, e.name)); } catch {} }
  r = tryBases(sdAll, 'searchDir', true); if (r) return r;
  // 2b. Linux: PATH and the usual install folders (the bundled RetroArch is seeded from
  // bundled-emulators.json, so this stage is for copies the user installed himself).
  if ((opts.platform || process.platform) === 'linux') {
    const bin = linuxExec(LINUX_BIN[emu.id] || [emu.id], env);
    if (bin) return { path: bin, source: 'path' };
  }
  // 3. App Paths registry
  if (opts.reg || platform === 'win32') {
    const reg = opts.reg || defaultReg;
    for (const n of exeNames) for (const hive of ['HKLM', 'HKCU']) {
      const v = reg(`${hive}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${n}`);
      if (v && exists(v)) return { path: v, source: 'appPaths' };
    }
  }
  // 4. Start Menu shortcuts whose name matches the emulator
  if (opts.resolveLnk || platform === 'win32') {
    const resolve = opts.resolveLnk || defaultResolveLnk;
    const menus = [env.ProgramData && path.join(env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
      env.APPDATA && path.join(env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs')].filter(Boolean);
    const key = emu.name.toLowerCase();
    for (const m of menus) for (const lnk of listLnk(m)) {
      if (!path.basename(lnk).toLowerCase().includes(key)) continue;
      const t = resolve(lnk);
      if (t && exeNames.some(n => n.toLowerCase() === path.basename(t).toLowerCase()) && exists(t)) return { path: t, source: 'startMenu' };
    }
  }
  // 5. standard install folders
  const home = env.USERPROFILE || '';
  const std = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA, env.APPDATA, env.ProgramData,
    'C:\\', 'C:\\Emulators', 'D:\\Emulators', 'D:\\', home && path.join(home, 'Desktop'), home && path.join(home, 'Downloads'), home && path.join(home, 'Emulators')];
  return tryBases(std, 'standard', false);
}
function detect(emuId, opts = {}) {
  const o = { searchDirs: searchDirsOf(), ...opts };
  const r = detectInfo(emuId, o); return r ? r.path : null;
}

// ---------- detection speed tiers ----------
// Full detection (App Paths registry + Start Menu shortcut resolution) spawns reg.exe and
// powershell per emulator. Called synchronously from state()/preflight/launch it froze the
// whole window on real machines (AV scans every spawned process; a cold powershell start takes
// seconds) - the v1.3.6 "app hangs before any game launches" report. Hot paths now use the
// persisted cache plus an FS-only pass (no child processes at all); the full pass runs once in
// the background at startup, and on explicit user actions (the detect button, the doctor).
const POS_TTL = 6 * 60 * 60 * 1000; // found paths are re-validated with exists() anyway
const NEG_TTL = 60 * 1000;          // a miss expires fast so a manual install shows up within a minute
const detectCache = () => (ctx.store.detectCache || (ctx.store.detectCache = {}));
function cacheGet(emuId) {
  const e = detectCache()[emuId];
  if (!e) return undefined;
  if (Date.now() - (e.at || 0) >= (e.path ? POS_TTL : NEG_TTL)) return undefined;
  if (e.path && !exists(e.path)) return undefined; // moved or uninstalled since: re-probe
  return e.path || null;
}
function cachePut(emuId, p) { detectCache()[emuId] = { path: p || null, at: Date.now() }; }

// FS-only detection: portable folders, the user's search folders and the standard install
// spots (including versioned subfolders). No registry, no Start Menu, no child processes.
function detectFast(emuId, opts = {}) {
  const emu = EMULATORS.find(e => e.id === emuId);
  if (!emu) return null;
  // detectInfo's registry and Start Menu stages are gated on an injected probe or a win32
  // platform; a non-win32 platform with no probes leaves exactly the FS stages.
  const o = { searchDirs: searchDirsOf(), ...opts, platform: 'zg-fast' };
  delete o.reg; delete o.resolveLnk;
  const r = detectInfo(emuId, o); return r ? r.path : null;
}

// What the UI status board and state() may cost: settings, then cache. Never probes.
function statusPath(emuId) {
  const set = ((ctx.store.settings.emulators || {})[emuId] || {}).path;
  if (exists(set)) return set;
  const c = cacheGet(emuId);
  return c === undefined ? null : c;
}

function emulatorPath(emuId, opts) {
  const set = ((ctx.store.settings.emulators || {})[emuId] || {}).path;
  if (exists(set)) return set;
  // Injected probes (unit tests, the doctor) keep the full sync semantics they ask for.
  if (opts && (opts.reg || opts.resolveLnk)) { const r = detectInfo(emuId, { searchDirs: searchDirsOf(), ...opts }); return r ? r.path : null; }
  const c = cacheGet(emuId);
  if (c !== undefined) return c;
  const p = detectFast(emuId, opts);
  if (!opts || !opts.noCache) cachePut(emuId, p);
  return p;
}

// Full detection without blocking the event loop (async reg/powershell twins).
async function detectInfoAsync(emuId, opts = {}) {
  if (opts.reg || opts.resolveLnk) return detectInfo(emuId, opts); // injected sync probes stay sync
  const platform = opts.platform || process.platform;
  if (platform !== 'win32') return detectInfo(emuId, opts); // reg/lnk stages are win32-only anyway
  const emu = EMULATORS.find(e => e.id === emuId);
  if (!emu) return null;
  const fast = detectFast(emuId, opts); // FS stages first
  if (fast) return { path: fast, source: 'fast' };
  const env = opts.env || process.env;
  const exeNames = [...new Set(emu.candidates.map(c => parts(c).pop()))];
  for (const n of exeNames) for (const hive of ['HKLM', 'HKCU']) {
    const v = await regQueryAsync(`${hive}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${n}`);
    if (v && exists(v)) return { path: v, source: 'appPaths' };
  }
  const menus = [env.ProgramData && path.join(env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    env.APPDATA && path.join(env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs')].filter(Boolean);
  const key = emu.name.toLowerCase();
  for (const m of menus) for (const lnk of listLnk(m)) {
    if (!path.basename(lnk).toLowerCase().includes(key)) continue;
    const t = await resolveLnkAsync(lnk);
    if (t && exeNames.some(n => n.toLowerCase() === path.basename(t).toLowerCase()) && exists(t)) return { path: t, source: 'startMenu' };
  }
  return null;
}
async function detectAsync(emuId, opts = {}) {
  const o = { searchDirs: searchDirsOf(), ...opts };
  const r = await detectInfoAsync(emuId, o);
  if (r) cachePut(emuId, r.path);
  return r ? r.path : null;
}
// One background pass over every emulator without a configured path. Runs after startup and
// fills the persisted cache; the renderer is told to re-read state when anything changed.
async function refreshDetection(opts = {}) {
  let changed = false;
  for (const e of EMULATORS) {
    if ((((ctx.store.settings.emulators || {})[e.id] || {}).path)) continue;
    const had = cacheGet(e.id);
    let p = null;
    try { p = await detectAsync(e.id, opts); } catch { p = null; }
    if ((had || null) !== (p || null)) changed = true;
    if (had === undefined || (had || null) !== (p || null)) cachePut(e.id, p);
  }
  if (changed) { try { require('./storage').save(); } catch { /* persist is best effort */ } }
  return changed;
}

// ---------- RetroArch cores ----------
function readCfgValue(file, key) {
  let txt; try { txt = fs.readFileSync(file, 'utf8'); } catch { return null; }
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
    if (m && m[1] === key) return m[2];
  }
  return null;
}
function coresDir(exe, opts = {}) {
  const env = opts.env || process.env;
  const dir = path.dirname(exe);
  const cfgs = [path.join(dir, 'retroarch.cfg'), ...require('./platform').retroarchConfigDirs(env, opts.platform).map(d => path.join(d, 'retroarch.cfg'))].filter(Boolean);
  for (const c of cfgs) {
    let v = readCfgValue(c, 'libretro_directory');
    if (!v || v === 'default') continue;
    if (v.startsWith(':')) v = joinRel(dir, v.replace(/^:[\\/]*/, ''));
    else if (!path.isAbsolute(v) && !/^[A-Za-z]:[\\/]/.test(v)) v = joinRel(dir, v);
    return v;
  }
  return path.join(dir, 'cores');
}
// Restored cores live in userData\Cores (see handlers/core-restore.js): writable without admin rights and
// kept across app updates, unlike resources\Emulators inside the install folder. Prefer it when present.
function userCoresDir(opts = {}) {
  if (opts.userCoresDir) return opts.userCoresDir;
  if (process.env.GH_USERDATA) return path.join(process.env.GH_USERDATA, 'Cores'); // same lazy pattern as storage/kv
  try { const { app } = require('electron'); if (app && typeof app.getPath === 'function') return path.join(app.getPath('userData'), 'Cores'); } catch { /* not under Electron (unit tests) */ }
  return null;
}
function corePath(sys, exe, opts = {}) {
  if (!sys.core || !exe) return '';
  const ucd = userCoresDir(opts);
  const coreName = require('./platform').coreFile(sys.core, opts.platform);
  if (ucd) { const p = path.join(ucd, coreName); if (exists(p)) return p; }
  return path.join(coresDir(exe, opts), coreName);
}
function listCores(exe, opts) {
  try { return fs.readdirSync(coresDir(exe, opts)).filter(f => require('./platform').isCoreFile(f, opts && opts.platform)); } catch { return []; }
}

// ---------- PS1 without a BIOS (HLE mode) ----------
// RetroArch's PCSX-ReARMed core ships an official HLE BIOS fallback (docs.libretro.com: pcsx_rearmed_bios Auto|HLE)
// and reads .chd. The docs warn HLE lowers compatibility, so DuckStation + a real BIOS takes over the moment
// one exists; HLE is the DEFAULT (settings.systems.ps1.hleMode !== false) so a stock install needs no BIOS.
// The BIOS page toggle (hleMode false/true) forces BIOS-file mode or back.
const PS1_HLE = { emulator: 'retroarch', core: 'pcsx_rearmed_libretro.dll', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'] };
// gameId: a per-game override in meta (true = force HLE, false = force BIOS-file mode) wins over the system toggle.
function hleModeOn(sysId, settings, gameId) {
  if (sysId !== 'ps1') return false;
  if (gameId && typeof ((ctx.store.meta || {})[gameId] || {}).hleMode === 'boolean') return ctx.store.meta[gameId].hleMode;
  const set = settings || ctx.store.settings;
  return ((((set || {}).systems || {}).ps1) || {}).hleMode !== false;
}

// ---------- PS2 without a BIOS (Play! mode) ----------
// Play! (jpd002/Play-, purei.org) ships a built-in HLE BIOS - its README states an external BIOS file is
// "not necessary or possible" - and reads ISO/BIN+CUE/CHD (CD and DVD)/CSO/ISZ/MDS. CLI verified against the
// README: --disc "<image>" boots, --fullscreen for fullscreen. Compatibility is far below PCSX2 (their own
// tracker reports roughly a quarter of the library fully playable), so this is an optional mode the user
// turns on from the BIOS page (settings.systems.ps2.playMode); PCSX2 + his own BIOS stays the default and
// takes back over automatically the moment a BIOS file is imported.
const PS2_PLAY = { emulator: 'play', args: ['--disc', '{rom}', '{fullscreen}'], fullscreenArg: ['--fullscreen'] };
function playModeOn(sysId, settings) {
  if (sysId !== 'ps2') return false;
  const set = settings || ctx.store.settings;
  return !!((((set || {}).systems || {}).ps2) || {}).playMode;
}

function effectiveSys(sys, settings, gameId) {
  if (!sys) return sys;
  if (!sys.bios) return sys; // already an effective no-BIOS view (HLE/Play!) or a BIOS-less system
  if (hleModeOn(sys.id, settings, gameId)) {
    const b = biosFor(sys, settings || ctx.store.settings);
    if (b.found === 0) return { ...sys, ...PS1_HLE, bios: null }; // DuckStation returns as soon as a real BIOS exists
    return sys;
  }
  if (playModeOn(sys.id, settings)) {
    const b = biosFor(sys, settings || ctx.store.settings);
    if (b.found === 0) return { ...sys, ...PS2_PLAY, bios: null }; // PCSX2 returns as soon as a real BIOS exists
  }
  return sys;
}
// RetroArch keeps core options in retroarch-core-options.cfg next to its retroarch.cfg.
function cfgDirFor(exe, opts = {}) {
  const env = opts.env || process.env;
  const dir = path.dirname(exe);
  if (exists(path.join(dir, 'retroarch.cfg'))) return dir;
  for (const d of require('./platform').retroarchConfigDirs(env, opts.platform)) if (exists(path.join(d, 'retroarch.cfg'))) return d;
  return dir;
}
function ensureHleCoreOption(exe, opts = {}) {
  try {
    const file = path.join(cfgDirFor(exe, opts), 'retroarch-core-options.cfg');
    let txt = ''; try { txt = fs.readFileSync(file, 'utf8'); } catch { /* first run */ }
    const line = 'pcsx_rearmed_bios = "HLE"';
    if (/^\s*pcsx_rearmed_bios\s*=/m.test(txt)) txt = txt.replace(/^\s*pcsx_rearmed_bios\s*=.*$/m, line);
    else txt = (txt && !txt.endsWith('\n') ? txt + '\n' : txt) + line + '\n';
    require('./lib/atomic-write').writeFileAtomic(file, txt);
    return true;
  } catch { return false; }
}

// rpcs3 libretro core options for smooth play and fast compiling on a capable PC.
// Keys and label values from the official list at docs.libretro.com/library/rpcs3/.
// Written when the key is absent or still at the core's default; a value he changed in
// RetroArch's own menu is kept.
const PS3_CORE_OPTIONS = [
  // [key, tuned value, core default]
  ['rpcs3_renderer', 'Vulkan', 'Vulkan'],
  ['rpcs3_shader_mode', 'Async with Shader Interpreter (no stalls)', 'Async (Recommended)'],
  ['rpcs3_multithreaded_rsx', 'ON', 'OFF'],
  ['rpcs3_async_texture_streaming', 'ON', 'OFF'],
  ['rpcs3_llvm_precompilation', 'ON', 'ON'],
  // Auto = every CPU thread compiles (the official default; the community consensus for the
  // fastest first compile). The earlier 1.4.4 value 8 capped mid/high CPUs; migrate it too.
  ['rpcs3_llvm_threads', 'Auto', 'Auto', '8'],
  ['rpcs3_shader_compiler_threads', 'Auto', 'Auto', '8'],
  ['rpcs3_spu_loop_detection', 'ON', 'OFF'],
  ['rpcs3_use_rebar', 'OFF', 'ON'], // no resizable BAR before RTX 30 / RX 6000
  // Online: RPCN is RPCS3's official free PSN replacement (server np.rpcs3.net, Emu/NP/rpcn_config.h).
  ['rpcs3_network_enabled', 'ON', 'OFF'],
  ['rpcs3_psn_status', 'RPCN', 'OFF'],
];
function ensurePs3CoreOptions(exe, opts = {}) {
  try {
    const file = path.join(cfgDirFor(exe, opts), 'retroarch-core-options.cfg');
    let txt = ''; try { txt = fs.readFileSync(file, 'utf8'); } catch { /* first run */ }
    for (const [k, tuned, dflt, prev] of PS3_CORE_OPTIONS) {
      const line = k + ' = "' + tuned + '"';
      const re = new RegExp('^\\s*' + k + '\\s*=\\s*"([^"]*)".*$', 'm');
      const cur = re.exec(txt);
      if (!cur) txt = (txt && !txt.endsWith('\n') ? txt + '\n' : txt) + line + '\n';
      // Migrate when the file still holds the core default or a value an older release tuned.
      else if (cur[1] === dflt || (prev && cur[1] === prev)) txt = txt.replace(re, line);
    }
    require('./lib/atomic-write').writeFileAtomic(file, txt);
    return true;
  } catch { return false; }
}

// Hide the RetroArch layer so a launch looks like the game itself opening (user's 1.4.5 ask,
// official config keys only, same user-edits-win rule as the PS3 core options):
// no menu/start screen, no on-screen widget notifications, no window decorations (the game
// runs fullscreen anyway), no load-content animation. What these keys CANNOT hide, by design:
// the process name in Task Manager and the RetroArch window title/icon during the split second
// the window opens - renaming the exe or patching its resources is not an official option.
const RETROARCH_STEALTH_CFG = [
  // [key, tuned value, RetroArch default]
  ['video_window_show_decorations', 'false', 'true'],
  ['rgui_show_start_screen', 'false', 'true'],
  ['menu_show_load_content_animation', 'false', 'true'],
  ['menu_enable_widgets', 'false', 'true'],
  ['notification_show_autoconfig', 'false', 'true'],
  ['notification_show_remap_load', 'false', 'true'],
  ['notification_show_config_override_load', 'false', 'true'],
  ['notification_show_patch_applied', 'false', 'true'],
  ['notification_show_refresh_rate', 'false', 'true'],
  ['notification_show_fast_forward', 'false', 'true'],
  ['notification_show_set_initial_disk', 'false', 'true'],
  ['notification_show_cheats_applied', 'false', 'true'],
];
function ensureStealthConfig(exe, opts = {}) {
  try {
    const file = path.join(cfgDirFor(exe, opts), 'retroarch.cfg');
    let txt = ''; try { txt = fs.readFileSync(file, 'utf8'); } catch { /* first run */ }
    for (const [k, tuned, dflt] of RETROARCH_STEALTH_CFG) {
      const line = k + ' = "' + tuned + '"';
      const re = new RegExp('^\\s*' + k + '\\s*=\\s*"([^"]*)".*$', 'm');
      const cur = re.exec(txt);
      if (!cur) txt = (txt && !txt.endsWith('\n') ? txt + '\n' : txt) + line + '\n';
      else if (cur[1] === dflt) txt = txt.replace(re, line);
    }
    // RetroArch's own menu renders Arabic glyph runs garbled with the bundled assets
    // (owner decision 2026-11-28): force the menu language to English (enum 0) on every
    // launch, unconditionally - a previous seeded value, a user edit, or a fresh config's
    // OS-locale auto-detect must not be able to bring the broken rendering back.
    {
      const re = /^\s*user_language\s*=\s*"[^"]*".*$/m;
      const line = 'user_language = "0"';
      if (re.test(txt)) txt = txt.replace(re, line);
      else txt = (txt && !txt.endsWith('\n') ? txt + '\n' : txt) + line + '\n';
    }
    require('./lib/atomic-write').writeFileAtomic(file, txt);
    return true;
  } catch { return false; }
}

// ---------- args ----------
function buildArgs(sys, game, exe, opts) {
  const alt = hleModeOn(sys.id, undefined, game && game.id) || playModeOn(sys.id);
  if (alt) sys = effectiveSys(sys, undefined, game && game.id);
  const cfg = (ctx.store.settings.systems || {})[sys.id] || {};
  const tpl = alt ? sys.args : (game.args && game.args.length ? game.args : (cfg.args && cfg.args.length ? cfg.args : sys.args));
  const core = corePath(sys, exe, opts);
  const pgFs = game && game.id && ((ctx.store.settings.graphicsPerGame || {})[game.id] || {}).fullscreen;
  const full = typeof pgFs === 'boolean' ? pgFs : !!ctx.store.settings.fullscreen;
  const args = [];
  for (const a of tpl) {
    if (a === '{fullscreen}') { if (full && sys.fullscreenArg) args.push(...sys.fullscreenArg); continue; }
    // split() join() avoids "$&"-style replacement patterns in paths
    args.push(a.split('{rom}').join(game.path).split('{core}').join(core));
  }
  return args;
}
// Windows-style quoting, for display only (launch always uses an args array).
function quoteArg(a) {
  a = String(a);
  if (a !== '' && !/[\s"]/.test(a)) return a;
  return '"' + a.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1') + '"';
}
const formatCommand = (exe, args) => [exe, ...args].map(quoteArg).join(' ');

// Safe --help probe: array args, short timeout, output capped. Never run automatically.
function parseHelp(text) {
  const flags = new Set();
  for (const m of String(text || '').matchAll(/(?:^|[\s,|\[(])(--?[A-Za-z][A-Za-z0-9-]*)/g)) flags.add(m[1]);
  const has = (...n) => n.some(x => flags.has(x));
  return { flags: [...flags].sort(), hasBatch: has('-batch', '--batch', '-b'), hasFullscreen: has('-fullscreen', '--fullscreen', '-f'),
    hasNoGui: has('-nogui', '--nogui'), hasExec: has('-e', '--exec') };
}
function probeHelp(exe, opts = {}) {
  if (!exists(exe)) return { ok: false, reason: 'exe_missing', flags: [] };
  try {
    const run = opts.spawnSync || cp.spawnSync;
    const r = run(exe, ['--help'], { encoding: 'utf8', timeout: opts.timeout || 5000, windowsHide: true, maxBuffer: 256 * 1024 });
    const text = String(r.stdout || '') + '\n' + String(r.stderr || '');
    if (r.error) return { ok: false, reason: 'probe_failed', flags: [] };
    return { ok: true, ...parseHelp(text.slice(0, 64 * 1024)) };
  } catch { return { ok: false, reason: 'probe_failed', flags: [] }; }
}

// ---------- BIOS ----------
function biosFor(sys, settings) {
  const dir = ((settings || ctx.store.settings).systems || {})[sys.id]?.biosDir;
  let found = [];
  if (dir && exists(dir)) { try { found = fs.readdirSync(dir).filter(f => sys.bios.pattern.test(f)); } catch {} }
  return { dir: dir || '', found: found.length, files: found.slice(0, 8), required: sys.bios.required };
}
function biosStatus(settings) {
  const res = {};
  for (const sys of SYSTEMS) { if (!sys.bios || !isEnabled(sys, settings)) continue; res[sys.id] = biosFor(sys, settings); }
  return res;
}

// ---------- doctor ----------
// reason keys (translate in the UI as doctor_<key>): enabled, emu_missing, core_missing, roms_unset, roms_missing, bios_unset, bios_missing, ok
function checkSystem(sys, settings, opts = {}) {
  const set = settings || ctx.store.settings;
  sys = effectiveSys(sys, set);
  const cfg = (set.systems || {})[sys.id] || {};
  const emu = EMULATORS.find(e => e.id === sys.emulator);
  const exeSet = ((set.emulators || {})[sys.emulator] || {}).path;
  const exe = exists(exeSet) ? exeSet : detect(sys.emulator, { searchDirs: searchDirsOf(set), ...opts });
  const checks = [];
  const add = (id, ok, reason, extra) => checks.push({ id, ok, reason: ok ? 'ok' : reason, ...extra });
  add('emulator', !!exe, 'emu_missing', { name: emu ? emu.name : sys.emulator, path: exe || '' });
  if (sys.core) {
    const cp_ = exe ? corePath(sys, exe, opts) : '';
    add('core', !!exe && exists(cp_), exe ? 'core_missing' : 'emu_missing', { core: sys.core, path: cp_ });
  }
  const roms = cfg.romsDir;
  add('games', !!roms && exists(roms), roms ? 'roms_missing' : 'roms_unset', { path: roms || '' });
  if (sys.bios) {
    const b = biosFor(sys, set);
    const okBios = b.found > 0;
    const c = { id: 'bios', ok: okBios || !sys.bios.required, reason: okBios ? 'ok' : (sys.bios.required ? (b.dir ? 'bios_missing' : 'bios_unset') : 'ok'),
      required: sys.bios.required, found: b.found, files: b.files, dir: b.dir };
    if (!okBios && !sys.bios.required) c.note = b.dir ? 'bios_missing' : 'bios_unset';
    checks.push(c);
  }
  let preview = '';
  try { preview = formatCommand(exe || (emu ? emu.name + '.exe' : sys.emulator), buildArgs(sys, { path: path.join(roms || '<games>', '<game>') }, exe || 'emulator.exe', opts)); } catch {}
  const bad = checks.find(c => !c.ok);
  return { id: sys.id, emulator: sys.emulator, ok: !bad, reason: bad ? bad.reason : 'ok', failed: checks.filter(c => !c.ok).map(c => c.id),
    verified: sys.verified !== false, checks, preview };
}
function runDoctor(settings, opts) {
  const set = settings || ctx.store.settings;
  return { at: Date.now(), systems: enabledSystems(SYSTEMS, set).map(s => checkSystem(s, set, opts)),
    disabled: SYSTEMS.filter(s => !isEnabled(s, set)).map(s => s.id) };
}

module.exports = { detect, detectInfo, detectFast, detectAsync, detectInfoAsync, statusPath, refreshDetection, cachePut, cacheGet, emulatorPath, buildArgs, biosFor, biosStatus, isEnabled, enabledSystems, searchDirsOf,
  coresDir, corePath, userCoresDir, listCores, quoteArg, formatCommand, parseHelp, probeHelp, checkSystem, runDoctor,
  hleModeOn, playModeOn, effectiveSys, ensureHleCoreOption, ensurePs3CoreOptions, PS3_CORE_OPTIONS, ensureStealthConfig, RETROARCH_STEALTH_CFG, cfgDirFor, PS1_HLE, PS2_PLAY };
