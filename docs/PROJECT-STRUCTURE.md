# ZamanGames folder structure / هيكل الفولدرات

ملخص بالعربي: كل بيانات الألعاب بتتخزن في فولدر واحد اسمه `ZamanGames` (جوّه userData بتاع التطبيق أو فولدر محمول). تحته تلات فولدرات رئيسية: `Roms` للألعاب، `BIOS` لملفات النظام، `Covers` للأغلفة. وكل منصة ليها فولدر فرعي في التلاتة.

All game data lives in one root folder named `ZamanGames`. The app creates it inside Electron `userData` by default (see `defaultDataRoot` in `src/lib/emulatorPack.cjs`); a portable build can point it anywhere. Under the root there are exactly three top folders, and each platform gets its own subfolder in each of them:

```
ZamanGames/
├── Roms/                  # games only, one subfolder per platform
│   ├── ps2/               # .iso .bin .cue .chd .gz .elf
│   ├── switch/            # .nro .nsp .xci .nca
│   ├── sega/              # .bin .gen .md .smd .sms .gg .32x .chd .cue
│   ├── atari/             # .a26 .bin
│   ├── ps1/               # .chd .pbp .cue .bin .iso .img .mdf
│   └── psp/               # .iso .cso .pbp .elf
├── BIOS/                  # system files, only for platforms that need them
│   ├── ps2/               # scph*****.bin dumped from your own PS2
│   ├── switch/
│   │   ├── keys/          # prod.keys dumped from your own console
│   │   └── firmware/      # firmware dumped from your own console
│   ├── sega/              # kept for completeness, normally empty
│   ├── atari/             # kept for completeness, normally empty
│   ├── ps1/               # scph****.bin from your own PS1, or openbios.bin
│   └── psp/               # normally empty
└── Covers/                # local artwork only, one subfolder per platform
    ├── ps2/
    ├── switch/
    ├── sega/
    ├── atari/
    ├── ps1/
    └── psp/
```

Rules:

- `Roms/<platform>/` holds only game files the user legally owns: own dumps, homebrew, open test files. The launcher scans by the extension list in `src/data/platforms.json` (`romExtensions`).
- `BIOS/<platform>/` holds only files the user dumped from their own console, plus the one open exception: `BIOS/ps1/openbios.bin` (MIT licensed OpenBIOS, see docs/BIOS.md).
- `Covers/<platform>/` holds only local artwork the user put there (own scans, own photos, free art). The app never downloads cover art automatically; missing covers fall back to the bundled placeholder SVG (see docs/COVERS.md).
- The tree is created by `ensureFolderTree(rootDir)` (from the app on first run).
- Multi-disc PS1/PS2 games can live in their own subfolder inside the platform folder (for example `Roms/ps1/MyGame/disc1.chd`); scanning is recursive.
