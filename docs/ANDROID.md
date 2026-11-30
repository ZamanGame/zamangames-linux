# Android edition: prototype scope

Status: design plus a tested intent builder (`src/android/intent.js`). No APK exists yet.

## What it is
An Arabic RTL launcher for Android. It does not emulate. It starts RetroArch for Android with an intent
(source: https://docs.libretro.com/guides/cli-intro/ , section "On Android").

## Verified against current docs (docs.libretro.com plus the Daijishou wiki and a Stack Overflow thread for the cfg path)
- Start: `am start -n <package>/com.retroarch.browser.retroactivity.RetroActivityFuture`.
- Packages: `com.retroarch`, `com.retroarch.aarch64`, `com.retroarch.ra32`. The activity name is the same.
- Extras: `ROM` (full path), `LIBRETRO` (full core path), optional `CONFIGFILE`, `QUITFOCUS`, `REFRESH`, `IME`.
- Core path: `/data/data/<package>/cores/<name>_libretro_android.so`. It is private to RetroArch; the launcher
  only passes the path string.
- Known issue: launching a second time while RetroArch is already running can do nothing
  (github.com/libretro/RetroArch/issues/13551, closed). Needs a test on a real phone.

## Not verified (needs his phone)
- That the Play Store and F-Droid builds accept the intent from a third-party app on his Android version.
- Whether the cores are already downloaded in RetroArch (the launcher cannot download into its private folder).
- Reading ROMs from shared storage under scoped storage rules (Android 11 and up).

## Prototype (target: 5 to 7 days after the phone details arrive)
1. WebView shell with the existing renderer UI (`src/ui`) and a small bridge replacing the Electron API.
2. Pick one games folder, list files by extension, group by system with `src/systems.js`.
3. Play button: pick the installed RetroArch package, build the intent with `src/android/intent.js`, start it.
4. Test: 1 or 2 cores (NES, SNES). A failure shows a plain Arabic message.

## Out of scope for the prototype
Covers download, saves backup, PS3/Xbox/Switch (not realistic on phones), auto-update, Play Store release.

## Needs from the user
Phone model, Android version, RetroArch installed with the NES or SNES core downloaded, one legally owned game.

## Device check and auto-tuning (added by user requirement)
`src/android/capability.js`, unit-tested. Rule-based, thresholds are estimates, not measured on real phones.
- Input from the Android side: SDK level, total RAM, CPU cores, max clock, 64-bit.
- Tiers: low / mid / high, or unsupported (Android below 10, 32-bit, unknown).
- Per-system badge: runs / may be slow / not supported (PS3 and heavier systems are unsupported on phones).
- Each tier has a retroarch.cfg preset (threaded video and larger audio buffer on low).
- Untested: the real specs of any phone, the thresholds, and whether the presets help. They need phone feedback.
- Chip name is shown to the user only if Android reports it; it is not used for decisions.
