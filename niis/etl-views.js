// niis/etl-views.js: ETL's own pages (owner, 10 Dec 2026). ETL is the engine of NIIS:
//   Extract    every source (Data Intake's eight ways in, and the interviews the NIIS Field app sends)
//   Data Vault where every record NIIS takes in stays, filed by section: Interviews, Operators, Other
//   Transform  columns confirmed, the twelve checks run, values reviewed and approved (the ETL page before)
//   Load       each approved value held in its indicator's databank until it is released
// Built on the console's parts (console-views.js) and its real-object look; the objects here live in public/rg/etl.css.
'use strict';
const K = require('../views')._kit;
const A = require('./analytics');
const P = require('./console-views')._parts;

const { esc, icon, fmt, fmtTs, brief } = K;
const { shell, head, tabs, empty, pill, kpis, noticeHtml, cabinet, bpill, METHOD, placeOf, checkChips, receipt, SEV } = P;

const PLACE = { home: 'Home', school: 'School', health: 'Health facility', business: 'Business', prices: 'Shop or agent' };
const IV_STATUS = { received: ['info', 'Waiting for supervisor'], accepted: ['ok', 'Accepted for NIIS'], flagged: ['warn', 'Flagged'], returned: ['mute', 'Sent back'] };
const ivPill = (s) => pill(...(IV_STATUS[s || 'received'] || IV_STATUS.received));
const SECTION_NAME = { interviews: 'Interviews', operators: 'Operators', other: 'Other' };
const plural = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many || one + 's'}`;

// Pull now: every active linked source and the provider portal's waiting rows, in one press
const pullForm = (back, cls = 'btn-teal') => `<form method="post" action="/admin/etl/pull" class="inline-form"><input type="hidden" name="back" value="${esc(back)}"><button class="btn ${cls}">${icon('cloudup')} Pull now</button></form>`;

// ---------------------------------------------------------------- the engine
exports.hub = (ctx, { c, sources, vault, held, fd, auditRows, notice }) => {
  const iv = vault.interviews;
  const banks = new Set(held.map((h) => h.indicator_code)).size;
  const active = sources.filter((s) => s.active).length;
  const lastPull = sources.map((s) => s.last_pulled_at).filter(Boolean).sort().pop();
  const stages = [
    { key: 'intake', mark: 'E', name: 'Extract', href: '/admin/intake', what: brief(ctx, 'Pull data in from every source.', 'Pull data in.'),
      hot: c.pendingSubs > 0, figs: [['Interviews sent', iv.n, '/admin/vault?section=interviews'], ['Linked sources', active, '/admin/intake?tab=sources'], ['Portal rows to file', c.pendingSubs, '/admin/intake?tab=portal']],
      act: pullForm('/admin/etl'), foot: lastPull ? `Last pull ${esc(fmtTs(lastPull))}` : '' },
    { key: 'vault', mark: '', name: 'Data Vault', href: '/admin/vault', what: brief(ctx, 'Every record, kept for good.', 'Every record, kept.'), door: true,
      figs: [['Interviews', iv.n, '/admin/vault?section=interviews'], ['Operator batches', vault.operators.n, '/admin/vault?section=operators'], ['Other batches', vault.other.n, '/admin/vault?section=other']],
      act: `<a class="btn btn-ghost" href="/admin/vault">Open the vault</a>`, foot: `${plural(vault.records, 'record')} stored` },
    { key: 'process', mark: 'T', name: 'Transform', href: '/admin/process', what: brief(ctx, 'Clean, sort, check and review.', 'Clean and check.'),
      hot: c.mapping + c.batches + c.drafts + iv.received > 0,
      figs: [['Columns to confirm', c.mapping, '/admin/intake/batches?status=mapping'], ['Batches to process', c.batches, '/admin/intake/batches?status=received'], ['Interviews to review', iv.received, '/admin/field?status=received'], ['Values to review', c.drafts, '/admin/process']],
      act: `<a class="btn btn-ghost" href="/admin/process">Open Transform</a>`, foot: c.flagged ? `${plural(c.flagged, 'value')} flagged by the checks` : '' },
    { key: 'load', mark: 'L', name: 'Load', href: '/admin/load', what: brief(ctx, 'Approved values wait in their databank.', 'Held until release.'),
      hot: held.length > 0, figs: [['Values held', held.length, '/admin/load'], ['Databanks in use', banks, '/admin/load'], ['Published values', c.published, '/admin/analytics']],
      act: `<a class="btn btn-ghost" href="/admin/load">Open the databanks</a>`, foot: '' },
  ];
  return shell(ctx, { title: 'ETL', active: 'etl', body: `
  ${head({ title: 'ETL', lede: brief(ctx, 'The engine behind NIIS. Extract pulls every source into the Data Vault; Transform cleans, sorts and reviews; Load holds each approved value in its indicator’s databank until it is released.', 'Extract, transform, load.') })}
  ${noticeHtml(notice)}
  <ol class="etl-line" aria-label="The ETL engine, step by step">${stages.map((s) => `<li class="etl-st etl-st-${s.key}${s.hot ? ' hot' : ''}${s.door ? ' etl-st-door' : ''}">
    <section class="etl-mod" aria-labelledby="etl-h-${s.key}">
      <i class="ob-screw" aria-hidden="true"></i><i class="ob-screw" aria-hidden="true"></i><i class="ob-screw" aria-hidden="true"></i><i class="ob-screw" aria-hidden="true"></i>
      <h2 class="etl-plate" id="etl-h-${s.key}">${s.mark ? `<span class="etl-mark" aria-hidden="true">${s.mark}</span>` : `<span class="etl-mark etl-mark-lock" aria-hidden="true">${K.glassPic('vault')}</span>`}<a class="etl-plate-a" href="${s.href}">${esc(s.name)}</a><i class="etl-led" aria-hidden="true"></i></h2>
      ${s.door ? '<a class="etl-door" href="/admin/vault" aria-hidden="true" tabindex="-1"><i></i></a>' : `<a class="etl-pic" href="${s.href}" aria-hidden="true" tabindex="-1">${K.glassPic(s.key)}</a>`}
      <p class="etl-what">${s.what}</p>
      <ul class="etl-figs">${s.figs.map(([l, n, href]) => `<li><a class="etl-fig" href="${href}"><span>${esc(l)}</span><b>${n == null ? '…' : fmt(n)}</b></a></li>`).join('')}</ul>
      <div class="etl-act">${s.act}</div>
      <p class="etl-foot">${s.foot || '&nbsp;'}</p>
    </section></li>`).join('')}</ol>
  ${!fd ? '<div class="cx-demo" role="note"><b>Interviews are not reachable on this server.</b> The Field app’s store is not set up here, so the vault shows only the other sections.</div>' : ''}
  <div class="two-col ob-desk etl-desk">
    <section class="ob-zone"><h3>In the Data Vault</h3>
      ${cabinet([['interviews', '/admin/vault?section=interviews', 'Interviews', iv.n], ['operators', '/admin/vault?section=operators', 'Operators', vault.operators.n], ['other', '/admin/vault?section=other', 'Other', vault.other.n]], '')}
    </section>
    <section class="ob-zone"><h3>Recent ETL activity</h3>${receipt(auditRows, ctx.perms.includes('manage_users'))}</section>
  </div>` });
};

// ---------------------------------------------------------------- the Data Vault
function vaultFilter(section, { q, sort, status, place }) {
  const hidden = (k, v) => (v ? `<input type="hidden" name="${k}" value="${esc(v)}">` : '');
  const statusOpts = section === 'interviews'
    ? [['', 'Any status'], ...Object.entries(IV_STATUS).map(([k, [, l]]) => [k, l])]
    : [['', 'Any status'], ['mapping', 'Columns to confirm'], ['received', 'Waiting to process'], ['processed', 'Processed'], ['archived', 'Archived'], ['failed', 'Failed']];
  return `<form method="get" action="/admin/vault" class="cx-filter etl-filter">${hidden('section', section)}${hidden('place', place)}
    <label>Search<input name="q" value="${esc(q)}" placeholder="${section === 'interviews' ? 'Receipt, county, officer' : 'Title, provider, batch'}"></label>
    <label>Status<select name="status">${statusOpts.map(([k, l]) => `<option value="${k}"${k === status ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
    <label>Sort<select name="sort">${[['new', 'Newest first'], ['old', 'Oldest first'], ['provider', section === 'interviews' ? 'By county' : 'By provider'], ['rows', section === 'interviews' ? 'By officer' : 'Most rows']].map(([k, l]) => `<option value="${k}"${k === sort ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
    <button class="btn btn-ghost">Show</button>${q || status || place ? ` <a href="/admin/vault?section=${esc(section)}">Clear</a>` : ''}</form>`;
}
const byDate = (k, dir) => (a, b) => String(a[k] || '').localeCompare(String(b[k] || '')) * dir;

function interviewsPanel(ctx, { fd, tally, q, sort, status, place }) {
  if (!fd) return empty('The Field app’s store is not set up on this server, so its interviews cannot be shown here.');
  const iv = tally.interviews;
  const names = new Map((fd.officers || []).map((o) => [o.id, o.name]));
  const qq = q.toLowerCase();
  let list = fd.visits.filter((v) => !status || (v.status || 'received') === status);
  const byPlace = {}; list.forEach((v) => { byPlace[v.visit] = (byPlace[v.visit] || 0) + 1; });
  if (place) list = list.filter((v) => v.visit === place);
  if (qq) list = list.filter((v) => [v.receipt, v.county, v.place_name, v.officer_id, names.get(v.officer_id), PLACE[v.visit]].some((x) => String(x || '').toLowerCase().includes(qq)));
  list.sort(sort === 'old' ? byDate('received_at', 1) : sort === 'provider' ? (a, b) => String(a.county || '').localeCompare(String(b.county || '')) || byDate('received_at', -1)(a, b)
    : sort === 'rows' ? (a, b) => String(names.get(a.officer_id) || a.officer_id).localeCompare(String(names.get(b.officer_id) || b.officer_id)) : byDate('received_at', -1));
  const base = (pl) => '/admin/vault?section=interviews' + [pl && 'place=' + pl, status && 'status=' + status, q && 'q=' + encodeURIComponent(q), sort !== 'new' && 'sort=' + sort].filter(Boolean).map((x) => '&' + x).join('');
  const shown = list.slice(0, 500);
  return `${kpis([
    { label: 'Interviews', value: fmt(iv.n), href: '/admin/vault?section=interviews', on: !status },
    { label: 'Waiting for supervisor', value: fmt(iv.received), href: '/admin/vault?section=interviews&status=received', on: status === 'received' },
    { label: 'Accepted for NIIS', value: fmt(iv.accepted), href: '/admin/vault?section=interviews&status=accepted', on: status === 'accepted' },
    { label: 'Flagged', value: fmt(iv.flagged), href: '/admin/vault?section=interviews&status=flagged', on: status === 'flagged', hot: iv.flagged > 0 },
  ])}
  ${tabs([['', base(''), 'Every place', Object.values(byPlace).reduce((a, n) => a + n, 0)], ...Object.entries(PLACE).map(([k, l]) => [k, base(k), l, byPlace[k] || 0])], place)}
  ${vaultFilter('interviews', { q, sort, status, place })}
  ${shown.length ? `<table class="data-table cx-table etl-table"><thead><tr><th>Receipt</th><th>Place</th><th>Name or no.</th><th>County</th><th>Area</th><th>Officer</th><th>Received</th><th>Status</th></tr></thead><tbody>
    ${shown.map((v) => `<tr><td><a href="/admin/field/visits/${esc(v.client_id)}"><b class="mono etl-nowrap">${esc(v.receipt)}</b></a></td>
      <td>${esc(PLACE[v.visit] || v.visit)}</td>
      <td>${v.visit === 'home' && v.home_no ? `Home no. ${esc(v.home_no)}` : esc(v.place_name || '')}</td>
      <td>${esc(v.county || '')}</td>
      <td>${v.area ? esc(v.area === 'rural' ? 'Rural' : 'Urban') : ''}</td>
      <td>${esc(names.get(v.officer_id) || v.officer_id)}</td>
      <td class="mono muted etl-nowrap">${esc(fmtTs(v.received_at))}</td>
      <td>${ivPill(v.status)}</td></tr>`).join('')}
  </tbody></table>${list.length > shown.length ? `<p class="muted">The first ${fmt(shown.length)} of ${fmt(list.length)}. Search or filter to see the rest.</p>` : ''}`
    : empty(q || status || place ? 'No interview matches.' : 'No interviews yet. Each visit an officer finishes in the NIIS Field app comes here.')}
  <p class="cx-more"><a href="/admin/field">Field Teams</a> reviews the interviews: a county supervisor accepts each one, or flags it for the administrator.</p>`;
}

function batchesPanel(ctx, section, { batches, tally, c, q, sort, status }) {
  const t = tally[section];
  const qq = q.toLowerCase();
  let list = batches.filter((b) => b.section === section && (!status || b.status === status));
  if (qq) list = list.filter((b) => [b.ref, b.title, b.provider, b.file_name, METHOD[b.method]].some((x) => String(x || '').toLowerCase().includes(qq)));
  list.sort(sort === 'old' ? byDate('created_at', 1) : sort === 'provider' ? (a, b) => String(a.provider || '~').localeCompare(String(b.provider || '~')) || byDate('created_at', -1)(a, b)
    : sort === 'rows' ? (a, b) => (b.row_count || 0) - (a.row_count || 0) : byDate('created_at', -1));
  const other = section === 'operators' ? 'other' : 'operators';
  const back = '/admin/vault?section=' + section + [q && 'q=' + encodeURIComponent(q), status && 'status=' + status, sort !== 'new' && 'sort=' + sort].filter(Boolean).map((x) => '&' + x).join('');
  const shown = list.slice(0, 500);
  return `${kpis([
    { label: 'Batches', value: fmt(t.n), href: '/admin/vault?section=' + section, on: !status },
    { label: 'Rows of data', value: fmt(t.rows) },
    { label: 'Providers', value: fmt(t.providers), href: `/admin/vault?section=${section}&sort=provider` },
    { label: 'Waiting for Transform', value: fmt(t.waiting), href: `/admin/vault?section=${section}&status=received`, hot: t.waiting > 0 },
  ])}
  ${section === 'other' && c.pendingSubs ? `<div class="cx-demo etl-note" role="note"><b>${plural(c.pendingSubs, 'portal row')} not filed yet.</b> ${pullForm(back, 'btn-ghost')}</div>` : ''}
  ${vaultFilter(section, { q, sort, status, place: '' })}
  ${shown.length ? `<table class="data-table cx-table etl-table"><thead><tr><th>Batch</th><th>What it is</th><th>Provider</th><th>How it came in</th><th class="num">Rows</th><th>Status</th><th>Received</th><th>Section</th></tr></thead><tbody>
    ${shown.map((b) => `<tr><td><a href="/admin/intake/batch/${b.id}"><b class="mono etl-nowrap">${esc(b.ref)}</b></a></td>
      <td>${esc(b.title)}</td>
      <td>${esc(b.provider || '')}${b.signoff_at ? `<br>${pill('ok', 'Signed off')}` : ''}</td>
      <td>${esc(METHOD[b.method] || b.method)}</td>
      <td class="num mono">${fmt(b.row_count)}</td>
      <td>${bpill(b.status)}</td>
      <td class="mono muted etl-nowrap">${esc(fmtTs(b.created_at))}</td>
      <td><form method="post" action="/admin/vault/batch/${b.id}/section" class="inline-form"><input type="hidden" name="section" value="${other}"><input type="hidden" name="back" value="${esc(back)}"><button class="btn btn-sm btn-ghost">Move to ${SECTION_NAME[other]}</button></form></td></tr>`).join('')}
  </tbody></table>${list.length > shown.length ? `<p class="muted">The first ${fmt(shown.length)} of ${fmt(list.length)}. Search or filter to see the rest.</p>` : ''}`
    : empty(q || status ? 'No batch matches.' : section === 'operators'
      ? 'No operator data yet. Choose <b>Operators</b> as the Data Vault section when you add an operator’s return in Extract, or move a batch here.'
      : 'Nothing here yet. Add data in <a href="/admin/intake">Extract</a>.')}`;
}

function everythingPanel(ctx, { batches, fd, tally, c }) {
  const names = new Map(((fd && fd.officers) || []).map((o) => [o.id, o.name]));
  const items = [
    ...((fd && fd.visits) || []).slice(0, 40).map((v) => ({ at: v.received_at, section: 'interviews', href: `/admin/field/visits/${v.client_id}`, ref: v.receipt,
      what: `${PLACE[v.visit] || v.visit}${v.county ? ', ' + v.county : ''}`, from: names.get(v.officer_id) || v.officer_id, size: '1 interview', status: ivPill(v.status) })),
    ...batches.slice(0, 40).map((b) => ({ at: b.created_at, section: b.section, href: `/admin/intake/batch/${b.id}`, ref: b.ref, what: b.title, from: b.provider || METHOD[b.method] || '',
      size: plural(b.row_count || 0, 'row'), status: bpill(b.status) })),
  ].sort(byDate('at', -1)).slice(0, 20);
  return `${kpis([
    { label: 'Records stored', value: fmt(tally.records) },
    { label: 'Interviews', value: fmt(tally.interviews.n), href: '/admin/vault?section=interviews' },
    { label: 'Operator batches', value: fmt(tally.operators.n), href: '/admin/vault?section=operators' },
    { label: 'Other batches', value: fmt(tally.other.n), href: '/admin/vault?section=other' },
  ])}
  ${c.pendingSubs ? `<div class="cx-demo etl-note" role="note"><b>${plural(c.pendingSubs, 'portal row')} not filed yet.</b> ${pullForm('/admin/vault', 'btn-ghost')}</div>` : ''}
  <h2>Latest in the vault</h2>
  ${items.length ? `<table class="data-table cx-table etl-table"><thead><tr><th>Received</th><th>Section</th><th>Record</th><th>What it is</th><th>From</th><th>Size</th><th>Status</th></tr></thead><tbody>
    ${items.map((x) => `<tr><td class="mono muted etl-nowrap">${esc(fmtTs(x.at))}</td><td><a href="/admin/vault?section=${x.section}">${esc(SECTION_NAME[x.section])}</a></td>
      <td><a href="${esc(x.href)}"><b class="mono etl-nowrap">${esc(x.ref)}</b></a></td><td>${esc(x.what)}</td><td>${esc(x.from)}</td><td class="etl-nowrap">${esc(x.size)}</td><td>${x.status}</td></tr>`).join('')}
  </tbody></table>` : empty('The vault is empty. Pull data in from <a href="/admin/intake">Extract</a>.')}`;
}

exports.vault = (ctx, { section, batches, fd, tally, c, q, sort, status, place, notice }) => shell(ctx, { title: section ? `Data Vault · ${SECTION_NAME[section]}` : 'Data Vault', active: 'vault', body: `
  ${head({ kicker: 'ETL · Data Vault', title: section ? SECTION_NAME[section] : 'Data Vault',
    lede: brief(ctx, 'Every record NIIS takes in stays here, filed by section. Nothing is deleted: a batch keeps its original file and its fingerprint.', 'Every record, filed by section.'),
    actions: `${pullForm(section ? `/admin/vault?section=${section}` : '/admin/vault')}<a class="btn btn-ghost" href="/admin/intake">${icon('cloudup')} Add data</a>` })}
  ${noticeHtml(notice)}
  ${cabinet([['', '/admin/vault', 'Everything', tally.interviews.n + tally.operators.n + tally.other.n], ['interviews', '/admin/vault?section=interviews', 'Interviews', tally.interviews.n],
    ['operators', '/admin/vault?section=operators', 'Operators', tally.operators.n], ['other', '/admin/vault?section=other', 'Other', tally.other.n]], section)}
  ${section === 'interviews' ? interviewsPanel(ctx, { fd, tally, q, sort, status, place })
    : section ? batchesPanel(ctx, section, { batches, tally, c, q, sort, status })
      : everythingPanel(ctx, { batches, fd, tally, c })}` });

// ---------------------------------------------------------------- Load: the databanks
exports.load = (ctx, { code, held, cov, released, approvers, batches, show, rule, checks, indicators, domainLabels, domainOrder, notice }) => {
  const admin = ctx.perms.includes('manage_users');
  const pub = {}; cov.forEach((x) => { pub[x.indicator_code] = (pub[x.indicator_code] || 0) + Number(x.total || 0); });
  const heldBy = {}; held.forEach((v) => { (heldBy[v.indicator_code] = heldBy[v.indicator_code] || []).push(v); });
  const relBy = {}; released.forEach((r) => { relBy[r.indicator_code] = (relBy[r.indicator_code] || 0) + 1; });
  const totalPub = Object.values(pub).reduce((a, n) => a + n, 0);
  const inUse = Object.keys(heldBy).length;
  const ruleNote = `Release rule: <b>${rule === 'two_person' ? 'two people' : 'one person'}</b>.${rule === 'two_person' ? ' A value one administrator approved is released by another.' : ''}${admin ? '' : ' An administrator releases the values.'}`;

  if (code) {
    const ind = indicators.find((i) => i.code === code) || { code, name: code, unit: '' };
    const vals = heldBy[code] || [];
    const signedOff = (v) => (v.batch_ids || []).every((id) => { const b = batches.get(Number(id)); return !b || b.method === 'open_data' || b.signoff_at; });
    const years = [...new Set(vals.map((v) => v.year))].sort((a, b) => b - a);
    return shell(ctx, { title: `Databank · ${ind.name}`, active: 'load', body: `
    ${head({ kicker: 'ETL · Load · Databank', title: ind.name, lede: `${esc(domainLabels[ind.domain] || ind.domain || '')}${ind.unit ? ` · ${esc(ind.unit)}` : ''}`,
      actions: `<a class="btn btn-ghost" href="/admin/load">${icon('arrow')} Every databank</a><a class="btn btn-ghost" href="/admin/analytics?ind=${encodeURIComponent(code)}">${icon('pie')} Analytics</a>` })}
    ${noticeHtml(notice)}
    ${kpis([
      { label: 'Values held', value: fmt(vals.length), hot: vals.length > 0 },
      { label: 'Years held', value: years.length ? (years.length > 1 ? `${years[years.length - 1]}–${years[0]}` : String(years[0])) : '–' },
      { label: 'Released by NIIS', value: fmt(relBy[code] || 0) },
      { label: 'Published values', value: fmt(pub[code] || 0), href: `/admin/analytics?ind=${encodeURIComponent(code)}` },
    ])}
    ${vals.length ? `<form method="post" action="/admin/process/decide" data-cx-review data-cx-release-all="Release every value in this databank to the public data?">
      <input type="hidden" name="ids" value=""><input type="hidden" name="bank" value="${esc(code)}"><input type="hidden" name="back" value="/admin/load?ind=${esc(encodeURIComponent(code))}">
      <table class="data-table cx-table cx-review etl-table"><thead><tr><th class="cx-cb"><input type="checkbox" data-cx-all aria-label="Select all"></th><th>Place</th><th class="num">Year</th><th class="num">Value</th><th class="num">Published now</th><th>How</th><th>Checks</th><th>Approved by</th><th>Provider sign-off</th></tr></thead><tbody>
      ${vals.map((v) => `<tr><td class="cx-cb"><input type="checkbox" name="pick" value="${v.id}" aria-label="Select ${esc(placeOf(ctx._counties, v.county_id))} ${v.year}"></td>
        <td>${v.county_id == null ? '<b>Liberia</b>' : esc(placeOf(ctx._counties, v.county_id))}</td>
        <td class="num mono">${v.year}</td>
        <td class="num mono"><b>${esc(A.fmtVal(v.value, ind.unit))}</b></td>
        <td class="num mono muted">${v.published_value != null ? esc(A.fmtVal(v.published_value, ind.unit)) : ''}</td>
        <td class="muted">${esc(v.method || '')}</td>
        <td>${checkChips(v.checks, checks)}</td>
        <td>${esc(approvers.get(v.approved_by) || '')}<br><span class="muted mono etl-nowrap">${esc(fmtTs(v.approved_at))}</span></td>
        <td>${signedOff(v) ? pill('ok', 'Signed off') : pill('warn', 'Waits for sign-off (Q10)')}</td></tr>`).join('')}
      </tbody></table>
      <div class="cx-sticky"><span class="cx-picked" data-cx-picked>None selected</span>
        ${admin ? '<button class="btn btn-teal" name="action" value="release">Release to the public data</button>' : ''}<button class="btn btn-ghost" name="action" value="reopen">Back to Transform</button></div>
    </form>
    <p class="muted">${ruleNote} With none ticked, Release takes every value in this databank.</p>`
      : empty('This databank holds no values. Approve values for this indicator in <a href="/admin/process">Transform</a> and they load here.')}` });
  }

  const domains = domainOrder.filter((d) => indicators.some((i) => i.domain === d));
  const banks = (d) => indicators.filter((i) => i.domain === d && (show === 'all' || heldBy[i.code])).sort((a, b) => a.name.localeCompare(b.name));
  const box = (i) => {
    const n = (heldBy[i.code] || []).length;
    return `<li><a class="etl-box${n ? ' full' : ''}" href="/admin/load?ind=${encodeURIComponent(i.code)}">
      <span class="etl-box-label">${esc(i.name)}</span>
      <span class="etl-box-n"><b>${fmt(n)}</b> held</span>
      <span class="etl-box-pub">${fmt(pub[i.code] || 0)} published</span>
      <i class="etl-box-led" aria-hidden="true"></i><i class="etl-box-key" aria-hidden="true"></i></a></li>`;
  };
  const groups = domains.map((d) => [d, banks(d)]).filter(([, list]) => list.length);
  return shell(ctx, { title: 'Load', active: 'load', body: `
  ${head({ kicker: 'ETL · Load', title: 'Load', lede: brief(ctx, 'Each approved value loads into its indicator’s databank and stays there until it is released to the public data.', 'Approved values, held until release.'),
    actions: `<a class="btn btn-ghost" href="/admin/process?status=approved">${icon('funnel')} Approved in Transform</a>` })}
  ${noticeHtml(notice)}
  ${kpis([
    { label: 'Values held', value: fmt(held.length), hot: held.length > 0, href: '/admin/load' },
    { label: 'Databanks in use', value: `${fmt(inUse)}<span style="font-size:.45em"> of ${fmt(indicators.length)}</span>`, href: '/admin/load' },
    { label: 'Released by NIIS', value: fmt(released.length) },
    { label: 'Published values', value: fmt(totalPub), href: '/admin/analytics' },
  ])}
  ${tabs([['held', '/admin/load', 'Holding values', inUse], ['all', '/admin/load?show=all', 'Every databank', indicators.length]], show)}
  ${groups.length ? groups.map(([d, list]) => `<h2 class="etl-dom">${esc(domainLabels[d] || d)} <span class="muted">${plural(list.length, 'databank')}</span></h2>
    <ul class="etl-banks">${list.map(box).join('')}</ul>`).join('')
    : empty('No values are waiting in the databanks. Approve values in <a href="/admin/process">Transform</a> and they load here, one databank per indicator.', `<a class="btn btn-ghost" href="/admin/load?show=all">See every databank</a>`)}
  <p class="muted">${ruleNote}</p>` });
};

// the Transform page's first panel: what waits before a run (columns to confirm, interviews to review)
exports.prep = (prep) => {
  if (!prep) return '';
  const memo = [
    ...prep.mapping.map((b) => [1, `Confirm the columns of ${b.ref}: ${b.title}`, `/admin/intake/batch/${b.id}`]),
    ...(prep.interviews && prep.interviews.received ? [[prep.interviews.received, 'Interviews waiting for a county supervisor', '/admin/field?status=received']] : []),
    ...(prep.interviews && prep.interviews.flagged ? [[prep.interviews.flagged, 'Interviews flagged for the administrator', '/admin/field?status=flagged']] : []),
  ];
  if (!memo.length) return '';
  return `<section class="ob-zone"><h3>Before the run</h3><ul class="ob-memos">${memo.map(([n, l, href]) => `<li><a class="ob-memo" href="${href}"><i class="ob-pin" aria-hidden="true"></i><b>${fmt(n)}</b><span>${esc(l)}</span><em>Open ${icon('arrow')}</em></a></li>`).join('')}</ul></section>`;
};
