// OWNER: backend package B4. Channels: sessions:list, sessions:stats, launcher:stop, launcher:log.
const sessions = require('../sessions');
const launcher = require('../launcher');
const ctx = require('../ctx');
const isId = (x) => x === undefined || x === null || (typeof x === 'string' && x.length > 0 && x.length < 64);

exports.register = (ipcMain) => {
  ipcMain.handle('sessions:list', (_e, arg) => {
    const a = arg && typeof arg === 'object' ? arg : {};
    if (!isId(a.gameId)) return { ok: false, error: 'bad_args' };
    return { ok: true, sessions: sessions.list({ gameId: a.gameId || undefined, limit: a.limit }), running: [...sessions.running.keys()] };
  });
  ipcMain.handle('sessions:stats', (_e, arg) => {
    const a = arg && typeof arg === 'object' ? arg : {};
    if (!isId(a.gameId)) return { ok: false, error: 'bad_args' };
    const weeks = Math.max(1, Math.min(520, Number(a.weeks) || 12));
    return { ok: true, ...sessions.stats({ gameId: a.gameId || undefined, weeks }) };
  });
  ipcMain.handle('launcher:stop', async (_e, id) => {
    if (typeof id !== 'string' || !ctx.games.some(g => g.id === id)) return { ok: false, error: 'game_not_found' };
    return launcher.stop(id);
  });
  ipcMain.handle('launcher:log', (_e, arg) => {
    const a = typeof arg === 'string' ? { id: arg } : (arg && typeof arg === 'object' ? arg : {});
    if (!isId(a.id)) return { ok: false, error: 'bad_args' };
    return { ok: true, lines: sessions.readLog({ id: a.id || undefined, lines: a.lines }) };
  });
};
