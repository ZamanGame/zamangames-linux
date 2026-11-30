'use strict';
/*
 * ZamanGames emulator pack helper.
 * New file: does not touch app.js, ipc.js, handlers/index.js, i18n.js, app.css or index.html.
 * CommonJS so it loads from the Electron main process, preload or plain Node scripts.
 * If the project is ESM-only, load it with createRequire.
 *
 * Everything here is legal-content only: it organizes folders, matches local cover
 * files, and reads the verified homebrew manifest in src/data/platforms.json.
 */

const fs = require('fs');
const path = require('path');

const MANIFEST_PATH = path.join(__dirname, '..', 'data', 'platforms.json');
const PLACEHOLDER_DIR = path.join(__dirname, '..', 'assets', 'placeholder-covers');

const COVER_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.svg'];

function loadManifest() {
  return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
}

function getPlatforms() {
  return loadManifest().platforms;
}

function getPlatform(id) {
  return getPlatforms().find((p) => p.id === id) || null;
}

/** Default data root inside Electron userData, overridable for portable mode. */
function defaultDataRoot(app) {
  const base = app && typeof app.getPath === 'function' ? app.getPath('userData') : process.cwd();
  return path.join(base, loadManifest().dataRoot.defaultSubdir);
}

/** Every folder the pack owns, for one platform. */
function platformFolders(rootDir, platform) {
  return [platform.romDir, platform.bios.dir, platform.covers.dir].map((d) => path.join(rootDir, d));
}

/** Create Roms/, BIOS/ and Covers/ for every platform. Returns the created paths. */
function ensureFolderTree(rootDir) {
  const created = [];
  for (const platform of getPlatforms()) {
    for (const dir of platformFolders(rootDir, platform)) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        created.push(dir);
      }
    }
  }
  return created;
}

/**
 * Turn a ROM file name into a comparable cover key:
 * strip extension, region tags like (USA) or [!], punctuation, then lowercase.
 * "Sonic_The_Hedgehog_(USA)_[!].gen" -> "sonic the hedgehog"
 */
function normalizeRomName(fileName) {
  return String(fileName)
    .replace(/\.[^.]+$/, '')
    .replace(/[[(][^\])]*[\])]/g, ' ')
    .replace(/[_+.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Find the cover for a ROM. Lookup order inside Covers/<platform>/:
 *   1. exact rom base name (Sonic.png for Sonic.gen)
 *   2. normalized rom name (sonic the hedgehog.png)
 *   3. the bundled placeholder SVG, so the UI never shows a broken image
 * Returns an absolute path. Only local files, never downloads artwork.
 */
function resolveCover(rootDir, platformId, romFileName) {
  const platform = getPlatform(platformId);
  if (!platform) return placeholderPath('generic');
  const coverDir = path.join(rootDir, platform.covers.dir);
  const base = String(romFileName).replace(/\.[^.]+$/, '');
  const normalized = normalizeRomName(romFileName);
  if (fs.existsSync(coverDir)) {
    const entries = fs.readdirSync(coverDir);
    const byName = new Map(entries.map((e) => [e.toLowerCase(), e]));
    for (const ext of COVER_EXTENSIONS) {
      const exact = byName.get((base + ext).toLowerCase());
      if (exact) return path.join(coverDir, exact);
    }
    for (const entry of entries) {
      if (COVER_EXTENSIONS.includes(path.extname(entry).toLowerCase()) && normalizeRomName(entry) === normalized) {
        return path.join(coverDir, entry);
      }
    }
  }
  return placeholderPath(platformId);
}

function placeholderPath(platformId) {
  const specific = path.join(PLACEHOLDER_DIR, platformId + '.svg');
  if (fs.existsSync(specific)) return specific;
  return path.join(PLACEHOLDER_DIR, 'generic.svg');
}

/** Which expected BIOS files exist on disk. */
function getBiosStatus(rootDir, platformId) {
  const platform = getPlatform(platformId);
  if (!platform) return null;
  const dir = path.join(rootDir, platform.bios.dir);
  const present = fs.existsSync(dir)
    ? fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile())
    : [];
  return {
    required: platform.bios.required,
    homebrewRunsWithoutBios: platform.bios.homebrewRunsWithoutBios,
    hasOpenFallback: Boolean(platform.bios.openFallback),
    dir,
    present,
  };
}

/** Verified homebrew list for one platform (flat, includes PS1 open BIOS fallback). */
function getHomebrew(platformId) {
  const platform = getPlatform(platformId);
  if (!platform) return [];
  const items = [...platform.homebrew];
  if (platform.bios.openFallback) items.push(platform.bios.openFallback);
  return items;
}

module.exports = {
  loadManifest,
  getPlatforms,
  getPlatform,
  defaultDataRoot,
  ensureFolderTree,
  normalizeRomName,
  resolveCover,
  placeholderPath,
  getBiosStatus,
  getHomebrew,
  COVER_EXTENSIONS,
};
