const test = require('node:test'); const assert = require('node:assert'); const w = require('../main/handlers/winreq');
test('parses Major from reg query output', () => {
  assert.strictEqual(w.parseMajor('\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\VisualStudio\\14.0\\VC\\Runtimes\\x64\r\n    Major    REG_DWORD    0xe\r\n'), 14);
  assert.strictEqual(w.parseMajor(''), 0);
});
test('non-Windows reports not applicable', async () => { if (process.platform !== 'win32') { const r = await w.vcStatus(); assert.strictEqual(r.applicable, false); } });
