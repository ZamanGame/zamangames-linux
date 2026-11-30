// Windows prerequisites (read-only): is the Microsoft Visual C++ v14 x64 runtime installed?
// Registry key documented by Microsoft: HKLM\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64 (values Major, Minor, Version).
// https://learn.microsoft.com/en-us/cpp/windows/redistributing-visual-cpp-files
const { execFile } = require('child_process');
const KEY = 'HKLM\\SOFTWARE\\Microsoft\\VisualStudio\\14.0\\VC\\Runtimes\\x64';
const parseMajor = (out) => { const m = /Major\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(String(out)); return m ? parseInt(m[1], 16) : 0; };
function vcStatus() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve({ platform: process.platform, vcOk: true, applicable: false });
    execFile('reg', ['query', KEY, '/v', 'Major', '/reg:64'], { windowsHide: true, timeout: 5000 }, (err, out) => {
      const major = err ? 0 : parseMajor(out);
      resolve({ platform: 'win32', applicable: true, vcOk: major >= 14, major });
    });
  });
}
exports.parseMajor = parseMajor; exports.vcStatus = vcStatus;
exports.register = (ipcMain) => { ipcMain.handle('zg:winreq', () => vcStatus()); };
