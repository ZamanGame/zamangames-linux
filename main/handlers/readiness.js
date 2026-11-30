// Channel: zg:readiness(gameId, { controllers? }) -> readiness report for one game, or { ok: false, error }.
// Read-only: validates and reports, never changes settings or files. Fixes reuse existing channels from the renderer.
const { forGame } = require('../readiness');

exports.register = (ipcMain, { ctx }) => {
  ipcMain.handle('zg:readiness', async (_e, gameId, extra) => {
    if (typeof gameId !== 'string' || !gameId) return { ok: false, error: 'bad_args' };
    const game = ctx.games.find((g) => g.id === gameId);
    if (!game) return { ok: false, error: 'game_not_found' };
    const n = extra && Number.isFinite(extra.controllers) ? Math.max(0, Math.min(8, extra.controllers | 0)) : undefined;
    try { return forGame(game, { controllers: n }); } catch { return { ok: false, error: 'check_failed' }; }
  });
};
