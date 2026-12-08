// field/api.js: the NIIS Field app's server API, at /field/api/... The tablet talks only to this; it
// never talks to Supabase.
//
//   POST /field/api/signin    { officer, pin, device, tablet }  ->  { token, officer, recovery }   (the first sign-in on a tablet needs signal)
//   GET  /field/api/me        Bearer token              ->  { officer }          (is this tablet still allowed to send?)
//   GET  /field/api/me/photo  Bearer token, If-None-Match  ->  { photo, sha } or 304  the profile photo an administrator added
//   POST /field/api/photo     ?cid=<visit>&key=<question>, a JPEG body  ->  { sha256, bytes }
//   POST /field/api/visits    one finished visit as JSON ->  { receipt, received_at, duplicate, resent }
//   GET  /field/api/returned  Bearer token              ->  { officer, visits }  the officer's visits sent back to correct
//   POST /field/api/signout   Bearer token              ->  the token stops working
//
// A token is 32 random bytes the tablet keeps; the server stores only its SHA-256. It can send visits and
// photos for its officer, and read back only that officer's visits the administrator sent back to correct.
// A corrected visit comes back with the same client_id: it replaces the answers, keeps the receipt and
// goes to the county supervisor again, one version higher. Five wrong PINs in a row lock the officer for 15 minutes, the
// next five for 30, and so on; a right PIN or a new PIN from the console starts the count again.
//
// The tablet encrypts what it keeps with a key of the officer's own, locked with their PIN and with a recovery key
// (docs/sql/field-encryption.sql). The recovery key stays here, one per officer and tablet ("tablet" is a random
// name the tablet gives itself), and is handed over only after a right PIN, so a new PIN or a wiped PIN check
// never loses the visits still on the tablet.
'use strict';
const crypto = require('node:crypto');
const { FORM, COUNTIES, VISITS } = require('./meta');

