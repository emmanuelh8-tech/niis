// field/meta.js: the facts the NIIS Field app, its server API and its build share. The questions
// themselves live in fieldform/data.js, the single source for the app, the prototype and the XLSForm.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const FORM = require('../fieldform/data.js');

// The 15 counties, in the same order as the ODK form (fieldform/xlsform/build_xlsform.py).
const COUNTIES = ['Bomi', 'Bong', 'Gbarpolu', 'Grand Bassa', 'Grand Cape Mount', 'Grand Gedeh', 'Grand Kru', 'Lofa', 'Margibi',
  'Maryland', 'Montserrado', 'Nimba', 'River Cess', 'River Gee', 'Sinoe'];

// The form version comes from the ODK form builder, so the app, the XLSForm and the server never drift.
function formVersion() {
  const py = fs.readFileSync(path.join(__dirname, '..', 'fieldform', 'xlsform', 'build_xlsform.py'), 'utf8');
  const v = (py.match(/^VERSION = '(\d+)'/m) || [])[1];
  if (!v) throw new Error('VERSION not found in build_xlsform.py');
  const list = (py.match(/^COUNTIES = \[([\s\S]*?)\]/m) || [])[1] || '';
  const theirs = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  if (theirs.join('|') !== COUNTIES.join('|')) throw new Error('field/meta.js COUNTIES differs from build_xlsform.py');
  return v;
}

const VISITS = FORM.visits.map((v) => v.id);

module.exports = { FORM, COUNTIES, VISITS, formVersion };
