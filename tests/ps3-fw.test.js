const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const { detect } = require('../main/handlers/ps3-fw');
test('ps3 firmware: detected only when dev_flash is filled next to rpcs3.exe', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'fw-')); const exe = path.join(d, 'rpcs3.exe'); fs.writeFileSync(exe, 'x');
  assert.deepEqual(detect(exe), { rpcs3: true, installed: false });
  fs.mkdirSync(path.join(d, 'dev_flash', 'sys'), { recursive: true }); fs.writeFileSync(path.join(d, 'dev_flash', 'sys', 'a'), '1');
  assert.equal(detect(exe).installed, true); assert.deepEqual(detect(null), { rpcs3: false, installed: false });
});
