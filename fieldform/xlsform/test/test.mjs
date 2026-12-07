import './setup.mjs'; // ODK's engine expects a browser; setup.mjs supplies one
import fs from 'fs';
const { loadForm } = await import('@getodk/xforms-engine');
const xml = fs.readFileSync(process.argv[2], 'utf8');
const form = await loadForm(xml);
if (form.status === 'failure') throw form.error;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL:', msg); } };

function fresh() { return form.createInstance().root; }
function nodes(root) {
  const m = new Map();
  (function walk(n) { m.set(n.currentState.reference, n); (n.currentState.children || []).forEach(walk); })(root);
  return m;
}
function N(root, ref) { const n = nodes(root).get(ref); if (!n) throw new Error('no node ' + ref); return n; }
function set(root, ref, v) {
  const n = N(root, ref);
  if (n.nodeType === 'select') Array.isArray(v) ? n.selectValues(v) : n.selectValue(v);
  else n.setValue(v);
}
const rel = (root, ref) => N(root, ref).currentState.relevant;
const val = (root, ref) => N(root, ref).currentState.value;
const lab = (root, ref) => N(root, ref).currentState.label?.asString;
const hint = (root, ref) => N(root, ref).currentState.hint?.asString;
const viol = (root, ref) => N(root, ref).validationState.violation;
const blocking = (root) => root.validationState.violations.map((v) => v.reference + ' ' + v.violation.condition);
const img = () => new File([new Uint8Array([255, 216, 255])], 'p.jpg', { type: 'image/jpeg' });

const D = '/data', SV = D + '/start_visit', SG = D + '/signal', HH = D + '/home/home_household', HF = D + '/home/home_farming';
function start(root, visit) {
  set(root, SV + '/visit', visit); set(root, SV + '/county', 'montserrado'); set(root, SV + '/area', 'urban');
  set(root, SV + '/ea', 'TEST-EA'); if (visit === 'home') set(root, SV + '/home_no', 1); else set(root, SV + '/place_name', 'Test place');
  set(root, SV + '/location', '6.3 -10.8 0 5');
  set(root, SV + (visit === 'prices' ? '/consent_seller' : '/consent'), 'yes');
}

// 1. Consent and visit routing
{
  const r = fresh();
  ok(!rel(r, SG), 'signal check hidden before consent');
  set(r, SV + '/visit', 'home');
  ok(rel(r, SV + '/home_no') && !rel(r, SV + '/place_name'), 'home asks home number, not place name');
  ok(hint(r, SV + '/consent') === 'Who to ask: An adult who lives here.', 'consent hint names who to ask: ' + hint(r, SV + '/consent'));
  ok(rel(r, SV + '/consent') && !rel(r, SV + '/consent_seller'), 'home uses the interview consent');
  set(r, SV + '/consent', 'no');
  ok(rel(r, SV + '/refused') && !rel(r, SG) && !rel(r, D + '/home') && !rel(r, D + '/done'), 'refusal ends the visit');
  set(r, SV + '/consent', 'yes');
  ok(!rel(r, SV + '/refused') && rel(r, SG) && rel(r, D + '/home') && !rel(r, D + '/school'), 'consent opens signal check and home only');
  set(r, SV + '/visit', 'school');
  ok(lab(r, SV + '/place_name') === 'What is the name of the school?', 'place name label: ' + lab(r, SV + '/place_name'));
  set(r, SV + '/visit', 'health');
  ok(lab(r, SV + '/place_name') === 'What is the name of the health facility?', 'health label');
  set(r, SV + '/visit', 'prices');
  ok(!rel(r, SV + '/consent') && rel(r, SV + '/consent_seller'), 'prices uses the seller consent');
  ok(!rel(r, SG), 'seller consent not yet given');
  set(r, SV + '/consent_seller', 'yes');
  ok(rel(r, SG) && rel(r, D + '/prices') && !rel(r, D + '/home'), 'seller consent opens prices');
}

