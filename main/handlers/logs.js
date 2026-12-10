// Log section of the settings page: open folder, last lines for the clipboard, one file to send,
// delete old, and a small whitelist of UI events (pad connect, view change). IPC: logs:*.
const { app, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const applog = require('../applog');

const UI_EVENTS = new Set(['pad.connected', 'pad.disconnected', 'ui.view']);
const mb = (b) => Math.round((b / 1048576) * 10) / 10;

function info() {
  let v = ''; try { v = app.getVersion(); } catch { /* none */ }
  return { version: v, platform: process.platform, arch: process.arch, os: os.release(), electron: process.versions.electron, ramGb: Math.round(os.totalmem() / 1073741824), cpuCores: os.cpus().length };
}

exports.register = (ipcMain) => {
  const h = (ch, fn) => ipcMain.handle('logs:' + ch, async (_e, a) => { try { return await fn(a && typeof a === 'object' ? a : {}); } catch { return { ok: false, error: 'failed' }; } });
  h('status', () => ({ ok: true, size: mb(applog.sizeBytes()), maxMb: mb(applog.TOTAL_MAX), }));
  h('open', async () => { const d = applog.dir(); if (!d) return { ok: false, error: 'no_log' }; await shell.openPath(d); return { ok: true }; });
  h('tail', () => ({ ok: true, text: applog.tail(200) }));
  // The readable view: one entry per real event, repeats grouped, plain Arabic. The raw file and the
  // export stay exactly as they were; this is only what the screen shows.
  h('view', () => {
    const st = (() => { try { return require('../ctx').store.settings || {}; } catch { return {}; } })();
    const d = require('../lib/log-digest').digest(applog.readAll(), { lang: st.lang === 'en' ? 'en' : 'ar', limit: 120 });
    return { ok: true, ...d };
  });
  h('export', () => {
    const d = applog.dir(); if (!d) return { ok: false, error: 'no_log' };
    const f = path.join(d, 'zamangames-log-to-send.txt');
    fs.writeFileSync(f, applog.bundleText(info()));
    try { shell.showItemInFolder(f); } catch { /* the file exists either way */ }
    return { ok: true, size: mb(fs.statSync(f).size) };
  });
  h('clearOld', () => { const ok = applog.clearOld(false); return { ok, size: mb(applog.sizeBytes()) }; });
  h('event', (a) => {
    if (typeof a.ev !== 'string' || !UI_EVENTS.has(a.ev)) return { ok: false };
    applog.log(a.ev, { view: a.view ? String(a.view).slice(0, 20) : '', pad: a.name ? String(a.name).slice(0, 60) : '' });
    return { ok: true };
  });
};
