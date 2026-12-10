'use strict';
// PS3 diagnostics: one place that reads every fact a black screen depends on, so a report names
// facts instead of guesses. Read-only, except saveRunTails() and report(), which write plain text
// files for the user to send.
//
// Paths follow the core's own documentation (docs.libretro.com/library/rpcs3/): everything the core
// reads and writes lives in <RetroArch>/system/rpcs3/ laid out the standalone way, the core's own log
// is rpcs3_detailed.log there, and a core crash writes <RetroArch>/saves/rpcs3_libretro_crash.log.
//
// Linux port of main/ps3-diag.js from the Windows build, with two deliberate differences:
//  - the path resolver is this repo's own (lib/emu-bios-wire.raSystemDir + emulators.cfgDirFor), not
//    the Windows lib/ra-paths, so nothing here guesses a path a second way;
//  - the isolation ladder (ps3-stage) and the remembered hang (ctx.store) are not ported yet, so
//    `stage` and `hang` are reported as null instead of being invented.
const fs = require('fs');
const path = require('path');

const CORE = 'rpcs3_libretro.dll';
// The core options that decide whether anything reaches the screen.
const OPT_KEYS = ['rpcs3_renderer', 'rpcs3_shader_mode', 'rpcs3_resolution_scale', 'rpcs3_shader_quality',
  'rpcs3_multithreaded_rsx', 'rpcs3_async_texture_streaming', 'rpcs3_use_rebar', 'rpcs3_llvm_threads',
  'rpcs3_shader_compiler_threads'];
// Frontend keys that decide how a core's frame reaches the screen.
const CFG_KEYS = ['video_driver', 'video_fullscreen', 'video_threaded', 'video_vsync', 'system_directory', 'log_to_file'];

const sizeOf = (f) => { try { const s = fs.statSync(f); return s.isFile() ? s.size : -1; } catch { return -1; } };
const readText = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };

// Last `bytes` of a file as text. These logs are written while a game runs and can reach tens of
// megabytes, so the tail is read directly instead of the whole file.
function tailText(file, bytes) {
  try {
    const st = fs.statSync(file);
    if (!st.isFile() || !st.size) return '';
    const want = Math.min(st.size, Math.max(1024, bytes || 65536));
    const start = st.size - want;
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(want);
      fs.readSync(fd, buf, 0, want, start);
      return buf.toString('utf8');
    } finally { fs.closeSync(fd); }
  } catch { return ''; }
}
function lastLines(file, n, bytes) {
  return tailText(file, bytes || 65536).split(/\r?\n/).map((s) => s.replace(/\s+$/, '')).filter(Boolean).slice(-(n || 40));
}
function cfgVal(txt, key) {
  const m = new RegExp('^[ \\t]*' + key + '[ \\t]*=[ \\t]*"([^"]*)"', 'm').exec(String(txt || ''));
  return m ? m[1] : null;
}

// Where the RetroArch route keeps everything. Returns { ok:false } when RetroArch is not set up, so
// every caller can stay quiet instead of guessing a path. `exeOverride` exists for the tests and the
// doctor, which know the binary without asking the detection cache.
function paths(exeOverride) {
  let exe = exeOverride || '';
  if (!exe) { try { exe = require('./emulators').emulatorPath('retroarch'); } catch { exe = ''; } }
  if (!exe) return { ok: false, reason: 'no-retroarch' };
  const raDir = path.dirname(exe);
  let sysDir = path.join(raDir, 'system');
  try { sysDir = require('./lib/emu-bios-wire').raSystemDir(exe); } catch { /* keep the plain default */ }
  let cfgDir = raDir;
  let coreFile = '';
  try {
    const emu = require('./emulators');
    cfgDir = emu.cfgDirFor(exe);
    coreFile = emu.corePath({ core: CORE }, exe);
  } catch { /* the defaults above are still honest */ }
  const coreDir = path.join(sysDir, 'rpcs3');
  return { ok: true, exe, raDir, sysDir, cfgDir, coreFile, coreDir };
}

function logFiles(p) {
  return [
    { label: 'core log (rpcs3_detailed.log)', file: path.join(p.coreDir, 'rpcs3_detailed.log') },
    { label: 'core crash log', file: path.join(p.raDir, 'saves', 'rpcs3_libretro_crash.log') },
    { label: 'retroarch.log (config folder)', file: path.join(p.cfgDir, 'retroarch.log') },
    { label: 'retroarch.log (logs folder)', file: path.join(p.cfgDir, 'logs', 'retroarch.log') },
    { label: 'retroarch.log (app folder)', file: path.join(p.raDir, 'logs', 'retroarch.log') },
  ];
}

