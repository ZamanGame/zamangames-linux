# Performance (الأداء وأعلى فريمات)

Standing requirement: the highest achievable frame rate per console, on each PC's own
hardware. The app seeds the keys below once they still hold the emulator's documented
default; a user-tuned value is never touched (same ownership rule as the graphics
profiles). Citations sit next to each key in `main/perf-apply.js`.

## Seeded per tier

| Console | Emulator | Key | Default to seeded | Tiers | Why |
| --- | --- | --- | --- | --- | --- |
| PS3 | RPCS3 | Core: SPU loop detection | false to true | mid, low | Yields SPU threads in wait loops; big on weak CPUs |
| PS3 | RPCS3 | Core: SPU Block Size | Safe to Mega | mid, low | Faster SPU recompilation (rare breakage, .zgbak restores) |
| PS3 | RPCS3 | Video: Relaxed ZCULL Sync | false to true | mid, low | Frees weak GPUs from strict occlusion sync |
| 3DS | Azahar | Renderer: async_shader_compilation | false to true | all | Background shader compile, no first-use stalls |
| Switch | Eden | Renderer: use_asynchronous_shaders | false to true | all | Same for Switch |

## Verified already optimal by default (nothing seeded)

- PS3 RPCS3: PPU/SPU LLVM decoders, Vulkan renderer, 34 ms audio buffer. Multithreaded
  RSX left untouched (experimental, can crash). The shader mode IS seeded to "Async
  Recompiler (multi-threaded)" (graphics baseKeys): upstream's mid-2026 default
  "with Shader Interpreter" prebuilds thousands of interpreter variants at every boot.

## PS3 first launch and per-game configs (main/ps3-config.js)

RPCS3 only writes config.yml after its first run, and every seed above only edits keys
RPCS3 has already written - so a first-ever boot used to run on slow factory defaults.
On the first PS3 launch the app now writes a SPARSE config.yml (only the keys we own:
the graphics profile for the hardware tier plus the tier's perf keys from the table
above). Sparse YAML is the same shape RPCS3 itself writes for per-game configs; absent
keys fall back to RPCS3's built-in defaults. Once RPCS3 has written its own full config,
the app never replaces it - the merge-based seeds take over from there.

Titles with wiki-verified setting deviations get config/custom_configs/config_<TITLEID>.yml
(the path shape is from rpcs3/Emu/system_utils.cpp get_custom_config_path). The title ID
is read out of the ISO itself (ISO9660 -> PS3_GAME/PARAM.SFO -> TITLE_ID). A custom
config the user made in RPCS3 (no zaman-games marker comment) is never touched.
Current table (each entry cites the RPCS3 wiki page for the title):
- Minecraft (BLES01976, BLUS31426, NPEB01899, NPUB31419, NPJB00549): Frame limit Off.

PS3 firmware is checked at the moment of need: preflight reports firmware_missing with
a one-click import of the user's own PS3UPDAT.PUP (RPCS3 --installfw does the install;
the app never downloads firmware), and the launcher refuses to boot into RPCS3's own
firmware error. Both the check and the import target the writable mirror when the
bundled copy sits under Program Files.
- PS2 PCSX2: MTVU and the recommended speedhacks are in PCSX2's own default preset;
  vsync off; 20 ms audio latency.
- PSP PPSSPP: IOTimingMethod Fast, FrameSkip 0, best backend picked per platform.
- DS melonDS: JIT recompiler on; our graphics tier already picks software (weak) or
  OpenGL (strong) renderer. DeSmuME similar.
- Xbox 360 Xenia: D3D12 default is the right backend; the remaining knobs are
  game-specific hacks, not global seeds.
- PS1 DuckStation, GBA mGBA, Atari/RetroArch systems: light; defaults plus the latency
  seeds already run them at full speed.

## Max FPS mode (أقصى فريمات)

An optional switch (Settings > Graphics, plus a per-game override in the game detail
dialog). While it is ON the heavy emulators get aggressive speed settings; every change is
tracked in a sidecar and turning the mode OFF restores exactly what was changed - a value
you edited yourself in the meantime is never stomped. Nothing runs until you switch it on.

| Console | Emulator | What changes (tier-aware) |
| --- | --- | --- |
| PS3 | RPCS3 | Weak/integrated GPUs: Resolution Scale 50%, MSAA off, Shader Precision Low, Anisotropic 1x, ZCull occlusion queries off, relaxed ZCULL stats, Sleep Timers Accuracy All Timers. Every PC: Frame limit Off. A strong PC keeps native resolution and shader quality. |
| Xbox 360 | Xenia | VSync off (unlocked presentation). |
| Switch | Eden | Already covered: asynchronous shaders are seeded for everyone; the speed limit stays at 100% (breaking it would be faster-than-real, not more FPS). |
| 3DS | Azahar | Already covered: background shader compilation is seeded for everyone; the tier resolution already scales. |

Expected effect, honestly: on an Iris Xe laptop Minecraft PS3 goes from ~4 FPS to roughly
15-25 FPS (lighter scenes more); big 3D PS3 titles stay desktop territory. On a GTX 1080 Ti
desktop the mode mainly removes caps; most playable titles were already full speed.

## Hardware truth

PS3 and Xbox 360 are the heaviest consoles here. A laptop with an integrated GPU
(Iris Xe class) runs 2D and light 3D PS3 titles (PSN games, 2D fighters, SRPGs) but not
the big 3D releases; a desktop with a GTX 1080 Ti runs essentially the whole playable
catalog. No setting changes that gap; the seeds above squeeze what the hardware has.
