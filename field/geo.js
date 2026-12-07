// field/geo.js: the location check on the server, built from the county outlines the website maps use
// (public/liberia-counties.js) and the check in fieldform/geo.js, the same one the tablet runs.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const makeGeo = require('../fieldform/geo.js');

// If the outlines cannot be read, the console carries on without the location check rather than failing.
try {
  const box = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'liberia-counties.js'), 'utf8'), box);
  module.exports = makeGeo(box.window.LIBERIA_COUNTIES);
} catch (e) {
  console.warn('field/geo.js: no county outlines, so no location check: ' + e.message);
  module.exports = { where: () => [], check: () => '' };
}