// 2. Signal check
{
  const r = fresh(); start(r, 'business');
  ok(!rel(r, SG + '/N2') && !rel(r, SG + '/N3'), 'speed test hidden until the network is picked');
  set(r, SG + '/N1', 'no_signal');
  ok(!rel(r, SG + '/N2') && !rel(r, SG + '/N3'), 'no signal skips the speed test');
  set(r, SG + '/N1', 'g4');
  ok(rel(r, SG + '/N2') && rel(r, SG + '/N3'), 'signal shows the speed test');
  set(r, SG + '/N2/N2_down', -1);
  ok(viol(r, SG + '/N2/N2_down')?.condition === 'constraint', 'negative speed refused');
  set(r, SG + '/N2/N2_down', 12.5);
  ok(!viol(r, SG + '/N2/N2_down'), 'speed 12.5 accepted');
}

// 3. Home: counts, money, farming, people
{
  const r = fresh(); start(r, 'home');
  set(r, SG + '/N1', 'g3'); set(r, SG + '/N2/N2_down', 3.2); set(r, SG + '/N2/N2_up', 1.1); set(r, SG + '/N2/N2_ping', 80);
  set(r, SG + '/N3', img());
  set(r, HH + '/H1', 5); set(r, HH + '/H2', 6);
  ok(viol(r, HH + '/H2')?.condition === 'constraint', 'H2 cannot exceed H1');
  ok((viol(r, HH + '/H2')?.message?.asString || '').startsWith('The person answering'), 'H2 message shown');
  set(r, HH + '/H2', 0);
  ok(viol(r, HH + '/H2')?.condition === 'constraint', 'H2 at least 1');
  set(r, HH + '/H1', 51);
  ok(viol(r, HH + '/H1')?.condition === 'constraint', 'H1 over 50 flagged');
  set(r, HH + '/H1', 5); set(r, HH + '/H2', 2);
  ok(!viol(r, HH + '/H2'), 'H2 = 2 of 5 accepted');
  const people = [...nodes(r).keys()].filter((k) => /\/person\[\d+\]$/.test(k));
  ok(people.length >= 2, 'person repeats exist for H2 = 2, got ' + people.length);
  ok(rel(r, D + '/home/person[2]/answers') && (people.length < 3 || !rel(r, D + '/home/person[3]/answers')), 'only 2 people asked');
  // money with currency and "no figure"
  ok(rel(r, HH + '/H3_group/H3') && rel(r, HH + '/H3_group/H3_currency'), 'H3 amount and currency shown');
  set(r, HH + '/H3_group/H3_na', ['dont_know']);
  ok(!rel(r, HH + '/H3_group/H3') && !rel(r, HH + '/H3_group/H3_currency'), "H3 Don't know hides amount and currency");
  set(r, HH + '/H3_group/H3_na', []);
  set(r, HH + '/H3_group/H3', 500); set(r, HH + '/H3_group/H3_currency', 'lrd');
  set(r, HH + '/H4_group/H4_na', ['prefer_not']);
  ok(!rel(r, HH + '/H4_group/H4'), 'H4 prefer not to say hides amount');
  // farming
  set(r, HF + '/H5', 'no');
  ok(['H6', 'H7', 'H8', 'H9', 'H10'].every((q) => !rel(r, HF + '/' + q)), 'non-farming home skips H6-H10');
  set(r, HF + '/H5', 'yes');
  ok(['H6', 'H7', 'H8', 'H9', 'H10'].every((q) => rel(r, HF + '/' + q)), 'farming home asks H6-H10');
  for (const q of ['H6', 'H7', 'H8', 'H9']) set(r, HF + '/' + q, 'yes');
  set(r, HF + '/H10', 'mobile_money');
  // people
  const P = (i) => D + `/home/person[${i}]/answers`;
  ok(lab(r, P(1) + '/P1') === "Person 1 of 2. What is this person's first name?", 'P1 label: ' + lab(r, P(1) + '/P1'));
  ok(lab(r, P(2) + '/P1') === "Person 2 of 2. What is this person's first name?", 'P1 label person 2');
  set(r, P(1) + '/P1', 'Mary'); set(r, P(2) + '/P1', 'James');
  ok(lab(r, P(1) + '/P2') === 'Is Mary female or male?', 'name in P2: ' + lab(r, P(1) + '/P2'));
  ok(lab(r, P(2) + '/P6') === 'When did James last use the internet, on any device, in any place?', 'name in P6');
  const p4note = [...nodes(r).keys()].find((k) => k.startsWith(P(1) + '/P4/generated_table_list_label'));
  ok(lab(r, p4note) === 'Does Mary have difficulty with any of these? Read each one aloud.', 'name in P4 table: ' + lab(r, p4note));
  // a typing slip: 6 people, then corrected to 2
  set(r, HH + '/H2', 6); set(r, HH + '/H2', 2);
  ok(!rel(r, P(3)) && !rel(r, P(6)) && rel(r, P(2)), 'people 3-6 switched off after H2 goes back to 2');
  set(r, P(1) + '/P3_group/P3', 12);
  ok((viol(r, P(1) + '/P3_group/P3')?.message?.asString || '').includes('aged 15 or older'), 'age under 15 refused');
  set(r, P(1) + '/P3_group/P3', 34);
  ok(!viol(r, P(1) + '/P3_group/P3'), 'age 34 accepted');
  set(r, P(2) + '/P3_group/P3_na', ['dont_know']);
  ok(!rel(r, P(2) + '/P3_group/P3'), "age Don't know hides the age box");
  for (const i of [1, 2]) {
    set(r, P(i) + '/P2', i === 1 ? 'female' : 'male');
    for (const c of 'abcdef') set(r, P(i) + '/P4/P4' + c, 'no_difficulty');
  }
  ok(String(val(r, P(1) + '/P4_disability')) === '0', 'no difficulty -> P4_disability 0');
  set(r, P(1) + '/P4/P4c', 'cannot_do');
  ok(String(val(r, P(1) + '/P4_disability')) === '1', 'cannot walk -> P4_disability 1');
  set(r, P(1) + '/P4/P4c', 'some_difficulty');
  ok(String(val(r, P(1) + '/P4_disability')) === '0', 'some difficulty -> 0');
  set(r, P(1) + '/P7', ['sent_file', 'none']);
  ok(viol(r, P(1) + '/P7')?.condition === 'constraint', '"None of these" with another answer refused');
  for (const i of [1, 2]) {
    set(r, P(i) + '/P5', 'smartphone'); set(r, P(i) + '/P6', 'last_3_months'); set(r, P(i) + '/P7', ['sent_file', 'used_computer']);
    set(r, P(i) + '/P8', ['phone_lock']); set(r, P(i) + '/P9', 'refuse'); set(r, P(i) + '/P10', 'mobile_money');
    set(r, P(i) + '/P11', 'yes'); set(r, P(i) + '/P12', 'yes'); set(r, P(i) + '/P13', 'no'); set(r, P(i) + '/P14', 'other_work');
    set(r, P(i) + '/P15', 'no');
  }
  ok(!viol(r, P(1) + '/P7'), 'P7 two skills accepted');
  ok(rel(r, D + '/done'), 'end note shown');
  const b = blocking(r);
  ok(b.length === 0, 'complete home visit has no blocking problems: ' + b.join('; '));
  const payload = await r.prepareInstancePayload();
  ok(payload.status === 'ready', 'home payload ready: ' + payload.status);
  const sub = await payload.data[0].get('xml_submission_file').text();
  ok(sub.includes('<P1>Mary</P1>') && sub.includes('<P4_disability>0</P4_disability>') && sub.includes('<H10>mobile_money</H10>'), 'submission carries the answers');
  ok(sub.includes('<H4_group><H4_na>prefer_not</H4_na></H4_group>'), 'prefer-not-to-say saved, no amount');
}

