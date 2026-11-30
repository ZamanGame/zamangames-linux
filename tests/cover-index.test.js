// Bundled cover name indexes: the fallback when the live GitHub trees API is
// rate-limited (shared/CGNAT IPs). Every mapped system ships an index, and a
// renamed dump still resolves through containment + the alias expansion.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const covers = require('../main/covers');

test('every mapped system ships a bundled cover index', () => {
  for (const [sys, folder] of Object.entries(covers.LIBRETRO_FOLDERS)) {
    if (!folder) continue; // switch has no libretro set
    const p = path.join(__dirname, '..', 'src', 'data', 'cover-index', sys + '.json');
    assert.ok(fs.existsSync(p), sys + ' index missing');
    const d = JSON.parse(fs.readFileSync(p, 'utf8'));
    assert.strictEqual(d.folder, folder);
    assert.ok(Object.keys(d.names).length > 50, sys + ' index suspiciously small');
  }
});

test('psp index resolves a dump renamed without its region tag', () => {
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'data', 'cover-index', 'psp.json'), 'utf8'));
  const map = new Map(Object.entries(d.names));
  const cands = covers.candidateNames('/roms/psp/God of War - Chains of Olympus.iso', 'God of War - Chains of Olympus');
  const hit = cands.map((c) => covers.matchInIndex(map, c)).find(Boolean);
  assert.ok(hit && hit.startsWith('God of War - Chains of Olympus'), 'expected a GoW match, got ' + hit);
});

test('alias expansion: GTA resolves to Grand Theft Auto', () => {
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'data', 'cover-index', 'psp.json'), 'utf8'));
  const map = new Map(Object.entries(d.names));
  const cands = covers.candidateNames('/roms/psp/GTA Liberty City Stories.iso', 'GTA Liberty City Stories');
  assert.ok(cands.some((c) => c.toLowerCase().startsWith('grand theft auto')), 'alias candidate missing: ' + cands.join(', '));
  const hit = cands.map((c) => covers.matchInIndex(map, c)).find(Boolean);
  assert.ok(hit && /grand theft auto/i.test(hit), 'expected a GTA match, got ' + hit);
});
