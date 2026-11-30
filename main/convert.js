// CHD conversion through chdman, the official MAME tool (pinned download, SHA-256 verified,
// same as every other tool we install). Converts the user's own disc images (ISO/CUE/GDI/BIN)
// to CHD next to the original file. The source file is never modified or deleted.
// chdman docs: https://docs.mamedev.org/tools/chdman.html (createcd for CD images, createdvd for DVD).
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const CD_EXTS = ['.cue', '.gdi', '.toc', '.bin'];
const DVD_EXTS = ['.iso'];

// createcd for CD-based images (PS1, Dreamcast, Sega CD, PS2 CD titles),
// createdvd for DVD images (most PS2 games). GDI always means a Dreamcast CD.
function detectMode(file) {
  const ext = path.extname(String(file || '')).toLowerCase();
  if (CD_EXTS.includes(ext)) return 'createcd';
  if (DVD_EXTS.includes(ext)) return 'createdvd';
  return null;
}

function accept(file) { return detectMode(file) !== null; }

// The CHD goes next to the source with the same base name; an existing file is never
// overwritten - "game (2).chd", "game (3).chd" and so on.
function outPathFor(input, existsFn) {
  const exists = existsFn || fs.existsSync;
  const dir = path.dirname(input);
  const base = path.basename(input, path.extname(input));
  let out = path.join(dir, base + '.chd');
  let n = 1;
  while (exists(out)) { n += 1; out = path.join(dir, `${base} (${n}).chd`); }
  return out;
}

function buildArgs(mode, input, out) {
  if (mode !== 'createcd' && mode !== 'createdvd') throw new Error('bad mode');
  return [mode, '-i', input, '-o', out];
}

// chdman prints "Compressing, 12.5% complete... (ratio=...)" while it works.
function parseProgress(line) {
  const m = /(\d+(?:\.\d+)?)%\s*complete/i.exec(String(line || ''));
  return m ? Math.min(100, Math.max(0, parseFloat(m[1]))) : null;
}

// One conversion. opts: { chdman, input, mode?, out?, onProgress(pct), signal }.
// Resolves { ok, out?, error?, reason? }. Never throws for expected failures.
function convert(opts) {
  return new Promise((resolve) => {
    const input = opts && opts.input;
    const mode = (opts && opts.mode) || detectMode(input);
    if (!opts || !opts.chdman || !fs.existsSync(opts.chdman)) return resolve({ ok: false, error: 'no_chdman' });
    if (!input || !fs.existsSync(input)) return resolve({ ok: false, error: 'no_input' });
    if (!mode) return resolve({ ok: false, error: 'bad_type' });
    const out = opts.out || outPathFor(input);
    let child;
    try {
      child = spawn(opts.chdman, buildArgs(mode, input, out), { windowsHide: true });
    } catch { return resolve({ ok: false, error: 'spawn' }); }
    let tail = '';
    const onData = (buf) => {
      const text = buf.toString('utf8');
      tail = (tail + text).slice(-4000);
      const lines = text.split(/\r?\n/);
      for (const ln of lines) {
        const pct = parseProgress(ln);
        if (pct !== null && opts.onProgress) { try { opts.onProgress(pct); } catch { /* listener */ } }
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    if (opts.signal) {
      if (opts.signal.aborted) { child.kill(); return resolve({ ok: false, error: 'cancelled' }); }
      opts.signal.addEventListener('abort', () => { try { child.kill(); } catch { /* gone */ } }, { once: true });
    }
    child.on('error', () => resolve({ ok: false, error: 'spawn' }));
    child.on('close', (code) => {
      if (opts.signal && opts.signal.aborted) { try { fs.unlinkSync(out); } catch { /* partial */ } return resolve({ ok: false, error: 'cancelled' }); }
      if (code !== 0) {
        try { fs.unlinkSync(out); } catch { /* partial */ }
        const m = /error[:\s]+(.+)/i.exec(tail);
        return resolve({ ok: false, error: 'chdman_failed', reason: (m ? m[1] : tail.trim().split('\n').pop() || '').slice(0, 300) });
      }
      if (!fs.existsSync(out) || fs.statSync(out).size === 0) return resolve({ ok: false, error: 'empty_output' });
      if (opts.onProgress) { try { opts.onProgress(100); } catch { /* listener */ } }
      resolve({ ok: true, out });
    });
  });
}

module.exports = { detectMode, accept, outPathFor, buildArgs, parseProgress, convert, CD_EXTS, DVD_EXTS };
