// CHD conversion: mode detection, output naming, progress parsing and the spawn wrapper,
// using a fake chdman driven through node so the tests run identically on Linux and Windows.
// No real disc images anywhere.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');

const FIX = (n) => path.join(__dirname, 'fixtures', n);
const ROUTE = {}; // marker path -> fake script; convert() spawns the marker, we run the script
const cp = require('child_process');
const realSpawn = cp.spawn;
cp.spawn = (cmd, args, opts) => {
  const script = ROUTE[cmd];
  return script ? realSpawn(process.execPath, [script, ...(args || [])], opts) : realSpawn(cmd, args, opts);
};
// must be required AFTER the spawn patch: convert.js captures spawn at module load
const conv = require('../main/convert');

function fakeChdman(dir, kind) {
  const marker = path.join(dir, 'fake-chdman-' + (kind || 'ok') + '.marker');
  fs.writeFileSync(marker, kind || 'ok'); // convert() checks the tool path exists
  ROUTE[marker] = FIX(kind === 'fail' ? 'fake-chdman-fail.js' : kind === 'slow' ? 'fake-chdman-slow.js' : 'fake-chdman.js');
  return marker;
}

test('detectMode: cue/gdi/toc/bin are CD, iso is DVD, anything else rejected', () => {
  for (const f of ['a.cue', 'b.GDI', 'c.toc', 'd.bin']) assert.equal(conv.detectMode(f), 'createcd', f);
  assert.equal(conv.detectMode('e.iso'), 'createdvd');
  for (const f of ['f.chd', 'g.exe', 'h.zip', '', null]) assert.equal(conv.detectMode(f), null, String(f));
  assert.equal(conv.accept('x.cue'), true); assert.equal(conv.accept('x.chd'), false);
});

test('outPathFor: same folder, same base, never overwrites', () => {
  const base = path.join('roms', 'ps2');
  const exists = new Set([path.join(base, 'game.chd'), path.join(base, 'game (2).chd')]);
  assert.equal(conv.outPathFor(path.join(base, 'game.iso'), (p) => exists.has(p)), path.join(base, 'game (3).chd'));
  assert.equal(conv.outPathFor(path.join(base, 'other.iso'), (p) => exists.has(p)), path.join(base, 'other.chd'));
});

test('buildArgs and parseProgress', () => {
  assert.deepEqual(conv.buildArgs('createcd', path.join('in', 'a.cue'), path.join('out', 'a.chd')), ['createcd', '-i', path.join('in', 'a.cue'), '-o', path.join('out', 'a.chd')]);
  assert.throws(() => conv.buildArgs('nope', 'a', 'b'));
  assert.equal(conv.parseProgress('Compressing, 12.5% complete... (ratio=40.0%)'), 12.5);
  assert.equal(conv.parseProgress('Compressing, 99% complete...'), 99);
  assert.equal(conv.parseProgress('Input:   a.cue'), null);
  assert.equal(conv.parseProgress('Compressing, 250% complete...'), 100);
});

test('convert: success path reports progress and returns the output', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cnv-'));
  const bin = fakeChdman(d);
  const input = path.join(d, 'game.cue'); fs.writeFileSync(input, 'cue');
  const pcts = [];
  const r = await conv.convert({ chdman: bin, input, onProgress: (p) => pcts.push(p) });
  assert.equal(r.ok, true);
  assert.equal(r.out, path.join(d, 'game.chd'));
  assert.ok(fs.existsSync(r.out));
  assert.deepEqual(pcts, [12.5, 87, 100]);
});

test('convert: respects a chosen output name and mode override', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cnv-'));
  const bin = fakeChdman(d);
  const input = path.join(d, 'game.iso'); fs.writeFileSync(input, 'iso');
  const out = path.join(d, 'picked.chd');
  const r = await conv.convert({ chdman: bin, input, out, mode: 'createcd' });
  assert.equal(r.ok, true); assert.equal(r.out, out); assert.ok(fs.existsSync(out));
});

test('convert: chdman failure deletes the partial output and carries the reason', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cnv-'));
  const bin = fakeChdman(d, 'fail');
  const input = path.join(d, 'bad.cue'); fs.writeFileSync(input, 'cue');
  const r = await conv.convert({ chdman: bin, input });
  assert.equal(r.ok, false); assert.equal(r.error, 'chdman_failed');
  assert.match(r.reason, /broken image/);
  assert.ok(!fs.existsSync(path.join(d, 'bad.chd')));
});

test('convert: cancel kills the run and removes the partial file', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cnv-'));
  const bin = fakeChdman(d, 'slow');
  const input = path.join(d, 'game.cue'); fs.writeFileSync(input, 'cue');
  const ctrl = new AbortController();
  const p = conv.convert({ chdman: bin, input, signal: ctrl.signal });
  setTimeout(() => ctrl.abort(), 100);
  const r = await p;
  assert.equal(r.ok, false); assert.equal(r.error, 'cancelled');
  assert.ok(!fs.existsSync(path.join(d, 'game.chd')));
});

test('convert: missing tool or input are clean errors, never throws', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cnv-'));
  const input = path.join(d, 'game.cue'); fs.writeFileSync(input, 'cue');
  assert.equal((await conv.convert({ chdman: path.join(d, 'none'), input })).error, 'no_chdman');
  assert.equal((await conv.convert({ chdman: fakeChdman(d), input: path.join(d, 'none.cue') })).error, 'no_input');
  const txt = path.join(d, 'game.txt'); fs.writeFileSync(txt, 'not a disc');
  assert.equal((await conv.convert({ chdman: fakeChdman(d), input: txt })).error, 'bad_type');
});

// --- handler: pick/start/cancel wired over a fake ipcMain ---
test('handler: start converts with the configured chdman and rescans inside romsDir', async () => {
  const h = require('../main/handlers/convert');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cnvh-'));
  const bin = fakeChdman(d);
  const romsDir = path.join(d, 'roms', 'ps2'); fs.mkdirSync(romsDir, { recursive: true });
  const input = path.join(romsDir, 'game.cue'); fs.writeFileSync(input, 'cue');
  const handles = {};
  const ipc = { handle: (ch, fn) => { handles[ch] = fn; } };
  const api = { ctx: { store: { settings: { emulators: { chdman: { path: bin } }, systems: { ps2: { romsDir } } } }, win: null } };
  require.cache[require.resolve('electron')] = { id: 'electron', filename: 'electron', loaded: true, exports: { dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) } } };
  h.register(ipc, api);
  const st = await handles['zg:convert-status']();
  assert.equal(st.chdman, bin);
  const noTool = await handles['zg:convert-start'](null, { input });
  assert.equal(noTool.ok, true);
  assert.ok(fs.existsSync(path.join(romsDir, 'game.chd')));
  const again = await handles['zg:convert-start'](null, { input });
  assert.equal(again.ok, true); assert.equal(again.out, path.join(romsDir, 'game (2).chd'));
});

test('handler: refuses without a configured chdman and validates input', async () => {
  const h = require('../main/handlers/convert');
  const handles = {};
  const ipc = { handle: (ch, fn) => { handles[ch] = fn; } };
  const api = { ctx: { store: { settings: {} }, win: null } };
  h.register(ipc, api);
  assert.equal((await handles['zg:convert-status']()).chdman, null);
  assert.equal((await handles['zg:convert-start'](null, { input: path.join('tmp', 'x.cue') })).error, 'no_chdman');
  assert.equal((await handles['zg:convert-start'](null, {})).error, 'no_input');
});
