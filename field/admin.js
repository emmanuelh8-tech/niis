// field/admin.js: the console pages for the NIIS Field app, under /admin/field (administrators only).
//   /admin/field                    the Field Vault: every visit the tablets have sent, newest first
//   /admin/field/visits/<id>        one visit: where, who, every answer and photo
//   /admin/field/officers           the field officers: add one, suspend, sign out of every tablet, open their app settings
//   /admin/field/officers/<id>/edit change the number, name, county, PIN or profile photo, or delete an officer with no visits
//   /admin/field/supervisors        one website account per county reviews that county's visits
//   /field-review                   the county supervisor's own pages: accept a visit, or flag it with a note
// The administrator types each PIN; it is kept only as a scrypt hash.
//
// The review (docs/sql/field-review.sql): a visit arrives "received" and waits for its county supervisor.
// Accept sends it to NIIS ("accepted", in the administrator's console). Flag, with a note, sends a review
// notice to the administrator, who sends it back to the officer's tablet ("returned") or accepts it. A
// corrected visit comes back "received", one version higher. Every decision is kept in the visit's history.
'use strict';
const { FORM, COUNTIES } = require('./meta');

const QBY = {}; FORM.questions.forEach((q) => { QBY[q.id] = q; });
const VIS = {}; FORM.visits.forEach((v) => { VIS[v.id] = v; });
const GEO = require('./geo');
// The warnings the tablet shows the officer (the "warn" checks in fieldform/data.js and the location check),
// worked out again from the visit as sent, and any answer outside the form's hard limits. Each is [where, message].
function checksOf(v) {
  const a = v.answers || {}, out = [];
  if (v.lat != null && v.lon != null) {
    const g = GEO.check(v.county, { lat: v.lat, lon: v.lon });
    if (g) out.push(['Location', g]);
    if (v.accuracy_m > 100) out.push(['Location', `The GPS reading was only accurate to ${Math.round(v.accuracy_m)} m.`]);
  }
  for (const [k, val] of Object.entries(a)) {
    const [id, pn] = k.split('#'), q = QBY[id];
    if (!q || (q.v !== 'sig' && q.v !== v.visit)) continue;
    let msg = '';
    try {
      if (q.type === 'count' && typeof val === 'number') {
        const m = q.max ? q.max(a) : null;
        if ((m != null && val > m) || val < (q.min || 0) || (q.hi && val > q.hi)) msg = 'Outside the form’s limits. ' + (q.limit || 'Type a number of zero or more.');
      }
      if (!msg && q.warn) msg = q.warn(a, val, pn == null ? null : Number(pn)) || '';
    } catch { msg = ''; }
    if (msg) out.push([pn == null ? id : `${id} · person ${Number(pn) + 1}`, msg]);
  }
  return out;
}
const OFFICER_ID = /^[A-Z0-9-]{2,20}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// a PIN anyone would guess first: one digit four times, or a run such as 1234 or 9876
const weakPin = (p) => /^(\d)\1{3}$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p);
const STATUS = {
  received: ['info', 'Waiting for supervisor'], accepted: ['ok', 'Accepted for NIIS'],
  flagged: ['warn', 'Flagged: needs the administrator'], returned: ['mute', 'Sent back to the officer'],
};
const pinField = (name, label, required) => `<label>${label}<input name="${name}" type="password" inputmode="numeric" pattern="[0-9]{4}" minlength="4" maxlength="4" autocomplete="new-password"${required ? ' required' : ' placeholder="Leave empty"'}></label>`;

// users: { byEmail(email), byIds(ids), create({ email, name, password }) } for supervisor accounts (server.js)
// The officer's profile photo: an administrator uploads it on the officer's edit page; it is cut to a square and
// kept in the private photo bucket. The app shows it on its home screen.
const PHOTO_MAX = 8 * 1024 * 1024;
let sharpLib;
const sharp = () => { if (sharpLib === undefined) { try { sharpLib = require('sharp'); } catch { sharpLib = null; } } return sharpLib; };
async function squarePhoto(buf) {
  const sh = sharp();
  if (sh) return sh(buf, { limitInputPixels: 80e6 }).rotate().resize(360, 360, { fit: 'cover', position: 'attention' }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf.length <= 2e6) return buf; // no image library on this server: a JPEG as it is
  throw new Error('unreadable');
}
const AV_CSS = '.ft-av{flex:none;display:inline-grid;place-items:center;overflow:hidden;border-radius:50%;background:#E8EEF8;color:#0B2C63;font-weight:800;line-height:1}.ft-av img{width:100%;height:100%;object-fit:cover;display:block}.ft-who{display:inline-flex;align-items:center;gap:10px}';
const initialsOf = (name) => String(name || '').trim().split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?';

