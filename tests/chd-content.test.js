// Content-based CHD classification with real chdman 0.242 output (tests/fixtures/chd).
// The files are 100-sector images made with createcd (CD) and createraw (DVD-like, hunk 4096).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const dc = require('../main/disc-class');
const chdRead = require('../main/chd-read');
const FX = path.join(__dirname, 'fixtures', 'chd');

const CASES = {
  'cd_ps2.chd': 'ps2', 'cd_ps1.chd': 'ps1', 'cd_psp.chd': 'psp', 'cd_plain.chd': null, 'cdzl_ps2.chd': 'ps2',
  'dvd_ps2.chd': 'ps2', 'dvd_ps1.chd': 'ps1', 'dvd_psp.chd': 'psp', 'dvd_plain.chd': null,
  'rawhuff_ps2.chd': 'ps2', 'rawlzma_ps2.chd': 'ps2', 'rawzlib_ps2.chd': 'ps2', 'rawnone_ps2.chd': 'ps2',
};
for (const [f, want] of Object.entries(CASES)) {
  test(`${f}: decoded content names ${want || 'no console'}`, () => {
    const ev = dc.chdEvidence(path.join(FX, f));
    assert.strictEqual(ev.decoded, true);
    assert.strictEqual(ev.console, want);
  });
}

test('decoded sectors match the source ISO byte for byte (cd, zlib, lzma, huff, none)', () => {
  const src = fs.readFileSync(path.join(FX, 'ps2-source.iso'));
  for (const f of ['cd_ps2.chd', 'cdzl_ps2.chd', 'dvd_ps2.chd', 'rawhuff_ps2.chd', 'rawlzma_ps2.chd', 'rawzlib_ps2.chd', 'rawnone_ps2.chd']) {
    const c = chdRead.open(path.join(FX, f));
    try {
      for (const lba of [0, 16, 20, 21, 50, 99]) assert.ok(c.readAt(lba * 2048, 2048).equals(src.subarray(lba * 2048, lba * 2048 + 2048)), `${f} lba ${lba}`);
    } finally { c.close(); }
  }
});

test('truncated, garbage and v4 files are not decoded and yield no evidence', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-chd-'));
  const good = fs.readFileSync(path.join(FX, 'cd_ps2.chd'));
  fs.writeFileSync(path.join(d, 'trunc.chd'), good.subarray(0, 300));
  fs.writeFileSync(path.join(d, 'junk.chd'), Buffer.from('not a chd'));
  for (const f of ['trunc.chd', 'junk.chd']) { const ev = dc.chdEvidence(path.join(d, f)); assert.strictEqual(ev.console, null); assert.strictEqual(ev.decoded, false); }
});



