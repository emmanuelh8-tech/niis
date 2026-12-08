// Builds the NIIS Field app's generated files in public/field/ from the form source.
//   form.js   the questions (fieldform/data.js, verbatim), the form version and counties, indicator names, icons
//   geo.js    the location check (fieldform/geo.js) with the county outlines
//   sw.js     the service worker (fieldform/app/sw.src.js), stamped so tablets pick up each new build
//   fonts/    Figtree, so the app reads well with no signal
//   icons/    the NIIP seal at the sizes a phone asks for
// The hand-written files (index.html, app.js, app.css, manifest.webmanifest) are in public/field/.
// Run after changing the form or the app: node fieldform/app/build.js
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const sharp = require('sharp');
const { FORM, COUNTIES, formVersion } = require('../../field/meta');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'public', 'field');
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Figtree:wght@800;900&display=swap'; // must match the link in public/field/index.html
const ICONS_USED = ['home', 'logout', 'sliders', 'doc', 'inbox', 'cloudup', 'check', 'pin', 'camera', 'rotate', 'shield', 'calendar'];

(async () => {
  fs.mkdirSync(path.join(OUT, 'fonts'), { recursive: true });
  fs.mkdirSync(path.join(OUT, 'icons'), { recursive: true });

  // 1. form.js
  const version = formVersion();
  const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'fieldform', 'catalogue.json'), 'utf8'));
  if (cat.length !== 168) throw new Error('expected 168 indicators in the catalogue');
  const feeds = new Set(); FORM.questions.forEach((q) => (q.feeds || []).forEach((c) => feeds.add(c)));
  const IND = {}; cat.filter((r) => feeds.has(r.code)).forEach((r) => { IND[r.code] = r.name; });
  const missing = [...feeds].filter((c) => !IND[c]);
  if (missing.length) throw new Error('indicators fed by the form but not in the catalogue: ' + missing.join(', '));
  const views = fs.readFileSync(path.join(ROOT, 'views.js'), 'utf8');
  const i = views.indexOf('const ICONS = {'), j = views.indexOf('\n};', i);
  const all = vm.runInNewContext('(' + views.slice(i + 'const ICONS = '.length, j + 2) + ')');
  const ICON = {}; ICONS_USED.forEach((n) => { if (!all[n]) throw new Error('no icon ' + n + ' in views.js'); ICON[n] = all[n]; });
  const data = fs.readFileSync(path.join(ROOT, 'fieldform', 'data.js'), 'utf8').replace(/^if \(typeof module[^\n]*\n?/m, '');
  const form = `// NIIS Field app: the questions. Built by fieldform/app/build.js from fieldform/data.js; do not edit by hand.
const FORM_VERSION = ${JSON.stringify(version)};
const COUNTIES = ${JSON.stringify(COUNTIES)};
const IND = ${JSON.stringify(IND)};
const ICON = ${JSON.stringify(ICON)};
${data}`;
  fs.writeFileSync(path.join(OUT, 'form.js'), form);

  // 1b. geo.js: the location check (fieldform/geo.js) with the county outlines the website maps use
  const box = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'public', 'liberia-counties.js'), 'utf8'), box);
  const geoSrc = fs.readFileSync(path.join(ROOT, 'fieldform', 'geo.js'), 'utf8').replace(/^if \(typeof module[^\n]*\n?/m, '').replace(/^'use strict';\n/m, '');
  fs.writeFileSync(path.join(OUT, 'geo.js'), `// NIIS Field app: is the visit in its county? Built by fieldform/app/build.js from fieldform/geo.js; do not edit by hand.
const GEO = (function () {
${geoSrc}
return makeGeo(${JSON.stringify(box.window.LIBERIA_COUNTIES.map((c) => ({ name: c.name, d: c.d })))});
})();
`);

  // 2. fonts
  for (const f of ['Figtree-Regular.ttf', 'Figtree-SemiBold.ttf', 'Figtree-Bold.ttf']) fs.copyFileSync(path.join(ROOT, 'letters', 'fonts', f), path.join(OUT, 'fonts', f));

  // 3. icons: the seal as it is, and a maskable one with room around it on navy, for the home screen
  const seal = path.join(ROOT, 'public', 'img', 'brand', 'niip-seal-512.png');
  await sharp(seal).resize(256, 256).png().toFile(path.join(OUT, 'icons', 'seal-256.png'));
  await sharp(seal).resize(192, 192).png().toFile(path.join(OUT, 'icons', 'icon-192.png'));
  await sharp(seal).resize(512, 512).png().toFile(path.join(OUT, 'icons', 'icon-512.png'));
  const inner = await sharp(seal).resize(330, 330).png().toBuffer();
  await sharp({ create: { width: 512, height: 512, channels: 4, background: '#0B2C63' } }).composite([{ input: inner, gravity: 'center' }]).png().toFile(path.join(OUT, 'icons', 'maskable-512.png'));

  // 4. sw.js, stamped with a hash of everything it keeps
  const shell = ['index.html', 'privacy.html', 'app.css', 'app.js', 'form.js', 'geo.js', 'manifest.webmanifest', 'fonts/Figtree-Regular.ttf', 'fonts/Figtree-SemiBold.ttf', 'fonts/Figtree-Bold.ttf',
    'icons/seal-256.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];
  const h = crypto.createHash('sha256');
  shell.forEach((f) => h.update(fs.readFileSync(path.join(OUT, f))));
  const src = fs.readFileSync(path.join(__dirname, 'sw.src.js'), 'utf8');
  h.update(src);
  const build = h.digest('hex').slice(0, 12);
  const sw = src.replace('__BUILD__', build).replace('__PRECACHE__', JSON.stringify(shell.map((f) => '/field/' + f))).replace('__FONT_CSS__', JSON.stringify(FONT_CSS))
    .replace('// Built by fieldform/app/build.js into public/field/sw.js; edit this source, then rebuild.', '// Built by fieldform/app/build.js from fieldform/app/sw.src.js; do not edit by hand.');
  fs.writeFileSync(path.join(OUT, 'sw.js'), sw);
  console.log(`public/field: form version ${version}, ${FORM.questions.length} questions, ${Object.keys(IND).length} indicators, build ${build}`);
})().catch((e) => { console.error(e.message); process.exit(1); });
