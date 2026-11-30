// B4: launcher and sessions. Run: npm test (plain node, Linux/Windows-safe fake emulators)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-b4-'));
process.env.GH_USERDATA = path.join(root, 'ud');
const ctx = require('../main/ctx');
const storage = require('../main/storage');
const launcher = require('../main/launcher');
const sessions = require('../main/sessions');
const handlers = require('../main/handlers/sessions');

const posix = process.platform !== 'win32';
const sent = [];
ctx.win = { webContents: { send: (c, p) => sent.push([c, p]) }, isDestroyed: () => false, isMinimized: () => false, restore() {}, focus() {}, minimize() {} };
storage.load();
launcher.opts.minSeconds = 1; launcher.opts.nameGrace = 100;
const sh = (name, body) => { const f = path.join(root, name); fs.writeFileSync(f, '#!/bin/sh\n' + body + '\n', { mode: 0o755 }); return f; };
// RetroArch-first: ps1 launches through the mednafen_psx_hw core. The fake exes above stand
// in for retroarch, so a cores dir next to them must hold the core the launcher checks for.
fs.mkdirSync(path.join(root, 'cores'), { recursive: true });
fs.writeFileSync(path.join(root, 'cores', 'mednafen_psx_hw_libretro.dll'), 'x');
const rom = path.join(root, 'g.cue'); fs.writeFileSync(rom, 'x');
const romsDir = path.join(root, 'roms'); fs.mkdirSync(romsDir, { recursive: true });
const biosDir = path.join(root, 'bios'); fs.mkdirSync(biosDir, { recursive: true }); fs.writeFileSync(path.join(biosDir, 'scph5501.bin'), 'x'); // dummy BIOS so the launch-time gate passes
ctx.store.settings.systems.ps1 = { romsDir, biosDir };
const { scan } = require('../main/scanner');
const gid = {}; const G = (n) => gid[n] || n;
// scan() rebuilds ctx.games, so create a real fake rom file per game and set its per-game exe in meta
function addGame(name, exe) {
  fs.writeFileSync(path.join(romsDir, name + '.cue'), 'x');
  const g = scan().find(x => x.title === name);
  ctx.store.meta[g.id] = Object.assign(ctx.store.meta[g.id] || {}, { exe });
  scan(); gid[name] = g.id; return g.id;
}
const waitFor = async (fn, ms = 15000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timeout'); await new Promise(r => setTimeout(r, 50)); } };
const ended = (id) => sent.find(([c, p]) => c === 'game:ended' && p.id === id);
const ipc = {}; handlers.register({ handle: (c, f) => { ipc[c] = f; } });

test('failed launch: exit 1 after 1s emits game:failed with log tail', { skip: !posix }, async () => {
  addGame('fail', sh('fail.sh', 'echo booting; echo "missing bios file" >&2; sleep 1; exit 1'));
  assert.ok(launcher.launch(G('fail')).ok);
  await waitFor(() => ended(G('fail')));
  const f = sent.find(([c, p]) => c === 'game:failed' && p.id === G('fail'))[1];
  assert.strictEqual(f.code, 1);
  assert.match(f.reason, /code 1/); assert.match(f.reason, /missing bios file/);
  assert.ok(f.tail.includes('booting'));
  const log = (await ipc['launcher:log']({}, { id: G('fail') })).lines.map(l => l.text);
  assert.ok(log.includes('missing bios file'));
  assert.strictEqual(ctx.store.meta[G('fail')].seconds || 0, 0);
  assert.ok(!ctx.store.meta[G('fail')].plays && !ctx.store.meta[G('fail')].last, 'a failed start is not counted as played');
  assert.strictEqual(sessions.list({ gameId: G('fail') })[0].failed, true);
});

test('handoff: parent exits, child keeps running, play time counts until child ends', { skip: !posix }, async () => {
  addGame('hand', sh('hand.sh', '(sleep 2.5) &\nexit 0'));
  assert.ok(launcher.launch(G('hand')).ok);
  await waitFor(() => ended(G('hand')));
  const s = sessions.list({ gameId: G('hand') })[0];
  assert.ok(s.end - s.start >= 2300, 'duration ' + (s.end - s.start));
  assert.strictEqual(s.failed, false); assert.strictEqual(s.exitCode, 0);
  assert.ok(ctx.store.meta[G('hand')].seconds >= 2);
  assert.ok(!sent.some(([c, p]) => c === 'game:failed' && p.id === G('hand')));
});

test('double launch starts only one process', { skip: !posix }, async () => {
  const marker = path.join(root, 'count.txt');
  addGame('dbl', sh('dbl.sh', `echo x >> ${marker}\nsleep 1.5`));
  const a = launcher.launch(G('dbl')), b = launcher.launch(G('dbl'));
  assert.ok(a.ok && !a.already); assert.ok(b.ok && b.already);
  await waitFor(() => ended(G('dbl')));
  assert.strictEqual(fs.readFileSync(marker, 'utf8').trim().split('\n').length, 1);
  assert.strictEqual(ctx.store.meta[G('dbl')].plays, 1);
});

test('launcher:stop kills the whole tree (uses scripts/demo-data.js fake emulator)', { skip: !posix }, async () => {
  const demo = path.join(root, 'demo');
  execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'demo-data.js'), demo]);
  fs.mkdirSync(path.join(demo, 'cores'), { recursive: true });
  fs.writeFileSync(path.join(demo, 'cores', 'mednafen_psx_hw_libretro.dll'), 'x'); // core next to the demo fake emulator
  const pidFile = path.join(root, 'child.pid');
  const emu = sh('tree.sh', `sleep 30 &\necho $! > ${pidFile}\nwait`);
  addGame('stopme', emu);
  assert.ok(launcher.launch(G('stopme')).ok);
  await waitFor(() => fs.existsSync(pidFile) && fs.readFileSync(pidFile, 'utf8').trim());
  const kid = Number(fs.readFileSync(pidFile, 'utf8'));
  assert.strictEqual((await ipc['launcher:stop']({}, G('stopme'))).ok, true);
  await waitFor(() => ended(G('stopme')));
  const dead = (pid) => { try { return fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1][0] === 'Z'; } catch { return true; } };
  await waitFor(() => dead(kid), 5000); // child is gone too (a zombie counts as dead)
  const e = ended(G('stopme'))[1]; assert.strictEqual(e.stopped, true);
  assert.ok(!sent.some(([c, p]) => c === 'game:failed' && p.id === G('stopme')));
  assert.deepStrictEqual(await ipc['launcher:stop']({}, G('stopme')), { ok: false, error: 'not_running' });
  // demo fake emulator (sleeps 6s) can also be stopped
  const demoEmu = path.join(demo, 'fake-emu.sh'); addGame('demo', demoEmu);
  assert.ok(launcher.launch(G('demo')).ok);
  assert.strictEqual((await launcher.stop(G('demo'))).ok, true);
  await waitFor(() => ended(G('demo')));
});

