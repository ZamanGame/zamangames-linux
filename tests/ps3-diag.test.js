// PS3 diagnostics must name facts, not guesses: which folder the core really uses, whether the
// user's firmware is installed or only staged, which options are in effect, and where the logs are.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ps3diag-'));
const raDir = path.join(root, 'retroarch');
fs.mkdirSync(raDir, { recursive: true });
const exe = path.join(raDir, 'retroarch');
fs.writeFileSync(exe, 'x');
fs.writeFileSync(path.join(raDir, 'retroarch.cfg'), 'video_driver = "vulkan"\nvideo_threaded = "true"\n');
fs.writeFileSync(path.join(raDir, 'retroarch-core-options.cfg'), 'rpcs3_renderer = "Vulkan"\nrpcs3_use_rebar = "OFF"\n');
const sysDir = path.join(raDir, 'system');
const coreDir = path.join(sysDir, 'rpcs3');
fs.mkdirSync(path.join(coreDir, 'dev_flash', 'vsh', 'etc'), { recursive: true });
fs.mkdirSync(path.join(coreDir, 'dev_flash', 'sys'), { recursive: true });
fs.writeFileSync(path.join(coreDir, 'dev_flash', 'vsh', 'etc', 'version.txt'), 'release:4.90:\n');
fs.mkdirSync(path.join(coreDir, 'config', 'custom_configs'), { recursive: true });
fs.writeFileSync(path.join(coreDir, 'config', 'custom_configs', 'config_BLUS31599.yml'), 'Video: {}\n');
fs.writeFileSync(path.join(coreDir, 'PS3UPDAT.PUP'), Buffer.alloc(2048));
fs.writeFileSync(path.join(coreDir, 'rpcs3_detailed.log'), 'line1\nline2\nline3\n');
fs.mkdirSync(path.join(raDir, 'cores'), { recursive: true });
fs.writeFileSync(path.join(raDir, 'cores', 'rpcs3_libretro.dll'), 'core'); // unit tests keep the Windows-style core name (main/platform.js)
fs.mkdirSync(path.join(raDir, 'saves'), { recursive: true });
fs.writeFileSync(path.join(raDir, 'saves', 'rpcs3_libretro_crash.log'), 'crash line\n');

const applog = require('../main/applog');
const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps3diaglog-'));
applog.init(logDir);
const d = require('../main/ps3-diag');

test('the paths are the ones the core itself uses, not a second guess', () => {
  const p = d.paths(exe);
  assert.equal(p.ok, true);
  assert.equal(p.raDir, raDir);
  assert.equal(p.sysDir, sysDir);
  assert.equal(p.coreDir, coreDir);
  assert.equal(p.cfgDir, raDir, 'retroarch.cfg sits next to the binary here');
  const want = path.join(raDir, 'cores', require('../main/platform').coreFile('rpcs3_libretro.dll'));
  assert.equal(p.coreFile, want, 'the core file name follows the running platform, not a guess');
});

test('the environment separates installed firmware from a PUP that is only staged', () => {
  const e = d.env({ exe });
  assert.equal(e.ok, true);
  assert.equal(e.fw.installed, true);
  assert.equal(e.fw.version, '4.90');
  assert.equal(e.fw.staged, 2048, 'the staged PUP is reported by size, not hidden');
  assert.equal(e.cfg.video_driver, 'vulkan');
  assert.equal(e.cfg.video_threaded, 'true');
  assert.equal(e.opts.rpcs3_renderer, 'Vulkan');
  assert.equal(e.opts.rpcs3_use_rebar, 'OFF');
  assert.deepEqual(e.pergame, ['config_BLUS31599.yml']);
  assert.equal(e.coreBytes, 4);
  const labels = e.logs.map((l) => l.label);
  assert.ok(labels.includes('core log (rpcs3_detailed.log)'));
  assert.ok(labels.includes('core crash log'));
  assert.equal(e.stage, null, 'the isolation ladder is not ported yet, so it says nothing');
});

test('the core log tail is the last lines the core wrote, and nothing when it never ran', () => {
  assert.deepEqual(d.coreLogTail(2, { exe }), ['line2', 'line3']);
  const bare = fs.mkdtempSync(path.join(os.tmpdir(), 'ps3diagbare-'));
  fs.writeFileSync(path.join(bare, 'retroarch'), 'x');
  assert.deepEqual(d.coreLogTail(5, { exe: path.join(bare, 'retroarch') }), []);
});

test('a run is saved with the core log, the crash log and the user name removed', () => {
  const r = d.saveRunTails({ secs: 61, code: 0 }, { exe });
  assert.equal(r.ok, true);
  const txt = fs.readFileSync(r.file, 'utf8');
  assert.match(txt, /last PS3 run/);
  assert.match(txt, /line3/);
  assert.match(txt, /crash line/);
  assert.ok(!txt.includes(os.homedir()), 'the home path is not carried into the file the user sends');
});

test('the report states the firmware version and the options that decide a black screen', () => {
  const r = d.report({ exe });
  assert.equal(r.ok, true);
  const txt = fs.readFileSync(r.file, 'utf8');
  assert.match(txt, /firmware: installed, version 4\.90/);
  assert.match(txt, /core options: rpcs3_renderer=Vulkan/);
  assert.match(txt, /per-game configs: config_BLUS31599\.yml/);
  assert.match(txt, /rpcs3_libretro: 4 bytes/);
});
