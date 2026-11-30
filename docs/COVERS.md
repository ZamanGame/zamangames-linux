# Covers system / نظام الأغلفة

ملخص بالعربي: الأغلفة ملفات محلية بس، التطبيق مش بينزّل أغلفة من النت. تحط صورة جنب اسم اللعبة في فولدر `Covers/<المنصة>/` وهتظهر. لو مفيش صورة، بنعرض غلاف مؤقت جاهز بدل الصورة المكسورة.

## Rules

1. Local files only. The app never downloads or scrapes cover art, so nothing copyrighted is fetched and no hotlink can break. The user adds their own scans or free art.
2. One folder per platform: `Covers/<platformId>/`.
3. Accepted formats: `.png`, `.jpg`, `.jpeg`, `.webp`, `.svg`.
4. Near-square covers look best in the 6-column grid; any aspect works because cards crop with `object-fit: cover`.

## Filename matching

For a ROM file the app looks in `Covers/<platformId>/` in this order:

1. Exact base name: `Roms/sega/Sonic.gen` matches `Covers/sega/Sonic.png` (any accepted extension, case-insensitive).
2. Normalized name: the ROM name is normalized (extension removed, region tags like `(USA)` and `[!]` removed, `_` and `.` become spaces, lowercased) and compared to normalized cover names. So `Sonic_The_Hedgehog_(USA)_[!].gen` matches `sonic the hedgehog.png`.
3. Fallback: the bundled placeholder SVG for that platform (`src/assets/placeholder-covers/<platformId>.svg`, with `generic.svg` as a last resort). The grid therefore never renders a broken image.

Normalization and matching live in `normalizeRomName` and `resolveCover` in `src/lib/emulatorPack.cjs`, with unit tests in `tests/covers.test.mjs`.

## Placeholders

`src/assets/placeholder-covers/` ships one 512x512 SVG per platform (`ps2`, `ps1`, `psp`, `switch`, `sega`, `atari`) plus `generic.svg`, styled on the Classic Blue theme (navy background, cyan ring, platform short code). They are original art made for this project, so they can be bundled freely. The renderer should always use `resolveCover` (directly or through the IPC handler in INTEGRATION.md) instead of building cover paths by hand.

## Homebrew covers

The verified homebrew set (docs/HOMEBREW.md) intentionally ships without cover art, since the authors' artwork is not separately licensed for bundling. Those games show the placeholder until the user adds art they have the right to use.

## Opt-in automatic covers (current system)

The section above describes the original local-only design. The shipped system adds an
opt-in download mode (main/covers.js + main/covers-auto.js): OFF by default, enabled only
after the user accepts the in-app notice, one cover per game fetched on demand and cached
locally. The user's own images always win.

### Sources and what resolution they actually serve (measured 2026-11-27)

Only one upstream exists: the libretro-thumbnails project, served from two interchangeable
hosts (thumbnails.libretro.com and raw.githubusercontent.com/libretro-thumbnails). Both
serve the identical PNG files, so there is no "higher resolution" host to prefer.

| System (example file) | Named_Boxarts size |
| --- | --- |
| PS1 - Crash Bandicoot (USA) | 512x512 |
| Genesis - Sonic The Hedgehog (USA, Europe) | 512x720 |
| SNES - Super Mario World (USA) | 512x357 |
| GBA - Pokemon FireRed (USA, Europe) | 512x512 |
| NES - Super Mario Bros. (World) | 355x512 |

Box art tops out around 512 px wide. Nothing on these hosts approaches fullscreen width,
which is why the home hero no longer stretches small art (see below).

### PS3 name matching via PARAM.SFO

PS3 dumps are often named after their serial ("BCES01145.iso") or nothing like the real
title, so file-name guesses miss. main/ps3-sfo.js reads PARAM.SFO - from a JB folder
(`<folder>/PS3_GAME/PARAM.SFO`, case-insensitive) or a plain ISO9660 image
(`/PS3_GAME/PARAM.SFO`) - and its TITLE leads the candidate list (main/covers-auto.js
fetchForGame passes it as extraTitles). Read-only; malformed files just fall back to
file-name matching.

Known upstream limit: the libretro PS3 boxart set itself is tiny (67 titles in the bundled
index, generated 2026-11-27), so many PS3 games simply have no cover to find. That is a
source gap, not a matching bug.

### Home hero fit

The hero measures each cover's real pixel size once (src/ui/ps-home.js measureHero).
Art narrower than 1100 px (all libretro box art) is drawn at natural height (58vh),
centered, over the system gradient - never stretched fullscreen. Wider art still fills
the screen. The decision helper is heroFit in src/ui/covers.js (tests/covers-hero.test.js).

### More sources (same day, second pass): by serial/code, every console

Lookup order per game: local own image -> libretro-thumbnails (name) -> GameTDB (DS/3DS,
by game code) -> archive.org cover scans (by [SERIAL] or title+system). All behind the
same opt-in notice (v2 names all three libraries), the same local cache, and the same
offline fallback (local files, then placeholders). Identity comes from the dumps
themselves (main/rom-id.js): PS2/PS1 serial from SYSTEM.CNF or the root executable, PSP
DISC_ID+TITLE from PARAM.SFO, PS3 TITLE_ID+TITLE, DS/3DS game code from the ROM header.

- archive.org scans are community 600-1200 DPI scans (multi-MB PNG/JPG) - the
  highest-resolution source we have, and the only one with real PS3 coverage
  (verified: Minecraft PS3 box art downloads and renders).
- GameTDB (art.gametdb.com): DS/3DS only. Unverified from the build sandbox (host
  unreachable there); strict timeouts, skipped silently when down.
- PCSX2 GameIndex.yaml (official PCSX2 repo) supplies PS2 serial->real title+region, so
  serial-named dumps match libretro by name.
- Note: many archive.org scans are the full wraparound (back+spine+front). They render
  fine as hero art; a front-only crop is a possible later improvement.
