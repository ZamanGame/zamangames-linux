# GRAPHICS-KEYS.md — cited graphics config keys (feature G1 + TV output)

`src/graphics.js` emits only the config-file keys listed here. Every key was checked in
the emulator's official source code on 2026-11-26/27; the source column is the exact file
it was read from. Anything not found in source was left out (see the last section).

Profiles are a Zaman Games choice: `performance` = 1x, `balanced` = 3x, `quality` = 4x,
overridable per emulator by the user's multiplier (PCSX2 floats and Eden's enum steps snap
accordingly). The keys, files, sections and value ranges below are the cited part.

Per-game settings (2026-11-27): every game resolves its settings at launch through
`effectiveProfile` in `src/graphics.js` - manual per-game keys win, then a user-tuned
emulator profile, then the CURRENT hardware tier's automatic table. On `auto` the
resolution multiplier is also fitted to the real display height: internal render height
approaches the screen (strong PCs up to 4K/2160p, iGPU laptops up to 1080p, weak machines
stay at the tuned table value), bounded per emulator by its native render height
(`nativeHeight`), the cited key maximum, and `autoMax` where quality breaks first
(Xenia 2x) or the key is a window scale (mGBA 6x). Enhancement keys (PGXP, anisotropic
filtering, FSR, ...) resolve per key through the same three layers and are tier-gated so
weak PCs are never pushed.

Per-console coverage (what each emulator really supports):

