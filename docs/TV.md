# TV mode and controller navigation

Files: `src/ui/bigpicture.js`, `src/ui/input.js`, `src/ui/dialog.js` (focus only), `src/ui/pad-setup.js` (hint text), `src/css/tv.css`.

## Buttons (Xbox names; PlayStation and generic show their own)
| Where | Button | Does |
|---|---|---|
| Shelves | D-Pad / left stick | Move between games and shelves |
| Shelves | LB / RB | Page back / forward inside the shelf (one screen minus one tile) |
| Shelves | Right stick up/down | Jump to the previous / next shelf. Hold it for more than 1.2 s and it repeats twice as fast |
| Shelves | Right stick left/right | Same as LB / RB |
| Shelves | A / X / Y / View | Details / Play / Favorite / Search |
| Shelves | Up from the first shelf | Top bar: Search, What I need from you, Exit. Left/right move, A presses, B or Down goes back |
| Anywhere in TV mode | B | One step back: keyboard, then search text, then top bar, then first game, then leave TV mode. Menu leaves at once |
| Dialogs | D-Pad | Move focus. Up/down on a select change its option, left/right leave it |
| Dialogs | B | Close. If the dialog has no close button, B presses its Cancel button |
| Dialogs | LB / RB | Previous / next control. Right stick scrolls the body |
| Any other page (needs, settings, library) | D-Pad | Moves by position over every button, so nothing is unreachable |
| Any other page | Right stick | Scrolls the page. B goes back to Home |

The "What I need from you" page is reachable from TV mode (top bar) and from the normal sidebar (LB/RB cycle).

## Hints
`GH.input.hintsHtml(items)` shows the keyboard keys until a pad is used, then the pad's own names. Layout is picked from the pad id: Xbox (045e, "xbox", "xinput"), PlayStation (054c), otherwise generic, which names buttons by position (Bottom, Right, Left, Top, Select, Start) because letters differ between Nintendo, 8BitDo and others. The Settings list lets the user force one.

## Sizes
All TV sizes are rem tokens in `tv.css` (`--tv-*`). In TV mode the root size is `100vh / 54`, so 1rem is 20 px at 1080p and 40 px at 4K, and the shared dialogs scale with it. Focus ring: `--tv-ring-w` 0.25rem (5 px at 1080p, 10 px at 4K), white, with a dark gap. Smallest text: 1.1rem (22 px at 1080p).

## Tests and screenshots
- `tests/tv-input.test.js`: pure logic (runs everywhere).
- `tests/tv-browser.test.js`: the real `index.html` in Chrome with a mocked preload, synthetic pad. Skips unless `puppeteer-core` and Chrome exist (`npm i --no-save puppeteer-core`; `CHROME_PATH`, `PUPPETEER_PATH` override).
- `tests/tv-shots.js`: 1080p and 4K screenshots, English and Arabic (`TV_SHOTS=/tmp/tv-shots node tests/tv-shots.js`, `TV_ONLY=4k` for one size).
- `tests/tv-harness.js`: shared launcher.

## Needs from shared files (integrator)
`src/index.html`: `<link rel="stylesheet" href="css/tv.css">` after `css/dialog.css`.
