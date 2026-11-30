// Usage: node scripts/write-edition.js lite|full — stamped into the app package before electron-builder.
const fs = require('fs');
const path = require('path');
const edition = process.argv[2];
if (edition !== 'lite' && edition !== 'full') { console.error('usage: node scripts/write-edition.js lite|full'); process.exit(1); }
const dir = path.join(__dirname, '..', 'build');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'edition.json'), JSON.stringify({ edition }, null, 2) + '\n');
console.log('edition:', edition);
