# Third-party notices

Zaman Games / ألعاب زمان — (c) 2026 Sana Software. MIT License (see LICENSE).

## Shipped with the app
| Component | License | Notes |
|---|---|---|
| Electron 33 | MIT | License text ships as LICENSE next to the exe |
| Chromium (inside Electron) | BSD-3-Clause and others | Full list ships as LICENSES.chromium.html |
| IBM Plex Sans Arabic font | SIL OFL 1.1 | License text: src/assets/fonts/OFL-IBMPlexSansArabic.txt |
| Icons and logo | Original, CC0 | src/assets/icons/LICENSE.md |

The app has no npm runtime dependencies.

## Build tools only (not shipped)
electron-builder, @electron/packager and their dependencies: mostly MIT and ISC, plus Apache-2.0, BSD, BlueOak-1.0.0, CC0, WTFPL, Python-2.0, and CC-BY-3.0 (spdx-exceptions, data only). None of these are copied into the installer.

## Data reused from other projects
| Source | License | What we use | Where |
|---|---|---|---|
| Playnite (https://github.com/JosefNemec/Playnite, commit 8c08a305d68e287e71984ea691239212a6046cf7), Copyright (c) 2020 Josef Nemec | MIT | Emulator definitions (launch arguments, file extensions, executable names) and the platform list | third-party/playnite/ (license text in third-party/playnite/LICENSE.txt), converted into data/emulator-defs.json by scripts/build-emu-defs.py |
| RetroBIOS metadata (https://github.com/Abdess/retrobios, commit f51802ab31570675f8a5fd1d846b79d869538075), Copyright (c) 2020 Abdess | MIT (metadata only) | PS1/PS2 BIOS file names and MD5 hashes, to recognize files the user owns. No BIOS file is taken from that project. | data/bios-known.json, third-party/retrobios (LICENSE.txt and NOTICE.txt) |
| SDL_GameControllerDB (https://github.com/gabomdq/SDL_GameControllerDB, commit 01af257a606ebec9b932f274129c383873bbda67), Copyright (c) 1997-2025 Sam Lantinga | zlib | Controller names by vendor/product, Windows entries only, to name a connected pad no built-in profile knows; the raw db file also ships in the installer for per-model melonDS pad bindings | third-party/sdl-gamecontrollerdb/ (license text in third-party/sdl-gamecontrollerdb/LICENSE.txt), converted into src/ui/pad-db.js by scripts/build-pad-db.js |

## Programs the app launches (separate processes; the emulators themselves are not part of this repository)
RetroArch (GPL-3.0) runs every supported system through the pinned libretro cores listed below. Eden (GPL-3.0) is the Switch emulator, Play! the optional PS2 no-BIOS mode, and PCSX2 (GPL-3.0), RPCS3 (GPL-2.0) and Xenia stay registered as fallback programs. In Lite the user installs them from their official releases; the launcher starts them as separate processes and does not link or embed their code. Each program keeps its own license, confirmed on its official page.

## libretro cores shipped inside the app
The app ships unmodified official libretro buildbot builds of the cores it launches, as SHA-256-pinned zips in `data/cores/` (pins in `data/core-pins.json`); a missing core is restored from those zips on demand. Licenses per the core pages on docs.libretro.com: FCEUmm (GPLv2), PCSX-ReARMed (GPLv2), Beetle PSX HW / Mednafen PSX (GPLv2), Flycast (GPLv2), Stella (GPLv2), PPSSPP (GPLv2), RPCS3 (GPLv2), mGBA (MPL-2.0), melonDS (GPLv3), Mupen64Plus-Next (GPLv3), LRPS2 (GPLv3, based on PCSX2), Azahar (GPLv2+), Xenia Edge (BSD), Genesis Plus GX (non-commercial) and Snes9x (non-commercial). The two non-commercial cores ship in a free app, unmodified, like the DuckStation build the Full edition used to bundle (CC BY-NC-ND 4.0). Source code: github.com/libretro and each project's upstream repository linked from its docs.libretro.com page.

## Full edition bundled emulators
The Full installer ships unmodified official Windows builds of RetroArch, PCSX2, RPCS3, Xenia, Eden and Play! under `resources/Emulators`. Each one keeps its own license text in `resources/Emulators/LICENSES/`, and `resources/Emulators/THIRD-PARTY-NOTICES.md` lists versions, licenses, official download pages and source-code links. The exact pinned HTTPS artifacts are in `data/emulator-bundle.json` and are checked by size and SHA-256 in `scripts/fetch-bundle-emulators.js`. No games, BIOS images, firmware or keys are bundled. RetroArch ships without its full cores pack: the exact pinned cores the app launches are restored from the app's own `data/cores/` zips.

## Free games in the opt-in catalog
Each item keeps its own license, shown next to it in the app. Nothing is downloaded without the user's own click.

## Device photos (src/assets/systems)

Photos of consoles from Wikimedia Commons (mostly by Evan-Amos), resized and background-cut. Public domain: ps1, ps2, nes, n64, ds, 3ds, switch, atari, gba, genesis, xbox360, gb, gbc, mastersystem. Licensed CC BY-SA 3.0 (author Evan-Amos, https://commons.wikimedia.org): ps3 (PS3-Fat-Console-Set), psp (PSP-1000), snes (SNES-Mod1-Console-Set), dc (Dreamcast-Console-Set). Modified: cropped, background removed, resized.

## Brand logos (src/assets/brands)

Logos of the consoles' makers shown next to the device groups, from Wikimedia Commons (marked Public domain there; the marks stay trademarks of their owners and are used only to name the devices): sony.svg (PlayStation_logo.svg), nintendo.svg (Nintendo.svg), sega.svg (SEGA_logo.svg), xbox.svg (Xbox_360_logo.svg), all from https://commons.wikimedia.org/wiki/File:<name>. Atari has no logo in the app.