// 4. School
{
  const r = fresh(); start(r, 'school');
  set(r, SG + '/N1', 'no_signal');
  const S = D + '/school';
  set(r, S + '/S1', img()); set(r, S + '/S2', 400); set(r, S + '/S3', 10); set(r, S + '/S4', 0);
  ok(!rel(r, S + '/S8'), 'no devices -> no ICT room photo');
  set(r, S + '/S4', 3);
  ok(rel(r, S + '/S8'), 'devices -> ICT room photo');
  set(r, S + '/S6', 12);
  ok(viol(r, S + '/S6')?.condition === 'constraint', 'S6 cannot exceed teachers');
  set(r, S + '/S6', 4); set(r, S + '/S7', 2); set(r, S + '/S5', 'mobile_only'); set(r, S + '/S8', img());
  set(r, S + '/S3', 0);
  ok(viol(r, S + '/S3')?.condition === 'constraint', 'a school has at least 1 teacher');
  set(r, S + '/S3', 10);
  const b = blocking(r);
  ok(b.length === 0, 'complete school visit has no blocking problems: ' + b.join('; '));
}

// 5. Health facility and business
{
  const r = fresh(); start(r, 'health'); set(r, SG + '/N1', 'no_signal');
  const F = D + '/health';
  set(r, F + '/F1', img()); set(r, F + '/F2', 'yes'); set(r, F + '/F3', 'no'); set(r, F + '/F4', 'mixed');
  ok(blocking(r).length === 0, 'complete health visit: ' + blocking(r).join('; '));
  const q = fresh(); start(q, 'business'); set(q, SG + '/N1', 'no_signal');
  const B = D + '/business';
  set(q, B + '/B1', img()); set(q, B + '/B2', 'shop'); set(q, B + '/B3', 0);
  ok(viol(q, B + '/B3')?.condition === 'constraint', 'B3 counts the owner');
  set(q, B + '/B3', 3); set(q, B + '/B4', ['internet', 'none']);
  ok(viol(q, B + '/B4')?.condition === 'constraint', 'B4 none is exclusive');
  set(q, B + '/B4', ['internet', 'social_media']); set(q, B + '/B5', ['mobile_money', 'cash_only']);
  ok(viol(q, B + '/B5')?.condition === 'constraint', 'B5 cash only is exclusive');
  set(q, B + '/B5', ['mobile_money']); set(q, B + '/B6', ['none']); set(q, B + '/B7', ['two_step_login']);
  ok(blocking(q).length === 0, 'complete business visit: ' + blocking(q).join('; '));
}

