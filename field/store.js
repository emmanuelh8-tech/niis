// field/store.js: where the NIIS Field app keeps its officers, tablets, visits and photos.
//
// Two stores with the same methods:
//   supabase  the tables and the private bucket from docs/sql/field-app.sql, and the county supervisors and
//             review columns from docs/sql/field-review.sql (each run once; until the second has run the review
//             pages say so and the rest works as before), and the tablets' recovery keys from
//             docs/sql/field-encryption.sql (until it has run, tablets get no recovery key), and which officers
//             may change the app's settings from docs/sql/field-settings.sql (until it has run, nobody may)
//   local     JSON files and photos under data/field/ on a development computer (data/ is gitignored),
//             so the app can be tested before the SQL has run. Nothing in it leaves the computer.
// The store is chosen once per process: Supabase when its tables answer, else local on a development
// computer, else "missing" on a host (Vercel's disk is read-only), where the API says the field app is
// not set up yet. NIIS_FIELD_STORE=local or =supabase forces a choice.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const BUCKET = 'field-photos';
const LIST_BASE = 'client_id,receipt,officer_id,visit,county,area,ea,home_no,place_name,consent,form_version,finished_at,received_at,photos,status,no_location,lat';
const LIST_REVIEW = LIST_BASE + ',reviewed_by,reviewed_at,review_note,admin_by,admin_at,admin_note,version';
const missingTable = (e) => e && (e.status === 404 || /PGRST205|does not exist|schema cache/i.test(e.message || ''));

