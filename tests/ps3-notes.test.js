// The PS3 detail dialog shows, under each setting the app seeds for a title, the wiki's own reason
// for it (and an Egyptian Arabic line when one exists). Nothing is invented for a row the wiki does
// not explain, and a config value is never translated.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const cfg = require('../main/ps3-config');
const notes = require('../main/ps3-notes');

test('one row per seeded key, in section order, carrying the wiki reason', () => {
  const serial = 'BLES01807';
  const rows = notes.rowsFor(serial);
  const keys = cfg.KNOWN_GAME_KEYS[serial];
  const expected = [];
  for (const [section, kv] of Object.entries(keys)) for (const k of Object.keys(kv)) expected.push(section + '|' + k);
  assert.deepEqual(rows.map((r) => r.section + '|' + r.key), expected);
  const wcb = rows.find((r) => r.key === 'Write Color Buffers');
  assert.equal(wcb.note, cfg.KNOWN_GAME_NOTES[serial]['Write Color Buffers']);
  assert.equal(wcb.value, 'true');
  assert.equal(wcb.onoff, 'On');
  assert.match(wcb.noteAr, /[\u0600-\u06FF]/, 'an Arabic line for a note we can state plainly');
});

test('a seeded key the wiki gives no reason for gets no hint, never a guess', () => {
  const rows = notes.rowsFor('BLES01807');
  const noReason = rows.find((r) => !cfg.KNOWN_GAME_NOTES.BLES01807[r.key]);
  assert.ok(noReason, 'the data has at least one row without a reason');
  assert.equal(noReason.note, '');
  assert.equal(noReason.noteAr, null);
});

test('the owner-reported title keeps its hand-written setting', () => {
  assert.deepEqual(cfg.KNOWN_GAME_KEYS.BLUS31599, { Video: { 'Write Color Buffers': 'true' } });
});

test('wiki markup is turned into plain words and the wording itself is untouched', () => {
  assert.equal(notes.plain('Fixes <code>bloom</code> and [[Bloom|lighting]] effects<br/>see {{pr|1234}}'),
    'Fixes bloom and lighting effects see PR 1234');
  assert.equal(notes.plain(null), '');
});

test('nothing is claimed for a serial the tables do not cover', () => {
  assert.deepEqual(notes.rowsFor('XXXX00000'), []);
  assert.deepEqual(notes.rowsFor(null), []);
  assert.equal(notes.hasSourceRow(null), false);
  assert.equal(notes.hasSourceRow('/definitely/not/a/game'), false);
});

test('a serial is resolved from the layout on disk, not from the path string', () => {
  assert.equal(cfg.serialForBoot('/nope/game.iso'), null, 'an unreadable ISO answers null');
  assert.equal(cfg.serialForBoot(''), null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps3boot-'));
  assert.equal(cfg.serialForBoot(dir), null, 'a folder with no PARAM.SFO is not guessed');
  // the wiki tables are keyed by serial, so a path is never used as a key
  assert.equal(notes.hasSourceRow(dir), false);
});
