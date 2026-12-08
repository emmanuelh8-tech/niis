// NIIS Field app: the interview form NIIP field officers use on a phone or tablet.
//
// It works without signal. Every answer is saved on the tablet as it is given (IndexedDB), photos too,
// and finished visits wait there until the tablet has signal; then they go to the NIIS server
// (/field/api/, field/api.js), which answers with a receipt. The questions come from form.js, built
// from fieldform/data.js, the same source as the ODK form, so the two always ask the same thing.
//
// Signing in: the first time on a tablet the officer number and PIN are checked by the server, which
// gives the tablet a token for sending. After that the PIN opens the officer's visits on the tablet itself,
// so sign-in works offline. Everything kept for an officer is encrypted (see "encryption on the tablet"), and
// the app locks itself after ten minutes without use.
'use strict';
(function () {
  const API = '/field/api/';
  const SESSION = 'niis-field-officer';
  const SETTINGS = 'niis-field-settings';
  const QS = FORM.questions;
  const VIS = {}; FORM.visits.forEach((v) => { VIS[v.id] = v; });
  const LET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const TYPE = { choice: 'Pick one', multi: 'Tick all that apply', number: 'Number', numbers: 'Three numbers', count: 'Count', photo: 'Photo', text: 'Short text', gps: 'Location' };
  const PLACE_WORD = { school: 'school', health: 'health facility', business: 'business', prices: 'shop or agent' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ic = (n) => '<span class="ic" aria-hidden="true"><svg viewBox="0 0 24 24">' + (ICON[n] || '') + '</svg></span>';
  // icons the screens use beyond form.js's set (fieldform/app/build.js takes those from views.js)
  Object.assign(ICON, {
    house: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
    school: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3.5 2.5 8.5 2.5 12 0v-5"/><path d="M22 9v6"/>',
    health: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/>',
    biz: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
    shop: '<path d="M4 10v10h16V10"/><path d="M3 10l1.5-6h15L21 10a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z"/><path d="M10 20v-5h4v5"/>',
    chev: '<path d="M9 6l6 6-6 6"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  });
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const hm = (s) => (s ? new Date(s).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');
  const dayHm = (s) => { if (!s) return ''; const d = new Date(s); return (d.toDateString() === new Date().toDateString() ? 'today' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) + ' ' + hm(s); };
  const today = () => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const nowIso = () => new Date().toISOString();
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const unhex = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

  // The start of every visit, as in the ODK form (fieldform/xlsform/build_xlsform.py, group start_visit).
  const START = [
    { id: 'county', type: 'choice', q: 'Which county?', opts: COUNTIES, tight: true, part: 'Start' },
    { id: 'area', type: 'choice', q: 'Is this place rural or urban?', help: 'As written on your assignment sheet.', opts: ['Rural', 'Urban'], part: 'Start' },
    { id: 'ea', type: 'text', q: 'Enumeration area code', help: 'Copy it from your assignment sheet.', ph: 'EA code', part: 'Start' },
    { id: 'home_no', type: 'count', q: 'Home number on your assignment sheet', min: 1, limit: 'Home numbers start at 1.', only: ['home'], part: 'Start' },
    { id: 'place_name', type: 'text', q: 'What is the name of the {place}?', ph: 'Name of the place', not: ['home'], part: 'Start' },
    { id: 'location', type: 'gps', q: 'Record the location.', help: 'Stand at the entrance and wait for the tablet to find the location.', part: 'Start' },
    { id: 'consent', type: 'choice', q: 'Read this aloud:', read: '“Hello. I work for the National ICT Intelligence Program (NIIP). We are asking people across Liberia how they use phones and the internet. The answers are used only to make statistics, and no name is ever published. You can stop at any time. May we begin?”',
      help: 'Who to ask: {who}.', opts: ['Yes, they agreed', 'No'], not: ['prices'], part: 'Their agreement' },
    { id: 'consent_seller', type: 'choice', q: 'Read this aloud to the seller:', read: '“Hello. I work for the National ICT Intelligence Program (NIIP). May I write down the prices on display and take a photo of them?”',
      opts: ['Yes, they agreed', 'No'], only: ['prices'], part: 'Their agreement' },
  ];

  // ---------------------------------------------------------------- the look: the NIIP seal and three characters
  // Three colour themes, each led by one NIIP colour (app.css, data-color); navy is the default. The characters
  // (a tablet, a cloud and a map pin) are original drawings in NIIP colours only.
  const COLORS = { navy: '#0B2C63', blue: '#2456D8', red: '#C81E2A' };
  const CC = { navy: '#0B2C63', navyLip: '#061D45', screen: '#DCE7FF', blue: '#2456D8', blueLip: '#163C9C', red: '#C81E2A', redLip: '#8F1520', sky: '#8FB0FF', dark: '#0A1F4D' };
  // on a screen of the theme's colour, the tablet takes the other blue and the confetti a mix that shows on it
  const ON = {
    navy: { body: CC.blue, lip: CC.blueLip, conf: ['#FFFFFF', CC.sky, '#E9505B', '#5C86EE'] },
    blue: { body: CC.navy, lip: CC.navyLip, conf: ['#FFFFFF', CC.navy, '#F0525D', '#A9C2FF'] },
    red: { body: CC.navy, lip: CC.navyLip, conf: ['#FFFFFF', CC.navy, '#F7B5BB', '#8FB0FF'] },
  };
  const onDom = () => ON[S.set.color] || ON.navy;
  const eyes = (xs, y, mood) => (mood === 'happy'
    ? xs.map((x) => '<path d="M' + (x - 7) + ' ' + (y + 3) + 'q7 -9 14 0" fill="none" stroke="' + CC.navy + '" stroke-width="4.5" stroke-linecap="round"/>').join('')
    : xs.map((x) => '<ellipse cx="' + x + '" cy="' + y + '" rx="7" ry="9" fill="' + CC.navy + '"/><circle cx="' + (x + 2.6) + '" cy="' + (y - 3.4) + '" r="2.6" fill="#FFFFFF"/>').join(''));
  const wEyes = (xs, y, mood, line) => (mood === 'sleep'
    ? xs.map((x) => '<path d="M' + (x - 8) + ' ' + y + 'q8 6 16 0" fill="none" stroke="' + line + '" stroke-width="4" stroke-linecap="round"/>').join('')
    : xs.map((x) => '<ellipse cx="' + x + '" cy="' + y + '" rx="9" ry="11" fill="#FFFFFF"/><circle cx="' + (x + 2) + '" cy="' + (y + 2) + '" r="5" fill="' + CC.navy + '"/><circle cx="' + (x + 3.8) + '" cy="' + (y - 0.2) + '" r="1.7" fill="#FFFFFF"/>').join(''));
  const ARMS = { rest: ['M22 76C11 84 9 96 12 104', 'M98 76C109 84 111 96 108 104'], wave: ['M22 76C11 84 9 96 12 104', 'M98 72C111 66 117 54 115 38'], up: ['M22 70C9 60 5 46 7 32', 'M98 70C111 60 115 46 113 32'] };
  // the tablet, the main character; dom: it stands on a screen of the theme's colour
  function tablet(mood, w, arms, dom) {
    const h = Math.round(w * 150 / 120), B = dom ? onDom().body : CC.navy, BL = dom ? onDom().lip : CC.navyLip;
    const mouth = mood === 'happy' ? '<path d="M47 71h26q0 15-13 15t-13-15z" fill="' + CC.navy + '"/><ellipse cx="60" cy="81.5" rx="6" ry="3.2" fill="' + CC.red + '"/>'
      : '<path d="M51 74q9 9 18 0" fill="none" stroke="' + CC.navy + '" stroke-width="4.5" stroke-linecap="round"/>';
    return '<svg class="m" width="' + w + '" height="' + h + '" viewBox="0 0 120 150" aria-hidden="true">' +
      '<ellipse cx="60" cy="145" rx="42" ry="5" fill="' + CC.navy + '" opacity=".12"/>' +
      ARMS[arms || 'rest'].map((d) => '<path d="' + d + '" fill="none" stroke="' + B + '" stroke-width="11" stroke-linecap="round"/>').join('') +
      '<ellipse cx="45" cy="139" rx="10" ry="6" fill="' + BL + '"/><ellipse cx="75" cy="139" rx="10" ry="6" fill="' + BL + '"/>' +
      '<rect x="18" y="14" width="84" height="122" rx="24" fill="' + BL + '"/><rect x="18" y="8" width="84" height="122" rx="24" fill="' + B + '"/>' +
      '<rect x="27" y="19" width="66" height="88" rx="14" fill="' + CC.screen + '"/>' +
      '<path d="M33 30q6-6 16-6" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity=".8"/><circle cx="60" cy="119" r="4" fill="#3A5C9E"/>' +
      eyes([47, 73], 56, mood) + '<ellipse cx="37" cy="71" rx="6" ry="4" fill="' + CC.red + '" opacity=".2"/><ellipse cx="83" cy="71" rx="6" ry="4" fill="' + CC.red + '" opacity=".2"/>' + mouth + '</svg>';
  }
  // the cloud: visits waiting to be sent
  function cloud(mood, w) {
    const h = Math.round(w * 124 / 160);
    const shape = (f) => '<g fill="' + f + '"><circle cx="50" cy="64" r="30"/><circle cx="82" cy="46" r="34"/><circle cx="114" cy="64" r="28"/><rect x="24" y="62" width="116" height="40" rx="20"/></g>';
    const mouth = mood === 'sleep' ? '<ellipse cx="83" cy="86" rx="4" ry="3" fill="' + CC.dark + '"/>' : '<path d="M76 84q7 6 14 0" fill="none" stroke="' + CC.dark + '" stroke-width="4" stroke-linecap="round"/>';
    return '<svg class="m" width="' + w + '" height="' + h + '" viewBox="0 0 160 124" aria-hidden="true"><ellipse cx="82" cy="117" rx="54" ry="5" fill="' + CC.navy + '" opacity=".12"/>' +
      '<g transform="translate(0 6)">' + shape(CC.blueLip) + '</g>' + shape(CC.blue) + '<ellipse cx="62" cy="38" rx="13" ry="6" transform="rotate(-24 62 38)" fill="#FFFFFF" opacity=".2"/>' +
      wEyes([70, 96], 64, mood, CC.dark) + mouth + '</svg>';
  }
  // the map pin: the location question
  function pin(w) {
    const h = Math.round(w * 144 / 110), P = 'M55 130C42 113 15 88 15 55A40 40 0 0 1 95 55C95 88 68 113 55 130Z';
    return '<svg class="m" width="' + w + '" height="' + h + '" viewBox="0 0 110 144" aria-hidden="true"><ellipse cx="55" cy="139" rx="26" ry="5" fill="' + CC.navy + '" opacity=".14"/>' +
      '<path d="' + P + '" transform="translate(0 5)" fill="' + CC.redLip + '"/><path d="' + P + '" fill="' + CC.red + '"/>' +
      '<ellipse cx="35" cy="32" rx="7" ry="12" transform="rotate(32 35 32)" fill="#FFFFFF" opacity=".22"/>' + wEyes([42, 68], 52, '', '#4A0A12') +
      '<path d="M48 72q7 7 14 0" fill="none" stroke="#4A0A12" stroke-width="4" stroke-linecap="round"/></svg>';
  }
  // confetti for a finished visit, placed by hand on both sides of the tablet (in a 372 x 270 box)
  const CONF = [[40, 40, 'r', 0, 20], [88, 22, 'c', 2], [24, 110, 'r', 2, -30], [70, 88, 'c', 3], [52, 162, 'r', 1, 60], [92, 136, 'r', 0, -15], [30, 214, 'c', 0], [82, 232, 'r', 2, 40],
    [332, 36, 'r', 2, -20], [286, 20, 'c', 0], [348, 110, 'r', 0, 35], [302, 86, 'c', 3], [322, 166, 'r', 1, -55], [284, 138, 'r', 2, 15], [344, 222, 'c', 2], [294, 236, 'r', 0, -35],
    [146, 16, 'r', 3, 70], [226, 12, 'c', 1]];
  const confetti = () => '<svg class="conf" viewBox="0 0 372 270" aria-hidden="true">' + CONF.map(([x, y, k, c, a]) => (k === 'c'
    ? '<circle cx="' + x + '" cy="' + y + '" r="5" fill="' + onDom().conf[c] + '"/>'
    : '<rect x="' + (x - 4) + '" y="' + (y - 8) + '" width="8" height="16" rx="3" fill="' + onDom().conf[c] + '" transform="rotate(' + a + ' ' + x + ' ' + y + ')"/>')).join('') + '</svg>';
  // the NIIP seal on a white disc: the loading screen and sign-in
  const badge = (k) => '<span class="badge ' + k + '"><img src="/field/icons/seal-256.png" alt="NIIP seal"></span>';
  const SPLASH = '<div class="splash"><svg class="ground" viewBox="0 0 412 200" preserveAspectRatio="none" aria-hidden="true"><g fill="#FFFFFF" opacity=".07"><circle cx="30" cy="210" r="120"/><circle cx="190" cy="236" r="110"/><circle cx="360" cy="200" r="126"/></g></svg>' +
    badge('lg') + '<h1>NIIS</h1><p class="org">National ICT Intelligence Program</p><div class="load" role="progressbar" aria-label="Loading"><b></b></div><p class="ld">Opening NIIS…</p></div>';
  const BRAND = '<span class="brand"><img src="/field/icons/seal-256.png" alt="" width="34" height="34">NIIS</span>';

  // ---------------------------------------------------------------- storage on the tablet
  const db = (() => {
    let opening = null;
    const open = () => opening || (opening = new Promise((resolve, reject) => {
      const r = indexedDB.open('niis-field', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('officers', { keyPath: 'id' });
        d.createObjectStore('visits', { keyPath: 'cid' });
        d.createObjectStore('photos', { keyPath: 'id' });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    }));
    const tx = async (store, mode, fn) => {
      const d = await open();
      return new Promise((resolve, reject) => {
        const t = d.transaction(store, mode), req = fn(t.objectStore(store));
        t.oncomplete = () => resolve(req ? req.result : undefined);
        t.onerror = () => reject(t.error); t.onabort = () => reject(t.error);
      });
    };
    return {
      open,
      get: (s, k) => tx(s, 'readonly', (o) => o.get(k)),
      all: (s) => tx(s, 'readonly', (o) => o.getAll()),
      put: (s, v) => tx(s, 'readwrite', (o) => o.put(v)),
      del: (s, k) => tx(s, 'readwrite', (o) => o.delete(k)),
    };
  })();

  // ---------------------------------------------------------------- encryption on the tablet
  // Everything the tablet keeps for an officer (answers, photos, their name and sending token) is encrypted with
  // AES-GCM under a random key of their own. That key is kept only locked: once with their PIN (PBKDF2, so the
  // officer can open their visits with no signal) and once with a recovery key that stays on the NIIS server and
  // reaches the tablet only after a right PIN at an online sign-in (docs/sql/field-encryption.sql), so a new PIN
  // or five wrong PINs never lose a visit. While nobody is signed in, the key is not in memory: the tablet holds
  // only locked data. Records: officers { id, v: 2, tablet, salt, iter, pinBox, recBox, secret, tries, needServer },
  // visits { cid, officer, box }, photos { id, cid, key, box }; a box is { iv, ct }.
  const ITER = 310000;
  const LOCK_MS = 10 * 60e3; // the app locks itself after this long without use
  const te = new TextEncoder(), td = new TextDecoder();
  const b64u = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const newId = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const aes = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function sealBytes(key, bytes) { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv, ct: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes) }; }
  const openBytes = (key, box) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv }, key, box.ct);
  const seal = (key, obj) => sealBytes(key, te.encode(JSON.stringify(obj)));
  const open = async (key, box) => JSON.parse(td.decode(await openBytes(key, box)));
  async function pinKey(id, pin, salt, iter) {
    const k = await crypto.subtle.importKey('raw', te.encode(id + ':' + pin), 'PBKDF2', false, ['deriveBits']);
    return aes(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, k, 256));
  }
  // the officer's key from one of its locks, or null when that lock does not open (a wrong PIN)
  async function openLock(kek, box) { try { return await openBytes(kek, box); } catch { return null; } }
  const locked = () => { if (!S.key) throw new Error('the field app is locked'); };
  async function putVisit(r) { locked(); return db.put('visits', { cid: r.cid, officer: r.officer, box: await seal(S.key, r) }); }
  async function listVisits(id) {
    const out = [];
    for (const x of await db.all('visits')) {
      if (x.officer !== id) continue;
      try { out.push(x.box ? await open(S.key, x.box) : x); } catch { console.error('[field] a visit on this tablet could not be opened:', x.cid); }
    }
    return out;
  }
  async function putPhoto(id, cid, key, blob) { locked(); return db.put('photos', { id, cid, key, box: await sealBytes(S.key, await blob.arrayBuffer()) }); }
  async function getPhotoBlob(id) {
    const p = await db.get('photos', id); if (!p) return null;
    return p.blob || new Blob([await openBytes(S.key, p.box)], { type: 'image/jpeg' });
  }
  async function saveOfficer(o) {
    const rec = await db.get('officers', o.id); if (!rec || !S.key) return;
    rec.secret = await seal(S.key, { name: o.name, county: o.county, token: o.token, expires: o.expires, canSet: !!o.canSet });
    await db.put('officers', rec);
  }
  // A tablet from before encryption kept this officer's visits and photos in the clear: lock them now.
  async function lockOld(id) {
    const mine = (await db.all('visits')).filter((x) => x.officer === id), cids = new Set(mine.map((x) => x.cid));
    for (const x of mine) if (!x.box) await putVisit(x);
    for (const p of await db.all('photos')) if (p.blob && cids.has(p.cid)) await putPhoto(p.id, p.cid, p.key, p.blob);
  }
  let lastUse = Date.now();

  // ---------------------------------------------------------------- state
  // screen: boot, login, menu, start (pick the place), q (a question), end, saved, records, settings, logout, discard
  const S = {
    screen: 'boot', officer: null, offRec: null, list: [], visit: null, pos: 0, ans: {}, pmeta: {}, photos: {}, rec: null,
    flash: '', bad: false, prefill: '', busy: false, syncing: false, gps: null, discard: null, upd: false, reach: null, key: null, resume: null,
    set: { size: 'm', theme: 'light', autosend: true, color: 'navy' },
  };
  const el = { app: document.getElementById('app'), bl: document.getElementById('bl'), where: document.getElementById('where'), net: document.getElementById('net'), netT: document.getElementById('net-t'), prog: document.getElementById('prog'), screen: document.getElementById('screen') };
  const recs = () => S.list;
  const LAST = 'niis-field-last-officer';
  const UPDATED = 'niis-field-updated';
  function reloadNow() { try { sessionStorage.setItem(UPDATED, '1'); } catch { /* private mode */ } location.reload(); }
  const canSend = () => navigator.onLine && S.reach !== false;
  const say = (msg, bad) => { S.flash = msg; S.bad = !!bad; };

  // Settings. Every officer picks the colour theme (navy unless they change it). Text size, the screen and sending
  // by themselves stay at the NIIS defaults in LOCKED unless an administrator opens them for the officer in the
  // console (Field officers, App settings); the server says so at sign-in and whenever the tablet checks for
  // visits sent back. What an officer chose is kept, and comes back if the administrator opens the settings again.
  const LOCKED = { size: 'm', theme: 'light', autosend: true };
  const may = () => !!(S.officer && S.officer.canSet);
  const eff = (k) => (k === 'color' || may() ? S.set[k] : LOCKED[k]);
  function loadSet() { try { Object.assign(S.set, JSON.parse(localStorage.getItem(SETTINGS) || '{}')); } catch { /* defaults */ } if (!COLORS[S.set.color]) S.set.color = 'navy'; }
  function applySet() {
    const root = document.documentElement, th = eff('theme');
    if (th === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', th);
    root.setAttribute('data-size', eff('size'));
    root.setAttribute('data-color', S.set.color);
    try { localStorage.setItem(SETTINGS, JSON.stringify(S.set)); } catch { /* private mode */ }
  }

  // ---------------------------------------------------------------- the form engine
  const show = (q) => !(q.only && !q.only.includes(S.visit)) && !(q.not && q.not.includes(S.visit));
  const consentKey = () => (S.visit === 'prices' ? 'consent_seller' : 'consent');
  const agreed = () => S.ans[consentKey()] === 0;
  const refused = () => S.ans[consentKey()] === 1;
  function seq() {
    const a = S.ans, out = [];
    START.forEach((q) => { if (show(q)) out.push({ q, p: null }); });
    if (!agreed()) return out;
    QS.filter((q) => q.v === 'sig').forEach((q) => { if (!q.showIf || q.showIf(a)) out.push({ q, p: null }); });
    const vq = QS.filter((q) => q.v === S.visit);
    vq.filter((q) => !q.loop).forEach((q) => { if (!q.showIf || q.showIf(a)) out.push({ q, p: null }); });
    if (S.visit === 'home') { const n = Math.min(a.H2 || 0, 15); for (let p = 0; p < n; p++) vq.filter((q) => q.loop).forEach((q) => out.push({ q, p })); }
    return out;
  }
  const key = (it) => (it.p == null ? it.q.id : it.q.id + '#' + it.p);
  const nameOf = (p) => { const n = String(S.ans['P1#' + p] || '').trim(); return n || 'this person'; };
  const fill = (s, it) => s.replace(/\{name\}/g, it.p == null ? 'this person' : nameOf(it.p)).replace(/\{place\}/g, PLACE_WORD[S.visit] || 'place').replace(/\{who\}/g, ((VIS[S.visit] || {}).who || '').replace(/^./, (c) => c.toLowerCase()));
  function problem(it) {
    const q = it.q, v = S.ans[key(it)];
    // hard limits, the same as the ODK form's (fieldform/data.js: min, hi, max and the "limit" message)
    if (q.type === 'count' && v != null && q.max) { const m = q.max(S.ans); if (m != null && v > m) return 'This cannot be more than ' + m + ', the answer to ' + (q.id === 'H2' ? 'H1' : 'S3') + '.'; }
    if (q.type === 'count' && v != null && (v < (q.min || 0) || (q.hi && v > q.hi))) return q.limit || 'Type a number of zero or more.';
    if (q.type === 'number' && v && !v.na && v.v !== '') { const n = Number(v.v); if (!isFinite(n) || n < 0) return 'Type a number of zero or more.'; if (q.range && (n < q.range[0] || n > q.range[1])) return 'These questions are for people aged ' + q.range[0] + ' or older. Check the age.'; }
    if (q.type === 'numbers' && v && v.some((x) => x !== '' && !(Number(x) >= 0))) return 'Type each result as a number of zero or more.';
    return '';
  }
  // a soft check: an unusual answer the officer confirms before going on ('' when there is none)
  function caution(it) {
    const q = it.q, k = key(it);
    let w = '';
    try { if (q.warn) w = q.warn(S.ans, S.ans[k], it.p) || ''; if (!w && q.type === 'gps' && typeof GEO !== 'undefined') w = GEO.check(COUNTIES[S.ans.county], S.ans[k]); } catch { w = ''; }
    return w;
  }
  // the same place visited twice: the visit, its EA and its home number or place name, on this tablet
  const dupKey = (r) => { const a = r.ans || {}, ea = String(a.ea || '').trim().toUpperCase(), l = recLabel(r).trim().toLowerCase(); return ea && l ? r.visit + '|' + ea + '|' + l : ''; };
  const eaText = (ea) => { const e = String(ea || '').trim().toUpperCase(); return /^EA[-\s\d]/.test(e) ? e : 'EA ' + e; };
  const dupOf = (r) => { const k = dupKey(r); return k ? recs().find((x) => x.cid !== r.cid && x.dupKey === k) || null : null; };
  function answered(it) {
    const q = it.q, v = S.ans[key(it)];
    if (q.type === 'choice') return v !== undefined;
    if (q.type === 'multi') return Array.isArray(v) && v.length > 0;
    if (q.type === 'number') return !!v && (v.na || v.v !== '');
    if (q.type === 'numbers') return Array.isArray(v) && v.length === 3 && v.every((x) => x !== '');
    if (q.type === 'count') return typeof v === 'number';
    if (q.type === 'photo') return !!S.pmeta[key(it)];
    if (q.type === 'text') return typeof v === 'string' && v.trim() !== '';
    if (q.type === 'gps') return !!v && (v.lat != null || !!v.missing);
    return false;
  }
  function fedOf() { const fed = new Set(); seq().forEach((it) => { if (answered(it)) (it.q.feeds || []).forEach((c) => fed.add(c)); }); return fed; }
  function tally(r) { const list = seq(); r.total = list.length; r.done = list.filter(answered).length; }
  const feedsOf = (v) => { const s = new Set(); QS.filter((q) => q.v === v).forEach((q) => (q.feeds || []).forEach((c) => s.add(c))); return s; };
  const labelOf = (r) => (r.label ? esc(VIS[r.visit].name) + ' · ' + esc(r.label) : esc(VIS[r.visit].name));
  const recLabel = (r) => { const a = r.ans || {}; return r.visit === 'home' ? (typeof a.home_no === 'number' ? 'Home no. ' + a.home_no : '') : String(a.place_name || '').trim(); };

  // ---------------------------------------------------------------- visits on the tablet
  let saveTimer = null;
  function saveNow(r) { clearTimeout(saveTimer); if (r && r.touched) return putVisit(r).catch((e) => { say('This tablet could not save the answer: ' + e.message, true); rerender(); }); return Promise.resolve(); }
  function touch() { const r = S.rec; if (!r) return; r.touched = true; r.pos = S.pos; r.label = recLabel(r); clearTimeout(saveTimer); saveTimer = setTimeout(() => saveNow(r), 300); }
  function load(r) {
    S.rec = r; S.visit = r.visit; S.ans = r.ans; S.pmeta = r.photos; S.pos = r.pos || 0; S.photos = {};
    Object.keys(r.photos || {}).forEach((k) => getPhotoBlob(r.cid + '|' + k).then((blob) => {
      if (blob && S.rec === r) { S.photos[k] = URL.createObjectURL(blob); if (S.screen === 'q') rerender(); }
    }).catch(() => {}));
  }
  function openNew(v) {
    const r = { cid: uuid(), officer: S.officer.id, visit: v, started: nowIso(), ans: {}, photos: {}, pos: 0, status: 'draft', formVersion: FORM_VERSION, touched: false };
    const ci = COUNTIES.indexOf(S.officer.county); if (ci >= 0) r.ans.county = ci;
    recs().push(r); load(r); S.screen = 'q';
  }
  function clearOpen() {
    Object.values(S.photos).forEach((u) => URL.revokeObjectURL(u));
    S.rec = null; S.visit = null; S.pos = 0; S.ans = {}; S.pmeta = {}; S.photos = {}; S.gps = null;
  }
  function leave(to) {
    const r = S.rec;
    if (r && r.status === 'draft') {
      r.pos = S.pos; tally(r);
      if (!r.touched) recs().splice(recs().indexOf(r), 1);
      else { saveNow(r); say('Your ' + VIS[r.visit].name.toLowerCase() + ' visit is saved as a draft. Carry on from Records.'); }
    }
    clearOpen(); S.screen = to;
    if (S.upd && to === 'menu') reloadNow();
  }
  async function finish() {
    const r = S.rec, list = seq(), keep = new Set(list.map(key));
    // keep only what the visit still asks: an earlier change can hide questions answered before it
    Object.keys(r.ans).forEach((k) => { if (!keep.has(k)) delete r.ans[k]; });
    for (const k of Object.keys(r.photos)) if (!keep.has(k)) { delete r.photos[k]; await db.del('photos', r.cid + '|' + k); }
    tally(r); r.refused = refused(); r.fed = r.refused ? 0 : fedOf().size; r.label = recLabel(r); r.dupKey = dupKey(r);
    r.status = 'ready'; r.doneAt = nowIso(); r.pos = S.pos; r.touched = true;
    await saveNow(r);
    S.screen = 'saved'; rerender(); sync(false);
  }
  async function discard(cid) {
    const r = recs().find((x) => x.cid === cid); if (!r || r.status !== 'draft' || r.returned) return; // a visit sent back must be corrected, not deleted
    recs().splice(recs().indexOf(r), 1);
    await db.del('visits', cid);
    for (const k of Object.keys(r.photos || {})) await db.del('photos', cid + '|' + k);
    say('The draft is deleted from this tablet.');
  }

  // ---------------------------------------------------------------- photos: smaller on the tablet before they are kept
  async function shrink(file) {
    let src = null, w, h;
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); w = src.width; h = src.height; } catch { src = null; }
    if (!src) {
      src = await new Promise((resolve, reject) => { const im = new Image(); im.onload = () => resolve(im); im.onerror = reject; im.src = URL.createObjectURL(file); });
      w = src.naturalWidth; h = src.naturalHeight;
    }
    const s = Math.min(1, 1600 / Math.max(w, h)), cw = Math.round(w * s), ch = Math.round(h * s);
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    cv.getContext('2d').drawImage(src, 0, 0, cw, ch);
    return new Promise((resolve) => cv.toBlob(resolve, 'image/jpeg', 0.8));
  }
  async function takePhoto(k, file) {
    const r = S.rec;
    try {
      const blob = await shrink(file);
      const sha = hex(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
      await putPhoto(r.cid + '|' + k, r.cid, k, blob);
      if (S.rec !== r) return;
      if (S.photos[k]) URL.revokeObjectURL(S.photos[k]);
      S.pmeta[k] = { sha, bytes: blob.size, sent: false }; S.photos[k] = URL.createObjectURL(blob);
      touch(); rerender();
    } catch (e) { say('This photo could not be kept. Take it again.', true); rerender(); }
  }

  // ---------------------------------------------------------------- location
  function findLocation(k) {
    if (!navigator.geolocation) { S.gps = { k, err: 'This tablet cannot find a location.', failed: true }; rerender(); return; }
    S.gps = { k, busy: true }; rerender();
    navigator.geolocation.getCurrentPosition((pos) => {
      if (!S.rec) return;
      const c = pos.coords;
      S.ans[k] = { lat: +c.latitude.toFixed(6), lon: +c.longitude.toFixed(6), accuracy: Math.round(c.accuracy), at: new Date(pos.timestamp).toISOString() };
      S.gps = null; touch(); rerender();
    }, (err) => {
      S.gps = { k, failed: true, err: err.code === 1 ? 'The tablet did not let the field app use the location. Allow it for this site in the browser settings, then try again.'
        : err.code === 3 ? 'The tablet took too long. Go outside, away from walls and roofs, and try again.' : 'The tablet could not find the location. Try again.' };
      rerender();
    }, { enableHighAccuracy: true, timeout: 45000, maximumAge: 0 });
  }

  // ---------------------------------------------------------------- talking to the NIIS server
  async function api(path, opts, token) {
    const headers = Object.assign({}, (opts && opts.headers) || {});
    if (token) headers.Authorization = 'Bearer ' + token;
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 60000);
    try {
      const res = await fetch(API + path, Object.assign({}, opts, { headers, signal: ctl.signal, cache: 'no-store' }));
      let body = {}; try { body = await res.json(); } catch { /* not JSON */ }
      S.reach = true;
      return { ok: res.ok, status: res.status, body };
    } catch {
      S.reach = false;
      return { ok: false, status: 0, body: { error: 'The NIIS server could not be reached. Check the signal and try again.' } };
    } finally { clearTimeout(t); }
  }
  async function pinHash(id, pin, saltHex) {
    const salt = saltHex ? unhex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(id + ':' + pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, k, 256);
    return { salt: hex(salt), verifier: hex(bits) };
  }
  async function serverSignIn(id, pin, tablet) {
    return api('signin', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ officer: id, pin, tablet, device: (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '' }) });
  }
  const tokenOk = (o) => !!o.token && (!o.expires || new Date(o.expires) > new Date());
  // running as the Android app, or installed to the home screen: no need to offer the install page
  const installed = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true || document.referrer.startsWith('android-app://');

  // Signing in opens the officer's key: with the PIN, on the tablet; or, when the PIN lock does not open (a new
  // PIN from the console, five wrong PINs, the first sign-in on this tablet), with the recovery key the server
  // gives once it has checked the PIN. Then the key is locked again with this PIN, and the officer goes in.
  async function signIn(id, pin) {
    S.busy = true; say(''); rerender();
    const fail = (msg) => { S.busy = false; S.prefill = id; say(msg, true); rerender(); };
    try {
      const rec = await db.get('officers', id);
      const old = !!rec && !rec.v; // kept before encryption: a PIN check, and everything in the clear
      const tablet = (rec && rec.tablet) || newId();
      let raw = null, byPin = false, server = null;
      // 1. on the tablet
      if (rec && !rec.needServer) {
        if (old) { if (rec.verifier && (await pinHash(id, pin, rec.salt)).verifier === rec.verifier) raw = crypto.getRandomValues(new Uint8Array(32)); }
        else if (rec.pinBox) { raw = await openLock(await pinKey(id, pin, rec.salt, rec.iter), rec.pinBox); byPin = !!raw; }
      }
      // 2. with the server
      if (!raw) {
        if (!rec && !navigator.onLine) return fail('The first sign-in on this tablet needs signal. Find signal, then try again.');
        if (navigator.onLine) server = await serverSignIn(id, pin, tablet);
        if (!server || !server.status) {
          if (!rec) return fail(server.body.error);
          return fail(rec.needServer ? 'This tablet needs signal for your next sign-in. Find signal, then try again.' : await wrongPin(rec));
        }
        if (!server.ok) { if (rec) await wrongPin(rec); return fail(server.body.error || 'The sign-in did not work. Try again.'); }
        if (!rec || old) raw = crypto.getRandomValues(new Uint8Array(32)); // a new key for this officer on this tablet
        else {
          if (rec.recBox && server.body.recovery) raw = await openLock(await aes(b64u(server.body.recovery)), rec.recBox);
          if (!raw && rec.pinBox) { raw = await openLock(await pinKey(id, pin, rec.salt, rec.iter), rec.pinBox); byPin = !!raw; }
          if (!raw) return fail('Your visits on this tablet are still locked with your old PIN. Sign in once with the old PIN, or ask your supervisor for help.');
        }
      }
      const key = await aes(raw);
      let info = old ? { name: rec.name, county: rec.county, token: rec.token, expires: rec.expires } : rec && rec.secret ? await open(key, rec.secret) : {};
      // 3. a fresh token when the old one has run out, and the recovery lock if this tablet has none yet
      if (!server && navigator.onLine && (!tokenOk(info) || !rec.recBox)) {
        const r = await serverSignIn(id, pin, tablet);
        if (r.ok) server = r;
        else if (r.status && !tokenOk(info)) say('The NIIS server did not accept this sign-in: ' + r.body.error + ' Your visits stay on this tablet.', true);
      }
      if (server && server.ok) info = { name: server.body.officer.name, county: server.body.officer.county, token: server.body.token, expires: server.body.expires, canSet: server.body.officer.settings === true };
      // 4. lock the key again: with this PIN (unless it was the PIN that opened it) and with the recovery key
      const next = { id, v: 2, tablet, salt: byPin ? rec.salt : crypto.getRandomValues(new Uint8Array(16)), iter: byPin ? rec.iter : ITER,
        pinBox: byPin ? rec.pinBox : null, recBox: rec && !old ? rec.recBox || null : null, secret: await seal(key, info), tries: 0, needServer: false, at: nowIso() };
      if (!byPin) next.pinBox = await sealBytes(await pinKey(id, pin, next.salt, next.iter), raw);
      if (!next.recBox && server && server.ok && server.body.recovery) next.recBox = await sealBytes(await aes(b64u(server.body.recovery)), raw);
      (raw instanceof ArrayBuffer ? new Uint8Array(raw) : raw).fill(0);
      await db.put('officers', next);
      S.key = key;
      if (old) await lockOld(id);
      return enter(Object.assign({ id, tablet }, info), !!S.flash);
    } catch (e) {
      return fail('The sign-in did not work on this tablet: ' + e.message);
    } finally { S.busy = false; }
  }
  // A wrong PIN on the tablet. After five, only an online sign-in opens the visits again (with the recovery key),
  // so the PIN lock is thrown away and guessing the PIN on the tablet gets nowhere.
  async function wrongPin(rec) {
    rec.tries = (rec.tries || 0) + 1;
    if (rec.tries >= 5) {
      rec.needServer = true;
      if (rec.v && rec.recBox) rec.pinBox = null;
      if (!rec.v) rec.verifier = null;
      await db.put('officers', rec);
      return 'Too many wrong PINs on this tablet. Find signal, then sign in again.';
    }
    await db.put('officers', rec);
    return 'That number and PIN do not match. ' + plural(5 - rec.tries, 'try', 'tries') + ' left on this tablet.' + (navigator.onLine ? '' : ' If your PIN was changed, find signal first.');
  }
  async function enter(o, keepFlash) {
    S.officer = { id: o.id, name: o.name, county: o.county, canSet: !!o.canSet }; S.offRec = o; applySet();
    try { sessionStorage.setItem(SESSION, o.id); localStorage.setItem(LAST, o.id); } catch { /* private mode */ }
    S.list = await listVisits(o.id);
    S.screen = 'menu'; S.busy = false; if (!keepFlash) say('');
    // locked in the middle of a visit: back to the same question
    const back = S.resume && S.resume.officer === o.id && S.list.find((r) => r.cid === S.resume.cid && r.status === 'draft');
    S.resume = null; lastUse = Date.now();
    if (back) { load(back); S.screen = 'q'; }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    rerender(); sync(false); if (!eff('autosend')) pullReturned().catch(() => {});
  }
  // the key, and everything opened with it, leave memory
  function forget() { clearOpen(); S.key = null; S.officer = null; S.offRec = null; S.list = []; S.discard = null; applySet(); }
  function logOut(msg) {
    try { sessionStorage.removeItem(SESSION); } catch { /* private mode */ }
    S.prefill = S.officer ? S.officer.id : ''; forget();
    S.screen = 'login'; say(msg || 'You are logged out. Your visits stay on this tablet, locked.');
    if (S.upd) reloadNow();
  }
  // Left alone for ten minutes, the app locks: the open visit is saved and the officer types the PIN to carry on.
  async function lockNow() {
    if (!S.officer || S.busy) return;
    const r = S.rec, id = S.officer.id;
    if (r && r.status === 'draft' && r.touched) { r.pos = S.pos; tally(r); await saveNow(r); S.resume = { officer: id, cid: r.cid }; }
    forget(); S.prefill = id; S.screen = 'login';
    say('The field app locked itself after ten minutes without use. Your work is saved. Type your PIN to carry on.');
    rerender();
  }

  // Sends the signed-in officer's finished visits: photos first, then the visit. (Other officers' visits on this
  // tablet stay locked, and go the next time they sign in.) The server keeps a visit once even if it arrives
  // twice, so an interrupted send is simply repeated.
  let syncAgain = null;
  async function sync(force) {
    if (S.syncing || !navigator.onLine || !S.offRec || (!force && !eff('autosend'))) return;
    S.syncing = true; soft();
    const o = S.offRec, tried = new Set();
    try {
      for (const r of S.list.filter((x) => x.status === 'ready')) {
        if (S.offRec !== o) break; // locked or logged out meanwhile
        tried.add(r.cid);
        if (!tokenOk(o)) { r.err = 'signin'; await putVisit(r); continue; }
        let stop = false;
        for (const [k, m] of Object.entries(r.photos || {})) {
          if (m.sent) continue;
          const blob = await getPhotoBlob(r.cid + '|' + k);
          if (!blob) { delete r.photos[k]; continue; }
          const res = await api('photo?cid=' + encodeURIComponent(r.cid) + '&key=' + encodeURIComponent(k), { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'X-Sha256': m.sha }, body: blob }, o.token);
          if (res.ok) { m.sent = true; await putVisit(r); continue; }
          if (res.status === 401) { o.token = null; await saveOfficer(o); r.err = 'signin'; }
          else r.err = res.status ? res.body.error : null;
          await putVisit(r);
          stop = res.status === 0 || res.status >= 500; break;
        }
        if (stop) break;
        if (Object.values(r.photos || {}).some((m) => !m.sent)) continue;
        const res = await api('visits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload(r)) }, o.token);
        if (res.ok) {
          r.status = 'sent'; r.sentAt = nowIso(); r.receipt = res.body.receipt; r.err = null; r.returned = null;
          // once NIIS has a visit, its answers and photos leave the tablet; the list keeps the receipt
          for (const k of Object.keys(r.photos || {})) await db.del('photos', r.cid + '|' + k);
          r.ans = null; r.photos = {}; r.purged = true;
          await putVisit(r);
          continue;
        }
        if (res.status === 401) { o.token = null; await saveOfficer(o); r.err = 'signin'; await putVisit(r); continue; }
        r.err = res.status ? res.body.error : null; await putVisit(r);
        if (res.status === 0 || res.status >= 500) break;
      }
      await pullReturned();
    } catch (e) {
      console.error('[field sync]', e);
    } finally {
      S.syncing = false; soft();
      clearTimeout(syncAgain);
      const more = S.list.some((r) => r.status === 'ready' && !tried.has(r.cid));
      if (more) syncAgain = setTimeout(() => sync(force), 1500);
    }
  }
  // Visits the administrator sent back to this officer come back as drafts, with the note, the answers as NIIS
  // has them and the photos already on the server. The officer corrects them and finishes them again; they go
  // back under the same receipt, one version higher.
  let pulling = false;
  async function pullReturned() {
    const o = S.offRec; if (pulling || !o || !tokenOk(o) || !navigator.onLine) return;
    pulling = true;
    try {
      const res = await api('returned', { method: 'GET' }, o.token);
      if (!res.ok) return;
      // the administrator may have opened or locked this officer's settings since the last check
      const can = res.body.officer && res.body.officer.settings;
      if (typeof can === 'boolean' && can !== !!o.canSet && S.offRec === o) {
        o.canSet = can; if (S.officer) S.officer.canSet = can;
        await saveOfficer(o); applySet(); soft();
      }
      if (!Array.isArray(res.body.visits)) return;
      let n = 0;
      for (const v of res.body.visits) {
        if (!VIS[v.visit] || !S.officer || S.officer.id !== o.id) continue;
        const have = S.list.find((r) => r.cid === v.client_id);
        if (have && (have.status === 'ready' || S.rec === have || (have.returned && have.returned.version >= v.version))) continue;
        const photos = {}; (v.photos || []).forEach((p) => { photos[p.key] = { sha: p.sha256, bytes: p.bytes, sent: true, server: true }; });
        const r = Object.assign(have || {}, { cid: v.client_id, officer: o.id, visit: v.visit, started: v.started_at || nowIso(), ans: v.answers || {}, photos, pos: 0,
          status: 'draft', formVersion: FORM_VERSION, touched: true, receipt: v.receipt, purged: false, err: null, total: 0, done: 0,
          returned: { note: v.note || '', version: v.version || 1, at: v.returned_at || nowIso() } });
        r.label = recLabel(r);
        if (!have) S.list.push(r);
        await putVisit(r); n++;
      }
      if (n && ['menu', 'records'].includes(S.screen)) { say(plural(n, 'visit was', 'visits were') + ' sent back to you to correct. Find ' + (n === 1 ? 'it' : 'them') + ' under Records.'); soft(); }
    } finally { pulling = false; }
  }
  function payload(r) {
    const a = r.ans, c = r.visit === 'prices' ? a.consent_seller : a.consent;
    return {
      client_id: r.cid, visit: r.visit, county: COUNTIES[a.county] || null, area: a.area === 0 ? 'rural' : a.area === 1 ? 'urban' : null,
      ea: a.ea || null, home_no: typeof a.home_no === 'number' ? a.home_no : null, place_name: a.place_name || null, location: a.location || null,
      consent: c === 0 ? true : c === 1 ? false : null, form_version: r.formVersion, started_at: r.started, finished_at: r.doneAt,
      answers: a, photos: Object.entries(r.photos || {}).map(([k, m]) => ({ key: k, sha256: m.sha, bytes: m.bytes })),
    };
  }

  // ---------------------------------------------------------------- screens
  const tickSvg = '<svg width="16" height="16" viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function answerUI(it) {
    const q = it.q, k = key(it), v = S.ans[k];
    if (q.type === 'choice' || q.type === 'multi') {
      const cls = q.tight ? ' tight' : q.opts.length > 5 ? ' many' : '';
      return '<div class="ans' + cls + '" role="group" aria-label="Answers">' + q.opts.map((o, i) => {
        const on = q.type === 'choice' ? v === i : Array.isArray(v) && v.includes(i);
        return '<button type="button" class="opt" data-act="pick" data-i="' + i + '" aria-pressed="' + on + '"><span class="l">' + LET[i] + '</span><span class="t">' + esc(o) + '</span>' + (q.type === 'multi' ? '<span class="tick">' + tickSvg + '</span>' : '') + '</button>';
      }).join('') + '</div>';
    }
    if (q.type === 'number') {
      const val = v || { v: '', cur: 'L$', na: false };
      const cur = q.cur ? '<div class="seg" role="group" aria-label="Currency">' + ['L$', 'US$'].map((c) => '<button type="button" data-act="cur" data-c="' + c + '" aria-pressed="' + (val.cur === c) + '">' + c + '</button>').join('') + '</div>' : '';
      return '<div class="ans"><div class="field">' + cur + '<input id="in-' + esc(k) + '" class="big" inputmode="decimal" autocomplete="off" placeholder="0" data-act="num" value="' + esc(val.na ? '' : val.v) + '"' + (val.na ? ' disabled' : '') + ' aria-label="Answer">' + (q.unit ? '<span class="unit">' + esc(q.unit) + '</span>' : '') + '</div>' +
        (q.na ? '<button type="button" class="chip" data-act="na" aria-pressed="' + !!val.na + '">' + esc(q.na) + '</button>' : '') + '</div>';
    }
    if (q.type === 'numbers') {
      const val = v || ['', '', ''];
      return '<div class="ans"><div class="trio">' + q.fields.map((f, i) => '<label for="in-' + esc(k) + '-' + i + '">' + esc(f[0]) + ' (' + esc(f[1]) + ')<input id="in-' + esc(k) + '-' + i + '" class="big" inputmode="decimal" autocomplete="off" placeholder="0" data-act="nums" data-i="' + i + '" value="' + esc(val[i]) + '"></label>').join('') + '</div></div>';
    }
    if (q.type === 'count') {
      return '<div class="ans"><div class="step"><button type="button" data-act="dec" aria-label="One less">−</button><input id="in-' + esc(k) + '" inputmode="numeric" autocomplete="off" placeholder="–" data-act="cnt" value="' + (typeof v === 'number' ? v : '') + '" aria-label="Count"><button type="button" data-act="inc" aria-label="One more">+</button></div></div>';
    }
    if (q.type === 'photo') {
      if (S.pmeta[k]) return '<div class="ans"><div class="shot">' + (S.photos[k] ? '<img src="' + S.photos[k] + '" alt="The photo you took">' : (S.pmeta[k].server ? '<span class="help">This photo is already with NIIS. Take it again only if the note asks for it.</span>' : '<span class="help">Photo kept on this tablet.</span>')) + '<button type="button" class="chip" data-act="retake">Take it again</button></div></div>';
      return '<div class="ans"><label class="drop" for="in-' + esc(k) + '">' + ic('camera') + '<b>Take a photo</b><span>This opens the camera.</span></label><input id="in-' + esc(k) + '" type="file" accept="image/*" capture="environment" data-act="photo" hidden></div>';
    }
    if (q.type === 'text') return '<div class="ans"><input id="in-' + esc(k) + '" class="big txt" autocomplete="off" autocapitalize="' + (q.id === 'ea' ? 'characters' : 'words') + '" placeholder="' + esc(q.ph || 'First name') + '" data-act="text" value="' + esc(v || '') + '" aria-label="Answer"></div>';
    if (q.type === 'gps') {
      const g = S.gps && S.gps.k === k ? S.gps : null;
      if (v && v.lat != null) {
        const off = typeof GEO !== 'undefined' && GEO.check(COUNTIES[S.ans.county], v), good = v.accuracy <= 30 && !off; // precise, and in the county
        return '<div class="ans gps"><div class="fix' + (good ? ' good' : '') + '"><b>' + v.lat.toFixed(5) + ', ' + v.lon.toFixed(5) + '</b><span>Within ' + v.accuracy + ' m' + (v.accuracy > 100 ? '. Not precise yet: wait a moment outside, then find it again.' : good ? '. Good.' : '') + '</span></div>' +
          '<button type="button" class="chip" data-act="gps">' + ic('rotate') + 'Find it again</button></div>';
      }
      if (v && v.missing) return '<div class="ans gps"><div class="fix"><b>No location</b><span>' + esc(v.missing) + '</span></div><button type="button" class="chip" data-act="gps">' + ic('rotate') + 'Try again</button></div>';
      return '<div class="ans gps"><div class="stage" aria-hidden="true"><i></i><i></i>' + pin(78) + '</div><button type="button" class="btn" data-act="gps"' + (g && g.busy ? ' disabled' : '') + '>' + ic('pin') + (g && g.busy ? 'Finding the location… stand still' : 'Find the location') + '</button>' +
        (g && g.err ? '<p class="warn">' + esc(g.err) + '</p><button type="button" class="chip" data-act="nogps">Carry on without a location</button>' : '') + '</div>';
    }
    return '';
  }

  function renderBar() {
    const inside = S.officer && !['menu', 'login', 'logout', 'boot'].includes(S.screen);
    el.bl.innerHTML = inside ? '<button type="button" class="home" data-act="menu">' + ic('home') + 'Menu</button>' : BRAND;
    el.app.dataset.sc = S.screen;
    // the phone's status bar takes the colour of the top of the screen
    const top = getComputedStyle(document.documentElement).getPropertyValue(['boot', 'login', 'saved'].includes(S.screen) ? '--dom' : '--surface').trim();
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta && top) meta.setAttribute('content', top);
    const on = canSend();
    el.net.classList.toggle('on', on);
    el.netT.textContent = S.syncing ? 'Sending…' : on ? 'Online' : navigator.onLine ? 'No server' : 'Offline';
  }
  function counts() {
    const R = recs();
    return { r: R.filter((r) => r.status === 'draft' && r.returned).length, d: R.filter((r) => r.status === 'draft').length, w: R.filter((r) => r.status === 'ready').length, s: R.filter((r) => r.status === 'sent').length };
  }
  const flashHtml = () => { const f = S.flash; S.flash = ''; return f ? '<p class="flash' + (S.bad ? ' bad' : '') + '" role="alert">' + esc(f) + '</p>' : ''; };

  function renderScreen() {
    const sc = S.screen, view = el.screen;
    el.app.dataset.sc = sc;
    if (sc !== 'q' && sc !== 'end' && sc !== 'saved') el.prog.style.width = '0';
    if (sc === 'boot') { view.innerHTML = SPLASH; return; }
    if (sc === 'login') {
      el.where.textContent = 'Sign in';
      view.innerHTML = '<div class="sealtop">' + badge('md') + '<p>National ICT Intelligence Program</p></div><div class="signin"><h1>Sign In to Start Work</h1>' +
        '<p class="help">Use the officer number and the four-digit PIN your supervisor gave you.</p>' +
        '<form class="lg" id="lg" autocomplete="off" novalidate>' + flashHtml() +
        '<label for="lg-id">Officer number<input id="lg-id" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Your number" value="' + esc(S.prefill) + '"></label>' +
        '<label for="lg-pin">PIN<input id="lg-pin" class="pin" type="text" inputmode="numeric" autocomplete="off" placeholder="····" maxlength="4"></label>' +
        '<button type="submit" class="btn" id="lg-go" disabled>' + (S.busy ? 'Signing in…' : 'Sign in') + '</button></form>' +
        '<p class="fine">The first sign-in on a tablet needs signal; after that it works offline. Forgot your PIN? Ask your supervisor for a new one. <a href="/field/privacy.html" target="_blank" rel="noopener">Privacy policy</a>' +
        (installed() ? '' : ' · <a href="/field/install.html">Install the Android app</a>') + '</p></div>';
      return;
    }
    if (sc === 'menu') {
      const c = counts(), o = S.offRec || {};
      el.where.textContent = 'Menu';
      const stat = (lab, v, cls) => '<div class="mst' + (cls ? ' ' + cls : '') + '"><span>' + lab + '</span><b>' + v + '</b></div>';
      view.innerHTML = '<div class="qa">' + flashHtml() + '<div class="qk">' + esc(today()) + '</div><h1 class="q">' + esc(S.officer.name) + '</h1>' +
        '<div class="ids"><span>Officer <b>' + esc(S.officer.id) + '</b></span>' + (S.officer.county ? '<span><b>' + esc(S.officer.county) + '</b></span>' : '') + '</div>' +
        '<div class="stats">' + stat(c.d === 1 ? 'Draft' : 'Drafts', c.d, 'a') + stat('Waiting to send', c.w) + stat('Sent', c.s, 'a') + '</div>' +
        (!tokenOk(o) ? '<div class="alertbox"><b>Your visits cannot be sent from this tablet yet.</b><span>Sign in again while the tablet has signal, so NIIS knows the tablet is still yours. You can keep interviewing in the meantime.</span><button type="button" class="btn alt" data-act="resign">Sign in again</button></div>' : '') +
        (c.r ? '<div class="alertbox"><b>' + plural(c.r, 'visit was', 'visits were') + ' sent back to you to correct.</b><span>Open Records, read the note, correct the visit and finish it again. It keeps its receipt.</span><button type="button" class="btn alt" data-act="records">Open Records</button></div>' : '') +
        '<button type="button" class="go" data-act="interview"><span class="tx"><b>Interview</b><span class="w">Start a new visit and pick the place.</span></span>' + tablet('smile', 92, 'wave', true) + '</button>' +
        '<div class="mtiles">' +
        '<button type="button" class="mtile" data-act="records"><span class="ico">' + ic('inbox') + '</span><span class="tx"><b>Records</b><span class="w">' + (c.d + c.w ? [c.d ? plural(c.d, 'draft', 'drafts') : '', c.w ? c.w + ' waiting to send' : ''].filter(Boolean).join(', ') : 'Your visits on this tablet') + '</span></span></button>' +
        '<button type="button" class="mtile" data-act="settings"><span class="ico">' + ic('sliders') + '</span><span class="tx"><b>Settings</b><span class="w">' + (may() ? 'Theme, text size, screen and sending' : 'Theme, and what NIIS sets') + '</span></span></button></div>' +
        '<button type="button" class="mtile out" data-act="logout"><span class="ico">' + ic('logout') + '</span><span class="tx"><b>Log out</b><span class="w">End your turn on this tablet</span></span></button>' +
        '</div>';
      return;
    }
    if (sc === 'records') {
      const R = recs().slice().sort((a, b) => String(b.doneAt || b.started).localeCompare(String(a.doneAt || a.started)));
      const drafts = R.filter((r) => r.status === 'draft'), wait = R.filter((r) => r.status === 'ready'), sent = R.filter((r) => r.status === 'sent');
      const grp = (t, list, row, none, m) => '<div class="rgrp"><h3>' + t + ' <span' + (list.length && t === 'Drafts' ? ' class="on"' : '') + '>' + list.length + '</span></h3>' + (list.length ? list.map(row).join('') : '<p class="none">' + (m || '') + '<span>' + none + '</span></p>') + '</div>';
      const errOf = (r) => (r.err === 'signin' ? 'Sign in again with signal to send it.' : r.err ? r.err : '');
      el.where.textContent = 'Records';
      view.innerHTML = '<div class="qa">' + flashHtml() + '<div class="qk">On This Tablet</div><h1 class="q">Records</h1><p class="help">Every visit you start stays here until it is sent. You see only your own.</p>' +
        grp('Drafts', drafts, (r) => r.returned
          ? '<div class="rec"><span class="ico">' + ic('rotate') + '</span><span class="tx"><b>' + labelOf(r) + '</b><span>Sent back ' + dayHm(r.returned.at) + (r.receipt ? ' · receipt ' + esc(r.receipt) : '') + '</span><span class="err">' + esc(r.returned.note ? 'Note: ' + r.returned.note : 'Check the answers with your supervisor.') + '</span></span><span class="acts"><button type="button" class="btn" data-act="resume" data-id="' + r.cid + '">Correct it</button></span></div>'
          : '<div class="rec"><span class="ico">' + ic('doc') + '</span><span class="tx"><b>' + labelOf(r) + '</b><span>Started ' + dayHm(r.started) + (r.total ? ' · ' + r.done + ' of ' + r.total + ' questions answered' : '') + '</span></span><span class="acts"><button type="button" class="btn ghost" data-act="askdiscard" data-id="' + r.cid + '">Delete</button><button type="button" class="btn" data-act="resume" data-id="' + r.cid + '">Carry on</button></span></div>',
          'No drafts. A visit you leave before the end waits here.') +
        grp('Waiting to Send', wait, (r) => '<div class="rec ready"><span class="ico">' + ic(S.syncing ? 'cloudup' : 'calendar') + '</span><span class="tx"><b>' + labelOf(r) + '</b><span>Finished ' + dayHm(r.doneAt) + (r.refused ? ' · they did not agree' : ' · feeds ' + plural(r.fed || 0, 'indicator', 'indicators')) + '</span>' + (errOf(r) ? '<span class="err">' + esc(errOf(r)) + '</span>' : '') + '</span><span class="st">' + (S.syncing ? 'Sending…' : canSend() ? 'Ready' : 'Waiting') + '</span></div>',
          'Nothing waiting. A finished visit waits here until the tablet has signal.', cloud('sleep', 58)) +
        grp('Sent', sent, (r) => '<div class="rec sent"><span class="ico">' + ic('check') + '</span><span class="tx"><b>' + labelOf(r) + '</b><span>Sent ' + dayHm(r.sentAt) + (r.receipt ? ' · receipt ' + esc(r.receipt) : '') + '</span></span></div>',
          'Nothing sent yet.') + '</div>' +
        '<div class="foot"><span class="note l">' + (canSend() ? 'The tablet can reach NIIS.' : navigator.onLine ? 'The NIIS server cannot be reached right now. Visits wait here and go by themselves later.' : 'No signal. Visits wait here and go by themselves later.') + '</span><button type="button" class="btn" data-act="sendnow"' + (navigator.onLine && wait.length && !S.syncing ? '' : ' disabled') + '>' + ic('cloudup') + 'Send now</button></div>';
      return;
    }
    if (sc === 'discard') {
      const r = recs().find((x) => x.cid === S.discard);
      if (!r) { S.screen = 'records'; renderScreen(); return; }
      el.where.textContent = 'Records';
      view.innerHTML = '<div class="qa"><div class="qk">Draft</div><h1 class="q">Delete This Draft?</h1><p class="help">' + labelOf(r) + ', started ' + dayHm(r.started) + '. Its answers and photos leave this tablet and cannot be brought back. Delete only a visit started by mistake.</p></div>' +
        '<div class="foot"><button type="button" class="btn ghost" data-act="records">Keep it</button><button type="button" class="btn danger" data-act="discard">Delete the draft</button></div>';
      return;
    }
    if (sc === 'settings') {
      const seg = (k, opts, lab) => '<div class="seg sm" role="group" aria-label="' + lab + '">' + opts.map(([v, t]) => '<button type="button" data-act="set" data-k="' + k + '" data-v="' + v + '" aria-pressed="' + (String(S.set[k]) === v) + '">' + (k === 'color' ? '<i class="sw sw-' + v + '"></i>' : '') + t + '</button>').join('') + '</div>';
      const row = (b, s, ctl) => '<div class="srow"><span class="tx"><b>' + b + '</b>' + (s ? '<span>' + s + '</span>' : '') + '</span>' + ctl + '</div>';
      const locked = (b, s) => row(b, s, '<span class="lockd">' + ic('shield') + 'Supervisor</span>');
      const shut = (b, s, v) => row(b, s, '<span class="lockd">' + ic('lock') + v + '</span>');
      const box = (h, rows) => '<div class="sgrp"><h3>' + h + '</h3><div class="sbox">' + rows + '</div></div>';
      const SIZE = { m: 'Normal', l: 'Large', xl: 'Larger' }, SCREEN = { light: 'Light', dark: 'Dark', auto: 'Same as tablet' };
      el.where.textContent = 'Settings';
      view.innerHTML = '<div class="qa">' + flashHtml() + '<div class="qk">This Tablet</div><h1 class="q">Settings</h1>' +
        box('You Can Change', row('Theme', 'The colour of the app. Navy unless you pick another.', seg('color', [['navy', 'Navy'], ['blue', 'Royal Blue'], ['red', 'Red']], 'Theme'))) +
        (may()
          ? box('Opened for You by NIIS',
            row('Text size', 'For the questions and answers.', seg('size', [['m', 'Normal'], ['l', 'Large'], ['xl', 'Larger']], 'Text size')) +
            row('Screen', 'Light is easier to read in the sun.', seg('theme', [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Same as tablet']], 'Screen')) +
            row('Send finished visits by themselves', 'As soon as the tablet has signal.', seg('autosend', [['true', 'On'], ['false', 'Off']], 'Send by themselves')))
          : box('Locked by NIIS',
            shut('Text size', 'For the questions and answers.', SIZE[LOCKED.size]) +
            shut('Screen', 'Light is easier to read in the sun.', SCREEN[LOCKED.theme]) +
            shut('Send finished visits by themselves', 'As soon as the tablet has signal.', LOCKED.autosend ? 'On' : 'Off') +
            '<p class="snote">An administrator can open these for you in the NIIS console.</p>')) +
        box('Set by NIIS', row('Language', 'Translations can be added to the form later.', '<span class="val">English</span>') +
        row('Server', 'Where finished visits go.', '<span class="val">' + esc(location.host) + '</span>') +
        row('Form version', 'A new version arrives by itself the next time the app opens with signal.', '<span class="val">' + esc(FORM_VERSION) + '</span>') +
        locked('Change a visit after finishing it', 'Off. If something needs fixing, the supervisor sorts it out with you.') +
        locked('Remove visits once sent', 'On. Answers and photos leave the tablet once NIIS has them; Records keeps the receipt.') +
        locked('Encryption', 'On. Your visits, photos and name are encrypted on this tablet; your PIN opens them.') +
        locked('Lock when left alone', 'After ten minutes without use. Your work is saved; type your PIN to carry on.') +
        row('Privacy policy', 'What the app keeps, where, and why.', '<a class="val" href="/field/privacy.html" target="_blank" rel="noopener">Read it</a>')) + '</div>';
      return;
    }
    if (sc === 'logout') {
      const c = counts(), kept = [c.d === 1 ? '1 draft' : c.d ? c.d + ' drafts' : '', c.w === 1 ? '1 visit waiting to send' : c.w ? c.w + ' visits waiting to send' : ''].filter(Boolean).join(' and ');
      el.where.textContent = 'Log Out';
      view.innerHTML = '<div class="qa"><div class="qk">Officer ' + esc(S.officer.id) + '</div><h1 class="q">Log Out of NIIS?</h1><p class="help">' +
        (kept ? 'Your ' + kept + (c.d + c.w === 1 ? ' stays' : ' stay') + ' on this tablet.' + (c.w ? ' Visits waiting to send still go when there is signal.' : '') : 'You have nothing waiting on this tablet.') +
        ' The next person to sign in sees only their own visits.</p></div>' +
        '<div class="foot"><button type="button" class="btn ghost" data-act="menu">Stay signed in</button><button type="button" class="btn danger" data-act="signout">' + ic('logout') + 'Log out</button></div>';
      return;
    }
    if (sc === 'start') {
      el.where.textContent = 'New Visit';
      const PI = { home: ['house', 'b-blue'], school: ['school', 'b-navy'], health: ['health', 'b-red'], business: ['biz', 'b-navy'], prices: ['shop', 'b-sky'] };
      view.innerHTML = '<div class="qa">' + flashHtml() + '<div class="qk">New Visit</div><h1 class="q">Where Are You Today?</h1><p class="help">Pick the place on your assignment sheet. The form then asks only the questions for that place.</p><div class="tiles">' +
        FORM.visits.map((v) => {
          const nq = QS.filter((q) => q.v === v.id && !q.loop).length, np = QS.filter((q) => q.v === v.id && q.loop).length;
          const pi = PI[v.id] || ['doc', 'b-navy'];
          return '<button type="button" class="tile" data-act="visit" data-v="' + v.id + '"><span class="bub ' + pi[1] + '">' + ic(pi[0]) + '</span><span class="tx"><b>' + esc(v.name) + '</b><span class="w">' + esc(v.who) + '</span><span class="w2">' + esc(v.note) + '</span><span class="c"><span><strong>' + (nq + np) + '</strong> questions</span><span><strong>' + feedsOf(v.id).size + '</strong> indicators</span></span></span><span class="chev">' + ic('chev') + '</span></button>';
        }).join('') +
        '</div><p class="sub">Every visit starts with where you are and their agreement, then a three-question signal check.</p></div>' +
        '<div class="foot"><button type="button" class="btn ghost" data-act="menu">Back to menu</button><span class="note">Pick a place to begin</span></div>';
      return;
    }
    if (sc === 'end') {
      el.where.textContent = VIS[S.visit].name; el.prog.style.width = '100%';
      if (refused()) {
        view.innerHTML = '<div class="qa"><div class="qk">Their agreement</div><h1 class="q">They Did Not Agree</h1><p class="help">Thank them and end the visit. It is still saved and sent, so NIIS counts the refusal and the response rate stays right.</p></div>' +
          '<div class="foot"><button type="button" class="btn ghost" data-act="back">Back</button><button type="button" class="btn" data-act="finish">End the visit</button></div>';
        return;
      }
      const fed = fedOf(), n = seq().length, d = dupOf(S.rec);
      const dup = d ? '<p class="caution" role="status">You already have a ' + esc(VIS[S.visit].name.toLowerCase()) + ' visit for ' + esc(d.label) + ' in ' + esc(eaText(S.ans.ea)) + ' on this tablet (' + (d.status === 'sent' ? 'sent ' + dayHm(d.sentAt) : d.status === 'ready' ? 'waiting to send' : 'a draft') + '). Make sure this is a different one before you finish.</p>' : '';
      view.innerHTML = '<div class="qa"><div class="qk">End of the Questions</div><h1 class="q">Finish This Visit?</h1><p class="help">All ' + n + ' questions are answered. Go back to check any answer. Once you finish, the visit waits to be sent and can no longer be changed.</p>' + dup +
        '<p class="sub"><b style="color:var(--ink)">These answers feed ' + plural(fed.size, 'indicator', 'indicators') + '.</b> You never had to choose one.</p><div class="fed">' + [...fed].map((c) => '<span>' + esc(IND[c] || c) + '</span>').join('') + '</div></div>' +
        '<div class="foot"><button type="button" class="btn ghost" data-act="back">Back</button><button type="button" class="btn" data-act="finish">' + ic('check') + 'Finish visit</button></div>';
      return;
    }
    if (sc === 'saved') {
      const r = S.rec;
      el.where.textContent = VIS[r.visit].name; el.prog.style.width = '100%';
      view.innerHTML = '<div class="qa"><div class="party">' + confetti() + tablet('happy', 128, 'up', true) + '</div><h1 class="q">' + (r.status === 'sent' ? 'Sent to NIIS' : 'Saved on This Tablet') + '</h1><p class="help">' +
        (r.status === 'sent' ? 'NIIS has it. ' : S.syncing ? 'It is sending now. ' : 'It goes to NIIS by itself as soon as the tablet has signal. ') +
        'A supervisor then accepts it, or flags a problem to sort out with you.</p>' +
        (r.refused ? '' : '<div class="boxes"><div class="box"><span>Questions</span><div>' + ic('list') + (r.total || 0) + '</div></div><div class="box"><span>Indicators fed</span><div>' + ic('chart') + (r.fed || 0) + '</div></div></div>') +
        (r.receipt ? '<div class="receipt"><span>Receipt</span><b>' + esc(r.receipt) + '</b></div>' : '') +
        '<p class="sub">You can follow it under Records.</p></div>' +
        '<div class="foot"><button type="button" class="btn ghost" data-act="menu">Back to menu</button><button type="button" class="btn" data-act="restart">Start another visit</button></div>';
      return;
    }
    // a question
    const list = seq(); if (S.pos >= list.length) S.pos = list.length - 1; if (S.pos < 0) S.pos = 0;
    const it = list[S.pos], q = it.q, n = Math.min(S.ans.H2 || 0, 15);
    el.where.textContent = VIS[S.visit].name; el.prog.style.width = Math.round(S.pos / list.length * 100) + '%';
    const part = q.part && !q.v ? q.part : q.v === 'sig' ? 'Signal Check' : q.loop ? 'Each Person' : q.part;
    const right = q.loop ? 'Person ' + (it.p + 1) + ' of ' + n + (String(S.ans['P1#' + it.p] || '').trim() && q.id !== 'P1' ? ' · ' + esc(nameOf(it.p)) : '') : '';
    const pb = problem(it), ok = answered(it) && !pb, cw = ok ? caution(it) : '';
    view.innerHTML = '<div class="meta"><span>Question ' + (S.pos + 1) + ' of ' + list.length + (agreed() ? '' : '+') + '</span><span class="mr">' + (right ? '<span>' + right + '</span>' : '') + '<span class="type">' + esc(TYPE[q.type]) + '</span></span></div>' +
      '<div class="qa">' + flashHtml() + '<div class="qk">' + esc(VIS[S.visit].name) + (part ? ' · ' + esc(part) : '') + '</div><h1 class="q" id="qtext">' + esc(fill(q.q, it)) + '</h1>' + (q.read ? '<p class="read">' + esc(q.read) + '</p>' : '') + (q.help ? '<p class="help">' + esc(fill(q.help, it)) + '</p>' : '') +
      answerUI(it) + '<p class="warn" id="warn" role="alert"' + (pb ? '' : ' hidden') + '>' + esc(pb) + '</p><p class="caution" id="caution" role="status"' + (cw ? '' : ' hidden') + '>' + esc(cw) + '</p></div>' +
      '<div class="foot"><button type="button" class="btn ghost" data-act="back">Back</button><button type="button" class="btn' + (cw ? ' chk' : '') + '" data-act="next" id="next"' + (ok ? '' : ' disabled') + '>' + (cw ? 'Checked, next' : 'Next') + '</button></div>';
  }

  let lastScreen = '';
  function rerender() {
    renderBar(); renderScreen();
    const at = S.screen === 'q' ? S.rec && S.rec.cid + ':' + S.pos : S.screen;
    if (at !== lastScreen) {
      lastScreen = at; window.scrollTo(0, 0);
      const on = S.screen === 'q' && document.querySelector('.ans.tight .opt[aria-pressed="true"]');
      if (on) on.scrollIntoView({ block: 'nearest' });
    }
  }
  // after a background change (sending), without rebuilding a question someone may be typing into
  function soft() { renderBar(); if (!['q', 'login', 'boot', 'discard'].includes(S.screen)) renderScreen(); }
  let advance = null;
  function go(d) {
    clearTimeout(advance);
    const list = seq(), np = S.pos + d;
    if (np < 0) leave('start'); else if (np >= list.length) S.screen = 'end'; else S.pos = np;
    if (S.rec) { S.rec.pos = S.pos; if (S.rec.touched) saveNow(S.rec); }
    rerender();
  }
  function refreshNext() {
    const it = seq()[S.pos]; if (!it) return;
    const pb = problem(it), ok = answered(it) && !pb, cw = ok ? caution(it) : '';
    const w = document.getElementById('warn'), c = document.getElementById('caution'), n = document.getElementById('next');
    if (w) { w.textContent = pb; w.hidden = !pb; }
    if (c) { c.textContent = cw; c.hidden = !cw; }
    if (n) { n.disabled = !ok; n.textContent = cw ? 'Checked, next' : 'Next'; n.classList.toggle('chk', !!cw); }
  }

  // ---------------------------------------------------------------- events
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act;
    if (act === 'menu') { clearTimeout(advance); leave('menu'); rerender(); return; }
    if (act === 'interview') { S.screen = 'start'; rerender(); return; }
    if (act === 'records' || act === 'settings' || act === 'logout') { S.screen = act; rerender(); return; }
    if (act === 'signout') { logOut(); rerender(); return; }
    if (act === 'resign') { logOut('Type your PIN to sign in again. The tablet needs signal for this.'); rerender(); return; }
    if (act === 'resume') { const r = recs().find((x) => x.cid === b.dataset.id); if (r) { load(r); S.screen = 'q'; rerender(); } return; }
    if (act === 'askdiscard') { S.discard = b.dataset.id; S.screen = 'discard'; rerender(); return; }
    if (act === 'discard') { discard(S.discard).then(() => { S.discard = null; S.screen = 'records'; rerender(); }); return; }
    if (act === 'sendnow') { sync(true); return; }
    if (act === 'set') { const k = b.dataset.k; if (k !== 'color' && !may()) return; S.set[k] = k === 'autosend' ? b.dataset.v === 'true' : b.dataset.v; applySet(); rerender(); if (k === 'autosend') sync(false); return; }
    if (act === 'visit') { openNew(b.dataset.v); rerender(); return; }
    if (act === 'finish') { finish(); return; }
    if (act === 'restart') { leave('start'); rerender(); return; }
    if (act === 'back') { if (S.screen === 'end') { S.screen = 'q'; S.pos = seq().length - 1; rerender(); } else go(-1); return; }
    if (act === 'next') { go(1); return; }
    if (S.screen !== 'q') return;
    const it = seq()[S.pos]; if (!it) return;
    const k = key(it), q = it.q;
    if (act === 'pick') {
      const i = +b.dataset.i;
      if (q.type === 'choice') { S.ans[k] = i; touch(); rerender(); clearTimeout(advance); advance = setTimeout(() => go(1), 280); return; }
      let v = Array.isArray(S.ans[k]) ? S.ans[k].slice() : [];
      if (v.includes(i)) v = v.filter((x) => x !== i); else if (i === q.none) v = [i]; else v = v.filter((x) => x !== q.none).concat(i);
      S.ans[k] = v; touch(); rerender(); return;
    }
    if (act === 'cur') { const v = S.ans[k] || { v: '', cur: 'L$', na: false }; v.cur = b.dataset.c; S.ans[k] = v; touch(); rerender(); return; }
    if (act === 'na') { const v = S.ans[k] || { v: '', cur: 'L$', na: false }; v.na = !v.na; S.ans[k] = v; touch(); rerender(); return; }
    if (act === 'inc' || act === 'dec') { const v = typeof S.ans[k] === 'number' ? S.ans[k] : (act === 'inc' && q.min ? q.min - 1 : 0); S.ans[k] = Math.max(0, v + (act === 'inc' ? 1 : -1)); touch(); rerender(); return; }
    if (act === 'retake') { if (S.photos[k]) URL.revokeObjectURL(S.photos[k]); delete S.photos[k]; delete S.pmeta[k]; db.del('photos', S.rec.cid + '|' + k); touch(); rerender(); return; }
    if (act === 'gps') { findLocation(k); return; }
    if (act === 'nogps') { S.ans[k] = { missing: (S.gps && S.gps.err) || 'The tablet could not find the location.' }; S.gps = null; touch(); rerender(); }
  });
  const loginOk = () => { const i = document.getElementById('lg-id'), p = document.getElementById('lg-pin'); return !!i && !!p && /^[A-Za-z0-9-]{2,20}$/.test(i.value.trim()) && /^\d{4}$/.test(p.value); };
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'lg') return;
    e.preventDefault();
    if (loginOk() && !S.busy) signIn(document.getElementById('lg-id').value.trim().toUpperCase(), document.getElementById('lg-pin').value);
  });
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'lg-id' || t.id === 'lg-pin') {
      if (t.id === 'lg-pin') { const d = t.value.replace(/\D/g, '').slice(0, 4); if (d !== t.value) t.value = d; }
      document.getElementById('lg-go').disabled = !loginOk() || S.busy; return;
    }
    const act = t.dataset && t.dataset.act; if (!act || S.screen !== 'q') return;
    const it = seq()[S.pos], k = key(it);
    if (act === 'num') { const v = S.ans[k] || { v: '', cur: 'L$', na: false }; v.v = t.value.replace(/[^0-9.]/g, ''); if (t.value !== v.v) t.value = v.v; S.ans[k] = v; }
    if (act === 'nums') { const v = Array.isArray(S.ans[k]) ? S.ans[k] : ['', '', '']; v[+t.dataset.i] = t.value.replace(/[^0-9.]/g, ''); if (t.value !== v[+t.dataset.i]) t.value = v[+t.dataset.i]; S.ans[k] = v; }
    if (act === 'cnt') { const d = t.value.replace(/[^0-9]/g, ''); if (t.value !== d) t.value = d; if (d === '') delete S.ans[k]; else S.ans[k] = +d; }
    if (act === 'text') {
      if (it.q.id === 'ea' && t.value !== t.value.toUpperCase()) { const at = t.selectionStart; t.value = t.value.toUpperCase(); t.setSelectionRange(at, at); }
      S.ans[k] = t.value;
    }
    touch(); refreshNext();
  });
  document.addEventListener('change', (e) => {
    const t = e.target; if (!t.dataset || t.dataset.act !== 'photo' || !t.files || !t.files[0]) return;
    takePhoto(key(seq()[S.pos]), t.files[0]);
  });
  document.addEventListener('keydown', (e) => {
    if (S.screen !== 'q' || e.metaKey || e.ctrlKey || e.altKey) return;
    // Enter (or Go on a phone keyboard) moves on when the answer is complete
    if (e.key === 'Enter' && (e.target.tagName === 'INPUT' || e.target === document.body)) { e.preventDefault(); const n = document.getElementById('next'); if (n && !n.disabled) n.click(); return; }
    if (e.target.tagName === 'INPUT') return;
    const it = seq()[S.pos]; if (!it) return;
    if (it.q.type === 'choice' || it.q.type === 'multi') { const i = LET.indexOf(e.key.toUpperCase()); if (i >= 0 && i < it.q.opts.length) { const b = document.querySelector('.opt[data-i="' + i + '"]'); if (b) b.click(); } }
  });
  window.addEventListener('online', () => { S.reach = null; soft(); sync(false); });
  window.addEventListener('offline', soft);
  ['pointerdown', 'keydown', 'input'].forEach((t) => document.addEventListener(t, () => { lastUse = Date.now(); }, true));
  const idle = () => S.officer && Date.now() - lastUse > LOCK_MS;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') return; if (idle()) lockNow(); else sync(false); });
  setInterval(() => { if (idle()) lockNow(); }, 15000);
  setInterval(() => sync(false), 60000);

  // The app works offline through its service worker. A new version takes over at once; the page reloads
  // to use it as soon as nobody is in the middle of a visit.
  if ('serviceWorker' in navigator) {
    let had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!had) { had = true; return; }
      S.upd = true;
      if (['login', 'menu', 'records', 'settings'].includes(S.screen)) reloadNow();
    });
    navigator.serviceWorker.register('/field/sw.js', { scope: '/field/' }).catch((e) => console.warn('[field] offline use is not available:', e.message));
  }

  (async function boot() {
    loadSet(); applySet();
    try { await db.open(); } catch (e) {
      el.screen.innerHTML = '<div class="signin"><h1>This tablet cannot store visits</h1><p class="help">The browser refused storage (' + esc(e && e.message) + '). Use Chrome, not a private window.</p></div>';
      return;
    }
    let id = null, upd = false;
    try { id = sessionStorage.getItem(SESSION); upd = !!sessionStorage.getItem(UPDATED); sessionStorage.removeItem(UPDATED); } catch { /* private mode */ }
    try { S.prefill = id || localStorage.getItem(LAST) || ''; } catch { /* private mode */ }
    if (id) say(upd ? 'The field app was updated. Type your PIN to carry on.' : 'Type your PIN to carry on.');
    S.screen = 'login'; rerender();
  })();
})();
