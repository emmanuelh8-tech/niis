// Builds the NIIS Field app's generated files in public/field/ from the form source.
//   form.js   the questions (fieldform/data.js, verbatim), the form version and counties, indicator names, icons
//   geo.js    the location check (fieldform/geo.js) with the county outlines
//   sw.js     the service worker (fieldform/app/sw.src.js), stamped so tablets pick up each new build
//   fonts/    Geist, the app's face (fieldform/app/fonts, SIL Open Font License), and Figtree for the privacy page; for the
//             Console look, the NIIS Console's own faces: Poppins, Share Tech Mono and Mozilla Text (OFL, latin, from Google Fonts)
//   pics/     the Console look's Fluent 3D pictures, copied from public/img/icons/glass (the console's own, MIT)
//   bg/       the screen backgrounds: the website's own photos, cut down once here (names carry a hash) + bg.css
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
// the screen backgrounds (app.css uses them through bg.css): [name, photo in public/img, width, height, focus x (0-1), blur]
const BACKGROUNDS = [
  ['mast', 'about/hero.jpg', 540, 960, 0.68, 0],      // the mast over Monrovia at dusk: loading, sign-in (phone)
  ['mast-wide', 'about/hero.jpg', 1280, 714, 0.5, 0], // the same on a tablet
  ['haze', 'about/hero.jpg', 480, 268, 0.5, 14],      // the same, blurred: the glow at the top of the other screens
  ['field', 'about/field.jpg', 1000, 746, 0.5, 0],    // two officers walking to a village: the home screen
  ['server', 'about/sovereignty.jpg', 900, 1000, 0.5, 0], // the server room: a visit saved or sent
];
// the Console look (owner, 9 Dec 2026): the console's own pictures (public/img/icons/glass) and faces, kept on the tablet
const PICS = ['house', 'clipboard', 'memo', 'inbox', 'outbox', 'check', 'bell', 'gear', 'door', 'school', 'hospital', 'briefcase', 'shop',
  'pushpin', 'camera', 'lock', 'shield', 'page', 'person', 'bar-chart', 'satellite', 'id-card'];
