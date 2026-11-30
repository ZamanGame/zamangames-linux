// Copies only what the running app needs into <out>/resources/app (allowlist, not a delete list), so dev files
// (qa, screenshots, build scripts, tests, node_modules, .gitignore) can never reach a release.
// Usage: node scripts/stage-release-app.js <out-dir>
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..'); const out = path.resolve(process.argv[2] || '');
if (!process.argv[2]) { console.error('usage: stage-release-app.js <out-dir>'); process.exit(1); }
const ALLOW = ['main', 'src', 'data', 'main.js', 'preload.js', 'package.json', 'LICENSE', 'COPYRIGHT.md', 'THIRD-PARTY-NOTICES.md', 'README.ar.md',
  'third-party/sdl-gamecontrollerdb', 'third-party/retrobios', 'third-party/playnite', 'build/edition.json', 'build/icon.png', 'build/icon.ico'];
fs.rmSync(out, { recursive: true, force: true });
for (const rel of ALLOW) {
  const from = path.join(root, rel); if (!fs.existsSync(from)) continue;
  const to = path.join(out, rel); fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true });
}
console.log('staged', out);
