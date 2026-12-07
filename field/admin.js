// field/admin.js: the console pages for the NIIS Field app, under /admin/field (administrators only).
//   /admin/field                    the Field Vault: every visit the tablets have sent, newest first
//   /admin/field/visits/<id>        one visit: where, who, every answer and photo
//   /admin/field/officers           the field officers: add one, suspend, sign out of every tablet
//   /admin/field/officers/<id>/edit change the number, name, county or PIN, or delete an officer with no visits
// The administrator types each PIN; it is kept only as a scrypt hash. Supervisor review is stage 2.
'use strict';
const { FORM, COUNTIES } = require('./meta');

const QBY = {}; FORM.questions.forEach((q) => { QBY[q.id] = q; });
const VIS = {}; FORM.visits.forEach((v) => { VIS[v.id] = v; });
const OFFICER_ID = /^[A-Z0-9-]{2,20}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// a PIN anyone would guess first: one digit four times, or a run such as 1234 or 9876
const weakPin = (p) => /^(\d)\1{3}$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p);
const pinField = (name, label, required) => `<label>${label}<input name="${name}" type="password" inputmode="numeric" pattern="[0-9]{4}" minlength="4" maxlength="4" autocomplete="new-password"${required ? ' required' : ' placeholder="Leave empty"'}></label>`;

