// MangoHud log -> the numbers a performance card can honestly show.
//
// MangoHud writes a CSV where the header names the columns (fps, frametime, cpu_load, gpu_load, ...)
// and every row is one sampled frame. Column order is not fixed across MangoHud versions and the
// user can change the field list, so the parser reads the header instead of assuming positions.
// Pure: text in, numbers out. No file reading, no spawning, so it is fully testable.
//
// What it reports, and why these three:
//   avgFps        the average over the whole log;
//   lowFps        the 1% low: the average of the slowest 1% of frames, which is what stutter feels
//                 like and what an average hides;
//   p95FrameMs    the 95th percentile frame time, the same tail as a number in milliseconds.
function parseCsv(text) {
  const lines = String(text || '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return null;
  const header = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const iFps = header.indexOf('fps');
  const iMs = header.indexOf('frametime');
  if (iFps < 0 && iMs < 0) return null;
  const fps = [];
  const ms = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(',');
    if (iFps >= 0) { const v = Number(cells[iFps]); if (Number.isFinite(v) && v > 0) fps.push(v); }
    if (iMs >= 0) { const v = Number(cells[iMs]); if (Number.isFinite(v) && v > 0) ms.push(v); }
  }
  if (!fps.length && !ms.length) return null;
  const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const pct = (a, p) => { const b = [...a].sort((x, y) => x - y); const i = Math.min(b.length - 1, Math.max(0, Math.floor((p / 100) * b.length))); return b[i]; };
  const out = { frames: Math.max(fps.length, ms.length) };
  if (fps.length) {
    out.avgFps = Math.round(avg(fps) * 10) / 10;
    const slow = [...fps].sort((a, b) => a - b).slice(0, Math.max(1, Math.round(fps.length * 0.01)));
    out.lowFps = Math.round(avg(slow) * 10) / 10;
  }
  if (ms.length) out.p95FrameMs = Math.round(pct(ms, 95) * 100) / 100;
  return out;
}

// The one-line verdict a card shows next to the numbers.
function verdict(stats) {
  if (!stats || !stats.avgFps) return 'no_measurement';
  if (stats.avgFps >= 58 && (stats.lowFps == null || stats.lowFps >= 50)) return 'smooth';
  if (stats.avgFps >= 45) return 'playable';
  return 'slow';
}

module.exports = { parseCsv, verdict };
