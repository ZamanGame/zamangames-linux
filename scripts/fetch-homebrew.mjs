#!/usr/bin/env node
/*
 * fetch-homebrew.mjs: downloads ONLY the verified legal items listed in
 * src/data/platforms.json (homebrew / open-source / open BIOS). Every download
 * is sha256-checked against the manifest before it is placed. Nothing else is
 * ever fetched: no copyrighted BIOS, ROMs or cover art.
 *
 * Usage:
 *   node scripts/fetch-homebrew.mjs [rootDir] [--platform ps2] [--dry-run]
 * Default rootDir: ./ZamanGames
 *
 * Zip extraction is done in pure Node (deflate via node:zlib), so it works
 * the same on Windows and Linux with zero dependencies.
 */
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { getPlatforms } = require('../src/lib/emulatorPack.cjs');

const args = process.argv.slice(2);
const rootDir = path.resolve(args.find((a) => !a.startsWith('--')) || 'ZamanGames');
const onlyPlatform = args.includes('--platform') ? args[args.indexOf('--platform') + 1] : null;
const dryRun = args.includes('--dry-run');

function sha256File(file) {
  const hash = createHash('sha256');
  hash.update(fs.readFileSync(file));
  return hash.digest('hex');
}

/** Minimal dependency-free zip extractor (stored + deflate entries). */
function extractZip(zipPath, destDir) {
  const buf = fs.readFileSync(zipPath);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip file: ' + zipPath);
  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  const root = path.resolve(destDir);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) throw new Error('bad central directory in ' + zipPath);
    const method = buf.readUInt16LE(offset + 10);
    const compSize = buf.readUInt32LE(offset + 20);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localOffset = buf.readUInt32LE(offset + 42);
    const name = buf.toString('utf8', offset + 46, offset + 46 + nameLen);
    offset += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue; // directory entry
    const target = path.resolve(root, name);
    if (!target.startsWith(root + path.sep)) throw new Error('unsafe path in zip: ' + name);
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const data = buf.subarray(dataStart, dataStart + compSize);
    const content = method === 0 ? data : method === 8 ? inflateRawSync(data) : null;
    if (content === null) throw new Error(`unsupported zip method ${method} for ${name}`);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
}

async function download(url, destFile) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(destFile, buf);
}

async function fetchItem(item) {
  const dl = item.download;
  const destDir = path.join(rootDir, dl.extractTo);
  const finalFile = path.join(destDir, dl.mainFile || dl.fileName);
  if (fs.existsSync(finalFile)) {
    console.log(`  skip ${item.id}: already installed at ${finalFile}`);
    return;
  }
  if (dryRun) {
    console.log(`  would fetch ${item.id} (${item.license}) -> ${destDir}`);
    return;
  }
  const tmp = path.join(os.tmpdir(), `zamanhb-${item.id}${dl.type === 'zip' ? '.zip' : path.extname(dl.fileName)}`);
  console.log(`  fetching ${item.title} [${item.license}]`);
  await download(dl.url, tmp);
  const actual = sha256File(tmp);
  if (actual !== dl.sha256) {
    fs.unlinkSync(tmp);
    throw new Error(`sha256 mismatch for ${item.id}: expected ${dl.sha256}, got ${actual}. Refusing to install.`);
  }
  if (dl.type === 'zip') {
    extractZip(tmp, destDir);
  } else {
    fs.mkdirSync(destDir, { recursive: true });
    fs.copyFileSync(tmp, path.join(destDir, dl.fileName));
  }
  fs.unlinkSync(tmp);
  console.log(`  ok ${item.id} -> ${destDir}`);
}

const platforms = getPlatforms().filter((p) => !onlyPlatform || p.id === onlyPlatform);
for (const platform of platforms) {
  const items = [...platform.homebrew, ...(platform.bios.openFallback ? [platform.bios.openFallback] : [])];
  if (!items.length) continue;
  console.log(`${platform.name}:`);
  for (const item of items) {
    await fetchItem(item);
  }
}
console.log('Done. Only verified legal files were downloaded.');
