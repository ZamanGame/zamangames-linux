# Linux build of the Windows installer (experimental)

Status: app packaging, icons and version resources work on Linux with
electron-builder 26 (pure-JS resedit, no wine). makensis runs natively.
ONE step still needs wine: electron-builder runs the 32-bit NSIS stub to
produce the build-time uninstaller. Our sandbox has no root, so:

- electron-builder's own wine toolset (wine-11.0-linux-x86_64) is broken
  (missing ntdll/wineboot/start components).
- Ubuntu wine64 (setup-wine.sh) starts and runs 64-bit PEs, but the NSIS
  stub is 32-bit, and wine32 needs multiarch (root). Not available here.

Until a 32-bit-capable wine is available (root, or a box with multiarch),
releases keep building on the manual Windows GitHub Actions runner.
Everything else in the pipeline is proven on Linux.

Usage (on a machine with working 32-bit wine or root):
  sh scripts/linux-build/setup-wine.sh        # rootless Ubuntu wine64 shim
  npm ci && npm install --no-save electron-builder@26.18.1
  sh scripts/linux-build/build.sh             # Lite config

Publishing stays: gh release upload to ZamanGame/zamangames-releases
(no Actions runner needed for the upload itself).

## Linux edition (AppImage + tar.gz)

`build.sh` above builds the *Windows* installer on a Linux host. The Linux edition of the app is a
different thing and lives in two scripts:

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

Testing: `qa/linux-verify.js` and `qa/linux-shots2.js` are Electron test hooks that assert the
Linux paths and write screenshots, e.g.

    GH_USERDATA=/tmp/gh-demo/userdata GH_TEST_HOOK=$PWD/qa/linux-verify.js \
      xvfb-run -a <extracted AppDir>/AppRun --no-sandbox
