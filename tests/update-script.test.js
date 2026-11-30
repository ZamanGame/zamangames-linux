const test = require('node:test'); const assert = require('node:assert');
const { buildPortableScript } = require('../main/handlers/update-download');
const S = buildPortableScript({ pid: 4242, appDir: 'C:\\Temp\\zgwork\\app', exeDir: 'D:\\ZamanGames', workDir: 'C:\\Temp\\zgwork' }).join('\r\n');
test('portable swap script excludes user folders by full path, never the bare name', () => {
  assert.ok(S.includes('/XD "D:\\ZamanGames\\Data" "D:\\ZamanGames\\Emulators" "D:\\ZamanGames\\BIOS"'));
  assert.ok(!/\/XD Data/.test(S), 'a bare Data would also match resources\\app\\data');
});
test('portable swap script backs up, restores on failure and relaunches', () => {
  assert.ok(S.indexOf('/MIR') < S.indexOf('robocopy "C:\\Temp\\zgwork\\app"'), 'backup happens before the copy');
  assert.ok(/if errorlevel 8 goto failed/.test(S));
  const failed = S.slice(S.indexOf(':failed'));
  assert.ok(/robocopy "D:\\ZamanGames\\resources\\app\.bak" "D:\\ZamanGames\\resources\\app" \/MIR/.test(failed), 'restore');
  assert.ok(/start "" "D:\\ZamanGames\\ZamanGames\.exe"/.test(failed), 'old version starts again');
  assert.ok(/\/R:2 \/W:1/.test(S), 'bounded retries on locked files');
});

test('script switches cmd to UTF-8 first and keeps a non-Latin install path byte-exact', () => {
  const lines = buildPortableScript({ pid: 1, appDir: 'C:\\Temp\\zgwork\\app', exeDir: 'D:\\العاب\\ZamanGames', workDir: 'C:\\Temp\\zgwork' });
  assert.strictEqual(lines[0], '@echo off');
  assert.ok(/^chcp 65001 >nul/.test(lines[1]));
  const txt = lines.join('\r\n');
  assert.ok(txt.includes('D:\\العاب\\ZamanGames\\resources\\app'));
  assert.strictEqual(Buffer.from(txt, 'utf8').toString('utf8'), txt);
  assert.ok(!txt.startsWith('\uFEFF'));
});
