// Cover front-crop: wraparound scans (back + spine + front in one wide image) make ugly
// cards - the card shows the whole strip squashed. This finds the front panel and caches
// a cropped copy; the original file is never touched.
//
// Split in two layers:
//   - analyze(width, height, bgra) is PURE (node --test runs it on synthetic bitmaps):
//     decides whether the image is a wraparound and where the front panel starts.
//   - cropToFront(file, destFile) is the thin Electron glue (nativeImage load/crop/save).
//
// Geometry: a folded-out case insert is back | spine | front, so the front panel is on
// the RIGHT. DVD-style inserts (PS2) are ~1.49:1 open vs ~0.72 for the front alone;
// Blu-ray-style (PS3) ~1.6:1. Anything under 1.35 is already a front-only image.
const MIN_WRAP_ASPECT = 1.35;
const MAX_WRAP_ASPECT = 2.2;   // wider than this is a banner or panorama, not a case insert
const FRONT_FALLBACK = 0.49;   // front panel fraction when no spine is detectable
const FRONT_MIN = 0.38, FRONT_MAX = 0.60; // sane bounds for the front fraction

// bgra: raw pixels (4 bytes/px, any channel order - only luminance spread is used).
// Returns { x, y, width, height } for the front panel, or null when this is not a
// wraparound scan (callers then keep the original as-is = "smart-fit").
function analyze(width, height, bgra) {
  if (!width || !height || width < 64 || height < 64) return null;
  const aspect = width / height;
  if (aspect < MIN_WRAP_ASPECT || aspect > MAX_WRAP_ASPECT) return null;

  // Look for the spine: a narrow vertical strip (1-8% of width) near the middle whose
  // columns are unusually uniform (a spine is one flat color + maybe text) compared
  // with the busier cover art on both sides. Column uniformity = average absolute
  // luminance delta between vertically adjacent pixels, sampled every 8th row.
  let spineEnd = -1;
  let colScore = null;
  if (bgra && bgra.length >= width * height * 4) {
    colScore = new Float64Array(width);
    const step = 8;
    for (let x = 0; x < width; x++) {
      let acc = 0, n = 0;
      for (let y = step; y < height; y += step) {
        const a = (y * width + x) * 4, b = ((y - step) * width + x) * 4;
        const la = bgra[a] + bgra[a + 1] + bgra[a + 2], lb = bgra[b] + bgra[b + 1] + bgra[b + 2];
        acc += Math.abs(la - lb); n++;
      }
      colScore[x] = n ? acc / n : 0;
    }
    // Middle band only (35%..65%); a real spine never sits at the edges.
    const lo = Math.floor(width * 0.35), hi = Math.ceil(width * 0.65);
    let bandAvg = 0;
    for (let x = lo; x < hi; x++) bandAvg += colScore[x];
    bandAvg /= Math.max(1, hi - lo);
    // Longest run of conspicuously-flat columns inside the band.
    const flat = bandAvg * 0.35;
    let runStart = -1, best = { start: -1, len: 0 };
    for (let x = lo; x < hi; x++) {
      if (colScore[x] <= flat) {
        if (runStart < 0) runStart = x;
        const len = x - runStart + 1;
        if (len > best.len) best = { start: runStart, len };
      } else runStart = -1;
    }
    const minSpine = Math.max(2, Math.floor(width * 0.01)), maxSpine = Math.floor(width * 0.08);
    if (best.len >= minSpine && best.len <= maxSpine) spineEnd = best.start + best.len;
  }

  let frontFrac = spineEnd > 0 ? (width - spineEnd) / width : FRONT_FALLBACK;
  if (frontFrac < FRONT_MIN || frontFrac > FRONT_MAX) frontFrac = FRONT_FALLBACK;
  let w = Math.round(width * frontFrac);
  let x = width - w;
  // A blind cut (fallback) can land inside the spine, and a detected flat run can end
  // mid-spine when the spine carries vertical title text. That text reads as a burst of
  // very busy columns (white strokes on a flat color) followed by a flat valley, then the
  // front art begins. Trim that signature off the left edge, capped at 10% of the cut.
  if (colScore) {
    const win = Math.max(4, Math.floor(w * 0.08));
    const scan = Math.min(width, x + Math.max(4, Math.floor(w * 0.16)));
    const end = Math.min(width, x + win);
    let peak = 0;
    for (let i = x; i < end; i++) peak = Math.max(peak, colScore[i]);
    // The burst must stand out from the image's own busyness: busy art has high peaks
    // everywhere; spine text is an outlier against a calmer page.
    const sorted = Array.from(colScore).sort((a, b) => a - b);
    const median = sorted[width >> 1];
    if (peak >= 60 && peak >= 2 * Math.max(1, median)) {
      const textMin = Math.max(55, peak * 0.2);
      let burstEnd = -1;
      for (let i = x; i < end; i++) if (colScore[i] > textMin) burstEnd = i;
      if (burstEnd >= x) {
        // Trim only the full signature burst -> flat valley -> rising art. Without the
        // rise there is no evidence the flat part is a spine, so keep the original cut.
        const flatMax = Math.max(30, peak * 0.16);
        let t = burstEnd + 1, run = 0, riseAt = -1;
        while (t < scan) { if (colScore[t] >= flatMax) { if (++run >= 3) { riseAt = t - run + 1; break; } } else run = 0; t++; }
        if (riseAt > x) { x = Math.min(riseAt, end); w = width - x; }
      }
    }
  }
  // Sanity: the cropped front must look like box art (portrait-ish), else keep original.
  const cropAspect = w / height;
  if (cropAspect < 0.45 || cropAspect > 1.1) return null;
  return { x, y: 0, width: w, height };
}

