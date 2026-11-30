# PS3 online: what the app does, what is proven, what is a dead end

Research record for the 1.4.5 online milestone. Sources cited per claim; the split
between config-verified (our suite, our box) and hardware-verified (his PC) is kept
on purpose.

## The route: RPCN

PSN for PS3 games is replaced by RPCN, RPCS3's own free server (`np.rpcs3.net`,
account credentials in `rpcn.yml` in the emulator's config folder,
[rpcn_config.h](https://github.com/RPCS3/rpcs3/blob/master/rpcs3/Emu/NP/rpcn_config.h)).
Upstream keeps expanding the RPCN-playable catalog
([gamingonlinux.com, 2024-09](https://www.gamingonlinux.com/2024/09/playstation-3-emulator-rpcs3-gets-expanded-online-play-support-for-multiple-classics/)).

The libretro core exposes the same switches as official core options
([docs.libretro.com/library/rpcs3](https://docs.libretro.com/library/rpcs3/), Network
section): `rpcs3_network_enabled` (OFF|ON), `rpcs3_psn_status` (OFF|Simulated|RPCN),
`rpcs3_show_rpcn_popups` (ON|OFF, left at default).

What the app ships (config-verified by suite):

- 1.4.4: `rpcs3_network_enabled = "ON"` + `rpcs3_psn_status = "RPCN"` auto-applied at
  launch while the keys are absent or at core default (main/emulators.js
  `ensurePs3CoreOptions`); his own menu changes always win.
- 1.4.5: one-time, snoozable Arabic hint when `system/rpcs3/config/rpcn.yml` is
  missing at PS3 launch (main/launcher.js `ps3OnlineHint`, src/ui/preflight.js).
  Standalone RPCS3 and the core share `system/rpcs3/config/`, so an account created
  once in standalone RPCS3 (RPCN > Account > Create Account) applies to the core
  too. The app never reads or writes the file's contents; account creation only
  exists in RPCS3's own Qt dialog, so this cannot be automated away.

## Dead ends (do not build)

- **RetroArch netplay**: the core's official feature table marks Netplay
  unsupported (docs.libretro.com/library/rpcs3, same page). Netplay needs
  deterministic savestate/rewind, which a PS3 core does not have. No setting fixes
  this; the RPCN route above is the only online path.
- **Community evidence for core online play**: no verified report (success or
  failure) of an actual online session through the libretro core was found in
  community sources (RPCS3 forums/wiki, libretro forums, GitHub issues; the RPCS3
  wiki/forums are Cloudflare-blocked from our build box, searched via web). The
  option set is official and matches standalone, but whether a given title connects
  through the core is unproven until tested on real hardware.

## What remains hardware-verified

An actual online session on his PC through the app (part of the 1.4.5 test
checklist). Until that report lands, "online works" is config-verified only and
release notes must say so.
