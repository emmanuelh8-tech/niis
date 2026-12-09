// staff/room.js: the Staff Room, where NIIS Staff and administrators work together (owner, 9 Dec 2026).
// Four tabs: a shared Timeline (posts, shared files and the NIIS work the console records), Messages (the Team
// channel and direct messages between colleagues), Shared files (folders, kept in the private bucket staff-files)
// and People (every staff member and administrator). The tables come from docs/sql/staff-role.sql; until it has
// run nobody holds the staff_room permission, so none of this is reachable.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

module.exports = function createStaffRoom({ sdb, send, redirect, parseForm, readBody, readBodyBuffer, parseMultipart, hasPerm, ROOT }) {
  const V = require('./views');
  const FOLDERS = ['General', 'Field', 'Data', 'Reports', 'Meetings', 'Administration'];
  const MAX = 4 * 1024 * 1024;   // a hosted function refuses bodies over 4.5 MB
  const LOCAL_DIR = path.join(ROOT, 'data', 'staff-files');   // on a development machine; hosted, the staff-files bucket
  // what may be shared: the kind from the extension, checked against the file's first bytes
  const TYPES = {
    pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv',
    ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', txt: 'text/plain',
  };
  function kindOf(name, buf) {
    const ext = ((/\.([a-z0-9]+)$/i.exec(String(name || '')) || [])[1] || '').toLowerCase();
    if (!TYPES[ext] || !buf || !buf.length) return null;
    const head = buf.slice(0, 12);
    const is = (bytes) => bytes.every((b, i) => head[i] === b);
    const ok = {
      pdf: () => head.slice(0, 5).toString('latin1') === '%PDF-',
      doc: () => is([0xD0, 0xCF, 0x11, 0xE0]), xls: () => is([0xD0, 0xCF, 0x11, 0xE0]), ppt: () => is([0xD0, 0xCF, 0x11, 0xE0]),
      docx: () => is([0x50, 0x4B, 0x03, 0x04]), xlsx: () => is([0x50, 0x4B, 0x03, 0x04]), pptx: () => is([0x50, 0x4B, 0x03, 0x04]),
      jpg: () => is([0xFF, 0xD8, 0xFF]), jpeg: () => is([0xFF, 0xD8, 0xFF]), png: () => is([0x89, 0x50, 0x4E, 0x47]),
      webp: () => head.slice(0, 4).toString('latin1') === 'RIFF' && head.slice(8, 12).toString('latin1') === 'WEBP',
      csv: () => !buf.includes(0), txt: () => !buf.includes(0),
    }[ext];
    return ok && ok() ? ext : null;
  }
  const cleanName = (n) => String(n || 'file').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim().slice(-120) || 'file';
  const objName = (n) => cleanName(n).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+/, '').slice(-80) || 'file';
  const back = (res, to, msg) => redirect(res, to + (msg ? (to.includes('?') ? '&' : '?') + 'notice=' + encodeURIComponent(msg) : ''));
  const nowIso = () => new Date().toISOString();
  const isAdmin = (u) => hasPerm(u, 'manage_users');

  // ---------------------------------------------------------------- files
  async function saveFile(user, file, folder, note) {
    const ext = kindOf(file.filename, file.data);
    if (!ext) throw new UserError('That kind of file cannot be shared here. Use PDF, Word, Excel, CSV, PowerPoint, a picture (JPG, PNG, WebP) or plain text.');
    if (file.data.length > MAX) throw new UserError('That file is larger than 4 MB.');
    const name = cleanName(file.filename);
    const objectPath = `${new Date().getUTCFullYear()}/${crypto.randomBytes(6).toString('hex')}-${objName(name)}`;
    if (sdb.remoteFiles) await sdb.storagePut('staff-files', objectPath, file.data, TYPES[ext]);
    else { fs.mkdirSync(LOCAL_DIR, { recursive: true }); fs.writeFileSync(path.join(LOCAL_DIR, objectPath.replace('/', '__')), file.data); }
    const [row] = await sdb.ins('staff_files', [{ user_id: user.id, folder: FOLDERS.includes(folder) ? folder : 'General', name, path: objectPath,
      mime: TYPES[ext], size: file.data.length, note: String(note || '').trim().slice(0, 300) || null }], true);
    return row;
  }
  const readFile = (row) => (sdb.remoteFiles ? sdb.storageGet('staff-files', row.path)
    : Promise.resolve(fs.readFileSync(path.join(LOCAL_DIR, String(row.path).replace('/', '__')))));
  async function dropFile(row) {
    await sdb.upd('staff_files', `id=eq.${Number(row.id)}`, { deleted: true });
    try { if (sdb.remoteFiles) await sdb.storageDel('staff-files', row.path); else fs.unlinkSync(path.join(LOCAL_DIR, String(row.path).replace('/', '__'))); } catch { /* the record is gone; the bytes may already be */ }
  }
  class UserError extends Error {}
  // a multipart form: its text fields and its one file (if any)
  async function readForm(req) {
    const ct = String(req.headers['content-type'] || '');
    if (!ct.startsWith('multipart/form-data')) return { f: parseForm(await readBody(req)), file: null };
    if ((+req.headers['content-length'] || 0) > MAX + 256 * 1024) { req.resume(); throw new UserError('That file is larger than 4 MB.'); }
    let parts;
    try { parts = parseMultipart(await readBodyBuffer(req, MAX + 256 * 1024), ct) || []; } catch { throw new UserError('That file is larger than 4 MB.'); }
    const f = {}; let file = null;
    for (const q of parts) { if (q.filename == null) f[q.name] = q.data.toString('utf8'); else if (q.data && q.data.length && !file) file = q; }
    return { f, file };
  }

  // ---------------------------------------------------------------- people
  async function people() {
    const users = await sdb.sel('users?select=id,name,email,organization,role,status&role=in.(staff,admin)&status=eq.active&order=name');
    let sups = [];
    try { sups = await sdb.sel('field_supervisors?select=county,user_id'); } catch { sups = []; }
    const counties = {};
    sups.forEach((s) => { (counties[s.user_id] = counties[s.user_id] || []).push(s.county); });
    return users.map((u) => ({ ...u, counties: (counties[u.id] || []).sort() }));
  }

  // ---------------------------------------------------------------- the timeline: posts, files and the console's work
  // the console's audit entries that are team news (settings, keys and personnel changes are left out)
  const WORK = ['intake.file', 'intake.paste', 'intake.url', 'intake.open_data', 'intake.form', 'intake.api', 'intake.portal', 'intake.commit',
    'batch.signoff', 'process.run', 'review.approve', 'review.reject', 'release', 'report.generate', 'report.upload', 'report.publish',
    'field.visit_accept', 'field.visit_return', 'field.visit_flag', 'field.officer_add', 'field.supervisor_set', 'denominators.load'];
  // show: all (posts, files shared on their own, the console's work), posts, files (every shared file) or work
  async function timeline(show, before) {
    const lt = before ? `&created_at=lt.${sdb.enc(before)}` : '';
    const [posts, files, work] = await Promise.all([
      show === 'all' || show === 'posts' ? sdb.sel(`staff_posts?select=*&deleted=eq.false${lt}&order=created_at.desc&limit=60`) : [],
      show === 'all' || show === 'files' ? sdb.sel(`staff_files?select=*&deleted=eq.false${lt}&order=created_at.desc&limit=60`) : [],
      show === 'all' || show === 'work' ? sdb.sel(`niis_audit?select=id,user_id,user_name,action,target,detail,created_at&action=in.(${WORK.map(sdb.enc).join(',')})${lt}&order=created_at.desc&limit=60`) : [],
    ]);
    const fileById = new Map(files.map((x) => [x.id, x]));
    const missing = [...new Set(posts.map((x) => x.file_id).filter((id) => id && !fileById.has(id)))];
    if (missing.length) (await sdb.sel(`staff_files?select=*&id=in.(${missing.join(',')})`)).forEach((x) => fileById.set(x.id, x));
    const attached = new Set(posts.map((x) => x.file_id).filter(Boolean));
    const items = [
      ...posts.map((x) => ({ kind: 'post', at: x.created_at, row: x, file: x.file_id ? fileById.get(x.file_id) || null : null })),
      ...files.filter((x) => show === 'files' || !attached.has(x.id)).map((x) => ({ kind: 'file', at: x.created_at, row: x })),
      ...work.map((x) => ({ kind: 'work', at: x.created_at, row: x })),
    ];
    items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return items.slice(0, 80);
  }

  // ---------------------------------------------------------------- counts for the sidebar and the bell (kept 15 s per person)
  const countCache = new Map();
  async function badges(user) {
    const hit = countCache.get(user.id);
    if (hit && Date.now() - hit.t < 15000) return hit.v;
    const [r] = await sdb.sel(`staff_reads?select=*&user_id=eq.${Number(user.id)}`);
    const since = sdb.enc((r && r.timeline_at) || '1970-01-01T00:00:00Z'), teamSince = sdb.enc((r && r.team_at) || '1970-01-01T00:00:00Z');
    const [posts, files, team, direct] = await Promise.all([
      sdb.sel(`staff_posts?select=id&deleted=eq.false&created_at=gt.${since}&user_id=neq.${Number(user.id)}&limit=100`),
      sdb.sel(`staff_files?select=id&deleted=eq.false&created_at=gt.${since}&user_id=neq.${Number(user.id)}&limit=100`),
      sdb.sel(`staff_messages?select=id&recipient_id=is.null&created_at=gt.${teamSince}&sender_id=neq.${Number(user.id)}&limit=100`),
      sdb.sel(`staff_messages?select=id&recipient_id=eq.${Number(user.id)}&read_at=is.null&limit=100`),
    ]);
    const v = { staffNew: posts.length + files.length, staffUnread: team.length + direct.length };
    countCache.set(user.id, { t: Date.now(), v });
    return v;
  }
  const seen = async (user, patch) => { countCache.delete(user.id); await sdb.ups('staff_reads', [{ user_id: user.id, ...patch }]); };

  // ---------------------------------------------------------------- routes
  async function handle(req, res, ctx, p, url) {
    const user = ctx.user;
    const notice = url.searchParams.get('notice') || '';
    const isPost = req.method === 'POST';
    try {
      // ----- Timeline
      if (p === '/staff' && !isPost) {
        const show = ['all', 'posts', 'files', 'work'].includes(url.searchParams.get('show')) ? url.searchParams.get('show') : 'all';
        const before = /^\d{4}-\d\d-\d\dT[\d:.]+(Z|[+-]\d\d:?\d\d)?$/.test(url.searchParams.get('before') || '') ? url.searchParams.get('before') : '';
        const [items, team] = await Promise.all([timeline(show, before), people()]);
        const lastSeen = ((await sdb.sel(`staff_reads?select=timeline_at&user_id=eq.${Number(user.id)}`))[0] || {}).timeline_at || null;
        if (!before) { await seen(user, { timeline_at: nowIso() }); ctx.staffNew = 0; }
        return send(res, 200, V.timeline(ctx, { items, team, show, before, lastSeen, folders: FOLDERS, notice })), true;
      }
      if (p === '/staff/post' && isPost) {
        const { f, file } = await readForm(req);
        const body = String(f.body || '').trim().slice(0, 2000);
        if (!body) return back(res, '/staff', 'Write something to post.'), true;
        const shared = file ? await saveFile(user, file, f.folder, '') : null;
        await sdb.ins('staff_posts', [{ user_id: user.id, body, file_id: shared ? shared.id : null }]);
        countCache.clear();
        return back(res, '/staff', shared ? 'Posted, with the file in Shared files.' : 'Posted.'), true;
      }
      const pd = /^\/staff\/post\/(\d+)\/delete$/.exec(p);
      if (pd && isPost) {
        const [row] = await sdb.sel(`staff_posts?select=id,user_id&id=eq.${Number(pd[1])}`);
        if (!row) return back(res, '/staff', 'That post is not there any more.'), true;
        if (row.user_id !== user.id && !isAdmin(user)) return back(res, '/staff', 'Only the writer or an administrator removes a post.'), true;
        await sdb.upd('staff_posts', `id=eq.${row.id}`, { deleted: true });
        return back(res, '/staff', 'Post removed.'), true;
      }

      // ----- Messages: the Team channel, or a direct conversation (?with=<user id>)
      if (p === '/staff/messages' && !isPost) {
        const team = await people();
        const other = team.find((u) => u.id === Number(url.searchParams.get('with')) && u.id !== user.id) || null;
        const me = Number(user.id);
        const [direct, thread] = await Promise.all([
          sdb.sel(`staff_messages?select=id,sender_id,recipient_id,created_at,read_at&recipient_id=not.is.null&or=(sender_id.eq.${me},recipient_id.eq.${me})&order=created_at.desc&limit=600`),
          other
            ? sdb.sel(`staff_messages?select=*&or=(and(sender_id.eq.${me},recipient_id.eq.${other.id}),and(sender_id.eq.${other.id},recipient_id.eq.${me}))&order=created_at.desc&limit=200`)
            : sdb.sel('staff_messages?select=*&recipient_id=is.null&order=created_at.desc&limit=200'),
        ]);
        // per colleague: unread from them and the last message either way
        const convo = {};
        direct.forEach((m) => {
          const who = m.sender_id === me ? m.recipient_id : m.sender_id;
          const c = convo[who] = convo[who] || { unread: 0, last: null };
          if (!c.last) c.last = m.created_at;
          if (m.recipient_id === me && !m.read_at) c.unread += 1;
        });
        const [reads] = await sdb.sel(`staff_reads?select=team_at&user_id=eq.${me}`);
        const teamSince = (reads && reads.team_at) || '';
        const teamUnread = other ? (await sdb.sel(`staff_messages?select=id&recipient_id=is.null&sender_id=neq.${me}${teamSince ? '&created_at=gt.' + sdb.enc(teamSince) : ''}&limit=100`)).length : 0;
        const fileIds = [...new Set(thread.map((m) => m.file_id).filter(Boolean))];
        const files = fileIds.length ? await sdb.sel(`staff_files?select=id,name,size,mime,deleted&id=in.(${fileIds.join(',')})`) : [];
        if (other) {
          if (convo[other.id] && convo[other.id].unread) await sdb.upd('staff_messages', `recipient_id=eq.${me}&sender_id=eq.${other.id}&read_at=is.null`, { read_at: nowIso() });
          countCache.delete(user.id);
          if (convo[other.id]) convo[other.id].unread = 0;
        } else await seen(user, { team_at: nowIso() });
        Object.assign(ctx, await badges(user));   // the counts as they are now that this conversation is read
        return send(res, 200, V.messages(ctx, { team, other, thread: thread.reverse(), convo, teamUnread, files: new Map(files.map((x) => [x.id, x])), folders: FOLDERS, notice })), true;
      }
      if (p === '/staff/messages' && isPost) {
        const { f, file } = await readForm(req);
        const team = await people();
        const to = f.to ? team.find((u) => u.id === Number(f.to) && u.id !== user.id) : null;
        const ret = to ? `/staff/messages?with=${to.id}` : '/staff/messages';
        if (f.to && !to) return back(res, '/staff/messages', 'That colleague is not on the staff list.'), true;
        const body = String(f.body || '').trim().slice(0, 2000);
        if (!body) return back(res, ret, 'Write a message first.'), true;
        const shared = file ? await saveFile(user, file, f.folder, '') : null;
        await sdb.ins('staff_messages', [{ sender_id: user.id, recipient_id: to ? to.id : null, body, file_id: shared ? shared.id : null }]);
        countCache.clear();
        return redirect(res, ret + '#end'), true;
      }

      // ----- Shared files
      if (p === '/staff/files' && !isPost) {
        const folder = FOLDERS.includes(url.searchParams.get('folder')) ? url.searchParams.get('folder') : '';
        const [all, team] = await Promise.all([sdb.sel('staff_files?select=*&deleted=eq.false&order=created_at.desc&limit=1000'), people()]);
        return send(res, 200, V.files(ctx, { all, folder, team, folders: FOLDERS, notice })), true;
      }
      if (p === '/staff/files/upload' && isPost) {
        const { f, file } = await readForm(req);
        const to = FOLDERS.includes(f.folder) ? `/staff/files?folder=${encodeURIComponent(f.folder)}` : '/staff/files';
        if (!file) return back(res, to, 'Choose a file to share.'), true;
        const row = await saveFile(user, file, f.folder, f.note);
        countCache.clear();
        return back(res, `/staff/files?folder=${encodeURIComponent(row.folder)}`, `${row.name} is shared in ${row.folder}.`), true;
      }
      const fm = /^\/staff\/files\/(\d+)(\/delete)?$/.exec(p);
      if (fm) {
        const [row] = await sdb.sel(`staff_files?select=*&id=eq.${Number(fm[1])}&deleted=eq.false`);
        if (!row) return isPost ? (back(res, '/staff/files', 'That file is not there any more.'), true) : (send(res, 404, 'Not found'), true);
        if (fm[2] && isPost) {
          if (row.user_id !== user.id && !isAdmin(user)) return back(res, '/staff/files', 'Only the person who shared it or an administrator removes a file.'), true;
          await dropFile(row);
          return back(res, '/staff/files', `${row.name} removed.`), true;
        }
        if (!fm[2] && !isPost) {
          const buf = await readFile(row);
          const inline = /^(application\/pdf|image\/(jpeg|png|webp))$/.test(row.mime) && url.searchParams.get('view') === '1';
          res.writeHead(200, { 'Content-Type': row.mime, 'Content-Length': buf.length, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store',
            'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${objName(row.name)}"; filename*=UTF-8''${encodeURIComponent(row.name)}` });
          res.end(buf);
          return true;
        }
      }

      // ----- People
      if (p === '/staff/people' && !isPost) {
        return send(res, 200, V.people(ctx, { team: await people(), notice })), true;
      }
      return false;
    } catch (e) {
      if (e instanceof UserError) {
        const to = p.startsWith('/staff/files') ? '/staff/files' : p.startsWith('/staff/messages') ? '/staff/messages' : '/staff';
        return back(res, to, e.message), true;
      }
      if (/staff_(posts|files|messages|reads)/.test(String(e.message)) && /(does not exist|42P01|PGRST20)/.test(String(e.message))) {
        return send(res, 200, V.notReady(ctx)), true;
      }
      throw e;
    }
  }

  return { handle, badges };
};