// Cache file name next to the original: <name>.front-v3.png. v3: earlier croppers'
// blind fallback could leave a spine sliver; the new suffix forces one re-crop.
function frontVariant(file) {
  return String(file).replace(/\.(png|jpe?g|webp)$/i, '') + '.front-v3.png';
}

// Electron glue. Best effort: any failure (not an image, electron missing, decode
// error) returns { ok:false } and the caller simply keeps the original.
function cropToFront(file, opts = {}) {
  try {
    const { nativeImage } = require('electron');
    const fs = require('fs');
    const img = nativeImage.createFromPath(file);
    if (img.isEmpty()) return { ok: false, reason: 'unreadable' };
    const { width, height } = img.getSize();
    const rect = analyze(width, height, img.toBitmap());
    if (!rect) {
      // Remember "not a wraparound" so batch passes skip it next time.
      if (opts.markSkip) { try { fs.writeFileSync(frontVariant(file) + '.skip', ''); } catch { /* none */ } }
      return { ok: false, reason: 'not_wraparound' };
    }
    const out = opts.dest || frontVariant(file);
    fs.writeFileSync(out, img.crop(rect).toPNG());
    return { ok: true, file: out, rect };
  } catch (e) { return { ok: false, reason: String((e && e.message) || e).slice(0, 120) }; }
}

// Cap the long side of a stored cover (default 1600 px): scans can be 6000+ px, which makes the
// grid decode slowly and stutter. Smaller images are never touched or upscaled. Best effort.
function capSize(file, max = 1600) {
  try {
    const { nativeImage } = require('electron');
    const fs = require('fs');
    const img = nativeImage.createFromPath(file);
    if (img.isEmpty()) return { ok: false, reason: 'unreadable' };
    const { width, height } = img.getSize();
    const long = Math.max(width, height);
    if (long <= max) return { ok: false, reason: 'small_enough' };
    const k = max / long;
    const small = img.resize({ width: Math.round(width * k), height: Math.round(height * k), quality: 'best' });
    const out = /\.jpe?g$/i.test(file) ? small.toJPEG(92) : small.toPNG();
    fs.writeFileSync(file + '.tmp', out); fs.renameSync(file + '.tmp', file);
    return { ok: true, width: Math.round(width * k), height: Math.round(height * k) };
  } catch (e) { return { ok: false, reason: String((e && e.message) || e).slice(0, 120) }; }
}

// One pass over a covers directory: crops every wraparound that has no cached front yet.
// Skips files already marked not-wraparound. Best effort, never throws.
function cropExisting(dir, opts = {}) {
  const fs = require('fs');
  const path = require('path');
  const out = { cropped: 0, skipped: 0, failed: 0 };
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return out; }
  for (const n of names) {
    if (!/\.(png|jpe?g|webp)$/i.test(n) || /\.front\.png$/i.test(n)) continue;
    const f = path.join(dir, n);
    if (fs.existsSync(frontVariant(f)) || fs.existsSync(frontVariant(f) + '.skip')) { out.skipped++; continue; }
    const r = cropToFront(f, { ...opts, markSkip: true });
    if (r.ok) out.cropped++;
    else if (r.reason === 'not_wraparound') out.skipped++;
    else out.failed++;
  }
  return out;
}

module.exports = { capSize, analyze, frontVariant, cropToFront, cropExisting, MIN_WRAP_ASPECT, MAX_WRAP_ASPECT, FRONT_FALLBACK };