// Everything the app can know about the PS3 route on this machine right now.
function env(opts) {
  const p = paths(opts && opts.exe);
  if (!p.ok) return { ok: false, reason: p.reason };
  const fw = require('./ps3-firmware');
  let installed = { installed: false, version: null };
  try { installed = fw.readInstalled(p.coreDir) || installed; } catch { /* not installed */ }
  const staged = sizeOf(path.join(p.coreDir, 'PS3UPDAT.PUP'));
  const stagedTop = sizeOf(path.join(p.sysDir, 'PS3UPDAT.PUP'));
  const cfgTxt = readText(path.join(p.cfgDir, 'retroarch.cfg'));
  const optTxt = readText(path.join(p.cfgDir, 'retroarch-core-options.cfg'));
  const cfg = {};
  for (const k of CFG_KEYS) { const v = cfgVal(cfgTxt, k); if (v != null) cfg[k] = v; }
  const opts2 = {};
  for (const k of OPT_KEYS) { const v = cfgVal(optTxt, k); if (v != null) opts2[k] = v; }
  let pergame = [];
  try { pergame = fs.readdirSync(path.join(p.coreDir, 'config', 'custom_configs')).filter((f) => /^config_.+\.yml$/.test(f)).sort(); } catch { /* none */ }
  const logs = logFiles(p).map((l) => ({ label: l.label, bytes: sizeOf(l.file) })).filter((l) => l.bytes > 0);
  return {
    ok: true, exe: p.exe, sysDir: p.sysDir, coreDir: p.coreDir, cfgDir: p.cfgDir, stage: null, hang: null,
    coreBytes: sizeOf(p.coreFile),
    fw: { installed: !!installed.installed, version: installed.version || '', staged: staged > 0 ? staged : 0, stagedTop: stagedTop > 0 ? stagedTop : 0 },
    cfg, opts: opts2, pergame, logs,
  };
}

// One log line at every PS3 launch: the state of the things that can produce a black screen.
// Key names avoid applog's dropped keys (path/file/name/dir), which is why it is 'cfgdir' not 'dir'.
function logEnv(opts) {
  try {
    const e = env(opts);
    const applog = require('./applog');
    if (!e.ok) { applog.log('ps3.env', { ready: 'no', why: e.reason }); return e; }
    const optStr = OPT_KEYS.map((k) => k.replace(/^rpcs3_/, '') + '=' + (e.opts[k] == null ? 'unset' : e.opts[k])).join(',');
    applog.log('ps3.env', {
      core: e.coreBytes > 0 ? 'yes(' + Math.round(e.coreBytes / 1048576) + 'MB)' : 'MISSING',
      fw: e.fw.installed ? 'installed ' + (e.fw.version || '?') : (e.fw.staged ? 'staged ' + Math.round(e.fw.staged / 1048576) + 'MB' : 'NONE'),
      driver: e.cfg.video_driver || 'unset',
      threaded: e.cfg.video_threaded || 'unset',
      opts: optStr,
      pergame: e.pergame.length ? String(e.pergame.length) : 'none',
      cfgdir: e.cfgDir,
    });
    return e;
  } catch { return { ok: false, reason: 'failed' }; }
}

// The last lines the core itself wrote. Empty when it never ran.
function coreLogTail(n, opts) {
  try {
    const p = paths(opts && opts.exe);
    if (!p.ok) return [];
    return lastLines(path.join(p.coreDir, 'rpcs3_detailed.log'), n || 30);
  } catch { return []; }
}

// On Linux the user's name lives in /home/<name>, so that is what gets redacted. Nothing else is
// rewritten: the report has to stay readable to be useful.
const REDACT = (s) => String(s == null ? '' : s).replace(/\/home\/[^/\s]+/g, '~');

function section(title, lines) {
  const arr = Array.isArray(lines) ? lines : (lines && typeof lines === 'object' ? Object.entries(lines).map(([k, v]) => k + '=' + v) : []);
  return `---- ${title} (${arr.length} lines) ----\n` + (arr.length ? arr.join('\n') : '(empty)');
}