module.exports = function createFieldAdmin({ store, K, P, send, redirect, parseForm, readBody, hashPassword, audit }) {
  const { esc, fmt, fmtTs } = K;
  const { shell, head, tabs, empty, pill, kv, kpis, noticeHtml } = P;
  const countyOpts = (sel) => `<option value="">Choose a county</option>${COUNTIES.map((c) => `<option${c === sel ? ' selected' : ''}>${esc(c)}</option>`).join('')}`;
  const back = (res, to, notice) => redirect(res, to + (notice ? (to.includes('?') ? '&' : '?') + 'notice=' + encodeURIComponent(notice) : ''));
  const localNote = (S) => (S.mode === 'local'
    ? '<div class="cx-demo" role="note"><b>Test store on this computer.</b> Officers and visits are kept in data/field/ and never leave this computer. Once docs/sql/field-app.sql has run in Supabase and the server restarts, the field app uses the database instead.</div>'
    : '');
  const sectionTabs = (on, n) => tabs([['visits', '/admin/field', 'Visits received', n.visits], ['officers', '/admin/field/officers', 'Field officers', n.officers]], on);
  const placeName = (v) => (VIS[v] ? VIS[v].name : v);

  function notSetUp(ctx, res, S) {
    return send(res, 200, shell(ctx, { title: 'Field Teams', active: 'field', body: `
      ${head({ kicker: 'NIIS System · Field Teams', title: 'The field app is not set up yet' })}
      ${S && S.why === 'key' ? empty('This server reaches Supabase with the publishable key, and the field tables let only the secret key in. Set <b>SUPABASE_SECRET_KEY</b> in the server environment, then redeploy.') : empty('Run <b>docs/sql/field-app.sql</b> once in the Supabase SQL editor. It adds the tables for field officers, their tablets and the visits they send, and a private bucket for photos. Then redeploy, and this page lets you add the first officers.')}` }));
  }

  // ---------------------------------------------------------------- visits
  function visitsPage(ctx, S, { visits, officers, place, notice }) {
    const today = new Date().toISOString().slice(0, 10);
    const shown = place ? visits.filter((v) => v.visit === place) : visits;
    const byPlace = {}; visits.forEach((v) => { byPlace[v.visit] = (byPlace[v.visit] || 0) + 1; });
    const names = {}; officers.forEach((o) => { names[o.id] = o.name; });
    const rows = shown.map((v) => `<tr>
      <td><a href="/admin/field/visits/${esc(v.client_id)}"><b class="mono">${esc(v.receipt)}</b></a></td>
      <td>${esc(placeName(v.visit))}${v.visit === 'home' && v.home_no ? ` <span class="muted">no. ${esc(v.home_no)}</span>` : v.place_name ? `<br><span class="muted">${esc(v.place_name)}</span>` : ''}</td>
      <td>${esc(v.county || '')}${v.area ? `<br><span class="muted">${esc(v.area === 'rural' ? 'Rural' : 'Urban')} · EA ${esc(v.ea || '–')}</span>` : ''}</td>
      <td>${esc(names[v.officer_id] || v.officer_id)}<br><span class="muted mono">${esc(v.officer_id)}</span></td>
      <td class="muted">${esc(fmtTs(v.finished_at))}</td>
      <td class="muted">${esc(fmtTs(v.received_at))}</td>
      <td>${v.consent === false ? pill('warn', 'Did not agree') : v.lat == null && v.no_location ? pill('warn', 'No location') : pill('info', 'Received')}</td>
    </tr>`).join('');
    return shell(ctx, { title: 'Field Teams', active: 'field', body: `
      ${head({ kicker: 'NIIS System · Field Teams', title: 'Visits received', lede: 'The Field Vault: every visit the tablets have sent, as it arrived, with names and locations. Nothing here is published. Supervisors will accept or flag each visit (next stage); only accepted visits feed NIIS, as county results.' })}
      ${noticeHtml(notice)}${localNote(S)}
      ${kpis([
        { label: 'Visits received', value: fmt(visits.length) },
        { label: 'Received today', value: fmt(visits.filter((v) => String(v.received_at).slice(0, 10) === today).length) },
        { label: 'Did not agree', value: fmt(visits.filter((v) => v.consent === false).length), note: 'Kept: response rates need them' },
        { label: 'Active officers', value: fmt(officers.filter((o) => o.status === 'active').length), href: '/admin/field/officers' },
      ])}
      ${sectionTabs('visits', { visits: visits.length, officers: officers.length })}
      ${tabs([['', '/admin/field', 'All places', visits.length], ...FORM.visits.map((v) => [v.id, '/admin/field?place=' + v.id, v.name, byPlace[v.id] || 0])], place)}
      ${shown.length ? `<table class="data-table cx-table"><thead><tr><th>Receipt</th><th>Place</th><th>County</th><th>Officer</th><th>Finished</th><th>Received</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>`
        : empty(visits.length ? 'No visits of this kind yet.' : 'No visits yet. They appear here as soon as a tablet with signal sends them.')}` });
  }

  function answerText(q, v) {
    if (v == null) return '';
    if (q.type === 'choice') return q.opts[v] != null ? q.opts[v] : String(v);
    if (q.type === 'multi') return Array.isArray(v) ? v.map((i) => q.opts[i]).join('; ') : '';
    if (q.type === 'number') return v.na ? (q.na || 'Not given') : `${q.cur ? v.cur + ' ' : ''}${v.v}${q.unit ? ' ' + q.unit : ''}`;
    if (q.type === 'numbers') return Array.isArray(v) ? q.fields.map((f, i) => `${f[0]} ${v[i]} ${f[1]}`).join(' · ') : '';
    return String(v);
  }

  function visitPage(ctx, S, { v, officer }) {
    const a = v.answers || {};
    const photoUrl = (key) => `/admin/field/photo/${encodeURIComponent(v.client_id)}/${encodeURIComponent(key)}`;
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
    return shell(ctx, { title: 'Visit ' + v.receipt, active: 'field', body: `
      ${head({ kicker: 'NIIS System · Field Teams · Visit', title: `${placeName(v.visit)} · ${v.receipt}`, lede: v.consent === false ? 'They did not agree to the interview. The visit is kept so the response rate is right.' : 'As the tablet sent it. Answers are shown in the words of the form version it was filled in.', actions: '<a class="btn btn-ghost" href="/admin/field">All visits</a>' })}
      ${localNote(S)}
      <section class="panel">${kv([
        ['Officer', `${esc(officer ? officer.name : v.officer_id)} <span class="muted mono">${esc(v.officer_id)}</span>`],
        ['County', esc(v.county || '')], ['Rural or urban', esc(v.area === 'rural' ? 'Rural' : v.area === 'urban' ? 'Urban' : '')],
        ['Enumeration area', esc(v.ea || '')], v.visit === 'home' ? ['Home number', esc(v.home_no || '')] : ['Name of the place', esc(v.place_name || '')],
        ['Location', where], ['Agreed', v.consent === true ? 'Yes' : v.consent === false ? 'No' : ''],
        ['Started', esc(fmtTs(v.started_at))], ['Finished', esc(fmtTs(v.finished_at))], ['Received', esc(fmtTs(v.received_at))],
        ['Form version', `<span class="mono">${esc(v.form_version)}</span>`], ['Tablet', `<span class="mono">${esc(v.device || '')}</span>`],
      ])}</section>
      ${rows ? `<section class="panel"><h3>${v.visit === 'home' ? 'Signal check and the home' : 'Answers'}</h3><table class="data-table cx-table" style="table-layout:fixed"><colgroup><col style="width:64px"><col style="width:56%"><col></colgroup><tbody>${rows}</tbody></table></section>` : ''}
      ${people}` });
  }

  // ---------------------------------------------------------------- officers
  function officersPage(ctx, S, { officers, devices, visits, notice, f = {} }) {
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
      return `<tr>
        <td style="white-space:nowrap"><b class="mono">${id}</b></td><td>${esc(o.name)}</td><td>${esc(o.county || '')}</td><td>${st}</td>
        <td class="num">${fmt(live[o.id] || 0)}</td><td class="muted">${esc(lastSeen[o.id] ? fmtTs(lastSeen[o.id]) : 'Never')}</td><td class="num">${fmt(sent[o.id] || 0)}</td>
        <td class="cx-row-actions">
          <a class="btn btn-sm btn-ghost" href="/admin/field/officers/${id}/edit">Edit</a>
          <form method="post" action="/admin/field/officers/${id}/status" class="inline-form"><input type="hidden" name="to" value="${o.status === 'active' ? 'suspended' : 'active'}"><button class="btn btn-sm btn-ghost" type="submit">${o.status === 'active' ? 'Suspend' : 'Reactivate'}</button></form>
          ${live[o.id] ? `<form method="post" action="/admin/field/officers/${id}/signout" class="inline-form"><button class="btn btn-sm btn-ghost" type="submit" title="Every tablet this officer signed in on must sign in again, with signal">Sign out of tablets</button></form>` : ''}
        </td></tr>`;
    }).join('');
    return shell(ctx, { title: 'Field officers', active: 'field', body: `
      ${head({ kicker: 'NIIS System · Field Teams', title: 'Field officers', lede: 'Each officer signs in to the field app with their number and a four-digit PIN you set here. Give the PIN to the officer in person. The first sign-in on a tablet needs signal; after that the tablet works offline.' })}
      ${noticeHtml(notice)}${localNote(S)}
      ${sectionTabs('officers', { visits: visits.length, officers: officers.length })}
      <style>.ft-upper{text-transform:uppercase}.ft-upper::placeholder{text-transform:none}</style>
      <section class="panel"><h3>Add an officer</h3>
        <form method="post" action="/admin/field/officers/add" class="cx-form" autocomplete="off">
          <label>Officer number<input name="id" required pattern="[A-Za-z0-9-]{2,20}" maxlength="20" placeholder="For example EN-001" value="${esc(f.id || '')}" class="ft-upper"></label>
          <label>Full name<input name="name" required maxlength="80" value="${esc(f.name || '')}"></label>
          <label>County of work<select name="county" required>${countyOpts(f.county)}</select></label>
          ${pinField('pin', 'PIN (four digits)', true)}${pinField('pin2', 'PIN again', true)}
          <p><button class="btn btn-teal" type="submit">Add officer</button></p>
        </form>
      </section>
      ${officers.length ? `<table class="data-table cx-table"><thead><tr><th>Number</th><th>Name</th><th>County</th><th>Status</th><th class="num">Tablets</th><th>Last seen</th><th class="num">Visits</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table>`
        : empty('No field officers yet. Add the first one above.')}` });
  }

  function editPage(ctx, S, { o, visitCount, notice, f = {} }) {
    const id = esc(o.id);
    const v = (k) => esc(f[k] != null ? f[k] : o[k] || '');
    const locked = visitCount > 0;
    return shell(ctx, { title: 'Edit ' + o.id, active: 'field', body: `
      ${head({ kicker: 'NIIS System · Field Teams · Field officers', title: 'Edit officer ' + o.id, lede: 'Change the details below and save. To keep the current PIN, leave both PIN boxes empty.', actions: '<a class="btn btn-ghost" href="/admin/field/officers">All officers</a>' })}
      ${noticeHtml(notice)}${localNote(S)}
      <style>.ft-upper{text-transform:uppercase}.ft-upper::placeholder{text-transform:none}</style>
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

  function checkPin(f) {
    const pin = String(f.pin || ''), pin2 = String(f.pin2 || '');
    if (!/^\d{4}$/.test(pin)) return 'Give a PIN of exactly four digits.';
    if (pin !== pin2) return 'That PIN and the one typed again do not match.';
    if (weakPin(pin)) return 'That PIN is too easy to guess. Choose four digits that are not all the same and not a run such as 1234.';
    return '';
  }

  // Returns true when it answered the request.
  return async function handle(req, res, ctx, p, url) {
    if (p !== '/admin/field' && !p.startsWith('/admin/field/')) return false;
    const S = await store();
    if (S.mode === 'missing') return notSetUp(ctx, res, S), true;
    const notice = url.searchParams.get('notice') || '';
    const user = ctx.user;

    if (p === '/admin/field' && req.method === 'GET') {
      const [visits, officers] = await Promise.all([S.listVisits(2000), S.listOfficers()]);
      const place = FORM.visits.some((v) => v.id === url.searchParams.get('place')) ? url.searchParams.get('place') : '';
      return send(res, 200, visitsPage(ctx, S, { visits, officers, place, notice })), true;
    }
    const vm = /^\/admin\/field\/visits\/([0-9a-f-]{36})$/.exec(p);
    if (vm && req.method === 'GET') {
      const v = await S.getVisit(vm[1]);
      if (!v) return back(res, '/admin/field', 'That visit is not in the Field Vault.'), true;
      return send(res, 200, visitPage(ctx, S, { v, officer: await S.getOfficer(v.officer_id) })), true;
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
      return send(res, 200, editPage(ctx, S, { o, visitCount: await S.officerVisitCount(o.id), notice })), true;
    }
    if (p === '/admin/field/officers' && req.method === 'GET') {
      const [officers, devices, visits] = await Promise.all([S.listOfficers(), S.listDevices(), S.listVisits(5000)]);
      return send(res, 200, officersPage(ctx, S, { officers, devices, visits, notice })), true;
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
    const om = /^\/admin\/field\/officers\/([A-Z0-9-]{2,20})\/(edit|delete|status|signout)$/.exec(p);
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
        if (err) return send(res, 200, editPage(ctx, S, { o, visitCount, notice: err, f: { id, name, county: f.county } })), true;
        const patch = { name: name.slice(0, 80), county: f.county };
        if (newPin) Object.assign(patch, { pin_hash: hashPassword(f.pin), failed_pins: 0, locked_until: null });
        const was = o.id, changed = [renamed && 'number', name !== o.name && 'name', f.county !== o.county && 'county', newPin && 'PIN'].filter(Boolean);
        if (renamed) { await S.deleteOfficerDevices(was); patch.id = id; } // tablets signed in under the old number must sign in again
        await S.updateOfficer(was, patch);
        audit(user, 'field.officer_edit', id, { changed: changed.join(', ') || 'nothing', ...(renamed ? { was } : {}) });
        const msg = !changed.length ? `Nothing changed for ${id}.`
          : `Saved ${id}: ${changed.join(', ')} changed.` + (renamed ? ` The officer now signs in as ${id}, with signal.` : newPin ? ' The officer uses the new PIN from the next sign-in with signal.' : '');
        return back(res, '/admin/field/officers', msg), true;
      }
      if (om[2] === 'delete') {
        if (await S.officerVisitCount(o.id)) return back(res, `/admin/field/officers/${o.id}/edit`, `${o.id} has sent visits, so the officer stays on record. Use Suspend instead.`), true;
        await S.deleteOfficer(o.id);
        audit(user, 'field.officer_delete', o.id, { name: o.name });
        return back(res, '/admin/field/officers', `Officer ${o.id} deleted.`), true;
      }
      if (om[2] === 'status') {
        const to = f.to === 'suspended' ? 'suspended' : 'active';
        await S.updateOfficer(o.id, { status: to });
        audit(user, 'field.officer_' + (to === 'active' ? 'reactivate' : 'suspend'), o.id);
        return back(res, '/admin/field/officers', to === 'active' ? `${o.id} can sign in and send visits again.` : `${o.id} is suspended: their tablets can no longer send visits.`), true;
      }
      await S.revokeOfficerDevices(o.id);
      audit(user, 'field.officer_signout', o.id);
      return back(res, '/admin/field/officers', `${o.id} is signed out of every tablet. Visits still waiting on those tablets send after the officer signs in again with signal.`), true;
    }
    return false;
  };
};
