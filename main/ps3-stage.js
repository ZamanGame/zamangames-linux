'use strict';
// The PS3 isolation ladder.
//
// His machine hangs with PS3 content (2026-12-06: RetroArch starts, no picture, the whole PC stops
// answering). A hang cannot be diagnosed from a log the app never got to write, so the app starts from
// the safest set of options it can run at all, and climbs one option at a time, each rung only after a
// session that ended by itself. A rung that hangs is recorded by name: the app cannot log during the
// hang, but it can see on the next start that the previous session never ended, and that names the
// option that was added on that rung.
//
// Nothing here claims a cause. It is the experiment, and every session's log line says which rung was
// in force.
//
// Linux port of the Windows module: the marker lives in this app's own user-data folder (main/kv.js
// resolves it, so the tests can point GH_USERDATA at a temp dir), and logging goes through this repo's
// applog.log, which already writes synchronously.
const fs = require('fs');
const path = require('path');

// One option per rung, in the order they come back. Rung 0 is the safe set: nothing compiles ahead of
// time, nothing streams asynchronously, one compile thread, shaders compiled before they are drawn.
const RUNGS = [
  { add: null, why: 'safe: no async streaming, no multithreaded RSX, synchronous shaders' },
  { add: { rpcs3_shader_mode: 'async' }, why: 'asynchronous shaders back on' },
  { add: { rpcs3_async_texture_streaming: 'enabled' }, why: 'asynchronous texture streaming back on' },
  { add: { rpcs3_multithreaded_rsx: 'enabled' }, why: 'multithreaded RSX back on' },
];
const SAFE = {
  // Precompilation stays OFF on every rung: it was never a hang suspect, and with it on the first boot
  // of a title is minutes of black window (owner 2026-12-06: "it used to compile in seconds"). The
  // compile threads stay on Auto for the same reason - pinning them to 1 made a 16-thread CPU compile
  // one module at a time, which is what turned a few seconds into five minutes.
  rpcs3_llvm_precompilation: 'disabled',
  rpcs3_async_texture_streaming: 'disabled',
  rpcs3_multithreaded_rsx: 'disabled',
  rpcs3_shader_mode: 'sync',
  rpcs3_use_rebar: 'disabled',
  rpcs3_llvm_threads: '0',
  rpcs3_shader_compiler_threads: 'auto',
};
const LAST = RUNGS.length - 1;
// A session shorter than this proves nothing either way: it can be the user closing the window in
// disgust. Only a session that ran and ended on its own is evidence that the rung is not the hang.
const CLEAN_SECS = 180;

function settingsObj() {
  try { const c = require('./ctx'); return (c && c.store && c.store.settings) || {}; } catch { return {}; }
}
// The ladder is OPT-IN (owner's report 2026-12-06: "the first launch is more or less fine, the second one
// the game's files break"). It climbed one rung after every clean session, so the second launch of a title
// ran different core options from the first one - async shaders among them - and a game that looked fine
// once came back broken with nothing on disk changed. A setting that changes itself between two runs is
// not something the user can reason about, so it now only runs when someone turns it on.
function ladderEnabled() {
  try { return settingsObj().ps3Ladder === true; } catch { return false; }
}
function stage() {
  if (!ladderEnabled()) return 0;
  const n = Number(settingsObj().ps3Stage);
  return Number.isFinite(n) ? Math.max(0, Math.min(LAST, Math.round(n))) : 0;
}
function setStage(n) {
  const v = Math.max(0, Math.min(LAST, Math.round(Number(n) || 0)));
  try { require('./storage').patchSettings({ ps3Stage: v }); } catch { /* settings are best effort */ }
  return v;
}
// Every core option this rung pins, safe set first then each rung's addition.
function optionsFor(n) {
  const top = Math.max(0, Math.min(LAST, Math.round(Number(n) || 0)));
  const out = Object.assign({}, SAFE);
  for (let i = 1; i <= top; i++) Object.assign(out, RUNGS[i].add || {});
  return out;
}
function label(n) {
  const top = Math.max(0, Math.min(LAST, Math.round(Number(n) || 0)));
  const off = ladderEnabled() ? '' : ' ladder=off';
  return 'stage=' + top + '/' + LAST + (top === 0 ? ' (safe)' : ' (+' + RUNGS[top].why + ')') + off;
}

