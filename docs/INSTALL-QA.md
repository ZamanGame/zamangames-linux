# Emulator install QA

How one-click emulator installs, 7z handling and first run are tested, and what to check by hand before a release.

## Automated coverage

NOTE (2026-11-27, product decision): all Windows CI testing is stopped - no install
smoke, no emulator smoke, no release-verify. The only Windows run that remains is the
release build itself (release.yml, manual dispatch). The smoke scripts were removed and
live in git history. Unit tests (`npm test`) still run on every push on Ubuntu
(tests.yml). The rows marked "Windows CI (removed)" below are kept as a record of what
used to be covered automatically; they now need a manual check on a real PC before a
release if something in that area changed.

| Scenario | Where | Runs |
| --- | --- | --- |
| Install every catalog emulator for real (zip: PPSSPP, DuckStation, melonDS, Azahar, Flycast, Stella) | was `ci/emu-install-smoke.js` | Windows CI (removed) - manual check on a real PC |
| 7z path through Windows bsdtar (RPCS3, PCSX2, mGBA) | was `ci/emu-install-smoke.js` | Windows CI (removed) - manual check on a real PC |
| Pinned multi-part 7z (RetroArch: program + cores) with our own SHA-256 pins | was `ci/emu-install-smoke.js` | Windows CI (removed) - manual check on a real PC |
| Install base path with spaces and Arabic letters | unit tests use Arabic temp dirs | `npm test` |
| Reinstall over an existing install (update path) | was the Windows smoke | Windows CI (removed) - manual check on a real PC |
| Corrupt download (SHA-256 mismatch) is refused, never retried, nothing installed | `tests/emu-install.test.js` | `npm test` |
| Partial download (connection closed early) detected as `incomplete`, retried up to 3 times, good retry installs | `tests/emu-install.test.js` | `npm test` |
| Hash mismatch message: error code `sha_mismatch`, mapped to Arabic/English strings in `src/ui/needs.js` | unit test + renderer map | `npm test` |
| Low disk space: preflight stops the install with `no_space` before any byte downloads | `tests/emu-install.test.js` | `npm test` |
| Cancel mid-download: `zg:emu-cancel` aborts, error `cancelled`, no staging or temp files left | `tests/emu-install.test.js` | `npm test` |
| No internet: error `offline` after retries, nothing half-installed | `tests/emu-install.test.js`, `tests/firstrun.test.js` | `npm test` |
| First run: empty userData, no Games folders, no emulators, no network | `tests/firstrun.test.js` | `npm test` |
| Zip path traversal (`../`) refused | `tests/emu-install.test.js` (real extractor) | `npm test` |
| Pins still match the official hosts | `scripts/refresh-pins.js` | `pins.yml` weekly + on demand |

## Error codes the renderer shows

`no_hash`, `sha_mismatch`, `no_asset`, `no_exe`, `too_big`, `busy` (existing strings in `src/ui/needs.js`), plus `offline` (no internet), `incomplete` (truncated download), `no_space` (disk full), `cancelled` (user cancel), `no_unzip_tool` (no bsdtar for 7z). Unknown codes fall back to the generic failure string.

## Manual checklist on real Windows before a release

1. Fresh profile: delete `%APPDATA%\zamangames`, launch, confirm onboarding and empty library in Arabic.
2. Install melonDS and Flycast from the needs screen; launch each once.
3. Install RetroArch (7z path); confirm the core DLLs landed.
4. Pull the network cable mid-download: progress stops, error reads as a connection problem, retry succeeds after reconnecting.
5. Fill the disk (or use a nearly full drive): install refuses with the no-space message, nothing half-written.
6. Cancel a large download mid-way: UI returns to idle, `%TEMP%\zamanemu-*` files are gone.
7. Set the Windows user name to Arabic (`أحمد`) so userData contains Arabic, repeat step 2.
8. `node scripts/refresh-pins.js` on a connected machine: every pin prints `same`.

## Rules that keep this safe

- Downloads only from the host allowlist in `main/handlers/emu-install.js`, over HTTPS, each with a 400 MB cap.
- GitHub releases must publish a `sha256:` digest; pinned emulators use hashes we computed ourselves. Anything that does not match is deleted, never installed.
- No games, BIOS or firmware are ever downloaded by these flows; pins cover emulator programs only.
- Refresh pins with `node scripts/refresh-pins.js --write` and review the diff before committing.
