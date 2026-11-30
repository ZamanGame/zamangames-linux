const test = require('node:test'); const assert = require('node:assert');
const { EventEmitter } = require('events');
const uc = require('../main/update-check');

// Fake https.get: feeds `respond` a fake response, returns a fake request.
function fakeGet(respond) {
  const calls = [];
  const get = (url, opts, cb) => {
    calls.push(url);
    const req = new EventEmitter();
    req.destroy = () => {};
    if (respond instanceof Error) { process.nextTick(() => req.emit('error', respond)); return req; }
    const res = new EventEmitter();
    res.resume = () => {};
    res.statusCode = respond.status || 200;
    process.nextTick(() => {
      cb(res);
      if (res.statusCode === 200) { res.emit('data', JSON.stringify(respond.body)); res.emit('end'); }
    });
    return req;
  };
  get.calls = calls;
  return get;
}

test('newerThan compares semver numerically, not as strings', () => {
  assert.equal(uc.newerThan('v1.3.2', '1.3.1'), true);
  assert.equal(uc.newerThan('v1.3.10', '1.3.9'), true);
  assert.equal(uc.newerThan('v1.3.1', '1.3.1'), false);
  assert.equal(uc.newerThan('v1.2.9', '1.3.0'), false);
  assert.equal(uc.newerThan('v2.0.0', '1.9.9'), true);
  assert.equal(uc.newerThan('not-a-version', '1.3.1'), false);
  assert.equal(uc.newerThan('v1.3.2', ''), false);
});

test('check: newer release -> update with clean version; same -> no update', async () => {
  uc._reset();
  let r = await uc.check('1.3.1', { get: fakeGet({ body: { tag_name: 'v1.3.2' } }) });
  assert.deepEqual([r.ok, r.update, r.latest], [true, true, '1.3.2']);
  uc._reset();
  r = await uc.check('1.3.1', { get: fakeGet({ body: { tag_name: 'v1.3.1' } }) });
  assert.equal(r.update, false);
});

test('check: offline, http error and bad json are quiet failures', async () => {
  uc._reset();
  assert.equal((await uc.check('1.3.1', { get: fakeGet(new Error('ENOTFOUND')) })).error, 'offline');
  uc._reset();
  assert.equal((await uc.check('1.3.1', { get: fakeGet({ status: 403 }) })).error, 'http_403');
  uc._reset();
  const get = (u, o, cb) => { const req = new EventEmitter(); req.destroy = () => {}; const res = new EventEmitter(); res.resume = () => {}; res.statusCode = 200;
    process.nextTick(() => { cb(res); res.emit('data', '<html>nope'); res.emit('end'); }); return req; };
  assert.equal((await uc.check('1.3.1', { get })).error, 'bad_json');
});

test('check: caches for 12h, force bypasses', async () => {
  uc._reset();
  const get = fakeGet({ body: { tag_name: 'v9.9.9' } });
  await uc.check('1.3.1', { get });
  await uc.check('1.3.1', { get });
  assert.equal(get.calls.length, 1);
  await uc.check('1.3.1', { get, force: true });
  assert.equal(get.calls.length, 2);
});

test('pickRelease ignores android/linux/converter tags and prereleases in the shared repo', () => {
  const uc = require('../main/update-check');
  const list = [
    { tag_name: 'android-0.47.1-alpha', prerelease: true },
    { tag_name: 'converter-0.1.0', prerelease: false },
    { tag_name: 'v1.0.9', prerelease: true },
    { tag_name: 'v1.0.8', prerelease: false },
    { tag_name: 'v1.0.7', prerelease: false },
  ];
  assert.equal(uc.pickRelease(list).tag_name, 'v1.0.8');
  assert.equal(uc.pickRelease([{ tag_name: 'android-1' }]), null);
});
