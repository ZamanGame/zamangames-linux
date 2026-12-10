// Background update check on Linux: the Linux release picker (main/update-check.js), the --check-updates
// run (main/update-notify.js) and the systemd user timer with its autostart fallback (main/update-task.js).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const uc = require('../main/update-check');
const notify = require('../main/update-notify');
const task = require('../main/update-task');

const releases = [
  { tag_name: 'v1.0.169', prerelease: false, draft: false, assets: [{ name: 'ZamanGames-Windows-v1.0.169.zip', size: 100 }] },
  { tag_name: 'v1.0.26-linux.3', prerelease: true, draft: false, assets: [{ name: 'ZamanGames-Linux-1.0.26-linux.3-x86_64.AppImage', size: 201 }] },
  { tag_name: 'v1.0.26-linux.4', prerelease: true, draft: false, assets: [{ name: 'ZamanGames-Linux-1.0.26-linux.4-x86_64.AppImage', size: 202 }] },
  { tag_name: 'v1.0.26-linux.10', prerelease: true, draft: false, assets: [{ name: 'ZamanGames-Linux-1.0.26-linux.10-x86_64.AppImage', size: 203 }] },
  { tag_name: 'cores-windows', prerelease: true, draft: false, assets: [] },
];

test('the Linux picker takes the newest linux build, not the Windows release and not a string sort', () => {
  const j = uc.pickLinuxRelease(releases);
  assert.equal(j.tag_name, 'v1.0.26-linux.10', 'linux.10 beats linux.4 numerically');
  assert.equal(uc.pickLinuxRelease([{ tag_name: 'v1.0.169' }]), null, 'a Windows-only list has no Linux release');
});

test('a Linux version only counts as newer when it really is newer', () => {
  assert.equal(uc.newerLinuxThan('v1.0.26-linux.5', '1.0.26-linux.4'), true);
  assert.equal(uc.newerLinuxThan('v1.0.26-linux.4', '1.0.26-linux.4'), false);
  assert.equal(uc.newerLinuxThan('v1.0.26-linux.3', '1.0.26-linux.4'), false);
  assert.equal(uc.newerLinuxThan('v1.0.27-linux.1', '1.0.26-linux.9'), true);
  assert.equal(uc.newerLinuxThan('v1.0.169', '1.0.26-linux.4'), false, 'a Windows tag is not a Linux update');
});

test('the Windows comparison is untouched by the Linux support', () => {
  assert.equal(uc.newerThan('v1.0.170', '1.0.169'), true);
  assert.equal(uc.newerThan('v1.0.169', '1.0.169'), false);
});

test('--check-updates opens the app once per new version, and stays quiet otherwise', async () => {
  const store = { v: '', get() { return this.v; }, set(x) { this.v = x; } };
  let opened = 0;
  const openApp = () => { opened++; };
  const newer = { check: async () => ({ ok: true, update: true, latest: '1.0.26-linux.5' }) };
  const same = { check: async () => ({ ok: true, update: false, latest: '1.0.26-linux.4' }) };
  const offline = { check: async () => ({ ok: false, error: 'offline' }) };

  let r = await notify.run({ uc: newer, current: '1.0.26-linux.4', store, openApp });
  assert.deepEqual([r.opened, r.latest], [true, '1.0.26-linux.5']);
  assert.equal(opened, 1);

  r = await notify.run({ uc: newer, current: '1.0.26-linux.4', store, openApp });
  assert.equal(r.opened, false);
  assert.equal(r.reason, 'already_told');
  assert.equal(opened, 1, 'the cadence must not reopen the app for the same release');

  r = await notify.run({ uc: same, current: '1.0.26-linux.4', store, openApp });
  assert.equal(r.opened, false); assert.equal(r.reason, 'no_update');

  r = await notify.run({ uc: offline, current: '1.0.26-linux.4', store, openApp });
  assert.equal(r.ok, true); assert.equal(r.opened, false); assert.equal(r.reason, 'offline');
  assert.equal(opened, 1);
});

test('the systemd unit runs the .AppImage with --check-updates, quoted', () => {
  const svc = task.serviceUnit('/home/me/My Apps/Zaman Games.AppImage');
  assert.match(svc, /^\[Unit\]/m);
  assert.match(svc, /ExecStart="\/home\/me\/My Apps\/Zaman Games\.AppImage" --check-updates/);
  const timer = task.timerUnit();
  assert.match(timer, /OnUnitActiveSec=15min/);
  assert.match(timer, /WantedBy=timers\.target/);
  assert.match(task.desktopEntry('/opt/zg.AppImage'), /Exec="\/opt\/zg\.AppImage" --check-updates/);
});

test('paths stay inside the user config folder', () => {
  const p = task.paths('/home/me');
  assert.equal(p.service, '/home/me/.config/systemd/user/zamangames-update-check.service');
  assert.equal(p.timer, '/home/me/.config/systemd/user/zamangames-update-check.timer');
  assert.equal(p.autostart, '/home/me/.config/autostart/zamangames-update-check.desktop');
});

test('with a working systemd it installs the timer, and the autostart file is not used', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ut-'));
  const spawn = (cmd, args, opts, cb) => cb(null, '', '');
  const r = await task.register({ home, exe: '/opt/zg.AppImage', spawn });
  assert.equal(r.ok, true); assert.equal(r.mode, 'timer');
  const p = task.paths(home);
  assert.ok(fs.existsSync(p.timer));
  assert.ok(fs.existsSync(p.service));
  assert.equal(fs.existsSync(p.autostart), false);
});

test('without systemd it falls back to an autostart entry and says so', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ut-'));
  const spawn = (cmd, args, opts, cb) => cb(Object.assign(new Error('no systemd'), { code: 1 }), '', 'Failed to connect to bus');
  const r = await task.register({ home, exe: '/opt/zg.AppImage', spawn });
  assert.equal(r.ok, true); assert.equal(r.mode, 'autostart');
  assert.ok(r.why.length > 0, 'the reason is kept, so the log can say why the cadence is login-only');
  const p = task.paths(home);
  assert.ok(fs.existsSync(p.autostart));
  assert.match(fs.readFileSync(p.autostart, 'utf8'), /--check-updates/);
});

test('ensure installs once and then reports the mode instead of rewriting', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ut-'));
  const spawn = (cmd, args, opts, cb) => cb(null, args.includes('is-active') ? 'active' : '', '');
  const events = [];
  const log = (ev, o) => events.push([ev, o]);
  await task.ensure({ home, exe: '/opt/zg.AppImage', spawn, log });
  await task.ensure({ home, exe: '/opt/zg.AppImage', spawn, log });
  assert.equal(events[0][0], 'update-task.register');
  assert.equal(events[1][0], 'update-task.present');
});