test('stop rejects bad ids; handlers validate args', async () => {
  assert.deepStrictEqual(await ipc['launcher:stop']({}, { x: 1 }), { ok: false, error: 'game_not_found' });
  assert.strictEqual((await ipc['sessions:list']({}, { gameId: 5 })).ok, false);
  assert.strictEqual((await ipc['launcher:log']({}, { id: {} })).ok, false);
  assert.deepStrictEqual(launcher.launch('nope'), { ok: false, error: 'game_not_found' });
});

test('stats per game and per week', () => {
  const d = (s) => new Date(s).getTime();
  const rows = [
    { id: 'a', start: d('2026-11-23T10:00:00'), end: d('2026-11-23T11:00:00') },
    { id: 'a', start: d('2026-11-26T10:00:00'), end: d('2026-11-26T10:30:00') },
    { id: 'b', start: d('2026-11-16T10:00:00'), end: d('2026-11-16T10:10:00'), failed: true },
  ];
  const st = sessions.computeStats(rows, { now: d('2026-11-27T12:00:00') });
  assert.strictEqual(st.total.seconds, 5400 + 600);
  assert.deepStrictEqual(st.perGame.map(g => [g.id, g.seconds]), [['a', 5400], ['b', 600]]);
  assert.deepStrictEqual(st.perWeek.map(w => [w.week, w.seconds]), [['2026-11-16', 600], ['2026-11-23', 5400]]);
  assert.strictEqual(sessions.computeStats(rows, { gameId: 'b' }).perGame.length, 1);
});

test('launch.log stays under 1 MB and keeps newest lines', () => {
  const big = 'y'.repeat(1500);
  for (let i = 0; i < 1200; i++) sessions.appendLog('logt', 'out', `${i} ${big}`);
  sessions.appendLog('logt', 'out', 'LAST-LINE');
  assert.ok(fs.statSync(sessions.logFile()).size <= sessions.LOG_MAX);
  const l = sessions.readLog({ id: 'logt', lines: 1 });
  assert.strictEqual(l[0].text, 'LAST-LINE');
});

test('spawn failure reports reason', async () => {
  addGame('bad', path.join(root, 'noexec.txt')); fs.writeFileSync(path.join(root, 'noexec.txt'), 'x', { mode: 0o644 });
  const r = launcher.launch(G('bad'));
  await waitFor(() => sent.find(([c, p]) => c === 'game:failed' && p.id === G('bad')));
  const f = sent.find(([c, p]) => c === 'game:failed' && p.id === G('bad'));
  assert.ok(f && /Could not start/.test(f[1].reason));
});

test('failReason formats', () => {
  assert.strictEqual(sessions.failReason({ code: 3, secs: 2, lastLine: 'oops' }), 'Exited with code 3 after 2s: oops');
  assert.match(sessions.failReason({ signal: 'SIGSEGV' }), /SIGSEGV/);
});

