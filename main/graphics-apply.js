// Applies a graphics profile (src/graphics.js, keys cited in docs/GRAPHICS-KEYS.md) to an emulator's EXISTING config file.
// Safety rules: never creates a config, only edits a file that already exists next to the emulator (portable layouts),
// keeps a one-time backup (<file>.zgbak), changes only the keys the profile owns, and never throws into the launch path.
const fs = require('fs');
const os = require('os');
const path = require('path');
const G = require('../src/graphics');

// Folders (relative to the emulator exe) searched for the config file. Only existing files are touched.
const SUBDIRS = ['', 'inis', 'config', 'Config', 'user/config', 'User/Config', 'memstick/PSP/SYSTEM', 'portable'];

function findConfig(exe, file, documentsSubdir) {
  const base = path.dirname(exe);
  for (const sub of SUBDIRS) { const p = path.join(base, sub, file); try { if (fs.statSync(p).isFile()) return p; } catch { /* next */ } }
  // Emulators that keep settings in the user's Documents folder instead of next to
  // the exe (Play!: <Documents>\Play Data Files\config.xml; Xenia without a
  // portable.txt: <Documents>\Xenia\xenia.config.toml).
  if (documentsSubdir) {
    const p = path.join(os.homedir(), 'Documents', documentsSubdir, file);
    try { if (fs.statSync(p).isFile()) return p; } catch { /* not there */ }
  }
  return null;
}

// Where an emulator's config should be seeded: its portable layout next to the exe,
// or its Documents folder for emulators that live there. Xenia decides per install:
// a portable.txt next to the exe keeps everything local (app/xenia_main.cc storage_root
// logic); without it Xenia uses <Documents>\Xenia.
function seedDirFor(exe, r) {
  if (r.portableMarker) {
    const exeDir = path.dirname(exe);
    try { if (fs.existsSync(path.join(exeDir, r.portableMarker))) return path.join(exeDir, r.seedDir); } catch { /* fall through */ }
    return r.documentsSubdir ? path.join(os.homedir(), 'Documents', r.documentsSubdir) : null;
  }
  if (r.documentsSubdir) return path.join(os.homedir(), 'Documents', r.documentsSubdir);
  return path.join(path.dirname(exe), r.seedDir);
}

// Play! config.xml: Framework::CConfig XML, one <Preference Name=".." Type=".." Value=".."/>
// per setting under a <Config> root. Edits only the named preferences, keeps every other
// node, and creates a minimal document when seeding an empty file (Play! fills in the rest
// with its own defaults on load, and swallows a parse failure by falling back to defaults).
function mergePlayXml(text, keys, types) {
  let out = text;
  const want = new Map(Object.entries(keys));
  out = out.replace(/<Preference\s[^>]*?\bName="([^"]+)"[^>]*?(?:\/>|>\s*<\/Preference>)/g, (m, name) => {
    if (!want.has(name)) return m;
    const v = want.get(name); want.delete(name);
    if (/\bValue="[^"]*"/.test(m)) return m.replace(/\bValue="[^"]*"/, `Value="${v}"`);
    return m.replace(/\s*(\/?)>\s*$/, ` Value="${v}" $1>`);
  });
  if (want.size) {
    const add = [...want].map(([k, v]) => `  <Preference Name="${k}" Type="${(types && types[k]) || 'integer'}" Value="${v}" />`).join('\n');
    if (/<\/Config>/.test(out)) out = out.replace(/\n?[ \t]*<\/Config>/, '\n' + add + '\n</Config>');
    else out = (out.trim() ? out.trim() + '\n' : '<?xml version="1.0" encoding="utf-8"?>\n') + '<Config>\n' + add + '\n</Config>\n';
  }
  return out;
}

