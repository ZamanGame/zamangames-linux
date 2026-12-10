// Publish a built Linux version to ZamanGame/zamangames-releases.
//
// Naming rules live here, not in anyone's head:
//   version "1.0.26-linux.18"  ->  tag  "v1.0.26-linux.18"
//                              ->  title "ZamanGames Linux 1.0.26-linux.18"  (ASCII only)
//   every release is a prerelease, target_commitish is main.
//
// Usage:
//   GITHUB_TOKEN=... node scripts/linux-build/publish-release.js \
//     --version 1.0.26-linux.18 --notes-file /tmp/notes.md [--dry-run]
//
// The script uploads the AppImage + tar.gz from dist/ with their .sha256
// sidecars (generated when missing), then patches the release body with the
// hashes and the VirusTotal permalinks. VirusTotal counts are added later,
// once the scans finish.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REPO = 'ZamanGame/zamangames-releases';
const VERSION_RE = /^\d+\.\d+\.\d+-linux\.\d+$/;

function tagFor(version) {
  if (!VERSION_RE.test(String(version || ''))) throw new Error(`bad linux version: ${version} (want 1.0.26-linux.N)`);
  return 'v' + version;
}

function titleFor(version) {
  const t = 'ZamanGames Linux ' + version;
  if (!/^[\x20-\x7e]+$/.test(t)) throw new Error('release title must be ASCII only: ' + t);
  return t;
}

function assetNames(version) {
  const base = `ZamanGames-Linux-${version}-x86_64`;
  return {
    appImage: base + '.AppImage',
    tarball: base + '.tar.gz',
    sidecar: (f) => f + '.sha256',
  };
}

function hashLine(file) {
  const h = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  return `${h}  ${path.basename(file)}`;
}

async function api(tok, method, url, body) {
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `token ${tok}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${await res.text()}`);
  return res.json();
}

async function upload(tok, url, file) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `token ${tok}`, 'Content-Type': 'application/octet-stream' },
    body: fs.readFileSync(file),
  });
  if (!res.ok) throw new Error(`upload ${path.basename(file)} -> ${res.status} ${await res.text()}`);
  return res.json();
}

async function main(argv) {
  const arg = (name) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : ''; };
  const version = arg('version');
  const notesFile = arg('notes-file');
  const dryRun = argv.includes('--dry-run');
  const tok = process.env.GITHUB_TOKEN || '';

  const tag = tagFor(version);
  const title = titleFor(version);
  const names = assetNames(version);
  const dist = path.resolve(__dirname, '../../dist');
  const files = [names.appImage, names.tarball].map((f) => path.join(dist, f));

  if (dryRun) {
    console.log(JSON.stringify({ tag, title, prerelease: true, target_commitish: 'main', files }, null, 2));
    return;
  }
  if (!tok) throw new Error('GITHUB_TOKEN is required');
  for (const f of files) {
    if (!fs.existsSync(f)) throw new Error('missing build artifact: ' + f);
    const sc = f + '.sha256';
    if (!fs.existsSync(sc) || !fs.statSync(sc).size) fs.writeFileSync(sc, hashLine(f) + '\n');
  }

  let body = fs.existsSync(notesFile) ? fs.readFileSync(notesFile, 'utf8') : '';
  const rel = await api(tok, 'POST', `https://api.github.com/repos/${REPO}/releases`, {
    tag_name: tag,
    target_commitish: 'main',
    name: title,
    body,
    prerelease: true,
  });
  console.log('release', rel.id, rel.html_url);

  const hashes = {};
  for (const f of files) {
    for (const p of [f, f + '.sha256']) {
      const up = await upload(tok, `https://uploads.github.com/repos/${REPO}/releases/${rel.id}/assets?name=${path.basename(p)}`, p);
      console.log('uploaded', up.name, up.size, up.state);
    }
    hashes[path.basename(f)] = hashLine(f).split('  ')[0];
  }

  const extra = ['', '---', '', '**البصمات (SHA-256)**']
    .concat(files.map((f) => `- ${path.basename(f)}: \`${hashes[path.basename(f)]}\``))
    .concat(['', '**فحص VirusTotal**'])
    .concat(files.map((f) => `- ${path.basename(f)}: https://www.virustotal.com/gui/file/${hashes[path.basename(f)]}`))
    .join('\n');
  const patched = await api(tok, 'PATCH', `https://api.github.com/repos/${REPO}/releases/${rel.id}`, { body: body + extra });
  console.log('published', patched.html_url);
}

module.exports = { tagFor, titleFor, assetNames, hashLine };

if (require.main === module) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
}
