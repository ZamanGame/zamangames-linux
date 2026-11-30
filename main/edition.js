// The installer writes build/edition.json before packaging. Missing/unreadable == Lite, so an
// older install or a plain `electron .` never starts advertising itself as the Full edition.
const fs = require('fs');
const path = require('path');
function current() {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'build', 'edition.json'), 'utf8'));
    return j && j.edition === 'full' ? 'full' : 'lite';
  } catch { return 'lite'; }
}
module.exports = { current };
