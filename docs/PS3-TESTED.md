# PS3 tested-titles record

One row per title that has actually booted in the app, newest first. This file is the
source for future `KNOWN_GAME_KEYS` entries in main/ps3-config.js: a deviation only
earns a code entry when it is verified here or cited to the RPCS3 wiki.

Status legend:
- **hardware-verified**: ran on the user's own PC through the app, with his report.
- **config-verified**: our suite proves the app writes the right settings; the game
  itself has not been played through the app yet.

| Title | Route | Status | Mode | Notes |
| --- | --- | --- | --- | --- |
| Minecraft: PlayStation 3 Edition | in-app, rpcs3 libretro core | hardware-verified (boots; smoothness report pending) | auto (his PC: high tier -> عالية) | First PS3 title booted in the app (2026-11-27, "Compiling PPU Modules" seen, then gameplay). Per-title wiki deviation applied: Frame limit Off for BLES01976/BLUS31426/NPEB01899/NPUB31419/NPJB00549 (wiki.rpcs3.net/index.php?title=Minecraft: menus are framerate-tied, Off lets it run above 60 FPS without speeding up). Played with a DualShock 4. 1.4.5 ladder + RPCN hint verification pending his test build run. |

## Pending his 1.4.5 test-build report

- Which mode auto-picked on the desktop (expected عالية) and whether each mode
  visibly changes performance.
- Per-game mode change on one title, then back to automatic.
- RPCN one-time hint appearance (only when `system/rpcs3/config/rpcn.yml` is absent).
- DualShock 4 / Xbox pad working with zero setup.
- FPS feel against game-native (no forced cap).
