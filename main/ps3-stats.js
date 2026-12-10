'use strict';
// How long a PS3 preparation takes on THIS machine, so the preparing screen can say how much time is
// left instead of a number nobody measured.
//
// Owner 2026-12-08 asked for three figures: how much is done, how much is left, and how long is left.
// His install gives the core log nothing to read (every PS3 launch since 2026-12-06 logs
// prep_blind sizes=<unchanged>,-1,-1,-1), so the first two can only be real when the core itself prints
// a module count, and the third has to come from his own previous runs - always labelled "expected",
// never presented as a measurement.
//
// This file only holds finished durations. Nothing here invents a percentage.
const kv = require('./kv');

const FILE = 'ps3-prep-stats.json';
const KEEP = 20;        // the last twenty preparations are enough for an average that tracks his machine
const MIN_SECS = 15;    // shorter than this is a warm start, not a preparation worth averaging

function read() {
  const d = kv.readJson(FILE, null);
  return d && Array.isArray(d.runs) ? d.runs.filter((r) => r && Number(r.secs) > 0) : [];
}

// One finished preparation. `picture` means the session reached a picture (the core stopped compiling or
// the window started moving): those are the runs that say what a preparation actually costs here.
function record(run) {
  const secs = Math.round(Number(run && run.secs) || 0);
  if (!secs) return null;
  const rows = read();
  rows.push({ at: Date.now(), secs, picture: !!(run && run.picture), compiled: !!(run && run.compiled) });
  const trimmed = rows.slice(-KEEP);
  try { kv.writeJson(FILE, { runs: trimmed }); } catch { /* an unwritable stats file never breaks a launch */ }
  return trimmed;
}

// The expected total, from runs that reached a picture. With none of those yet, the fallback is every
// finished preparation: it is a weaker number, and `basis` says so, so the screen can word it honestly.
function estimate() {
  const runs = read();
  const pictures = runs.filter((r) => r.picture && r.secs >= MIN_SECS).map((r) => r.secs);
  const any = runs.filter((r) => r.secs >= MIN_SECS).map((r) => r.secs);
  const use = pictures.length ? pictures : any;
  if (!use.length) return null;
  const total = Math.round(use.reduce((a, b) => a + b, 0) / use.length);
  return { total, runs: use.length, basis: pictures.length ? 'picture' : 'any' };
}

// What is left of that expected total after `secs` seconds, never below zero.
function left(secs, est) {
  const e = est === undefined ? estimate() : est;
  if (!e) return null;
  return { total: e.total, left: Math.max(0, e.total - Math.round(Number(secs) || 0)), runs: e.runs, basis: e.basis };
}

module.exports = { record, estimate, left, read, FILE, MIN_SECS, KEEP };
