// Hardware audit: a literal thread count below what the CPU has is repaired, never shipped.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const H = require('../main/hw-audit');

function tmpCfg(text) {
  const f = path.join(os.tmpdir(), 'zg-core-opts-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.cfg');
  fs.writeFileSync(f, text);
  return f;
}

test('hw-audit: auto and 0 are never touched, a literal 1 on a multi-core CPU is', () => {
  assert.strictEqual(H.isTooLow('0', 8), false);
  assert.strictEqual(H.isTooLow('auto', 8), false);
  assert.strictEqual(H.isTooLow('', 8), false);
  assert.strictEqual(H.isTooLow('1', 8), true);
  assert.strictEqual(H.isTooLow('1', 1), false);   // a single-core machine: nothing to fix
  assert.strictEqual(H.isTooLow('4', 8), false);   // a deliberate cap is the user's call
});

test('hw-audit: a pinned thread count is replaced with Auto and the file is written once', () => {
  const f = tmpCfg('rpcs3_llvm_threads = "1"\nrpcs3_shader_compiler_threads = "1"\n');
  const r = H.auditCoreOptions(f, 16);
  assert.strictEqual(r.changed, true);
  const after = fs.readFileSync(f, 'utf8');
  assert.match(after, /rpcs3_llvm_threads = "0"/);
  assert.match(after, /rpcs3_shader_compiler_threads = "auto"/);
  assert.strictEqual(H.auditCoreOptions(f, 16).changed, false); // idempotent
  fs.unlinkSync(f);
});

test('hw-audit: dry run reports the repair without touching the file', () => {
  const f = tmpCfg('rpcs3_llvm_threads = "1"\n');
  const r = H.auditCoreOptions(f, 8, { dryRun: true });
  assert.strictEqual(r.changed, true);
  assert.match(fs.readFileSync(f, 'utf8'), /rpcs3_llvm_threads = "1"/);
  fs.unlinkSync(f);
});

test('hw-audit: a missing config is reported, never created', () => {
  const r = H.auditCoreOptions(path.join(os.tmpdir(), 'zg-nope-' + Date.now() + '.cfg'), 8);
  assert.strictEqual(r.changed, false);
  assert.strictEqual(r.lines[0][1], 'no config file yet');
});

test('hw-audit: the table always reports the real core count and the precompilation rule', () => {
  const t = H.table();
  assert.strictEqual(t.cores, os.cpus().length);
  assert.ok(t.rows.some((r) => r[0] === 'CPU threads' && r[1] === String(os.cpus().length)));
  assert.ok(t.rows.some((r) => r[0] === 'rpcs3 precompilation' && r[1] === 'disabled'));
});
