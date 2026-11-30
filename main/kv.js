// Small atomic JSON files in userData for features that need their own storage (sessions.json, covers-cache.json ...).
const fs = require('fs');
const path = require('path');
const userData = () => process.env.GH_USERDATA || require('electron').app.getPath('userData');
function readJson(name, fallback) { try { return JSON.parse(fs.readFileSync(path.join(userData(), name), 'utf8')); } catch { return fallback; } }
function writeJson(name, value) {
  const f = path.join(userData(), name); fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f + '.tmp', JSON.stringify(value, null, 2)); fs.renameSync(f + '.tmp', f);
}
module.exports = { readJson, writeJson, userData };
