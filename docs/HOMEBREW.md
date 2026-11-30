# Legal homebrew and test set / مجموعة الهومبرو القانونية

ملخص بالعربي: دي ألعاب مجانية وقانونية 100% (هومبرو بتراخيص مفتوحة)، كل لينك اتأكدنا منه ومن رخصته ومن بصمة الملف (SHA256) يوم 26 نوفمبر 2026. السكريبت `scripts/fetch-homebrew.mjs` بينزّلها ويفحص البصمة قبل ما يحطها. مفيش ولا ملف محمي بحقوق نشر: لا بيوس رسمي، لا رومات تجارية، لا أغلفة.

Everything below is legally redistributable (open-source licenses that permit redistribution) and was verified on 2026-11-26: URL resolves, hash matches, license confirmed in the project repository. The installer is `scripts/fetch-homebrew.mjs`; it refuses any file whose sha256 does not match the pinned value in `src/data/platforms.json`.

| Platform | Title | Author | License | Installs to | Size |
|---|---|---|---|---|---|
| PS2 | SuperTux (PS2 port) v0.1.1a | headshot2017 / SuperTux team | GPL-3.0 | `Roms/ps2/SuperTux/` (boot `supertux.elf`) | ~9 MB |
| Switch | 2048 v1.0.0 | Bernardo Giordano | MIT | `Roms/switch/2048.nro` | 1.3 MB |
| Sega (Genesis/MD) | Star Frag 3D v0.1.0 | Haroldo de Oliveira Pinheiro | MIT | `Roms/sega/star_frag_3d_md.v0.1.0.bin` | ~0.9 MB |
| Sega (Master System) | Sub Rescue v0.3 | Haroldo de Oliveira Pinheiro | MIT | `Roms/sega/sub_rescue-0.3.sms` | 10 KB |
| Atari 2600 | 2048 (Atari 2600) | chesterbr | MIT | `Roms/atari/2048-2600.bin` | 2 KB |
| PSP | Alex the Allegator 4 R2 | MK2k / Free Lunch Design | GPL-2.0 | `Roms/psp/Alex4/` (open the folder in PPSSPP) | 1.2 MB |
| PS1 | OpenBIOS (BIOS replacement) | PCSX-Redux authors | MIT | `BIOS/ps1/openbios.bin` | 512 KB |

Sources (each verified, hashes pinned in the manifest):

- SuperTux PS2: https://github.com/headshot2017/supertux-ps2/releases/tag/v0.1.1a (license: https://github.com/SuperTux/supertux/blob/master/LICENSE.txt)
- 2048 Switch: https://github.com/BernardoGiordano/2048/releases/tag/1.0.0 (MIT in repo LICENSE)
- Star Frag 3D: https://github.com/haroldo-ok/star-frag-3d-md/releases/tag/v0.1.0 (MIT in repo LICENSE)
- Sub Rescue: https://github.com/haroldo-ok/sub-rescue/releases/tag/v0.3 (MIT in repo LICENSE)
- 2048-2600: https://github.com/chesterbr/2048-2600 (MIT in repo LICENSE)
- Alex the Allegator 4 PSP: entry in the official pspdev homebrew database (https://pspdev.github.io/homebrew/, the same database PPSSPP's homebrew store reads); the sha256 in our manifest matches the database entry. Original game GPL-2.0 (https://sourceforge.net/projects/allegator/).
- OpenBIOS: project page https://pcsx-redux.consoledev.net/openbios/, MIT license https://github.com/pcsx-redux/nugget/blob/main/LICENSE. Binary mirrored at the URL in the manifest; sha1 matches the fingerprint published for it (389df7981873d9e6e46c84c20cd43af0e4226cf8).

## Notes and limits

- PS2 homebrew with easy legal downloads is rare; SuperTux is a full game and a solid real-world test for PCSX2. Boot its ELF with PCSX2's "Run ELF", or let the launcher treat `supertux.elf` as a PS2 game (`.elf` is in the PS2 extension list).
- The Switch test is a `.nro` on purpose: it runs with no console keys, so the Switch screen works out of the box.
- PS1 has no prebuilt homebrew in the set because the clean open options (PSn00bSDK samples) are source-only. OpenBIOS still lets the PS1 screen boot and be tested.
- Collections that host homebrew ROMs with "distribution allowed on this site only" terms (for example retrobrews) were deliberately excluded: their permission does not extend to our installer.
- RetroAchievements/itch/forum mirrors without an explicit license file were excluded for the same reason.
- Re-verify hashes when bumping any version; `tests/platforms-data.test.mjs` checks the manifest shape, not the live URLs.
