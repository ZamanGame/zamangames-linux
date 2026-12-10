// Systems and emulator definitions. Used by main (CommonJS). Args are arrays, never a shell string.
const SYSTEMS = [
  // RetroArch-first (v1.5 direction): every system with a working libretro core runs through
  // RetroArch; standalones remain only where no usable core exists (Switch) or as documented
  // fallback code paths (ps2/ps3/xbox360, pending real-machine quality checks).
  // Atari 2600 runs the Stella core (same upstream as standalone Stella, stable buildbot).
  { id: 'atari', biosClass: 'none', emulator: 'retroarch', core: 'stella_libretro.dll', exts: ['a26', 'bin', 'zip', '7z'],
    color: '#e8833a', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'] },
  { id: 'genesis', biosClass: 'none', emulator: 'retroarch', core: 'genesis_plus_gx_libretro.dll', exts: ['md', 'gen', 'smd', 'bin', 'zip', '7z'],
    color: '#3b82f6', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'] },
  // PS1 runs Beetle PSX HW (mednafen_psx_hw core, stable buildbot): hardware renderer with
  // upscaling + PGXP. The no-BIOS HLE fallback (pcsx_rearmed) is unchanged; a real BIOS switches
  // to this core (BIOS goes to RetroArch's system dir, wired by main/lib/emu-bios-wire.js).
  { id: 'ps1', biosClass: 'external', emulator: 'retroarch', core: 'mednafen_psx_hw_libretro.dll', exts: ['cue', 'chd', 'iso', 'pbp', 'm3u', 'bin'],
    color: '#a78bfa', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'],
    bios: { required: true, pattern: /^scph.*\.bin$/i } },
  // PS2 runs LRPS2 (pcsx2_libretro, the libretro team's maintained hard fork of PCSX2,
  // docs.libretro.com/library/lrps2/). Quality risk vs standalone PCSX2 is documented in
  // docs/GRAPHICS-KEYS.md; standalone PCSX2 stays as a fallback code path. BIOS as before.
  { id: 'ps2', biosClass: 'external', emulator: 'retroarch', core: 'pcsx2_libretro.dll', exts: ['iso', 'chd', 'cso', 'gz', 'bin'],
    color: '#2563eb', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'],
    bios: { required: true, pattern: /^scph.*\.bin$/i } },
  // PS3 runs the RPCS3 libretro core (docs.libretro.com/library/rpcs3/: the emulator is upstream's,
  // the core follows its releases). Firmware (PS3UPDAT.PUP from PlayStation's official page) stays
  // user-supplied: the app copies it into RetroArch's system dir and the core installs it on first
  // boot. Zaman Games never bundles or downloads firmware.
  { id: 'ps3', biosClass: 'firmware', emulator: 'retroarch', core: 'rpcs3_libretro.dll', exts: ['iso', 'sfb'],
    color: '#64748b', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'] },
  // PSP runs the official ppsspp core (stable buildbot).
  { id: 'psp', biosClass: 'builtin', emulator: 'retroarch', core: 'ppsspp_libretro.dll', exts: ['iso', 'cso', 'pbp'],
    color: '#22c55e', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'] },
  { id: 'switch', biosClass: 'firmware', emulator: 'eden', exts: ['nsp', 'xci'],
    color: '#ef4444', args: ['{fullscreen}', '-g', '{rom}'], fullscreenArg: ['-f'],
    bios: { required: true, pattern: /^(prod|title)\.keys$/i } },
  // Optional systems (v1.2): off until the user enables them (settings.doctor.enabled[id] = true).
  // GBA runs the mgba core (same upstream as standalone mGBA, stable buildbot).
  { id: 'gba', biosClass: 'builtin', emulator: 'retroarch', core: 'mgba_libretro.dll', exts: ['gba', 'zip', '7z'], optional: true,
    color: '#f59e0b', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'],
    bios: { required: false, pattern: /^gba_bios\.bin$/i } },
  // Game Boy, Game Boy Color and Master System reuse cores the app already ships (mgba, genesis_plus_gx).
  { id: 'gb', biosClass: 'none', emulator: 'retroarch', core: 'mgba_libretro.dll', exts: ['gb', 'zip', '7z'], optional: true,
    color: '#84cc16', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'] },
  { id: 'gbc', biosClass: 'none', emulator: 'retroarch', core: 'mgba_libretro.dll', exts: ['gbc', 'zip', '7z'], optional: true,
    color: '#a855f7', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'] },
  { id: 'mastersystem', biosClass: 'none', emulator: 'retroarch', core: 'genesis_plus_gx_libretro.dll', exts: ['sms', 'zip', '7z'], optional: true,
    color: '#ef4444', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'] },
  { id: 'snes', biosClass: 'none', emulator: 'retroarch', core: 'snes9x_libretro.dll', exts: ['sfc', 'smc', 'zip', '7z'], optional: true,
    color: '#a3a3a3', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'] },
  { id: 'nes', biosClass: 'none', emulator: 'retroarch', core: 'fceumm_libretro.dll', exts: ['nes', 'zip', '7z'], optional: true,
    color: '#dc2626', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'] },
  // Added v1.4 (optional, off until enabled). Args are only the game path: no emulator flags we could not confirm in official docs.
  // DS runs the melonDS core (same upstream as standalone melonDS, stable buildbot).
  { id: 'ds', biosClass: 'builtin', emulator: 'retroarch', core: 'melonds_libretro.dll', exts: ['nds', 'zip'], optional: true,
    color: '#14b8a6', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'],
    bios: { required: false, pattern: /^(bios7|bios9|firmware)\.bin$/i } },
  // 3DS runs the official Azahar libretro core (docs.libretro.com/library/azahar/, nightly buildbot;
  // same upstream as the standalone we shipped before). Decrypted ROMs only, as upstream requires.
  { id: '3ds', biosClass: 'none', emulator: 'retroarch', core: 'azahar_libretro.dll', exts: ['3ds', '3dsx', 'cci', 'cxi', 'cia'], optional: true,
    color: '#f43f5e', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'] },
  // Dreamcast runs the flycast core (same upstream as standalone Flycast - the core is flycast's
  // primary distribution, stable buildbot).
  { id: 'dc', biosClass: 'builtin', emulator: 'retroarch', core: 'flycast_libretro.dll', exts: ['gdi', 'cdi', 'chd', 'cue'], optional: true,
    color: '#fb923c', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'],
    bios: { required: false, pattern: /^dc_(boot|flash)\.bin$/i } },
  // Added v1.3.5 (optional). Both verified to need no system files at all:
  // N64 (Mupen64Plus-Next RetroArch core) and Xbox 360 (Xenia) run with no BIOS/firmware/keys.
  // N64 roms stay uncompressed (.n64/.z64/.v64): the core's zip loading is unreliable.
  { id: 'n64', biosClass: 'none', emulator: 'retroarch', core: 'mupen64plus_next_libretro.dll', exts: ['n64', 'z64', 'v64'], optional: true,
    color: '#6366f1', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'] },
  // Xbox 360 runs the Xenia Edge core (docs.libretro.com/library/xenia_edge/: follows the xenia-edge
  // fork, BSD, no BIOS/firmware needed; marked experimental upstream - standalone Xenia stays as a
  // documented fallback code path). The core has no dotted-filename quirk (that was standalone Xenia's).
  { id: 'xbox360', biosClass: 'none', emulator: 'retroarch', core: 'xenia_edge_libretro.dll', exts: ['iso', 'xex', 'zar'], optional: true,
    color: '#107c10', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'] },
  // GameCube + Wii run the Dolphin libretro core (the .so build is pinned in data/core-pins-linux.json).
  // No BIOS: the core needs Dolphin's open-source Sys data folder (shaders, fonts, game DB, GPL data,
  // NOT a BIOS). It is downloaded on first use and checksum-verified, never bundled in the package.
  { id: 'gamecube', biosClass: 'none', emulator: 'retroarch', core: 'dolphin_libretro.dll', exts: ['gcm', 'iso', 'gcz', 'ciso', 'rvz', 'dol', 'elf'], optional: true,
    color: '#6d5bd0', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'] },
  { id: 'wii', biosClass: 'none', emulator: 'retroarch', core: 'dolphin_libretro.dll', exts: ['iso', 'wbfs', 'rvz', 'gcz', 'ciso', 'wad', 'dol'], optional: true,
    color: '#38bdf8', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'] },
  // Sega Saturn runs the Yabause core with its built-in HLE BIOS forced on, so no saturn_bios.bin is needed
  // (same choice as the Windows edition; upstream warns HLE can fail on some commercial games).
  { id: 'saturn', biosClass: 'none', emulator: 'retroarch', core: 'yabause_libretro.dll', exts: ['cue', 'chd', 'iso', 'ccd', 'mds', 'bin'], optional: true,
    color: '#0ea5e9', args: ['-L', '{core}', '{rom}', '{fullscreen}'], fullscreenArg: ['-f'] },
];
const EMULATORS = [
  { id: 'retroarch', name: 'RetroArch', candidates: ['RetroArch-Win64\\retroarch.exe', 'RetroArch\\retroarch.exe', 'Emulators\\RetroArch\\retroarch.exe', 'Emulators/RetroArch/retroarch', 'RetroArch/retroarch', 'Emulators/RetroArch/AppRun', 'RetroArch/AppRun'] },
  { id: 'duckstation', name: 'DuckStation', candidates: ['DuckStation\\duckstation-qt-x64-ReleaseLTCG.exe', 'Emulators\\DuckStation\\duckstation-qt-x64-ReleaseLTCG.exe', 'duckstation\\duckstation-qt-x64-ReleaseLTCG.exe'], verified: false },
  { id: 'pcsx2', name: 'PCSX2', candidates: ['PCSX2\\pcsx2-qt.exe', 'Emulators\\PCSX2\\pcsx2-qt.exe', 'pcsx2\\pcsx2-qt.exe'], verified: false },
  // Play! (purei.org): PS2 with a built-in HLE BIOS - the optional no-BIOS mode for ps2 (see main/emulators.js PS2_PLAY).
  { id: 'play', name: 'Play!', candidates: ['Play!\\Play-x86-64.exe', 'Emulators\\Play!\\Play-x86-64.exe', 'play\\Play-x86-64.exe'], verified: false },
  { id: 'rpcs3', name: 'RPCS3', candidates: ['RPCS3\\rpcs3.exe', 'Emulators\\RPCS3\\rpcs3.exe', 'rpcs3\\rpcs3.exe'], verified: false },
  { id: 'ppsspp', name: 'PPSSPP', candidates: ['PPSSPP\\PPSSPPWindows64.exe', 'Emulators\\PPSSPP\\PPSSPPWindows64.exe', 'ppsspp\\PPSSPPWindows64.exe'] },
  { id: 'eden', name: 'Eden', candidates: ['Eden\\eden.exe', 'Emulators\\Eden\\eden.exe', 'eden\\eden.exe', 'Emulators/Eden/eden', 'Eden/eden', 'eden/eden'], verified: false },
  { id: 'melonds', name: 'melonDS', candidates: ['melonDS\\melonDS.exe', 'Emulators\\melonDS\\melonDS.exe', 'melonds\\melonDS.exe'], verified: false },
  // DeSmuME's official 0.9.13 Windows zip names the exe DeSmuME_0.9.13_x64.exe; nightlies use desmume.exe.
  { id: 'desmume', name: 'DeSmuME', candidates: ['DeSmuME\\DeSmuME_0.9.13_x64.exe', 'DeSmuME\\DeSmuME.exe', 'DeSmuME\\desmume.exe', 'Emulators\\DeSmuME\\DeSmuME_0.9.13_x64.exe', 'Emulators\\DeSmuME\\desmume.exe', 'desmume\\desmume.exe'], verified: false },
  { id: 'azahar', name: 'Azahar', candidates: ['Azahar\\azahar.exe', 'Emulators\\Azahar\\azahar.exe', 'azahar\\azahar.exe'], verified: false },
  { id: 'flycast', name: 'Flycast', candidates: ['Flycast\\flycast.exe', 'Emulators\\Flycast\\flycast.exe', 'flycast\\flycast.exe'], verified: false },
  { id: 'mgba', name: 'mGBA', candidates: ['mGBA\\mGBA.exe', 'Emulators\\mGBA\\mGBA.exe', 'mgba\\mGBA.exe'], verified: false },
  { id: 'stella', name: 'Stella', candidates: ['Stella\\stella.exe', 'Emulators\\Stella\\stella.exe', 'stella\\stella.exe'], verified: false },
  { id: 'xenia', name: 'Xenia', candidates: ['Xenia\\xenia.exe', 'Emulators\\Xenia\\xenia.exe', 'xenia\\xenia.exe'], verified: false },
];
if (typeof module !== 'undefined') module.exports = { SYSTEMS, EMULATORS };
