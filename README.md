# Zaman Games for Linux (experimental)

Full standalone source of Zaman Games with the Linux packaging (AppImage and tar.gz). Status: experimental, not yet played on a real Linux desktop.

- App source: `main.js`, `main/`, `src/`, `preload.js` (copied from ZamanGame/zamangames-windows main; the two repos must be kept in sync by hand).
- Linux build: `scripts/linux-build/` (`build-appimage.sh`, `build-linux.js`, `fetch-linux-assets.js`), pins in `data/*-linux.json`, config in `build/builder.linux.json`.
- Tests: `npm ci && npm test`. Known failure: `tests/core-restore.test.js` needs a fixture zip that is not in the repo (same in the Windows repo).
- Build: `sh scripts/linux-build/build-appimage.sh`.

No BIOS, firmware or ROMs are ever bundled. No GitHub Actions.

MIT. © Sana Software / سنا للبرمجيات
