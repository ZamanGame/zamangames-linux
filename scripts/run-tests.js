// Cross-platform test runner: cmd.exe does not expand globs, and Node 20 does not either.
const fs = require('fs'); const path = require('path'); const { spawnSync } = require('child_process');
// i18n ar/en parity first: a missing key renders as literal "undefined" in the UI.
const lint = spawnSync(process.execPath, [path.join(__dirname, 'check-i18n.js')], { stdio: 'inherit' });
if (lint.status !== 0) process.exit(1);
const dir = path.join(__dirname, '..', 'tests');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.test.js')).sort().map(f => path.join('tests', f));
// Serial file execution: several tests measure real timing/cleanup (async scan responsiveness,
// no leftover temp files). Concurrent test processes made those assertions flaky on CI/Windows.
const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...files], { stdio: 'inherit', cwd: path.join(__dirname, '..') });
process.exit(r.status === null ? 1 : r.status);
