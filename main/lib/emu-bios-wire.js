// BIOS wiring: after the user's own BIOS files land in a system's BIOS folder, make the emulator
// actually use them by writing the path into the emulator's own config (keys verified against the
// emulators' sources: DuckStation settings.ini [BIOS] SearchDirectory; PCSX2 PCSX2.ini [Folders] Bios;
// eden/yuzu-style user/keys folder). Best effort: never blocks a launch, never downloads anything.
'use strict';
const fs = require('fs');
const path = require('path');

// Minimal INI set: update key inside section, preserving everything else; append when missing.
function iniSet(text, section, key, value) {
  const lines = String(text || '').split(/\r?\n/);
  let inSec = false; let done = false; let secAt = -1;
  const head = new RegExp('^\\s*\\[(.+)\\]\\s*$');
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(head);
    if (h) {
      if (inSec && !done) { lines.splice(i, 0, `${key} = ${value}`); return lines.join('\n'); }
      inSec = h[1].trim().toLowerCase() === section.toLowerCase();
      if (inSec) secAt = i;
      continue;
    }
    if (inSec && !done) {
      const m = lines[i].match(/^\s*([^=;#\s]+)\s*=/);
      if (m && m[1].toLowerCase() === key.toLowerCase()) { lines[i] = `${key} = ${value}`; done = true; }
    }
  }
  if (!done && secAt >= 0) { lines.splice(secAt + 1, 0, `${key} = ${value}`); return lines.join('\n'); }
  if (!done) { if (lines.length && lines[lines.length - 1] === '') lines.pop(); lines.push('', `[${section}]`, `${key} = ${value}`, ''); }
  return lines.join('\n');
}

function writeIni(file, section, key, value) {
  let txt = ''; try { txt = fs.readFileSync(file, 'utf8'); } catch { /* new file */ }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, iniSet(txt, section, key, value));
}

// Candidate config files in priority order: portable next to the exe first, then the per-user profile.
function duckstationIni(exe, env = process.env) {
  const local = path.join(path.dirname(exe), 'settings.ini');
  if (fs.existsSync(local) || fs.existsSync(path.join(path.dirname(exe), 'portable.txt'))) return local;
  const docs = env.USERPROFILE ? path.join(env.USERPROFILE, 'Documents', 'DuckStation', 'settings.ini') : null;
  return docs && fs.existsSync(docs) ? docs : local;
}
function pcsx2Ini(exe, env = process.env) {
  const local = path.join(path.dirname(exe), 'inis', 'PCSX2.ini');
  if (fs.existsSync(local) || fs.existsSync(path.join(path.dirname(exe), 'portable.txt'))) return local;
  const docs = env.USERPROFILE ? path.join(env.USERPROFILE, 'Documents', 'PCSX2', 'inis', 'PCSX2.ini') : null;
  return docs && fs.existsSync(docs) ? docs : local;
}

function isRetroArchExe(exe) { return /^retroarch/i.test(String(exe || '').split(/[\\/]/).pop()); } // split both separators: tests run posix path on Windows paths

// RetroArch's system directory: retroarch.cfg "system_directory" next to the exe.
// ':\system' (or ':/system') is RetroArch's own syntax for "next to retroarch.exe"; <default> is the same.
function raSystemDir(exe, env = process.env) {
  const raDir = path.dirname(exe);
  let cfg = ''; try { cfg = fs.readFileSync(path.join(raDir, 'retroarch.cfg'), 'utf8'); } catch { /* no cfg: default */ }
  const m = /^\s*system_directory\s*=\s*"([^"]*)"\s*$/m.exec(cfg);
  const v = m && m[1] && m[1] !== '<default>' ? m[1] : ':\\system';
  if (v.startsWith(':\\') || v.startsWith(':/')) return path.join(raDir, v.slice(2));
  return path.isAbsolute(v) ? v : path.join(raDir, v);
}

function copyMissing(srcDir, dstDir, match) {
  let copied = 0;
  for (const e of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (!e.isFile() || (match && !match.test(e.name))) continue;
    const dst = path.join(dstDir, e.name);
    if (!fs.existsSync(dst)) { fs.copyFileSync(path.join(srcDir, e.name), dst); copied++; }
  }
  return copied;
}

// Point the system's emulator at the BIOS folder. Returns true when a config was written.
// When the resolved exe is RetroArch (the RetroArch-first defaults), the BIOS files are copied
// into the core's expected location inside the frontend system directory instead:
// ps1 -> system/ flat (Beetle PSX + PCSX-ReARMed read scph*.bin there), ps2 -> system/pcsx2/bios/
// (LRPS2 layout, lowercase, companions included). Existing files are never overwritten.
function wire(sysId, exe, biosDir, env = process.env) {
  try {
    if (!exe || !biosDir || !fs.existsSync(biosDir)) return false;
    if (isRetroArchExe(exe)) {
      const sysDir = raSystemDir(exe, env);
      if (sysId === 'ps1') {
        fs.mkdirSync(sysDir, { recursive: true });
        return copyMissing(biosDir, sysDir, /^scph.*\.bin$/i) > 0;
      }
      if (sysId === 'ps2') {
        const dst = path.join(sysDir, 'pcsx2', 'bios');
        fs.mkdirSync(dst, { recursive: true });
        return copyMissing(biosDir, dst, /^scph/i) > 0;
      }
      return false;
    }
    if (sysId === 'ps1') { writeIni(duckstationIni(exe, env), 'BIOS', 'SearchDirectory', biosDir); return true; }
    if (sysId === 'ps2') { writeIni(pcsx2Ini(exe, env), 'Folders', 'Bios', biosDir); return true; }
    if (sysId === 'switch') {
      // yuzu-family portable profile: <exe dir>\user\keys holds prod.keys/title.keys.
      const keysDir = path.join(path.dirname(exe), 'user', 'keys');
      let copied = false;
      for (const k of ['prod.keys', 'title.keys']) {
        const src = path.join(biosDir, k);
        if (!fs.existsSync(src)) continue;
        fs.mkdirSync(keysDir, { recursive: true });
        const dst = path.join(keysDir, k);
        if (!fs.existsSync(dst)) { fs.copyFileSync(src, dst); copied = true; }
      }
      return copied;
    }
    return false;
  } catch { return false; }
}

exports.iniSet = iniSet; exports.wire = wire; exports.duckstationIni = duckstationIni; exports.pcsx2Ini = pcsx2Ini;
exports.isRetroArchExe = isRetroArchExe; exports.raSystemDir = raSystemDir;
