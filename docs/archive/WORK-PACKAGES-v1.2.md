# Zaman Games v1.2: 8 work packages (4 backend, 4 frontend)

Read `ARCHITECTURE.md` and `EXTENDING.md` first. Each package owns only the files listed. Deliver a patch limited to those files, tests, and a short integration note. Legal baseline for all: no games, BIOS, keys, firmware, emulators or third-party art in the repo or the build.

## Backend

### B1 Storage, settings, backup (owns `main/storage.js`, `main/handlers/backup.js`, `tests/storage.test.js`)
Do: schema version field plus migrations; keep `data.json.bak` and recover from a corrupt file; export and import of settings, favorites, play time and custom covers as one zip-free folder or JSON bundle; optional auto-backup on exit (keep last 5). Channels: `backup:export`, `backup:import`, `backup:list`.
Accept: corrupt `data.json` loads from `.bak` without losing favorites; export then import into an empty userData restores identical settings and meta; a v1.1 `data.json` migrates without data loss; atomic writes survive a kill during save (test by writing a partial tmp file).
Test: `node --test` with temp `GH_USERDATA`; no Electron.

### B2 Library scanner and covers service (owns `main/scanner.js`, `main/covers.js`, `main/handlers/library.js`, `tests/scanner.test.js`)
Do: (a) non-blocking scan with progress events and an incremental mode; optional folder watching with debounce; multi-disc `.m3u` grouping; duplicate detection; better title cleaning (region and revision tags, "The" suffix). (b) Optional cover download, OFF by default, only on a user click, runs on the user's own machine: fetch from the public libretro thumbnails server (`https://thumbnails.libretro.com/<System folder>/Named_Boxarts/<name>.png`), match by cleaned game name with the libretro naming rules (special characters `&*/:`<>?\|` become `_`), cache in `userData/covers/` and index in `kv.js`, rate limit (max 4 parallel, retry with backoff), cancel support, per-game result list (found, not found, error). IMPORTANT: the URL layout and system folder names must be verified first against the libretro docs or a live request; during planning we could not confirm them (requests from our build box returned 404), so do not hardcode on assumption. Switch has no known libretro set: mark unsupported. Channels: `library:scanAsync`, `covers:download` (gameIds or "all missing"), `covers:cancel`, event `covers:progress`.
Accept: 5,000 fake files scan in under 2 s without freezing the UI; second scan only touches changed folders; download only runs after explicit user action and never at startup; cached covers work offline; with the network blocked the app does not error or hang; nothing is downloaded unless the toggle is on.
Test: unit tests on name matching and URL building (pure functions); download tested against a local HTTP server fixture serving fake PNGs.

