// field/store.js: where the NIIS Field app keeps its officers, tablets, visits and photos.
//
// Two stores with the same methods:
//   supabase  the tables and the private bucket from docs/sql/field-app.sql (the owner runs it once)
//   local     JSON files and photos under data/field/ on a development computer (data/ is gitignored),
//             so the app can be tested before the SQL has run. Nothing in it leaves the computer.
// The store is chosen once per process: Supabase when its tables answer, else local on a development
// computer, else "missing" on a host (Vercel's disk is read-only), where the API says the field app is
// not set up yet. NIIS_FIELD_STORE=local or =supabase forces a choice.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const BUCKET = 'field-photos';
const missingTable = (e) => e && (e.status === 404 || /PGRST205|does not exist|schema cache/i.test(e.message || ''));

function supabaseStore(sdb) {
  const enc = sdb.enc;
  const one = async (q) => (await sdb.sel(q))[0] || null;
  return {
    mode: 'supabase',
    getOfficer: (id) => one(`field_officers?select=*&id=eq.${enc(id)}`),
    listOfficers: () => sdb.sel('field_officers?select=*&order=id'),
    addOfficer: (o) => sdb.ins('field_officers', [o]),
    updateOfficer: (id, patch) => sdb.upd('field_officers', `id=eq.${enc(id)}`, { ...patch, updated_at: new Date().toISOString() }),
    addDevice: (d) => sdb.ins('field_devices', [d]),
    deviceByHash: (h) => one(`field_devices?select=*&token_hash=eq.${enc(h)}`),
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
    listVisits: (limit = 500) => sdb.sel(`field_visits?select=client_id,receipt,officer_id,visit,county,area,ea,home_no,place_name,consent,form_version,finished_at,received_at,photos,status,no_location,lat&order=received_at.desc&limit=${limit}`),
    async putPhoto(cid, key, buf) {
      try { await sdb.storagePut(BUCKET, `${cid}/${key}.jpg`, buf, 'image/jpeg'); } catch (e) {
        if (!/already exists|Duplicate|409/i.test(e.message)) throw e; // sent before: keep the first copy
      }
    },
    getPhoto: (cid, key) => sdb.storageGet(BUCKET, `${cid}/${key}.jpg`),
  };
}

function localStore(root) {
  const dir = path.join(root, 'data', 'field');
  const photoDir = path.join(dir, 'photos');
  fs.mkdirSync(photoDir, { recursive: true });
  const file = (name) => path.join(dir, name + '.json');
  const load = (name) => { try { return JSON.parse(fs.readFileSync(file(name), 'utf8')); } catch { return []; } };
  const save = (name, rows) => { const tmp = file(name) + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(rows, null, 1)); fs.renameSync(tmp, file(name)); };
  const T = { officers: load('officers'), devices: load('devices'), visits: load('visits') };
  const now = () => new Date().toISOString();
  const safe = (s) => String(s).replace(/[^A-Za-z0-9_#-]/g, '_');
  return {
    mode: 'local',
    async getOfficer(id) { return T.officers.find((o) => o.id === id) || null; },
    async listOfficers() { return T.officers.slice().sort((a, b) => a.id.localeCompare(b.id)); },
    async addOfficer(o) {
      if (T.officers.some((x) => x.id === o.id)) { const e = new Error('duplicate officer'); e.status = 409; throw e; }
      T.officers.push({ status: 'active', failed_pins: 0, locked_until: null, created_at: now(), updated_at: now(), ...o }); save('officers', T.officers);
    },
    async updateOfficer(id, patch) { const o = T.officers.find((x) => x.id === id); if (o) { Object.assign(o, patch, { updated_at: now() }); save('officers', T.officers); } },
    async addDevice(d) { T.devices.push({ created_at: now(), last_seen: null, revoked_at: null, ...d }); save('devices', T.devices); },
    async deviceByHash(h) { return T.devices.find((d) => d.token_hash === h) || null; },
    async touchDevice(h) { const d = T.devices.find((x) => x.token_hash === h); if (d) { d.last_seen = now(); save('devices', T.devices); } },
    async revokeDevice(h) { const d = T.devices.find((x) => x.token_hash === h && !x.revoked_at); if (d) { d.revoked_at = now(); save('devices', T.devices); } },
    async revokeOfficerDevices(id) { T.devices.filter((x) => x.officer_id === id && !x.revoked_at).forEach((d) => { d.revoked_at = now(); }); save('devices', T.devices); },
    async listDevices() { return T.devices.map(({ token_hash, ...d }) => d); },
    async deleteOfficer(id) { T.officers = T.officers.filter((o) => o.id !== id); T.devices = T.devices.filter((d) => d.officer_id !== id); save('officers', T.officers); save('devices', T.devices); },
    async deleteOfficerDevices(id) { T.devices = T.devices.filter((d) => d.officer_id !== id); save('devices', T.devices); },
    async officerVisitCount(id) { return T.visits.filter((v) => v.officer_id === id).length; },
    async insertVisit(v) {
      if (T.visits.some((x) => x.client_id === v.client_id)) return { duplicate: true };
      T.visits.push({ status: 'received', received_at: now(), ...v }); save('visits', T.visits); return { duplicate: false };
    },
    async getVisit(cid) { return T.visits.find((v) => v.client_id === cid) || null; },
    async listVisits(limit = 500) { return T.visits.slice().sort((a, b) => String(b.received_at).localeCompare(String(a.received_at))).slice(0, limit); },
    async putPhoto(cid, key, buf) {
      const d = path.join(photoDir, safe(cid)); fs.mkdirSync(d, { recursive: true });
      const f = path.join(d, safe(key) + '.jpg'); if (!fs.existsSync(f)) fs.writeFileSync(f, buf);
    },
    async getPhoto(cid, key) { return fs.readFileSync(path.join(photoDir, safe(cid), safe(key) + '.jpg')); },
  };
}

// The store is chosen on first use and kept for the life of the process.
module.exports = function createStore({ sdb, root }) {
  let chosen = null;
  async function choose() {
    const force = process.env.NIIS_FIELD_STORE;
    if (force === 'local') return localStore(root);
    if (force === 'supabase') return supabaseStore(sdb);
    // RLS keeps the public key out of the field tables, so without the secret key the server cannot use them
    if (sdb.keyKind === 'publishable') {
      if (sdb.remoteFiles) return { mode: 'missing', why: 'key' };
      console.log('[field] no SUPABASE_SECRET_KEY here: the field app uses the test store in data/field/');
      return localStore(root);
    }
    try { await sdb.sel('field_officers?select=id&limit=1'); return supabaseStore(sdb); } catch (e) {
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
