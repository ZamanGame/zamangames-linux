const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { EventEmitter } = require('events');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('wizard main devices include SNES and NES mapped to RetroArch', () => {
  const s = src('src/ui/onboarding.js');
  assert.ok(s.includes("['snes', 'retroarch']"), 'snes in DEVICES');
  assert.ok(s.includes("['nes', 'retroarch']"), 'nes in DEVICES');
  assert.ok(s.includes('const isOpt = (id)'), 'enable flip keyed on optional systems, not render group');
  assert.ok(s.includes('if (isOpt(d)) {'), 'picking an optional device flips its enable flag wherever it renders');
});
test('locked-system finds: scanner counts games of disabled systems and state exposes them', () => {
  assert.ok(src('main/scanner.js').includes('lockedScan'), 'lockedScan exists');
  assert.ok(src('main/scanner.js').includes('!isEnabled(s, store.settings)'), 'locked scan targets disabled systems only');
  assert.ok(src('main/ipc.js').includes('lockedFinds'), 'state carries lockedFinds');
  const n = src('src/ui/locked-notice.js');
  assert.ok(n.includes('lkFind') && n.includes('nextEnabledMap'), 'one-tap enable present');
  assert.ok(n.includes('zg.locked.dismissed'), 'dismissal only for that exact finding');
});
test('update banner is no longer gated to the home view', () => {
  const s = src('src/ui/update-notice.js');
  assert.ok(!s.includes("currentView() !== 'home'"), 'home gate removed');
  assert.ok(s.includes('upDlSize'), 'real download size wording present');
});
test('update check extracts the published zip size', async () => {
  delete require.cache[require.resolve('../main/update-check')];
  const uc = require('../main/update-check');
  const get = (url, opts, cb) => {
    const req = new EventEmitter(); req.destroy = () => {};
    const res = new EventEmitter(); res.resume = () => {}; res.statusCode = 200;
    process.nextTick(() => { cb(res); res.emit('data', JSON.stringify({ tag_name: 'v9.9.9', assets: [{ name: 'ZamanGames-Windows-v9.9.9.zip', size: 82000000 }, { name: 'x.sha256', size: 94 }] })); res.emit('end'); });
    return req;
  };
  const r = await uc.check('1.0.0', { get, force: true });
  assert.equal(r.update, true); assert.equal(r.zipSize, 82000000);
});
test('update check reads the Full zip size for Full installs', async () => {
  delete require.cache[require.resolve('../main/update-check')];
  const uc = require('../main/update-check');
  const get = (url, opts, cb) => {
    const req = new EventEmitter(); req.destroy = () => {};
    const res = new EventEmitter(); res.resume = () => {}; res.statusCode = 200;
    const body = JSON.stringify({ tag_name: 'v9.9.9', assets: [
      { name: 'ZamanGames-Windows-v9.9.9.zip', size: 1 },
      { name: 'ZamanGames-Full-v9.9.9.zip', size: 900000000 },
    ] });
    process.nextTick(() => { cb(res); res.emit('data', body); res.emit('end'); });
    return req;
  };
  const r = await uc.check('1.0.0', { get, force: true, edition: 'full' });
  assert.equal(r.zipSize, 900000000);
});
test('cover placeholder color: variant re-seeds deterministically', () => {
  const covers = require('../src/ui/covers.js');
  const c0 = covers.placeholderColor('ماريو', 0), c1 = covers.placeholderColor('ماريو', 1), c2 = covers.placeholderColor('ماريو', 2);
  assert.notEqual(c0, c1); assert.notEqual(c1, c2);
  assert.equal(covers.placeholderColor('ماريو', 1), c1, 'deterministic');
  assert.equal(covers.placeholderColor('ماريو'), c0, 'no variant = original 1.3.3 color');
});
test('small copy fixes landed', () => {
  assert.ok(!src('src/ui/home.js').includes('Let us play'), 'awkward greeting gone');
  assert.ok(src('src/ui/home.js').includes('Good evening. Time to play'), 'simpler greeting in');
  assert.ok(!src('src/ui/ps-home.js').includes('psNeeds'), 'needs tab removed in declutter');
  assert.ok(src('src/css/ps-home.css').includes('white-space: nowrap'), 'tabs do not wrap');
  assert.ok(!src('src/app.js').includes('mCoverV'), 'cover shuffle button removed (user call)');
  assert.ok(!src('src/app.js').includes('mShortcut'), 'desktop shortcut button removed (user call)');
});
