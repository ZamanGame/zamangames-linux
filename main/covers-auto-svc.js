// Integrator: single shared automatic-covers instance. Policy lives in main/covers-auto.js (scope H).
// Used by the IPC handler and by the bulk-path gate in handlers/library.js.
const path = require('path');
const { createAutoCovers } = require('./covers-auto');
const storage = require('./storage');
let inst = null;
function svc() {
  if (!inst) inst = createAutoCovers({ stateFile: path.join(storage.COVERS_AUTO(), 'state.json'), cacheDir: storage.COVERS_AUTO() });
  return inst;
}
module.exports = { svc };
