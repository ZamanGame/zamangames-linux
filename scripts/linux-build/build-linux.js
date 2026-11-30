// Builds the Linux edition of Zaman Games: an AppImage and a portable tar.gz.
// Runs on Linux as a normal user: no root, no FUSE, no electron-builder, no GitHub Actions.
// Assets come from scripts/linux-build/fetch-linux-assets.js (cached under .cache/linux).
//
//   node scripts/linux-build/build-linux.js [--version 1.0.22-linux.1] [--no-appimage] [--no-tar]
//
// Output: dist/ZamanGames-Linux-<version>-x86_64.AppImage, .tar.gz and -build.json.
// Nothing is published from here.
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const PKG = require(path.join(ROOT, 'package.json'));
const LOCK = require(path.join(ROOT, 'package-lock.json'));
const CACHE = path.join(ROOT, '.cache', 'linux');
const STAGE = path.join(CACHE, 'stage'); // never inside build/: that tree is copied into the app
const OUT = path.join(ROOT, 'dist');

const args = process.argv.slice(2);
const argOf = (name, dflt) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : dflt; };
const VERSION = argOf('--version', PKG.version + '-linux.1');
const ELECTRON_VERSION = argOf('--electron', (LOCK.packages['node_modules/electron'] || {}).version || '33.4.11');
const SKIP_APPIMAGE = args.includes('--no-appimage');
const SKIP_TAR = args.includes('--no-tar');

const log = (...a) => console.log(...a);
const sh = (cmd, argv, opts = {}) => cp.execFileSync(cmd, argv, { stdio: 'inherit', ...opts });
const need = (file, hint) => { if (!fs.existsSync(file)) throw new Error('missing ' + file + (hint ? ' - ' + hint : '')); };
const mb = (bytes) => Math.round(bytes / 1e6) + ' MB';
function du(dir) {
  let total = 0;
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else if (e.isFile()) total += fs.statSync(p).size;
    }
  })(dir);
  return total;
}

// ---------------------------------------------------------------- app tree
// Same file set as the Windows build (package.json build.files), minus the Windows-only packs:
// data/cores holds .dll zips (the Linux edition ships data/cores-linux) and build/linux is this
// script's own staging area.
const APP_ENTRIES = ['LICENSE', 'THIRD-PARTY-NOTICES.md', 'COPYRIGHT.md', 'README.ar.md', 'main.js', 'preload.js', 'build', 'data', 'main', 'src', 'third-party'];

function copyApp(dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of APP_ENTRIES) {
    const from = path.join(ROOT, entry);
    if (!fs.existsSync(from)) continue;
    fs.cpSync(from, path.join(dest, entry), {
      recursive: true,
      filter: (src) => {
        const rel = path.relative(ROOT, src).split(path.sep).join('/');
        if (!rel) return true;
        if (rel === 'build/linux' || rel.startsWith('build/linux/')) return false;
        if (rel === 'build/full-emulators' || rel.startsWith('build/full-emulators/')) return false;
        if (rel === 'build/bundled-ra' || rel.startsWith('build/bundled-ra/')) return false;
        if (rel === 'data/cores' || rel.startsWith('data/cores/')) return false;
        return true;
      },
    });
  }
  // The packaged app advertises the Linux build label (app.getVersion() reads this file).
  const appPkg = {
    name: PKG.name, productName: PKG.productName, version: VERSION, description: PKG.description,
    main: PKG.main, author: PKG.author, license: PKG.license,
  };
  fs.writeFileSync(path.join(dest, 'package.json'), JSON.stringify(appPkg, null, 2) + '\n');
}

// ---------------------------------------------------------------- emulators
function electronDist() {
  const zip = path.join(CACHE, `electron-v${ELECTRON_VERSION}-linux-x64.zip`);
  const dir = path.join(STAGE, 'electron');
  if (fs.existsSync(path.join(dir, 'electron'))) return dir;
  need(zip, 'run node scripts/linux-build/fetch-linux-assets.js --electron first');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  sh('unzip', ['-q', '-o', zip, '-d', dir]);
  need(path.join(dir, 'electron'), 'electron archive did not unpack');
  return dir;
}

function retroArchTree() {
  const sevenZip = path.join(CACHE, 'RetroArch.7z');
  need(sevenZip, 'run node scripts/linux-build/fetch-linux-assets.js first');
  const dir = path.join(STAGE, 'retroarch');
  const appImage = path.join(dir, 'RetroArch-Linux-x86_64', 'RetroArch-Linux-x86_64.AppImage');
  const squash = path.join(dir, 'squashfs-root');
  if (fs.existsSync(path.join(squash, 'usr', 'bin', 'retroarch'))) return squash;
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  sh('7z', ['x', '-y', '-o' + dir, sevenZip], { stdio: 'ignore' });
  need(appImage, 'RetroArch.7z did not contain the Linux AppImage');
  fs.chmodSync(appImage, 0o755);
  // AppImage extraction needs no FUSE: it is just a squashfs unpack.
  cp.execFileSync(appImage, ['--appimage-extract'], { cwd: dir, stdio: 'ignore' });
  need(path.join(squash, 'usr', 'bin', 'retroarch'), 'RetroArch AppImage did not extract');
  return squash;
}

