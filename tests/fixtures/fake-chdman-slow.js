// Fake slow chdman: writes the output then hangs; the cancel path must kill it and clean up.
const fs = require('fs');
const args = process.argv.slice(2);
const out = args[args.indexOf('-o') + 1];
fs.writeFileSync(out, 'x');
setTimeout(() => {}, 30000);
