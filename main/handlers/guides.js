// Read-only "how to get it from your own device" guides (src/data/guides.json, official docs only).
// Channels: zg:guide (system id -> guide), zg:guide-open (url that exists in the data -> opens browser). Switch is not offered here.
const fs = require('fs'); const path = require('path');
const DATA = path.join(__dirname, '..', '..', 'src', 'data', 'guides.json');
const HIDDEN = new Set(['switch']);
const load = () => JSON.parse(fs.readFileSync(DATA, 'utf8'));
function guide(id) {
  if (typeof id !== 'string' || HIDDEN.has(id)) return null;
  const d = load(); const g = d.systems[id]; return g ? { ...g, disclaimerAr: d.disclaimerAr } : null;
}
function allowedUrl(url) {
  if (typeof url !== 'string' || !/^https:\/\//.test(url)) return false;
  const d = load(); return Object.keys(d.systems).some((k) => !HIDDEN.has(k) && d.systems[k].sources.some((s) => s.url === url));
}
exports.guide = guide; exports.allowedUrl = allowedUrl;
exports.register = (ipcMain) => {
  const { shell } = require('electron');
  ipcMain.handle('zg:guide', (_e, id) => guide(id));
  ipcMain.handle('zg:guide-open', (_e, url) => { if (!allowedUrl(url)) return false; shell.openExternal(url); return true; });
};
