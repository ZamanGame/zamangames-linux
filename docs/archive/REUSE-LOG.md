# Reuse log

Every piece of code or data taken from another project. Only MIT, BSD, Apache-2.0 or zlib. GPL, AGPL and unlicensed repos are ideas only and were not copied.

| Date | Source URL | Commit | License | Files taken | Used for |
|---|---|---|---|---|---|
| 2026-11-26 | https://github.com/JosefNemec/Playnite | 8c08a305d68e287e71984ea691239212a6046cf7 | MIT | source/Playnite/Emulation/Platforms.yaml, source/Playnite/Emulation/Emulators/*/emulator.yaml (95 files), LICENSE.md | Emulator and system definitions with extensions and launch args (data/emulator-defs.json) |
| 2026-11-26 | https://github.com/Abdess/retrobios | f51802ab31570675f8a5fd1d846b79d869538075 | MIT (metadata only; BIOS files are not covered and were never fetched) | LICENSE, NOTICE, emulators/duckstation.yml, emulators/pcsx2.yml, emulators/beetle_psx.yml (file names and MD5/SHA1 only) | data/bios-known.json via scripts/build-bios-known.py, used to recognize a user's own PS1/PS2 BIOS by hash. The 104 DuckStation hashes were cross-checked against DuckStation's own source (104 of 104 match). |

| 2026-11-26 | https://github.com/gabomdq/SDL_GameControllerDB | 01af257a606ebec9b932f274129c383873bbda67 | zlib | LICENSE, gamecontrollerdb.txt (Windows entries only, names by vendor:product) | third-party/sdl-gamecontrollerdb/, converted into src/ui/pad-db.js by scripts/build-pad-db.js, used to show a connected pad's proper name when no built-in profile matches |

Checked and not used (license): libretro-database is CC-BY-SA-4.0 (share-alike), so its data is not copied.
