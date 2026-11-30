# Auto-setup / الإعداد التلقائي

What the app configures by itself so a fresh install plays with one click, what each
emulator already does alone, and what is deliberately left manual. Everything here is
add-only: a value the user or the emulator already set is never overwritten.

## Controllers — docs/CONTROLLERS.md has the user-facing version

- Seeded: RPCS3 (Player 1 handler profile), RetroArch (`input_joypad_driver`), melonDS
  (per-model [Joystick] bindings from the bundled SDL_GameControllerDB).
- Auto by the emulator itself (verified in source): PCSX2, DuckStation, PPSSPP, Flycast,
  Xenia, mGBA, Stella.
- Pending audit: Azahar, Eden, DeSmuME, Play!.

## Graphics — docs/GRAPHICS-KEYS.md has every key and its citation

Per-emulator resolution/smoothing/display presets seeded on first launch, plus a
three-tier hardware profile (low/mid/high) that fills defaults the user never set.

## Emulator UI language (main/lang-apply.js)

When the app's UI language is Arabic, the emulator UI follows it, add-only, verified:

| Emulator | Key | Value | Source |
| --- | --- | --- | --- |
| PCSX2 | `inis/PCSX2.ini` `[UI] Language` | `ar-SA` | pcsx2-qt/Translations.cpp language list + FontScript::Arabic; InterfaceSettingsWidget.cpp binds "UI"/"Language" |
| PPSSPP | `memstick/PSP/SYSTEM/ppsspp.ini` `[General] Language` | `ar_AE` | assets/lang/ar_AE.ini ships; Core/Config.cpp ConfigSetting "Language" |
| RetroArch | `retroarch.cfg` `user_language` | `16` | libretro.h RETRO_LANGUAGE_ARABIC = 16; intl/msg_hash_ar.h ships |

Verified gaps (nothing seeded):
- **DuckStation**: ships no Arabic .ts translation at all (duckstation-qt/translations).
- **RPCS3**: Arabic ships via Transifex outside the repo, so shipping builds cannot be
  verified from source; left alone until confirmed on a real install.
