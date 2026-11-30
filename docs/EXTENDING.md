# Writing a feature module

## Renderer (`src/ui/<feature>.js`)
```js
(() => {
  Object.assign(I18N.ar, { myTitle: 'عنوان' }); Object.assign(I18N.en, { myTitle: 'Title' });
  GH.registerView({ id: 'my', icon: '🧪', label: t => t('myTitle'), render: () => `<h2>...</h2>`, bind: root => {/* wire events */} });
  GH.registerModalSection(game => ({ html: '...', bind: root => {} }));   // appears inside the game detail dialog
  GH.registerSettingsSection(() => ({ html: '...', bind: root => {} })); // appended to the Settings page
  GH.onRender(() => {});                                                  // runs after every render
})();
```
`GH` helpers: `GH.state` (live state: settings, games, systems, emulators, bios), `GH.t(key)`, `GH.toast(msg)`, `GH.esc(str)`, `GH.invoke(channel, ...args)`, `GH.refresh()` (reload state and render), `GH.go(viewId)`, `GH.openModal(gameId)`, `GH.patchSettings(obj)`, `GH.fileUrl(path)`, `GH.parseArgs/fmtArgs`, `GH.sysName(id)`.
Always escape user data with `GH.esc`. Do not rely on element ids you did not create. Use classes already in `app.css` (`.btn`, `.panel`, `.card`, `.grid`, `.pill`) and put new CSS in `src/css/<feature>.css` scoped by a prefix.
See `src/ui/example.js`.

## Backend (`main/handlers/<pkg>.js`)
```js
exports.register = (ipcMain, { state, scan, ctx, storage }) => {
  ipcMain.handle('mypkg:doThing', async (_e, arg) => { /* validate arg! */ return { ok: true }; });
};
```
Validate every argument from the renderer (types, ids exist in `ctx.games`). Use `kv.js` for your own data file. Push progress to the UI with `ctx.win.webContents.send('mypkg:progress', data)` and subscribe in the renderer with `api.on('mypkg:progress', fn)`.