// Bundled emulator folder: the upstream RetroArch tree untouched (usr/bin + usr/lib), so its own
// rpath keeps working. bundled-emulators.json points at it; on a read-only install (AppImage) the
// app mirrors it once into the user data folder, exactly like a Windows Program Files install.
function stageEmulators(dest) {
  const ra = retroArchTree();
  const target = path.join(dest, 'RetroArch');
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(path.join(target, 'usr'), { recursive: true });
  for (const part of ['bin', 'lib']) fs.cpSync(path.join(ra, 'usr', part), path.join(target, 'usr', part), { recursive: true });
  // RetroArch is GPL-3.0: its license text travels with the binary.
  for (const doc of ['usr/share/doc/retroarch', 'usr/share/licenses']) {
    const src = path.join(ra, doc);
    if (fs.existsSync(src)) { try { fs.cpSync(src, path.join(target, 'doc', path.basename(doc)), { recursive: true }); } catch { /* license copy is best effort */ } }
  }
  const exe = path.join(target, 'usr', 'bin', 'retroarch');
  need(exe, 'bundled RetroArch binary missing');
  fs.chmodSync(exe, 0o755);
  const out = cp.execFileSync(exe, ['--version'], { encoding: 'utf8' });
  if (!/RetroArch/.test(out)) throw new Error('bundled RetroArch did not report its version: ' + out.slice(0, 120));
  fs.writeFileSync(path.join(dest, 'bundled-emulators.json'), JSON.stringify({
    edition: 'full',
    emulators: [{ id: 'retroarch', path: 'RetroArch/usr/bin/retroarch' }],
  }, null, 2) + '\n');
  log('  bundled RetroArch', out.split('\n')[1] || '', '->', mb(du(target)));
  return { exe, version: (out.match(/Version:\s*(\S+)/) || [])[1] || '' };
}

// ---------------------------------------------------------------- appimage
const DESKTOP = `[Desktop Entry]
Type=Application
Name=ألعاب زمان
Name[en]=Zaman Games
Comment=مشغل ألعاب زمان — Zaman Games launcher
Exec=zamangames %U
Icon=zamangames
Terminal=false
Categories=Game;Emulator;
StartupWMClass=zamangames
`;

const APPRUN = `#!/bin/sh
# Zaman Games (Linux edition) launcher.
HERE="$(dirname "$(readlink -f "$0")")"
BIN="$HERE/usr/bin/zamangames"
# Chromium's setuid sandbox cannot keep its root-owned bit inside an AppImage. Where the kernel
# allows unprivileged user namespaces the normal sandbox is used; where it does not, run without it.
if [ "$(cat /proc/sys/kernel/unprivileged_userns_clone 2>/dev/null || echo 1)" = "0" ]; then
  exec "$BIN" --no-sandbox "$@"
fi
exec "$BIN" "$@"
`;

const README_LINUX = `ألعاب زمان — إصدار لينكس (نسخة تجريبية)

1. AppImage: chmod +x ZamanGames-Linux-*.AppImage ثم شغّله. لو النظام رفض التشغيل لأنه
   محتاج FUSE: شغّله بـ ./ZamanGames-Linux-*.AppImage --appimage-extract-and-run
2. tar.gz: فك الضغط ثم شغّل ./ZamanGames/zamangames — كل بياناتك في فولدر Data جوّه نفس الفولدر.
3. المحاكيات: RetroArch ومعه كورات لينكس (.so) لكل الأنظمة. أول مرة تشغّل نظام، الكور بيتفك
   تلقائيًا في مجلد بيانات المستخدم.
4. مفيش أي ملفات BIOS أو فيرم-وير أو مفاتيح أو ألعاب داخل البرنامج — بتجيبها انت بنفسك.
   PS3 محتاج فيرم-وير رسمي من سوني تجيبه انت.
5. كل الأنظمة عليها علامة "تجريبي": النسخة دي لسه متجربتش على لينكس حقيقي غير بشكل محدود.

Zaman Games — Linux edition (test build)

1. AppImage: chmod +x ZamanGames-Linux-*.AppImage then run it. If the system has no FUSE, run
   ./ZamanGames-Linux-*.AppImage --appimage-extract-and-run
2. tar.gz: unpack and run ./ZamanGames/zamangames. All app data stays in the Data folder next to it.
3. Emulators: RetroArch plus Linux .so cores for every system. A system's core is unpacked into the
   user data folder the first time it is launched.
4. No BIOS, firmware, keys or games are bundled or downloaded by the app: you supply your own.
   PS3 needs Sony's official firmware, imported by you.
5. Every system carries the "تجريبي" (experimental) badge: this build has not been played on a real
   Linux desktop yet.
`;

