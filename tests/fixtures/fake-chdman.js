// Fake chdman for tests: prints chdman-style progress lines, writes a non-empty -o file.
const fs = require('fs');
const args = process.argv.slice(2);
const out = args[args.indexOf('-o') + 1];
console.log('Compressing, 12.5% complete... (ratio=40.0%)');
console.log('Compressing, 87% complete...');
fs.writeFileSync(out, 'chd');
console.log('Compression complete ...');
