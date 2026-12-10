// INTEGRATOR owns this list. Each package adds one line, e.g. require('./backup'),
module.exports = [
  require('./doctor'), // B3
  require('./library'), // B2
  require('./sessions'), // B4
  require('./backup'), // B1
  require('./pack'), // legal content pack (read-only)
  require('./g2'), // pre-launch check
  require('./winreq'), // Windows prerequisites check (read-only)
  require('./homebrew-dl'), // opt-in free homebrew downloads + explicit MIT OpenBIOS install (SHA-256 checked)
  require('./emu-install'), // one-click official emulator install (SHA-256 checked, user click)
  require('./emu-restore'), // one-click repair of a missing bundled emulator (offline, from the app's own copy)
  require('./core-restore'), // one-click RetroArch core restore: shipped pinned zip first, official buildbot download fallback (SHA-256 checked)
  require('./core-update'), // automatic core updates from the official buildbot (daily throttle, progress events, one-click retry)
  require('./guides'), // read-only per-system dump guides (official docs)
  require('./bios'), // guided BIOS import from the user's own dump (name/size/official-hash match)
  require('./bios-center'), // BIOS center: one-folder scan for every system + per-system status board
  require('./ps3-fw'), // PS3 firmware detection (read-only)
  require('./games-tree'), // create the Games folder tree (empty folders, never overwrites)
  require('./readiness'), // per-game readiness line for the detail dialog (read-only)
  require('./saves-backup'), // helper G: automatic backup + restore of the user's own saves
  require('./logs'), // readable app log tools (open, copy, export, clean)
  require('./covers-auto'), // opt-in automatic covers (notice-gated, off by default)
  require('./convert'), // CHD conversion of the user's own disc images via pinned chdman
  require('./update-check'), // update notifier (read-only check)
  require('./catalog'), // library catalog + user-supplied URL downloads into console folders
  require('./update-download'), // one-click update: user click, SHA-256 verified, confirmed install
  require('./game-data'), // PS3: delete exactly one title's game data (never saves, never another title)
];
