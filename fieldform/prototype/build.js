// Builds the clickable prototype (field-form.html) from template.html + ../data.js + the 168-indicator catalogue.
// Run: node fieldform/prototype/build.js
const fs = require('fs'), path = require('path');
const H = __dirname;
const cat = JSON.parse(fs.readFileSync(path.join(H, '..', 'catalogue.json'), 'utf8'));
if (cat.length !== 168) throw new Error('expected 168 indicators');
const rows = cat.map((r) => [r.code, r.name, r.unit, r.domain, r.agency]);
const data = fs.readFileSync(path.join(H, '..', 'data.js'), 'utf8');
// the NIIP seal on the sign-in screen (the website's 256 px export)
const seal = 'data:image/webp;base64,' + fs.readFileSync(path.join(H, '..', '..', 'public', 'img', 'brand', 'niip-seal-256.webp')).toString('base64');
// the form version shown in Settings comes from the ODK form builder, so the two never drift
const version = (fs.readFileSync(path.join(H, '..', 'xlsform', 'build_xlsform.py'), 'utf8').match(/^VERSION = '(\d+)'/m) || [])[1];
if (!version) throw new Error('VERSION not found in build_xlsform.py');
const html = fs.readFileSync(path.join(H, 'template.html'), 'utf8')
  .replace('__SEAL__', () => seal)
  .replace('__VERSION__', () => version)
  .replace('__CAT__', () => JSON.stringify(rows).replace(/</g, '\\u003c'))
  .replace('__DATA__', () => data.replace(/<\/script/gi, '<\\/script'));
fs.writeFileSync(path.join(H, 'field-form.html'), html);
console.log('field-form.html', html.length, 'chars');
