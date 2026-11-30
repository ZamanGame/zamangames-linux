// Copies src/brand.js into package.json fields. Run: npm run brand
const fs = require('fs'), path = require('path');
const B = require('../src/brand');
const p = path.join(__dirname, '..', 'package.json');
const pkg = JSON.parse(fs.readFileSync(p, 'utf8'));
pkg.name = B.id; pkg.productName = B.name.en; pkg.author = B.company.en; pkg.description = `${B.name.ar} - ${B.name.en}`;
pkg.build = { ...pkg.build, appId: B.appId, productName: B.name.en, copyright: B.copyright };
pkg.scripts['pack:win'] = 'node scripts/pack.js';
fs.writeFileSync(p, JSON.stringify(pkg, null, 2) + '\n');
console.log('package.json updated for', B.name.en, '/', B.exeName);