// Everything the emulator and the core said during the last PS3 session, kept in one file so a
// black screen leaves a trace without the user hunting for logs. Written on every PS3 session end.
function saveRunTails(extra, opts) {
  try {
    const applog = require('./applog');
    const outDir = applog.dir();
    if (!outDir) return { ok: false, reason: 'no-log-dir' };
    const p = paths(opts && opts.exe);
    const coreLog = path.join(p.coreDir || '', 'rpcs3_detailed.log');
    const body = [section('last PS3 run', extra),
      section('core log', tailText(coreLog, 131072) ? lastLines(coreLog, 200) : []),
      section('retroarch.log', logFiles(p).filter((l) => /retroarch\.log/.test(l.label) && sizeOf(l.file) > 0).flatMap((l) => lastLines(l.file, 80))),
      section('core crash log', lastLines(path.join(p.raDir || '', 'saves', 'rpcs3_libretro_crash.log'), 80))].join('\n');
    const f = path.join(outDir, 'ps3-last-run.txt');
    fs.writeFileSync(f, REDACT(body));
    return { ok: true, file: f, bytes: fs.statSync(f).size };
  } catch { return { ok: false, reason: 'failed' }; }
}

// One text file for the user to send: the environment, the core options in effect, the per-game
// configs, and the tails of every log that exists.
function report(opts) {
  try {
    const applog = require('./applog');
    const outDir = applog.dir();
    if (!outDir) return { ok: false, reason: 'no-log-dir' };
    const e = env(opts);
    let version = '';
    try { version = require('electron').app.getVersion(); } catch { version = ''; }
    const head = ['Zaman Games - PS3 report', 'created: ' + applog.stamp(), 'app version: ' + version];
    if (!e.ok) head.push('retroarch: NOT SET UP (' + e.reason + ')');
    else {
      head.push('retroarch: ' + e.exe);
      head.push('system folder: ' + e.sysDir);
      head.push('core rpcs3_libretro: ' + (e.coreBytes > 0 ? e.coreBytes + ' bytes' : 'MISSING'));
      head.push('firmware: ' + (e.fw.installed ? 'installed, version ' + (e.fw.version || 'unknown') : 'not installed')
        + ' | staged PUP in system/rpcs3: ' + (e.fw.staged ? Math.round(e.fw.staged / 1048576) + ' MB' : 'none')
        + ' | staged PUP in system: ' + (e.fw.stagedTop ? Math.round(e.fw.stagedTop / 1048576) + ' MB' : 'none'));
      head.push('retroarch.cfg: ' + CFG_KEYS.map((k) => k + '=' + (e.cfg[k] == null ? 'unset' : e.cfg[k])).join(' '));
      head.push('core options: ' + OPT_KEYS.map((k) => k + '=' + (e.opts[k] == null ? 'unset' : e.opts[k])).join(' '));
      head.push('per-game configs: ' + (e.pergame.length ? e.pergame.join(' ') : 'none'));
      head.push('logs found: ' + (e.logs.length ? e.logs.map((l) => l.label + ' ' + l.bytes + 'B').join(' | ') : 'none'));
    }
    const p = e.ok ? paths(opts && opts.exe) : { ok: false };
    try { for (const l of require('./paths-cleanup').lines()) head.push('[leftovers] ' + l); } catch { /* no cleanup report */ }
    const body = [head.join('\n')];
    if (p.ok) {
      body.push(section('core log (last 120 lines)', lastLines(path.join(p.coreDir, 'rpcs3_detailed.log'), 120)));
      body.push(section('core crash log', lastLines(path.join(p.raDir, 'saves', 'rpcs3_libretro_crash.log'), 60)));
      for (const l of logFiles(p).filter((x) => /retroarch\.log/.test(x.label) && sizeOf(x.file) > 0)) body.push(section(l.label, lastLines(l.file, 80)));
      const lastRun = path.join(outDir, 'ps3-last-run.txt');
      if (sizeOf(lastRun) > 0) body.push(section('last PS3 session (saved at exit)', lastLines(lastRun, 200, 131072)));
    }
    const f = path.join(outDir, 'zamangames-ps3-report.txt');
    fs.writeFileSync(f, REDACT(body.join('\n\n')) + '\n');
    return { ok: true, file: f, bytes: fs.statSync(f).size };
  } catch { return { ok: false, reason: 'failed' }; }
}

module.exports = { paths, env, logEnv, coreLogTail, saveRunTails, report, CORE, OPT_KEYS, CFG_KEYS,
  _internals: { tailText, lastLines, cfgVal, logFiles, section, REDACT, sizeOf } };
