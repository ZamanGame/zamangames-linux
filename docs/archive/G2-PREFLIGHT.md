# G2 — Pre-launch check (preflight)

Blocks a launch with a clear, bilingual dialog when something the game needs is missing,
instead of letting the emulator fail silently or with a cryptic exit code.

## Files

| File | What it does |
|---|---|
| `main/preflight.js` | `preflight(system, game, opts?)` -> array of problems. Read-only. |
| `main/handlers/g2.js` | IPC channel `g2:preflight` (validates the game id, returns `{ ok, problems }`). |
| `src/ui/preflight.js` | Dialog module. Exposes `GH.preflight.{launch, check, show, close}`. |
| `src/css/preflight.css` | Dialog styles, all scoped under `.g2-`. |
| `tests/preflight.test.js` | 17 tests: backend logic, IPC handler, dialog strings/behavior in a stub DOM. |

## API

```js
const { preflight } = require('./main/preflight');
const problems = preflight(system, game); // system: SYSTEMS entry or id string; game: { path, title?, exe? }
```

Every problem has a stable `code` plus Arabic and English messages, each with a fix hint:

```js
{ code: 'bios_missing', subject: 'bios', name: 'ps1', path: 'D:\\Emu\\BIOS\\ps1',
  messages: { en: { text, fix }, ar: { text, fix } } }
```

| Code | Meaning | Fix hint tells the user to |
|---|---|---|
| `emulator_missing` | emulator exe not found anywhere | install it / set its path / add a search folder |
| `core_missing` | RetroArch core dll absent from the cores dir | install it via RetroArch's Core Downloader |
| `bios_missing` | required BIOS folder has no matching file | dump the BIOS from their own console |
| `game_missing` | the game file path does not exist | reconnect the drive / re-scan |
| `path_unreadable` | path exists but cannot be read | fix permissions / replug drive / cloud placeholder |
| `unknown_system` | system id not in `SYSTEMS` | re-scan; report if it persists |

Checks run in a stable order (emulator, core, BIOS, game file) and ALL problems are returned at once.
The core check is skipped when the emulator itself is missing (its path decides the cores folder).
Everything is injectable via `opts` (`env`, `platform`, `appDir`, `reg`, `resolveLnk`, `searchDirs`,
`settings`, `readable`) so tests run on any OS.

## Integration note (integrator-owned files, one line each)

1. `main/handlers/index.js`: add `require('./g2'), // G2` to the list.
2. `src/index.html`: add `<link rel="stylesheet" href="css/preflight.css">` and
   `<script src="ui/preflight.js"></script>` (after `app.js`).
3. `src/app.js`: in `play(id)`, call `GH.preflight.launch(id)` instead of invoking `launch` directly
   (it launches when clean, shows the dialog when not, and reuses the same error toasts).
   Big Picture / home Play buttons already go through `play(id)` / `#mPlay`, so no further wiring.
4. i18n: the module self-registers its `g2*` keys via `Object.assign(I18N...)`; nothing to add.