| System (emulator) | True higher resolution | Quality enhancements wired | Honest limits |
| --- | --- | --- | --- |
| PS1 (DuckStation) | yes, up to 32x (4K fit on high tier) | PGXP (geometry correction), MSAA 4x + per-sample shading (high), widescreen hack on 16:9 | widescreen hack can glitch in some 2D scenes |
| PS2 (PCSX2) | yes, any float multiplier | anisotropic filtering 4x/16x, widescreen PATCHES on 16:9 (only games with a shipped patch change) | patches depend on PCSX2's bundled patch archive |
| PS2 (Play!, optional) | yes, documented 2x only | bilinear textures | Vulkan handler always renders 1x (Play- #1603) |
| PS3 (RPCS3) | yes, 25%..800% (up to 4K = 300%) | FidelityFX Super Resolution output scaling (mid+) | heavy AAA games may not hold 300% even on strong PCs |
| PSP (PPSSPP) | yes, up to 10x | xBRZ texture scaling 2x + deposterize (mid+) | texture scaling is CPU work, off on low tier |
| Switch (Eden) | yes, enum steps 0.25x..8x | SMAA (high) | |
| 3DS (Azahar) | yes, up to 18x | bicubic texture filter (existing smoothing) | xBRZ/MMPX filters distort 3D art, not wired |
| DS (melonDS) | yes, 1..16x OpenGL | BetterPolygons (mid+) | ScaleFactor inert in the software renderer |
| DS (DeSmuME) | yes, 1..16x | texture scaling 2x + MSAA 4x (high) | |
| Dreamcast (Flycast) | yes, up to 4x (1920px) | widescreen + linear interpolation (existing) | `rend.TextureFiltering` values beyond 0 unverified, not emitted |
| Xbox 360 (Xenia) | yes, 1..3x but capped at 2x (effects break above) | none | master has NO AA/upscaler config keys (FSR/CAS/SMAA are Canary-only) |
| GBA (mGBA) | window scale only (2D system) | none needed | 2D: output is sharp by construction; "resolution" is window size |
| SNES/Genesis/PS1-HLE... (RetroArch cores) | NO global key; scaling is per core | video smoothing, integer scaling, aspect | shader/upscaler paths are unverifiable without the bundled install |
| Atari 2600 (Stella) | n/a (2D, SQLite config) | defaults already right | no text config to edit |

TV output modes are also a Zaman Games choice, kept separate from the quality profile:

| Mode | Semantics written to config files |
| --- | --- |
| `default` | no display keys (the emulator's own defaults) |
| `widescreen` (new installs) | 16:9 aspect, integer scaling off, fullscreen on, VSync on |
| `pixelPerfect` | native/auto aspect, integer scaling on, fullscreen on, VSync on |
| `stretch` | stretch aspect, integer scaling off, fullscreen on, VSync on |

Explicit fields in `settings.graphics.display` override the mode. The launcher merges the
app's own Fullscreen switch into `display.fullscreen`, so config files and the CLI flag
never disagree. Emulators without a verified config key keep using only their CLI fullscreen
flag (or, for Azahar/Flycast/Eden/RPCS3, their verified config key).

## DuckStation (`duckstation`)

| Key | File / section | Values | Source |
| --- | --- | --- | --- |
| `ResolutionScale` | `settings.ini`, `[GPU]` | uint, 1 = native, max 32 (`MAX_RESOLUTION_SCALE`) | [settings.cpp](https://raw.githubusercontent.com/stenzek/duckstation/master/src/core/settings.cpp), [gpu.h](https://raw.githubusercontent.com/stenzek/duckstation/master/src/core/gpu.h), [core.cpp](https://raw.githubusercontent.com/stenzek/duckstation/master/src/core/core.cpp) |
| `TextureFilter` | `settings.ini`, `[GPU]` | `Nearest` / `Bilinear` (smoothing override) | [settings.cpp](https://raw.githubusercontent.com/stenzek/duckstation/master/src/core/settings.cpp) (`GetTextureFilterName`) |
| `AspectRatio` | `settings.ini`, `[Display]` | `Auto (Game Native)`, `4:3`, `16:9`, `Stretch To Fill` | [settings.cpp](https://raw.githubusercontent.com/stenzek/duckstation/master/src/core/settings.cpp) (`GetDisplayAspectRatioName`, `ParseDisplayAspectRatio`) |
| `Scaling` | `settings.ini`, `[Display]` | `Nearest`, `NearestInteger`, `BilinearSmooth`, `BilinearInteger`, `Lanczos` | [settings.cpp](https://raw.githubusercontent.com/stenzek/duckstation/master/src/core/settings.cpp) (`s_display_scaling_names`, `GetDisplayScalingName`) |
| `VSync` | `settings.ini`, `[Display]` | bool | [settings.cpp](https://raw.githubusercontent.com/stenzek/duckstation/master/src/core/settings.cpp) (`display_vsync` read/write under `Display`) |
| `PGXPEnable` | `settings.ini`, `[GPU]` | bool, default false; geometry correction (mid+ tiers) | [settings.cpp](https://raw.githubusercontent.com/stenzek/duckstation/master/src/core/settings.cpp) (`gpu_pgxp_enable`) |
| `Multisamples` | `settings.ini`, `[GPU]` | uint, default 1; 4 on high tier | [settings.cpp](https://raw.githubusercontent.com/stenzek/duckstation/master/src/core/settings.cpp) (`gpu_multisamples`) |
| `PerSampleShading` | `settings.ini`, `[GPU]` | bool, default false; high tier | [settings.cpp](https://raw.githubusercontent.com/stenzek/duckstation/master/src/core/settings.cpp) (`gpu_per_sample_shading`) |
| `WidescreenHack` | `settings.ini`, `[GPU]` | bool; `true` with 16:9 aspect, `false` otherwise | [settings.cpp](https://raw.githubusercontent.com/stenzek/duckstation/master/src/core/settings.cpp) (`gpu_widescreen_hack`) |

DuckStation fullscreen is a CLI flag (`-fullscreen`), not a verified config key; the
launcher passes it from the app's Fullscreen switch.

## PCSX2 (`pcsx2`)

| Key | File / section | Values | Source |
| --- | --- | --- | --- |
| `upscale_multiplier` | `PCSX2.ini`, `[EmuCore/GS]` | float, 1.0 = native; no upper clamp found in source (only `>= 1` enforced) | [Pcsx2Config.cpp](https://raw.githubusercontent.com/PCSX2/pcsx2/master/pcsx2/Pcsx2Config.cpp), [QtHost.cpp](https://raw.githubusercontent.com/PCSX2/pcsx2/master/pcsx2-qt/QtHost.cpp) |
| `filter` | `PCSX2.ini`, `[EmuCore/GS]` | int: 0 = Nearest, 1 = Bilinear (default), 2 = Bilinear forced (`on`) | [Pcsx2Config.cpp](https://raw.githubusercontent.com/PCSX2/pcsx2/master/pcsx2/Pcsx2Config.cpp), GSOptionsDialog |
| `AspectRatio` | `PCSX2.ini`, `[EmuCore/GS]` | `Stretch`, `Auto 4:3/3:2`, `4:3`, `16:9` | [Pcsx2Config.cpp](https://raw.githubusercontent.com/PCSX2/pcsx2/master/pcsx2/Pcsx2Config.cpp) (`AspectRatioNames`) |
| `IntegerScaling` | `PCSX2.ini`, `[EmuCore/GS]` | bool | [Pcsx2Config.cpp](https://raw.githubusercontent.com/PCSX2/pcsx2/master/pcsx2/Pcsx2Config.cpp) (`SettingsWrapBitBool(IntegerScaling)`) |
| `VsyncEnable` | `PCSX2.ini`, `[EmuCore/GS]` | bool | [Pcsx2Config.cpp](https://raw.githubusercontent.com/PCSX2/pcsx2/master/pcsx2/Pcsx2Config.cpp) (`SettingsWrapBitBool(VsyncEnable)`) |

| `MaxAnisotropy` | `PCSX2.ini`, `[EmuCore/GS]` | RAW sample count as string: `0` = Off (default), `2`/`4`/`8`/`16`; 4 on mid, 16 on high | [Config.h](https://raw.githubusercontent.com/PCSX2/pcsx2/master/pcsx2/Config.h) (`u8 MaxAnisotropy = 0`), [GraphicsSettingsWidget.cpp](https://raw.githubusercontent.com/PCSX2/pcsx2/master/pcsx2-qt/Settings/GraphicsSettingsWidget.cpp) (`s_anisotropic_filtering_values`) |
| `EnableWideScreenPatches` | `PCSX2.ini`, `[EmuCore]` | bool; `true` with 16:9 aspect (uses PCSX2's bundled patch archive) | [Pcsx2Config.cpp](https://raw.githubusercontent.com/PCSX2/pcsx2/master/pcsx2/Pcsx2Config.cpp) (`SettingsWrapBitBool(EnableWideScreenPatches)`, section via its `DeleteValue("EmuCore", ...)` migration) |

PCSX2 fullscreen is handled by the launcher's `-fullscreen` flag.

### Widescreen patch auto-fetch (`main/ps2-patches.js`, `main/ps2-elf.js`)

`EnableWideScreenPatches` only helps games that have a patch file. Recent PCSX2 builds no
longer bundle the full widescreen archive, so at launch the app fills the gap itself:

- `main/ps2-elf.js` reads the boot ELF path from the ISO's `SYSTEM.CNF`, loads the ELF
  header and computes the CRC32 PCSX2 expects (its game CRC, IEEE reflected, of the
  whole ELF; see [CDVD.cpp](https://raw.githubusercontent.com/PCSX2/pcsx2/master/pcsx2/CDVD/CDVD.cpp)
  `cdvdGetElfCRC` + `GetPS2ElfName`, which read `SYSTEM.CNF` and CRC the boot ELF).
- `main/ps2-patches.js` downloads `<SERIAL>_<CRC8HEX>.pnach` from the official
  [PCSX2/pcsx2_patches](https://github.com/PCSX2/pcsx2_patches) archive (`patches/` dir),
  caches it under `userData/ps2-patches`, and copies it into the emulator's `cheats_ws`
  folder (portable install: next to the exe; otherwise `Documents\\PCSX2`, same root
  convention as `main/saves-backup.js`). Never overwrites an existing file.
- A cached patch copies synchronously before spawn; a first-time download continues in
  the background and is applied from the next launch, so the network never delays a
  game start. Games with no patch get a 7-day miss marker, so there is no per-launch
  404. Offline changes nothing.

Verified live from the sandbox: the archive serves real patches (e.g.
`SCAJ-20016_07E0108A.pnach`) and 404s for games without one. Not verified: the CRC of a
real PS2 ISO matching the archive filename end-to-end (unit tests cover the CRC32
vector and the ISO walk against synthetic images; needs one real-console check).

## PPSSPP (`ppsspp`)

| Key | File / section | Values | Source |
| --- | --- | --- | --- |
| `InternalResolution` | `ppsspp.ini`, `[Graphics]` | int, 0 = Auto (1:1), 1..10 = Nx PSP | [Config.cpp](https://raw.githubusercontent.com/hrydgard/ppsspp/master/Core/Config.cpp) (`graphicsSettings[]`), [Config.h](https://raw.githubusercontent.com/hrydgard/ppsspp/master/Core/Config.h) |
| `TextureFiltering` | `ppsspp.ini`, `[Graphics]` | int: 1 = Auto, 2 = Nearest, 3 = Linear | [Config.cpp](https://raw.githubusercontent.com/hrydgard/ppsspp/master/Core/Config.cpp) (`textureFilteringNames`) |
| `DisplayAspectRatio` | `ppsspp.ini`, `[Graphics]` | float relative to the PSP's native 480x272: 1.0 = normal, 0.755556 = 4:3, 1.007407 = 16:9 | [Config.h](https://raw.githubusercontent.com/hrydgard/ppsspp/master/Core/Config.h), [Config.cpp](https://raw.githubusercontent.com/hrydgard/ppsspp/master/Core/Config.cpp) (`displayLayoutSettings`) |
| `DisplayStretch` | `ppsspp.ini`, `[Graphics]` | bool; `true` for the stretch mode | [Config.cpp](https://raw.githubusercontent.com/hrydgard/ppsspp/master/Core/Config.cpp) (`displayLayoutSettings`) |
| `DisplayIntegerScale` | `ppsspp.ini`, `[Graphics]` | bool | [Config.cpp](https://raw.githubusercontent.com/hrydgard/ppsspp/master/Core/Config.cpp) (`displayLayoutSettings`) |
| `VerticalSync` | `ppsspp.ini`, `[Graphics]` | bool (`VSync` label) | [Config.cpp](https://raw.githubusercontent.com/hrydgard/ppsspp/master/Core/Config.cpp) |
| `FullScreen` | `ppsspp.ini`, `[Graphics]` | bool | [Config.cpp](https://raw.githubusercontent.com/hrydgard/ppsspp/master/Core/Config.cpp) (`FullScreen` config setting) |
| `BufferFiltering` | `ppsspp.ini`, `[Graphics]` | int: 1 = linear, 2 = nearest | [Config.cpp](https://raw.githubusercontent.com/hrydgard/ppsspp/master/Core/Config.cpp) (`displayLayoutSettings`) |

| `TexScalingLevel` | `ppsspp.ini`, `[Graphics]` | int, 1 = off (default), 2..5 = Nx; 2 on mid+ (type 0 = xBRZ is the default and needs no key) | [Config.cpp](https://raw.githubusercontent.com/hrydgard/ppsspp/master/Core/Config.cpp) (`TexScalingLevel`/`texScalingTypeNames`) |
| `TexDeposterize` | `ppsspp.ini`, `[Graphics]` | bool, default false; on mid+ | [Config.cpp](https://raw.githubusercontent.com/hrydgard/ppsspp/master/Core/Config.cpp) |

## Eden (`eden`)

| Key | File / section | Values | Source |
| --- | --- | --- | --- |
| `resolution_setup` | `qt-config.ini`, `[Renderer]` | enum index: 0 = 0.25x, 1 = 0.5x, 2 = 0.75x, 3 = 1x, 4 = 1.25x, 5 = 1.5x, 6 = 2x, 7 = 3x, 8 = 4x, 9 = 5x, 10 = 6x, 11 = 7x, 12 = 8x | [settings.h](https://git.eden-emu.dev/eden-emu/eden/raw/branch/master/src/common/settings.h), [settings_enums.h](https://git.eden-emu.dev/eden-emu/eden/raw/branch/master/src/common/settings_enums.h), [config.cpp](https://git.eden-emu.dev/eden-emu/eden/raw/branch/master/src/frontend_common/config.cpp) |
| `aspect_ratio` | `qt-config.ini`, `[Renderer]` | `R16_9`, `R4_3`, `R21_9`, `R16_10`, `Stretch` | [settings.h](https://git.eden-emu.dev/eden-emu/eden/raw/branch/master/src/common/settings.h), [settings_enums.h](https://git.eden-emu.dev/eden-emu/eden/raw/branch/master/src/common/settings_enums.h) |
| `use_vsync` | `qt-config.ini`, `[Renderer]` | bool | [settings.h](https://git.eden-emu.dev/eden-emu/eden/raw/branch/master/src/common/settings.h) |
| `fullscreen_mode` | `qt-config.ini`, `[Renderer]` | `Borderless` (on) / `Exclusive`; there is no "off" enum, so off writes nothing | [settings.h](https://git.eden-emu.dev/eden-emu/eden/raw/branch/master/src/common/settings.h) |
| `scaling_filter` | `qt-config.ini`, `[Renderer]` | enum (`Lanczos` / `NearestNeighbor`) | [settings.h](https://git.eden-emu.dev/eden-emu/eden/raw/branch/master/src/common/settings.h) |
| `anti_aliasing` | `qt-config.ini`, `[Renderer]` | `None`, `Fxaa`, `Smaa` | [settings.h](https://git.eden-emu.dev/eden-emu/eden/raw/branch/master/src/common/settings.h), [enums.h](https://git.eden-emu.dev/eden-emu/eden/raw/branch/master/src/common/settings_enums.h) |

Multipliers that are not exact steps snap to the nearest supported factor. The launcher
also passes the verified `-f` flag; `Borderless` avoids display-mode switches on TVs.

## mGBA (`mgba`)

| Key | File / section | Values | Source |
| --- | --- | --- | --- |
| `videoScale` | `qt.ini`, root (no section) | int, >= 1, default 1; no upper bound found in source | [SettingsView.cpp](https://raw.githubusercontent.com/mgba-emu/mgba/master/src/platform/qt/SettingsView.cpp), [ConfigController.cpp](https://raw.githubusercontent.com/mgba-emu/mgba/master/src/platform/qt/ConfigController.cpp) |

mGBA has no verified global aspect/filter key here; fullscreen uses the launcher's
verified `-f` flag.

## RetroArch (`retroarch`)

| Key | File / section | Values | Source |
| --- | --- | --- | --- |
| `video_smooth` | `retroarch.cfg`, root | bool; quality/balanced = `true`, performance = `false` | [video_smooth](https://raw.githubusercontent.com/libretro/RetroArch/master/settings/settings_def_video_smooth.h) |
| `aspect_ratio_index` | `retroarch.cfg`, root | 0 = 4:3, 1 = 16:9, 22 = core (auto/native), 24 = full (stretch) | [aspect_ratio](https://raw.githubusercontent.com/libretro/RetroArch/master/settings/settings_def_aspect_ratio.h), [video_defines.h](https://raw.githubusercontent.com/libretro/RetroArch/master/libretro-common/include/video_defines.h) |
| `video_scale_integer` | `retroarch.cfg`, root | bool | [video_output_misc](https://raw.githubusercontent.com/libretro/RetroArch/master/settings/settings_def_video_output_misc.h) |
| `video_vsync` | `retroarch.cfg`, root | bool | [video_sync](https://raw.githubusercontent.com/libretro/RetroArch/master/settings/settings_def_video_sync.h) |
| `video_fullscreen` | `retroarch.cfg`, root | bool | [video_fullscreen](https://raw.githubusercontent.com/libretro/RetroArch/master/settings/settings_def_video_fullscreen.h) |

RetroArch has **no global internal-resolution key**: internal scaling is per core. The
multiplier lands on the launched core's own option in `retroarch-core-options.cfg` (same
folder as `retroarch.cfg`), clamped to the values each core's official page lists:

| Core | Option | Value format | Source |
| --- | --- | --- | --- |
| Beetle PSX HW (`mednafen_psx_hw_libretro.dll`) | `beetle_psx_hw_internal_resolution` | `1x(native)`/`2x`/`4x`/`8x`/`16x` | [docs.libretro.com](https://docs.libretro.com/library/beetle_psx_hw/) |
| Beetle PSX HW, quality extras (balanced/quality only) | `beetle_psx_hw_depth` = `32bpp`, `beetle_psx_hw_adaptive_smoothing` = `enabled` | fixed values | [docs.libretro.com](https://docs.libretro.com/library/beetle_psx_hw/) |
| Flycast (`flycast_libretro.dll`) | `flycast_internal_resolution` | `640x480` + `640x480` per step (max `12800x9600`) | [docs.libretro.com](https://docs.libretro.com/library/flycast/) |
| PPSSPP (`ppsspp_libretro.dll`) | `ppsspp_internal_resolution` | `480x272` + `480x272` per step (max `4800x2720`) | [docs.libretro.com](https://docs.libretro.com/library/ppsspp/) |
| Azahar (`azahar_libretro.dll`) | `citra_resolution_factor` | `Nx (WxH)`, 400x240 per step, max 18x | [docs.libretro.com](https://docs.libretro.com/library/azahar/) |
| RPCS3 (`rpcs3_libretro.dll`) | `rpcs3_resolution_scale` | `N00%` of native, max `800%`; written by the mode ladder (ضعيفة/متوسطة `100%`, عالية `200%`), never from a raw multiplier | [docs.libretro.com](https://docs.libretro.com/library/rpcs3/) |

The RPCS3 core also gets automatic smooth-play defaults written at launch (`ensurePs3CoreOptions`),
only while a key is absent or still at the core default (his own menu changes win). Keys, tuned
values and core defaults are all from the official list at
[docs.libretro.com](https://docs.libretro.com/library/rpcs3/):

| Option | Tuned value | Core default | Why |
| --- | --- | --- | --- |
| `rpcs3_renderer` | `Vulkan` | `Vulkan` | explicit on NVIDIA |
| `rpcs3_shader_mode` | `Async with Shader Interpreter (no stalls)` | `Async (Recommended)` | no shader-compile stalls mid-game |
| `rpcs3_multithreaded_rsx` | `ON` | `OFF` | spreads RSX work; steadier frame times |
| `rpcs3_async_texture_streaming` | `ON` | `OFF` | textures stream without hitches |
| `rpcs3_llvm_precompilation` | `ON` | `ON` | PPU/SPU modules precompiled at boot |
| `rpcs3_llvm_threads` | `8` | `Auto` | fastest PPU/SPU compiling (option max) |
| `rpcs3_shader_compiler_threads` | `8` | `Auto` | fastest shader compiling (option max) |
| `rpcs3_spu_loop_detection` | `ON` | `OFF` | cheap SPU win in many games |
| `rpcs3_use_rebar` | `OFF` | `ON` | resizable BAR needs RTX 30 / RX 6000 or newer |
| `rpcs3_network_enabled` | `ON` | `OFF` | online play switch |
| `rpcs3_shader_quality` | Low (ضعيفة) / High (متوسطة، عالية) | High | the quality ladder's shader tier |
| `rpcs3_anisotropic_filter` | Auto (ضعيفة، متوسطة) / 16x (عالية) | Auto | texture filtering tier |
| `rpcs3_msaa` | OFF (ضعيفة) / Auto (متوسطة، عالية) | Auto | anti-aliasing tier |
| `rpcs3_zcull_accuracy` | Relaxed (Fastest) (ضعيفة) / Precise (Default) | Precise (Default) | ZCULL tier; Relaxed is the documented fastest |
| `rpcs3_psn_status` | `RPCN` | `OFF` | RPCS3's official free PSN replacement (server `np.rpcs3.net`, [rpcn_config.h](https://github.com/RPCS3/rpcs3/blob/master/rpcs3/Emu/NP/rpcn_config.h)); account credentials live in `rpcn.yml` in the core's config folder, created via RPCS3's own RPCN account flow - the app never touches them |
| Xenia Edge (`xenia_edge_libretro.dll`) | `xenia_draw_resolution_scale` | `1x`-`8x`; restart-required upstream | [docs.libretro.com](https://docs.libretro.com/library/xenia_edge/) |

Automatic tier picks are additionally capped per core (PS3/360-class cores stay native on
iGPU/weak machines) and PS1 gets a higher per-core automatic default (Beetle PSX: 8x on
discrete GPUs, 4x on iGPU, native on low-end) because the system is cheap to upscale; a
manual per-game multiplier is never capped. There is no saturation option in the core;
the color upgrade is the cited 32bpp internal color depth, which removes banding. The
launcher also passes `-f` for RetroArch cores.

## RPCS3 (`rpcs3`)

| Key | File / section | Values | Source |
| --- | --- | --- | --- |
| `Shader Mode` | `config.yml`, `Video:` | launcher pins `Async Recompiler (multi-threaded)` (fast boot; upstream default is `Async Recompiler with Shader Interpreter`, which precompiles interpreter variants at boot) | [system_config.h](https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config.h) (`shader_mode` default), [system_config_types.cpp](https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config_types.cpp) (enum strings) |
| `PPU Decoder` | `config.yml`, `Core:` | launcher pins `Recompiler (LLVM)` (upstream default; `Interpreter (static)` boots instantly but is far too slow to play) | [system_config.h](https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config.h), [system_config_types.cpp](https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config_types.cpp) |
| `LLVM Precompilation` | `config.yml`, `Core:` | launcher pins `true` (upstream default): one-time "Compiling PPU Modules" wait per game per RPCS3 version, then cached; `false` boots fast but stutters in game | [system_config.h](https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config.h) |
| `Resolution Scale` | `config.yml`, `Video:` | int percent, range 25..800, 100 = base `Resolution` (`1280x720`) | [system_config.h](https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config.h), [system_config_types.cpp](https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config_types.cpp) |
| `Aspect ratio` | `config.yml`, `Video:` | `4:3` / `16:9` | [system_config.h](https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config.h) (`video_aspect`) |
| `Stretch To Display Area` | `config.yml`, `Video:` | bool | [system_config.h](https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config.h) |
| `VSync Mode` | `config.yml`, `Video:` | `Disabled`, `Full`, `Adaptive` | [system_config.h](https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config.h), [system_config_types.cpp](https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config_types.cpp) |
| `MSAA` | `config.yml`, `Video:` | `Disabled` / `Auto` | [system_config.h](https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config.h), [system_config_types.cpp](https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config_types.cpp) |
| `Start games in fullscreen mode` | `config.yml`, `Miscellaneous:` | bool | [system_config.h](https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config.h) (line ~380) |

| `Output Scaling Mode` | `config.yml`, `Video:` | `Nearest` / `Bilinear` (default) / `FidelityFX Super Resolution` (mid+ tiers) | [system_config.h](https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config.h) (`output_scaling`), [system_config_types.cpp](https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config_types.cpp) (enum strings) |

Multiplier m maps to `m * 100` percent, clamped to 25..800. The base `Resolution` key is
left at the emulator's default. RPCS3 YAML is **never seeded** from scratch: a partial YAML
can break it, so the writer only edits keys already present in the real config.

## melonDS (`melonds`)

| Key | File / section | Values | Source |
| --- | --- | --- | --- |
| `ScaleFactor` | `melonDS.toml`, `[3D.GL]` | int, 1..16, default 1 | [Config.cpp](https://raw.githubusercontent.com/melonDS-emu/melonDS/master/src/frontend/qt_sdl/Config.cpp) |
| `Renderer` | `melonDS.toml`, `[3D]` | 0 = software (default), 1 = OpenGL; profile sets 0 for performance, 1 otherwise | [EmuInstance.h](https://raw.githubusercontent.com/melonDS-emu/melonDS/master/src/frontend/qt_sdl/EmuInstance.h), [Config.cpp](https://raw.githubusercontent.com/melonDS-emu/melonDS/master/src/frontend/qt_sdl/Config.cpp) |
| `ScreenAspectTop` / `ScreenAspectBot` | `melonDS.toml`, `[Window0]` | 0 = 4:3 native/auto, 1 = 16:9, 3 = window (stretch) | [Screen.h](https://raw.githubusercontent.com/melonDS-emu/melonDS/master/src/frontend/qt_sdl/Screen.h) (`aspectRatios[]`), [Config.cpp](https://raw.githubusercontent.com/melonDS-emu/melonDS/master/src/frontend/qt_sdl/Config.cpp) |
| `IntegerScaling` | `melonDS.toml`, `[Window0]` | bool | [Config.cpp](https://raw.githubusercontent.com/melonDS-emu/melonDS/master/src/frontend/qt_sdl/Config.cpp) (`DefaultBools`) |
| `VSync` | `melonDS.toml`, `[Screen]` | bool | [Config.cpp](https://raw.githubusercontent.com/melonDS-emu/melonDS/master/src/frontend/qt_sdl/Config.cpp) |
| `Filter` | `melonDS.toml`, `[Screen]` | bool | [Config.cpp](https://raw.githubusercontent.com/melonDS-emu/melonDS/master/src/frontend/qt_sdl/Config.cpp) |

| `BetterPolygons` | `melonDS.toml`, `[3D.GL]` | bool, default false; improved polygon splitting (mid+ tiers) | [Config.cpp](https://raw.githubusercontent.com/melonDS-emu/melonDS/master/src/frontend/qt_sdl/Config.cpp) (`GL_BetterPolygons`) |

`melonDS.toml` tables are line-compatible with INI, so the launcher edits them with the ini
merger. `ScaleFactor` only affects the OpenGL renderer (inert for the software performance
profile). Fullscreen uses the verified `-f` / `--fullscreen` CLI flag
([CLI.cpp](https://raw.githubusercontent.com/melonDS-emu/melonDS/master/src/frontend/qt_sdl/CLI.cpp)).

## Azahar (`azahar`)

| Key | File / section | Values | Source |
| --- | --- | --- | --- |
| `resolution_factor` | `qt-config.ini`, `[Renderer]` | uint, 0..18, default 1 | [settings.h](https://raw.githubusercontent.com/Azahar-emu/azahar/master/src/common/settings.h), [setting_keys.h.in](https://raw.githubusercontent.com/Azahar-emu/azahar/master/src/common/setting_keys.h.in), [config.cpp](https://raw.githubusercontent.com/Azahar-emu/azahar/master/src/citra_qt/configuration/config.cpp) |
| `aspect_ratio` | `qt-config.ini`, `[Renderer]` | 0 = Default, 1 = 16:9, 2 = 4:3, 5 = Stretch | [settings.h](https://raw.githubusercontent.com/Azahar-emu/azahar/master/src/common/settings.h) (`AspectRatio`) |
| `use_integer_scaling` | `qt-config.ini`, `[Renderer]` | bool | [settings.h](https://raw.githubusercontent.com/Azahar-emu/azahar/master/src/common/settings.h), [config.cpp](https://raw.githubusercontent.com/Azahar-emu/azahar/master/src/citra_qt/configuration/config.cpp) |
| `use_vsync` | `qt-config.ini`, `[Renderer]` | bool | [settings.h](https://raw.githubusercontent.com/Azahar-emu/azahar/master/src/common/settings.h) |
| `texture_filter` | `qt-config.ini`, `[Renderer]` | 0 = NoFilter, 2 = Bicubic | [settings.h](https://raw.githubusercontent.com/Azahar-emu/azahar/master/src/common/settings.h) (`TextureFilter`) |
| `fullscreen` | `qt-config.ini`, `[UI]` | bool (`UISettings::values.fullscreen`) | [uisettings.h](https://raw.githubusercontent.com/Azahar-emu/azahar/master/src/common/uisettings.h), [config.cpp](https://raw.githubusercontent.com/Azahar-emu/azahar/master/src/citra_qt/configuration/config.cpp) |

## Flycast (`flycast`)

| Key | File / section | Values | Source |
| --- | --- | --- | --- |
| `rend.Resolution` | `emu.cfg`, `[config]` | int, vertical resolution in px, default 480; multiplier m maps to `m * 480`, clamped to 1x..4x | [option.cpp](https://raw.githubusercontent.com/flyinghead/flycast/master/core/cfg/option.cpp), [option.h](https://raw.githubusercontent.com/flyinghead/flycast/master/core/cfg/option.h) |
| `rend.PerStripSorting` | `emu.cfg`, `[config]` | bool, default false; performance sets `true` | [option.cpp](https://raw.githubusercontent.com/flyinghead/flycast/master/core/cfg/option.cpp) |
| `rend.WideScreen` / `rend.SuperWideScreen` | `emu.cfg`, `[config]` | bool (16:9 / stretch) | [option.cpp](https://raw.githubusercontent.com/flyinghead/flycast/master/core/cfg/option.cpp) |
| `rend.IntegerScale` | `emu.cfg`, `[config]` | bool | [option.cpp](https://raw.githubusercontent.com/flyinghead/flycast/master/core/cfg/option.cpp) |
| `rend.vsync` | `emu.cfg`, `[config]` | bool | [option.cpp](https://raw.githubusercontent.com/flyinghead/flycast/master/core/cfg/option.cpp) |
| `rend.LinearInterpolation` | `emu.cfg`, `[config]` | bool, default true; smoothing override (on = true, off = false) | [option.cpp](https://raw.githubusercontent.com/flyinghead/flycast/master/core/cfg/option.cpp) |
| `rend.TextureFiltering` | `emu.cfg`, `[config]` | int, default 0 (verified but not emitted by this feature) | [option.cpp](https://raw.githubusercontent.com/flyinghead/flycast/master/core/cfg/option.cpp) |
| `fullscreen` | `emu.cfg`, `[window]` | bool (`window.fullscreen` in flycast-sdl.cpp) | [flycast-sdl.cpp](https://raw.githubusercontent.com/flyinghead/flycast/master/core/sdl/flycast-sdl.cpp) |

## Xenia (`xenia`)

| Key | File / section | Values | Source |
| --- | --- | --- | --- |
| `draw_resolution_scale_x` / `draw_resolution_scale_y` | `xenia.config.toml`, `[GPU]` | int 1..3, default 1; above 1 depends on device support, some effects can render incorrectly | [texture_cache.cc](https://raw.githubusercontent.com/xenia-project/xenia/master/src/xenia/gpu/texture_cache.cc) (`DEFINE_int32`), [config.cc](https://raw.githubusercontent.com/xenia-project/xenia/master/src/xenia/config.cc) (`config_name = "xenia.config.toml"`) |
| `vsync` | `xenia.config.toml`, `[GPU]` | bool, default true | [gpu_flags.cc](https://raw.githubusercontent.com/xenia-project/xenia/master/src/xenia/gpu/gpu_flags.cc) (`DEFINE_bool(vsync, true, ...)`) |

**Config location**: `xenia.config.toml` sits next to the exe only in portable mode
(a `portable.txt` beside the exe or `--portable`); otherwise Xenia uses
`%USERPROFILE%\Documents\Xenia\xenia.config.toml`
([xenia_main.cc](https://raw.githubusercontent.com/xenia-project/xenia/master/src/xenia/app/xenia_main.cc)
storage_root, [config.cc](https://raw.githubusercontent.com/xenia-project/xenia/master/src/xenia/config.cc)
SetupConfig). The app creates `portable.txt` on installs it performs, and the seeding
logic resolves both cases (exe folder, then Documents). A parse failure of the TOML
makes Xenia exit via `xe::FatalError`, so only keys verified here are written.

Both scale axes are always written together. The renderer key `gpu = "any|d3d12|vulkan"`
([xenia_main.cc](https://raw.githubusercontent.com/xenia-project/xenia/master/src/xenia/app/xenia_main.cc))
is verified but NOT emitted: `any` already auto-selects D3D12 on Windows, the right
backend there. The TOML tables are line-compatible with INI, so the INI merger edits them.
Xenia fullscreen stays the launcher's `--fullscreen` flag.

## Play! (`play`)

| Key | File / section | Values | Source |
| --- | --- | --- | --- |
| `renderer.opengl.resfactor` | `<Documents>\Play Data Files\config.xml`, `<Preference>` under `<Config>` | int, default 1; 2 = the settings dialog's "Enable High Resolution Mode" | [GSH_OpenGL.h](https://raw.githubusercontent.com/jpd002/Play-/master/Source/gs/GSH_OpenGL/GSH_OpenGL.h) (`PREF_CGSH_OPENGL_RESOLUTION_FACTOR`), [GSH_OpenGL.cpp](https://raw.githubusercontent.com/jpd002/Play-/master/Source/gs/GSH_OpenGL/GSH_OpenGL.cpp) (`RegisterPreferenceInteger(..., 1)`), [Settings.md](https://raw.githubusercontent.com/jpd002/Play-/master/Settings.md) |

The config file is Framework::CConfig XML (`<Config><Preference Name=".." Type="integer"
Value="2"/></Config>`, [Play--Framework Config.cpp](https://github.com/jpd002/Play--Framework)),
stored outside the emulator folder in the user's Documents
([DefaultAppConfig.h](https://raw.githubusercontent.com/jpd002/Play-/master/Source/app_shared/DefaultAppConfig.h),
[AppConfig.cpp](https://raw.githubusercontent.com/jpd002/Play-/master/Source/app_shared/AppConfig.cpp)).
The key only affects the OpenGL GS handler; the Vulkan handler renders at 1x regardless
([Play- issue #1603](https://github.com/jpd002/Play-/issues/1603)), so a seeded `2` is
inert there, not harmful. `renderer.opengl.forcebilineartextures` is emitted on mid+ tiers as a `boolean`
Preference (`true`). Play! fullscreen stays the launcher's `--fullscreen` flag.

## DeSmuME (`desmume`)

| Key | File / section | Values | Source |
| --- | --- | --- | --- |
| `Renderer` | `desmume.ini` (next to the exe), `[3D]` | int: 1 = OpenGL 3.2, 2 = SoftRasterizer (default) | [main.h](https://raw.githubusercontent.com/TASEmulators/desmume/master/desmume/src/frontend/windows/main.h) (`GPU3D_OPENGL_3_2 1`, `GPU3D_SWRAST 2`), [main.cpp](https://raw.githubusercontent.com/TASEmulators/desmume/master/desmume/src/frontend/windows/main.cpp) (`GetPrivateProfileInt("3D", "Renderer", GPU3D_DEFAULT)`) |
| `PrescaleHD` | `desmume.ini`, `[3D]` | int, default 1; the "GPU Scaling Factor", 1..16 (0.9.13 ChangeLog) | [main.cpp](https://raw.githubusercontent.com/TASEmulators/desmume/master/desmume/src/frontend/windows/main.cpp) (`GetPrivateProfileInt("3D", "PrescaleHD", 1)`, `--gpu-resolution-multiplier`) |

`desmume.ini` lives next to the exe
([winutil.cpp](https://raw.githubusercontent.com/TASEmulators/desmume/master/desmume/src/frontend/windows/winutil.cpp)).
Profiles pick the renderer: `performance` = SoftRasterizer, `balanced`/`quality` = OpenGL
3.2; `PrescaleHD` carries the multiplier. `[3D] TextureScalingFactor` (emitted as `2` on high tier) and `MultisampleSize` (`4` on
high tier) are verified in the same file. DeSmuME fullscreen stays the launcher's
`--windowed-fullscreen` flag.

## Deliberately omitted (unverified or not applicable)

- **Command-line resolution args for all emulators.** No official source documents a
  stable CLI flag for internal resolution; everything above is config-file based.
- **RetroArch global resolution scale.** Does not exist; scaling is per core (table above).
- **RetroArch core resolution for melonDS, mGBA, Mupen64Plus-Next and LRPS2.** No cited
  option: the melonDS and LRPS2 docs.libretro.com pages list no core options, the mGBA core
  has no upscaling option, and Mupen64Plus-Next's option names are not in the official docs
  (only the legacy `mupen64plus` page exists). These cores run at native rendering.
- **RetroArch core resolution for the 2D cores** (Genesis Plus GX, Snes9x, FCEUmm, Stella).
  Not applicable: 2D systems render natively; the global filter/display keys cover them.
- **RPCS3 `Resolution` (base output resolution).** Verified but left at the emulator
  default on purpose; the profile scales relative to it.
- **PCSX2 and mGBA upper bounds.** No clamp exists in the cited source, so only the
  lower bound is enforced (>= 1).
- **Stella config keys.** Modern Stella (7.x) stores settings in a SQLite database
  (`stella.sqlite3`; `stella.ini` survives only as a one-time legacy import,
  src/common/repository/sqlite/StellaDb.cxx), so there is no text config file the
  merger can safely edit. It needs no tuning anyway: an Atari 2600 runs at full speed
  on every supported machine, and its defaults (`video = auto`, `vsync = true`,
  src/emucore/Settings.cxx) are already right. Stella fullscreen stays the launcher's
  `-fullscreen 1` flag.
- **Xenia, DeSmuME and Play! fullscreen config keys.** Not found in source; the
  launcher's CLI flags are used (`--fullscreen`, `--windowed-fullscreen`, `--fullscreen`).
- **DuckStation fullscreen config key.** Not found in source; the CLI flag is used.
- **RetroArch `video_windowed_fullscreen`.** Verified in source but not emitted: the
  app's Fullscreen switch maps to `video_fullscreen`.
- **melonDS `Screen.VSyncInterval` (1..20).** Verified but left at the emulator default.
- **Per-game config FILES** (DuckStation game settings, Eden `custom/<titleid>.ini`, PCSX2
  per-game ini). Verified to exist in some emulators; Zaman Games resolves per-game
  settings itself (`effectiveProfile`) and writes the emulator's main config at launch
  instead, which covers every emulator uniformly.
- **Xenia anti-aliasing / FSR / CAS post-processing.** These options exist only in Xenia
  CANARY; master (the bundled build) has none in `gpu_flags.cc` beyond vsync and debug
  flags. Resolution scale (capped 2x) is the only quality lever on master.
- **RetroArch shader/upscaler packs** (slang shaders such as xBRZ/ScaleFX). The config
  keys exist, but the shader FILES' presence depends on the bundled RetroArch install,
  which is unverifiable from here; a wrong path breaks rendering. 2D systems get smoothing
  + integer scaling instead.
- **Azahar xBRZ/MMPX texture filters.** Verified enum values (settings.h) but rejected:
  they distort 3D art; Bicubic (existing smoothing wiring) is the safe upgrade.
- **Flycast `rend.TextureFiltering` values beyond 0.** The key is verified but the value
  semantics (1/2) were not confirmed in source, so it stays un-emitted.
