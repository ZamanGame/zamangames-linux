# Emulator command lines: sources (checked Nov 2026)

| Emulator | Template used | Source |
|---|---|---|
| DuckStation | `-fullscreen -batch -- <file>` | Official wiki, Command Line Arguments: https://github.com/stenzek/duckstation/wiki/Command-Line-Arguments (`-batch`, `-fullscreen`, `--` ends options and takes a filename with spaces) |
| PCSX2 (Qt) | `-fullscreen -batch -- <file>` | Official docs: https://pcsx2.net/docs/advanced/cli/ (example `pcsx2-qt.exe -fullscreen -batch -- D:\Games\ROMs\PS2\Final Fantasy X.iso`) |
| PPSSPP | `--fullscreen --pause-menu-exit <file>` | Checked earlier against the PPSSPP flag list |
| Eden | `-f -g <file>` | Playnite built-in profile for Eden (`-f -g "{ImagePath}"`): https://github.com/JosefNemec/Playnite/commit/e5a079d0c72ddd778d3fb0b025997e3dd23bb45e (third-party profile, not Eden's own docs) |
| RPCS3 | `--no-gui --fullscreen <path>` | Verified in the RPCS3 source (rpcs3/rpcs3.cpp, GPLv2): `no-gui` requires a boot target (EBOOT.BIN, game folder or ISO), `fullscreen` is only valid together with `no-gui`. https://github.com/RPCS3/rpcs3 |
| mGBA | `-f <file>` | Playnite profile uses the plain file path; `-f` is mGBA's fullscreen flag (not re-checked this round) |
| RetroArch | `-L <core> <file> -f` | RetroArch docs (`-L`, `-f`) |
| Stella | `-fullscreen 1 <file>` | Official Stella docs, "Using the Command Line" (`stella [options] ROM_FILENAME`, `-fullscreen <1|0>`): https://stella-emu.github.io/docs/index.html |

Everything is still editable per system in Settings, with "show command" and "--help" buttons.
Not run on a real emulator yet: only the command shapes are checked against docs.


## PlayStation 3 notes
- Emulator: RPCS3 (open source, GPLv2). Download it yourself from https://rpcs3.net. Zaman Games never bundles it.
- Firmware: download PS3UPDAT.PUP from Sony's official PS3 system software page and install it in RPCS3 (File > Install Firmware). Not bundled, not downloaded by Zaman Games.
- Games: put .iso files in Games\PlayStation 3 (folder-format games: add them in RPCS3 itself). Games you own and dumped yourself only.
- Hardware: PS3 emulation is heavy. RPCS3 asks for a modern 6+ core CPU with AVX2 support, a Vulkan-capable GPU and 8 GB+ RAM (check rpcs3.net/quickstart for the current list).
