// Platform naming for the non-Windows editions (Linux test builds). Windows output is
// unchanged: every helper returns its input for win32. System definitions keep the Windows
// core name (xxx_libretro.dll); this maps it to the file the libretro buildbot ships for the
// running platform (.so on Linux).
const CORE_EXT = { win32: '.dll', linux: '.so' };

// Linux keeps Windows-style names unless ZG_LINUX_NATIVE=1: the Linux test layout (and the unit
// tests) use renamed .dll cores, so the extension only switches with ZG_LINUX_NATIVE=1.
function effective(platform) {
  const p = platform || process.platform;
  return p === 'linux' && !process.env.ZG_LINUX_NATIVE ? 'win32' : p;
}
function coreExt(platform) { return CORE_EXT[effective(platform)] || '.so'; }

function coreFile(name, platform) {
  if (!name) return name;
  const ext = coreExt(platform);
  return ext === '.dll' ? name : String(name).replace(/\.dll$/i, ext);
}

function exeName(base, platform) {
  return effective(platform) === 'win32' ? base + '.exe' : base;
}

const isCoreFile = (f, platform) => new RegExp('_libretro\\' + coreExt(platform) + '$', 'i').test(f);

// Where RetroArch keeps retroarch.cfg when it is not next to the executable.
// win32 keeps the existing %APPDATA%\\RetroArch lookup unchanged.
function retroarchConfigDirs(env = process.env, platform) {
  const path = require('path');
  const p = effective(platform);
  if (p === 'win32') return env.APPDATA ? [path.join(env.APPDATA, 'RetroArch')] : [];
  const home = env.HOME || '';
  if (!home) return [];
  return [path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'retroarch')];
}

module.exports = { retroarchConfigDirs, coreExt, coreFile, exeName, isCoreFile };
