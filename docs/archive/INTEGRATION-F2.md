# F2 — Game detail & covers UI: integration note + report

## Files delivered (all owned by F2)
- `src/ui/detail.js` — feature module (tags, notes, play history, launch-failure box, cover tools, cover-download UI). Pure helpers exported for `node --test`.
- `src/css/detail.css` — styles, all classes prefixed `f2-`, RTL-safe (logical properties).
- `tests/f2-detail.test.js` — 5 unit tests for the pure helpers.
- `scripts/shots-hook-f2.js` — E2E screenshot harness with mocked `GH.invoke`.
- `screenshots/` — 13 real Electron (xvfb) screenshots, Arabic + English.

## Integration lines (integrator owns these files)
`src/index.html` — add inside the two marked lists:
```html
<link rel="stylesheet" href="css/detail.css"> <!-- F2 -->
<script src="ui/detail.js"></script> <!-- F2 -->
```
`main/handlers/index.js` — no lines needed (F2 is renderer-only).

## Channels consumed (already in B2/B4 sheets; all calls degrade gracefully if absent)
- B2: `covers:download(gameIds | "all missing")`, `covers:cancel`, event `covers:progress`.
- B4: `sessions:list(gameId)` (array / {sessions} / {byGame} shapes all accepted), `launcher:log(gameId)`, event `game:failed`.

## Optional channels (implemented with fallbacks; add only if convenient)
- `launcher:emuSettings(gameId)` (B4): open the emulator GUI without a game. Fallback: reveal the emulator exe in its folder + toast.
- `covers:setFromData(gameId, dataUrl)` (B2): save a drag-dropped cover to `userData/covers/`. Fallback: data URL stored in `settings.f2.droppedCovers`.
- `library:setTags(gameId, tags[])` (per F1 note). Fallback: `game:patch {tags}` if the integrator exposes `game.tags`, else `settings.f2.tags`.

## What was built
- Modal sections: tags (add/remove chips), notes, play history (14-day SVG chart + recent sessions with exit codes), launch-failure explanation with launch-log viewer, per-game "Fetch cover", "Open emulator settings", "Zoom / crop cover".
- Cover downloads: Settings section + system-view bar, OFF by default with an explanation of what is fetched and from where (libretro thumbnails), download only after toggle + click, live progress bar, cancel, per-game found/not-found/error results list. Switch marked unsupported. No network call happens at startup or render time.
- Cover crop/zoom: overlay with wheel/slider zoom, drag pan, apply/reset; stored per game and applied to card + modal art.
- Drag and drop an image onto any card or the modal art to set its cover (type + 3 MB size validated).
- All strings Arabic + English, keys prefixed `f2`, RTL layout verified by screenshot.

## Tests run
- `npm test` — 8/8 pass (3 base + 5 F2).
- E2E: `GH_USERDATA=/tmp/gh-demo/userdata GH_TEST_HOOK=scripts/shots-hook-f2.js xvfb-run -a electron --no-sandbox .` with mocked B2/B4 channels — 13 screenshots, no console errors; health check {coverbar: true, tags: 2, dlDone: 6}.

## Known gaps
- B2/B4 payload field names (`covers:progress`, `sessions:list`) are consumed defensively across the plausible shapes since the backends are built in parallel; confirm against the merged B2/B4 and simplify if they differ.
- Tag storage uses the fallback chain above until the integrator wires the shared `game.tags` field (per the integration contract).
- Dropped-cover fallback stores data URLs inside `data.json` (fine for occasional use); adding `covers:setFromData` in B2 moves them to files.