module.exports = function createFieldAdmin({ store, K, P, send, redirect, parseForm, readBody, readBodyBuffer, parseMultipart, hashPassword, audit, users }) {
  const { esc, fmt, fmtTs } = K;
  const { shell, head, tabs, empty, pill, kv, kpis, noticeHtml } = P;
  const countyOpts = (sel) => `<option value="">Choose a county</option>${COUNTIES.map((c) => `<option${c === sel ? ' selected' : ''}>${esc(c)}</option>`).join('')}`;
  const avatar = (o, src, size = 36) => `<span class="ft-av" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px">${src ? `<img src="${src}" alt="" loading="lazy">` : esc(initialsOf(o.name))}</span>`;
  const back = (res, to, notice) => redirect(res, to + (notice ? (to.includes('?') ? '&' : '?') + 'notice=' + encodeURIComponent(notice) : ''));
  // the test store is also used when NIIS_FIELD_STORE=local or the field tables are missing, so the note does not name a cause
  const localNote = (S, ctx) => (S.mode === 'local'
    ? `<div class="cx-demo" role="note"><b>Test store on this computer.</b> ${K.brief(ctx, 'Officers and visits are kept in data/field/ and never leave this computer. The live site uses the database.', 'Officers and visits stay in data/field/; the live site uses the database.')}</div>`
    : '');
  const sectionTabs = (on, n) => tabs([['visits', '/admin/field', 'Visits received', n.visits], ['officers', '/admin/field/officers', 'Field officers', n.officers],
    ['supervisors', '/admin/field/supervisors', 'Supervisors', n.supervisors]], on);
  const statusPill = (v) => { const [c, t] = STATUS[v.status] || STATUS.received; return pill(c, t); };
  const reviewNote = (S) => (S.reviewReady ? '' : '<div class="cx-demo" role="note"><b>The review is not set up yet.</b> Run <b>docs/sql/field-review.sql</b> once in Supabase, then redeploy: county supervisors, accepting and flagging visits, and sending them back all need it.</div>');
  // a decision on a visit, kept in its history: who, when, what, the note
  const decide = (S, v, patch, entry) => { badgeCache.clear(); return S.updateVisit(v.client_id, { ...patch, history: [...(v.history || []), { at: new Date().toISOString(), ...entry }] }); };
  const placeName = (v) => (VIS[v] ? VIS[v].name : v);

  function notSetUp(ctx, res, S) {
    return send(res, 200, shell(ctx, { title: 'Field Teams', active: 'field', body: `
      ${head({ kicker: 'NIIS System · Field Teams', title: 'The field app is not set up yet' })}
      ${S && S.why === 'key' ? empty('This server reaches Supabase with the publishable key, and the field tables let only the secret key in. Set <b>SUPABASE_SECRET_KEY</b> in the server environment, then redeploy.') : empty('Run <b>docs/sql/field-app.sql</b> once in the Supabase SQL editor. It adds the tables for field officers, their tablets and the visits they send, and a private bucket for photos. Then redeploy, and this page lets you add the first officers.')}` }));
  }

  // ---------------------------------------------------------------- visits
  function visitsPage(ctx, S, { visits, officers, supervisors, place, status, notice }) {
    const today = new Date().toISOString().slice(0, 10);
    const inStatus = status ? visits.filter((v) => (v.status || 'received') === status) : visits;
    const shown = place ? inStatus.filter((v) => v.visit === place) : inStatus;
    const byPlace = {}; inStatus.forEach((v) => { byPlace[v.visit] = (byPlace[v.visit] || 0) + 1; });
    const byStatus = {}; visits.forEach((v) => { const k = v.status || 'received'; byStatus[k] = (byStatus[k] || 0) + 1; });
    const qs = (st, pl) => '/admin/field' + ((st || pl) ? '?' + [st && 'status=' + st, pl && 'place=' + pl].filter(Boolean).join('&') : '');
    const names = {}; officers.forEach((o) => { names[o.id] = o.name; });
    const rows = shown.map((v) => `<tr>
      <td><a href="/admin/field/visits/${esc(v.client_id)}"><b class="mono" style="white-space:nowrap">${esc(v.receipt)}</b></a></td>
      <td>${esc(placeName(v.visit))}${v.visit === 'home' && v.home_no ? ` <span class="muted">no. ${esc(v.home_no)}</span>` : v.place_name ? `<br><span class="muted">${esc(v.place_name)}</span>` : ''}</td>
      <td>${esc(v.county || '')}${v.area ? `<br><span class="muted">${esc(v.area === 'rural' ? 'Rural' : 'Urban')} · EA ${esc(v.ea || '–')}</span>` : ''}</td>
      <td>${esc(names[v.officer_id] || v.officer_id)}<br><span class="muted mono">${esc(v.officer_id)}</span></td>
      <td class="muted">${esc(fmtTs(v.finished_at))}</td>
      <td class="muted">${esc(fmtTs(v.received_at))}</td>
      <td>${statusPill(v)}${v.version > 1 ? ` <span class="muted">v${esc(v.version)}</span>` : ''}${v.consent === false ? '<br><span class="muted gl-keep">Did not agree</span>' : v.lat == null && v.no_location ? '<br><span class="muted gl-keep">No location</span>' : ''}</td>
    </tr>`).join('');
    return shell(ctx, { title: 'Field Teams', active: 'field', body: `
      ${head({ kicker: 'NIIS System · Field Teams', title: 'Visits received', lede: K.brief(ctx, 'The Field Vault: every visit the tablets have sent, with names and locations. Nothing here is published. The supervisor of each county accepts or flags its visits: accepted visits go to NIIS, and a flagged visit comes to you, to send back to the officer or to accept.', 'Every visit the tablets have sent. Supervisors accept or flag them; nothing here is published.') })}
      ${noticeHtml(notice)}${localNote(S, ctx)}${reviewNote(S)}
      ${byStatus.flagged ? `<div class="alert alert-error" role="status"><b>${fmt(byStatus.flagged)} visit${byStatus.flagged === 1 ? '' : 's'} flagged by a supervisor.</b> Open ${byStatus.flagged === 1 ? 'it' : 'each one'}, then send it back to the officer or accept it. <a href="${qs('flagged')}">Show the flagged visits</a></div>` : ''}
      ${kpis([
        { label: 'Visits received', value: fmt(visits.length), href: qs(''), on: !status, note: `${fmt(visits.filter((v) => String(v.received_at).slice(0, 10) === today).length)} today` },
        { label: 'Waiting for supervisor', value: fmt(byStatus.received || 0), href: qs('received'), on: status === 'received' },
        { label: 'Needs your review', value: fmt(byStatus.flagged || 0), href: qs('flagged'), on: status === 'flagged' },
        { label: 'Accepted for NIIS', value: fmt(byStatus.accepted || 0), href: qs('accepted'), on: status === 'accepted' },
      ])}
      ${sectionTabs('visits', { visits: visits.length, officers: officers.length, supervisors: supervisors.length })}
      ${tabs([['', qs('', place), 'All', visits.length], ...Object.entries(STATUS).map(([k, [, t]]) => [k, qs(k, place), k === 'flagged' ? 'Needs your review' : t, byStatus[k] || 0])], status)}
      ${tabs([['', qs(status, ''), 'All places', inStatus.length], ...FORM.visits.map((v) => [v.id, qs(status, v.id), v.name, byPlace[v.id] || 0])], place)}
      ${shown.length ? `<table class="data-table cx-table"><thead><tr><th>Receipt</th><th>Place</th><th>County</th><th>Officer</th><th>Finished</th><th>Received</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>`
        : empty(visits.length ? 'No visits here.' : 'No visits yet. They appear here as soon as a tablet with signal sends them.')}` });
  }

  function answerText(q, v) {
    if (v == null) return '';
    if (q.type === 'choice') return q.opts[v] != null ? q.opts[v] : String(v);
    if (q.type === 'multi') return Array.isArray(v) ? v.map((i) => q.opts[i]).join('; ') : '';
    if (q.type === 'number') return v.na ? (q.na || 'Not given') : `${q.cur ? v.cur + ' ' : ''}${v.v}${q.unit ? ' ' + q.unit : ''}`;
    if (q.type === 'numbers') return Array.isArray(v) ? q.fields.map((f, i) => `${f[0]} ${v[i]} ${f[1]}`).join(' · ') : '';
    return String(v);
  }

  // the visit itself, as the tablet sent it: shared by the administrator's and the supervisor's pages
  // the checks, for the supervisor and the administrator: the observation only, without the advice to the officer
  function checksPanel(v) {
    const list = checksOf(v), first = (m) => m.split(/(?<=[.!?])\s+/)[0];
    return `<section class="panel"><h3>Checks</h3>${list.length
      ? `<p class="muted" style="margin:0 0 6px">The tablet shows the officer these warnings before they go on. Look at them before you decide.</p><ul class="cx-feed">${list.map(([k, m]) => `<li><span><b class="mono" style="white-space:nowrap">${esc(k)}</b> ${esc(m.startsWith('Outside') ? m : first(m))}</span></li>`).join('')}</ul>`
      : '<p class="muted" style="margin:0">Nothing unusual in the answers or the location.</p>'}</section>`;
  }
  function visitBody(v, officer, photoBase) {
    const a = v.answers || {};
    const photoUrl = (key) => `${photoBase}/${encodeURIComponent(v.client_id)}/${encodeURIComponent(key)}`;
    const photoKeys = new Set((v.photos || []).map((p) => p.key));
    const qRow = (q, k, label) => {
      const val = q.type === 'photo' ? (photoKeys.has(k) ? `<a href="${photoUrl(k)}" target="_blank" rel="noopener"><img src="${photoUrl(k)}" alt="Photo for ${esc(q.id)}" style="max-width:260px;max-height:200px;border-radius:12px;display:block"></a>` : '<span class="muted">No photo</span>')
        : esc(answerText(q, a[k]));
      return `<tr><td class="mono muted">${esc(q.id)}</td><td>${esc(label)}</td><td>${val}</td></tr>`;
    };
    const visitQs = FORM.questions.filter((q) => (q.v === 'sig' || q.v === v.visit) && !q.loop);
    const rows = visitQs.filter((q) => a[q.id] != null || (q.type === 'photo' && photoKeys.has(q.id))).map((q) => qRow(q, q.id, q.q)).join('');
    let people = '';
    if (v.visit === 'home') {
      const loopQs = FORM.questions.filter((q) => q.v === 'home' && q.loop);
      const n = Math.min(Number(a.H2) || 0, 15);
      for (let p = 0; p < n; p++) {
        const nm = String(a['P1#' + p] || '').trim() || 'Person ' + (p + 1);
        const r = loopQs.filter((q) => a[q.id + '#' + p] != null).map((q) => qRow(q, q.id + '#' + p, q.q.replace(/\{name\}/g, nm))).join('');
        people += `<section class="panel"><h3>Person ${p + 1}: ${esc(nm)}</h3><table class="data-table cx-table" style="table-layout:fixed"><colgroup><col style="width:64px"><col style="width:56%"><col></colgroup><tbody>${r || '<tr><td>No answers.</td></tr>'}</tbody></table></section>`;
      }
    }
    const where = v.lat != null ? `${v.lat.toFixed(5)}, ${v.lon.toFixed(5)}${v.accuracy_m != null ? ` <span class="muted">(within ${Math.round(v.accuracy_m)}&nbsp;m)</span>` : ''} · <a href="https://www.openstreetmap.org/?mlat=${v.lat}&amp;mlon=${v.lon}#map=17/${v.lat}/${v.lon}" target="_blank" rel="noopener">Map</a>`
      : `<span class="muted">${esc(v.no_location || 'Not recorded')}</span>`;
    return `<section class="panel">${kv([
        ['Officer', `${esc(officer ? officer.name : v.officer_id)} <span class="muted mono">${esc(v.officer_id)}</span>`],
        ['County', esc(v.county || '')], ['Rural or urban', esc(v.area === 'rural' ? 'Rural' : v.area === 'urban' ? 'Urban' : '')],
        ['Enumeration area', esc(v.ea || '')], v.visit === 'home' ? ['Home number', esc(v.home_no || '')] : ['Name of the place', esc(v.place_name || '')],
        ['Location', where], ['Agreed', v.consent === true ? 'Yes' : v.consent === false ? 'No' : ''],
        ['Started', esc(fmtTs(v.started_at))], ['Finished', esc(fmtTs(v.finished_at))], ['Received', esc(fmtTs(v.received_at))],
        ['Form version', `<span class="mono">${esc(v.form_version)}</span>`], ['Tablet', `<span class="mono">${esc(v.device || '')}</span>`],
      ])}</section>
      ${checksPanel(v)}
      ${rows ? `<section class="panel"><h3>${v.visit === 'home' ? 'Signal check and the home' : 'Answers'}</h3><table class="data-table cx-table" style="table-layout:fixed"><colgroup><col style="width:64px"><col style="width:56%"><col></colgroup><tbody>${rows}</tbody></table></section>` : ''}
      ${people}`;
  }

  const ACTION_WORD = { accepted: 'Accepted', flagged: 'Flagged', returned: 'Sent back to the officer', resent: 'Corrected and sent again' };
  function historyHtml(v) {
    const h = (v.history || []).slice().reverse();
    if (!h.length) return '';
    return `<h3 class="cx-h3" style="margin-top:28px">History</h3><ul class="cx-feed">${h.map((e) => `<li><span><b>${esc(e.by || '')}</b> <span class="muted">(${esc(e.role === 'admin' ? 'administrator' : e.role || '')})</span> ${esc(ACTION_WORD[e.action] || e.action)}${e.version ? ` <span class="muted">version ${esc(e.version)}</span>` : ''}${e.note ? `<br><span class="cx-target">“${esc(e.note)}”</span>` : ''}</span><time class="mono muted">${esc(fmtTs(e.at))}</time></li>`).join('')}</ul>`;
  }
  // the review so far: the status, the supervisor's and the administrator's decisions, and the history
  function reviewPanel(v, actions) {
    return `<section class="panel"><h3>Review</h3>
      ${kv([
        ['Status', statusPill(v)], ['Version', esc(v.version || 1)],
        v.reviewed_by ? ['Supervisor', `${esc(v.reviewed_by)} <span class="muted">${esc(fmtTs(v.reviewed_at))}</span>`] : null,
        v.review_note ? ['Supervisor’s note', esc(v.review_note)] : null,
        v.admin_by ? ['Administrator', `${esc(v.admin_by)} <span class="muted">${esc(fmtTs(v.admin_at))}</span>`] : null,
        v.admin_note ? ['Note to the officer', esc(v.admin_note)] : null,
      ])}
      ${actions || ''}
      ${historyHtml(v)}
    </section>`;
  }
  function visitPage(ctx, S, { v, officer, notice }) {
    const st = v.status || 'received';
    const canAct = S.reviewReady && (st === 'received' || st === 'flagged');
    const actions = !canAct ? (st === 'returned' ? '<p class="muted">Waiting for the officer to correct it and send it again. It then goes to the county supervisor once more.</p>' : '')
      : `<div class="cx-form" style="margin-top:18px">
          <form method="post" action="/admin/field/visits/${esc(v.client_id)}/accept" class="inline-form"><button class="btn btn-teal" type="submit">Accept for NIIS</button></form>
        </div>
        <form method="post" action="/admin/field/visits/${esc(v.client_id)}/return" class="cx-form" style="margin-top:18px">
          <label class="wide">Note to the officer: what to correct<textarea name="note" rows="3" maxlength="600" required>${esc(v.review_note || '')}</textarea></label>
          <p class="wide"><button class="btn btn-ghost" type="submit">Send back to the officer</button></p>
        </form>`;
    return shell(ctx, { title: 'Visit ' + v.receipt, active: 'field', body: `
      ${head({ kicker: 'NIIS System · Field Teams · Visit', title: `${placeName(v.visit)} · ${v.receipt}`, lede: v.consent === false ? 'They did not agree to the interview. The visit is kept so the response rate is right.' : 'As the tablet sent it. Answers are shown in the words of the form version it was filled in.', actions: '<a class="btn btn-ghost" href="/admin/field">All visits</a>' })}
      ${noticeHtml(notice)}${localNote(S, ctx)}${reviewNote(S)}
      ${st === 'flagged' ? `<div class="alert alert-error" role="status"><b>Flagged by the ${esc(v.county || '')} supervisor.</b> Read the note, then send the visit back to the officer or accept it.</div>` : ''}
      ${reviewPanel(v, actions)}
      ${visitBody(v, officer, '/admin/field/photo')}` });
  }

  // ---------------------------------------------------------------- officers
  function officersPage(ctx, S, { officers, devices, visits, supervisors = [], notice, f = {} }) {
    const full = ctx.perms.includes('manage_users');   // NIIS Staff see the officers; administrators manage them
    const live = {}; const lastSeen = {};
    devices.forEach((d) => {
      if (!d.revoked_at && new Date(d.expires_at) > new Date()) live[d.officer_id] = (live[d.officer_id] || 0) + 1;
      if (d.last_seen && (!lastSeen[d.officer_id] || d.last_seen > lastSeen[d.officer_id])) lastSeen[d.officer_id] = d.last_seen;
    });
    const sent = {}; visits.forEach((v) => { sent[v.officer_id] = (sent[v.officer_id] || 0) + 1; });
    const rows = officers.map((o) => {
      const locked = o.locked_until && new Date(o.locked_until) > new Date();
      const st = o.status !== 'active' ? pill('mute', 'Suspended') : locked ? pill('warn', 'Locked: wrong PINs') : pill('ok', 'Active');
      const id = esc(o.id);
      // each officer is a staff ID badge on a lanyard (owner, 9 Dec 2026; public/rg/objects.css)
      return `<li class="ob-badge"><i class="ob-strap" aria-hidden="true"></i><i class="ob-bclip" aria-hidden="true"></i><article class="ob-bcard">
        <p class="ob-bhd">NIIS Field Team</p>
        <span class="ob-bph">${avatar(o, `/admin/field/officers/${id}/photo`, 74)}</span>
        <h4 class="ob-bnm">${esc(o.name)}</h4><p class="ob-brl">Field officer</p>
        <dl class="ob-bdl"><div><dt>Number</dt><dd class="mono">${id}</dd></div><div><dt>County</dt><dd>${esc(o.county || '')}</dd></div>
          <div><dt>Status</dt><dd>${st}</dd></div><div><dt>Visits</dt><dd>${fmt(sent[o.id] || 0)}</dd></div>
          <div><dt>Tablets</dt><dd>${fmt(live[o.id] || 0)}</dd></div><div><dt>Last seen</dt><dd>${esc(lastSeen[o.id] ? fmtTs(lastSeen[o.id]) : 'Never')}</dd></div>
          <div class="ob-bwide"><dt>App settings</dt><dd>${S.settingsReady ? `${o.can_settings ? pill('ok', 'Open') : pill('mute', 'Locked')}
          ${full ? `<form method="post" action="/admin/field/officers/${id}/settings" class="inline-form"><input type="hidden" name="to" value="${o.can_settings ? 'off' : 'on'}"><button class="btn btn-sm btn-ghost" type="submit" title="${o.can_settings ? 'Text size, screen and sending go back to the NIIS defaults on this officer&#39;s tablets' : 'Let this officer change the text size, the screen and sending on their tablet'}">${o.can_settings ? 'Lock' : 'Open'}</button></form>` : ''}` : pill('mute', 'Locked')}</dd></div></dl>
        <i class="ob-bar" aria-hidden="true"></i>${full ? `<div class="ob-bact">
          <a class="btn btn-sm btn-ghost" href="/admin/field/officers/${id}/edit">Edit</a>
          <form method="post" action="/admin/field/officers/${id}/status" class="inline-form"><input type="hidden" name="to" value="${o.status === 'active' ? 'suspended' : 'active'}"><button class="btn btn-sm btn-ghost" type="submit">${o.status === 'active' ? 'Suspend' : 'Reactivate'}</button></form>
          ${live[o.id] ? `<form method="post" action="/admin/field/officers/${id}/signout" class="inline-form"><button class="btn btn-sm btn-ghost" type="submit" title="Every tablet this officer signed in on must sign in again, with signal">Sign out of tablets</button></form>` : ''}
        </div>` : ''}</article></li>`;
    }).join('');
    return shell(ctx, { title: 'Field officers', active: 'field', body: `
      ${head({ kicker: 'NIIS System · Field Teams', title: 'Field officers', lede: 'Each officer signs in to the field app with their number and a four-digit PIN you set here. Give the PIN to the officer in person. The first sign-in on a tablet needs signal; after that the tablet works offline. Officers install the app from www.niiplr.org/app.', actions: '<a class="btn btn-ghost" href="/field/install.html" target="_blank" rel="noopener">App install page</a>' })}
      ${noticeHtml(notice)}${localNote(S, ctx)}
      ${sectionTabs('officers', { visits: visits.length, officers: officers.length, supervisors: supervisors.length })}
      <style>.ft-upper{text-transform:uppercase}.ft-upper::placeholder{text-transform:none}${AV_CSS}</style>
      ${full ? `<section class="panel"><h3>Add an officer</h3>
        <form method="post" action="/admin/field/officers/add" class="cx-form" autocomplete="off">
          <label>Officer number<input name="id" required pattern="[A-Za-z0-9-]{2,20}" maxlength="20" placeholder="For example EN-001" value="${esc(f.id || '')}" class="ft-upper"></label>
          <label>Full name<input name="name" required maxlength="80" value="${esc(f.name || '')}"></label>
          <label>County of work<select name="county" required>${countyOpts(f.county)}</select></label>
          ${pinField('pin', 'PIN (four digits)', true)}${pinField('pin2', 'PIN again', true)}
          <p><button class="btn btn-teal" type="submit">Add officer</button></p>
        </form>
      </section>` : ''}
      ${officers.length ? `<ul class="ob-badges">${rows}</ul>
        <p class="muted" style="margin-top:12px">App settings: every officer can pick the app's colour theme. Text size, light or dark screen and sending finished visits by themselves stay at the NIIS defaults until you open them for an officer here. The tablet takes the change at its next sign-in with signal, or when it next sends.${S.settingsReady ? '' : ' To open them for anyone, first run <b>docs/sql/field-settings.sql</b> once in the Supabase SQL editor, then redeploy.'}</p>`
        : empty('No field officers yet. Add the first one above.')}` });
  }

  function editPage(ctx, S, { o, visitCount, photo, notice, f = {} }) {
    const id = esc(o.id);
    const v = (k) => esc(f[k] != null ? f[k] : o[k] || '');
    const locked = visitCount > 0;
    return shell(ctx, { title: 'Edit ' + o.id, active: 'field', body: `
      ${head({ kicker: 'NIIS System · Field Teams · Field officers', title: 'Edit officer ' + o.id, lede: 'Change the details below and save. To keep the current PIN, leave both PIN boxes empty.', actions: '<a class="btn btn-ghost" href="/admin/field/officers">All officers</a>' })}
      ${noticeHtml(notice)}${localNote(S, ctx)}
      <style>.ft-upper{text-transform:uppercase}.ft-upper::placeholder{text-transform:none}${AV_CSS}
        .ft-photo{display:flex;gap:26px;align-items:center;flex-wrap:wrap}.ft-photo .ft-av{box-shadow:0 0 0 4px #fff,0 0 0 6px #CFD8E8}.ft-photo>div{flex:1;min-width:280px}
        .ft-photo .ft-acts{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:14px}.ft-photo .ft-acts form{display:flex;gap:10px;align-items:center;margin:0}.ft-photo input[type=file]{max-width:300px}</style>
      <section class="panel"><h3>Profile photo</h3>
        <div class="ft-photo">${avatar(o, photo ? 'data:image/jpeg;base64,' + photo.toString('base64') : '', 112)}
          <div><p class="muted" style="margin:0">Shown on the home screen of ${esc(o.name)}'s app, from the next time the tablet has signal. Use a clear photo of the face: JPEG, PNG or WebP, up to 8 MB.</p>
            <div class="ft-acts"><form method="post" action="/admin/field/officers/${id}/photo" enctype="multipart/form-data"><input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required><button class="btn btn-teal btn-sm" type="submit">${photo ? 'Replace photo' : 'Upload photo'}</button></form>
            ${photo ? `<form method="post" action="/admin/field/officers/${id}/photo-remove" class="inline-form" data-confirm="Remove ${esc(o.name)}'s photo? The app shows their initials instead."><button class="btn btn-sm btn-ghost" type="submit">Remove photo</button></form>` : ''}</div></div>
        </div>
      </section>
      <section class="panel"><h3>Details</h3>
        <form method="post" action="/admin/field/officers/${id}/edit" class="cx-form" autocomplete="off">
          <label>Officer number<input name="id" required pattern="[A-Za-z0-9-]{2,20}" maxlength="20" value="${v('id')}" class="ft-upper"${locked ? ' readonly' : ''}></label>
          <label>Full name<input name="name" required maxlength="80" value="${v('name')}"></label>
          <label>County of work<select name="county" required>${countyOpts(f.county != null ? f.county : o.county)}</select></label>
          ${pinField('pin', 'New PIN (four digits)', false)}${pinField('pin2', 'New PIN again', false)}
          <p class="wide" style="display:flex;gap:12px;flex-wrap:wrap"><button class="btn btn-teal" type="submit">Save changes</button><a class="btn btn-ghost" href="/admin/field/officers">Cancel</a></p>
        </form>
        ${locked ? `<p class="muted">The number cannot change: ${esc(o.id)} has sent ${fmt(visitCount)} visit${visitCount === 1 ? '' : 's'}, and each one is kept under this number.</p>` : ''}
      </section>
      <section class="panel"><h3>Delete this officer</h3>
        ${locked ? `<p class="muted">${esc(o.id)} has sent visits, so the officer stays on record. To stop them signing in, use Suspend on the officers list.</p>`
          : `<p class="muted">${esc(o.id)} has sent no visits. Deleting removes the officer and signs them out of every tablet. This cannot be undone.</p>
        <form method="post" action="/admin/field/officers/${id}/delete" class="inline-form" data-confirm="Delete officer ${id}? This cannot be undone."><button class="btn btn-ghost" type="submit">Delete officer</button></form>`}
      </section>` });
  }

  // ---------------------------------------------------------------- county supervisors
  function supervisorsPage(ctx, S, { sups, accounts, visits, officers, notice, f = {} }) {
    const full = ctx.perms.includes('manage_users');   // NIIS Staff see who supervises; administrators assign
    const byCounty = {}; sups.forEach((x) => { byCounty[x.county] = x; });
    const acct = {}; accounts.forEach((u) => { acct[u.id] = u; });
    const waiting = {}; visits.forEach((v) => { if ((v.status || 'received') === 'received') waiting[v.county] = (waiting[v.county] || 0) + 1; });
    const rows = COUNTIES.map((c) => {
      const x = byCounty[c], u = x && acct[x.user_id];
      return `<tr><td><b>${esc(c)}</b></td>
        <td>${x ? `${esc(u ? u.name : 'Account ' + x.user_id)}<br><span class="muted">${esc(u ? u.email : '')}</span>` : '<span class="muted">No supervisor yet</span>'}</td>
        <td class="num">${fmt(waiting[c] || 0)}</td>
        <td>${x && full ? `<form method="post" action="/admin/field/supervisors/remove" class="inline-form" data-confirm="Remove the ${esc(c)} supervisor? Their account stays; they just stop reviewing ${esc(c)}."><input type="hidden" name="county" value="${esc(c)}"><button class="btn btn-sm btn-ghost" type="submit">Remove</button></form>` : ''}</td></tr>`;
    }).join('');
    return shell(ctx, { title: 'Supervisors', active: 'field', body: `
      ${head({ kicker: 'NIIS System · Field Teams', title: 'County supervisors', lede: 'Each county has one supervisor. They sign in on the website with their own account, open Field review, and accept or flag the visits from their county. Accepted visits go to NIIS; flagged visits come to you.' })}
      ${noticeHtml(notice)}${localNote(S, ctx)}${reviewNote(S)}
      ${sectionTabs('supervisors', { visits: visits.length, officers: officers.length, supervisors: sups.length })}
      ${S.reviewReady && full ? `<section class="panel"><h3>Assign a supervisor</h3>
        <p class="muted">Use the email of their website account. If the email has no account yet, give a name and a password of at least 8 characters, and the account is made now. Give them the password in person. Assigning a county that has a supervisor replaces them.</p>
        <form method="post" action="/admin/field/supervisors/assign" class="cx-form" autocomplete="off">
          <label>County<select name="county" required>${countyOpts(f.county)}</select></label>
          <label>Email<input name="email" type="email" required maxlength="160" value="${esc(f.email || '')}"></label>
          <label>Full name (new account)<input name="name" maxlength="80" value="${esc(f.name || '')}"></label>
          <label>Password (new account)<input name="password" type="password" minlength="8" maxlength="200" autocomplete="new-password"></label>
          <p class="wide"><button class="btn btn-teal" type="submit">Assign supervisor</button></p>
        </form>
      </section>
      <table class="data-table cx-table"><thead><tr><th>County</th><th>Supervisor</th><th class="num">Waiting for review</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : ''}` });
  }

  // ---------------------------------------------------------------- the county supervisor's pages (/field-review)
  function reviewListPage(ctx, S, { counties, visits, officers, status, notice, all }) {
    const names = {}; officers.forEach((o) => { names[o.id] = o.name; });
    const byStatus = {}; visits.forEach((v) => { const k = v.status || 'received'; byStatus[k] = (byStatus[k] || 0) + 1; });
    const shown = visits.filter((v) => (v.status || 'received') === status);
    const rows = shown.map((v) => `<tr>
      <td><a href="/field-review/visits/${esc(v.client_id)}"><b class="mono" style="white-space:nowrap">${esc(v.receipt)}</b></a></td>
      <td>${esc(placeName(v.visit))}${v.visit === 'home' && v.home_no ? ` <span class="muted">no. ${esc(v.home_no)}</span>` : v.place_name ? `<br><span class="muted">${esc(v.place_name)}</span>` : ''}</td>
      <td>${esc(v.county || '')}${v.area ? `<br><span class="muted">${esc(v.area === 'rural' ? 'Rural' : 'Urban')} · EA ${esc(v.ea || '–')}</span>` : ''}</td>
      <td>${esc(names[v.officer_id] || v.officer_id)}<br><span class="muted mono">${esc(v.officer_id)}</span></td>
      <td class="muted">${esc(fmtTs(v.received_at))}</td>
      <td>${statusPill(v)}${v.version > 1 ? ` <span class="muted">v${esc(v.version)}</span>` : ''}</td></tr>`).join('');
    const label = { received: 'To review', accepted: 'Accepted', flagged: 'Flagged', returned: 'Sent back' };
    return shell(ctx, { title: 'Field review', active: 'fieldreview', body: `
      ${head({ kicker: 'Field Teams · Field review', title: all ? 'Field review: every county' : `Field review: ${counties.join(', ')}`, lede: 'Open each visit, look at the answers, the photos and the map, then accept it or flag it with a note. Accepted visits go to NIIS. A flagged visit goes to the NIIS administrator, who sends it back to the officer to correct.' })}
      ${noticeHtml(notice)}${localNote(S, ctx)}
      ${tabs(Object.keys(label).map((k) => [k, '/field-review' + (k === 'received' ? '' : '?status=' + k), label[k], byStatus[k] || 0]), status)}
      ${shown.length ? `<table class="data-table cx-table"><thead><tr><th>Receipt</th><th>Place</th><th>County</th><th>Officer</th><th>Received</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>`
        : empty(status === 'received' ? 'Nothing to review. New visits from your county appear here as soon as the tablets send them.' : 'No visits here.')}` });
  }
  function reviewVisitPage(ctx, S, { v, officer, notice }) {
    const st = v.status || 'received';
    const actions = st !== 'received' ? '' : `<div class="cx-form" style="margin-top:18px">
        <form method="post" action="/field-review/visits/${esc(v.client_id)}/accept" class="inline-form"><button class="btn btn-teal" type="submit">Accept</button></form>
      </div>
      <form method="post" action="/field-review/visits/${esc(v.client_id)}/flag" class="cx-form" style="margin-top:18px">
        <label class="wide">Flag it: what is wrong? The NIIS administrator reads this, then sends the visit back to the officer.<textarea name="note" rows="3" maxlength="600" required></textarea></label>
        <p class="wide"><button class="btn btn-ghost" type="submit">Flag this visit</button></p>
      </form>`;
    return shell(ctx, { title: 'Visit ' + v.receipt, active: 'fieldreview', body: `
      ${head({ kicker: 'Field Teams · Field review · Visit', title: `${placeName(v.visit)} · ${v.receipt}`, lede: st === 'received' ? 'Check the answers, the photos and the map, then accept the visit or flag it.' : 'This visit has been reviewed.', actions: '<a class="btn btn-ghost" href="/field-review">All visits</a>' })}
      ${noticeHtml(notice)}${localNote(S, ctx)}
      ${reviewPanel(v, actions)}
      ${visitBody(v, officer, '/field-review/photo')}` });
  }

  function checkPin(f) {
    const pin = String(f.pin || ''), pin2 = String(f.pin2 || '');
    if (!/^\d{4}$/.test(pin)) return 'Give a PIN of exactly four digits.';
    if (pin !== pin2) return 'That PIN and the one typed again do not match.';
    if (weakPin(pin)) return 'That PIN is too easy to guess. Choose four digits that are not all the same and not a run such as 1234.';
    return '';
  }

  // Returns true when it answered the request.
  async function handle(req, res, ctx, p, url) {
    if (p !== '/admin/field' && !p.startsWith('/admin/field/')) return false;
    const S = await store();
    if (S.mode === 'missing') return notSetUp(ctx, res, S), true;
    const notice = url.searchParams.get('notice') || '';
    const user = ctx.user;

    if (p === '/admin/field' && req.method === 'GET') {
      const [visits, officers, supervisors] = await Promise.all([S.listVisits(5000), S.listOfficers(), S.listSupervisors()]);
      const place = FORM.visits.some((v) => v.id === url.searchParams.get('place')) ? url.searchParams.get('place') : '';
      const status = STATUS[url.searchParams.get('status')] ? url.searchParams.get('status') : '';
      return send(res, 200, visitsPage(ctx, S, { visits, officers, supervisors, place, status, notice })), true;
    }
    if (p === '/admin/field/supervisors' && req.method === 'GET') {
      const [sups, visits, officers] = await Promise.all([S.listSupervisors(), S.listVisits(5000), S.listOfficers()]);
      const accounts = sups.length ? await users.byIds(sups.map((x) => x.user_id)) : [];
      return send(res, 200, supervisorsPage(ctx, S, { sups, accounts, visits, officers, notice })), true;
    }
    const vm = /^\/admin\/field\/visits\/([0-9a-f-]{36})$/.exec(p);
    if (vm && req.method === 'GET') {
      const v = await S.getVisit(vm[1]);
      if (!v) return back(res, '/admin/field', 'That visit is not in the Field Vault.'), true;
      return send(res, 200, visitPage(ctx, S, { v, officer: await S.getOfficer(v.officer_id), notice })), true;
    }
    const pm = /^\/admin\/field\/photo\/([0-9a-f-]{36})\/([^/]+)$/.exec(p);
    if (pm && req.method === 'GET' && UUID.test(pm[1])) {
      try {
        const buf = await S.getPhoto(pm[1], decodeURIComponent(pm[2]));
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
        res.end(buf);
      } catch { send(res, 404, 'No such photo'); }
      return true;
    }
    const em = /^\/admin\/field\/officers\/([A-Z0-9-]{2,20})\/edit$/.exec(p);
    if (em && req.method === 'GET') {
      const o = await S.getOfficer(em[1]);
      if (!o) return back(res, '/admin/field/officers', 'That officer is not on the list.'), true;
      const [visitCount, photo] = await Promise.all([S.officerVisitCount(o.id), S.getOfficerPhoto(o.id).catch(() => null)]);
      return send(res, 200, editPage(ctx, S, { o, visitCount, photo, notice })), true;
    }
    // the officer's photo, or their initials when there is none
    const phm = /^\/admin\/field\/officers\/([A-Z0-9-]{2,20})\/photo$/.exec(p);
    if (phm && req.method === 'GET') {
      const o = await S.getOfficer(phm[1]);
      if (!o) return send(res, 404, 'No such officer'), true;
      const buf = await S.getOfficerPhoto(o.id).catch(() => null);
      const body = buf || Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="#E8EEF8"/><text x="40" y="51" text-anchor="middle" font-family="Figtree,Arial,sans-serif" font-weight="800" font-size="30" fill="#0B2C63">${esc(initialsOf(o.name))}</text></svg>`);
      const etag = '"' + require('node:crypto').createHash('sha1').update(body).digest('hex').slice(0, 20) + '"';
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag, 'Cache-Control': 'private, no-cache' }); res.end(); return true; }
      res.writeHead(200, { 'Content-Type': buf ? 'image/jpeg' : 'image/svg+xml', ETag: etag, 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff' });
      res.end(body);
      return true;
    }
    // a new photo: a multipart upload, read before the form parser below
    if (phm && req.method === 'POST') {
      const o = await S.getOfficer(phm[1]);
      if (!o) { req.resume(); return back(res, '/admin/field/officers', 'That officer is not on the list.'), true; }
      const to = `/admin/field/officers/${o.id}/edit`;
      if ((+req.headers['content-length'] || 0) > PHOTO_MAX + 64 * 1024) { req.resume(); return back(res, to, 'That photo is larger than 8 MB. Choose a smaller one.'), true; }
      let parts;
      try { parts = parseMultipart(await readBodyBuffer(req, PHOTO_MAX + 64 * 1024), req.headers['content-type']) || []; } catch { return back(res, to, 'That photo is larger than 8 MB. Choose a smaller one.'), true; }
      const file = parts.find((x) => x.name === 'photo' && x.filename != null && x.data.length);
      if (!file) return back(res, to, 'Choose a photo first.'), true;
      let jpg;
      try { jpg = await squarePhoto(file.data); } catch { return back(res, to, 'NIIS cannot read that file. Use a JPEG, PNG or WebP photo.'), true; }
      await S.putOfficerPhoto(o.id, jpg);
      audit(user, 'field.officer_photo', o.id, { bytes: jpg.length });
      return back(res, to, `Photo saved. ${o.name} sees it in the app the next time the tablet has signal.`), true;
    }
    if (p === '/admin/field/officers' && req.method === 'GET') {
      const [officers, devices, visits, supervisors] = await Promise.all([S.listOfficers(), S.listDevices(), S.listVisits(5000), S.listSupervisors()]);
      return send(res, 200, officersPage(ctx, S, { officers, devices, visits, supervisors, notice })), true;
    }
    if (req.method !== 'POST') return false;
    const f = parseForm(await readBody(req));

    if (p === '/admin/field/officers/add') {
      const id = String(f.id || '').trim().toUpperCase(), name = String(f.name || '').trim().replace(/\s+/g, ' ');
      let err = !OFFICER_ID.test(id) ? 'Give an officer number of 2 to 20 letters, digits or dashes, such as EN-001.'
        : !name ? 'Give the officer\'s full name.' : !COUNTIES.includes(f.county) ? 'Choose the county the officer works in.' : checkPin(f);
      if (!err && await S.getOfficer(id)) err = `That officer number, ${id}, is taken. Choose another.`;
      if (err) {
        const [officers, devices, visits] = await Promise.all([S.listOfficers(), S.listDevices(), S.listVisits(5000)]);
        return send(res, 200, officersPage(ctx, S, { officers, devices, visits, notice: err, f: { id, name, county: f.county } })), true;
      }
      await S.addOfficer({ id, name: name.slice(0, 80), county: f.county, pin_hash: hashPassword(f.pin), created_by: user.name });
      audit(user, 'field.officer_add', id, { name, county: f.county });
      return back(res, '/admin/field/officers', `Officer ${id} added. Give them their number and PIN in person.`), true;
    }
    // the administrator's decision on a visit: accept it for NIIS, or send it back to the officer with a note
    const dm = /^\/admin\/field\/visits\/([0-9a-f-]{36})\/(accept|return)$/.exec(p);
    if (dm) {
      if (!S.reviewReady) return back(res, '/admin/field', 'This needs docs/sql/field-review.sql: run it once in Supabase.'), true;
      const v = await S.getVisit(dm[1]);
      if (!v) return back(res, '/admin/field', 'That visit is not in the Field Vault.'), true;
      const here = `/admin/field/visits/${v.client_id}`, st = v.status || 'received', at = new Date().toISOString();
      if (st !== 'received' && st !== 'flagged') return back(res, here, `This visit is already ${STATUS[st][1].toLowerCase()}.`), true;
      if (dm[2] === 'accept') {
        await decide(S, v, { status: 'accepted', admin_by: user.name, admin_at: at, admin_note: null }, { by: user.name, role: 'admin', action: 'accepted', version: v.version || 1 });
        audit(user, 'field.visit_accept', v.receipt, { county: v.county, by: 'administrator' });
        return back(res, here, `Visit ${v.receipt} accepted for NIIS.`), true;
      }
      const note = String(f.note || '').trim().slice(0, 600);
      if (!note) return back(res, here, 'Give the officer a note: what to correct.'), true;
      await decide(S, v, { status: 'returned', admin_by: user.name, admin_at: at, admin_note: note }, { by: user.name, role: 'admin', action: 'returned', note, version: v.version || 1 });
      audit(user, 'field.visit_return', v.receipt, { county: v.county, officer: v.officer_id });
      return back(res, here, `Visit ${v.receipt} is sent back to ${v.officer_id}. It appears on their tablet, with your note, the next time it has signal.`), true;
    }
    if (p === '/admin/field/supervisors/assign' || p === '/admin/field/supervisors/remove') {
      if (!S.reviewReady) return back(res, '/admin/field/supervisors', 'This needs docs/sql/field-review.sql: run it once in Supabase.'), true;
      const county = String(f.county || '');
      if (!COUNTIES.includes(county)) return back(res, '/admin/field/supervisors', 'Choose the county.'), true;
      if (p.endsWith('/remove')) {
        await S.removeSupervisor(county);
        audit(user, 'field.supervisor_remove', county);
        return back(res, '/admin/field/supervisors', `${county} has no supervisor now. Their account stays.`), true;
      }
      const email = String(f.email || '').trim().toLowerCase(), name = String(f.name || '').trim().replace(/\s+/g, ' '), pw = String(f.password || '');
      let err = !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? 'Give the email of their website account.' : '';
      let u = null, made = false;
      if (!err) {
        u = await users.byEmail(email);
        if (u && u.status !== 'active') err = `That account (${email}) is not active. Turn it on in Users first.`;
        if (!u) {
          if (!name || pw.length < 8) err = 'There is no account with that email. To make one, give a name and a password of at least 8 characters.';
          else { u = await users.create({ email, name: name.slice(0, 80), password: pw }); made = true; }
        }
      }
      if (err) {
        const [sups, visits, officers] = await Promise.all([S.listSupervisors(), S.listVisits(5000), S.listOfficers()]);
        const accounts = sups.length ? await users.byIds(sups.map((x) => x.user_id)) : [];
        return send(res, 200, supervisorsPage(ctx, S, { sups, accounts, visits, officers, notice: err, f: { county, email, name } })), true;
      }
      await S.setSupervisor(county, u.id, user.name);
      badgeCache.clear();
      audit(user, 'field.supervisor_set', county, { account: email, new_account: made });
      return back(res, '/admin/field/supervisors', `${u.name} now reviews ${county}.` + (made ? ' Their account was made: give them the email and the password in person. They sign in on the website and open Field review.' : ' They see it under Field review when they sign in.')), true;
    }
    const om = /^\/admin\/field\/officers\/([A-Z0-9-]{2,20})\/(edit|delete|status|signout|settings|photo-remove)$/.exec(p);
    if (om) {
      const o = await S.getOfficer(om[1]);
      if (!o) return back(res, '/admin/field/officers', 'That officer is not on the list.'), true;
      if (om[2] === 'edit') {
        const visitCount = await S.officerVisitCount(o.id);
        const id = String(f.id || '').trim().toUpperCase(), name = String(f.name || '').trim().replace(/\s+/g, ' ');
        const newPin = !!(f.pin || f.pin2);
        let err = !OFFICER_ID.test(id) ? 'Give an officer number of 2 to 20 letters, digits or dashes, such as EN-001.'
          : !name ? 'Give the officer\'s full name.' : !COUNTIES.includes(f.county) ? 'Choose the county the officer works in.'
          : newPin ? checkPin(f) : '';
        const renamed = id !== o.id;
        if (!err && renamed && visitCount) err = `The number cannot change: ${o.id} has sent visits, and each one is kept under this number.`;
        if (!err && renamed && await S.getOfficer(id)) err = `That officer number, ${id}, is taken. Choose another.`;
        if (err) return send(res, 200, editPage(ctx, S, { o, visitCount, photo: await S.getOfficerPhoto(o.id).catch(() => null), notice: err, f: { id, name, county: f.county } })), true;
        const patch = { name: name.slice(0, 80), county: f.county };
        if (newPin) Object.assign(patch, { pin_hash: hashPassword(f.pin), failed_pins: 0, locked_until: null });
        const was = o.id, changed = [renamed && 'number', name !== o.name && 'name', f.county !== o.county && 'county', newPin && 'PIN'].filter(Boolean);
        if (renamed) { await S.deleteOfficerDevices(was); patch.id = id; } // tablets signed in under the old number must sign in again
        await S.updateOfficer(was, patch);
        if (renamed) { const ph = await S.getOfficerPhoto(was).catch(() => null); if (ph) { await S.putOfficerPhoto(id, ph); await S.delOfficerPhoto(was); } } // the photo follows the new number
        audit(user, 'field.officer_edit', id, { changed: changed.join(', ') || 'nothing', ...(renamed ? { was } : {}) });
        const msg = !changed.length ? `Nothing changed for ${id}.`
          : `Saved ${id}: ${changed.join(', ')} changed.` + (renamed ? ` The officer now signs in as ${id}, with signal.` : newPin ? ' The officer uses the new PIN from the next sign-in with signal.' : '');
        return back(res, '/admin/field/officers', msg), true;
      }
      if (om[2] === 'photo-remove') {
        await S.delOfficerPhoto(o.id);
        audit(user, 'field.officer_photo_remove', o.id);
        return back(res, `/admin/field/officers/${o.id}/edit`, `Photo removed. The app shows ${o.name}'s initials instead.`), true;
      }
      if (om[2] === 'delete') {
        if (await S.officerVisitCount(o.id)) return back(res, `/admin/field/officers/${o.id}/edit`, `${o.id} has sent visits, so the officer stays on record. Use Suspend instead.`), true;
        await S.deleteOfficer(o.id);
        await S.delOfficerPhoto(o.id).catch(() => {});
        audit(user, 'field.officer_delete', o.id, { name: o.name });
        return back(res, '/admin/field/officers', `Officer ${o.id} deleted.`), true;
      }
      if (om[2] === 'status') {
        const to = f.to === 'suspended' ? 'suspended' : 'active';
        await S.updateOfficer(o.id, { status: to });
        audit(user, 'field.officer_' + (to === 'active' ? 'reactivate' : 'suspend'), o.id);
        return back(res, '/admin/field/officers', to === 'active' ? `${o.id} can sign in and send visits again.` : `${o.id} is suspended: their tablets can no longer send visits.`), true;
      }
      if (om[2] === 'settings') {
        if (!S.settingsReady) return back(res, '/admin/field/officers', 'Run docs/sql/field-settings.sql once in the Supabase SQL editor, then redeploy. Until then the settings stay locked for every officer.'), true;
        const on = f.to === 'on';
        await S.updateOfficer(o.id, { can_settings: on });
        audit(user, 'field.officer_settings_' + (on ? 'open' : 'lock'), o.id);
        return back(res, '/admin/field/officers', on ? `${o.id} can now change the text size, the screen and sending on their tablet, from the next sign-in with signal or the next send.` : `${o.id}'s text size, screen and sending go back to the NIIS defaults on their tablet, from the next sign-in with signal or the next send. They can still pick the colour theme.`), true;
      }
      await S.revokeOfficerDevices(o.id);
      audit(user, 'field.officer_signout', o.id);
      return back(res, '/admin/field/officers', `${o.id} is signed out of every tablet. Visits still waiting on those tablets send after the officer signs in again with signal.`), true;
    }
    return false;
  }

  // ---------------------------------------------------------------- /field-review: the county supervisor
  // Any signed-in account assigned to a county; an administrator with no county sees every county.
  handle.review = async function review(req, res, ctx, p, url) {
    if (p !== '/field-review' && !p.startsWith('/field-review/')) return false;
    const user = ctx.user;
    if (!user) return redirect(res, '/login'), true;
    const S = await store();
    const page = (status, title, text) => send(res, status, shell(ctx, { title: 'Field review', active: 'fieldreview', body: `${head({ kicker: 'Field Teams · Field review', title })}${empty(text)}` }));
    if (S.mode === 'missing' || !S.reviewReady) return page(200, 'Field review is not set up yet', 'The NIIS administrator still has to finish setting up the field review.'), true;
    let counties = await S.countiesOf(user.id);
    const all = !counties.length && ctx.perms.includes('manage_users');
    if (all) counties = COUNTIES.slice();
    if (!counties.length) return page(403, 'Field review is for county supervisors', 'Your account does not look after a county. Ask the NIIS administrator to assign you one.'), true;
    const notice = url.searchParams.get('notice') || '';
    if (p === '/field-review' && req.method === 'GET') {
      const status = STATUS[url.searchParams.get('status')] ? url.searchParams.get('status') : 'received';
      const [visits, officers] = await Promise.all([S.listVisits(5000, { counties }), S.listOfficers()]);
      return send(res, 200, reviewListPage(ctx, S, { counties, visits, officers, status, notice, all })), true;
    }
    const pm = /^\/field-review\/photo\/([0-9a-f-]{36})\/([^/]+)$/.exec(p);
    if (pm && req.method === 'GET' && UUID.test(pm[1])) {
      const v = await S.getVisit(pm[1]);
      if (!v || !counties.includes(v.county)) return send(res, 404, 'No such photo'), true;
      try {
        const buf = await S.getPhoto(pm[1], decodeURIComponent(pm[2]));
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
        res.end(buf);
      } catch { send(res, 404, 'No such photo'); }
      return true;
    }
    const vm = /^\/field-review\/visits\/([0-9a-f-]{36})(?:\/(accept|flag))?$/.exec(p);
    if (!vm) return false;
    const v = await S.getVisit(vm[1]);
    if (!v || !counties.includes(v.county)) return back(res, '/field-review', 'That visit is not from your county.'), true;
    if (!vm[2] && req.method === 'GET') return send(res, 200, reviewVisitPage(ctx, S, { v, officer: await S.getOfficer(v.officer_id), notice })), true;
    if (!vm[2] || req.method !== 'POST') return false;
    const f = parseForm(await readBody(req));
    const here = `/field-review/visits/${v.client_id}`, at = new Date().toISOString();
    if ((v.status || 'received') !== 'received') return back(res, here, 'This visit is already reviewed.'), true;
    if (vm[2] === 'accept') {
      await decide(S, v, { status: 'accepted', reviewed_by: user.name, reviewed_at: at, review_note: null }, { by: user.name, role: 'supervisor', action: 'accepted', version: v.version || 1 });
      audit(user, 'field.visit_accept', v.receipt, { county: v.county, by: 'supervisor' });
      return back(res, '/field-review', `Visit ${v.receipt} accepted. It goes to NIIS.`), true;
    }
    const note = String(f.note || '').trim().slice(0, 600);
    if (!note) return back(res, here, 'Say what is wrong with the visit, so it can be corrected.'), true;
    await decide(S, v, { status: 'flagged', reviewed_by: user.name, reviewed_at: at, review_note: note }, { by: user.name, role: 'supervisor', action: 'flagged', note, version: v.version || 1 });
    audit(user, 'field.visit_flag', v.receipt, { county: v.county });
    return back(res, '/field-review', `Visit ${v.receipt} flagged. The NIIS administrator has your note and sends it back to the officer.`), true;
  };

  // the sidebar badges: flagged visits for an administrator; visits to review, and the counties, for a supervisor
  const badgeCache = new Map();
  handle.badges = async function badges(ctx) {
    const user = ctx.user;
    if (!user) return {};
    const hit = badgeCache.get(user.id);
    if (hit && hit.until > Date.now()) return hit.v;
    const S = await store();
    if (S.mode === 'missing' || !S.reviewReady) return {};
    const outB = {};
    if (ctx.perms.includes('manage_users') || ctx.perms.includes('console_work')) outB.fieldBadge = (await S.listVisits(1000, { status: 'flagged' })).length;
    const counties = await S.countiesOf(user.id);
    if (counties.length) { outB.fieldCounties = counties; outB.fieldReviewBadge = (await S.listVisits(1000, { status: 'received', counties })).length; }
    badgeCache.set(user.id, { v: outB, until: Date.now() + 30e3 });
    return outB;
  };
  return handle;
};
