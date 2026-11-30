# BIOS per platform / البايوس لكل منصة

ملخص بالعربي: اللي محتاج بايوس فعلاً هو PS2 وPS1 وبشكل جزئي الـ Switch. سيجا وأتاري وPSP مش محتاجين أي بايوس. مفيش أي ملف بايوس محمي بحقوق نشر هيتنزّل أو يتطلب؛ الحل القانوني هو تسحبه من جهازك أنت، والاستثناء الوحيد هو OpenBIOS المفتوح للـ PS1.

| Platform | BIOS needed? | Where it goes | Legal path |
|---|---|---|---|
| PS2 | Yes | `BIOS/ps2/` | Dump from your own PS2 with the official PCSX2 guide. No open replacement exists. |
| PS1 | Yes (soft) | `BIOS/ps1/` | Dump from your own PS1 for full compatibility, or use the open OpenBIOS (MIT). |
| Switch | Partial | `BIOS/switch/keys/`, `BIOS/switch/firmware/` | Retail games need prod.keys + firmware dumped from your own console. Homebrew `.nro` runs with no keys at all. |
| Sega (Genesis / MD / MS) | No | not used | Emulators (Genesis Plus GX, BlastEm) work with no BIOS. |
| Atari 2600 | No | not used | Stella works with no BIOS. |
| PSP | No | not used | PPSSPP emulates the system software (HLE), no BIOS file needed. |

## PS2 (PCSX2)

PCSX2 cannot run any game without a real PS2 BIOS. The only legal way is dumping it from a console you own. The official step-by-step guide is the PCSX2 documentation: https://pcsx2.net/docs/setup/bios

Expected files in `BIOS/ps2/`: `scph*****.bin` plus its `.erom`, `.rom1`, `.rom2`, `.mec` siblings depending on model. There is no legal download and no working open replacement, so the launcher should show a friendly "dump your own BIOS" state instead of searching the web.

## PS1 (DuckStation / PCSX-Redux)

Retail BIOS: `scph****.bin` dumped from your own PS1 goes in `BIOS/ps1/`.

Open fallback (verified): **OpenBIOS** by the PCSX-Redux authors, MIT license (https://github.com/pcsx-redux/nugget/blob/main/LICENSE, project page https://pcsx-redux.consoledev.net/openbios/). It boots a large part of the library and is good enough for testing and for many games. The BIOS page now has its own **Install OpenBIOS** button (`zg:openbios-install`): one explicit click, HTTPS from the pinned raw.githubusercontent.com URL, size-capped and SHA-256 verified (hash and size pinned in `src/data/platforms.json`), installed to `BIOS/ps1/openbios.bin`. It does not require or grant the `freeGamesOptIn` homebrew switch: every game download still needs that separate opt-in. DuckStation and PCSX-Redux both accept it as the BIOS file. When the user later dumps their real BIOS, prefer it and keep OpenBIOS as fallback.

PS3 is import-only: Sony publishes `PS3UPDAT.PUP` over HTTP, so the app never downloads it (HTTPS-only rule). The user downloads it from Sony and installs it inside RPCS3 (`File` → `Install Firmware`); the BIOS/checklist pages only guide and detect it.

## Nintendo Switch

- Homebrew `.nro` files (like the bundled 2048) run in a Switch emulator with **no keys and no firmware**.
- Retail dumps (`.nsp`, `.xci`) need `prod.keys` and a firmware dump from the user's own console, placed in `BIOS/switch/keys/` and `BIOS/switch/firmware/`. These are console-specific; there is no legal download source, so the app must never fetch them.

## Sega, Atari, PSP

No BIOS files are needed for the supported Sega systems (Genesis / Mega Drive / Master System via Genesis Plus GX or BlastEm), Atari 2600 (Stella), or PSP (PPSSPP uses high-level emulation of the PSP OS). Their `BIOS/<platform>/` folders are created only to keep the tree uniform and may stay empty.

## Expected code paths

`src/data/platforms.json` carries the machine-readable version of this file: `bios.required`, `bios.homebrewRunsWithoutBios`, `bios.dir`, `bios.expectedFiles`, `bios.openFallback`. The helper `getBiosStatus(rootDir, platformId)` in `src/lib/emulatorPack.cjs` reports what is present so the UI can show a clear state per platform (ready, needs BIOS, or open fallback available).
