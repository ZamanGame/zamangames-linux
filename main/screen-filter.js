// Screen filter for RetroArch cores: sharp (default, pixels stay crisp), smooth (bilinear)
// and CRT (own scanline shader in main/shaders). Keys follow RetroArch config.def.h:
// video_smooth, video_shader_enable, video_shader. The shader files are copied next to
// retroarch.cfg under shaders/zg. Written only after the user picked a filter. Never creates
// the config file, keeps a one-time .zgbak backup, never throws into a launch.
// Config-verified only: not confirmed on a real Windows RetroArch yet.
const fs = require('fs');
const path = require('path');
const A = require('./graphics-apply');

const FILTERS = ['sharp', 'smooth', 'crt'];

function applyScreenFilter(emuId, exe, filter) {
  try {
    if (emuId !== 'retroarch' || !exe || !FILTERS.includes(filter)) return { ok: false, reason: 'skip' };
    const cfg = A.findConfig(exe, 'retroarch.cfg');
    if (!cfg) return { ok: false, reason: 'no-config' };
    const keys = { video_smooth: filter === 'smooth' ? 'true' : 'false', video_shader_enable: filter === 'crt' ? 'true' : 'false' };
    if (filter === 'crt') {
      const dir = path.join(path.dirname(cfg), 'shaders', 'zg');
      fs.mkdirSync(dir, { recursive: true });
      for (const f of ['zg-crt.slang', 'zg-crt.slangp']) fs.writeFileSync(path.join(dir, f), fs.readFileSync(path.join(__dirname, 'shaders', f)));
      keys.video_shader = path.join(dir, 'zg-crt.slangp').replace(/\\/g, '/');
    }
    const old = fs.readFileSync(cfg, 'utf8');
    const next = A.mergeIni(old, null, keys, true);
    if (next === old) return { ok: true, changed: false };
    const bak = cfg + '.zgbak'; if (!fs.existsSync(bak)) fs.writeFileSync(bak, old);
    fs.writeFileSync(cfg, next);
    return { ok: true, changed: true };
  } catch (e) { return { ok: false, reason: String(e && e.message || e) }; }
}

// RetroArch prints shader problems to its log. Matches the usual failure lines only.
const SHADER_ERR = /(\[(error|warn(ing)?)\][^\n]*shader)|(failed to (load|apply|compile|create)[^\n]*(shader|slang|preset))|(shader[^\n]*(failed|not supported|unsupported|invalid))/i;
const shaderFailed = (lines) => (Array.isArray(lines) ? lines : [String(lines || '')]).some((l) => SHADER_ERR.test(String(l)));

// Safe fallback: if the CRT shader is rejected, write the sharp keys back and tell the caller
// to store 'sharp' so the next launch is clean. Never throws.
function fallbackToSharp(emuId, exe) {
  const r = applyScreenFilter(emuId, exe, 'sharp');
  return r;
}
module.exports = { applyScreenFilter, fallbackToSharp, shaderFailed, FILTERS };
