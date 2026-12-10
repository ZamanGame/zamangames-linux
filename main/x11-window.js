// Bringing the emulator's own window to the front on Linux - best effort, X11 only.
//
// On his Windows machine RetroArch started, kept running, and stayed minimized: he saw his desktop and
// had to click the task bar himself. Windows solves that with SetForegroundWindow through PowerShell.
// On Linux the equivalent is xdotool or wmctrl, and both talk to the X server only. On Wayland a normal
// client cannot raise another application's window and there is no supported way to do it from here, so
// this module reports the session it found, uses the tool that exists, and says plainly when it cannot.
// Nothing here invents a success: every result carries `ok` plus the reason.
const { spawnSync } = require('child_process');

// Milliseconds after spawn for each try: the window appears a few hundred milliseconds after the
// emulator starts, and a slow first boot can take seconds.
const ATTEMPTS = [800, 1200, 2000, 4000];

function sessionKind(env = process.env) {
  if (env.WAYLAND_DISPLAY) return 'wayland';
  if (env.DISPLAY) return 'x11';
  return 'unknown';
}

function haveTool(name, run) {
  try {
    const r = run ? run(name) : spawnSync('sh', ['-c', 'command -v ' + name], { encoding: 'utf8', timeout: 3000 });
    return !!(r && r.status === 0 && String(r.stdout || '').trim());
  } catch { return false; }
}

// The command that raises one pid's window, or a plain reason why it cannot be done here.
// wmctrl cannot select a window by pid, so on a machine with only wmctrl the caller must supply the
// window title (readTitle below gets it).
function planFocus(pid, opts = {}) {
  const session = opts.session || sessionKind();
  if (session === 'wayland') return { ok: false, why: 'wayland: a normal client cannot raise another application\'s window' };
  if (session !== 'x11') return { ok: false, why: 'no X display in this session' };
  if (!Number.isInteger(pid) || pid <= 0) return { ok: false, why: 'no process id' };
  const tools = opts.tools || [];
  if (tools.includes('xdotool')) {
    return { ok: true, tool: 'xdotool', cmd: ['xdotool', 'search', '--onlyvisible', '--pid', String(pid), 'windowactivate', '--sync'] };
  }
  if (tools.includes('wmctrl') && opts.title) {
    return { ok: true, tool: 'wmctrl', cmd: ['wmctrl', '-a', String(opts.title)] };
  }
  return { ok: false, why: tools.includes('wmctrl') ? 'wmctrl needs the window title, and none was read yet' : 'neither xdotool nor wmctrl is installed' };
}

// Raise the window, retrying on the attempts schedule. `run(cmd)` and `wait(ms)` are injectable so the
// retry logic can be tested without a display.
function focusWindow(pid, opts = {}) {
  const plan = planFocus(pid, opts);
  if (!plan.ok) return Promise.resolve({ ok: false, why: plan.why, attempts: 0 });
  const run = opts.run || ((cmd) => spawnSync(cmd[0], cmd.slice(1), { encoding: 'utf8', timeout: 5000 }));
  const wait = opts.wait || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const attempts = opts.attempts || ATTEMPTS;
  let i = 0;
  const tryOnce = () => {
    if (i >= attempts.length) return { ok: false, why: 'the window never appeared', attempts: i };
    const delay = attempts[i++];
    return wait(delay).then(() => {
      let r;
      try { r = run(plan.cmd); } catch { r = { status: 1 }; }
      if (r && r.status === 0) return { ok: true, tool: plan.tool, attempts: i };
      return tryOnce();
    });
  };
  return Promise.resolve().then(tryOnce);
}

// The window title for a pid, used by the wmctrl route and by anything that needs to know whether the
// emulator's window exists at all. Returns '' when there is none.
function readTitle(pid, opts = {}) {
  const session = opts.session || sessionKind();
  if (session !== 'x11' || !Number.isInteger(pid) || pid <= 0) return '';
  const tools = opts.tools || [];
  const run = opts.run || ((cmd) => spawnSync(cmd[0], cmd.slice(1), { encoding: 'utf8', timeout: 5000 }));
  try {
    if (tools.includes('xdotool')) {
      const r = run(['xdotool', 'search', '--onlyvisible', '--pid', String(pid), 'getwindowname']);
      const out = String((r && r.stdout) || '').trim().split('\n')[0];
      return out || '';
    }
    if (tools.includes('wmctrl')) {
      const r = run(['wmctrl', '-lp']);
      for (const line of String((r && r.stdout) || '').split('\n')) {
        const cols = line.trim().split(/\s+/);
        if (cols.length >= 5 && Number(cols[2]) === pid) return cols.slice(4).join(' ');
      }
    }
  } catch { /* treat as no window */ }
  return '';
}

module.exports = { planFocus, focusWindow, readTitle, sessionKind, haveTool, ATTEMPTS };
