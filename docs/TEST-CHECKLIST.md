# Test checklist (v1.4.1, real machines)

Short hands-on check that the auto-setup actually lands. Five steps per machine, exact
games, and the number or behavior to expect. Anything that fails here goes back as a bug
report with the game name and what happened instead.

## Laptop (i5 11th gen, 16 GB, Iris Xe - tier: mid)

1. **Fresh install opens profiled.** Install 1.4.1, open the app. The one-time
   hardware-profile note appears. Expected: it classifies the machine as mid (integrated
   GPU).
2. **Controller works with zero setup.** Connect a DualShock 4 (USB), launch any Nintendo
   DS game (melonDS). Expected: the pad plays immediately, no Input settings opened.
3. **Minecraft PS3 before/after Max FPS.** Launch Minecraft (BLUS31426) and note the FPS
   (was ~4). Open the game's detail dialog, switch Max FPS ON for this game, relaunch.
   Expected: roughly 15-25 FPS in lighter scenes; the first minutes stutter while shaders
   compile, then it settles. Still not full speed - that is the hardware, not a bug.
4. **Light systems at full speed.** Launch a GBA game (mGBA) and a PSP game (PPSSPP).
   Expected: full speed (60 FPS GBA, 30/60 PSP) with no manual settings.
5. **Doctor is green.** Open the "Things to do" page, press the Doctor fix button.
   Expected: everything already Done; nothing it claims to fix reappears after a rescan.

## Desktop (GTX 1080 Ti - tier: high)

1. **Profiled as high.** The hardware-profile note classifies the machine as high
   (discrete GPU).
2. **PS3 full speed.** Launch a lighter PS3 title. Expected: full speed (30 or 60 FPS,
   game-dependent). The global Max FPS switch in Settings removes frame caps; most
   playable titles were already full speed.
3. **PS2 upscaled and smooth.** Launch any PS2 game (PCSX2). Expected: balanced 3x
   internal resolution, sharp picture, full speed.
4. **RetroArch with a PlayStation pad.** Connect the DS4, launch any SNES or Genesis game.
   Expected: the pad works with no config (the sdl2 joypad driver was seeded).
5. **TV mode switches by itself.** Connect the PC to a TV and plug the pad in. Expected:
   Big Picture (TV) mode engages automatically; F11 exits.

## If something fails

Send: the game name, the step number, what you saw instead, and whether it is the laptop
or the desktop. That is enough to reproduce it.