test('launch/exit updates library meta in place (no full rescan)', { skip: !posix }, async () => {
  addGame('inplace', sh('inplace.sh', 'sleep 1.2; exit 0'));
  const before = ctx.games.find(g => g.id === G('inplace'));
  const playsBefore = before.plays;
  assert.ok(launcher.launch(G('inplace')).ok);
  const during = ctx.games.find(g => g.id === G('inplace'));
  assert.strictEqual(during, before);           // same object: no rescan rebuilt the library
  assert.strictEqual(during.plays, playsBefore + 1);
  await waitFor(() => ended(G('inplace')));
  const after = ctx.games.find(g => g.id === G('inplace'));
  assert.strictEqual(after, before);
  assert.ok(after.seconds >= 1);
  assert.ok(after.last > 0);
});

test('multi-disc: boot override launches the requested disc, bad boot falls back to the playlist', { skip: !posix }, async () => {
  const d2 = path.join(romsDir, 'Multi (Disc 2).cue'); fs.writeFileSync(d2, 'x');
  const d1 = path.join(romsDir, 'Multi (Disc 1).cue'); fs.writeFileSync(d1, 'x');
  const g = scan().find(x => x.title === 'Multi');
  assert.ok(g && Array.isArray(g.discs) && g.discs.length === 2);
  ctx.store.meta[g.id] = Object.assign(ctx.store.meta[g.id] || {}, { exe: sh('multi.sh', 'sleep 1.1; exit 0') });
  scan();
  const r = launcher.launch(g.id, { boot: d2 });
  assert.ok(r.ok);
  assert.ok(r.command.includes(d2), 'requested disc is the boot argument'); // -f may follow it when fullscreen is on
  await waitFor(() => ended(g.id));
  const r2 = launcher.launch(g.id, { boot: path.join(romsDir, 'nope.cue') });
  assert.ok(r2.command.includes(g.path), 'not a listed disc: the playlist boots');
  await waitFor(() => sent.filter(([c, p]) => c === 'game:ended' && p.id === g.id).length >= 2);
});

test('rollback: a freshly updated core that kills the game at startup is rolled back and the game starts again', { skip: !posix }, async () => {
  const core = path.join(root, 'cores', 'mednafen_psx_hw_libretro.dll');
  fs.writeFileSync(core, 'BAD-NEW-CORE'); fs.writeFileSync(core + '.prev', 'GOOD-OLD-CORE');
  addGame('rollme', sh('rollme.sh', 'if grep -q BAD "$2"; then echo "core crashed" >&2; sleep 1; exit 1; fi\nsleep 1.5; exit 0'));
  sessions.addSession({ id: G('rollme'), start: Date.now() - 7200000, end: Date.now() - 3600000, exitCode: 0, failed: false }); // it ran fine before the update
  assert.ok(launcher.launch(G('rollme')).ok);
  await waitFor(() => sent.some(([c, p]) => c === 'core:rolledback'));
  assert.strictEqual(fs.readFileSync(core, 'utf8'), 'GOOD-OLD-CORE');
  assert.ok(!fs.existsSync(core + '.prev'));
  await waitFor(() => sessions.list({ gameId: G('rollme') }).some(s => s.failed === false && s.exitCode === 0));
  assert.ok(!sent.some(([c, p]) => c === 'game:failed' && p.id === G('rollme')), 'no failure shown to the user');
  const st = JSON.parse(fs.readFileSync(path.join(process.env.GH_USERDATA, 'core-updates.json'), 'utf8'));
  assert.ok(st.bad && st.bad['mednafen_psx_hw_libretro.dll'], 'bad build remembered');
  fs.writeFileSync(core, 'x');
});

test('rollback does not trigger when the game never ran fine before (a bad ROM must not cost a good core)', { skip: !posix }, async () => {
  const core = path.join(root, 'cores', 'mednafen_psx_hw_libretro.dll');
  fs.writeFileSync(core, 'BAD'); fs.writeFileSync(core + '.prev', 'GOOD');
  addGame('badrom', sh('badrom.sh', 'sleep 1; exit 1'));
  assert.ok(launcher.launch(G('badrom')).ok);
  await waitFor(() => sent.some(([c, p]) => c === 'game:failed' && p.id === G('badrom')));
  assert.strictEqual(fs.readFileSync(core, 'utf8'), 'BAD');
  fs.rmSync(core + '.prev', { force: true }); fs.writeFileSync(core, 'x');
});

test('rollback does not trigger for an old core (core is not the suspect)', { skip: !posix }, async () => {
  const core = path.join(root, 'cores', 'mednafen_psx_hw_libretro.dll');
  fs.writeFileSync(core, 'BAD'); fs.writeFileSync(core + '.prev', 'GOOD');
  const old = new Date(Date.now() - 10 * 86400000); fs.utimesSync(core, old, old);
  addGame('noroll', sh('noroll.sh', 'sleep 1; exit 1'));
  assert.ok(launcher.launch(G('noroll')).ok);
  await waitFor(() => sent.some(([c, p]) => c === 'game:failed' && p.id === G('noroll')));
  assert.strictEqual(fs.readFileSync(core, 'utf8'), 'BAD');
  fs.rmSync(core + '.prev', { force: true }); fs.writeFileSync(core, 'x');
});