// reviewReady: docs/sql/field-review.sql has run (supervisors, the review statuses, version and history)
// keysReady: docs/sql/field-encryption.sql has run (a recovery key per officer and tablet)
// settingsReady: docs/sql/field-settings.sql has run (an administrator can open the app's settings for an officer)
function supabaseStore(sdb, reviewReady, keysReady, settingsReady) {
  const enc = sdb.enc;
  const one = async (q) => (await sdb.sel(q))[0] || null;
  const where = (w = {}) => [
    w.status ? `status=${sdb.inList([].concat(w.status))}` : '',
    w.counties ? `county=${sdb.inList(w.counties.length ? w.counties : ['-'])}` : '',
    w.officer ? `officer_id=eq.${enc(w.officer)}` : '',
  ].filter(Boolean).map((x) => '&' + x).join('');
  return {
    mode: 'supabase',
    reviewReady,
    keysReady,
    settingsReady,
    getOfficer: (id) => one(`field_officers?select=*&id=eq.${enc(id)}`),
    listOfficers: () => sdb.sel('field_officers?select=*&order=id'),
    addOfficer: (o) => sdb.ins('field_officers', [o]),
    updateOfficer: (id, patch) => sdb.upd('field_officers', `id=eq.${enc(id)}`, { ...patch, updated_at: new Date().toISOString() }),
    addDevice: (d) => sdb.ins('field_devices', [d]),
    deviceByHash: (h) => one(`field_devices?select=*&token_hash=eq.${enc(h)}`),
    // the recovery key this officer already has on this tablet, if any
    recoveryFor: async (id, tablet) => (keysReady ? ((await one(`field_devices?select=recovery&officer_id=eq.${enc(id)}&tablet_id=eq.${enc(tablet)}&recovery=not.is.null&limit=1`)) || {}).recovery || null : null),
    touchDevice: (h) => sdb.upd('field_devices', `token_hash=eq.${enc(h)}`, { last_seen: new Date().toISOString() }),
    revokeDevice: (h) => sdb.upd('field_devices', `token_hash=eq.${enc(h)}&revoked_at=is.null`, { revoked_at: new Date().toISOString() }),
    revokeOfficerDevices: (id) => sdb.upd('field_devices', `officer_id=eq.${enc(id)}&revoked_at=is.null`, { revoked_at: new Date().toISOString() }),
    listDevices: () => sdb.sel('field_devices?select=officer_id,label,created_at,last_seen,expires_at,revoked_at&order=created_at.desc&limit=2000'),
    deleteOfficer: (id) => sdb.del('field_officers', `id=eq.${enc(id)}`), // their tablets go with them (on delete cascade)
    deleteOfficerDevices: (id) => sdb.del('field_devices', `officer_id=eq.${enc(id)}`),
    officerVisitCount: async (id) => (await sdb.sel(`field_visits?select=client_id&officer_id=eq.${enc(id)}`)).length,
    async insertVisit(v) {
      try { await sdb.ins('field_visits', [v]); return { duplicate: false }; } catch (e) {
        if (e.status === 409) return { duplicate: true };
        throw e;
      }
    },
    getVisit: (cid) => one(`field_visits?select=*&client_id=eq.${enc(cid)}`),
    listVisits: (limit = 500, w) => sdb.sel(`field_visits?select=${reviewReady ? LIST_REVIEW : LIST_BASE}${where(w)}&order=received_at.desc&limit=${limit}`),
    // a review decision or a corrected visit: patch the row
    updateVisit: (cid, patch) => sdb.upd('field_visits', `client_id=eq.${enc(cid)}`, patch),
    // the visits sent back to an officer, with their answers, for the tablet to load again
    returnedFor: (officerId) => sdb.sel(`field_visits?select=client_id,receipt,visit,version,form_version,started_at,answers,photos,admin_note,review_note,admin_at&status=eq.returned&officer_id=eq.${enc(officerId)}&order=admin_at.asc&limit=50`),
    // the officer's visits a supervisor or an administrator accepted: the tablet files them under Approved
    acceptedFor: (officerId) => sdb.sel(`field_visits?select=client_id,version,reviewed_at,admin_at&status=eq.accepted&officer_id=eq.${enc(officerId)}&order=received_at.desc&limit=1000`),
    listSupervisors: () => (reviewReady ? sdb.sel('field_supervisors?select=*&order=county') : Promise.resolve([])),
    setSupervisor: (county, userId, by) => sdb.ups('field_supervisors', [{ county, user_id: userId, assigned_by: by, assigned_at: new Date().toISOString() }]),
    removeSupervisor: (county) => sdb.del('field_supervisors', `county=eq.${enc(county)}`),
    countiesOf: async (userId) => (reviewReady ? (await sdb.sel(`field_supervisors?select=county&user_id=eq.${Number(userId)}`)).map((r) => r.county) : []),
    async putPhoto(cid, key, buf, replace) {
      if (replace) await sdb.storageDel(BUCKET, `${cid}/${key}.jpg`); // a corrected visit: the officer took this photo again
      try { await sdb.storagePut(BUCKET, `${cid}/${key}.jpg`, buf, 'image/jpeg'); } catch (e) {
        if (!/already exists|Duplicate|409/i.test(e.message)) throw e; // sent before: keep the first copy
      }
    },
    getPhoto: (cid, key) => sdb.storageGet(BUCKET, `${cid}/${key}.jpg`),
    // the officer's profile photo, which an administrator adds in the console: officers/<id>.jpg in the same private bucket
    // Supabase Storage answers a missing object with 400 or 404 ("failed: 400" in supadb's message): there is no photo yet
    async putOfficerPhoto(id, buf) { await sdb.storageDel(BUCKET, `officers/${id}.jpg`).catch(noPhoto); await sdb.storagePut(BUCKET, `officers/${id}.jpg`, buf, 'image/jpeg'); },
    async getOfficerPhoto(id) { try { return await sdb.storageGet(BUCKET, `officers/${id}.jpg`); } catch (e) { return noPhoto(e); } },
    delOfficerPhoto: (id) => sdb.storageDel(BUCKET, `officers/${id}.jpg`).catch(noPhoto),
  };
}

