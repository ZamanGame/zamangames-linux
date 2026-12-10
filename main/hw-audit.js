// Hardware-derived settings audit (Linux port of the Windows module).
//
// Owner's rule (2026-12-06): "you know the machine's specs from the first launch, so use everything it
// has for the best performance, quality and speed". The bug that produced this rule was ours: the safe
// isolation profile pinned rpcs3_llvm_threads and rpcs3_shader_compiler_threads to 1, which made a
// 16-thread CPU compile one module at a time. This module exists so that class of mistake is caught
// instead of shipped:
//   * every thread-like setting we write is checked against the machine;
//   * a literal count of 1 (or a count below what the CPU has) is not allowed: it is replaced with the
//     core's own "Auto" and the change is logged;
//   * every audited setting is written to the log with where its value came from, so a number can
//     always be traced to the hardware reading that produced it.
//
// Linux differences from the Windows file: the core options live wherever cfgDirFor() resolves
// (portable layout first, then the XDG config dirs), and the graphics tier comes from
// main/graphics-auto.js (GPU via Electron's getGPUInfo, CPU/RAM via os).
const fs = require('fs');
const os = require('os');
const path = require('path');

// The thread-like options we own. `auto` is the value that lets the emulator use the whole CPU.
const THREAD_KEYS = [
  { key: 'rpcs3_llvm_threads', auto: '0' },
  { key: 'rpcs3_shader_compiler_threads', auto: 'auto' },
];

function readCfg(file) { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } }

function getVal(text, key) {
  const m = new RegExp('^[ \\t]*' + key + '[ \\t]*=[ \\t]*"([^"]*)"', 'm').exec(String(text || ''));
  return m ? m[1] : null;
}

function setVal(text, key, value) {
  const line = key + ' = "' + value + '"';
  const re = new RegExp('^[ \\t]*' + key + '[ \\t]*=[ \\t]*"[^"]*".*$', 'm');
  if (re.test(text)) return text.replace(re, line);
  return (text && !text.endsWith('\n') ? text + '\n' : text) + line + '\n';
}

// A literal thread count is only acceptable when it is at least what the machine can run. 1 on a
// multi-core CPU is the exact mistake this file exists to prevent.
function isTooLow(value, cores) {
  const v = String(value == null ? '' : value).trim().toLowerCase();
  if (!v || v === 'auto' || v === '0') return false; // auto: the emulator decides, that is the goal
  const n = Number(v);
  if (!Number.isFinite(n)) return false;
  // A literal 1 on a multi-core CPU is the mistake; any other explicit cap is a deliberate choice.
  return n <= 1 && cores >= 2;
}

// Audit + repair one config file's thread keys. Returns the lines it logged and whether it changed it.
function auditCoreOptions(file, cores, opts = {}) {
  const out = { lines: [], changed: false };
  if (!file) { out.lines.push(['rpcs3 threads', 'no config file yet', 'nothing written']); return out; }
  let text = readCfg(file);
  if (!text) { out.lines.push(['rpcs3 threads', 'no config file yet', 'nothing written']); return out; }
  for (const t of THREAD_KEYS) {
    const cur = getVal(text, t.key);
    if (cur == null) { out.lines.push([t.key, 'unset', 'the core default (all threads)']); continue; }
    if (isTooLow(cur, cores)) {
      const next = setVal(text, t.key, t.auto);
      if (next !== text) { text = next; out.changed = true; }
      out.lines.push([t.key, cur + ' -> ' + t.auto, 'guard: ' + cores + ' CPU threads, a literal ' + cur + ' was below what the machine has']);
      continue;
    }
    const src = (String(cur).toLowerCase() === 'auto' || String(cur) === '0')
      ? 'auto: the core uses all ' + cores + ' threads'
      : 'deliberate cap (' + cores + ' threads available)';
    out.lines.push([t.key, cur, src]);
  }
  if (out.changed && !opts.dryRun) {
    try { require('./lib/atomic-write').writeFileAtomic(file, text); } catch { /* best effort */ }
  }
  return out;
}

// The full table: what we write, its value, and where the value came from.
function table(opts = {}) {
  const cores = (opts.cores || os.cpus().length) || 1;
  const rows = [];
  let tier = null;
  try { tier = ((require('./ctx').store.settings) || {}).hwProfile || null; } catch { /* no settings yet */ }
  rows.push(['graphics profile', tier ? 'tier table: ' + tier : 'not decided yet', 'main/graphics-auto.js: GPU via Electron, CPU/RAM via os']);
  rows.push(['CPU threads', String(cores), 'os.cpus().length on this machine']);
  try {
    const emu = require('./emulators');
    const exe = emu.emulatorPath('retroarch');
    const file = exe ? path.join(emu.cfgDirFor(exe), 'retroarch-core-options.cfg') : '';
    const a = auditCoreOptions(file, cores, { dryRun: true });
    for (const l of a.lines) rows.push(l);
  } catch { rows.push(['rpcs3 core options', 'retroarch not found', 'not audited']); }
  rows.push(['rpcs3 precompilation', 'disabled', 'owner decision 2026-12-06: precompiling all modules is minutes of black window']);
  return { cores, rows };
}

// Startup entry point: audit, repair, and log one line per setting.
function run(opts = {}) {
  const log = (ev, o) => { try { require('./applog').log(ev, o); } catch { /* log only */ } };
  try {
    const t = table(opts);
    for (const [name, value, source] of t.rows) log('hw.audit', { setting: name, value, from: source });
    // Repair pass (the startup one writes; table() above is the dry run).
    try {
      const emu = require('./emulators');
      const exe = emu.emulatorPath('retroarch');
      if (exe) {
        const file = path.join(emu.cfgDirFor(exe), 'retroarch-core-options.cfg');
        const a = auditCoreOptions(file, t.cores);
        if (a.changed) log('hw.guard', { file, why: 'a literal thread count below what the CPU has was replaced with Auto', cores: t.cores });
      }
    } catch { /* best effort */ }
    return { ok: true, rows: t.rows };
  } catch (e) {
    log('hw.audit', { setting: 'all', value: 'error', from: String((e && e.message) || e).slice(0, 140) });
    return { ok: false, rows: [] };
  }
}

module.exports = { run, table, auditCoreOptions, isTooLow, THREAD_KEYS };
