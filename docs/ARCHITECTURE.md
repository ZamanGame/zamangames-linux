# Architecture (working name: Zaman Games, set in src/brand.js) (v1.1 + modular base for v1.2)

Electron app. Two sides that talk only through IPC (`window.api.invoke(channel, ...args)`, defined in `preload.js`).

## Backend = main process (`main.js`, `main/*`)
| File | What it does | Owner in v1.2 |
|---|---|---|
| `main.js` | window + app lifecycle only | integrator |
| `main/ctx.js` | shared in-memory state: `store` (settings, meta), `games`, `win` | integrator |
| `main/util.js`, `main/kv.js` | helpers: `idOf`, `exists`, `walk`; `readJson/writeJson` for a feature's own file in userData | integrator |
| `main/storage.js` | load/save `data.json`, settings patch, per-game meta patch, first-run folder adoption | **B1** |
| `main/scanner.js` | scan game folders, clean titles, cover lookup (also new `main/covers.js`) | **B2** |
| `main/emulators.js` + `src/systems.js` | system/emulator definitions, detection, launch arg templates, BIOS check | **B3** |
| `main/launcher.js` | spawn emulator, play time, `--help` probe, command preview (also new `main/sessions.js`) | **B4** |
| `main/ipc.js` | all IPC channels + `state()` | integrator |
| `main/handlers/index.js` + `main/handlers/<pkg>.js` | each package registers ITS OWN new IPC channels here | one line per package (integrator) |

## Frontend = renderer (`src/*`)
| File | What it does | Owner |
|---|---|---|
| `src/brand.js` | the single place for app name, company, copyright, ids (run `npm run brand` after editing) | integrator |
| `src/index.html` | page shell, script/link lists | integrator |
| `src/app.js` | core UI: nav, grid, home, settings, detail modal, keyboard/gamepad, Big Picture; exposes `window.GH` | integrator |
| `src/i18n.js` | Arabic/English base strings | integrator |
| `src/app.css` | core styles | integrator |
| `src/ui/<feature>.js`, `src/css/<feature>.css` | feature modules, loaded after `app.js`, use only `window.GH` | the package that owns the name |

## Rules that prevent merge collisions
1. A package edits only the files it owns (table above and its package sheet). Everything else is read-only to it.
2. New IPC channels go in the package's own `main/handlers/<pkg>.js` (`register(ipcMain, api)`), with channel names prefixed `<pkg>:`. Do not change existing channel behavior. Adding a field to `state()` or to a game object is done through the integrator.
3. New renderer features register through `GH.registerView / registerModalSection / registerSettingsSection / onRender` (see `EXTENDING.md`). No edits to `app.js`.
4. Strings: add Arabic and English in your own file with `Object.assign(I18N.ar, {...})` and `Object.assign(I18N.en, {...})`, keys prefixed with your package id.
5. Settings: namespace new settings under one key (`settings.<pkg>`), written via `storage.patchSettings({ <pkg>: {...} })`. Extra data goes to your own JSON via `kv.js`.
6. Every package ships tests (see its sheet), keeps `npm test` green, and sends a patch limited to its files plus a 5-line integration note (lines to add to `index.html`, `handlers/index.js`).
7. Safety rules for everyone: no shell strings (spawn with arrays), no bundled games/BIOS/emulators/keys/art, no network calls unless the package sheet says so, and then only user-triggered and off by default.

## Testing
- `npm test`: plain-Node unit tests (`tests/*.test.js`) for storage, scanner, emulators (no Electron needed).
- E2E: Electron under `xvfb-run` with `GH_USERDATA=<temp dir> GH_TEST_HOOK=<script>`; see `scripts/demo-data.js` (fake empty game files + fake emulator that logs args) and `scripts/shots-hook*.js` (drives the UI and captures screenshots).
