// Guarded recursive delete: refuses anything that is not strictly inside the given root, the root itself,
// a drive/filesystem root, or the user's home folder. Used for every delete whose path is built from data
// (snapshot ids, emulator folder names) so a bad id like "..\\.." can never wipe a parent folder.
const fs = require('fs'); const path = require('path'); const os = require('os');
function isStrictlyInside(root, target) {
  if (!root || !target) return false;
  const r = path.resolve(root); const t = path.resolve(target);
  const rel = path.relative(r, t);
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}
function isDangerous(p) {
  const t = path.resolve(p);
  return t === path.parse(t).root || t === path.resolve(os.homedir());
}
function rmInside(root, target, opts = {}) {
  if (!isStrictlyInside(root, target) || isDangerous(target)) { const e = new Error('unsafe_delete'); e.code = 'unsafe_delete'; throw e; }
  fs.rmSync(target, { recursive: true, force: true, ...opts });
  return true;
}
module.exports = { rmInside, isStrictlyInside, isDangerous };