// a storage error that only says the object is not there: null; anything else is a real failure
function noPhoto(e) { if (/failed: 40[04]([^0-9]|$)|not.?found/i.test((e && e.message) || '')) return null; throw e; }

function localStore(root) {
  const dir = path.join(root, 'data', 'field');
  const photoDir = path.join(dir, 'photos');
  fs.mkdirSync(photoDir, { recursive: true });
  const file = (name) => path.join(dir, name + '.json');
  const load = (name) => { try { return JSON.parse(fs.readFileSync(file(name), 'utf8')); } catch { return []; } };
  const save = (name, rows) => { const tmp = file(name) + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(rows, null, 1)); fs.renameSync(tmp, file(name)); };
  const T = { officers: load('officers'), devices: load('devices'), visits: load('visits'), supervisors: load('supervisors') };
  const match = (v, w = {}) => (!w.status || [].concat(w.status).includes(v.status || 'received'))
    && (!w.counties || w.counties.includes(v.county)) && (!w.officer || v.officer_id === w.officer);
  const now = () => new Date().toISOString();
  const safe = (s) => String(s).replace(/[^A-Za-z0-9_#-]/g, '_');
  return {
    mode: 'local',
    reviewReady: true,
    keysReady: true,
    settingsReady: true,
    async getOfficer(id) { return T.officers.find((o) => o.id === id) || null; },
    async listOfficers() { return T.officers.slice().sort((a, b) => a.id.localeCompare(b.id)); },
    async addOfficer(o) {
      if (T.officers.some((x) => x.id === o.id)) { const e = new Error('duplicate officer'); e.status = 409; throw e; }
      T.officers.push({ status: 'active', failed_pins: 0, locked_until: null, created_at: now(), updated_at: now(), ...o }); save('officers', T.officers);
    },
    async updateOfficer(id, patch) { const o = T.officers.find((x) => x.id === id); if (o) { Object.assign(o, patch, { updated_at: now() }); save('officers', T.officers); } },
    async addDevice(d) { T.devices.push({ created_at: now(), last_seen: null, revoked_at: null, ...d }); save('devices', T.devices); },
    async deviceByHash(h) { return T.devices.find((d) => d.token_hash === h) || null; },
    async recoveryFor(id, tablet) { const d = T.devices.find((x) => x.officer_id === id && x.tablet_id === tablet && x.recovery); return d ? d.recovery : null; },
    async touchDevice(h) { const d = T.devices.find((x) => x.token_hash === h); if (d) { d.last_seen = now(); save('devices', T.devices); } },
    async revokeDevice(h) { const d = T.devices.find((x) => x.token_hash === h && !x.revoked_at); if (d) { d.revoked_at = now(); save('devices', T.devices); } },
    async revokeOfficerDevices(id) { T.devices.filter((x) => x.officer_id === id && !x.revoked_at).forEach((d) => { d.revoked_at = now(); }); save('devices', T.devices); },
    async listDevices() { return T.devices.map(({ token_hash, recovery, tablet_id, ...d }) => d); },
    async deleteOfficer(id) { T.officers = T.officers.filter((o) => o.id !== id); T.devices = T.devices.filter((d) => d.officer_id !== id); save('officers', T.officers); save('devices', T.devices); },
    async deleteOfficerDevices(id) { T.devices = T.devices.filter((d) => d.officer_id !== id); save('devices', T.devices); },
    async officerVisitCount(id) { return T.visits.filter((v) => v.officer_id === id).length; },
    async insertVisit(v) {
      if (T.visits.some((x) => x.client_id === v.client_id)) return { duplicate: true };
      T.visits.push({ status: 'received', received_at: now(), ...v }); save('visits', T.visits); return { duplicate: false };
    },
    async getVisit(cid) { return T.visits.find((v) => v.client_id === cid) || null; },
    async listVisits(limit = 500, w) { return T.visits.filter((v) => match(v, w)).sort((a, b) => String(b.received_at).localeCompare(String(a.received_at))).slice(0, limit); },
    async updateVisit(cid, patch) { const v = T.visits.find((x) => x.client_id === cid); if (v) { Object.assign(v, patch); save('visits', T.visits); } },
    async returnedFor(officerId) { return T.visits.filter((v) => v.status === 'returned' && v.officer_id === officerId); },
    async acceptedFor(officerId) { return T.visits.filter((v) => v.status === 'accepted' && v.officer_id === officerId); },
    async listSupervisors() { return T.supervisors.slice().sort((a, b) => a.county.localeCompare(b.county)); },
    async setSupervisor(county, userId, by) {
      T.supervisors = T.supervisors.filter((x) => x.county !== county).concat({ county, user_id: userId, assigned_by: by, assigned_at: now() }); save('supervisors', T.supervisors);
    },
    async removeSupervisor(county) { T.supervisors = T.supervisors.filter((x) => x.county !== county); save('supervisors', T.supervisors); },
    async countiesOf(userId) { return T.supervisors.filter((x) => x.user_id === Number(userId)).map((x) => x.county); },
    async putPhoto(cid, key, buf, replace) {
      const d = path.join(photoDir, safe(cid)); fs.mkdirSync(d, { recursive: true });
      const f = path.join(d, safe(key) + '.jpg'); if (replace || !fs.existsSync(f)) fs.writeFileSync(f, buf);
    },
    async getPhoto(cid, key) { return fs.readFileSync(path.join(photoDir, safe(cid), safe(key) + '.jpg')); },
    async putOfficerPhoto(id, buf) { const d = path.join(photoDir, '_officers'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, safe(id) + '.jpg'), buf); },
    async getOfficerPhoto(id) { try { return fs.readFileSync(path.join(photoDir, '_officers', safe(id) + '.jpg')); } catch { return null; } },
    async delOfficerPhoto(id) { try { fs.unlinkSync(path.join(photoDir, '_officers', safe(id) + '.jpg')); } catch { /* none */ } },
  };
}