const TOKEN_DAYS = 60;
const LOCK_AFTER = 5;
const LOCK_MINUTES = 15;
const PHOTO_MAX = 3 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const QKEY = /^[A-Za-z0-9_-]{1,24}(#\d{1,2})?$/;
const OFFICER_ID = /^[A-Z0-9-]{2,20}$/;
const TABLET_ID = /^[A-Za-z0-9_-]{16,64}$/;
const QIDS = new Set(FORM.questions.map((q) => q.id));
const START_IDS = new Set(['county', 'area', 'ea', 'home_no', 'place_name', 'location', 'consent', 'consent_seller']);

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const receiptNo = () => 'F-' + new Date().toISOString().slice(2, 10).replace(/-/g, '') + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
const isoOrNull = (s) => { if (!s) return null; const d = new Date(s); return isNaN(d) ? null : d.toISOString(); };
const num = (x) => (typeof x === 'number' && isFinite(x) ? x : null);
const clip = (s, n) => (s == null ? null : String(s).trim().slice(0, n) || null);

module.exports = function createFieldApi({ store, readBody, readBodyBuffer, hashPassword, verifyPassword, REVIEW }) {
  // the officer and tablet behind a token, kept for a minute so a sync of many visits is one lookup
  const seen = new Map();
  // sign-in attempts per address, a rough brake on guessing (each server instance keeps its own)
  const tries = new Map();
  // an unknown number costs the same scrypt work as a known one, so timing does not tell them apart
  const DUMMY = hashPassword(crypto.randomBytes(8).toString('hex'));

  function out(res, status, obj) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(JSON.stringify(obj));
  }
  const fail = (res, status, error, extra = {}) => out(res, status, { error, ...extra });

  async function readJson(req, limit) {
    if ((+req.headers['content-length'] || 0) > limit) { req.resume(); return null; }
    try { return JSON.parse(await readBody(req)); } catch { return null; }
  }

  async function signIn(S, req, res) {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const t = tries.get(ip) || { n: 0, since: Date.now() };
    if (Date.now() - t.since > 10 * 60e3) { t.n = 0; t.since = Date.now(); }
    if (++t.n > 30) return fail(res, 429, 'Too many tries from this connection. Wait ten minutes, then try again.');
    tries.set(ip, t);

    const b = await readJson(req, 4000);
    if (!b) return fail(res, 400, 'Type your officer number and PIN.');
    const id = String(b.officer || '').trim().toUpperCase(), pin = String(b.pin || '');
    if (!OFFICER_ID.test(id) || !/^\d{4}$/.test(pin)) return fail(res, 400, 'Type your officer number and your four-digit PIN.');
    const o = await S.getOfficer(id);
    if (!o) { verifyPassword(pin, DUMMY); return fail(res, 401, 'That number and PIN do not match. Check both and try again.'); }
    if (o.status !== 'active') return fail(res, 403, 'This officer number is not active. Ask your supervisor.');
    if (o.locked_until && new Date(o.locked_until) > new Date()) {
      const mins = Math.ceil((new Date(o.locked_until) - Date.now()) / 60e3);
      return fail(res, 423, `Too many wrong PINs. Try again in ${mins} minute${mins === 1 ? '' : 's'}, or ask your supervisor for a new PIN.`);
    }
    if (!verifyPassword(pin, o.pin_hash)) {
      // every fifth wrong PIN in a row locks the number, each time twice as long (15 min, 30, 1 h … up to a day)
      const n = (o.failed_pins || 0) + 1;
      const lock = n % LOCK_AFTER === 0;
      const mins = Math.min(LOCK_MINUTES * 2 ** (n / LOCK_AFTER - 1), 24 * 60);
      await S.updateOfficer(id, { failed_pins: n, locked_until: lock ? new Date(Date.now() + mins * 60e3).toISOString() : o.locked_until || null });
      const left = LOCK_AFTER - (n % LOCK_AFTER);
      return fail(res, lock ? 423 : 401, lock ? `Too many wrong PINs. This number is locked for ${mins < 60 ? mins + ' minutes' : mins / 60 + (mins === 60 ? ' hour' : ' hours')}. Your supervisor can set a new PIN.`
        : `That number and PIN do not match. ${left} more ${left === 1 ? 'try' : 'tries'} before it locks.`);
    }
    if (o.failed_pins || o.locked_until) await S.updateOfficer(id, { failed_pins: 0, locked_until: null });
    const token = crypto.randomBytes(32).toString('base64url');
    const expires = new Date(Date.now() + TOKEN_DAYS * 864e5).toISOString();
    // the recovery key for this officer on this tablet: the same one every time, so the tablet can always open its visits
    const tablet = TABLET_ID.test(String(b.tablet || '')) ? String(b.tablet) : null;
    let recovery = null;
    if (tablet && S.keysReady) recovery = (await S.recoveryFor(id, tablet)) || crypto.randomBytes(32).toString('base64url');
    await S.addDevice({ token_hash: sha256(token), officer_id: id, label: clip(b.device, 80), expires_at: expires, ...(S.keysReady ? { tablet_id: tablet, recovery } : {}) });
    tries.delete(ip);
    const pic = await photoOf(S, id).catch(() => undefined);
    return out(res, 200, { token, expires, officer: card(S, o), ...(recovery ? { recovery } : {}), ...(pic !== undefined ? { photo: pic } : {}) });
  }

  // what the tablet learns about its officer; settings: may they change the app's settings beyond the theme
  // (an administrator opens them in the console; docs/sql/field-settings.sql)
  const card = (S, o) => ({ id: o.id, name: o.name, county: o.county, settings: !!(S.settingsReady && o.can_settings) });

  // the officer's profile photo as a data URL with its SHA-256, or null when the administrator has added none
  async function photoOf(S, id) {
    const buf = await S.getOfficerPhoto(id);
    return buf ? { data: 'data:image/jpeg;base64,' + Buffer.from(buf).toString('base64'), sha: sha256(buf) } : null;
  }

  async function who(S, req) {
    const m = /^Bearer ([A-Za-z0-9_-]{20,80})$/.exec(req.headers.authorization || '');
    if (!m) return null;
    const h = sha256(m[1]);
    const hit = seen.get(h);
    if (hit && hit.until > Date.now()) return hit;
    const d = await S.deviceByHash(h);
    if (!d || d.revoked_at || new Date(d.expires_at) < new Date()) return null;
    const o = await S.getOfficer(d.officer_id);
    if (!o || o.status !== 'active') return null;
    if (!d.last_seen || Date.now() - new Date(d.last_seen) > 10 * 60e3) S.touchDevice(h).catch(() => {});
    const w = { hash: h, officer: card(S, o), until: Date.now() + 60e3 };
    seen.set(h, w);
    return w;
  }

  async function photo(S, w, req, res, url) {
    const cid = url.searchParams.get('cid') || '', key = url.searchParams.get('key') || '';
    if (!UUID.test(cid) || !QKEY.test(key)) { req.resume(); return fail(res, 400, 'This photo is missing its visit or question.'); }
    if ((+req.headers['content-length'] || 0) > PHOTO_MAX) { req.resume(); return fail(res, 413, 'This photo is larger than 3 MB.'); }
    let buf;
    try { buf = await readBodyBuffer(req, PHOTO_MAX); } catch { return fail(res, 413, 'This photo is larger than 3 MB.'); }
    if (buf.length < 100 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return fail(res, 415, 'Only JPEG photos are taken.');
    const sha = sha256(buf);
    if (req.headers['x-sha256'] && req.headers['x-sha256'] !== sha) return fail(res, 422, 'The photo arrived damaged. It will be sent again.');
    const had = await S.getVisit(cid);
    if (had && had.officer_id !== w.officer.id) return fail(res, 409, 'This visit belongs to another officer.');
    await S.putPhoto(cid, key, buf, !!had && had.status === 'returned'); // a visit sent back: a photo taken again replaces the old one
    return out(res, 200, { sha256: sha, bytes: buf.length });
  }

  function cleanAnswers(a) {
    if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
    const outA = {};
    for (const [k, v] of Object.entries(a)) {
      const base = k.split('#')[0];
      if (!QKEY.test(k) || !(QIDS.has(base) || START_IDS.has(base))) continue;
      outA[k] = v;
    }
    return outA;
  }

  async function visit(S, w, req, res) {
    const b = await readJson(req, 400000);
    if (!b) return fail(res, 400, 'This visit could not be read. It stays on the tablet and will be sent again.');
    const errs = [];
    if (!UUID.test(String(b.client_id || ''))) errs.push('client_id');
    if (!VISITS.includes(b.visit)) errs.push('visit');
    if (b.county != null && !COUNTIES.includes(b.county)) errs.push('county');
    if (b.area != null && !['rural', 'urban'].includes(b.area)) errs.push('area');
    if (!/^\d{6,12}$/.test(String(b.form_version || ''))) errs.push('form_version');
    const answers = cleanAnswers(b.answers);
    if (!answers) errs.push('answers');
    const photos = Array.isArray(b.photos) ? b.photos.slice(0, 12).filter((p) => p && QKEY.test(String(p.key)) && /^[0-9a-f]{64}$/.test(String(p.sha256)))
      .map((p) => ({ key: String(p.key), sha256: String(p.sha256), bytes: num(p.bytes) })) : [];
    if (errs.length) return fail(res, 422, 'This visit is not complete (' + errs.join(', ') + '). Ask your supervisor.', { fields: errs });
    const loc = b.location || {};
    const row = {
      client_id: b.client_id, officer_id: w.officer.id, visit: b.visit, county: b.county || null, area: b.area || null,
      ea: clip(b.ea, 40), home_no: Number.isInteger(b.home_no) && b.home_no > 0 ? b.home_no : null, place_name: clip(b.place_name, 160),
      lat: num(loc.lat), lon: num(loc.lon), accuracy_m: num(loc.accuracy), no_location: clip(loc.missing, 200),
      consent: typeof b.consent === 'boolean' ? b.consent : null, form_version: String(b.form_version),
      started_at: isoOrNull(b.started_at), finished_at: isoOrNull(b.finished_at), answers, photos, device: w.hash.slice(0, 12),
    };
    // a visit sent back to correct: the corrected answers replace the old ones, under the same receipt
    const before = await S.getVisit(row.client_id);
    if (before && before.officer_id !== w.officer.id) return fail(res, 409, 'This visit belongs to another officer.');
    if (before && before.status === 'returned') {
      const at = new Date().toISOString(), version = (before.version || 1) + 1;
      const { client_id, officer_id, ...fix } = row;
      await S.updateVisit(row.client_id, { ...fix, status: 'received', received_at: at, version,
        reviewed_by: null, reviewed_at: null, review_note: null, admin_by: null, admin_at: null, admin_note: null,
        history: [...(before.history || []), { at, by: w.officer.id, role: 'officer', action: 'resent', version }] });
      return out(res, 200, { receipt: before.receipt, received_at: at, duplicate: false, resent: true, version });
    }
    if (before) return out(res, 200, { receipt: before.receipt, received_at: before.received_at, duplicate: true });
    for (let i = 0; i < 3; i++) {
      row.receipt = receiptNo();
      try {
        const r = await S.insertVisit(row);
        if (r.duplicate) {
          const had = await S.getVisit(row.client_id);
          if (had && had.officer_id !== w.officer.id) return fail(res, 409, 'This visit belongs to another officer.');
          return out(res, 200, { receipt: had ? had.receipt : null, received_at: had ? had.received_at : null, duplicate: true });
        }
        return out(res, 200, { receipt: row.receipt, received_at: new Date().toISOString(), duplicate: false });
      } catch (e) {
        if (e.status === 409 && /receipt/.test(e.message)) continue; // two receipts alike: draw again
        throw e;
      }
    }
    return fail(res, 500, 'The server could not number this visit. It will be sent again.');
  }

  // Returns true when it answered the request.
  return async function handle(req, res, p, url) {
    if (!p.startsWith('/field/api/')) return false;
    try {
      if (REVIEW) { req.resume(); return fail(res, 503, 'This preview of the site does not take field visits.'), true; }
      const S = await store();
      if (S.mode === 'missing') { req.resume(); return fail(res, 503, 'The field app is not set up on this server yet. Ask the NIIS administrator.'), true; }
      const route = p.slice('/field/api/'.length);
      if (route === 'signin' && req.method === 'POST') return await signIn(S, req, res), true;
      const w = await who(S, req);
      if (!w) { req.resume(); return fail(res, 401, 'Sign in again on this tablet, with signal.', { signin: true }), true; }
      if (route === 'me' && req.method === 'GET') return out(res, 200, { officer: w.officer }), true;
      if (route === 'me/photo' && req.method === 'GET') {
        const pic = await photoOf(S, w.officer.id);
        const tag = pic ? pic.sha : 'none';
        if (String(req.headers['if-none-match'] || '').replace(/"/g, '') === tag) { res.writeHead(304, { 'Cache-Control': 'no-store' }); res.end(); return true; }
        return out(res, 200, { photo: pic }), true;
      }
      if (route === 'photo' && req.method === 'POST') return await photo(S, w, req, res, url), true;
      if (route === 'visits' && req.method === 'POST') return await visit(S, w, req, res), true;
      if (route === 'returned' && req.method === 'GET') {
        const [rows, ok] = S.reviewReady ? await Promise.all([S.returnedFor(w.officer.id), S.acceptedFor(w.officer.id)]) : [[], []];
        return out(res, 200, { officer: w.officer, visits: rows.map((v) => ({ client_id: v.client_id, receipt: v.receipt, visit: v.visit, version: v.version || 1,
          form_version: v.form_version, started_at: v.started_at, answers: v.answers || {}, photos: v.photos || [],
          note: v.admin_note || v.review_note || '', returned_at: v.admin_at })),
          // accepted ones: the tablet moves them from Sent to Approved
          approved: ok.map((v) => ({ client_id: v.client_id, version: v.version || 1, at: v.admin_at || v.reviewed_at || null })) }), true;
      }
      if (route === 'signout' && req.method === 'POST') { await S.revokeDevice(w.hash); seen.delete(w.hash); return out(res, 200, { ok: true }), true; }
      req.resume();
      return fail(res, 404, 'Unknown request.'), true;
    } catch (e) {
      console.error('[field api]', e.message);
      if (!res.headersSent) fail(res, 503, 'The server could not take this right now. Everything stays on the tablet and is sent again.');
      return true;
    }
  };
};
