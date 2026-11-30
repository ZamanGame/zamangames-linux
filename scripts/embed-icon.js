// Embeds build/icon.ico into the packaged Windows exe. electron-packager does this
// through rcedit, which is a Windows-only binary; resedit is pure JS, so the Linux
// build box can stamp the same resource. Replaces the exe's existing icon group
// (Electron's default) with every image from the .ico.
// Usage: node scripts/embed-icon.js <exe> [ico] [--dump DIR]
const fs = require('fs');
const path = require('path');

async function embedIcon(exeFile, icoFile, dumpDir) {
  const { NtExecutable, NtExecutableResource, Data, Resource } = await import('resedit');
  const exe = NtExecutable.from(fs.readFileSync(exeFile));
  const res = NtExecutableResource.from(exe);
  const ico = Data.IconFile.from(fs.readFileSync(icoFile));
  const groups = Resource.IconGroupEntry.fromEntries(res.entries);
  const id = groups.length ? groups[0].id : 1;
  const lang = groups.length ? groups[0].lang : 0x409;
  // Rewrites both RT_ICON_GROUP and RT_ICON for this group; the exe had no others.
  Resource.IconGroupEntry.replaceIconsForResource(res.entries, id, lang, ico.icons.map(i => i.data));
  res.outputResource(exe);
  const out = Buffer.from(exe.generate());
  fs.writeFileSync(exeFile, out);

  // Read back: prove the group now holds our images.
  const exe2 = NtExecutable.from(out);
  const res2 = NtExecutableResource.from(exe2);
  const after = Resource.IconGroupEntry.fromEntries(res2.entries);
  const items = after.length ? after[0].getIconItemsFromEntries(res2.entries) : [];
  if (dumpDir) {
    fs.mkdirSync(dumpDir, { recursive: true });
    let n = 0;
    for (const it of items) {
      const bin = it.isRaw && it.isRaw() ? Buffer.from(it.bin) : null;
      if (bin && bin.length > 4 && bin[0] === 0x89 && bin[1] === 0x50) fs.writeFileSync(path.join(dumpDir, `icon-${++n}.png`), bin);
    }
  }
  return { groups: after.length, icons: items.length, sizes: items.map(i => `${i.width}x${i.height}`) };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const dumpAt = args.indexOf('--dump');
  const dumpDir = dumpAt >= 0 ? args[dumpAt + 1] : null;
  const [exe, ico] = args.filter((a, i) => a !== '--dump' && (dumpAt < 0 || (i !== dumpAt && i !== dumpAt + 1)));
  if (!exe) { console.error('usage: node scripts/embed-icon.js <exe> [ico] [--dump DIR]'); process.exit(1); }
  embedIcon(exe, ico || path.join(__dirname, '..', 'build', 'icon.ico'), dumpDir)
    .then(r => console.log('icon embedded:', JSON.stringify(r)))
    .catch(e => { console.error('embed-icon failed:', e.message); process.exit(1); });
}

module.exports = { embedIcon };
