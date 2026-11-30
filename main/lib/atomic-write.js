// Config files that emulators also read: write a temp file then rename, so a crash or a power cut
// never leaves a half-written config. Skips the write when the content is already identical. If the
// rename is refused (file held open by an emulator on Windows) it falls back to a direct write.
const fs = require('fs');
function writeFileAtomic(file, text) {
  try { if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === String(text)) return false; } catch { /* write anyway */ }
  const tmp = file + '.zgtmp';
  try { fs.writeFileSync(tmp, text); fs.renameSync(tmp, file); return true; }
  catch { try { fs.rmSync(tmp, { force: true }); } catch { /* none */ } fs.writeFileSync(file, text); return true; }
}
module.exports = { writeFileAtomic };
