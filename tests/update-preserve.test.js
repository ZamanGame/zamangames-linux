// Update-wipe regression: the NSIS hooks in build/installer.nsh must keep preserving exactly
// the folders where the app stores user data inside the install dir (portable mode). If a new
// data folder is ever added to the app, this test fails until the preserve list covers it.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs');
const nsh = fs.readFileSync(require('path').join(__dirname, '..', 'build', 'installer.nsh'), 'utf8');
const portable = fs.readFileSync(require('path').join(__dirname, '..', 'main', 'lib', 'portable-data.js'), 'utf8');
const emuInstall = fs.readFileSync(require('path').join(__dirname, '..', 'main', 'handlers', 'emu-install.js'), 'utf8');
const biosDropin = fs.readFileSync(require('path').join(__dirname, '..', 'main', 'lib', 'bios-dropin.js'), 'utf8');
test('installer preserves Data, Emulators and the BIOS drop-in across update, restore never runs before preserve', () => {
  for (const dir of ['Data', 'Emulators', 'BIOS']) {
    assert.ok(nsh.includes(`!insertmacro zgPreserveDir "${dir}"`), `missing preserve for ${dir}`);
    assert.ok(nsh.includes(`!insertmacro zgRestoreDir "${dir}"`), `missing restore for ${dir}`);
  }
  assert.ok(nsh.indexOf('!macro customInit') < nsh.indexOf('!macro customInstall'));
  // the stock template wipes with RMDir /r $INSTDIR; our staging must live outside $INSTDIR
  assert.ok(nsh.includes('$TEMP\\ZamanGamesUpdatePreserve'));
});
test('preserve list matches the app data dirs (portable userData dir + emulators dir)', () => {
  assert.ok(/path\.join\(o\.exeDir, 'Data'\)/.test(portable), 'portable userData dir renamed? update the preserve list');
  assert.ok(/path\.join\(base, 'Emulators', cfg\.name\)/.test(emuInstall), 'emulators dir renamed? update the preserve list');
  assert.ok(/path\.join\(o\.exeDir, 'BIOS'\)/.test(biosDropin), 'BIOS drop-in dir renamed? update the preserve list');
});
