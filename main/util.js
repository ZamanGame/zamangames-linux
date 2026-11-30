const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const idOf = (p) => crypto.createHash('sha1').update(p.toLowerCase()).digest('hex').slice(0, 12);
const exists = (p) => { try { return !!p && fs.existsSync(p); } catch { return false; } };
function walk(dir, exts, out, depth = 0) {
  if (depth > 6) return;
  let ents;
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, exts, out, depth + 1);
    else if (exts.includes(path.extname(e.name).slice(1).toLowerCase())) out.push(full);
  }
}
module.exports = { idOf, exists, walk };