// 6. Prices: which price questions each seller gets
{
  const M = D + '/prices';
  const expect = { orange: ['M2', 'M3', 'M5'], lonestar: ['M2', 'M3', 'M5'], home_internet: ['M4'], phone_shop: ['M5'] };
  for (const [seller, want] of Object.entries(expect)) {
    const r = fresh(); start(r, 'prices'); set(r, SG + '/N1', 'g4');
    set(r, M + '/M1', seller);
    const shown = ['M2', 'M3', 'M4', 'M5'].filter((q) => rel(r, `${M}/${q}_group`));
    ok(JSON.stringify(shown) === JSON.stringify(want), `${seller} shows ${shown}`);
  }
  const r = fresh(); start(r, 'prices'); set(r, SG + '/N1', 'no_signal'); set(r, M + '/M1', 'phone_shop');
  set(r, M + '/M5_group/M5', 4500); set(r, M + '/M5_group/M5_currency', 'lrd'); set(r, M + '/M6', img());
  ok(blocking(r).length === 0, 'complete price check: ' + blocking(r).join('; '));
  const r2 = fresh(); start(r2, 'prices'); set(r2, SG + '/N1', 'no_signal'); set(r2, M + '/M1', 'phone_shop'); set(r2, M + '/M6', img());
  const b2 = blocking(r2);
  ok(b2.some((x) => x.includes('M5 required')) && b2.some((x) => x.includes('M5_currency required')), 'empty price is blocked: ' + b2.join('; '));
}

// 7. A refused visit can be saved
{
  const r = fresh(); set(r, SV + '/visit', 'home'); set(r, SV + '/county', 'bong'); set(r, SV + '/area', 'rural');
  set(r, SV + '/ea', 'X'); set(r, SV + '/home_no', 4); set(r, SV + '/location', '7 -9.5 0 4'); set(r, SV + '/consent', 'no');
  ok(blocking(r).length === 0, 'refused visit saves: ' + blocking(r).join('; '));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
