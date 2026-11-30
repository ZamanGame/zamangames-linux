// Fake failing chdman: prints an error line, leaves a partial output, exits 1.
const fs = require('fs');
const args = process.argv.slice(2);
const out = args[args.indexOf('-o') + 1];
console.log('Compressing, 12.5% complete... (ratio=40.0%)');
console.error('error: broken image');
fs.writeFileSync(out, 'x');
process.exit(1);