// Merge keys into INI text. section null = root keys (before any [section]).
// opts.addOnly: insert only keys that are missing; a key the file already has (user or
// emulator) is left exactly as it is (used by gamepad presets, which never override).
function mergeIni(text, section, keys, quote, opts) {
  const nl = /\r\n/.test(text) ? '\r\n' : '\n';
  const lines = text.length ? text.split(/\r?\n/) : [];
  const fmt = (k, v) => `${k} = ${quote ? '"' + v + '"' : v}`;
  const isHdr = (l) => /^\s*\[.*\]\s*$/.test(l);
  const want = new Map(Object.entries(keys));
  let start = -1, end = lines.length;
  if (section == null) { start = -1; end = lines.findIndex(isHdr); if (end < 0) end = lines.length; }
  else {
    start = lines.findIndex((l) => l.trim().toLowerCase() === `[${section}]`.toLowerCase());
    if (start >= 0) { end = lines.length; for (let i = start + 1; i < lines.length; i++) if (isHdr(lines[i])) { end = i; break; } }
  }
  if (section != null && start < 0) {
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    lines.push(`[${section}]`); for (const [k, v] of want) lines.push(fmt(k, v)); lines.push('');
    return lines.join(nl);
  }
  const addOnly = !!(opts && opts.addOnly);
  for (let i = start + 1; i < end; i++) {
    const m = /^\s*([^=;#\[][^=]*?)\s*=/.exec(lines[i]); if (!m) continue;
    for (const [k, v] of want) if (m[1].toLowerCase() === k.toLowerCase()) { if (!addOnly) lines[i] = fmt(k, v); want.delete(k); break; }
  }
  if (want.size) lines.splice(end, 0, ...[...want].map(([k, v]) => fmt(k, v)));
  return lines.join(nl);
}

// YAML (RPCS3 config.yml): edit "  Key: value" under a top-level "Section:" line.
function mergeYaml(text, section, keys) {
  const nl = /\r\n/.test(text) ? '\r\n' : '\n'; const lines = text.split(/\r?\n/);
  const s = lines.findIndex((l) => l.trim() === section + ':' && !/^\s/.test(l));
  if (s < 0) return text; // section not there: leave the file alone
  let e = lines.length; for (let i = s + 1; i < lines.length; i++) if (lines[i] && !/^\s/.test(lines[i])) { e = i; break; }
  const want = new Map(Object.entries(keys));
  for (let i = s + 1; i < e; i++) { const m = /^(\s+)([^:#]+?):/.exec(lines[i]); if (!m) continue; for (const [k, v] of want) if (m[2] === k) { lines[i] = `${m[1]}${k}: ${v}`; want.delete(k); } }
  if (want.size) return text; // key absent: do not invent structure we cannot verify
  return lines.join(nl);
}

function applyProfile(emuId, exe, choice, opts = {}) {
  try {
    if (!G.getEmulator(emuId) || !exe) return { ok: false, reason: 'unsupported' };
    const c = choice || {}; const profile = G.PROFILES.includes(c.profile) ? c.profile : 'balanced';
    const r = G.build(emuId, profile, c.multiplier, c.smooth, c.display, c.enhance, c.core);
    let cfg = findConfig(exe, r.file, r.documentsSubdir);
    // First launch of a fresh emulator: no config exists yet, so without seeding the preset
    // would silently never land (the v1.3.6 "emulators have problems" report). With opts.seed
    // (the launch path) we write a minimal config with ONLY the profile keys in the emulator's
    // standard portable layout; the emulator fills in everything else with its own defaults.
    // INI/CFG/TOML/XML only - RPCS3's YAML is never seeded here; generated sparse-YAML first-launch
    // seeding for RPCS3 lives in main/ps3-config.js instead.
    let seeded = false;
    if (!cfg && opts.seed && r.seedDir != null && r.format !== 'yaml') {
      try {
        const dir = seedDirFor(exe, r);
        if (!dir) throw new Error('no seed dir');
        fs.mkdirSync(dir, { recursive: true });
        cfg = path.join(dir, r.file); fs.writeFileSync(cfg, ''); seeded = true;
      } catch { cfg = null; }
    }
    if (!cfg) return { ok: false, reason: 'config_not_found', file: r.file };
    const old = seeded ? '' : fs.readFileSync(cfg, 'utf8');
    let out;
    if (r.format === 'yaml') out = mergeYaml(old, r.section, r.keys);
    else if (r.format === 'playxml') out = mergePlayXml(old, r.keys, r.xmlTypes);
    else out = mergeIni(old, r.section, r.keys, r.format === 'cfg');
    // Extra sections the profile owns (melonDS [3D] Renderer switch, RPCS3 YAML
    // Miscellaneous, Flycast [window]). TOML tables are line-compatible with INI,
    // so mergeIni edits them the same way; YAML sections use the YAML merger.
    if (r.extraSections) for (const [sec, kvs] of Object.entries(r.extraSections)) {
      out = r.format === 'yaml' ? mergeYaml(out, sec, kvs) : mergeIni(out, sec, kvs, r.format === 'cfg');
    }
    // Extra files the profile owns (RetroArch: per-core options in retroarch-core-options.cfg,
    // next to retroarch.cfg). Same safety rules: merge into the existing file, one-time backup,
    // quoted values (the core-options format is key = "value").
    if (r.extraFiles) for (const xf of r.extraFiles) {
      try {
        const xp = path.join(path.dirname(cfg), xf.file);
        let xold = ''; try { xold = fs.readFileSync(xp, 'utf8'); } catch { /* first write */ }
        const xout = mergeIni(xold, null, xf.keys, true);
        if (xout !== xold) { const xbak = xp + '.zgbak'; if (xold && !fs.existsSync(xbak)) fs.writeFileSync(xbak, xold); fs.writeFileSync(xp, xout); }
      } catch { /* core options are best effort; the main config already landed */ }
    }
    if (out === old) return { ok: true, changed: false, file: cfg, profile };
    if (!seeded) { const bak = cfg + '.zgbak'; if (!fs.existsSync(bak)) fs.writeFileSync(bak, old); }
    require('./lib/atomic-write').writeFileAtomic(cfg, out);
    return { ok: true, changed: true, file: cfg, profile, seeded, multiplier: r.multiplierApplied };
  } catch (e) { return { ok: false, reason: 'error', message: String(e && e.message || e) }; }
}
module.exports = { applyProfile, mergeIni, mergeYaml, mergePlayXml, findConfig, seedDirFor };