function markerPath() {
  let dir = '';
  try { dir = require('./kv').userData(); } catch { dir = ''; }
  if (!dir) dir = path.join(require('os').tmpdir(), 'zamangames');
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* exists */ }
  return path.join(dir, 'ps3-session.marker');
}


// Write the current rung's options into RetroArch's core options file. With the ladder off nothing on
// disk is touched: an opt-in experiment that edits settings while switched off would be a lie.
function applyStageOptions(exe, n, opts) {
  if (!ladderEnabled()) return { ok: true, applied: false };
  if (!exe) return { ok: false, applied: false };
  const top = n == null ? stage() : Math.max(0, Math.min(LAST, Math.round(Number(n) || 0)));
  try {
    const file = path.join(require('./emulators').cfgDirFor(exe, opts), 'retroarch-core-options.cfg');
    let txt = '';
    try { txt = fs.readFileSync(file, 'utf8'); } catch { /* first run */ }
    for (const [k, v] of Object.entries(optionsFor(top))) {
      const line = k + ' = "' + v + '"';
      const re = new RegExp('^\\s*' + k + '\\s*=\\s*"[^"]*".*$', 'm');
      if (re.test(txt)) txt = txt.replace(re, line);
      else txt = (txt && !txt.endsWith('\n') ? txt + '\n' : txt) + line + '\n';
    }
    require('./lib/atomic-write').writeFileAtomic(file, txt);
    return { ok: true, applied: true, stage: top, file };
  } catch { return { ok: false, applied: false }; }
}

// Written with a flush before the emulator is handed the game: if the machine hangs, this file is the
// only thing that will survive to tell the next start which rung was running.
function begin(extra) {
  try {
    const data = JSON.stringify(Object.assign({ stage: stage(), at: Date.now() }, extra || {}));
    const f = markerPath();
    const fd = fs.openSync(f, 'w');
    try { fs.writeSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    return { ok: true, file: f };
  } catch { return { ok: false }; }
}
function end() {
  try { fs.unlinkSync(markerPath()); return { ok: true }; } catch { return { ok: false }; }
}

// Called once at startup. A marker left behind means the previous PS3 session never reached its end:
// the machine hung or the app was killed. That is the one signal a hang can leave, so it is recorded,
// the rung is stepped back down, and the option that rung added is named as the suspect.
function detectOnStartup() {
  const f = markerPath();
  let raw = '';
  try { raw = fs.readFileSync(f, 'utf8'); } catch { return { hang: false }; }
  let prev = {};
  try { prev = JSON.parse(raw) || {}; } catch { prev = {}; }
  const prevStage = Number.isFinite(Number(prev.stage)) ? Number(prev.stage) : 0;
  const suspect = prevStage > 0 && RUNGS[prevStage] && RUNGS[prevStage].add ? Object.keys(RUNGS[prevStage].add)[0] : '';
  const next = setStage(Math.max(0, prevStage - 1));
  try { fs.unlinkSync(f); } catch { /* gone */ }
  try {
    require('./applog').log('ps3.hang', { stage: prevStage, next, suspect: suspect || 'none', at: prev.at ? new Date(prev.at).toISOString() : '' });
  } catch { /* log only */ }
  try { require('./storage').patchSettings({ ps3Hang: { stage: prevStage, suspect: suspect || '', at: Date.now() } }); } catch { /* best effort */ }
  return { hang: true, stage: prevStage, next, suspect };
}

// Called when a PS3 session ended on its own. A long clean session is evidence the current rung is not
// the hang, so the ladder climbs one step. A short one changes nothing: it proves nothing.
function onCleanSession(secs) {
  const s = Number(secs) || 0;
  if (!ladderEnabled()) return { moved: false, why: 'ladder-off' };
  if (s < CLEAN_SECS) return { moved: false, why: 'short' };
  const cur = stage();
  if (cur >= LAST) return { moved: false, why: 'top' };
  const next = setStage(cur + 1);
  try { require('./applog').log('ps3.stage', { from: cur, to: next, why: RUNGS[next].why, secs: Math.round(s) }); } catch { /* log only */ }
  return { moved: true, from: cur, to: next };
}

module.exports = { RUNGS, SAFE, LAST, CLEAN_SECS, ladderEnabled, stage, setStage, optionsFor, label, applyStageOptions, begin, end, detectOnStartup, onCleanSession, markerPath };