function buildAppDir() {
  const appDir = path.join(STAGE, 'AppDir');
  fs.rmSync(appDir, { recursive: true, force: true });
  const binDir = path.join(appDir, 'usr', 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  fs.cpSync(electronDist(), binDir, { recursive: true });
  fs.renameSync(path.join(binDir, 'electron'), path.join(binDir, 'zamangames'));
  fs.rmSync(path.join(binDir, 'resources', 'default_app.asar'), { force: true });
  const res = path.join(binDir, 'resources');
  copyApp(path.join(res, 'app'));
  const emu = stageEmulators(path.join(res, 'Emulators'));

  const icon = path.join(ROOT, 'build', 'icon.png');
  const iconDir = path.join(appDir, 'usr', 'share', 'icons', 'hicolor', '512x512', 'apps');
  fs.mkdirSync(iconDir, { recursive: true });
  sh('convert', [icon, '-resize', '512x512', '-strip', path.join(iconDir, 'zamangames.png')]);
  fs.copyFileSync(path.join(iconDir, 'zamangames.png'), path.join(appDir, 'zamangames.png'));
  const deskDir = path.join(appDir, 'usr', 'share', 'applications');
  fs.mkdirSync(deskDir, { recursive: true });
  fs.writeFileSync(path.join(deskDir, 'zamangames.desktop'), DESKTOP);
  fs.copyFileSync(path.join(deskDir, 'zamangames.desktop'), path.join(appDir, 'zamangames.desktop'));
  fs.writeFileSync(path.join(appDir, 'AppRun'), APPRUN);
  fs.chmodSync(path.join(appDir, 'AppRun'), 0o755);
  fs.writeFileSync(path.join(res, 'app', 'README-linux.txt'), README_LINUX);
  return { appDir, emu };
}

function appImageTool() {
  const dir = path.join(CACHE, 'appimagetool');
  const tool = path.join(dir, 'squashfs-root', 'AppRun');
  if (fs.existsSync(tool)) return tool;
  const img = path.join(CACHE, 'appimagetool.AppImage');
  need(img, 'run node scripts/linux-build/fetch-linux-assets.js first (it fetches appimagetool)');
  fs.chmodSync(img, 0o755);
  fs.mkdirSync(dir, { recursive: true });
  cp.execFileSync(img, ['--appimage-extract'], { cwd: dir, stdio: 'ignore' });
  need(tool, 'appimagetool did not extract');
  return tool;
}

function buildTar(emu) {
  const tarRoot = path.join(STAGE, 'tar');
  fs.rmSync(tarRoot, { recursive: true, force: true });
  const appDir = path.join(tarRoot, 'ZamanGames');
  fs.mkdirSync(appDir, { recursive: true });
  fs.cpSync(electronDist(), appDir, { recursive: true });
  fs.renameSync(path.join(appDir, 'electron'), path.join(appDir, 'zamangames'));
  fs.rmSync(path.join(appDir, 'resources', 'default_app.asar'), { force: true });
  const res = path.join(appDir, 'resources');
  copyApp(path.join(res, 'app'));
  stageEmulators(path.join(res, 'Emulators'));
  fs.writeFileSync(path.join(appDir, 'README-linux.txt'), README_LINUX);
  fs.writeFileSync(path.join(appDir, 'zamangames.desktop'), DESKTOP);
  const out = path.join(OUT, `ZamanGames-Linux-${VERSION}-x86_64.tar.gz`);
  sh('tar', ['-czf', out, '-C', tarRoot, 'ZamanGames']);
  log('  tar.gz', path.basename(out), mb(fs.statSync(out).size));
  return out;
}

function buildAppImage(appDir) {
  const tool = appImageTool();
  const out = path.join(OUT, `ZamanGames-Linux-${VERSION}-x86_64.AppImage`);
  sh(tool, ['--no-appstream', appDir, out], { env: { ...process.env, ARCH: 'x86_64' } });
  fs.chmodSync(out, 0o755);
  log('  AppImage', path.basename(out), mb(fs.statSync(out).size));
  return out;
}

// ---------------------------------------------------------------- main
function main() {
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(STAGE, { recursive: true });
  log('Zaman Games — Linux edition', VERSION, '(Electron', ELECTRON_VERSION + ')');
  const { appDir, emu } = buildAppDir();
  log('  app tree', mb(du(path.join(appDir, 'usr', 'bin'))));
  const made = [];
  if (!SKIP_APPIMAGE) made.push(buildAppImage(appDir));
  if (!SKIP_TAR) made.push(buildTar(emu));
  const cores = Object.keys(require(path.join(ROOT, 'data', 'core-pins-linux.json')).cores);
  fs.writeFileSync(path.join(OUT, `ZamanGames-Linux-${VERSION}-build.json`), JSON.stringify({
    version: VERSION, builtAt: new Date().toISOString(), electron: ELECTRON_VERSION,
    retroarch: emu.version, cores,
    artifacts: fs.readdirSync(OUT).filter((n) => n.startsWith('ZamanGames-Linux-' + VERSION) && !n.endsWith('-build.json'))
      .map((n) => ({ name: n, bytes: fs.statSync(path.join(OUT, n)).size })),
  }, null, 2) + '\n');
  log('done:', made.map((f) => path.relative(ROOT, f)).join(', '));
}

try { main(); } catch (e) { console.error('build failed:', e.message || e); process.exit(1); }
