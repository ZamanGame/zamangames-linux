'use strict';
// Picks the console for a downloaded file and moves it into that console's folder.
const fs = require('fs');
const path = require('path');
const { SYSTEMS } = require('../src/systems');

const FOLDER_NAMES = { atari: 'Atari 2600', genesis: 'Sega Genesis', ps1: 'PlayStation 1', ps2: 'PlayStation 2', ps3: 'PlayStation 3', psp: 'PSP', switch: 'Nintendo Switch',
  gba: 'Game Boy Advance', gb: 'Game Boy', gbc: 'Game Boy Color', mastersystem: 'Master System', snes: 'Super Nintendo', nes: 'NES', ds: 'Nintendo DS', '3ds': 'Nintendo 3DS', dc: 'Dreamcast', n64: 'Nintendo 64', xbox360: 'Xbox 360' };
const ARCHIVE_ONLY = new Set(['zip', '7z', 'gz', 'bin']);

function extOf(name) { const m = /\.([A-Za-z0-9]+)$/.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; }

// Systems whose extension list contains the file's extension.
function candidates(name) {
  const e = extOf(name);
  if (!e) return [];
  return SYSTEMS.filter((s) => (s.exts || []).includes(e)).map((s) => s.id);
}

// { system } when one console fits, { ask: [ids] } when several fit, { none: true } when none do.
function pickSystem(name, forced) {
  if (forced && SYSTEMS.some((s) => s.id === forced)) return { system: forced };
  const c = candidates(name);
  if (c.length === 1) return { system: c[0] };
  if (c.length > 1) return { ask: c };
  return { none: true };
}

function gamesRoot() { return path.join(process.env.USERPROFILE || require('os').homedir(), 'Games'); }

function targetDir(systemId, settings) {
  const cfg = (settings.systems && settings.systems[systemId]) || {};
  if (cfg.romsDir) return { dir: cfg.romsDir, created: false };
  return { dir: path.join(gamesRoot(), FOLDER_NAMES[systemId] || systemId), created: true };
}

function freeName(dir, name) {
  if (!fs.existsSync(path.join(dir, name))) return name;
  const ext = path.extname(name), base = name.slice(0, name.length - ext.length);
  for (let i = 2; i < 1000; i++) { const n = `${base} (${i})${ext}`; if (!fs.existsSync(path.join(dir, n))) return n; }
  return `${base}-${Date.now()}${ext}`;
}

function moveFile(from, to) {
  try { fs.renameSync(from, to); return; } catch (e) { if (e.code !== 'EXDEV') throw e; }
  fs.copyFileSync(from, to); fs.unlinkSync(from);
}

// Moves file into the console folder. Returns { dir, name, created }.
function place(file, name, systemId, settings) {
  const t = targetDir(systemId, settings);
  fs.mkdirSync(t.dir, { recursive: true });
  const finalName = freeName(t.dir, name);
  moveFile(file, path.join(t.dir, finalName));
  return { dir: t.dir, name: finalName, created: t.created };
}

module.exports = { candidates, pickSystem, targetDir, place, extOf, freeName, ARCHIVE_ONLY, FOLDER_NAMES };
