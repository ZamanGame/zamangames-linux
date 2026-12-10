// Where a real frame rate can come from on Linux.
//
// Windows reads frame times from Microsoft's PresentMon. There is no PresentMon on Linux, and the
// usual Linux tools do not report frames either: nvidia-smi and radeontop report GPU load, memory
// and clocks, not fps. The one widely used source that does report per-frame numbers is MangoHud,
// a Vulkan/OpenGL layer that can log a CSV with fps and frame time for each frame.
//
// So this module never invents a number. It reports which sources exist on this machine, and says
// plainly why the others cannot be used. A caller that gets no usable source must say "not
// available here" instead of showing a made-up figure.
const { spawnSync } = require('child_process');

// `run` is injectable so the detection can be tested without the real machine.
function haveBinary(name, run) {
  try {
    const r = run ? run(name) : spawnSync('sh', ['-c', 'command -v ' + name], { encoding: 'utf8', timeout: 3000 });
    return !!(r && r.status === 0 && String(r.stdout || '').trim());
  } catch { return false; }
}

function sessionKind(env = process.env) {
  if (env.WAYLAND_DISPLAY) return 'wayland';
  if (env.DISPLAY) return 'x11';
  return 'unknown';
}

// The honest table: every source we know about, whether it is here, and whether it can give fps.
function detect(opts = {}) {
  const env = opts.env || process.env;
  const run = opts.run;
  const sources = [];
  sources.push({
    id: 'mangohud',
    fps: true,
    available: haveBinary('mangohud', run),
    why: 'MangoHud logs fps and frame time per frame; it is the only common Linux source that reports frames',
  });
  sources.push({
    id: 'retroarch-network',
    fps: false,
    available: true,
    why: 'RetroArch\'s network command interface reports the running core and state, not a frame rate; useful for knowing what is running, not for measuring it',
  });
  sources.push({
    id: 'nvidia-smi',
    fps: false,
    available: haveBinary('nvidia-smi', run),
    why: 'reports GPU load, memory and clocks; it has no frame counter',
  });
  sources.push({
    id: 'radeontop',
    fps: false,
    available: haveBinary('radeontop', run),
    why: 'reports GPU utilization; it has no frame counter',
  });
  const usable = sources.filter((s) => s.available && s.fps).map((s) => s.id);
  return {
    session: sessionKind(env),
    sources,
    usable,
    note: usable.length
      ? 'قياس الفريمات متاح بـ' + usable.join(', ')
      : 'مفيش مصدر قياس فريمات على الجهاز ده: MangoHud مش متثبت، ومفيش أداة لينكس تانية بتقرا الفريمات. الأرقام مش هتتولد من غير مصدر.',
  };
}

module.exports = { detect, haveBinary, sessionKind };
