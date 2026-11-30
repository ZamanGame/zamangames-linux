// OWNER: backend package B4. Session history, launch log, stats, process-tree helpers.
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const kv = require('./kv');

const LOG_MAX = 1024 * 1024;
const HISTORY_MAX = 5000;
const running = new Map(); // gameId -> { id, pid, child, started, stopping, tail }

function logFile() { return path.join(kv.userData(), 'launch.log'); }

// Ring buffer on disk: when the file passes 1 MB, keep the newest half (cut on a line boundary).
function appendLog(id, stream, text) {
  const lines = String(text).split(/\r?\n/).filter(l => l.length);
  if (!lines.length) return;
  const stamp = new Date().toISOString();
  const chunk = lines.map(l => `${stamp}\t${id}\t${stream}\t${l.slice(0, 2000)}`).join('\n') + '\n';
  const f = logFile();
  try {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.appendFileSync(f, chunk);
    const size = fs.statSync(f).size;
    if (size > LOG_MAX) {
      const buf = fs.readFileSync(f);
      let cut = buf.subarray(buf.length - Math.floor(LOG_MAX / 2));
      const nl = cut.indexOf(10);
      if (nl >= 0) cut = cut.subarray(nl + 1);
      fs.writeFileSync(f + '.tmp', cut); fs.renameSync(f + '.tmp', f);
    }
  } catch { /* logging must never break a launch */ }
}
function readLog({ id, lines = 50 } = {}) {
  let txt = '';
  try { txt = fs.readFileSync(logFile(), 'utf8'); } catch { return []; }
  const n = Math.max(1, Math.min(1000, Number(lines) || 50));
  const out = [];
  for (const l of txt.split('\n')) {
    if (!l) continue;
    const [ts, gid, stream, ...rest] = l.split('\t');
    if (id && gid !== id) continue;
    out.push({ ts, id: gid, stream, text: rest.join('\t') });
  }
  return out.slice(-n);
}

function history() { const d = kv.readJson('sessions.json', null); return d && Array.isArray(d.sessions) ? d : { version: 1, sessions: [] }; }
function addSession(rec) {
  const h = history();
  h.sessions.push(rec);
  if (h.sessions.length > HISTORY_MAX) h.sessions.splice(0, h.sessions.length - HISTORY_MAX);
  kv.writeJson('sessions.json', h);
  return rec;
}
function list({ gameId, limit } = {}) {
  let s = history().sessions;
  if (gameId) s = s.filter(x => x.id === gameId);
  s = s.slice().reverse();
  return limit ? s.slice(0, Math.max(1, Number(limit) | 0)) : s;
}
function weekStart(ts) { // local Monday 00:00 as YYYY-MM-DD
  const d = new Date(ts); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function computeStats(sessions, { gameId, weeks = 12, now = Date.now() } = {}) {
  const per = {}; const wk = {};
  const since = weeks ? new Date(weekStart(now) + 'T00:00:00').getTime() - (weeks - 1) * 7 * 86400000 : 0;
  let total = 0; let count = 0;
  for (const s of sessions) {
    if (gameId && s.id !== gameId) continue;
    const secs = Math.max(0, Math.round(((s.end || s.start) - s.start) / 1000));
    const p = per[s.id] || (per[s.id] = { id: s.id, seconds: 0, sessions: 0, failed: 0, last: 0 });
    p.seconds += secs; p.sessions++; p.last = Math.max(p.last, s.start);
    if (s.failed) p.failed++;
    total += secs; count++;
    if (s.start >= since) { const k = weekStart(s.start); const w = wk[k] || (wk[k] = { week: k, seconds: 0, sessions: 0 }); w.seconds += secs; w.sessions++; }
  }
  return {
    total: { seconds: total, sessions: count },
    perGame: Object.values(per).sort((a, b) => b.seconds - a.seconds),
    perWeek: Object.values(wk).sort((a, b) => a.week.localeCompare(b.week)),
  };
}
const stats = (opts) => computeStats(history().sessions, opts);

// Short, human reason for a failed launch.
function failReason({ code, signal, secs, lastLine, error }) {
  if (error) return `Could not start: ${String(error).slice(0, 160)}`;
  const base = signal ? `Killed by ${signal}` : `Exited with code ${code} after ${secs}s`;
  return lastLine ? `${base}: ${String(lastLine).slice(0, 200)}` : base;
}

function killTree(pid, { force = false } = {}) {
  return new Promise((resolve) => {
    if (!pid) return resolve(false);
    if (process.platform === 'win32') {
      const c = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      c.on('error', () => resolve(false)); c.on('exit', (code) => resolve(code === 0));
      return;
    }
    try { process.kill(-pid, force ? 'SIGKILL' : 'SIGTERM'); resolve(true); }
    catch { try { process.kill(pid, force ? 'SIGKILL' : 'SIGTERM'); resolve(true); } catch { resolve(false); } }
  });
}
function groupAlive(pid) { if (process.platform === 'win32') return false; try { process.kill(-pid, 0); return true; } catch { return false; } }

// Fallback for launchers that hand off to a differently-named process: look it up by image name.
function findByName(name) {
  return new Promise((resolve) => {
    if (!name) return resolve(false);
    if (process.platform === 'win32') {
      execFile('tasklist', ['/FI', `IMAGENAME eq ${name}`, '/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 5000 }, (e, out) =>
        resolve(!e && out.toLowerCase().includes(`"${name.toLowerCase()}"`)));
    } else {
      // pgrep -x matches zombies too (they stay in the process table until reaped), and a
      // zombie named like the emulator would pin waitForName forever - so match exact comm
      // but skip anything in zombie state.
      execFile('ps', ['-eo', 'stat=,comm='], { timeout: 5000 }, (e, out) => {
        if (e) return resolve(false);
        const want = name.slice(0, 15); // comm is truncated to 15 chars
        resolve(out.split('\n').some((l) => {
          const m = /^\s*(\S+)\s+(\S+)\s*$/.exec(l);
          return m && m[2] === want && !m[1].startsWith('Z');
        }));
      });
    }
  });
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function waitForName(name, { grace = 1500, poll = 2000, max = 12 * 3600 * 1000, find = findByName } = {}) {
  await sleep(grace);
  if (!(await find(name))) return;
  const t0 = Date.now();
  while (Date.now() - t0 < max && await find(name)) await sleep(poll);
}

module.exports = { running, appendLog, readLog, history, addSession, list, stats, computeStats, weekStart, failReason, killTree, groupAlive, findByName, waitForName, logFile, LOG_MAX };