const CON_FONTS = ['Poppins-Medium.woff2', 'Poppins-SemiBold.woff2', 'Poppins-Bold.woff2', 'ShareTechMono-Regular.woff2', 'MozillaText.woff2'];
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
  fs.copyFileSync(path.join(__dirname, 'fonts', 'Geist.woff2'), path.join(OUT, 'fonts', 'Geist.woff2'));
  fs.copyFileSync(path.join(__dirname, 'fonts', 'OFL.txt'), path.join(OUT, 'fonts', 'Geist-OFL.txt'));
  for (const f of CON_FONTS.concat(['Poppins-OFL.txt', 'ShareTechMono-OFL.txt', 'MozillaText-OFL.txt'])) fs.copyFileSync(path.join(__dirname, 'fonts', f), path.join(OUT, 'fonts', f));

  // 2a. the Console look's pictures, as the console has them (112 px WebP)
  const PD = path.join(OUT, 'pics');
  fs.mkdirSync(PD, { recursive: true });
  const GLASS = path.join(ROOT, 'public', 'img', 'icons', 'glass');
  for (const n of PICS) fs.copyFileSync(path.join(GLASS, n + '.webp'), path.join(PD, n + '.webp'));
  fs.copyFileSync(path.join(GLASS, 'LICENSE-fluentui-emoji.txt'), path.join(PD, 'LICENSE-fluentui-emoji.txt'));
  for (const f of fs.readdirSync(PD)) if (f.endsWith('.webp') && !PICS.includes(f.slice(0, -5))) fs.unlinkSync(path.join(PD, f));

  // 2b. screen backgrounds: each photo cropped around its subject and sized for a phone or tablet. A file's name
  // carries a hash of its bytes, so the service worker keeps it until the picture itself changes.
  const BGD = path.join(OUT, 'bg');
  fs.mkdirSync(BGD, { recursive: true });
  const media = [], vars = [];
  for (const [name, src, w, h, fx, blur] of BACKGROUNDS) {
    const img = sharp(path.join(ROOT, 'public', 'img', src));
    const m = await img.metadata();
    const r = Math.min(m.width / w, m.height / h), cw = Math.round(w * r), ch = Math.round(h * r);
    const left = Math.max(0, Math.min(m.width - cw, Math.round(m.width * fx - cw / 2))), top = Math.round((m.height - ch) / 2);
    let pipe = sharp(path.join(ROOT, 'public', 'img', src)).extract({ left, top, width: cw, height: ch }).resize(w, h);
    if (blur) pipe = pipe.blur(blur);
    const buf = await pipe.jpeg({ quality: blur ? 70 : 64, mozjpeg: true, progressive: true }).toBuffer();
    const file = name + '-' + crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8) + '.jpg';
    fs.writeFileSync(path.join(BGD, file), buf);
    media.push('bg/' + file); vars.push('--bg-' + name + ': url(/field/bg/' + file + ');');
  }
  for (const f of fs.readdirSync(BGD)) if (!media.includes('bg/' + f)) fs.unlinkSync(path.join(BGD, f));
  fs.writeFileSync(path.join(OUT, 'bg.css'), '/* NIIS Field app: the screen backgrounds. Built by fieldform/app/build.js; do not edit by hand. */' + String.fromCharCode(10) + ':root { ' + vars.join(' ') + ' }' + String.fromCharCode(10));

  // 3. icons: the seal as it is, and a maskable one with room around it on navy, for the home screen
  const seal = path.join(ROOT, 'public', 'img', 'brand', 'niip-seal-512.png');
  await sharp(seal).resize(256, 256).png().toFile(path.join(OUT, 'icons', 'seal-256.png'));
  await sharp(seal).resize(192, 192).png().toFile(path.join(OUT, 'icons', 'icon-192.png'));
  await sharp(seal).resize(512, 512).png().toFile(path.join(OUT, 'icons', 'icon-512.png'));
  const inner = await sharp(seal).resize(330, 330).png().toBuffer();
  await sharp({ create: { width: 512, height: 512, channels: 4, background: '#0B2C63' } }).composite([{ input: inner, gravity: 'center' }]).png().toFile(path.join(OUT, 'icons', 'maskable-512.png'));

  // 4. sw.js, stamped with a hash of everything it keeps
  const shell = ['index.html', 'privacy.html', 'app.css', 'console.css', 'bg.css', 'app.js', 'form.js', 'geo.js', 'manifest.webmanifest', 'fonts/Geist.woff2', 'fonts/Figtree-Regular.ttf', 'fonts/Figtree-SemiBold.ttf', 'fonts/Figtree-Bold.ttf',
    'icons/seal-256.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png']
    .concat(CON_FONTS.map((f) => 'fonts/' + f), PICS.map((n) => 'pics/' + n + '.webp'));
  const h = crypto.createHash('sha256');
  shell.forEach((f) => h.update(fs.readFileSync(path.join(OUT, f))));
  const src = fs.readFileSync(path.join(__dirname, 'sw.src.js'), 'utf8');
  h.update(src);
  const build = h.digest('hex').slice(0, 12);
  const sw = src.replace('__BUILD__', build).replace('__PRECACHE__', JSON.stringify(shell.map((f) => '/field/' + f))).replace('__MEDIA__', JSON.stringify(media.map((f) => '/field/' + f)))
    .replace('// Built by fieldform/app/build.js into public/field/sw.js; edit this source, then rebuild.', '// Built by fieldform/app/build.js from fieldform/app/sw.src.js; do not edit by hand.');
  fs.writeFileSync(path.join(OUT, 'sw.js'), sw);
  console.log(`public/field: form version ${version}, ${FORM.questions.length} questions, ${Object.keys(IND).length} indicators, build ${build}`);
})().catch((e) => { console.error(e.message); process.exit(1); });
