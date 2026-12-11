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
    chevl: '<path d="M15 6l-6 6 6 6"/>',
    // a rosette with a tick: a visit a supervisor accepted
    approved: '<path d="M12 2.8l2.3 1.7 2.9-.2.9 2.7 2.3 1.8-.9 2.7.9 2.7-2.3 1.8-.9 2.7-2.9-.2L12 21.2l-2.3-1.7-2.9.2-.9-2.7-2.3-1.8.9-2.7-.9-2.7 2.3-1.8.9-2.7 2.9.2z"/><path d="M8.6 12.2l2.3 2.3 4.5-4.7"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 2H4.4z"/><path d="M9.8 21a2.4 2.4 0 0 0 4.4 0"/>',
    gear: '<path d="M10.4 4.9L10.6 2.2L13.4 2.2L13.6 4.9A7.3 7.3 0 0 1 15.9 5.8L18.0 4.1L19.9 6.0L18.2 8.1A7.3 7.3 0 0 1 19.1 10.4L21.8 10.6L21.8 13.4L19.1 13.6A7.3 7.3 0 0 1 18.2 15.9L19.9 18.0L18.0 19.9L15.9 18.2A7.3 7.3 0 0 1 13.6 19.1L13.4 21.8L10.6 21.8L10.4 19.1A7.3 7.3 0 0 1 8.1 18.2L6.0 19.9L4.1 18.0L5.8 15.9A7.3 7.3 0 0 1 4.9 13.6L2.2 13.4L2.2 10.6L4.9 10.4A7.3 7.3 0 0 1 5.8 8.1L4.1 6.0L6.0 4.1L8.1 5.8A7.3 7.3 0 0 1 10.4 4.9Z"/><circle cx="12" cy="12" r="2.9"/>',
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
  // Three colour themes, each led by one NIIP colour (app.css, data-color); red is the default. The characters
  // (a tablet, a cloud and a map pin) are original drawings in NIIP colours only; the fourth, the robot turaco,
  // is the bird from the website (public/robo-turaco.js) drawn flat, in its own colours. Each moving part is its
  // own group with its joint in app.css, so the motion section below can move it like an animator would.
  const COLORS = { navy: '#0B2C63', blue: '#2456D8', red: '#C81E2A' };
  const CC = { navy: '#0B2C63', navyLip: '#061D45', screen: '#DCE7FF', blue: '#2456D8', blueLip: '#163C9C', red: '#C81E2A', redLip: '#8F1520', sky: '#8FB0FF', dark: '#0A1F4D' };
  // on the dark photo of the saved screen: the tablet in royal blue, and confetti that shows on it
  const ON = {
    navy: { body: CC.blue, lip: CC.blueLip, conf: ['#FFFFFF', '#A9C2FF', '#5C86EE', '#F48A92'] },
    blue: { body: CC.blue, lip: CC.blueLip, conf: ['#FFFFFF', '#8FB0FF', '#2F63E8', '#F48A92'] },
    red: { body: CC.blue, lip: CC.blueLip, conf: ['#FFFFFF', '#FF8C93', '#D42531', '#8FB0FF'] },
  };
  const onDom = () => ON[S.set.color] || ON.navy;
  const eyes = (xs, y, mood) => (mood === 'happy'
    ? xs.map((x) => '<path d="M' + (x - 7) + ' ' + (y + 3) + 'q7 -9 14 0" fill="none" stroke="' + CC.navy + '" stroke-width="4.5" stroke-linecap="round"/>').join('')
    : xs.map((x) => '<ellipse cx="' + x + '" cy="' + y + '" rx="7" ry="9" fill="' + CC.navy + '"/><circle cx="' + (x + 2.6) + '" cy="' + (y - 3.4) + '" r="2.6" fill="#FFFFFF"/>').join(''));
  const wEyes = (xs, y, mood, line) => (mood === 'sleep'
    ? xs.map((x) => '<path d="M' + (x - 8) + ' ' + y + 'q8 6 16 0" fill="none" stroke="' + line + '" stroke-width="4" stroke-linecap="round"/>').join('')
    : xs.map((x) => '<ellipse cx="' + x + '" cy="' + y + '" rx="9" ry="11" fill="#FFFFFF"/>').join('') +
      '<g class="x-look">' + xs.map((x) => '<circle cx="' + (x + 2) + '" cy="' + (y + 2) + '" r="5" fill="' + CC.navy + '"/><circle cx="' + (x + 3.8) + '" cy="' + (y - 0.2) + '" r="1.7" fill="#FFFFFF"/>').join('') + '</g>');
  // the faces a character pulls when it is touched: "ouch" (eyes squeezed shut, mouth an O) and a giggle (happy eyes, open smile)
  const squint = (xs, y, c) => xs.map((x, i) => '<path d="' + (i ? 'M' + (x + 5) + ' ' + (y - 6) + 'L' + (x - 4) + ' ' + y + 'L' + (x + 5) + ' ' + (y + 6)
    : 'M' + (x - 5) + ' ' + (y - 6) + 'L' + (x + 4) + ' ' + y + 'L' + (x - 5) + ' ' + (y + 6)) + '" fill="none" stroke="' + c + '" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>').join('');
  const arcs = (xs, y, c) => xs.map((x) => '<path d="M' + (x - 7) + ' ' + (y + 3) + 'q7 -9 14 0" fill="none" stroke="' + c + '" stroke-width="4.5" stroke-linecap="round"/>').join('');
  const faces = (xs, y, eye, mx, my, mouth) => '<g class="x-oh">' + squint(xs, y, eye) + '<ellipse cx="' + mx + '" cy="' + (my + 2) + '" rx="5" ry="6" fill="' + mouth + '"/></g>' +
    '<g class="x-joy">' + arcs(xs, y, eye) + '<path d="M' + (mx - 9) + ' ' + (my - 3) + 'h18q0 11-9 11t-9-11z" fill="' + mouth + '"/></g>';
  const ARMS = { rest: ['M22 76C11 84 9 96 12 104', 'M98 76C109 84 111 96 108 104'], wave: ['M22 76C11 84 9 96 12 104', 'M98 72C111 66 117 54 115 38'], up: ['M22 70C9 60 5 46 7 32', 'M98 70C111 60 115 46 113 32'] };
  // the tablet, the main character; dom: it stands on a screen of the theme's colour
  function tablet(mood, w, arms, dom) {
    const h = Math.round(w * 150 / 120), B = dom ? onDom().body : CC.navy, BL = dom ? onDom().lip : CC.navyLip;
    const mouth = mood === 'happy' ? '<path d="M47 71h26q0 15-13 15t-13-15z" fill="' + CC.navy + '"/><ellipse cx="60" cy="81.5" rx="6" ry="3.2" fill="' + CC.red + '"/>'
      : '<path d="M51 74q9 9 18 0" fill="none" stroke="' + CC.navy + '" stroke-width="4.5" stroke-linecap="round"/>';
    return '<svg class="m tab" width="' + w + '" height="' + h + '" viewBox="0 0 120 150" aria-hidden="true">' +
      '<ellipse class="x-sh" cx="60" cy="145" rx="42" ry="5" fill="' + CC.navy + '" opacity=".12"/><g class="x-body">' +
      ARMS[arms || 'rest'].map((d, i) => '<g class="' + (i ? 't-ar' : 't-al') + '"><path d="' + d + '" fill="none" stroke="' + B + '" stroke-width="11" stroke-linecap="round"/></g>').join('') +
      '<ellipse cx="45" cy="139" rx="10" ry="6" fill="' + BL + '"/><ellipse cx="75" cy="139" rx="10" ry="6" fill="' + BL + '"/>' +
      '<rect x="18" y="14" width="84" height="122" rx="24" fill="' + BL + '"/><rect x="18" y="8" width="84" height="122" rx="24" fill="' + B + '"/>' +
      '<rect x="27" y="19" width="66" height="88" rx="14" fill="' + CC.screen + '"/>' +
      '<path d="M33 30q6-6 16-6" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity=".8"/><circle cx="60" cy="119" r="4" fill="#3A5C9E"/>' +
      '<ellipse class="x-blush" cx="37" cy="71" rx="6" ry="4" fill="' + CC.red + '"/><ellipse class="x-blush" cx="83" cy="71" rx="6" ry="4" fill="' + CC.red + '"/>' +
      '<g class="x-face"><g class="x-look"><g class="t-eyes">' + eyes([47, 73], 56, mood) + '</g></g>' + mouth + '</g>' + faces([47, 73], 56, CC.navy, 60, 76, CC.navy) + '</g></svg>';
  }
  // the cloud: visits waiting to be sent
  function cloud(mood, w) {
    const h = Math.round(w * 124 / 160);
    const shape = (f) => '<g fill="' + f + '"><circle cx="50" cy="64" r="30"/><circle cx="82" cy="46" r="34"/><circle cx="114" cy="64" r="28"/><rect x="24" y="62" width="116" height="40" rx="20"/></g>';
    const mouth = mood === 'sleep' ? '<ellipse cx="83" cy="86" rx="4" ry="3" fill="' + CC.dark + '"/>' : '<path d="M76 84q7 6 14 0" fill="none" stroke="' + CC.dark + '" stroke-width="4" stroke-linecap="round"/>';
    return '<svg class="m cloud' + (mood === 'sleep' ? ' sleep' : '') + '" width="' + w + '" height="' + h + '" viewBox="0 0 160 124" aria-hidden="true"><ellipse class="x-sh" cx="82" cy="117" rx="54" ry="5" fill="' + CC.navy + '" opacity=".12"/><g class="x-body">' +
      '<g transform="translate(0 6)">' + shape(CC.blueLip) + '</g>' + shape(CC.blue) + '<ellipse cx="62" cy="38" rx="13" ry="6" transform="rotate(-24 62 38)" fill="#FFFFFF" opacity=".2"/>' +
      '<g class="x-face"><g class="x-blink">' + wEyes([70, 96], 64, mood, CC.dark) + '</g>' + mouth + '</g>' + faces([70, 96], 64, '#FFFFFF', 83, 84, CC.dark) + '</g></svg>';
  }
  // the map pin: the location question
  function pin(w) {
    const h = Math.round(w * 144 / 110), P = 'M55 130C42 113 15 88 15 55A40 40 0 0 1 95 55C95 88 68 113 55 130Z';
    return '<svg class="m pin" width="' + w + '" height="' + h + '" viewBox="0 0 110 144" aria-hidden="true"><ellipse class="x-sh" cx="55" cy="139" rx="26" ry="5" fill="' + CC.navy + '" opacity=".14"/><g class="x-body">' +
      '<path d="' + P + '" transform="translate(0 5)" fill="' + CC.redLip + '"/><path d="' + P + '" fill="' + CC.red + '"/>' +
      '<ellipse cx="35" cy="32" rx="7" ry="12" transform="rotate(32 35 32)" fill="#FFFFFF" opacity=".22"/>' +
      '<g class="x-face"><g class="x-blink">' + wEyes([42, 68], 52, '', '#4A0A12') + '</g><path d="M48 72q7 7 14 0" fill="none" stroke="#4A0A12" stroke-width="4" stroke-linecap="round"/></g>' +
      faces([42, 68], 52, '#FFFFFF', 55, 72, '#4A0A12') + '</g></svg>';
  }
  // the padlock: signing in. It looks about while it checks the PIN, and smiles when it opens.
  function padlock(w) {
    const h = Math.round(w * 140 / 120), D = '#4A0A12';
    return '<svg class="m lock" width="' + w + '" height="' + h + '" viewBox="0 0 120 140" aria-hidden="true">' +
      '<g class="l-sh"><path d="M37 64V42a23 23 0 0 1 46 0v22" fill="none" stroke="#7F90B8" stroke-width="13" stroke-linecap="round"/>' +
      '<path d="M43 40a17 17 0 0 1 12-14" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" opacity=".6"/></g>' +
      '<g class="l-body"><rect x="16" y="62" width="88" height="70" rx="22" fill="' + CC.redLip + '"/><rect x="16" y="56" width="88" height="70" rx="22" fill="' + CC.red + '"/>' +
      '<ellipse cx="31" cy="69" rx="8" ry="4.5" transform="rotate(-24 31 69)" fill="#FFFFFF" opacity=".25"/>' +
      '<g class="l-eyes"><g class="l-blink">' + wEyes([45, 75], 84, '', D) + '</g></g>' +
      '<g class="l-joy">' + [45, 75].map((x) => '<path d="M' + (x - 8) + ' 88q8 -11 16 0" fill="none" stroke="#FFFFFF" stroke-width="4.5" stroke-linecap="round"/>').join('') + '</g>' +
      '<circle cx="60" cy="106" r="6" fill="' + D + '"/><path d="M57 107h6l2 11h-10z" fill="' + D + '"/></g></svg>';
  }
  // the robot turaco, the bird from the website: a Great Blue Turaco rebuilt as a small robot (steel legs, a
  // steel neck ring, a rivet at the wing). Faces right; perch() puts it in a spot where it can be tapped.
  const TU = { body: '#3B79BE', lip: '#2C5E9E', wing: '#2F64A6', wingLip: '#24508A', head: '#5E86C2', crest: '#11162E', crest2: '#1A2246', crestHi: '#2B3566',
    tail: '#3568A8', band: '#161C42', breast: '#B9B654', breastHi: '#CFCB6A', thigh: '#5A2318', leg: '#A9B2C0', foot: '#3E4560', beak: '#F5C928', beakLo: '#D9A916',
    tip: '#E64A35', steel: '#A9B2C0', steelHi: '#C9D0DA', joint: '#2A2F3B' };
  let birdN = 0;
  function turaco(w, left) {
    const n = ++birdN, h = Math.round(w * 132 / 112);
    const plates = [-72, -54, -36, -18, 0, 18, 36, 54, 72].map((a, i) => {
      const r = a * Math.PI / 180, x = (70 + 10.5 * Math.sin(r)).toFixed(1), y = (33 - 10.5 * Math.cos(r)).toFixed(1);
      return '<ellipse cx="' + x + '" cy="' + y + '" rx="5.4" ry="11.5" transform="rotate(' + a + ' ' + x + ' ' + y + ')" fill="' + (i % 2 ? TU.crest : TU.crest2) + '"/>';
    }).join('');
    const body = '<ellipse cx="56" cy="84" rx="24" ry="23" transform="rotate(-18 56 84)"';
    return '<svg class="m bird' + (left ? ' flip' : '') + '" width="' + w + '" height="' + h + '" viewBox="0 0 112 132" aria-hidden="true"><defs><clipPath id="tu' + n + '">' + body + '/></clipPath></defs>' +
      '<ellipse class="b-shadow" cx="52" cy="125" rx="25" ry="3.6" fill="' + CC.navy + '" opacity=".14"/><g class="b-all">' +
      '<g class="b-tail"><path d="M49 96 26 129" stroke="' + TU.wingLip + '" stroke-width="7.5" stroke-linecap="round"/><path d="M30 123.3 26 129" stroke="' + TU.band + '" stroke-width="7.5" stroke-linecap="round"/>' +
      '<path d="M45 93 12 124" stroke="' + TU.tail + '" stroke-width="8.5" stroke-linecap="round"/><path d="M17.8 118.6 12 124" stroke="' + TU.band + '" stroke-width="8.5" stroke-linecap="round"/></g>' +
      '<g class="b-legs"><path d="M51 106 50 121M63 106 64 121" stroke="' + TU.leg + '" stroke-width="3.6" stroke-linecap="round"/>' +
      '<path d="M50 121l7 .6M50 121l5.4 3M50 121l-4.6 .8M64 121l7 .6M64 121l5.4 3M64 121l-4.6 .8" stroke="' + TU.foot + '" stroke-width="2.6" stroke-linecap="round"/>' +
      '<circle cx="50.6" cy="113" r="2" fill="' + TU.foot + '"/><circle cx="63.6" cy="113" r="2" fill="' + TU.foot + '"/>' +
      '<ellipse cx="51.5" cy="103" rx="5.2" ry="6.4" fill="' + TU.thigh + '"/><ellipse cx="63" cy="103" rx="5.2" ry="6.4" fill="' + TU.thigh + '"/></g>' +
      '<g class="b-wingf"><path d="M52 62C64 66 64 84 54 96C47 103 36 104 28 101C35 93 38 76 52 62Z" fill="' + TU.wingLip + '"/></g>' +
      '<ellipse cx="56" cy="88" rx="24" ry="23" transform="rotate(-18 56 88)" fill="' + TU.lip + '"/>' + body + ' fill="' + TU.body + '"/>' +
      '<g clip-path="url(#tu' + n + ')"><ellipse cx="68" cy="91" rx="17" ry="17" fill="' + TU.breast + '"/><ellipse cx="72" cy="84" rx="6" ry="9" transform="rotate(-25 72 84)" fill="' + TU.breastHi + '" opacity=".7"/></g>' +
      '<g class="b-wing"><path d="M55 64C67 68 66 86 56 98C49 105 38 107 29 104C36 96 40 78 55 64Z" fill="' + TU.wingLip + '"/><path d="M55 62C67 66 66 84 56 96C49 103 38 104 30 101C37 93 41 76 55 62Z" fill="' + TU.wing + '"/>' +
      '<path d="M58 78C56 87 50 94 41 98M60 88C56 95 50 99 44 101" fill="none" stroke="' + TU.head + '" stroke-width="2" stroke-linecap="round" opacity=".7"/>' +
      '<circle cx="55" cy="70" r="3.6" fill="' + TU.steel + '"/><circle cx="55" cy="70" r="1.4" fill="' + TU.joint + '"/></g>' +
      '<ellipse cx="70" cy="64.5" rx="12.5" ry="4.6" fill="' + TU.steel + '"/><ellipse cx="70" cy="63.6" rx="12.5" ry="3.6" fill="' + TU.steelHi + '"/>' +
      '<g class="b-head"><g class="b-crest"><ellipse cx="70" cy="31" rx="15" ry="9" fill="' + TU.crest + '"/>' + plates + '<path d="M60 20Q65 15 71 14" fill="none" stroke="' + TU.crestHi + '" stroke-width="2.4" stroke-linecap="round"/></g>' +
      '<circle cx="71" cy="49" r="18.5" fill="' + TU.lip + '"/><circle cx="71" cy="47" r="18.5" fill="' + TU.head + '"/><path d="M56 41Q61 32 71 30" fill="none" stroke="#7FA0D3" stroke-width="2.2" stroke-linecap="round" opacity=".7"/>' +
      '<g class="b-lower"><path d="M86 53Q94 53.5 98.5 53Q94 57 87 57.5Z" fill="' + TU.beakLo + '"/></g>' +
      '<g class="b-upper"><path d="M85 46.5Q96 45.5 102.5 51Q96 53.6 86 54Z" fill="' + TU.beak + '"/><path d="M97.6 48.4Q100.6 49.4 102.5 51Q100.6 52.4 97.6 53Z" fill="' + TU.tip + '"/></g>' +
      '<g class="b-eyes"><ellipse cx="72" cy="45" rx="6.6" ry="7.6" fill="#FFFFFF"/><circle cx="74" cy="46.2" r="3.9" fill="' + CC.navy + '"/><circle cx="75.4" cy="44.2" r="1.5" fill="#FFFFFF"/>' +
      '<ellipse cx="84.6" cy="43.6" rx="4.3" ry="6.2" fill="#FFFFFF"/><circle cx="85.8" cy="44.8" r="2.8" fill="' + CC.navy + '"/><circle cx="86.7" cy="43.3" r="1.1" fill="#FFFFFF"/></g>' +
      '<ellipse cx="66" cy="55.5" rx="4.6" ry="3" fill="' + CC.red + '" opacity=".22"/></g>' +
      '<g class="b-note"><path d="M101 33V21l7-2v10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="98.6" cy="33.4" rx="3.4" ry="2.7" fill="currentColor"/><ellipse cx="105.6" cy="29.6" rx="3.4" ry="2.7" fill="currentColor"/></g>' +
      '</g></svg>';
  }
  // where the bird stands on a screen; left: it faces left, into the screen
  const perch = (spot, w, left) => '<span class="perch ' + spot + '" data-bird="' + spot + '" data-keep="bird-' + spot + '">' + turaco(w, left) + '</span>';
  // confetti for a finished visit, placed by hand on both sides of the tablet (in a 372 x 270 box)
  const CONF = [[40, 40, 'r', 0, 20], [88, 22, 'c', 2], [24, 110, 'r', 2, -30], [70, 88, 'c', 3], [52, 162, 'r', 1, 60], [92, 136, 'r', 0, -15], [30, 214, 'c', 0], [82, 232, 'r', 2, 40],
    [332, 36, 'r', 2, -20], [286, 20, 'c', 0], [348, 110, 'r', 0, 35], [302, 86, 'c', 3], [322, 166, 'r', 1, -55], [284, 138, 'r', 2, 15], [344, 222, 'c', 2], [294, 236, 'r', 0, -35],
    [146, 16, 'r', 3, 70], [226, 12, 'c', 1]];
  const confetti = () => '<svg class="conf" viewBox="0 0 372 270" aria-hidden="true">' + CONF.map(([x, y, k, c, a], i) => '<g style="--dx:' + (186 - x) + 'px;--dy:' + (150 - y) + 'px;--i:' + i + '">' + (k === 'c'
    ? '<circle cx="' + x + '" cy="' + y + '" r="5" fill="' + onDom().conf[c] + '"/>'
    : '<rect x="' + (x - 4) + '" y="' + (y - 8) + '" width="8" height="16" rx="3" fill="' + onDom().conf[c] + '" transform="rotate(' + a + ' ' + x + ' ' + y + ')"/>') + '</g>').join('') + '</svg>';
  // the NIIP seal on a white disc: the loading screen and sign-in
  const badge = (k) => '<span class="badge ' + k + '"><img src="/field/icons/seal-256.png" alt="NIIP seal"></span>';
  const GROUND = '<svg class="ground" viewBox="0 0 412 200" preserveAspectRatio="none" aria-hidden="true"><g fill="#FFFFFF" opacity=".07"><circle cx="30" cy="210" r="120"/><circle cx="190" cy="236" r="110"/><circle cx="360" cy="200" r="126"/></g></svg>';
  // the opening screen (the same as index.html paints before the app starts): the seal fades in, the letters rise
  // and the bar fills while the bird flies in to land on the seal
  const SPLASH = '<div class="splash boot">' + GROUND + '<div class="sealwrap">' + badge('lg') + '</div>' +
    '<h1 aria-label="NIIS"><span style="--i:0">N</span><span style="--i:1">I</span><span style="--i:2">I</span><span style="--i:3">S</span></h1><p class="org">National ICT Intelligence Program</p><div class="load fill" role="progressbar" aria-label="Loading"><b></b></div></div>';
  // signing in: the padlock works on the PIN with the bird on top, and opens when the officer is in
  const SIGNING = (id) => '<div class="splash signing">' + GROUND + '<div class="sealwrap"><span class="badge lg">' + padlock(104) + '</span>' + perch('sign', 64, true) + '</div>' +
    '<h1 class="sg">Signing In</h1><p class="org">Officer ' + esc(id) + '</p><div class="load" role="progressbar" aria-label="Signing in"><b></b></div></div>';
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
    rec.secret = await seal(S.key, { name: o.name, county: o.county, token: o.token, expires: o.expires, canSet: !!o.canSet, photo: o.photo || null, photoSha: o.photoSha || null });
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
    set: { size: 'm', theme: 'dark', autosend: true, color: 'red', ui: 'console' },
  };
  const el = { app: document.getElementById('app'), bl: document.getElementById('bl'), where: document.getElementById('where'), net: document.getElementById('net'), netT: document.getElementById('net-t'), prog: document.getElementById('prog'), screen: document.getElementById('screen') };
  const recs = () => S.list;
  const LAST = 'niis-field-last-officer';
  const UPDATED = 'niis-field-updated';
  function reloadNow() { try { sessionStorage.setItem(UPDATED, '1'); } catch { /* private mode */ } location.reload(); }
  const canSend = () => navigator.onLine && S.reach !== false;
  const say = (msg, bad) => { S.flash = msg; S.bad = !!bad; };

  // Settings. Every officer picks the colour theme (red unless they change it). Text size, the screen and sending
  // by themselves stay at the NIIS defaults in LOCKED unless an administrator opens them for the officer in the
  // console (Field officers, App settings); the server says so at sign-in and whenever the tablet checks for
  // visits sent back. What an officer chose is kept, and comes back if the administrator opens the settings again.
  const LOCKED = { size: 'm', theme: 'dark', autosend: true };
  const may = () => !!(S.officer && S.officer.canSet);
  const eff = (k) => (k === 'color' || k === 'ui' || may() ? S.set[k] : LOCKED[k]);
  // the look (owner, 9 Dec 2026): Console, the NIIS Console's own Classic look (console.css) and the default: light, its
  // keys, Fluent 3D pictures, bank cards and real objects; or NIIS, the app's own dark glass. Every officer can pick it.
  const CON = () => S.set.ui === 'console';
  function loadSet() { try { Object.assign(S.set, JSON.parse(localStorage.getItem(SETTINGS) || '{}')); } catch { /* defaults */ } if (!COLORS[S.set.color]) S.set.color = 'red';
    // the glass look (Dec 2026) starts every tablet once on red and the dark screen; a later choice is kept
    if (S.set.look !== 2) { S.set.look = 2; S.set.color = 'red'; S.set.theme = 'dark'; }
    // the Console look is the default (owner, 9 Dec 2026): every tablet starts on it once; an officer's later choice is kept
    if (S.set.uiv !== 1) { S.set.uiv = 1; S.set.ui = 'console'; }
    if (S.set.ui !== 'niis') S.set.ui = 'console'; }
  function applySet() {
    const root = document.documentElement, th = CON() ? 'light' : eff('theme');
    root.setAttribute('data-ui', S.set.ui);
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
    if (q.type === 'number' && v && !v.na && v.v !== '') { const n = Number(v.v); if (!isFinite(n) || n < 0) return 'Type a number of zero or more.'; if (q.range && (n < q.range[0] || n > q.range[1])) return 'Must be ' + q.range[0] + ' or older. Check the age.'; }
    if (q.type === 'numbers' && v && v.some((x) => x !== '' && !(Number(x) >= 0))) return 'Each result must be 0 or more.';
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
      else { saveNow(r); say(VIS[r.visit].name + ' visit saved as a draft.'); }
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
      S.gps = { k, failed: true, err: err.code === 1 ? 'Location is blocked. Allow it in the browser settings.'
        : err.code === 3 ? 'Took too long. Go outside and try again.' : 'Location not found. Try again.' };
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
      return { ok: false, status: 0, body: { error: 'NIIS cannot be reached. Check the signal and try again.' } };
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
    S.busy = true; S.signing = id; say(''); S.screen = 'signing'; rerender();
    // the preloader stays at least a moment, so it reads as a step and not a flicker; then the lock opens, or shakes
    const t0 = performance.now(), hold = () => (still() ? null : wait(1400 - (performance.now() - t0)));
    const shown = () => (still() ? null : el.screen.querySelector('.signing'));
    const fail = async (msg) => {
      await hold(); const v = shown(); if (v) { v.classList.add('no'); await wait(520); }
      S.busy = false; S.prefill = id; say(msg, true); S.screen = 'login'; rerender();
    };
    const opened = async () => {
      await hold(); const v = shown(); if (!v) return;
      v.classList.add('open'); const b = v.querySelector('.perch'); if (b && b._b) { b._b.busy = false; b._b.act('hop'); }
      await wait(760);
    };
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
        if (!rec && !navigator.onLine) return fail('First sign-in needs signal. Find signal and try again.');
        if (navigator.onLine) server = await serverSignIn(id, pin, tablet);
        if (!server || !server.status) {
          if (!rec) return fail(server.body.error);
          return fail(rec.needServer ? 'Find signal to sign in.' : await wrongPin(rec));
        }
        if (!server.ok) { if (rec) await wrongPin(rec); return fail(server.body.error || 'Sign-in failed. Try again.'); }
        if (!rec || old) raw = crypto.getRandomValues(new Uint8Array(32)); // a new key for this officer on this tablet
        else {
          if (rec.recBox && server.body.recovery) raw = await openLock(await aes(b64u(server.body.recovery)), rec.recBox);
          if (!raw && rec.pinBox) { raw = await openLock(await pinKey(id, pin, rec.salt, rec.iter), rec.pinBox); byPin = !!raw; }
          if (!raw) return fail('Your visits are locked with your old PIN. Use it once, or ask your supervisor.');
        }
      }
      const key = await aes(raw);
      let info = old ? { name: rec.name, county: rec.county, token: rec.token, expires: rec.expires } : rec && rec.secret ? await open(key, rec.secret) : {};
      // 3. a fresh token when the old one has run out, and the recovery lock if this tablet has none yet
      if (!server && navigator.onLine && (!tokenOk(info) || !rec.recBox)) {
        const r = await serverSignIn(id, pin, tablet);
        if (r.ok) server = r;
        else if (r.status && !tokenOk(info)) say('NIIS refused the sign-in: ' + r.body.error, true);
      }
      if (server && server.ok) {
        const was = info || {}, pic = server.body.photo;
        info = { name: server.body.officer.name, county: server.body.officer.county, token: server.body.token, expires: server.body.expires, canSet: server.body.officer.settings === true,
          // the profile photo an administrator added (null: none); when the server could not say, keep the one this tablet has
          photo: pic === undefined ? was.photo || null : pic ? pic.data : null, photoSha: pic === undefined ? was.photoSha || null : pic ? pic.sha : null };
      }
      // 4. lock the key again: with this PIN (unless it was the PIN that opened it) and with the recovery key
      const next = { id, v: 2, tablet, salt: byPin ? rec.salt : crypto.getRandomValues(new Uint8Array(16)), iter: byPin ? rec.iter : ITER,
        pinBox: byPin ? rec.pinBox : null, recBox: rec && !old ? rec.recBox || null : null, secret: await seal(key, info), tries: 0, needServer: false, at: nowIso() };
      if (!byPin) next.pinBox = await sealBytes(await pinKey(id, pin, next.salt, next.iter), raw);
      if (!next.recBox && server && server.ok && server.body.recovery) next.recBox = await sealBytes(await aes(b64u(server.body.recovery)), raw);
      (raw instanceof ArrayBuffer ? new Uint8Array(raw) : raw).fill(0);
      await db.put('officers', next);
      S.key = key;
      if (old) await lockOld(id);
      await opened();
      return enter(Object.assign({ id, tablet }, info), !!S.flash);
    } catch (e) {
      return fail('Sign-in failed: ' + e.message);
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
      return 'Too many wrong PINs. Find signal to sign in.';
    }
    await db.put('officers', rec);
    return 'Wrong number or PIN. ' + plural(5 - rec.tries, 'try', 'tries') + ' left.' + (navigator.onLine ? '' : ' New PIN? Find signal first.');
  }
  async function enter(o, keepFlash) {
    S.officer = { id: o.id, name: o.name, county: o.county, canSet: !!o.canSet, photo: o.photo || null }; S.offRec = o; applySet();
    try { sessionStorage.setItem(SESSION, o.id); localStorage.setItem(LAST, o.id); } catch { /* private mode */ }
    S.list = await listVisits(o.id);
    S.screen = 'menu'; S.busy = false; S.greet = true; if (!keepFlash) say('');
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
    S.screen = 'login'; say(msg || 'Logged out. Your visits stay locked on this tablet.');
    if (S.upd) reloadNow();
  }
  // Left alone for ten minutes, the app locks: the open visit is saved and the officer types the PIN to carry on.
  async function lockNow() {
    if (!S.officer || S.busy) return;
    const r = S.rec, id = S.officer.id;
    if (r && r.status === 'draft' && r.touched) { r.pos = S.pos; tally(r); await saveNow(r); S.resume = { officer: id, cid: r.cid }; }
    forget(); S.prefill = id; S.screen = 'login';
    say('Locked after 10 minutes. Your work is saved.');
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
          r.status = 'sent'; r.sentAt = nowIso(); r.receipt = res.body.receipt; r.err = null; r.returned = null; r.approved = null;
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
      refreshPhoto(o).catch(() => {});
      // visits a supervisor accepted move from Sent to Approved
      let ok = 0;
      for (const v of Array.isArray(res.body.approved) ? res.body.approved : []) {
        const have = S.list.find((r) => r.cid === v.client_id);
        if (!have || have.status !== 'sent' || have.approved || !S.officer || S.officer.id !== o.id) continue;
        have.approved = { at: v.at || nowIso() }; await putVisit(have); ok++;
      }
      if (ok && ['menu', 'records', 'notes'].includes(S.screen)) soft();
      if (!Array.isArray(res.body.visits)) return;
      let n = 0;
      for (const v of res.body.visits) {
        if (!VIS[v.visit] || !S.officer || S.officer.id !== o.id) continue;
        const have = S.list.find((r) => r.cid === v.client_id);
        if (have && (have.status === 'ready' || S.rec === have || (have.returned && have.returned.version >= v.version))) continue;
        const photos = {}; (v.photos || []).forEach((p) => { photos[p.key] = { sha: p.sha256, bytes: p.bytes, sent: true, server: true }; });
        const r = Object.assign(have || {}, { cid: v.client_id, officer: o.id, visit: v.visit, started: v.started_at || nowIso(), ans: v.answers || {}, photos, pos: 0,
          status: 'draft', formVersion: FORM_VERSION, touched: true, receipt: v.receipt, purged: false, err: null, total: 0, done: 0, approved: null,
          returned: { note: v.note || '', version: v.version || 1, at: v.returned_at || nowIso() } });
        r.label = recLabel(r);
        if (!have) S.list.push(r);
        await putVisit(r); n++;
      }
      if (n && ['menu', 'records'].includes(S.screen)) { say(plural(n, 'visit', 'visits') + ' sent back to correct. See Records.'); soft(); }
    } finally { pulling = false; }
  }
  // the profile photo: asked for with the one this tablet has, so an unchanged photo costs nothing
  async function refreshPhoto(o) {
    const res = await api('me/photo', { method: 'GET', headers: { 'If-None-Match': o.photoSha || 'none' } }, o.token);
    if (!res.ok || !('photo' in res.body) || S.offRec !== o) return;
    const p = res.body.photo; o.photo = p ? p.data : null; o.photoSha = p ? p.sha : null;
    if (S.officer) S.officer.photo = o.photo;
    await saveOfficer(o); soft();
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
  const tickSvg = '<svg width="16" height="16" viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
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
      if (S.pmeta[k]) return '<div class="ans"><div class="shot">' + (S.photos[k] ? '<img src="' + S.photos[k] + '" alt="The photo you took">' : (S.pmeta[k].server ? '<span class="help">Already with NIIS. Retake only if the note asks.</span>' : '<span class="help">Photo saved.</span>')) + '<button type="button" class="chip" data-act="retake">Take it again</button></div></div>';
      return '<div class="ans"><label class="drop" for="in-' + esc(k) + '">' + (CON() ? pic('camera', 'xl') : ic('camera')) + '<b>Take a photo</b></label><input id="in-' + esc(k) + '" type="file" accept="image/*" capture="environment" data-act="photo" hidden></div>';
    }
    if (q.type === 'text') return '<div class="ans"><input id="in-' + esc(k) + '" class="big txt" autocomplete="off" autocapitalize="' + (q.id === 'ea' ? 'characters' : 'words') + '" placeholder="' + esc(q.ph || 'First name') + '" data-act="text" value="' + esc(v || '') + '" aria-label="Answer"></div>';
    if (q.type === 'gps') {
      const g = S.gps && S.gps.k === k ? S.gps : null;
      if (v && v.lat != null) {
        const off = typeof GEO !== 'undefined' && GEO.check(COUNTIES[S.ans.county], v), good = v.accuracy <= 30 && !off; // precise, and in the county
        return '<div class="ans gps"><div class="fix' + (good ? ' good' : '') + '"><b>' + v.lat.toFixed(5) + ', ' + v.lon.toFixed(5) + '</b><span>Within ' + v.accuracy + ' m' + (v.accuracy > 100 ? '. Not precise yet. Wait outside and try again.' : good ? '. Good.' : '') + '</span></div>' +
          '<button type="button" class="chip" data-act="gps">' + ic('rotate') + 'Find it again</button></div>';
      }
      if (v && v.missing) return '<div class="ans gps"><div class="fix"><b>No location</b><span>' + esc(v.missing) + '</span></div><button type="button" class="chip" data-act="gps">' + ic('rotate') + 'Try again</button></div>';
      return '<div class="ans gps"><div class="stage' + (g && g.busy ? ' busy' : '') + '" aria-hidden="true"><i></i><i></i>' + (CON() ? pic('pushpin', 'xl') : pin(78)) + '</div><button type="button" class="btn" data-act="gps"' + (g && g.busy ? ' disabled' : '') + '>' + ic('pin') + (g && g.busy ? 'Finding… stand still' : 'Find the location') + '</button>' +
        (g && g.err ? '<p class="warn">' + esc(g.err) + '</p><button type="button" class="chip" data-act="nogps">Skip the location</button>' : '') + '</div>';
    }
    return '';
  }

  function renderBar() {
    const inside = S.officer && !['menu', 'login', 'logout', 'boot'].includes(S.screen);
    el.bl.innerHTML = inside ? '<button type="button" class="home" data-act="menu" aria-label="Menu">' + (CON() ? pic('house') : ic('home')) + '</button>' : BRAND;
    el.app.dataset.sc = S.screen;
    // the Console look's sidebar (tablets): drafts and what needs the officer, as counts on the keys
    if (S.officer) {
      const nn = (id, v) => { const x = document.getElementById(id); if (x) { x.hidden = !v; x.textContent = v || ''; } };
      nn('cs-rec', counts().d); nn('cs-notes', notes().act.length);
    }
    // the phone's status bar takes the colour of the top of the screen
    const top = getComputedStyle(el.app).getPropertyValue('--top').trim();
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta && top) meta.setAttribute('content', top);
    const on = canSend();
    el.net.classList.toggle('on', on);
    el.netT.textContent = S.syncing ? 'Sending…' : on ? 'Online' : navigator.onLine ? 'No server' : 'Offline';
  }
  function counts() {
    const R = recs();
    return { r: R.filter((r) => r.status === 'draft' && r.returned).length, d: R.filter((r) => r.status === 'draft').length, w: R.filter((r) => r.status === 'ready').length,
      s: R.filter((r) => r.status === 'sent' && !r.approved).length, a: R.filter((r) => r.status === 'sent' && r.approved).length };
  }
  // what the bell shows: things that need the officer, then the last visits sent
  function notes() {
    const R = recs(), o = S.offRec || {}, act = [], old = [];
    if (S.officer && !tokenOk(o)) act.push({ ic: 'lock', b: 'Sign in again', s: 'Visits cannot be sent until you sign in with signal.', btn: ['resign', 'Sign in again'] });
    R.filter((r) => r.status === 'draft' && r.returned).forEach((r) => act.push({ ic: 'rotate', b: 'Sent back: ' + labelOf(r), s: dayHm(r.returned.at) + (r.receipt ? ' · receipt ' + r.receipt : ''),
      e: r.returned.note ? 'Note: ' + r.returned.note : 'See your supervisor.', btn: ['resume', 'Correct it', r.cid] }));
    R.filter((r) => r.status === 'ready' && r.err && r.err !== 'signin').forEach((r) => act.push({ ic: 'cloudup', b: 'Not sent yet: ' + labelOf(r), e: r.err }));
    const when = (r) => String((r.approved && r.approved.at) || r.sentAt);
    R.filter((r) => r.status === 'sent').sort((a, b) => when(b).localeCompare(when(a))).slice(0, 5)
      .forEach((r) => old.push(r.approved ? { ic: 'approved', cls: 'sent', b: 'Approved: ' + labelOf(r), s: dayHm(r.approved.at) + (r.receipt ? ' · receipt ' + r.receipt : '') }
        : { ic: 'check', cls: 'sent', b: 'Sent: ' + labelOf(r), s: dayHm(r.sentAt) + (r.receipt ? ' · receipt ' + r.receipt : '') }));
    return { act, old };
  }
  // a folder: its back with the tab, what peeks out of the top, then its glass front with a round chip
  const folder = (k, attrs, label, line, peek, chip, dot, after) => '<div class="fcell f-' + k + '"><button type="button" class="fold" ' + attrs + '>' +
    '<span class="f-back" aria-hidden="true"><svg class="f-tab" viewBox="0 0 92 17"><path d="M0 17V9.5Q0 0 9.5 0H55C62 0 65.5 2.6 69.5 7.4L72.5 11C75.5 14.6 79 17 85 17Z"/></svg></span><span class="f-peek" aria-hidden="true">' + peek + '</span>' +
    '<span class="f-front"><b>' + label + '</b><span class="w">' + line + '</span><span class="f-chip" aria-hidden="true">' + ic(chip) + (dot ? '<i class="dot"></i>' : '') + '</span></span></button>' + (after || '') + '</div>';
  const papers = (m, kind) => Array.from({ length: Math.min(m, 3) }, (_, i) => '<i class="pp' + (kind ? ' ' + kind : '') + '" style="--i:' + i + '"></i>').join('');
  const initials = (name) => String(name || '').trim().split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?';
  // the Console look: a Fluent 3D picture (public/field/pics, the console's own) and the head of a console page
  const pic = (n, c) => '<span class="gp' + (c ? ' ' + c : '') + '" aria-hidden="true"><img src="/field/pics/' + n + '.webp" alt="" decoding="async"></span>';
  const PLACE_PIC = { home: 'house', school: 'school', health: 'hospital', business: 'briefcase', prices: 'shop' };
  const cxHead = (kick, title, after) => '<div class="cx-hd"><div class="cx-ti"><p class="cx-k">' + kick + '</p><h1 class="q">' + title + '</h1>' + (after || '') + '</div></div>';
  const flashHtml = () => { const f = S.flash; S.flash = ''; return f ? '<p class="flash' + (S.bad ? ' bad' : '') + '" role="alert">' + esc(f) + '</p>' : ''; };

  // ---------------------------------------------------------------- the Console look's own screens (console.css)
  // Home, New Visit, the saved visit, Records and Notifications drawn as the NIIS Console draws its pages: a head with
  // the curved tray of quick tabs, bank cards for the counts, the red push button, the officer's ID badge, board tables
  // with filled status cells, a receipt roll and pinned memo notes. The questions, sign-in, settings and log out share
  // the NIIS markup and only take the console's styles.
  const STATUS = { draft: ['Draft', 'mute'], back: ['Sent back', 'fail'], wait: ['To send', 'warn'], sending: ['Sending…', 'info'], review: ['In review', 'info'], ok: ['Approved', 'ok'] };
  const pill = (k) => '<span class="cx-pill cx-' + STATUS[k][1] + '">' + STATUS[k][0] + '</span>';
  const sendFoot = (wait) => '<div class="foot"><span class="note l">' + (canSend() ? 'Connected to NIIS.' : navigator.onLine ? 'NIIS unreachable. Visits send later.' : 'No signal. Visits send later.') +
    '</span><button type="button" class="btn" data-act="sendnow"' + (navigator.onLine && wait.length && !S.syncing ? '' : ' disabled') + '>' + ic('cloudup') + 'Send now</button></div>';
  function conScreen(sc, view) {
    if (sc === 'menu') {
      const c = counts(), n = notes().act.length, me = S.officer;
      el.where.textContent = 'Home';
      const card = (g, v, label, note) => '<button type="button" class="kpi" data-act="records" data-g="' + g + '" aria-label="' + label + ': ' + v + '"><span class="kpi-value" data-n="' + v + '">' + v + '</span>' +
        (note ? '<span class="kpi-note">' + note + '</span>' : '') + '<span class="kpi-label">' + label + '</span></button>';
      const key = (act, p, l, m) => '<button type="button" class="shelf-key" data-act="' + act + '">' + pic(p) + '<span class="shelf-l">' + l + '</span>' + (m ? '<i class="shelf-n">' + m + '</i>' : '') + '</button>';
      const face = me.photo ? '<img src="' + esc(me.photo) + '" alt="">' : '<span class="ob-ini">' + esc(initials(me.name)) + '</span>';
      view.innerHTML = '<div class="qa cx">' + flashHtml() +
        '<div class="cx-hd shelved"><div class="cx-ti"><p class="cx-k">NIIS Field' + (me.county ? ' · ' + esc(me.county) : '') + '</p><h1 class="q">' + esc(me.name) + '</h1><p class="cx-date">' + esc(today()) + '</p></div>' +
        '<nav class="shelf" aria-label="Go to">' + key('records', 'inbox', 'Records', c.d) + key('notes', 'bell', 'Notifications', n) + key('settings', 'gear', 'Settings') + key('logout', 'door', 'Log out') + '</nav></div>' +
        '<div class="kpis">' + card('drafts', c.d, 'Drafts', c.r ? c.r + ' sent back' : '') + card('sent', c.w, 'Waiting to send') + card('sent', c.s, 'In review') + card('approved', c.a, 'Approved') + '</div>' +
        '<div class="cx-desk"><section class="panel cx-start"><h3>New Visit</h3><div class="ob-housing"><i class="ob-screw"></i><i class="ob-screw"></i><i class="ob-screw"></i><i class="ob-screw"></i>' +
        '<span class="ob-ring"><button type="button" class="ob-push" data-act="interview" aria-label="Start a new visit"><b>Start</b></button></span><span class="ob-plate">Interview</span></div></section>' +
        '<div class="ob-badge"><span class="ob-strap" aria-hidden="true"></span><span class="ob-bclip" aria-hidden="true"></span><div class="ob-bcard"><p class="ob-bhd">NIIS Field Team</p>' +
        '<span class="ob-bph">' + face + '</span><p class="ob-bnm">' + esc(me.name) + '</p><p class="ob-brl">Field officer</p>' +
        '<dl class="ob-bdl"><div><dt>Number</dt><dd class="mono">' + esc(me.id) + '</dd></div><div><dt>County</dt><dd>' + esc(me.county || '–') + '</dd></div>' +
        '<div><dt>Status</dt><dd><span class="tag-active">Active</span></dd></div><div><dt>Sent</dt><dd>' + (c.s + c.a) + '</dd></div></dl><span class="ob-bar" aria-hidden="true"></span></div></div></div></div>';
      return true;
    }
    if (sc === 'start') {
      el.where.textContent = 'New Visit';
      view.innerHTML = '<div class="qa cx">' + flashHtml() + cxHead('New Visit', 'Where Are You Today?') + '<div class="pcards">' +
        FORM.visits.map((v) => {
          const nq = QS.filter((q) => q.v === v.id && !q.loop).length, np = QS.filter((q) => q.v === v.id && q.loop).length;
          return '<button type="button" class="pcard" data-act="visit" data-v="' + v.id + '">' + pic(PLACE_PIC[v.id] || 'page') +
            '<span class="pc-t"><b>' + esc(v.name) + '</b><span>' + (nq + np) + ' questions · ' + plural(feedsOf(v.id).size, 'indicator', 'indicators') + '</span></span></button>';
        }).join('') + '</div></div>' +
        '<div class="foot"><button type="button" class="btn ghost" data-act="menu">Back to menu</button></div>';
      return true;
    }
    if (sc === 'saved') {
      const r = S.rec, sent = r.status === 'sent';
      el.where.textContent = VIS[r.visit].name; el.prog.style.width = '100%';
      const li = (k, v) => '<li><time><b>' + k + '</b></time><span>' + v + '</span></li>';
      view.innerHTML = '<div class="qa cx">' + cxHead(esc(VIS[r.visit].name) + ' · Visit Finished', sent ? 'Sent to NIIS' : 'Saved on This Tablet',
        '<p class="help">' + (sent ? 'A supervisor will review it.' : S.syncing ? 'Sending now.' : 'It sends when there is signal.') + '</p>') +
        '<div class="ob-printer"><span class="ob-printer-slot" aria-hidden="true"></span><div class="ob-receipt"><p class="ob-r-head">NIIS</p><p class="ob-r-sub">' + (sent ? 'Received by NIIS' : 'Kept on this tablet') + '</p><ul>' +
        li('Place', labelOf(r)) + (r.refused ? li('Answer', 'They did not agree') : li('Questions', '<span data-n="' + (r.total || 0) + '">' + (r.total || 0) + '</span>') + li('Feeds', plural(r.fed || 0, 'indicator', 'indicators'))) +
        li(sent ? 'Sent' : 'Finished', esc(dayHm(sent ? r.sentAt : r.doneAt))) + '</ul>' +
        (r.receipt ? '<p class="ob-r-no"><span>Receipt</span><b>' + esc(r.receipt) + '</b></p>' : '') + '</div></div></div>' +
        '<div class="foot"><button type="button" class="btn ghost" data-act="menu">Back to menu</button><button type="button" class="btn" data-act="restart">Start another visit</button></div>';
      return true;
    }
    if (sc === 'records') {
      const R = recs().slice().sort((a, b) => String(b.doneAt || b.started).localeCompare(String(a.doneAt || a.started)));
      const drafts = R.filter((r) => r.status === 'draft'), wait = R.filter((r) => r.status === 'ready'), sent = R.filter((r) => r.status === 'sent' && !r.approved),
        okd = R.filter((r) => r.status === 'sent' && r.approved);
      const errOf = (r) => (r.err === 'signin' ? 'Sign in again with signal.' : r.err ? r.err : '');
      el.where.textContent = 'Records';
      // a board group: its name and count, then the table; each datum in its own column, the status cell filled
      const table = (id, title, list, cols, row, none) => '<section class="panel cx-grp" id="g-' + id + '"><h3>' + title + ' <span class="n">' + list.length + '</span></h3>' +
        (list.length ? '<div class="cxt-wrap"><table class="cxt"><thead><tr>' + cols.map((c) => '<th scope="col">' + c + '</th>').join('') + '</tr></thead><tbody>' + list.map(row).join('') + '</tbody></table></div>'
          : '<p class="none">' + none + '</p>') + '</section>';
      const place = (r, extra) => '<td class="pl"><b>' + labelOf(r) + '</b>' + (extra || '') + '</td>';
      view.innerHTML = '<div class="qa cx">' + flashHtml() + cxHead('On This Tablet', 'Records') +
        table('drafts', 'Drafts', drafts, ['Place', 'Status', 'When', '<span class="vh">Actions</span>'], (r) => (r.returned
          ? '<tr>' + place(r, '<span class="err">' + esc(r.returned.note ? 'Note: ' + r.returned.note : 'See your supervisor.') + '</span>') + '<td class="st">' + pill('back') + '</td><td>' + esc(dayHm(r.returned.at)) + '</td>' +
            '<td class="acts"><button type="button" class="btn" data-act="resume" data-id="' + r.cid + '">Correct it</button></td></tr>'
          : '<tr>' + place(r, r.total ? '<span class="sub">' + r.done + ' of ' + r.total + ' answered</span>' : '') + '<td class="st">' + pill('draft') + '</td><td>' + esc(dayHm(r.started)) + '</td>' +
            '<td class="acts"><button type="button" class="btn" data-act="resume" data-id="' + r.cid + '">Carry on</button><button type="button" class="btn ghost" data-act="askdiscard" data-id="' + r.cid + '">Delete</button></td></tr>'),
          'No drafts.') +
        table('sent', 'Sent', wait.concat(sent), ['Place', 'Status', 'When', 'Receipt'], (r) => (r.status === 'ready'
          ? '<tr>' + place(r, errOf(r) ? '<span class="err">' + esc(errOf(r)) + '</span>' : '<span class="sub">' + (r.refused ? 'They did not agree' : 'Feeds ' + plural(r.fed || 0, 'indicator', 'indicators')) + '</span>') +
            '<td class="st">' + pill(S.syncing ? 'sending' : 'wait') + '</td><td>' + esc(dayHm(r.doneAt)) + '</td><td class="mono">–</td></tr>'
          : '<tr>' + place(r) + '<td class="st">' + pill('review') + '</td><td>' + esc(dayHm(r.sentAt)) + '</td><td class="mono">' + esc(r.receipt || '–') + '</td></tr>'),
          okd.length ? 'Nothing waiting for review.' : 'Nothing sent yet.') +
        table('approved', 'Approved', okd, ['Place', 'Status', 'When', 'Receipt'], (r) => '<tr>' + place(r) + '<td class="st">' + pill('ok') + '</td><td>' + esc(dayHm(r.approved.at)) + '</td><td class="mono">' + esc(r.receipt || '–') + '</td></tr>',
          'Nothing approved yet.') + '</div>' + sendFoot(wait);
      return true;
    }
    if (sc === 'notes') {
      const N = notes();
      el.where.textContent = 'Notifications';
      const P = { lock: 'lock', rotate: 'memo', cloudup: 'outbox' };
      // what needs the officer: pinned memo notes, as the console's "Needs your attention"
      const memo = (x) => '<li><div class="ob-memo"><span class="ob-pin" aria-hidden="true"></span>' + pic(P[x.ic] || 'memo') + '<span class="mt">' + x.b + '</span>' +
        (x.s ? '<span class="ms">' + esc(x.s) + '</span>' : '') + (x.e ? '<span class="me">' + esc(x.e) + '</span>' : '') +
        (x.btn ? '<button type="button" class="mgo" data-act="' + x.btn[0] + '"' + (x.btn[2] ? ' data-id="' + x.btn[2] + '"' : '') + '>' + x.btn[1] + ic('chev') + '</button>' : '') + '</div></li>';
      // the last visits: the console's receipt roll of recent activity
      const roll = (x) => {
        const parts = String(x.s || '').split(' · '), when = parts.shift(), at = when.lastIndexOf(' ');
        return '<li><time><b>' + esc(when.slice(at + 1)) + '</b><small>' + esc(when.slice(0, at)) + '</small></time><span>' + x.b.replace(/^(Approved|Sent):/, '<b>$1</b>') +
          (parts.length ? '<br>' + esc(parts.join(' · ')) : '') + '</span></li>';
      };
      view.innerHTML = '<div class="qa cx">' + flashHtml() + cxHead('Updates', 'Notifications') +
        (N.act.length ? '<section class="cx-zone"><h3>Needs You <span class="n red">' + N.act.length + '</span></h3><ul class="ob-memos">' + N.act.map(memo).join('') + '</ul></section>'
          : '<div class="cx-empty">' + pic('bell', 'xl') + '<b>All caught up.</b></div>') +
        (N.old.length ? '<section class="cx-zone"><h3>Earlier</h3><div class="ob-printer"><span class="ob-printer-slot" aria-hidden="true"></span><div class="ob-receipt"><p class="ob-r-head">NIIS</p>' +
          '<p class="ob-r-sub">Your last visits</p><ul>' + N.old.map(roll).join('') + '</ul></div></div></section>' : '') + '</div>';
      return true;
    }
    return false;
  }

  function renderScreen() {
    const sc = S.screen, view = el.screen;
    el.app.dataset.sc = sc;
    // the place of the open visit, for the Console look's page key (its picture)
    const vv = sc === 'saved' ? S.rec && S.rec.visit : (sc === 'q' || sc === 'end') ? S.visit : '';
    if (vv) el.app.dataset.v = vv; else delete el.app.dataset.v;
    if (sc !== 'q' && sc !== 'end' && sc !== 'saved') el.prog.style.width = '0';
    if (sc === 'boot') { view.innerHTML = SPLASH; return; }
    if (sc === 'signing') { el.where.textContent = ''; view.innerHTML = SIGNING(S.signing || ''); return; }
    if (sc === 'login') {
      el.where.textContent = 'Sign in';
      view.innerHTML = '<div class="sealtop"><div class="sealwrap">' + badge('md') + perch('seal', 60, true) + '</div><p>National ICT Intelligence Program</p></div><div class="signin"><h1>Sign In</h1>' +
        '<form class="lg" id="lg" autocomplete="off" novalidate>' + flashHtml() +
        '<label for="lg-id">Officer number<input id="lg-id" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Your number" value="' + esc(S.prefill) + '"></label>' +
        '<label for="lg-pin">PIN<input id="lg-pin" class="pin" type="text" inputmode="numeric" autocomplete="off" placeholder="····" maxlength="4"></label>' +
        '<button type="submit" class="btn" id="lg-go" disabled>' + (S.busy ? 'Signing in…' : 'Sign in') + '</button></form>' +
        '<p class="fine">Forgot your PIN? Ask your supervisor.<br><a href="/field/privacy.html" target="_blank" rel="noopener">Privacy</a>' +
        (installed() ? '' : ' · <a href="/field/install.html">Get the app</a>') + '</p></div>';
      return;
    }
    if (CON() && conScreen(sc, view)) return;
    if (sc === 'menu') {
      const c = counts(), n = notes().act.length, me = S.officer;
      el.where.textContent = 'Menu';
      // papers or a character peek out of the top of each folder; the round chip shows what is inside
      const fold = (k, act, label, line, peek, chip, dot) => folder(k, 'data-act="' + act + '"' + (act === 'records' ? ' data-g="' + k + '"' : ''), label, line, peek, chip, dot,
        k === 'approved' ? perch('menu', 58, true) : '');
      const many = (m) => (m ? '<b data-n="' + m + '">' + m + '</b> ' + (m === 1 ? 'visit' : 'visits') : 'Empty');
      const sent = c.w + c.s;
      view.innerHTML = '<div class="qa">' + flashHtml() +
        '<div class="mhead"><span class="me">' + (me.photo ? '<img src="' + esc(me.photo) + '" alt="">' : esc(initials(me.name))) + '</span>' +
        '<div class="hi"><span>Welcome back</span><h1 class="q">' + esc(me.name) + '</h1></div>' +
        '<span class="rbs"><button type="button" class="rb" data-act="notes" aria-label="Notifications' + (n ? ', ' + n + ' new' : '') + '">' + ic('bell') + (n ? '<i class="badge-n">' + n + '</i>' : '') + '</button>' +
        '<button type="button" class="rb" data-act="settings" aria-label="Settings">' + ic('gear') + '</button></span></div>' +
        '<div class="ids"><span>Officer <b>' + esc(me.id) + '</b></span>' + (me.county ? '<span><b>' + esc(me.county) + '</b></span>' : '') + '<span class="dt">' + ic('calendar') + esc(today()) + '</span></div>' +
        '<div class="folds">' +
        fold('int', 'interview', 'Interview', 'New visit', tablet('smile', 74, 'wave').replace('class="m tab"', 'class="m tab waving" data-keep="go-tab"'), 'chev') +
        fold('drafts', 'records', 'Drafts', many(c.d), papers(c.d), 'doc', c.r) +
        fold('sent', 'records', 'Sent', many(sent) + (c.w ? '<span class="wt">' + c.w + ' to send</span>' : ''), papers(sent, 'env') + cloud(c.w ? 'smile' : 'sleep', 74), 'cloudup') +
        fold('approved', 'records', 'Approved', many(c.a), papers(c.a, 'ok'), 'approved') + '</div>' +
        '<button type="button" class="mtile out" data-act="logout"><span class="ico">' + ic('logout') + '</span><span class="tx"><b>Log out</b><span class="w">End your turn</span></span></button>' +
        '</div>';
      return;
    }
    if (sc === 'notes') {
      const N = notes();
      el.where.textContent = 'Notifications';
      const item = (x) => '<div class="rec' + (x.cls ? ' ' + x.cls : '') + '"><span class="ico">' + ic(x.ic) + '</span><span class="tx"><b>' + x.b + '</b>' + (x.s ? '<span>' + esc(x.s) + '</span>' : '') + (x.e ? '<span class="err">' + esc(x.e) + '</span>' : '') + '</span>' +
        (x.btn ? '<span class="acts"><button type="button" class="btn" data-act="' + x.btn[0] + '"' + (x.btn[2] ? ' data-id="' + x.btn[2] + '"' : '') + '>' + x.btn[1] + '</button></span>' : '') + '</div>';
      view.innerHTML = '<div class="qa">' + flashHtml() + '<div class="qk">Updates</div><h1 class="q">Notifications</h1>' +
        (N.act.length ? '<div class="rgrp"><h3>Needs You <span class="on">' + N.act.length + '</span></h3>' + N.act.map(item).join('') + '</div>'
          : '<div class="nempty">' + cloud('sleep', 104) + '<b>All caught up.</b></div>') +
        (N.old.length ? '<div class="rgrp"><h3>Earlier</h3>' + N.old.map(item).join('') + '</div>' : '') + '</div>';
      return;
    }
    if (sc === 'records') {
      const R = recs().slice().sort((a, b) => String(b.doneAt || b.started).localeCompare(String(a.doneAt || a.started)));
      const drafts = R.filter((r) => r.status === 'draft'), wait = R.filter((r) => r.status === 'ready'), sent = R.filter((r) => r.status === 'sent' && !r.approved),
        okd = R.filter((r) => r.status === 'sent' && r.approved);
      const grp = (t, list, row, none, m) => '<div class="rgrp" id="g-' + t.split(' ')[0].toLowerCase() + '"><h3>' + t + ' <span' + (list.length && t === 'Drafts' ? ' class="on"' : '') + '>' + list.length + '</span></h3>' + (list.length ? list.map(row).join('') : '<p class="none">' + (m || '') + '<span>' + none + '</span></p>') + '</div>';
      const errOf = (r) => (r.err === 'signin' ? 'Sign in again with signal.' : r.err ? r.err : '');
      el.where.textContent = 'Records';
      view.innerHTML = '<div class="qa">' + flashHtml() + '<div class="qk">On This Tablet</div><h1 class="q">Records</h1>' +
        grp('Drafts', drafts, (r) => r.returned
          ? '<div class="rec"><span class="ico">' + ic('rotate') + '</span><span class="tx"><b>' + labelOf(r) + '</b><span>Sent back ' + dayHm(r.returned.at) + (r.receipt ? ' · receipt ' + esc(r.receipt) : '') + '</span><span class="err">' + esc(r.returned.note ? 'Note: ' + r.returned.note : 'See your supervisor.') + '</span></span><span class="acts"><button type="button" class="btn" data-act="resume" data-id="' + r.cid + '">Correct it</button></span></div>'
          : '<div class="rec"><span class="ico">' + ic('doc') + '</span><span class="tx"><b>' + labelOf(r) + '</b><span>Started ' + dayHm(r.started) + (r.total ? ' · ' + r.done + ' of ' + r.total + ' answered' : '') + '</span></span><span class="acts"><button type="button" class="btn ghost" data-act="askdiscard" data-id="' + r.cid + '">Delete</button><button type="button" class="btn" data-act="resume" data-id="' + r.cid + '">Carry on</button></span></div>',
          'No drafts.') +
        grp('Sent', wait.concat(sent), (r) => r.status === 'ready'
          ? '<div class="rec ready"><span class="ico">' + ic(S.syncing ? 'cloudup' : 'calendar') + '</span><span class="tx"><b>' + labelOf(r) + '</b><span>Finished ' + dayHm(r.doneAt) + (r.refused ? ' · they did not agree' : ' · feeds ' + plural(r.fed || 0, 'indicator', 'indicators')) + '</span>' + (errOf(r) ? '<span class="err">' + esc(errOf(r)) + '</span>' : '') + '</span><span class="st">' + (S.syncing ? 'Sending…' : 'To send') + '</span></div>'
          : '<div class="rec sent"><span class="ico">' + ic('check') + '</span><span class="tx"><b>' + labelOf(r) + '</b><span>Sent ' + dayHm(r.sentAt) + (r.receipt ? ' · receipt ' + esc(r.receipt) : '') + '</span></span><span class="st">In review</span></div>',
          okd.length ? 'Nothing waiting for review.' : 'Nothing sent yet.', cloud('sleep', 58)) +
        grp('Approved', okd, (r) => '<div class="rec sent ok"><span class="ico">' + ic('approved') + '</span><span class="tx"><b>' + labelOf(r) + '</b><span>Approved ' + dayHm(r.approved.at) + (r.receipt ? ' · receipt ' + esc(r.receipt) : '') + '</span></span></div>',
          'Nothing approved yet.') + '</div>' +
        '<div class="foot"><span class="note l">' + (canSend() ? 'Connected to NIIS.' : navigator.onLine ? 'NIIS unreachable. Visits send later.' : 'No signal. Visits send later.') + '</span><button type="button" class="btn" data-act="sendnow"' + (navigator.onLine && wait.length && !S.syncing ? '' : ' disabled') + '>' + ic('cloudup') + 'Send now</button></div>';
      return;
    }
    if (sc === 'discard') {
      const r = recs().find((x) => x.cid === S.discard);
      if (!r) { S.screen = 'records'; renderScreen(); return; }
      el.where.textContent = 'Records';
      view.innerHTML = '<div class="qa"><div class="qk">Draft</div><h1 class="q">Delete This Draft?</h1><p class="help">' + labelOf(r) + ', started ' + dayHm(r.started) + '. This cannot be undone.</p></div>' +
        '<div class="foot"><button type="button" class="btn ghost" data-act="records">Keep it</button><button type="button" class="btn danger" data-act="discard">Delete</button></div>';
      return;
    }
    if (sc === 'settings') {
      const seg = (k, opts, lab) => '<div class="seg sm" role="group" aria-label="' + lab + '">' + opts.map(([v, t]) => '<button type="button" data-act="set" data-k="' + k + '" data-v="' + v + '" aria-pressed="' + (String(S.set[k]) === v) + '">' + (k === 'color' ? '<i class="sw sw-' + v + '"></i>' : '') + t + '</button>').join('') + '</div>';
      const row = (b, s, ctl) => '<div class="srow"><span class="tx"><b>' + b + '</b>' + (s ? '<span>' + s + '</span>' : '') + '</span>' + ctl + '</div>';
      const locked = (b, v) => row(b, '', '<span class="lockd">' + ic('shield') + v + '</span>');
      const shut = (b, s, v) => row(b, s, '<span class="lockd">' + ic('lock') + v + '</span>');
      const box = (h, rows) => '<div class="sgrp"><h3>' + h + '</h3><div class="sbox">' + rows + '</div></div>';
      const SIZE = { m: 'Normal', l: 'Large', xl: 'Larger' }, SCREEN = { light: 'Light', dark: 'Dark', auto: 'Same as tablet' };
      // the look: the console's wall light switch (Settings › Look there); up is NIIS, down is Console
      const con = CON(), half = (v, cls) => '<span class="ob-rk ' + cls + '" data-act="set" data-k="ui" data-v="' + v + '">' + (v === 'niis' ? '<i class="ob-led"></i>' : '') + '</span>';
      const look = '<div class="srow look"><span class="tx"><b>Look</b></span><div class="lsw' + (con ? ' con' : '') + '"><span class="ob-swplate" aria-hidden="true"><span class="ob-rocker">' + half('niis', 'ob-rk-top') + half('console', 'ob-rk-bot') + '</span></span>' +
        '<span class="ob-swlabels" role="group" aria-label="Look"><button type="button" data-act="set" data-k="ui" data-v="niis" aria-pressed="' + !con + '"><b>NIIS</b>Dark glass.</button>' +
        '<button type="button" data-act="set" data-k="ui" data-v="console" aria-pressed="' + con + '"><b>Console</b>The default. Like the NIIS Console.</button></span></div></div>';
      el.where.textContent = 'Settings';
      view.innerHTML = '<div class="qa">' + flashHtml() + (con ? cxHead('This Tablet', 'Settings') : '<div class="qk">This Tablet</div><h1 class="q">Settings</h1>') +
        box('You Can Change', look + (con ? '' : row('Theme', '', seg('color', [['navy', 'Navy'], ['blue', 'Royal Blue'], ['red', 'Red']], 'Theme')))) +
        (may()
          ? box('Opened for You by NIIS',
            row('Text size', '', seg('size', [['m', 'Normal'], ['l', 'Large'], ['xl', 'Larger']], 'Text size')) +
            (con ? '' : row('Screen', '', seg('theme', [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Same as tablet']], 'Screen'))) +
            row('Send automatically', '', seg('autosend', [['true', 'On'], ['false', 'Off']], 'Send by themselves')))
          : box('Locked by NIIS',
            shut('Text size', '', SIZE[LOCKED.size]) +
            (con ? '' : shut('Screen', '', SCREEN[LOCKED.theme])) +
            shut('Send automatically', '', LOCKED.autosend ? 'On' : 'Off') +
            '<p class="snote">An administrator can unlock these.</p>')) +
        box('Set by NIIS', row('Language', '', '<span class="val">English</span>') +
        row('Server', '', '<span class="val">' + esc(location.host) + '</span>') +
        row('Form version', '', '<span class="val">' + esc(FORM_VERSION) + '</span>') +
        locked('Edit finished visits', 'Off') +
        locked('Remove sent visits', 'On') +
        locked('Encryption', 'On') +
        locked('Auto-lock', '10 min') +
        row('Privacy policy', '', '<a class="val" href="/field/privacy.html" target="_blank" rel="noopener">Open</a>')) + '</div>';
      return;
    }
    if (sc === 'logout') {
      const c = counts(), kept = [c.d === 1 ? '1 draft' : c.d ? c.d + ' drafts' : '', c.w === 1 ? '1 visit waiting to send' : c.w ? c.w + ' visits waiting to send' : ''].filter(Boolean).join(' and ');
      el.where.textContent = 'Log Out';
      view.innerHTML = '<div class="qa"><div class="qk">Officer ' + esc(S.officer.id) + '</div><h1 class="q">Log Out?</h1>' +
        (kept ? '<p class="help">Your ' + kept + (c.d + c.w === 1 ? ' stays' : ' stay') + ' on this tablet.</p>' : '') + '</div>' +
        '<div class="foot"><button type="button" class="btn ghost" data-act="menu">Stay signed in</button><button type="button" class="btn danger" data-act="signout">' + ic('logout') + 'Log out</button></div>';
      return;
    }
    if (sc === 'start') {
      el.where.textContent = 'New Visit';
      const PI = { home: 'house', school: 'school', health: 'health', business: 'biz', prices: 'shop' };
      // each place is a folder with its form peeking out: the place's sign on the top paper
      view.innerHTML = '<div class="qa">' + flashHtml() + '<div class="qk">New Visit</div><h1 class="q">Where Are You Today?</h1><div class="folds places">' +
        FORM.visits.map((v) => {
          const nq = QS.filter((q) => q.v === v.id && !q.loop).length, np = QS.filter((q) => q.v === v.id && q.loop).length;
          return folder('place', 'data-act="visit" data-v="' + v.id + '"', esc(v.name), (nq + np) + ' questions<br>' + plural(feedsOf(v.id).size, 'indicator', 'indicators'),
            '<i class="pp" style="--i:1"></i><i class="pp form" style="--i:0">' + ic(PI[v.id] || 'doc') + '</i>', 'chev');
        }).join('') +
        '</div></div>' +
        '<div class="foot"><button type="button" class="btn ghost" data-act="menu">Back to menu</button></div>';
      return;
    }
    if (sc === 'end') {
      el.where.textContent = VIS[S.visit].name; el.prog.style.width = '100%';
      if (refused()) {
        view.innerHTML = '<div class="qa"><div class="qk">Their agreement</div><h1 class="q">They Did Not Agree</h1><p class="help">Thank them and end the visit. It still counts.</p></div>' +
          '<div class="foot"><button type="button" class="btn ghost rnd" data-act="back" aria-label="Back">' + ic('chevl') + '</button><button type="button" class="btn" data-act="finish">End the visit</button></div>';
        return;
      }
      const fed = fedOf(), n = seq().length, d = dupOf(S.rec);
      const dup = d ? '<p class="caution" role="status">Already on this tablet: a ' + esc(VIS[S.visit].name.toLowerCase()) + ' visit for ' + esc(d.label) + ' in ' + esc(eaText(S.ans.ea)) + ' (' + (d.status === 'sent' ? 'sent ' + dayHm(d.sentAt) : d.status === 'ready' ? 'waiting to send' : 'a draft') + '). Check this is a different one.</p>' : '';
      view.innerHTML = '<div class="qa"><div class="qk">End of the Questions</div><h1 class="q">Finish This Visit?</h1><p class="help">All ' + n + ' answered. You cannot edit it after finishing.</p>' + dup +
        '<p class="sub"><b style="color:var(--ink)">Feeds ' + plural(fed.size, 'indicator', 'indicators') + '</b></p><div class="fed">' + [...fed].map((c) => '<span>' + esc(IND[c] || c) + '</span>').join('') + '</div></div>' +
        '<div class="foot"><button type="button" class="btn ghost rnd" data-act="back" aria-label="Back">' + ic('chevl') + '</button><button type="button" class="btn" data-act="finish">' + ic('check') + 'Finish visit</button></div>';
      return;
    }
    if (sc === 'saved') {
      const r = S.rec;
      el.where.textContent = VIS[r.visit].name; el.prog.style.width = '100%';
      view.innerHTML = '<div class="qa"><div class="party" data-keep="party">' + confetti() + tablet('happy', 128, 'up', true) + perch('saved', 62, true) + '</div><h1 class="q">' + (r.status === 'sent' ? 'Sent to NIIS' : 'Saved on This Tablet') + '</h1><p class="help">' +
        (r.status === 'sent' ? 'A supervisor will review it.' : S.syncing ? 'Sending now.' : 'It sends when there is signal.') + '</p>' +
        (r.refused ? '' : '<div class="boxes"><div class="box"><span>Questions</span><div>' + ic('list') + '<b data-n="' + (r.total || 0) + '">' + (r.total || 0) + '</b></div></div><div class="box"><span>Indicators fed</span><div>' + ic('chart') + '<b data-n="' + (r.fed || 0) + '">' + (r.fed || 0) + '</b></div></div></div>') +
        (r.receipt ? '<div class="receipt"><span>Receipt</span><b>' + esc(r.receipt) + '</b></div>' : '') +
        '</div>' +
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
      '<div class="foot"><button type="button" class="btn ghost rnd" data-act="back" aria-label="Back">' + ic('chevl') + '</button><button type="button" class="btn' + (cw ? ' chk' : '') + '" data-act="next" id="next"' + (ok ? '' : ' disabled') + '>' + (cw ? 'Checked, next' : 'Next') + '</button></div>';
  }

  let lastScreen = '', lastSc = '', enterT = 0;
  // redraw the same screen: what is moving (marked data-keep) carries on instead of starting again
  function paint() {
    const keep = {}; el.screen.querySelectorAll('[data-keep]').forEach((x) => { keep[x.dataset.keep] = x; });
    el.screen.classList.remove('enter', 'up', 'fwd', 'back');
    renderScreen();
    // (a kept element inside another kept one comes back with its parent)
    el.screen.querySelectorAll('[data-keep]').forEach((x) => { const o = keep[x.dataset.keep]; if (x.isConnected && o && o !== x) x.replaceWith(o); });
    wake(false);
  }
  function rerender() {
    const at = S.screen === 'q' ? S.rec && S.rec.cid + ':' + S.pos : S.screen;
    renderBar();
    if (at === lastScreen) { paint(); return; }
    const flow = ['q', 'end'], kind = flow.includes(S.screen) && flow.includes(lastSc) ? (S.dir < 0 ? 'back' : 'fwd') : 'up';
    lastScreen = at; lastSc = S.screen; S.dir = 1;
    renderScreen(); window.scrollTo(0, 0); el.app.classList.remove('scrolled');
    const on = S.screen === 'q' && document.querySelector('.ans.tight .opt[aria-pressed="true"]');
    if (on) on.scrollIntoView({ block: 'nearest' });
    if (!still()) {
      const v = el.screen; v.classList.remove('enter', 'up', 'fwd', 'back'); void v.offsetWidth; v.classList.add('enter', kind);
      clearTimeout(enterT); enterT = setTimeout(() => v.classList.remove('enter', 'up', 'fwd', 'back'), 800);
    }
    wake(true);
  }
  // after a background change (sending), without rebuilding a question someone may be typing into
  function soft() { renderBar(); if (!['q', 'login', 'boot', 'signing', 'discard'].includes(S.screen)) paint(); }
  let advance = null;
  function go(d) {
    clearTimeout(advance);
    const list = seq(), np = S.pos + d;
    S.dir = d;
    if (np < 0) leave('start'); else if (np >= list.length) S.screen = 'end'; else S.pos = np;
    if (S.rec) { S.rec.pos = S.pos; if (S.rec.touched) saveNow(S.rec); }
    rerender();
  }
  function refreshNext() {
    const it = seq()[S.pos]; if (!it) return;
    const pb = problem(it), ok = answered(it) && !pb, cw = ok ? caution(it) : '';
    const w = document.getElementById('warn'), c = document.getElementById('caution'), n = document.getElementById('next');
    if (w) { const was = w.hidden; w.textContent = pb; w.hidden = !pb; if (was && pb) kick('#warn', 'shake'); }
    if (c) { const was = c.hidden; c.textContent = cw; c.hidden = !cw; if (was && cw) kick('#caution', 'rise'); }
    if (n) { const was = n.disabled; n.disabled = !ok; n.textContent = cw ? 'Checked, next' : 'Next'; n.classList.toggle('chk', !!cw); if (was && ok) kick('#next', 'pop'); }
  }

  // ---------------------------------------------------------------- motion
  // How the characters and screens move (.claude/skills/app-animation): only transform and opacity, nothing
  // waits on an animation, and nothing moves under "reduce motion". Each part of the bird has its own joint
  // (app.css); an action is a few overlapping moves, and it never does the same thing twice running.
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => RM.matches;
  const EASE = { out: 'cubic-bezier(.2,.8,.2,1)', io: 'cubic-bezier(.45,0,.55,1)' };
  const play = (node, kf, o) => (node && node.animate && !still() ? node.animate(kf, Object.assign({ duration: 400, easing: EASE.out }, o)) : null);
  // an animation, or an action that is itself a promise (the turn): either way, when it is over
  const done = (a) => (!a ? Promise.resolve() : (a.finished || Promise.resolve(a)).catch(() => {}));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const rnd = (a, b) => a + Math.random() * (b - a);
  // a one-off class (a pop, a shake) on an element of the screen just drawn
  function kick(sel, cls) {
    const x = el.screen.querySelector(sel); if (!x || still()) return;
    x.classList.remove(cls); void x.getBoundingClientRect(); x.classList.add(cls);
    setTimeout(() => x.classList.remove(cls), 650);
  }
  // numbers on a new screen count up from nought
  function countUp() {
    if (still()) return;
    el.screen.querySelectorAll('[data-n]').forEach((b) => {
      const to = +b.dataset.n; if (!(to > 0)) return;
      const t0 = performance.now(), dur = Math.min(900, 320 + to * 45);
      const step = (t) => { const k = Math.min(1, (t - t0) / dur); b.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1 && b.isConnected) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  }
  // the robot turaco: idle life, actions, a tap, flying in and a party
  const BIRD_ACTS = ['look', 'tilt', 'preen', 'stretch', 'bob', 'chirp', 'turn'];
  function bird(spot) {
    const svg = spot.querySelector('svg.bird'); if (!svg) return null;
    const P = (c) => svg.querySelector('.b-' + c);
    const B = { busy: false, last: '', timer: 0, home: svg.classList.contains('flip') };
    const flap = (n, ms, delay) => {
      play(P('wingf'), [{ transform: 'rotate(0deg)' }, { transform: 'rotate(96deg)' }, { transform: 'rotate(0deg)' }], { duration: ms, iterations: n, easing: EASE.io, delay: (delay || 0) + 30 });
      return play(P('wing'), [{ transform: 'rotate(0deg)' }, { transform: 'rotate(108deg)' }, { transform: 'rotate(0deg)' }], { duration: ms, iterations: n, easing: EASE.io, delay: delay || 0 });
    };
    const hop = (high) => {
      flap(2, 170, 110);
      play(P('shadow'), [{ transform: 'none' }, { transform: 'scale(.6)', opacity: .06, offset: .5 }, { transform: 'none' }], { duration: 620, easing: EASE.io });
      return play(P('all'), [{ transform: 'none' }, { transform: 'translateY(1.5px) scale(1.06,.9)', offset: .16 }, { transform: 'translateY(-' + (high || 20) + 'px) scale(.95,1.07)', offset: .5 },
        { transform: 'translateY(0) scale(1.08,.9)', offset: .82 }, { transform: 'none' }], { duration: 620, easing: EASE.io });
    };
    const chirp = () => {
      play(P('upper'), [{ transform: 'none' }, { transform: 'rotate(-9deg)' }, { transform: 'none' }], { duration: 190, iterations: 2, easing: EASE.io });
      play(P('lower'), [{ transform: 'none' }, { transform: 'rotate(15deg)' }, { transform: 'none' }], { duration: 190, iterations: 2, easing: EASE.io });
      play(P('head'), [{ transform: 'none' }, { transform: 'rotate(-6deg)', offset: .3 }, { transform: 'none' }], { duration: 520 });
      return play(P('note'), [{ opacity: 0, transform: 'translate(0,4px) scale(.6)' }, { opacity: 1, transform: 'translate(3px,-4px)', offset: .3 }, { opacity: 0, transform: 'translate(9px,-16px) rotate(12deg)' }], { duration: 1100 });
    };
    const ACT = {
      look: () => {
        play(P('crest'), [{ transform: 'none' }, { transform: 'rotate(5deg)', offset: .2 }, { transform: 'rotate(5deg)', offset: .75 }, { transform: 'none' }], { duration: 1500, delay: 60 });
        return play(P('head'), [{ transform: 'none' }, { transform: 'rotate(-11deg)', offset: .18 }, { transform: 'rotate(-11deg)', offset: .72 }, { transform: 'none' }], { duration: 1500 });
      },
      tilt: () => play(P('head'), [{ transform: 'none' }, { transform: 'rotate(15deg)', offset: .2 }, { transform: 'rotate(13deg)', offset: .7 }, { transform: 'none' }], { duration: 1400, easing: EASE.io }),
      preen: () => {
        play(P('wing'), [{ transform: 'none' }, { transform: 'rotate(18deg)', offset: .3 }, { transform: 'rotate(18deg)', offset: .7 }, { transform: 'none' }], { duration: 1300 });
        return play(P('head'), [{ transform: 'none' }, { transform: 'translate(-5px,8px) rotate(-38deg)', offset: .28 }, { transform: 'translate(-4px,7px) rotate(-30deg)', offset: .42 },
          { transform: 'translate(-5px,8px) rotate(-38deg)', offset: .56 }, { transform: 'translate(-4px,7px) rotate(-30deg)', offset: .7 }, { transform: 'none' }], { duration: 1300, easing: EASE.io });
      },
      stretch: () => {
        play(P('wingf'), [{ transform: 'none' }, { transform: 'rotate(80deg)', offset: .3 }, { transform: 'rotate(80deg)', offset: .7 }, { transform: 'none' }], { duration: 1200, delay: 50 });
        play(P('crest'), [{ transform: 'none' }, { transform: 'scale(1.14)', offset: .3 }, { transform: 'scale(1.14)', offset: .7 }, { transform: 'none' }], { duration: 1200 });
        return play(P('wing'), [{ transform: 'none' }, { transform: 'rotate(92deg)', offset: .3 }, { transform: 'rotate(86deg)', offset: .7 }, { transform: 'none' }], { duration: 1200 });
      },
      bob: () => play(P('all'), [{ transform: 'none' }, { transform: 'translateY(2px) scale(1.04,.92)' }, { transform: 'none' }], { duration: 260, iterations: 2, easing: EASE.io }),
      chirp,
      turn: async () => { const a = hop(14); await wait(300); svg.classList.toggle('flip'); return done(a); },
      hop: () => hop(),
    };
    B.act = async (name) => {
      if (B.busy || still()) return;
      B.busy = true; B.last = name;
      try { await done(ACT[name]()); } finally { B.busy = false; }
    };
    // now and then it does something of its own; it goes back to its usual side after turning away
    const tick = () => {
      if (!spot.isConnected) return;
      B.timer = setTimeout(tick, rnd(3800, 8200));
      if (document.hidden || B.busy || still()) return;
      if (svg.classList.contains('flip') !== B.home && Math.random() < .7) { B.act('turn'); return; }
      const opts = BIRD_ACTS.filter((a) => a !== B.last); B.act(opts[Math.floor(Math.random() * opts.length)]);
    };
    B.flyIn = async () => {
      if (still()) return;
      B.busy = true;
      const r = spot.getBoundingClientRect(), dx = Math.max(160, innerWidth - r.left + 30), dy = -Math.min(150, r.top + 90);
      svg.classList.add('fly');
      await done(play(spot, [{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'translate(' + Math.round(dx * .4) + 'px,' + Math.round(dy * .05 - 26) + 'px)', offset: .6 }, { transform: 'none' }],
        { duration: 1000, easing: 'cubic-bezier(.25,.6,.3,1)' }));
      svg.classList.remove('fly');
      await done(play(P('all'), [{ transform: 'translateY(-4px) scale(.95,1.07)' }, { transform: 'scale(1.1,.88)', offset: .45 }, { transform: 'none' }], { duration: 340, easing: EASE.io }));
      B.busy = false;
    };
    B.party = async () => {
      B.busy = true;
      for (let i = 0; i < 3; i++) await done(hop(i === 1 ? 26 : 18));
      await done(chirp()); B.busy = false;
    };
    // a tap always gets an answer
    spot.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (B.busy) { flap(1, 200); return; }
      const next = B.last === 'hop' ? 'chirp' : 'hop';
      B.act(next).then(() => { if (next === 'hop' && Math.random() < .5) chirp(); });
    });
    B.timer = setTimeout(tick, rnd(2600, 5200));
    return B;
  }
  // the tablet, the cloud and the map pin. A touch gets an answer, a different one each time: "ouch" (squashed,
  // eyes squeezed shut), a giggle (a wobble and a happy face), a jump. Their eyes glance at any other touch.
  const BUDDY = 'svg.m.tab, svg.m.cloud, svg.m.pin';
  const POKES = ['ouch', 'giggle', 'jump'];
  function poke(svg) {
    const P = (c) => svg.querySelector('.' + c), tab = svg.classList.contains('tab');
    const kind = POKES[(svg._poke = ((svg._poke == null ? -1 : svg._poke) + 1) % POKES.length)];
    clearTimeout(svg._face); svg.classList.remove('ouch', 'joy');
    svg.classList.add(kind === 'ouch' ? 'ouch' : 'joy');
    svg._face = setTimeout(() => svg.classList.remove('ouch', 'joy'), kind === 'jump' ? 820 : 720);
    (svg._anims || []).forEach((a) => a && a.cancel());
    const arms = (l, r, ms) => tab ? [play(P('t-al'), [{ transform: 'none' }, { transform: 'rotate(' + l + 'deg)', offset: .3 }, { transform: 'none' }], { duration: ms, easing: EASE.io }),
      play(P('t-ar'), [{ transform: 'none' }, { transform: 'rotate(' + r + 'deg)', offset: .3 }, { transform: 'none' }], { duration: ms, easing: EASE.io })] : [];
    if (kind === 'ouch') {
      if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) { /* no buzz on this tablet */ }
      svg._anims = arms(38, -38, 560).concat(
        play(P('x-body'), [{ transform: 'none' }, { transform: 'scale(1.16,.8)', offset: .14 }, { transform: 'translateY(-13px) scale(.93,1.09)', offset: .45 }, { transform: 'scale(1.06,.94)', offset: .76 }, { transform: 'none' }], { duration: 600, easing: EASE.io }),
        play(P('x-sh'), [{ transform: 'none' }, { transform: 'scale(1.1)', offset: .14 }, { transform: 'scale(.7)', opacity: .06, offset: .45 }, { transform: 'none' }], { duration: 600, easing: EASE.io }));
    } else if (kind === 'giggle') {
      svg._anims = arms(-24, 24, 680).concat(
        play(P('x-body'), [{ transform: 'none' }, { transform: 'rotate(-8deg)', offset: .18 }, { transform: 'rotate(7deg)', offset: .38 }, { transform: 'rotate(-5deg)', offset: .58 }, { transform: 'rotate(3deg)', offset: .78 }, { transform: 'none' }], { duration: 700, easing: EASE.io }));
    } else {
      svg._anims = arms(-64, 64, 780).concat(
        play(P('x-body'), [{ transform: 'none' }, { transform: 'translateY(2px) scale(1.1,.88)', offset: .14 }, { transform: 'translateY(-30px) scale(.94,1.07)', offset: .48 }, { transform: 'translateY(0) scale(1.12,.86)', offset: .8 }, { transform: 'none' }], { duration: 780, easing: EASE.io }),
        play(P('x-sh'), [{ transform: 'none' }, { transform: 'scale(.5)', opacity: .04, offset: .48 }, { transform: 'none' }], { duration: 780, easing: EASE.io }));
    }
  }
  // the others look toward where the officer touched, then back
  function glance(x, y, skip) {
    el.screen.querySelectorAll(BUDDY).forEach((svg) => {
      const look = svg.querySelector('.x-look'); if (svg === skip || !look) return;
      const r = svg.getBoundingClientRect(); if (!r.width) return;
      const k = (v, d) => Math.max(-1, Math.min(1, v / d));
      const to = 'translate(' + (k(x - (r.left + r.width / 2), 110) * 3.4).toFixed(1) + 'px,' + (k(y - (r.top + r.height * .38), 150) * 2.6).toFixed(1) + 'px)';
      if (look._g) look._g.cancel();
      look._g = play(look, [{ transform: 'none' }, { transform: to, offset: .14 }, { transform: to, offset: .78 }, { transform: 'none' }], { duration: 1600, easing: EASE.io });
    });
  }
  document.addEventListener('pointerdown', (e) => {
    const svg = e.target.closest && e.target.closest(BUDDY);
    if (svg && el.screen.contains(svg)) { e.preventDefault(); poke(svg); }
    if (!still()) glance(e.clientX, e.clientY, svg);
  }, true);
  // after a screen is drawn: wake its characters; entered: the screen is new
  function wake(entered) {
    el.screen.querySelectorAll('.perch').forEach((spot) => {
      if (spot._b) return;
      const B = spot._b = bird(spot); if (!B || !entered || still()) return;
      if (spot.dataset.bird === 'saved') B.flyIn().then(() => B.party());
      else if (S.greet) { S.greet = false; B.flyIn(); }
      else setTimeout(() => B.act('look'), 450);
    });
    if (!entered || still()) return;
    if (S.screen === 'menu' || S.screen === 'saved') countUp();
    if (S.screen === 'saved') {
      const t = el.screen.querySelector('.party svg.tab');
      play(t, [{ transform: 'none' }, { transform: 'translateY(-16px) scale(.97,1.04)', offset: .45 }, { transform: 'translateY(0) scale(1.05,.94)', offset: .8 }, { transform: 'none' }],
        { duration: 560, iterations: 3, delay: 120, easing: EASE.io });
    }
    const p = el.screen.querySelector('.gps .stage svg.pin');
    if (p) play(p, [{ transform: 'translateY(-90px)', opacity: 0 }, { transform: 'translateY(0) scale(1.06,.9)', opacity: 1, offset: .55 }, { transform: 'translateY(-10px)', offset: .75 }, { transform: 'none' }],
      { duration: 760, delay: 80, easing: EASE.io });
  }

  // ---------------------------------------------------------------- events
  document.addEventListener('click', (e) => {
    if (e.target.closest(BUDDY)) return;
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act;
    if (b.closest('.cside') && (!S.officer || S.busy)) return; // the sidebar is for signed-in screens only
    if (b.closest('.cside') && act !== 'menu' && S.rec && ['q', 'end', 'saved'].includes(S.screen)) { clearTimeout(advance); leave(S.screen); }
    if (act === 'menu') { clearTimeout(advance); leave('menu'); rerender(); return; }
    if (act === 'interview') { S.screen = 'start'; rerender(); return; }
    if (act === 'records' || act === 'settings' || act === 'logout' || act === 'notes') {
      S.screen = act; rerender();
      // a folder on the home screen opens Records at its own group
      const g = b.dataset.g && b.dataset.g !== 'drafts' && document.getElementById('g-' + b.dataset.g);
      if (g) g.scrollIntoView({ block: 'start' });
      return;
    }
    if (act === 'signout') { logOut(); rerender(); return; }
    if (act === 'resign') { logOut('Sign in again with signal.'); rerender(); return; }
    if (act === 'resume') { const r = recs().find((x) => x.cid === b.dataset.id); if (r) { load(r); S.screen = 'q'; rerender(); } return; }
    if (act === 'askdiscard') { S.discard = b.dataset.id; S.screen = 'discard'; rerender(); return; }
    if (act === 'discard') { discard(S.discard).then(() => { S.discard = null; S.screen = 'records'; rerender(); }); return; }
    if (act === 'sendnow') { sync(true); return; }
    if (act === 'set') { const k = b.dataset.k; if (k !== 'color' && k !== 'ui' && !may()) return; S.set[k] = k === 'autosend' ? b.dataset.v === 'true' : b.dataset.v; applySet(); rerender(); if (k === 'autosend') sync(false); return; }
    if (act === 'visit') { openNew(b.dataset.v); rerender(); return; }
    if (act === 'finish') { finish(); return; }
    if (act === 'restart') { leave('start'); rerender(); return; }
    if (act === 'back') { if (S.screen === 'end') { S.screen = 'q'; S.pos = seq().length - 1; S.dir = -1; rerender(); } else go(-1); return; }
    if (act === 'next') { go(1); return; }
    if (S.screen !== 'q') return;
    const it = seq()[S.pos]; if (!it) return;
    const k = key(it), q = it.q;
    if (act === 'pick') {
      const i = +b.dataset.i;
      if (q.type === 'choice') { S.ans[k] = i; touch(); rerender(); kick('.opt[data-i="' + i + '"]', 'pop'); clearTimeout(advance); advance = setTimeout(() => go(1), 280); return; }
      let v = Array.isArray(S.ans[k]) ? S.ans[k].slice() : [];
      if (v.includes(i)) v = v.filter((x) => x !== i); else if (i === q.none) v = [i]; else v = v.filter((x) => x !== q.none).concat(i);
      S.ans[k] = v; touch(); rerender(); if (v.includes(i)) kick('.opt[data-i="' + i + '"]', 'pop'); return;
    }
    if (act === 'cur') { const v = S.ans[k] || { v: '', cur: 'L$', na: false }; v.cur = b.dataset.c; S.ans[k] = v; touch(); rerender(); return; }
    if (act === 'na') { const v = S.ans[k] || { v: '', cur: 'L$', na: false }; v.na = !v.na; S.ans[k] = v; touch(); rerender(); return; }
    if (act === 'inc' || act === 'dec') { const v = typeof S.ans[k] === 'number' ? S.ans[k] : (act === 'inc' && q.min ? q.min - 1 : 0); S.ans[k] = Math.max(0, v + (act === 'inc' ? 1 : -1)); touch(); rerender(); kick('.step input', 'bump'); return; }
    if (act === 'retake') { if (S.photos[k]) URL.revokeObjectURL(S.photos[k]); delete S.photos[k]; delete S.pmeta[k]; db.del('photos', S.rec.cid + '|' + k); touch(); rerender(); return; }
    if (act === 'gps') { findLocation(k); return; }
    if (act === 'nogps') { S.ans[k] = { missing: (S.gps && S.gps.err) || 'Location not found.' }; S.gps = null; touch(); rerender(); }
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
  // the bar is clear over the photo and turns to glass once the screen scrolls under it
  const scrolled = () => el.app.classList.toggle('scrolled', window.scrollY > 6);
  window.addEventListener('scroll', scrolled, { passive: true });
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

  // the opening screen: the bird flies in and lands on the seal while the tablet's storage opens
  function splashBird() {
    const w = el.screen.querySelector('.splash.boot .sealwrap'); if (!w) return Promise.resolve();
    w.insertAdjacentHTML('beforeend', perch('opening', 70, true));
    const spot = w.querySelector('.perch'), B = spot._b = bird(spot);
    if (!B || still()) return Promise.resolve();
    return B.flyIn().then(() => { B.act('chirp'); });
  }
  (async function boot() {
    loadSet(); applySet();
    const landed = splashBird();
    try { await db.open(); } catch (e) {
      el.screen.innerHTML = '<div class="signin"><h1>This tablet cannot store visits</h1><p class="help">The browser refused storage (' + esc(e && e.message) + '). Use Chrome, not a private window.</p></div>';
      return;
    }
    let id = null, upd = false;
    try { id = sessionStorage.getItem(SESSION); upd = !!sessionStorage.getItem(UPDATED); sessionStorage.removeItem(UPDATED); } catch { /* private mode */ }
    try { S.prefill = id || localStorage.getItem(LAST) || ''; } catch { /* private mode */ }
    if (id) say(upd ? 'App updated. Enter your PIN.' : 'Enter your PIN.');
    if (!still()) {
      await Promise.all([landed, wait(2400 - performance.now())]);
      const ld = el.screen.querySelector('.load'); if (ld) { ld.classList.add('ready'); await wait(320); }
    }
    S.screen = 'login'; rerender();
  })();
})();
