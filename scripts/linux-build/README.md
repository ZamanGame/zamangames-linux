# Linux build (AppImage + tar.gz)

    node scripts/linux-build/fetch-linux-assets.js   # RetroArch, Electron, .so cores, appimagetool
    node scripts/linux-build/build-linux.js          # -> dist/ZamanGames-Linux-<version>-x86_64.AppImage + .tar.gz

or both at once: `sh scripts/linux-build/build-appimage.sh [--version 1.0.22-linux.1]`.

How the Linux build differs from Windows (Windows output is untouched):

- `main.js` sets `ZG_LINUX_NATIVE=1` on Linux, so `main/platform.js` maps the core names in
  `src/systems.js` (`*_libretro.dll`) to the real Linux files (`*_libretro.so`).
- Emulator detection on Linux looks on `PATH` and in the usual install folders (`main/emulators.js`,
  `LINUX_BIN`), since there is no registry or Start Menu.
- Cores ship as `.so` zips in `data/cores-linux` with `data/core-pins-linux.json`
  (`main/handlers/core-restore.js` picks the folder and the name pattern per platform). A core is
  unpacked into `<userData>/Cores` the first time its system launches.
- RetroArch is bundled (official libretro Linux x86_64 build) under `resources/Emulators/RetroArch`
  with `bundled-emulators.json`. An AppImage mount is read-only, so the app mirrors that folder once
  into the user data folder, exactly like a Windows install under Program Files.
- Windows-only features are off on Linux: the update notifier (`update-check.js`), the one-click
  emulator installer catalogue (`emu-install.js`) and the automatic core updater (`core-update.js`).
- Every system card carries the "تجريبي" badge on Linux: no system has been played on a real Linux
  desktop yet. PS3 still needs the user's own firmware; nothing BIOS/firmware/ROM is ever bundled.


## نشر إصدار لينكس

`GITHUB_TOKEN=... node scripts/linux-build/publish-release.js --version 1.0.26-linux.N --notes-file /tmp/notes.md`

السكربت هو اللي بيحدد التاج (`v` + النسخة، مثال `v1.0.26-linux.18`) والعنوان (`ZamanGames Linux 1.0.26-linux.N`، ASCII بس)، بيرفع الـ AppImage والـ tar.gz مع ملفات sha256، وبيكتب البصمات ولينكات VirusTotal في وصف الإصدار. `--dry-run` بيطبع التاج والعنوان من غير ما يرفع حاجة.
