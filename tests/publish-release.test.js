// The release tag/title rules live in the publish script so no release can drift.
const test = require('node:test');
const assert = require('node:assert');
const pub = require('../scripts/linux-build/publish-release.js');

test('tagFor: tag always carries the v prefix', () => {
  assert.strictEqual(pub.tagFor('1.0.26-linux.17'), 'v1.0.26-linux.17');
  assert.strictEqual(pub.tagFor('1.0.27-linux.3'), 'v1.0.27-linux.3');
});

test('tagFor rejects a version that is not a linux slice version', () => {
  assert.throws(() => pub.tagFor('linux.17'));
  assert.throws(() => pub.tagFor('1.0.26'));
  assert.throws(() => pub.tagFor(''));
});

test('titleFor is the ASCII product title', () => {
  assert.strictEqual(pub.titleFor('1.0.26-linux.17'), 'ZamanGames Linux 1.0.26-linux.17');
  assert.ok(/^[\x20-\x7e]+$/.test(pub.titleFor('1.0.26-linux.17')));
});

test('assetNames match the build output names', () => {
  const n = pub.assetNames('1.0.26-linux.17');
  assert.strictEqual(n.appImage, 'ZamanGames-Linux-1.0.26-linux.17-x86_64.AppImage');
  assert.strictEqual(n.tarball, 'ZamanGames-Linux-1.0.26-linux.17-x86_64.tar.gz');
  assert.strictEqual(n.sidecar(n.appImage), 'ZamanGames-Linux-1.0.26-linux.17-x86_64.AppImage.sha256');
});
