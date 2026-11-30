// Legal content pack (read-only). Channels: zg:platforms, zg:homebrew, zg:bios-status, zg:cover-placeholder.
// Maps the pack's platform ids onto our system ids and our own folders (Games\<console>, settings.systems[id]).
// Nothing here downloads anything: homebrew is only a list of verified links the user may open and choose.
const fs = require('fs');
const path = require('path');
const pack = require('../../src/lib/emulatorPack.cjs');
const ctx = require('../ctx');
const TO_PACK = { genesis: 'sega' };           // our id -> pack id
const FROM_PACK = { sega: 'genesis' };
const okId = (x) => typeof x === 'string' && /^[a-z0-9]{2,12}$/.test(x);
const cfg = (id) => (ctx.store && ctx.store.settings && ctx.store.settings.systems && ctx.store.settings.systems[id]) || {};

exports.register = (ipcMain) => {
  ipcMain.handle('zg:platforms', () => pack.getPlatforms().map((p) => {
    const id = FROM_PACK[p.id] || p.id;
    return { id, name: p.name, nameAr: p.nameAr, short: p.short, romsDir: cfg(id).romsDir || '', romExtensions: p.romExtensions, biosRequired: p.bios.required };
  }));
  ipcMain.handle('zg:homebrew', (_e, id) => (okId(id) ? pack.getHomebrew(TO_PACK[id] || id) : []));
  ipcMain.handle('zg:bios-status', (_e, id) => {
    if (!okId(id)) return null;
    const p = pack.getPlatform(TO_PACK[id] || id); if (!p) return null;
    const dir = cfg(id).biosDir || '';
    let present = [];
    try { if (dir && fs.existsSync(dir)) present = fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).isFile()); } catch { /* unreadable folder */ }
    return { required: p.bios.required, homebrewRunsWithoutBios: p.bios.homebrewRunsWithoutBios, hasOpenFallback: Boolean(p.bios.openFallback), dir, present };
  });
  ipcMain.handle('zg:cover-placeholder', (_e, id) => (okId(id) ? pack.placeholderPath(TO_PACK[id] || id) : pack.placeholderPath('generic')));
};
