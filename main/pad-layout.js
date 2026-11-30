// Per-console button layout for RetroArch cores, written as a core remap file
// (<RetroArch>/config/remaps/<core name>/<core name>.rmp). RetroPad ids come from libretro.h
// (B=0 Y=1 A=8 X=9). "position" is RetroArch's own default and writes nothing. "names" swaps
// A with B and X with Y, so the button labelled A on the pad acts as A on the console.
// Safety: a remap file we did not write is never touched; our own file is removed when the
// choice goes back to "position"; nothing here may throw into the launch path.
const fs = require('fs');
const path = require('path');

const MARK = '# zaman-games layout (written by the app, safe to delete)';
const LAYOUT_SYSTEMS = ['nes', 'snes', 'gba', 'ds'];
const SWAP = { btn_a: 0, btn_b: 8, btn_x: 1, btn_y: 9 };

function coreName(exe, coreFile) {
  try {
    const base = String(coreFile || '').replace(/\.(dll|so|dylib)$/i, '');
    if (!/^[A-Za-z0-9_.-]+$/.test(base)) return '';
    const info = fs.readFileSync(path.join(path.dirname(exe), 'info', base + '.info'), 'utf8');
    const m = /^\s*corename\s*=\s*"([^"\r\n]+)"/m.exec(info);
    const name = m ? m[1].trim() : '';
    return name && !/[\\/:*?"<>|]/.test(name) ? name : '';
  } catch { return ''; }
}

// retroarch.cfg may point the remap folder somewhere else; only the bundled default is handled.
function remapDirOk(exe) {
  try {
    const cfg = path.join(path.dirname(exe), 'retroarch.cfg');
    if (!fs.existsSync(cfg)) return true;
    const m = /^\s*input_remapping_directory\s*=\s*"?([^"\r\n]*)"?/m.exec(fs.readFileSync(cfg, 'utf8'));
    if (!m) return true;
    const v = m[1].trim().replace(/\\/g, '/').toLowerCase();
    return v === '' || v === ':/config/remaps' || v === 'config/remaps' || v === 'default';
  } catch { return false; }
}

function buildRmp() {
  const lines = [MARK];
  for (let p = 1; p <= 4; p++) for (const [k, v] of Object.entries(SWAP)) lines.push('input_player' + p + '_' + k + ' = "' + v + '"');
  return lines.join('\n') + '\n';
}

function applyLayout(exe, coreFile, layout) {
  try {
    if (!exe) return { ok: true, changed: false, reason: 'no-exe' };
    const name = coreName(exe, coreFile);
    if (!name) return { ok: true, changed: false, reason: 'no-core-name' };
    if (!remapDirOk(exe)) return { ok: true, changed: false, reason: 'custom-remap-dir' };
    const dir = path.join(path.dirname(exe), 'config', 'remaps', name);
    const file = path.join(dir, name + '.rmp');
    const exists = fs.existsSync(file);
    const ours = exists && fs.readFileSync(file, 'utf8').startsWith(MARK);
    if (layout === 'names') {
      if (exists && !ours) return { ok: true, changed: false, reason: 'user-file' };
      const body = buildRmp();
      if (ours && fs.readFileSync(file, 'utf8') === body) return { ok: true, changed: false, file };
      fs.mkdirSync(dir, { recursive: true });
      require('./lib/atomic-write').writeFileAtomic(file, body);
      return { ok: true, changed: true, file };
    }
    if (ours) { fs.unlinkSync(file); return { ok: true, changed: true, removed: true, file }; }
    return { ok: true, changed: false };
  } catch (e) { return { ok: false, reason: 'error', message: String(e && e.message || e) }; }
}

module.exports = { LAYOUT_SYSTEMS, MARK, SWAP, coreName, applyLayout, buildRmp };
