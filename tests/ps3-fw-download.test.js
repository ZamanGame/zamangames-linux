const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const crypto = require('crypto');
const { downloadFirmware, PIN } = require('../main/ps3-fw-download');
const body = Buffer.alloc(4096, 7);
const pin = { ...PIN, size: body.length, sha256: crypto.createHash('sha256').update(body).digest('hex') };
const feed = (status, data) => async (url, onData) => { if (status === 200) { onData(data.subarray(0, 1000)); onData(data.subarray(1000)); } return { status }; };
test('pinned Sony host and build', () => { assert.strictEqual(new URL(PIN.url).hostname, 'dus01.ps3.update.playstation.net'); assert.match(PIN.sha256, /^[0-9a-f]{64}$/); assert.ok(PIN.size > 100 * 1024 * 1024); });
test('good download is verified and reports progress', async () => {
  const seen = []; const r = await downloadFirmware({ get: feed(200, body), pin, onProgress: (p) => seen.push(p) });
  assert.ok(r.ok && fs.existsSync(r.file)); assert.ok(seen.length && seen.every((p) => p <= 99)); fs.rmSync(r.dir, { recursive: true, force: true });
});
test('changed content is deleted and reported', async () => {
  const r = await downloadFirmware({ get: feed(200, Buffer.alloc(4096, 9)), pin });
  assert.deepStrictEqual([r.ok, r.code], [false, 'changed']);
});
test('404 maps to moved, other statuses to http, host mismatch refused', async () => {
  assert.strictEqual((await downloadFirmware({ get: feed(404), pin })).code, 'moved');
  assert.strictEqual((await downloadFirmware({ get: feed(500), pin })).code, 'http');
  assert.strictEqual((await downloadFirmware({ get: feed(200, body), pin: { ...pin, host: 'example.com' } })).code, 'bad-host');
});