// The store is chosen on first use and kept for the life of the process.
module.exports = function createStore({ sdb, root }) {
  let chosen = null;
  // has docs/sql/field-review.sql run? Until it has, the review pages say so and the rest works as before
  const probe = (q) => () => sdb.sel(q).then(() => true, (e) => { if (missingTable(e) || /column/i.test(e.message || '')) return false; throw e; });
  const reviewProbe = probe('field_supervisors?select=county&limit=1');
  // has docs/sql/field-encryption.sql run? Until it has, tablets get no recovery key and the rest works as before
  const keysProbe = probe('field_devices?select=recovery&limit=1');
  // has docs/sql/field-settings.sql run? Until it has, every officer's settings stay locked
  const settingsProbe = probe('field_officers?select=can_settings&limit=1');
  const sb = async () => supabaseStore(sdb, await reviewProbe(), await keysProbe(), await settingsProbe());
  async function choose() {
    const force = process.env.NIIS_FIELD_STORE;
    if (force === 'local') return localStore(root);
    if (force === 'supabase') return sb();
    // RLS keeps the public key out of the field tables, so without the secret key the server cannot use them
    if (sdb.keyKind === 'publishable') {
      if (sdb.remoteFiles) return { mode: 'missing', why: 'key' };
      console.log('[field] no SUPABASE_SECRET_KEY here: the field app uses the test store in data/field/');
      return localStore(root);
    }
    try { await sdb.sel('field_officers?select=id&limit=1'); return await sb(); } catch (e) {
      if (!missingTable(e)) throw e; // the database is unreachable: try again on the next request
      if (sdb.remoteFiles) return { mode: 'missing' };
      console.log('[field] docs/sql/field-app.sql has not run yet: the field app uses the test store in data/field/');
      return localStore(root);
    }
  }
  return async function store() {
    if (!chosen) chosen = choose().catch((e) => { chosen = null; throw e; });
    return chosen;
  };
};
