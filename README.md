# Zaman Games for Linux (experimental)

Linux edition packaging for Zaman Games (AppImage and tar.gz). Status: experimental, not yet played on a real Linux desktop.

This repo holds the Linux-specific build scripts, core and emulator pins, and the electron-builder config:

- `scripts/linux-build/` fetch and build scripts (`fetch-linux-assets.js`, `build-linux.js`, `build-appimage.sh`)
- `data/core-pins-linux.json`, `data/emulator-pins-linux.json` pinned sources and hashes
- `build/builder.linux.json` electron-builder config

The Electron app itself (UI, main process, `main/platform.js` Linux mapping) is shared with the Windows app and lives in `ZamanGame/zamangames-windows` (private). To build, check out that repo and copy these files into it, then run `sh scripts/linux-build/build-appimage.sh`.

No BIOS, firmware or ROMs are ever bundled.

MIT. © Sana Software / سنا للبرمجيات
