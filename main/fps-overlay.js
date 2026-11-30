// RetroArch on-screen FPS counter. RetroArch's own setting is fps_show in retroarch.cfg
// (config.def.h DEFAULT_FPS_SHOW false). The app only writes the key after the user flipped
// the toggle (settings.showFps is a boolean); until then retroarch.cfg is left alone.
// Never creates the config file, keeps a one-time .zgbak backup, never throws into a launch.
// Config-verified only: not confirmed on a real Windows RetroArch yet.
const fs = require('fs');
const A = require('./graphics-apply');

function applyFpsOverlay(emuId, exe, on) {
  try {
    if (emuId !== 'retroarch' || !exe || typeof on !== 'boolean') return { ok: false, reason: 'skip' };
    const cfg = A.findConfig(exe, 'retroarch.cfg');
    if (!cfg) return { ok: false, reason: 'no-config' };
    const old = fs.readFileSync(cfg, 'utf8');
    const next = A.mergeIni(old, null, { fps_show: on ? 'true' : 'false' }, true);
    if (next === old) return { ok: true, changed: false };
    const bak = cfg + '.zgbak'; if (!fs.existsSync(bak)) fs.writeFileSync(bak, old);
    fs.writeFileSync(cfg, next);
    return { ok: true, changed: true };
  } catch (e) { return { ok: false, reason: String(e && e.message || e) }; }
}
module.exports = { applyFpsOverlay };
