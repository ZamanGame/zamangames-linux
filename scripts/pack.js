// Packages a Windows x64 build folder named after the brand: dist/<exeName>-win32-x64
const packager = require('@electron/packager');
const path = require('path');
const B = require('../src/brand');
(async () => {
  const opts = {
    dir: path.join(__dirname, '..'), name: B.exeName, platform: 'win32', arch: 'x64', out: path.join(__dirname, '..', 'dist'),
    overwrite: true, prune: true, appCopyright: B.copyright, ignore: [/^\/dist/, /^\/\.cache/, /^\/build\/full-emulators/  /* the discontinued Full-edition emulators stay out of the single Portable edition */ , /^\/build\/bundled-ra/  /* staged RetroArch is copied to resources/Emulators below, not into the app bundle */ , /^\/scripts/, /^\/docs/, /^\/tests/, /^\/installer/, /^\/ci/, /^\/ci-out/, /^\/bundle/, /^\/\.github/]  /* COPYRIGHT.md stays inside the app folder */,
  };
  if (process.platform === 'win32') { // version info needs rcedit, which runs on Windows
    opts.icon = path.join(__dirname, '..', 'build', 'icon.ico');
    opts.win32metadata = { CompanyName: B.company.en, FileDescription: B.name.en, ProductName: B.name.en, LegalCopyright: B.copyright };
  }
  const outDirs = await packager(opts);
  if (process.platform !== 'win32') {
    // rcedit is Windows-only, so the packager left Electron's default icon in the exe.
    // resedit is pure JS: stamp the brand icon here on the Linux build box instead.
    const { embedIcon } = require('./embed-icon');
    for (const dir of outDirs) {
      const r = await embedIcon(path.join(dir, B.exeName + '.exe'), path.join(__dirname, '..', 'build', 'icon.ico'));
      console.log('exe icon embedded:', JSON.stringify(r));
    }
  }
  // v1.0.4: ship the trimmed official RetroArch (staged by scripts/fetch-bundled-retroarch.js, or the
  // owner's own package dropped at the same path) as a bundled emulator outside resources/app, so the
  // first run needs no 200MB download. Skipped silently when the stage is absent (dev/lite builds).
  const fs = require('fs');
  const stage = path.join(__dirname, '..', 'build', 'bundled-ra', 'RetroArch');
  if (fs.existsSync(path.join(stage, 'retroarch.exe'))) {
    for (const dir of outDirs) {
      const emuRoot = path.join(dir, 'resources', 'Emulators');
      fs.rmSync(path.join(emuRoot, 'RetroArch'), { recursive: true, force: true });
      fs.mkdirSync(emuRoot, { recursive: true });
      fs.cpSync(stage, path.join(emuRoot, 'RetroArch'), { recursive: true });
      fs.writeFileSync(path.join(emuRoot, 'bundled-emulators.json'), JSON.stringify({
        edition: 'standard',
        emulators: [{ id: 'retroarch', path: 'RetroArch/retroarch.exe' }],
      }, null, 2));
      console.log('bundled RetroArch ->', path.join(emuRoot, 'RetroArch'));
    }
  } else {
    console.log('no build/bundled-ra stage found - packing WITHOUT a bundled RetroArch (download-on-first-run fallback stays)');
  }
  console.log('built', outDirs);
})();
