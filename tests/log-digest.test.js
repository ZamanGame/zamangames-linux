// The log as a person reads it: one entry per real event, repeats grouped, plain Arabic.
// His complaint: the log screen showed `[settings] changed keys=f3` dozens of times a second and
// machine English, so nothing in it was usable.
const test = require('node:test');
const assert = require('node:assert');
const { digest, parseLine } = require('../main/lib/log-digest');

const LINE = (s) => `2026-12-05 23:24:34 ${s}`;

test('parseLine reads the timestamp, category and key=value pairs', () => {
  const l = parseLine(LINE('[launch] abnormal_exit id=a65bc1e70d84 code=3489660927 hex=0xcfffffff secs=157'));
  assert.strictEqual(l.ts, '2026-12-05 23:24:34');
  assert.strictEqual(l.cat, 'launch');
  assert.strictEqual(l.what, 'abnormal_exit');
  assert.strictEqual(l.kv.hex, '0xcfffffff');
  assert.strictEqual(l.kv.secs, '157');
  assert.strictEqual(parseLine('garbage line'), null);
});

test('the settings write loop collapses into one technical count, not hundreds of entries', () => {
  const text = [
    LINE('[startup] version=1.0.81 platform=win32 arch=x64'),
    ...Array.from({ length: 60 }, () => LINE('[settings] changed keys=f3')),
    LINE('[quit] clean'),
  ].join('\n');
  const d = digest(text);
  assert.strictEqual(d.technical, 60);
  assert.deepStrictEqual(d.entries.map((e) => e.level), ['info', 'info']);
  assert.match(d.entries[0].text, /1\.0\.81/);
  assert.strictEqual(d.entries[1].text, 'البرنامج قفل');
});

test('the same event twice in a row becomes one entry with a count', () => {
  const text = [
    LINE('[launch] start system=ps3 emulator=retroarch core=rpcs3_libretro.dll mode=normal'),
    LINE('[launch] start system=ps3 emulator=retroarch core=rpcs3_libretro.dll mode=normal'),
  ].join('\n');
  const d = digest(text);
  assert.strictEqual(d.entries.length, 1);
  assert.strictEqual(d.entries[0].count, 2);
  assert.match(d.entries[0].text, /تشغيل لعبة/);
});

test('the new exit-path events read as plain sentences, and errors stand out', () => {
  const text = [
    LINE('[launch] orphan_kill id=x system=ps3 pid=1234'),
    LINE('[launch] ui_back id=x system=ps3 ms=412'),
    LINE('[launch] abnormal_exit id=x code=3489660927 hex=0xcfffffff secs=157'),
    LINE('[backup] auto ok=true files=0'),
  ].join('\n');
  const d = digest(text);
  const byLevel = d.entries.map((e) => e.level);
  assert.deepStrictEqual(byLevel, ['warn', 'info', 'warn', 'info']);
  assert.match(d.entries[0].text, /قفلناه ورجعنا للمكتبة/);
  assert.match(d.entries[1].text, /412/);
  assert.match(d.entries[2].text, /0xcfffffff/);
  assert.match(d.entries[3].text, /مفيش حاجة جديدة/);
});

test('an unmapped line is counted as technical, never silently dropped', () => {
  const d = digest(LINE('[something-new] weird=1'));
  assert.strictEqual(d.entries.length, 0);
  assert.strictEqual(d.technical, 1);
});

test('english is available for the same events', () => {
  const d = digest(LINE('[launch] orphan_kill id=x'), { lang: 'en' });
  assert.strictEqual(d.entries[0].text, 'Emulator hung after the game closed - killed it and returned to the library');
});

test('a long log keeps only the newest entries', () => {
  const text = Array.from({ length: 40 }, (_, i) => LINE(`[startup] version=1.0.${i}`)).join('\n');
  const d = digest(text, { limit: 5 });
  assert.strictEqual(d.entries.length, 5);
  assert.strictEqual(d.total, 40);
  assert.match(d.entries[4].text, /1\.0\.39/);
});
