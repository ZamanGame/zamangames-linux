// Verification for libretro cores that have no pinned hash (the nightly channel rebuilds daily).
// A core is accepted only when it is a real 64-bit Windows DLL that exports the libretro API.
// Async and chunked (4 MB reads, yields between chunks): rpcs3 is ~108 MB and the main process
// must never block the UI on a slow or antivirus-scanned disk.
const fs = require('fs');

const MIN_BYTES = 100 * 1024;
const NEEDLES = [Buffer.from('retro_run'), Buffer.from('retro_api_version')];

async function validateCore(file) {
  let fh;
  try {
    fh = await fs.promises.open(file, 'r');
    const st = await fh.stat();
    if (st.size < MIN_BYTES) return { ok: false, error: 'core_too_small' };
    const head = Buffer.alloc(4096);
    await fh.read(head, 0, 4096, 0);
    if (head[0] !== 0x4d || head[1] !== 0x5a) return { ok: false, error: 'core_not_pe' };
    const pe = head.readUInt32LE(0x3c);
    if (pe + 6 > head.length || head.toString('latin1', pe, pe + 4) !== 'PE\0\0') return { ok: false, error: 'core_not_pe' };
    if (head.readUInt16LE(pe + 4) !== 0x8664) return { ok: false, error: 'core_not_x64' };
    const found = NEEDLES.map(() => false);
    const CH = 4 * 1024 * 1024, KEEP = 32;
    const buf = Buffer.alloc(CH + KEEP);
    let pos = 0, carry = 0;
    while (pos < st.size && !found.every(Boolean)) {
      const { bytesRead } = await fh.read(buf, carry, CH, pos);
      if (!bytesRead) break;
      const view = buf.subarray(0, carry + bytesRead);
      NEEDLES.forEach((n, i) => { if (!found[i] && view.includes(n)) found[i] = true; });
      carry = Math.min(KEEP, view.length);
      view.copy(buf, 0, view.length - carry);
      pos += bytesRead;
      await new Promise((r) => setImmediate(r));
    }
    if (!found.every(Boolean)) return { ok: false, error: 'core_no_libretro_api' };
    return { ok: true, bytes: st.size };
  } catch (e) {
    return { ok: false, error: 'core_unreadable' };
  } finally { if (fh) await fh.close().catch(() => {}); }
}

module.exports = { validateCore, MIN_BYTES };
