// Small atomic JSON files in userData for features that need their own storage (sessions.json, covers-cache.json ...).
const fs = require('fs');
const path = require('path');
const userData = () => process.env.GH_USERDATA || require('electron').app.getPath('userData');
// A damaged file never silently loses its data: every write keeps the previous good copy as <name>.bak,
// and a read that cannot parse the main file falls back to that copy before using the default.
function readJson(name, fallback) {
  const f = path.join(userData(), name);
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* fall through to the backup */ }
  try { return JSON.parse(fs.readFileSync(f + '.bak', 'utf8')); } catch { return fallback; }
}
function writeJson(name, value) {
  const f = path.join(userData(), name); fs.mkdirSync(path.dirname(f), { recursive: true });
  try { const cur = fs.readFileSync(f, 'utf8'); JSON.parse(cur); fs.writeFileSync(f + '.bak', cur); } catch { /* no good previous copy to keep */ }
  fs.writeFileSync(f + '.tmp', JSON.stringify(value, null, 2)); fs.renameSync(f + '.tmp', f);
}
module.exports = { readJson, writeJson, userData };