### B3 Emulators, systems, BIOS doctor (owns `main/emulators.js`, `src/systems.js`, `main/handlers/doctor.js`, `tests/emulators.test.js`)
Do: smarter detection (Start Menu shortcuts, App Paths registry via `reg query`, portable folders next to the app, user-chosen search folders); RetroArch core discovery (read `libretro_directory` from `retroarch.cfg`); add systems with the same pattern ( Arg templates for DuckStation, PCSX2 and Eden are unverified: add a `verified: false` flag and a safe `--help` parse helper. Channels: `doctor:run`, `doctor:fix` (only sets paths, never downloads).
Accept: doctor returns a pass/fail with reason for every enabled system on a machine with nothing installed; detection finds a fake emulator placed in each candidate location (test fixtures); disabling a system hides it from `state().systems` through the integrator hook; arg building handles spaces and quotes.
Test: unit tests with temp dirs; Windows-only paths tested by injecting an `env` object.

### B4 Launcher and sessions (owns `main/launcher.js`, `main/sessions.js`, `main/handlers/sessions.js`, `tests/launcher.test.js`)
Do: reliable session tracking when the launched process hands off to another process (track by pid, fall back to window/process name); detect a failed launch (exit code not 0 in under 10 s) and report a short reason plus last stdout/stderr lines (capture to a ring buffer log in `userData/launch.log`, max 1 MB); session history file (`sessions.json` via `kv.js`: game id, start, end, exit code); stats queries (per game, per week); safe kill ("stop game") from the UI; guard against double launch of the same game. Channels: `sessions:list`, `sessions:stats`, `launcher:stop`, `launcher:log`, event `game:failed`.
Accept: fake emulator that exits 1 after 1 s produces `game:failed` with the log tail; a fake emulator that spawns a child and exits still counts play time until the child ends; double click on Play launches once; `launcher:stop` ends the process tree on Windows (`taskkill /T`) and on Linux in tests.
Test: `node --test` with fake emulator scripts from `scripts/demo-data.js`.

## Frontend

### F1 Library views (owns `src/ui/library.js`, `src/css/library.css`)
Do: filter bar (system, favorites, played/unplayed, tag), user collections and tags (stored through `GH.invoke('library:...')` only after B2 provides it, until then in `localStorage`), list view toggle, large-library performance (virtual or chunked rendering for 5,000 games), alphabet jump bar (Arabic and Latin), saved sort and view choice. Registers a view, does not replace the core grid.
Accept: 5,000 demo games scroll at 60 fps in the screenshot harness; alphabet bar jumps correctly in RTL; no regression in keyboard and gamepad focus.
Test: Electron E2E hook with generated games; screenshots at 1280x800 and 900x600, Arabic and English.

### F2 Game detail and covers UI (owns `src/ui/detail.js`, `src/css/detail.css`)
Do: modal sections: tags, notes, play history chart (from sessions), launch failure explanation, "Open emulator settings for this game". Covers: a "Download covers" section in Settings and in the system view that is OFF by default, explains what is fetched and from where, requires a click, shows progress, cancel, and a results list; per-game "fetch cover". Cover crop and zoom preview, drag and drop an image onto the card.
Accept: no network call happens until the user turns the toggle on and clicks; progress UI updates from `covers:progress`; failures show per-game reasons; Arabic RTL layout correct.
Test: E2E with a mocked `GH.invoke`; screenshots in both languages.

### F3 Onboarding and settings polish (owns `src/ui/onboarding.js`, `src/ui/settings-extra.js`, `src/css/onboarding.css`)
Do: first-run wizard (language, games folders, emulator detection with the doctor report from B3, BIOS explanation that files must be the user's own dumps, finish), doctor panel in Settings with per-system status and "fix" buttons, import and export backup UI (B1), settings search, themes (dark, light, high contrast) via CSS variables in its own css file.
Accept: wizard appears only when no games folder is set and can be skipped and reopened; every doctor reason is translated; themes keep contrast ratio at least 4.5:1 for text (checked by a script).
Test: E2E starting from empty userData; screenshots of each wizard step.

### F4 Big Picture, input, accessibility (owns `src/ui/bigpicture.js`, `src/ui/input.js`, `src/css/bigpicture.css`)
Do: a real Big Picture layout (horizontal shelf per system, large focused cover with details, sound-free but with smooth focus animation), gamepad remapping and button hints for Xbox and PlayStation layouts, on-screen keyboard for search with a controller, focus ring and screen-reader labels, RTL-correct arrow navigation (left and right swap in Arabic), reduced-motion support. Works through GH hooks; core `app.js` Big Picture toggle stays and calls into your module if present (`GH.bigPicture` hook added by the integrator).
Accept: every action reachable with only a gamepad or only a keyboard; arrow keys follow visual direction in RTL; no focus trap in modals; works at 1920x1080 and 1280x720.
Test: synthetic gamepad events in the E2E hook; screenshots in Big Picture, Arabic and English.

## Integration contract
- Integrator merges in order B1, B3, B4, B2 then F3, F1, F2, F4, re-running `npm test` and the E2E screenshot script after each.
- Shared fields are added by the integrator only: `state().sessions`, `state().doctor`, game `tags`, `settings.<pkg>`.
- Conflicts are resolved in favor of the package that owns the file.
