// OWNER: G1. Per-emulator graphics profiles: performance / balanced / quality plus a
// resolution multiplier, and a TV-output mode for widescreen / 4K displays. Pure module:
// no Electron, no DOM, no I/O. In Node it is a CommonJS module (require('../src/graphics'));
// in the renderer the same file exposes window.ZGGraphics so src/ui/graphics.js can reuse the table.
//
// Every config-file key this module emits is cited from the emulator's official source
// code (see the `sources` array on each entry and docs/GRAPHICS-KEYS.md for the full
// citations). Anything we could not verify in source was left out on purpose; the docs
// file lists what was omitted and why.
'use strict';
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.ZGGraphics = api;
}(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this), function () {

  const PROFILES = ['performance', 'balanced', 'quality'];

  // Default resolution multiplier per profile. These are Zaman Games product choices
  // (the launcher picks them); the per-emulator keys and ranges they map to are the
  // cited part.
  const PROFILE_MULTIPLIER = { performance: 1, balanced: 3, quality: 4 };

  // TV-output modes. These set display keys only; the app's own fullscreen preference is
  // passed in as display.fullscreen by the launcher so the config agrees with the CLI flag.
  // `default` writes no display keys (the old behaviour).
  const DISPLAY_MODES = ['default', 'widescreen', 'pixelPerfect', 'stretch'];
  const DISPLAY_MODE_DEFAULT = 'widescreen';
  const DISPLAY_SEMANTICS = {
    default: null,
    widescreen: { aspect: '16:9', integer: 'off', fullscreen: 'on', vsync: 'on' },
    pixelPerfect: { aspect: 'auto', integer: 'on', fullscreen: 'on', vsync: 'on' },
    stretch: { aspect: 'stretch', integer: 'off', fullscreen: 'on', vsync: 'on' },
  };
  function displaySemantics(mode) { return DISPLAY_SEMANTICS[mode] || null; }

  // Eden stores ResolutionSetup as an enum index, not a factor
  // (src/common/settings_enums.h: Res1_4X..Res8X). Map factor -> index.
  const EDEN_STEPS = [
    [0.25, 0], [0.5, 1], [0.75, 2], [1, 3], [1.25, 4], [1.5, 5], [2, 6],
    [3, 7], [4, 8], [5, 9], [6, 10], [7, 11], [8, 12],
  ];

  // melonDS aspect ids (src/frontend/qt_sdl/Screen.h aspectRatios): 0 = 4:3 native,
  // 1 = 16:9, 3 = window. Azahar/RPCS3/Eden enum values are quoted in their entries.
  const MELON_ASPECT = { _default: '0', auto: '0', native: '0', '4:3': '0', '16:9': '1', stretch: '3' };

  const EMULATORS = {
    duckstation: {
      name: 'DuckStation',
      format: 'ini', file: 'settings.ini', seedDir: '', section: 'GPU',
      // [GPU] ResolutionScale, uint; MAX_RESOLUTION_SCALE = 32 (src/core/gpu.h)
      resolution: { key: 'ResolutionScale', integer: true, min: 1, max: 32, map: (m) => m },
      // [GPU] TextureFilter, enum string via GetTextureFilterName (src/core/settings.cpp):
      // "Nearest" keeps sharp pixels, "Bilinear" smooths low-res textures.
      smoothKeys: { on: { TextureFilter: 'Bilinear' }, off: { TextureFilter: 'Nearest' } },
      // [Display] keys (settings.cpp GetDisplayAspectRatioName / GetDisplayScalingName):
      // aspect strings are "Auto (Game Native)", "Stretch To Fill" and "W:V"; scaling strings
      // come from s_display_scaling_names. Fullscreen is a CLI flag, not a verified config key.
      nativeHeight: 240,
      // Quality enhancements (all [GPU], cited from src/core/settings.cpp): PGXP is the big
      // PS1 moderniser (kills polygon wobble/jitter); MSAA + per-sample shading smooth edges
      // on top of upscaling. Tier tables pick which of these a machine gets.
      enhanceKeys: {
        pgxp: { key: 'PGXPEnable', values: { on: 'true', off: 'false' } },
        msaa: { key: 'Multisamples', values: { '2': '2', '4': '4', '8': '8' } },
        persample: { key: 'PerSampleShading', values: { on: 'true', off: 'false' } },
      },
      displayKeys: {
        aspect: { section: 'Display', keys: {
          AspectRatio: {
            _default: 'Auto (Game Native)', auto: 'Auto (Game Native)', native: 'Auto (Game Native)',
            '4:3': '4:3', '16:9': '16:9', stretch: 'Stretch To Fill',
          },
          // AspectRatio 16:9 alone just stretches; the widescreen hack renders true 16:9
          // ([GPU] WidescreenHack, settings.cpp). Turned back off for every other aspect.
          WidescreenHack: { sec: 'GPU', values: { _default: 'false', '16:9': 'true' } },
        } },
        integer: { section: 'Display', key: 'Scaling', values: (v, c) => v === 'on'
          ? (c.smooth === 'on' ? 'BilinearInteger' : 'NearestInteger')
          : (c.smooth === 'on' ? 'BilinearSmooth' : 'Nearest') },
        vsync: { section: 'Display', key: 'VSync', values: { on: 'true', off: 'false' } },
      },
      sources: [
        'https://raw.githubusercontent.com/stenzek/duckstation/master/src/core/settings.cpp',
        'https://raw.githubusercontent.com/stenzek/duckstation/master/src/core/gpu.h',
        'https://raw.githubusercontent.com/stenzek/duckstation/master/src/core/core.cpp',
      ],
    },
    pcsx2: {
      name: 'PCSX2',
      format: 'ini', file: 'PCSX2.ini', seedDir: 'inis', section: 'EmuCore/GS',
      // [EmuCore/GS] upscale_multiplier, float, 1.0 = native (pcsx2/Pcsx2Config.cpp).
      // No upper clamp verified in source, so only the >= 1 bound is enforced.
      resolution: { key: 'upscale_multiplier', integer: false, min: 1, max: null, map: (m) => m },
      // [EmuCore/GS] filter, int: 0 = Nearest, 1 = Bilinear (PS2 default), 2 = Bilinear forced
      // (pcsx2/Pcsx2Config.cpp; GSOptionsDialog). "on" forces bilinear so 2D art smooths too.
      smoothKeys: { on: { filter: '2' }, off: { filter: '0' } },
      // AspectRatioNames + SettingsWrapBitBool(IntegerScaling/VsyncEnable) in Pcsx2Config.cpp.
      nativeHeight: 448,
      // [EmuCore/GS] MaxAnisotropy stores the RAW sample count ("0" = Off, then 2/4/8/16;
      // pcsx2/Config.h u8 default 0, values from pcsx2-qt/Settings/GraphicsSettingsWidget.cpp
      // s_anisotropic_filtering_values). Anisotropic filtering sharpens textures at glancing
      // angles and is nearly free on any discrete GPU.
      enhanceKeys: {
        aniso: { key: 'MaxAnisotropy', values: { '2': '2', '4': '4', '8': '8', '16': '16' } },
      },
      displayKeys: {
        aspect: { keys: {
          AspectRatio: {
            auto: 'Auto 4:3/3:2', native: 'Auto 4:3/3:2', '4:3': '4:3', '16:9': '16:9', stretch: 'Stretch',
          },
          // True 16:9 comes from per-game widescreen patches shipped with PCSX2; the toggle
          // lives in [EmuCore] (Pcsx2Config.cpp SettingsWrapBitBool(EnableWideScreenPatches),
          // section confirmed by its DeleteValue("EmuCore", ...) migration). Only games with a
          // patch in the archive change, so this is "widescreen where it is safe" by design.
          EnableWideScreenPatches: { sec: 'EmuCore', values: { _default: 'false', '16:9': 'true' } },
        } },
        integer: { key: 'IntegerScaling', values: { on: 'true', off: 'false' } },
        vsync: { key: 'VsyncEnable', values: { on: 'true', off: 'false' } },
      },
      sources: [
        'https://raw.githubusercontent.com/PCSX2/pcsx2/master/pcsx2/Pcsx2Config.cpp',
        'https://raw.githubusercontent.com/PCSX2/pcsx2/master/pcsx2-qt/QtHost.cpp',
      ],
    },
    ppsspp: {
      name: 'PPSSPP',
      format: 'ini', file: 'ppsspp.ini', seedDir: 'memstick/PSP/SYSTEM', section: 'Graphics',
      // [Graphics] InternalResolution, int 0..10; 0 = Auto (1:1), N = Nx PSP
      // (Core/Config.cpp graphicsSettings + internalResolutionNames).
      resolution: { key: 'InternalResolution', integer: true, min: 0, max: 10, map: (m) => m },
      // [Graphics] TextureFiltering, int: 1 = Auto (default), 2 = Nearest, 3 = Linear
      // (Core/Config.cpp textureFilteringNames). "on" forces Linear, "off" forces Nearest.
      smoothKeys: { on: { TextureFiltering: '3' }, off: { TextureFiltering: '2' } },
      nativeHeight: 272,
      // [Graphics] TexScalingLevel (1 = off, 2..5 = Nx) + TexDeposterize (Core/Config.cpp
      // graphicsSettings; type 0 = xBRZ is the default and needs no key). Texture scaling
      // cleans up PSP's low-res 2D art; it is multithreaded CPU work, so only mid+ tiers.
      enhanceKeys: {
        texscale: { key: 'TexScalingLevel', values: { '2': '2', '3': '3' } },
        deposterize: { key: 'TexDeposterize', values: { on: 'true', off: 'false' } },
      },
      // Config.h says DisplayAspectRatio is stored relative to the PSP's native 480x272
      // ratio (1.0 = normal); displayLayoutSettings in Config.cpp exposes the keys below.
      displayKeys: {
        aspect: { keys: {
          DisplayAspectRatio: { _default: '1.000000', auto: '1.000000', native: '1.000000',
            '4:3': '0.755556', '16:9': '1.007407', stretch: '1.000000' },
          DisplayStretch: { _default: 'false', stretch: 'true' },
        } },
        integer: { key: 'DisplayIntegerScale', values: { on: 'true', off: 'false' } },
        vsync: { key: 'VerticalSync', values: { on: 'true', off: 'false' } },
        fullscreen: { key: 'FullScreen', values: { on: 'true', off: 'false' } },
        smooth: { key: 'BufferFiltering', values: { on: '1', off: '2' } },
      },
      sources: [
        'https://raw.githubusercontent.com/hrydgard/ppsspp/master/Core/Config.cpp',
        'https://raw.githubusercontent.com/hrydgard/ppsspp/master/Core/Config.h',
      ],
    },
    eden: {
      name: 'Eden',
      format: 'ini', file: 'qt-config.ini', seedDir: 'user/config', section: 'Renderer',
      // [Renderer] resolution_setup, enum index (src/common/settings.h,
      // src/common/settings_enums.h). Factors snap to the nearest supported step.
      resolution: { key: 'resolution_setup', integer: true, steps: EDEN_STEPS },
      nativeHeight: 720,
      // [Renderer] anti_aliasing also accepts Smaa (settings_enums.h): a real anti-aliasing
      // upgrade over Fxaa for machines that can afford it (high tier only).
      enhanceKeys: {
        aa: { key: 'anti_aliasing', values: { smaa: 'Smaa', fxaa: 'Fxaa', none: 'None' } },
      },
      // Settings::values in src/common/settings.h; enum strings in src/common/settings_enums.h.
      displayKeys: {
        aspect: { key: 'aspect_ratio', values: {
          auto: 'R16_9', native: 'R16_9', '4:3': 'R4_3', '16:9': 'R16_9', stretch: 'Stretch',
        } },
        vsync: { key: 'use_vsync', values: { on: 'true', off: 'false' } },
        // Borderless is the Windows default and avoids display-mode switches on TVs.
        // There is no "off" enum, so an off choice writes nothing.
        fullscreen: { key: 'fullscreen_mode', values: { on: 'Borderless', off: null } },
        smooth: { keys: {
          scaling_filter: { on: 'Lanczos', off: 'NearestNeighbor' },
          anti_aliasing: { on: 'Fxaa', off: 'None' },
        } },
      },
      sources: [
        'https://git.eden-emu.dev/eden-emu/eden/raw/branch/master/src/common/settings.h',
        'https://git.eden-emu.dev/eden-emu/eden/raw/branch/master/src/common/settings_enums.h',
        'https://git.eden-emu.dev/eden-emu/eden/raw/branch/master/src/frontend_common/config.cpp',
      ],
    },
    mgba: {
      name: 'mGBA',
      format: 'ini', file: 'qt.ini', seedDir: '', section: null,
      // qt.ini root key videoScale, int >= 1 (src/platform/qt/SettingsView.cpp;
      // file and no-group storage from src/platform/qt/ConfigController.cpp).
      // mGBA has no verified global aspect/filter key here, so TV mode only sets fullscreen
      // through the launcher's verified -f flag; nothing else is written.
      resolution: { key: 'videoScale', integer: true, min: 1, max: null, map: (m) => m },
      nativeHeight: 160, autoMax: 6, // videoScale is a window scale, not rendering work; 6x is plenty
      sources: [
        'https://raw.githubusercontent.com/mgba-emu/mgba/master/src/platform/qt/SettingsView.cpp',
        'https://raw.githubusercontent.com/mgba-emu/mgba/master/src/platform/qt/ConfigController.cpp',
        'https://raw.githubusercontent.com/mgba-emu/mgba/master/src/platform/qt/ConfigController.h',
      ],
    },
    retroarch: {
      name: 'RetroArch',
      format: 'cfg', file: 'retroarch.cfg', seedDir: '', section: null,
      // RetroArch has NO global internal-resolution key: upscaling is per core and lives
      // in retroarch-core-options.cfg (same folder as retroarch.cfg). The multiplier lands
      // on the launched core's own option below (keys and value formats cited from each
      // core's official docs.libretro.com page); cores without a cited option keep native
      // rendering and the result notes say so.
      resolution: null,
      coreResolution: {
        file: 'retroarch-core-options.cfg',
        cores: {
          // docs.libretro.com/library/beetle_psx_hw/: [beetle_psx_hw_internal_resolution] (1x(native)/2x/4x/8x/16x)
          // extra (same page): [beetle_psx_hw_depth] (16bpp(native)/32bpp) kills color banding,
          // [beetle_psx_hw_adaptive_smoothing] (disabled/enabled) smooths upscaled 2D elements.
          // Emitted on balanced/quality; performance keeps the native pipeline lean.
          'mednafen_psx_hw_libretro.dll': { key: 'beetle_psx_hw_internal_resolution', allowed: [1, 2, 4, 8, 16], map: (m) => m === 1 ? '1x(native)' : m + 'x',
            extra: { beetle_psx_hw_depth: '32bpp', beetle_psx_hw_adaptive_smoothing: 'enabled' } },
          // docs.libretro.com/library/flycast/: [flycast_internal_resolution] (640x480 ... 12800x9600, 640x480 steps)
          'flycast_libretro.dll': { key: 'flycast_internal_resolution', min: 1, max: 20, map: (m) => 640 * m + 'x' + 480 * m },
          // docs.libretro.com/library/ppsspp/: [ppsspp_internal_resolution] (480x272 ... 4800x2720, 480x272 steps)
          'ppsspp_libretro.dll': { key: 'ppsspp_internal_resolution', min: 1, max: 10, map: (m) => 480 * m + 'x' + 272 * m },
          // docs.libretro.com/library/azahar/: [citra_resolution_factor] (1x (Native 400x240) ... 18x)
          'azahar_libretro.dll': { key: 'citra_resolution_factor', min: 1, max: 18, map: (m) => m === 1 ? '1x (Native 400x240)' : m + 'x (' + 400 * m + 'x' + 240 * m + ')' },
          // docs.libretro.com/library/rpcs3/: [rpcs3_resolution_scale] (25% ... 100% (Native) ... 800%)
          // profileExtra (same page, the core's official option list): the quality ladder per mode.
          // Resolution stays native on ضعيفة too: PS3 is CPU-bound and 540p looks bad for no real win;
          // the speed comes from Low shaders, MSAA off and Relaxed ZCULL. The 1.4.4 speed options
          // (no-stall shaders, multithreaded RSX, compiler threads) stay on in every mode.
          // profileExtra owns the resolution too: the mode IS the ladder (G2's table),
          // so a mode pick never inherits a multiplier meant for lighter cores. It lands
          // after spec.map on purpose - for RetroArch cores no surface offers a manual
          // multiplier (resolution: null), so the mode value always stands.
          'rpcs3_libretro.dll': { key: 'rpcs3_resolution_scale', min: 1, max: 8, map: (m) => m === 1 ? '100% (Native)' : m * 100 + '%',
            profileExtra: {
              performance: { rpcs3_resolution_scale: '100% (Native)', rpcs3_shader_quality: 'Low', rpcs3_anisotropic_filter: 'Auto', rpcs3_msaa: 'OFF', rpcs3_zcull_accuracy: 'Relaxed (Fastest)' },
              balanced: { rpcs3_resolution_scale: '100% (Native)', rpcs3_shader_quality: 'High', rpcs3_anisotropic_filter: 'Auto', rpcs3_msaa: 'Auto', rpcs3_zcull_accuracy: 'Precise (Default)' },
              quality: { rpcs3_resolution_scale: '200%', rpcs3_shader_quality: 'High', rpcs3_anisotropic_filter: '16x', rpcs3_msaa: 'Auto', rpcs3_zcull_accuracy: 'Precise (Default)' },
            } },
          // docs.libretro.com/library/xenia_edge/: [xenia_draw_resolution_scale] (1x (Native 720p)/2x (1440p)/3x (2160p/4K) ... 8x); restart-required per the docs
          'xenia_edge_libretro.dll': { key: 'xenia_draw_resolution_scale', min: 1, max: 8,
            map: (m) => ({ 1: '1x (Native 720p)', 2: '2x (1440p)', 3: '3x (2160p/4K)' })[m] || m + 'x' },
          // docs.libretro.com/library/lrps2/ points to the core's own option list
          // (raw.githubusercontent.com/libretro/ps2/master/libretro/libretro_core_options.h):
          // [pcsx2_upscale_multiplier] (1x (Native)/2x/4x/8x), restart-required.
          'pcsx2_libretro.dll': { key: 'pcsx2_upscale_multiplier', allowed: [1, 2, 4, 8], map: (m) => m === 1 ? '1x (Native)' : m + 'x' },
          // libretro/melonDS src/libretro/libretro_core_options.h: [melonds_opengl_renderer] (disabled/enabled, restart)
          // must be enabled for [melonds_opengl_resolution] (1x native (256x192) ... 8x native (2048x1536)).
          'melonds_libretro.dll': { key: 'melonds_opengl_resolution', min: 1, max: 8,
            map: (m) => m + 'x native (' + 256 * m + 'x' + 192 * m + ')',
            alsoKeys: (m) => ({ melonds_opengl_renderer: m > 1 ? 'enabled' : 'disabled' }) },
        },
      },
      // Auto-tier multiplier caps per core: a PS3/360-class core on an iGPU stays native
      // even when the tier table pushes PS1-class cores higher. Automatic picks only;
      // a manual per-game multiplier is never capped.
      // Auto-tier default multiplier per core, when the tuned default should sit ABOVE the
      // generic retroarch tier value: PS1 is a light system, so a discrete GPU (high tier)
      // defaults Beetle PSX to 8x instead of the generic 4x. Automatic picks only.
      coreDefaults: {
        'mednafen_psx_hw_libretro.dll': { high: 8, mid: 4, low: 1 },
      },
      coreCaps: {
        'mednafen_psx_hw_libretro.dll': { high: 8, mid: 4, low: 1 },
        'flycast_libretro.dll': { high: 4, mid: 2, low: 1 },
        'ppsspp_libretro.dll': { high: 4, mid: 2, low: 1 },
        'azahar_libretro.dll': { high: 3, mid: 2, low: 1 },
        'pcsx2_libretro.dll': { high: 4, mid: 2, low: 1 },
        'rpcs3_libretro.dll': { high: 2, mid: 1, low: 1 },
        'xenia_edge_libretro.dll': { high: 2, mid: 1, low: 1 },
      },
      // Auto-tier PROFILE override per core (automatic picks only): PS3 on a strong PC
      // gets the full عالية ladder (200% + 16x aniso), matching the 1.4.5 design doc.
      coreProfiles: {
        'rpcs3_libretro.dll': { high: 'quality' },
      },
      profileKeys: {
        performance: { video_smooth: 'false' },
        balanced: { video_smooth: 'true' },
        quality: { video_smooth: 'true' },
      },
      // An explicit smoothing choice overrides the profile's video_smooth.
      smoothKeys: { on: { video_smooth: 'true' }, off: { video_smooth: 'false' } },
      displayKeys: {
        // settings_def_aspect_ratio.h + video_defines.h: 0=4:3, 1=16:9, 22=core,
        // 24=full (stretch). "auto" follows the core's advertised aspect.
        aspect: { key: 'aspect_ratio_index', values: {
          auto: '22', native: '22', '4:3': '0', '16:9': '1', stretch: '24',
        } },
        integer: { key: 'video_scale_integer', values: { on: 'true', off: 'false' } },
        vsync: { key: 'video_vsync', values: { on: 'true', off: 'false' } },
        fullscreen: { key: 'video_fullscreen', values: { on: 'true', off: 'false' } },
      },
      sources: [
        'https://raw.githubusercontent.com/libretro/RetroArch/master/settings/settings_def_video_smooth.h',
        'https://raw.githubusercontent.com/libretro/RetroArch/master/settings/settings_def_aspect_ratio.h',
        'https://raw.githubusercontent.com/libretro/RetroArch/master/settings/settings_def_video_output_misc.h',
        'https://raw.githubusercontent.com/libretro/RetroArch/master/settings/settings_def_video_fullscreen.h',
        'https://raw.githubusercontent.com/libretro/RetroArch/master/settings/settings_def_video_sync.h',
        'https://raw.githubusercontent.com/libretro/RetroArch/master/libretro-common/include/video_defines.h',
        'https://raw.githubusercontent.com/libretro/RetroArch/master/README.md',
        'https://docs.libretro.com/library/beetle_psx_hw/',
        'https://docs.libretro.com/library/flycast/',
        'https://docs.libretro.com/library/ppsspp/',
        'https://docs.libretro.com/library/azahar/',
        'https://docs.libretro.com/library/rpcs3/',
        'https://docs.libretro.com/library/xenia_edge/',
      ],
    },
    rpcs3: {
      name: 'RPCS3',
      format: 'yaml', file: 'config.yml', section: 'Video',
      // Fast start: skip the minutes-long "Precompiling shader interpreter variants" boot
      // screen. Upstream's default since mid-2026 is "Async Recompiler with Shader
      // Interpreter", which prebuilds thousands of interpreter variants at every game
      // boot (fast only once the GPU driver's own cache has them). "Async Recompiler
      // (multi-threaded)" compiles in the background while playing; the tradeoff is
      // brief shader pop-in. Enum strings from system_config_types.cpp (shader_mode).
      // mergeYaml only edits keys RPCS3 has already written, so this lands from the
      // second launch on; RPCS3's own default governs a brand-new install once.
      baseKeys: { 'Shader Mode': 'Async Recompiler (multi-threaded)' },
      // First-boot "Compiling PPU Modules" wait: keep the LLVM recompiler with
      // precompilation ON (upstream defaults). The compile is one-time per game per
      // RPCS3 version (cached afterwards) and buys stutter-free play; turning
      // precompilation off boots fast but stutters as code compiles on demand, and
      // "Interpreter (static)" boots instantly but runs far too slow to play.
      // Max LLVM Compile Threads is left untouched: 0 = auto = all cores, and a user
      // who limited it to keep the PC responsive keeps their choice.
      baseSections: { Core: { 'PPU Decoder': 'Recompiler (LLVM)', 'LLVM Precompilation': 'true' } },
      // Video -> "Resolution Scale", int percent, range 25..800, 100 = base resolution
      // (rpcs3/Emu/system_config.h cfg::uint<25,800>). Multiplier maps to percent, so
      // the multiplier bounds are 0.25x..8x; output is rounded to whole percent.
      resolution: { key: 'Resolution Scale', integer: true, min: 0.25, max: 8, map: (m) => m * 100 },
      nativeHeight: 720,
      // [Video] Output Scaling Mode: Nearest / Bilinear / FidelityFX Super Resolution
      // (system_config.h output_scaling, strings in system_config_types.cpp). FSR sharpens
      // the final upscale to the screen; GPU-cheap, safe on mid+ tiers.
      enhanceKeys: {
        fsr: { key: 'Output Scaling Mode', values: { on: 'FidelityFX Super Resolution', off: 'Bilinear' } },
      },
      // system_config.h: Aspect ratio, MSAA, VSync Mode and Stretch To Display Area live
      // under Video; "Start games in fullscreen mode" lives under Miscellaneous.
      displayKeys: {
        aspect: { keys: {
          'Aspect ratio': { _default: '16:9', auto: '16:9', native: '16:9', '4:3': '4:3', '16:9': '16:9', stretch: '16:9' },
          'Stretch To Display Area': { _default: 'false', stretch: 'true' },
        } },
        vsync: { key: 'VSync Mode', values: { on: 'Full', off: 'Disabled', auto: 'Adaptive' } },
        fullscreen: { section: 'Miscellaneous', key: 'Start games in fullscreen mode', values: { on: 'true', off: 'false' } },
        smooth: { key: 'MSAA', values: { on: 'Auto', off: 'Disabled' } },
      },
      sources: [
        'https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config.h',
        'https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_config_types.cpp',
      ],
    },
    melonds: {
      name: 'melonDS',
      format: 'toml', file: 'melonDS.toml', seedDir: '', section: '3D.GL',
      // melonDS.toml is TOML; its tables ([3D.GL] ScaleFactor, int 1..16, default 1)
      // are line-compatible with INI, so the launcher edits it with the ini merger.
      // The renderer switch lives in [3D]: 0 = software, 1 = OpenGL
      // (src/frontend/qt_sdl/EmuInstance.h enum renderer3D_*; defaults and ranges in
      // src/frontend/qt_sdl/Config.cpp DefaultInts/IntRanges). ScaleFactor only
      // affects the OpenGL renderer; writing it alongside Renderer 0 is inert.
      resolution: { key: 'ScaleFactor', integer: true, min: 1, max: 16, map: (m) => m },
      nativeHeight: 192, autoMax: 8, // per screen; DS GL scaling is cheap but 8x is plenty
      // [3D.GL] BetterPolygons (qt_sdl/Config.cpp GL_BetterPolygons, default false): improved
      // polygon splitting, removes seams/holes in the OpenGL renderer. Inert in software mode.
      enhanceKeys: {
        betterpolygons: { key: 'BetterPolygons', values: { on: 'true', off: 'false' } },
      },
      profileSections: {
        performance: { '3D': { Renderer: '0' } },
        balanced: { '3D': { Renderer: '1' } },
        quality: { '3D': { Renderer: '1' } },
      },
      // Config.cpp DefaultBools maps the public keys below; Screen.h has the aspect ids.
      displayKeys: {
        aspect: { section: 'Window0', keys: { ScreenAspectTop: MELON_ASPECT, ScreenAspectBot: MELON_ASPECT } },
        integer: { section: 'Window0', key: 'IntegerScaling', values: { on: 'true', off: 'false' } },
        vsync: { section: 'Screen', key: 'VSync', values: { on: 'true', off: 'false' } },
        smooth: { section: 'Screen', key: 'Filter', values: { on: 'true', off: 'false' } },
      },
      sources: [
        'https://raw.githubusercontent.com/melonDS-emu/melonDS/master/src/frontend/qt_sdl/Config.cpp',
        'https://raw.githubusercontent.com/melonDS-emu/melonDS/master/src/frontend/qt_sdl/EmuInstance.h',
        'https://raw.githubusercontent.com/melonDS-emu/melonDS/master/src/frontend/qt_sdl/Screen.h',
      ],
    },
    azahar: {
      name: 'Azahar',
      format: 'ini', file: 'qt-config.ini', seedDir: 'user/config', section: 'Renderer',
      // [Renderer] resolution_factor, u32 0..18, default 1 (src/common/settings.h:
      // SwitchableSetting<u32, true> resolution_factor{1, 0, 18, ...}). The key string
      // is the identifier itself (src/common/setting_keys.h.in DEFINE_KEY(#KEY));
      // read/written inside the Renderer group (src/citra_qt/configuration/config.cpp).
      resolution: { key: 'resolution_factor', integer: true, min: 1, max: 18, map: (m) => m },
      nativeHeight: 400, // top screen; 3DS texture filters (xBRZ/MMPX) distort 3D art, so none wired
      // Enum values from src/common/settings.h: Default=0, 16:9=1, 4:3=2, Stretch=5;
      // TextureFilter NoFilter=0, Bicubic=2. fullscreen is read under [UI].
      displayKeys: {
        aspect: { key: 'aspect_ratio', values: {
          auto: '0', native: '0', '4:3': '2', '16:9': '1', stretch: '5',
        } },
        integer: { key: 'use_integer_scaling', values: { on: 'true', off: 'false' } },
        vsync: { key: 'use_vsync', values: { on: 'true', off: 'false' } },
        fullscreen: { section: 'UI', key: 'fullscreen', values: { on: 'true', off: 'false' } },
        smooth: { key: 'texture_filter', values: { on: '2', off: '0' } },
      },
      sources: [
        'https://raw.githubusercontent.com/Azahar-emu/azahar/master/src/common/settings.h',
        'https://raw.githubusercontent.com/Azahar-emu/azahar/master/src/common/setting_keys.h.in',
        'https://raw.githubusercontent.com/Azahar-emu/azahar/master/src/citra_qt/configuration/config.cpp',
      ],
    },
    flycast: {
      name: 'Flycast',
      format: 'ini', file: 'emu.cfg', seedDir: '', section: 'config',
      // [config] rend.Resolution = internal vertical resolution in pixels, default 480
      // (core/cfg/option.cpp Option<int> RenderResolution("rend.Resolution", 480);
      // default section "config", core/cfg/option.h). The multiplier maps to 480px
      // steps, clamped to 1x..4x. rend.PerStripSorting picks the faster approximate
      // polygon sorting for the performance profile (core/cfg/option.cpp, default false).
      resolution: { key: 'rend.Resolution', integer: true, min: 1, max: 4, map: (m) => m * 480 },
      nativeHeight: 480,
      profileKeys: {
        performance: { 'rend.PerStripSorting': 'true' },
        balanced: { 'rend.PerStripSorting': 'false' },
        quality: { 'rend.PerStripSorting': 'false' },
      },
      // flycast-sdl.cpp reads [window] fullscreen; option.cpp has the [config] keys.
      displayKeys: {
        aspect: { keys: {
          'rend.WideScreen': { _default: 'false', auto: 'false', native: 'false', '4:3': 'false', '16:9': 'true', stretch: 'true' },
          'rend.SuperWideScreen': { _default: 'false', stretch: 'true' },
        } },
        integer: { key: 'rend.IntegerScale', values: { on: 'true', off: 'false' } },
        vsync: { key: 'rend.vsync', values: { on: 'true', off: 'false' } },
        fullscreen: { section: 'window', key: 'fullscreen', values: { on: 'true', off: 'false' } },
        smooth: { key: 'rend.LinearInterpolation', values: { on: 'true', off: 'false' } },
      },
      sources: [
        'https://raw.githubusercontent.com/flyinghead/flycast/master/core/cfg/option.cpp',
        'https://raw.githubusercontent.com/flyinghead/flycast/master/core/cfg/option.h',
        'https://raw.githubusercontent.com/flyinghead/flycast/master/core/sdl/flycast-sdl.cpp',
      ],
    },
    xenia: {
      name: 'Xenia',
      format: 'toml', file: 'xenia.config.toml', seedDir: '', section: 'GPU',
      // xenia reads xenia.config.toml next to the exe (src/xenia/config.cc:
      // config_name = "xenia.config.toml"; cpptoml). [GPU] draw_resolution_scale_x/y,
      // int 1..3, default 1 (src/xenia/gpu/texture_cache.cc DEFINE_int32: above 1
      // depends on device support and some effects can render incorrectly, so the
      // tables below never exceed 2). Both axes are written together. TOML tables
      // are line-compatible with INI, so the ini merger edits them.
      portableMarker: 'portable.txt', documentsSubdir: 'Xenia',
      resolution: { key: 'draw_resolution_scale_x', extraKeys: ['draw_resolution_scale_y'], integer: true, min: 1, max: 3, map: (m) => m },
      nativeHeight: 720, autoMax: 2, // above 2 some effects render incorrectly (texture_cache.cc note)
      // Xenia MASTER has no verified anti-aliasing / post-process upscaler config keys
      // (gpu_flags.cc has only vsync + debug flags; FSR/CAS/SMAA options are Canary-only),
      // so there are no enhanceKeys here: resolution scale is the whole story.
      // [GPU] vsync, bool, default true (src/xenia/gpu/gpu_flags.cc DEFINE_bool).
      displayKeys: {
        vsync: { key: 'vsync', values: { on: 'true', off: 'false' } },
      },
      // The renderer choice (gpu = "any|d3d12|vulkan", xenia_main.cc) is NOT emitted:
      // "any" already auto-selects D3D12 on Windows, which is the right backend there.
      sources: [
        'https://raw.githubusercontent.com/xenia-project/xenia/master/src/xenia/config.cc',
        'https://raw.githubusercontent.com/xenia-project/xenia/master/src/xenia/gpu/texture_cache.cc',
        'https://raw.githubusercontent.com/xenia-project/xenia/master/src/xenia/gpu/gpu_flags.cc',
        'https://raw.githubusercontent.com/xenia-project/xenia/master/src/xenia/app/xenia_main.cc',
      ],
    },
    play: {
      name: 'Play!',
      format: 'playxml', file: 'config.xml', seedDir: '', section: null,
      // Play! keeps its settings OUTSIDE the emulator folder, in
      // <Documents>\Play Data Files\config.xml (Source/app_shared/DefaultAppConfig.h:
      // GetBasePath = PathUtils::GetPersonalDataPath() / "Play Data Files";
      // Source/app_shared/AppConfig.cpp: CONFIG_FILENAME "config.xml"). The file is
      // Framework::CConfig XML: <Config><Preference Name="..." Type="integer|boolean"
      // Value="..."/></Config> (Play--Framework src/Config.cpp). documentsSubdir tells
      // the applier where to look; xmlTypes gives each key its Preference type.
      documentsSubdir: 'Play Data Files',
      xmlTypes: { 'renderer.opengl.resfactor': 'integer', 'renderer.opengl.forcebilineartextures': 'boolean' },
      // renderer.opengl.resfactor, int, default 1; 2 = the settings dialog's "Enable
      // High Resolution Mode" (Source/gs/GSH_OpenGL/GSH_OpenGL.h
      // PREF_CGSH_OPENGL_RESOLUTION_FACTOR; Settings.md). OpenGL GS handler only: the
      // Vulkan handler renders at 1x regardless (Play- issue #1603), so the key is
      // inert there, not harmful. 2 is the documented cap, so max stays 2.
      resolution: { key: 'renderer.opengl.resfactor', integer: true, min: 1, max: 2, map: (m) => m },
      nativeHeight: 448,
      // renderer.opengl.forcebilineartextures (verified in GSH_OpenGL; docs/GRAPHICS-KEYS.md):
      // smooths PS2 textures; off by default upstream. On for mid+ tiers.
      enhanceKeys: {
        bilinear: { key: 'renderer.opengl.forcebilineartextures', values: { on: 'true', off: 'false' } },
      },
      sources: [
        'https://raw.githubusercontent.com/jpd002/Play-/master/Source/gs/GSH_OpenGL/GSH_OpenGL.h',
        'https://raw.githubusercontent.com/jpd002/Play-/master/Source/gs/GSH_OpenGL/GSH_OpenGL.cpp',
        'https://raw.githubusercontent.com/jpd002/Play-/master/Source/app_shared/AppConfig.cpp',
        'https://raw.githubusercontent.com/jpd002/Play-/master/Source/app_shared/DefaultAppConfig.h',
        'https://raw.githubusercontent.com/jpd002/Play-/master/Settings.md',
      ],
    },
    desmume: {
      name: 'DeSmuME',
      format: 'ini', file: 'desmume.ini', seedDir: '', section: '3D',
      // desmume.ini sits next to the exe (src/frontend/windows/winutil.cpp: IniName =
      // "<exe dir>\desmume.ini"). [3D] Renderer picks the 3D core
      // (src/frontend/windows/main.h: 1 = OpenGL 3.2, 2 = SoftRasterizer; main.cpp
      // GetPrivateProfileInt("3D", "Renderer", GPU3D_DEFAULT) with default
      // SoftRasterizer). SoftRasterizer for weak machines, OpenGL 3.2 elsewhere.
      profileKeys: {
        performance: { Renderer: '2' },
        balanced: { Renderer: '1' },
        quality: { Renderer: '1' },
      },
      // [3D] PrescaleHD, int, default 1: the "GPU Scaling Factor", 1..16 per the
      // 0.9.13 ChangeLog (main.cpp GetPrivateProfileInt("3D", "PrescaleHD", 1);
      // mirrored by the --gpu-resolution-multiplier CLI option). Only the 3D core
      // pays for it, so 2D-heavy games cost nothing.
      resolution: { key: 'PrescaleHD', integer: true, min: 1, max: 16, map: (m) => m },
      nativeHeight: 192, autoMax: 8,
      // [3D] TextureScalingFactor (1/2/4) + MultisampleSize (0/2/4/8/16/32): both verified in
      // main.cpp (docs/GRAPHICS-KEYS.md), previously un-emitted. High tier only: texture
      // scaling is CPU work and MSAA multiplies the GL cost.
      enhanceKeys: {
        texscale: { key: 'TextureScalingFactor', values: { '2': '2', '4': '4' } },
        msaa: { key: 'MultisampleSize', values: { '4': '4', '8': '8' } },
      },
      sources: [
        'https://raw.githubusercontent.com/TASEmulators/desmume/master/desmume/src/frontend/windows/main.cpp',
        'https://raw.githubusercontent.com/TASEmulators/desmume/master/desmume/src/frontend/windows/main.h',
        'https://raw.githubusercontent.com/TASEmulators/desmume/master/desmume/src/frontend/windows/winutil.cpp',
      ],
    },
  };

  // Hardware-tuned defaults for a strong modern PC (the owner's machine: recent Core i5,
  // NVIDIA with 11 GB VRAM, 32 GB RAM). These are Zaman Games product choices, seeded once
  // per emulator until the user picks his own values in Settings; the per-emulator keys and
  // ranges they land on are the cited part above. Conservative where upscaling is expensive
  // (Switch, PS3), generous where it is cheap (PS1, PSP, 2D systems).
  const HARDWARE_DEFAULTS = {
    duckstation: { profile: 'quality', multiplier: 4, pgxp: 'on', msaa: '4', persample: 'on' },
    pcsx2: { profile: 'quality', multiplier: 4, aniso: '16' },
    ppsspp: { profile: 'quality', multiplier: 5, texscale: '2', deposterize: 'on' },
    eden: { profile: 'balanced', multiplier: 2, aa: 'smaa' },
    mgba: { profile: 'quality', multiplier: 6 },
    retroarch: { profile: 'balanced', multiplier: 4 }, // per-core upscaling, capped per core below
    rpcs3: { profile: 'balanced', multiplier: 2, fsr: 'on' }, // 200% of 720p = 1440p
    melonds: { profile: 'balanced', multiplier: 4, betterpolygons: 'on' }, // balanced already selects the GL renderer
    azahar: { profile: 'quality', multiplier: 4 },
    flycast: { profile: 'quality', multiplier: 4 },
    xenia: { profile: 'balanced', multiplier: 2 }, // 3 is the cited max but effects can break; 2 is the sweet spot
    play: { profile: 'quality', multiplier: 2, bilinear: 'on' }, // the documented 2x high-resolution mode (OpenGL handler)
    desmume: { profile: 'quality', multiplier: 4, texscale: '2', msaa: '4' }, // DS 3D at 4x is cheap on a discrete GPU
  };
  // Mid tier: a machine with only an integrated GPU (e.g. Intel Iris Xe): heavy 3D
  // systems stay at or near native resolution, because an iGPU cannot afford 2-5x
  // upscaling; light 2D systems barely change.
  const HARDWARE_DEFAULTS_IGPU = {
    duckstation: { profile: 'balanced', multiplier: 2, pgxp: 'on' },
    pcsx2: { profile: 'balanced', multiplier: 2, aniso: '4' },
    ppsspp: { profile: 'balanced', multiplier: 3, texscale: '2', deposterize: 'on' },
    eden: { profile: 'performance', multiplier: 1 },
    mgba: { profile: 'quality', multiplier: 4 },
    retroarch: { profile: 'balanced', multiplier: 2 },
    rpcs3: { profile: 'performance', multiplier: 1, fsr: 'on' }, // native 720p; LLVM covers the CPU side
    melonds: { profile: 'balanced', multiplier: 2, betterpolygons: 'on' },
    azahar: { profile: 'balanced', multiplier: 2 },
    flycast: { profile: 'balanced', multiplier: 2 },
    xenia: { profile: 'performance', multiplier: 1 }, // native; an iGPU cannot afford 360p upscaling
    play: { profile: 'performance', multiplier: 1, bilinear: 'on' },
    desmume: { profile: 'balanced', multiplier: 2 },
  };
  // Low tier: a weak machine all around (<=4 logical cores or <8 GB RAM, whatever the GPU).
  // Everything heavy runs native; GBA/RetroArch stay as-is because they are cheap anywhere.
  const HARDWARE_DEFAULTS_LOW = {
    duckstation: { profile: 'performance', multiplier: 1 },
    pcsx2: { profile: 'performance', multiplier: 1 },
    ppsspp: { profile: 'balanced', multiplier: 2 },
    eden: { profile: 'performance', multiplier: 1 },
    mgba: { profile: 'quality', multiplier: 4 },
    retroarch: { profile: 'performance', multiplier: 1 },
    rpcs3: { profile: 'performance', multiplier: 1 },
    melonds: { profile: 'performance', multiplier: 1 }, // software renderer, native
    azahar: { profile: 'performance', multiplier: 1 },
    flycast: { profile: 'performance', multiplier: 1 },
    xenia: { profile: 'performance', multiplier: 1 },
    play: { profile: 'performance', multiplier: 1 },
    desmume: { profile: 'performance', multiplier: 1 }, // SoftRasterizer, native
  };
  // The three machine tiers main/graphics-auto.js picks between: strong discrete-GPU
  // desktop (high), iGPU laptop (mid), weak CPU/RAM (low). reseedToProfile rewrites only
  // entries that still equal one of these tables (i.e. seeded, never user-tuned).
  const HARDWARE_TIERS = { high: HARDWARE_DEFAULTS, mid: HARDWARE_DEFAULTS_IGPU, low: HARDWARE_DEFAULTS_LOW };
  // Display-aware upscaling (feature: per-game settings). For a game on AUTOMATIC, the
  // resolution multiplier is pushed up so the internal render height approaches the actual
  // screen, capped per tier: a strong discrete GPU may render up to 4K (2160p) on a 4K
  // display, an iGPU laptop up to 1080p, a weak machine stays at its tuned table value.
  // Per emulator the result is bounded by nativeHeight (native render height), the cited
  // config-key maximum, and autoMax where quality breaks first (Xenia) or the key is a
  // window scale (mGBA) or the gain flattens (DS/3DS at 8x).
  const TIER_DISPLAY_CAP = { high: 2160, mid: 1080, low: 0 };
  // Exact state the old "all emulators" picker wrote when set to quality: every emulator at
  // quality + 4x, including ones the tuned defaults never set that way. Used to detect and
  // repair that accidental state (main/storage.js).
  // Frozen set of emulator ids the old picker wrote; new emulators added later must NOT
  // join this list (old installs have no entries for them, which would break detection).
  const LEGACY_ALL_QUALITY_IDS = ['azahar', 'duckstation', 'eden', 'flycast', 'melonds', 'mgba', 'pcsx2', 'ppsspp', 'retroarch', 'rpcs3'];
  function isLegacyAllQuality(gfx) {
    if (!gfx || typeof gfx !== 'object') return false;
    return LEGACY_ALL_QUALITY_IDS.every((id) => gfx[id] && gfx[id].profile === 'quality' && gfx[id].multiplier === PROFILE_MULTIPLIER.quality);
  }

  function listEmulators() { return Object.keys(EMULATORS); }
  function getEmulator(id) { return EMULATORS[id] || null; }

  function fmt(value, integer) {
    if (integer) return String(Math.round(value));
    // 2 -> "2", 2.5 -> "2.5" (both parse as floats in every target format)
    return String(Number(value));
  }

  // Resolve the multiplier for one emulator: clamp/snap to what its key supports.
  // min/max are multiplier-space bounds (before map()). Returns null for emulators
  // with no resolution key. For enum-step emulators (Eden) returns {factor, index}.
  function resolveMultiplier(id, multiplier) {
    const emu = EMULATORS[id];
    if (!emu || !emu.resolution) return null;
    const r = emu.resolution;
    let m = Number(multiplier);
    if (!Number.isFinite(m) || m <= 0) m = 1;
    if (r.steps) {
      let best = r.steps[0];
      for (const step of r.steps) {
        if (Math.abs(step[0] - m) < Math.abs(best[0] - m)) best = step;
      }
      return { factor: best[0], index: best[1] };
    }
    if (r.min != null) m = Math.max(r.min, m);
    if (r.max != null) m = Math.min(r.max, m);
    return { factor: m, index: null };
  }

  // Put a key in the main section or in an extra section (e.g. RPCS3 YAML Miscellaneous,
  // melonDS [Window0], Flycast [window]).
  function put(keys, extraSections, emu, section, key, value) {
    const s = section === undefined ? emu.section : section;
    if (s === emu.section || (s == null && emu.section == null)) keys[key] = value;
    else { (extraSections[s] || (extraSections[s] = {}))[key] = value; }
  }
  function pickValue(values, semantic, ctx) {
    if (typeof values === 'function') return values(semantic, ctx);
    if (values && typeof values === 'object' && !Array.isArray(values)) {
      if (Object.prototype.hasOwnProperty.call(values, semantic)) return values[semantic];
      if (Object.prototype.hasOwnProperty.call(values, '_default')) return values._default;
      return null;
    }
    return values;
  }
  function applyDisplayField(field, semantic, emu, keys, extraSections, ctx) {
    const spec = emu.displayKeys && emu.displayKeys[field];
    if (!spec || !semantic) return 0;
    const specs = spec.keys ? Object.entries(spec.keys) : [[spec.key, spec.values]];
    let n = 0;
    for (const [key, raw] of specs) {
      // A key may live in another section than the spec default (DuckStation's
      // WidescreenHack is in [GPU] while AspectRatio is in [Display]): {sec, values}.
      const values = raw && typeof raw === 'object' && raw.values ? raw.values : raw;
      const sec = raw && typeof raw === 'object' && raw.values ? (raw.sec !== undefined ? raw.sec : spec.section) : spec.section;
      const value = pickValue(values, semantic, ctx);
      if (value == null) continue;
      put(keys, extraSections, emu, sec, key, value); n++;
    }
    return n;
  }

  // Build the config-file keys for one emulator + profile (+ optional multiplier + display).
  // multiplier omitted / invalid -> the profile default is used. `display` may be a mode
  // string or an object `{mode, aspect, integer, fullscreen, vsync}`; explicit fields
  // override the mode's semantics. `default` / no display writes no display keys.
  function build(id, profile, multiplier, smooth, display, enhance, core) {
    const emu = EMULATORS[id];
    if (!emu) throw new Error('unknown emulator: ' + id);
    if (!PROFILES.includes(profile)) throw new Error('unknown profile: ' + profile);
    let m = Number(multiplier);
    if (!Number.isFinite(m) || m <= 0) m = PROFILE_MULTIPLIER[profile];

    const keys = {};
    // Fixed keys the launcher always owns for this emulator, regardless of profile
    // (e.g. RPCS3 fast-start shader mode). Profiles may still override them.
    if (emu.baseKeys) Object.assign(keys, emu.baseKeys);
    if (emu.profileKeys) Object.assign(keys, emu.profileKeys[profile]);
    // Explicit texture-smoothing choice (Settings > Graphics): overrides the profile default.
    if (emu.smoothKeys && (smooth === 'on' || smooth === 'off')) Object.assign(keys, emu.smoothKeys[smooth]);

    // Extra config sections outside the resolution section: fixed keys the launcher
    // always owns (baseSections, e.g. RPCS3 Core PPU mode), then profile-owned sections
    // (e.g. melonDS switches the renderer in [3D] while scaling lives in [3D.GL]).
    let extraSections = null;
    if (emu.baseSections) {
      extraSections = {};
      for (const [sec, kvs] of Object.entries(emu.baseSections)) extraSections[sec] = Object.assign({}, kvs);
    }
    if (emu.profileSections && emu.profileSections[profile]) {
      extraSections = extraSections || {};
      for (const [sec, kvs] of Object.entries(emu.profileSections[profile])) extraSections[sec] = Object.assign(extraSections[sec] || {}, kvs);
    }

    const notes = [];
    let extraFiles = null;
    let multiplierApplied = null;
    if (emu.coreResolution && core) {
      // RetroArch: the multiplier lands on the launched core's own option in
      // retroarch-core-options.cfg, clamped to the values the docs list for it.
      const spec = emu.coreResolution.cores[core];
      if (spec) {
        let m2 = m;
        if (spec.allowed) m2 = spec.allowed.reduce((best, v) => (v <= m ? v : best), spec.allowed[0]);
        if (spec.min != null) m2 = Math.max(spec.min, m2);
        if (spec.max != null) m2 = Math.min(spec.max, m2);
        const coreKeys = { [spec.key]: String(spec.map(m2)) };
        if (spec.alsoKeys) Object.assign(coreKeys, spec.alsoKeys(m2));
        if (spec.extra && profile !== 'performance') Object.assign(coreKeys, spec.extra);
        if (spec.profileExtra && spec.profileExtra[profile]) Object.assign(coreKeys, spec.profileExtra[profile]);
        extraFiles = [{ file: emu.coreResolution.file, keys: coreKeys }];
        multiplierApplied = m2;
      } else {
        notes.push(emu.name + ': no cited resolution option for core ' + core + '; the multiplier is ignored.');
      }
    }
    if (emu.resolution) {
      const r = emu.resolution;
      const resolved = resolveMultiplier(id, m);
      multiplierApplied = resolved.factor;
      // Enum-step emulators store the step index; everyone else stores map(factor).
      const raw = resolved.index != null ? resolved.index : r.map(resolved.factor);
      keys[r.key] = fmt(raw, r.integer);
      // Paired keys written with the same value (Xenia's x/y scale axes).
      if (r.extraKeys) for (const k of r.extraKeys) keys[k] = fmt(raw, r.integer);
    } else if (!emu.coreResolution) {
      notes.push(emu.name + ' has no global resolution-scale key; the multiplier is ignored.');
    }

    // TV-output mode. Kept separate from the profile so a 4K/widescreen TV gets the right
    // aspect/scaling/fullscreen keys without changing the upscaling strength the user chose.
    // No display argument means "leave display settings alone" (the pre-TV-mode behaviour).
    // The seeder supplies DISPLAY_MODE_DEFAULT for new installs; the launcher passes it on.
    const d = typeof display === 'string' ? { mode: display } : (display && typeof display === 'object' ? display : {});
    const semantic = displaySemantics(d.mode) || {};
    const fields = {
      aspect: d.aspect || semantic.aspect,
      integer: d.integer || semantic.integer,
      fullscreen: d.fullscreen || semantic.fullscreen,
      vsync: d.vsync || semantic.vsync,
    };
    if (emu.displayKeys) {
      const ctx = { ...d, smooth: smooth === 'on' || smooth === 'off' ? smooth : undefined };
      // `applyDisplayField` needs a writable extras object; create one only when needed.
      if (!extraSections) extraSections = {};
      const applied = [];
      if (fields.aspect && applyDisplayField('aspect', fields.aspect, emu, keys, extraSections, ctx)) applied.push('aspect');
      if (fields.integer && applyDisplayField('integer', fields.integer, emu, keys, extraSections, ctx)) applied.push('integer');
      if (fields.vsync && applyDisplayField('vsync', fields.vsync, emu, keys, extraSections, ctx)) applied.push('vsync');
      if (fields.fullscreen && applyDisplayField('fullscreen', fields.fullscreen, emu, keys, extraSections, ctx)) applied.push('fullscreen');
      if ((smooth === 'on' || smooth === 'off') && applyDisplayField('smooth', smooth, emu, keys, extraSections, ctx)) applied.push('smooth');
      if (!Object.keys(extraSections).length) extraSections = null;
      if (d.mode && d.mode !== 'default' && !applied.length) notes.push(emu.name + ' has no verified display-setting keys; the launcher fullscreen flag is used.');
    }

    // Quality enhancements (PGXP, anisotropic filtering, FSR, ...). Applied LAST so they
    // win over any profile/display default (e.g. Eden's Fxaa from smooth=on vs the high
    // tier's SMAA). Each key writes only values its own cited map allows.
    if (emu.enhanceKeys && enhance && typeof enhance === 'object') {
      if (!extraSections) extraSections = {};
      for (const [k, spec] of Object.entries(emu.enhanceKeys)) {
        const v = enhance[k];
        if (v == null) continue;
        const value = spec.values ? pickValue(spec.values, v, {}) : v;
        if (value == null) continue;
        put(keys, extraSections, emu, spec.section, spec.key, value);
      }
      if (!Object.keys(extraSections).length) extraSections = null;
    }

    return {
      emulator: id, name: emu.name, profile,
      format: emu.format, file: emu.file, section: emu.section, seedDir: emu.seedDir,
      documentsSubdir: emu.documentsSubdir || null, xmlTypes: emu.xmlTypes || null, portableMarker: emu.portableMarker || null,
      keys, extraSections, extraFiles, multiplierApplied, multiplierRequested: m, notes,
    };
  }

  // ---- Per-game effective settings (the resolution engine every surface shares) ----
  // A game never has a fixed preset: its settings are RESOLVED at launch and at display
  // time from three layers, in winning order:
  //   1. manual   settings.graphicsPerGame[game id] - keys the user edited in the game's
  //               details. Partial overrides merge over the layers below; deleting every
  //               key reverts the game to automatic.
  //   2. emulator settings.graphics[emu id] - but ONLY when user-tuned. A value that still
  //               equals one of the hardware-tier tables exactly was seeded by the app and
  //               counts as automatic, so a hardware change re-tiers it (older installs
  //               with seeded values keep working and become truly automatic).
  //   3. auto     the tier table for the CURRENTLY detected hardware (main/graphics-auto.js
  //               re-detects CPU/RAM/GPU every startup and stores settings.hwProfile).
  function sameEntry(a, b) {
    if (!a || !b) return false;
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => a[k] === b[k]);
  }
  // An entry counts as tier-seeded when every key it HAS matches a tier table entry.
  // Subset (not exact) match, so installs seeded before a table gained keys (e.g. the
  // enhancement fields) still count as automatic and get upgraded on the next reseed,
  // while any value the user actually changed breaks the match and is respected.
  function isTierEntry(emuId, entry) {
    if (!entry) return false;
    return Object.values(HARDWARE_TIERS).some((t) =>
      t[emuId] && Object.keys(entry).every((k) => entry[k] === t[emuId][k]));
  }
  // Clarity levels (Settings > Graphics): HD / Balanced / SD. A level picks which hardware
  // table drives the automatic values: HD = high table, Balanced = mid, SD = low. The app
  // proposes the level that matches the detected machine; the user may change it. A level
  // may sit at most ONE step above the detected hardware tier, so a weak machine never
  // gets the strong-PC table (low hardware tops out at the mid table, iGPU at high).
  const CLARITY_LEVELS = ['hd', 'balanced', 'sd'];
  const TIER_RANK = { low: 0, mid: 1, high: 2 };
  const RANK_TIER = ['low', 'mid', 'high'];
  const LEVEL_RANK = { hd: 2, balanced: 1, sd: 0 };
  function levelForTier(tier) { return ({ high: 'hd', mid: 'balanced', low: 'sd' })[tier] || 'hd'; }
  function hwTierOf(settings) {
    const t = settings && settings.hwProfile;
    return HARDWARE_TIERS[t] ? t : 'high';
  }
  function clarityOf(settings) {
    const c = settings && settings.clarity;
    return CLARITY_LEVELS.includes(c) ? c : levelForTier(hwTierOf(settings));
  }
  function effectiveTier(level, hwTier) {
    const want = LEVEL_RANK[level] != null ? LEVEL_RANK[level] : TIER_RANK[hwTier];
    return RANK_TIER[Math.min(want, (TIER_RANK[hwTier] != null ? TIER_RANK[hwTier] : 2) + 1, 2)];
  }
  function effectiveProfile(emuId, gameId, settings, opts) {
    const s = settings || {};
    const emu = EMULATORS[emuId] || null;
    const pg = (s.graphicsPerGame || {})[gameId] || {};
    const emuEntry = (s.graphics || {})[emuId];
    const hwTier = hwTierOf(s);
    const tier = effectiveTier(clarityOf(s), hwTier);
    const auto = (HARDWARE_TIERS[tier] || {})[emuId] || { profile: 'balanced' };
    const userEmu = !!emuEntry && !isTierEntry(emuId, emuEntry);
    const base = userEmu ? emuEntry : auto;
    const source = Object.keys(pg).length ? 'manual' : (userEmu ? 'emulator' : 'auto');
    let profile = PROFILES.includes(pg.profile) ? pg.profile
      : (PROFILES.includes(base.profile) ? base.profile : 'balanced');
    if (source === 'auto' && emu && emu.coreProfiles && opts && opts.core && emu.coreProfiles[opts.core]) {
      const p2 = emu.coreProfiles[opts.core][tier];
      if (PROFILES.includes(p2)) profile = p2;
    }
    let multiplier = pg.multiplier != null ? pg.multiplier
      : (base.multiplier != null ? base.multiplier : PROFILE_MULTIPLIER[profile]);
    // Automatic only: fit the multiplier to the real display height, capped per tier
    // (TIER_DISPLAY_CAP) and per emulator (autoMax). Never below the tuned table value:
    // supersampling above the screen is still a win on strong GPUs.
    const displayHeight = opts && Number(opts.displayHeight) > 0 ? Number(opts.displayHeight) : 0;
    if (source === 'auto' && emu && emu.coreDefaults && opts && opts.core && emu.coreDefaults[opts.core]) {
      const def = emu.coreDefaults[opts.core][tier];
      if (def && def > multiplier) multiplier = def;
    }
    if (source === 'auto' && emu && emu.coreCaps && opts && opts.core && emu.coreCaps[opts.core]) {
      const cap = emu.coreCaps[opts.core][tier];
      if (cap) multiplier = Math.min(multiplier, cap);
    }
    if (source === 'auto' && emu && emu.nativeHeight && displayHeight) {
      // Display fit never exceeds what the detected hardware can render, whatever the level.
      const capPx = TIER_DISPLAY_CAP[TIER_RANK[tier] <= TIER_RANK[hwTier] ? tier : hwTier] || 0;
      if (capPx > 0) {
        const fit = Math.max(1, Math.floor(Math.min(displayHeight, capPx) / emu.nativeHeight));
        multiplier = Math.max(multiplier, fit);
        if (emu.autoMax) multiplier = Math.min(multiplier, emu.autoMax);
        if (emu.resolution) multiplier = resolveMultiplier(emuId, multiplier).factor;
      }
    }
    // Quality enhancements resolve per key through the same three layers, so a manual
    // per-game or emulator choice wins and everything else follows the tier table.
    let enhance;
    if (emu && emu.enhanceKeys) {
      enhance = {};
      for (const k of Object.keys(emu.enhanceKeys)) {
        const v = pg[k] !== undefined ? pg[k]
          : (userEmu && emuEntry[k] !== undefined ? emuEntry[k] : auto[k]);
        if (v !== undefined) enhance[k] = v;
      }
    }
    return { profile, multiplier, smooth: pg.smooth || base.smooth, source, enhance };
  }

  // Render the result as config text (ini / flat cfg / yaml / toml). This is a preview for
  // the launcher and tests; the writer that merges it into the emulator's real file
  // is the integrator's job.
  function serialize(result) {
    if (result.format === 'playxml') {
      const prefs = Object.keys(result.keys).map((k) =>
        '  <Preference Name="' + k + '" Type="' + ((result.xmlTypes && result.xmlTypes[k]) || 'integer') + '" Value="' + result.keys[k] + '" />');
      return '<?xml version="1.0" encoding="utf-8"?>\n<Config>\n' + prefs.join('\n') + '\n</Config>';
    }
    const kv = (fmtType, k, v) => (fmtType === 'yaml' ? '  ' + k + ': ' + v : k + ' = ' + v);
    const lines = Object.keys(result.keys).map((k) => kv(result.format, k, result.keys[k]));
    let out;
    if (result.format === 'yaml') out = result.section + ':\n' + lines.join('\n');
    else if (result.section) out = '[' + result.section + ']\n' + lines.join('\n');
    else out = lines.join('\n');
    if (result.extraSections) {
      for (const [sec, kvs] of Object.entries(result.extraSections)) {
        out += result.format === 'yaml'
          ? '\n' + sec + ':\n' + Object.keys(kvs).map((k) => '  ' + k + ': ' + kvs[k]).join('\n')
          : '\n[' + sec + ']\n' + Object.keys(kvs).map((k) => kv('ini', k, kvs[k])).join('\n');
      }
    }
    return out;
  }

  return { CLARITY_LEVELS, levelForTier, clarityOf, effectiveTier, PROFILES, PROFILE_MULTIPLIER, DISPLAY_MODES, DISPLAY_MODE_DEFAULT, displaySemantics,
    HARDWARE_DEFAULTS, HARDWARE_DEFAULTS_IGPU, HARDWARE_DEFAULTS_LOW, HARDWARE_TIERS, TIER_DISPLAY_CAP, EMULATORS, LEGACY_ALL_QUALITY_IDS, listEmulators, getEmulator, resolveMultiplier, build, serialize, isLegacyAllQuality, isTierEntry, effectiveProfile };
}));
