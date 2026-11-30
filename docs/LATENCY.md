# Latency (زمن الاستجابة)

The user's standing requirement: no perceptible delay in gameplay or in controller input.
This file lists what the app does about it and what is bound by hardware. Every seeded key
was verified against upstream source; citations live in `main/latency-apply.js`.

## What the app itself does

- The shell window minimizes when a game starts (`minimizeOnLaunch`, default on). A
  minimized Electron window stops painting and requestAnimationFrame, so the gamepad poll
  loop, animations and covers cost the game zero CPU/GPU.
- On Windows the emulator process is raised to High priority right after launch
  (best effort, same-user process, no admin).
- The app never injects an overlay or hook into the emulator; it only passes CLI
  arguments and writes config files, so it adds no input lag of its own.

## Seeded keys (add-only, one-time .zgbak backup, never overwrites)

| Emulator | Key | Effect | When |
| --- | --- | --- | --- |
| RetroArch | `video_max_swapchain_images = 2` | Presents a frame sooner (Windows default is 3) | always |
| RetroArch | `video_frame_delay_auto = true` | Starts the core as late as possible after vsync | strong PC (discrete GPU) |
| PPSSPP | `LowLatencyPresent = True` | Present mode FIFO to Mailbox with vsync on | always |
| PCSX2 | `OutputLatencyMinimal = true` | Smallest audio buffer the device allows | strong PC only |

## Already low-latency by default (verified, nothing seeded)

- RetroArch: `video_hard_sync = false`, `input_poll_type_behavior = 2` (late poll).
- PPSSPP: `IOTimingMethod = Fast`, `FrameSkip = 0`.
- RPCS3: 34 ms audio buffer, vsync off.
- PCSX2: vsync off, mailbox presentation allowed, audio output latency 20 ms.
- DuckStation: vsync off, mailbox presentation allowed.

## Left opt-in on purpose

- RetroArch run-ahead: removes one or more frames of input lag but doubles CPU load and
  can break savestates or sound on some cores. It stays a user choice.
- Lower RetroArch `audio_latency` than 64 ms: crackles on weak hardware.

## Hardware-bound (honest notes)

- A Bluetooth gamepad adds roughly 5-15 ms over USB; competitive players should wire the
  pad (the controller guide says this).
- Actual frame rates depend on the PC. The app picks per-tier graphics profiles from the
  detected GPU; it cannot make a weak laptop match a desktop.
