// staff/views.js: the Staff Room's pages (staff/room.js), in the console's look (niis/console-views.js parts) with the
// real-object pieces of public/rg/objects.css: posts as cards, the phone for messages, staff ID badges for People.
'use strict';
const K = require('../views')._kit;
const P = require('../niis/console-views')._parts;

const { esc, icon, fmt } = K;
const ROLE = { staff: 'NIIS Staff', admin: 'Administrator' };
const initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const kb = (n) => (n == null ? '' : n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const time = (s) => String(s || '').slice(11, 16);
const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
function dayLabel(iso) {   // Liberia keeps GMT all year, so the UTC date is the local date
  const d = String(iso || '').slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  const yest = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  return d === today ? 'Today' : d === yest ? 'Yesterday' : DAY.format(new Date(d + 'T12:00:00Z'));
}
const pic = (name) => `<span class="gl-pic"><img src="/img/icons/glass/${name}.webp?v=${K.ASSET_V()}" alt="" width="56" height="56" decoding="async"></span>`;
const face = (name) => `<span class="sr-face" aria-hidden="true">${esc(initials(name))}</span>`;
const fileChip = (f) => (f ? f.deleted ? '<span class="sr-file is-gone">File removed</span>'
  : `<a class="sr-file" href="/staff/files/${f.id}">${icon('doc')}<span><b>${esc(f.name)}</b><small>${esc(kb(f.size))}</small></span>${icon('download')}</a>` : '');
const folderOpts = (folders, sel = 'General') => folders.map((x) => `<option${x === sel ? ' selected' : ''}>${esc(x)}</option>`).join('');
const nameOf = (team, id, fallback = 'A former colleague') => { const u = team.find((x) => x.id === id); return u ? u.name : fallback; };

function shell(ctx, tab, { title, body, notice }) {
  const n = { timeline: ctx.staffNew || 0, messages: ctx.staffUnread || 0 };
  return P.shell(ctx, { title, active: 'staffroom', body: `
  ${P.head({ kicker: 'NIIS Staff', title: 'Staff Room', lede: K.brief(ctx, 'Where the NIIS team works together: the shared timeline, messages between colleagues, shared files and the team list.', 'The NIIS team, together.') })}
  ${P.noticeHtml(notice)}
  ${P.tabs([['timeline', '/staff', 'Timeline', n.timeline || null], ['messages', '/staff/messages', 'Messages', n.messages || null], ['files', '/staff/files', 'Shared files'], ['people', '/staff/people', 'People']], tab)}
  ${body}` });
}

// ---------------------------------------------------------------- Timeline
// the console's own work, said plainly (the audit's action names stay out of sight)
const WORK = {
  'intake.file': ['satellite', 'added data from a file'], 'intake.paste': ['satellite', 'added data by pasting cells'], 'intake.url': ['satellite', 'added data from a link'],
  'intake.open_data': ['satellite', 'imported open data'], 'intake.form': ['satellite', 'entered data by form'], 'intake.api': ['satellite', 'received data through the provider API'],
  'intake.portal': ['satellite', 'received data from the provider portal'], 'intake.commit': ['satellite', 'confirmed the columns of'],
  'batch.signoff': ['clipboard', 'signed off'], 'process.run': ['tools', 'ran the twelve quality checks'],
  'review.approve': ['tools', 'approved'], 'review.reject': ['tools', 'rejected'], release: ['globe-africa', 'released to the public data'],
  'report.generate': ['bar-chart', 'generated a report draft:'], 'report.upload': ['bar-chart', 'uploaded a report:'], 'report.publish': ['bar-chart', 'published a report:'],
  'field.visit_accept': ['pushpin', 'accepted field visit'], 'field.visit_return': ['pushpin', 'returned field visit'], 'field.visit_flag': ['pushpin', 'flagged field visit'],
  'field.officer_add': ['id-card', 'added field officer'], 'field.supervisor_set': ['id-card', 'set a county supervisor:'], 'denominators.load': ['chart-up', 'loaded population figures from'],
};
function workLine(r) {
  const [picName, verb] = WORK[r.action] || ['clipboard', r.action];
  const d = r.detail || {};
  let what = r.target ? esc(r.target) : '';
  if (r.action === 'process.run') what = d.values != null ? `: ${fmt(d.values)} values, ${fmt(d.warn || 0)} flagged` : '';
  if (/^field\.visit_/.test(r.action) && d.county) what += ` (${esc(d.county)})`;
  if (r.action === 'intake.commit' && d.rows != null) what += `, ${fmt(d.rows)} rows`;
  return { picName, html: `<b>${esc(r.user_name || 'NIIS')}</b> ${esc(verb)} ${what}` };
}

exports.timeline = (ctx, { items, team, show, before, lastSeen, folders, notice }) => {
  const me = ctx.user.id;
  const admin = ctx.perms.includes('manage_users');
  const groups = [];
  items.forEach((it) => {
    const label = dayLabel(it.at);
    if (!groups.length || groups[groups.length - 1].label !== label) groups.push({ label, items: [] });
    groups[groups.length - 1].items.push(it);
  });
  const isNew = (it) => lastSeen && String(it.at) > String(lastSeen) && (it.row.user_id !== me);
  const entry = (it) => {
    const r = it.row;
    if (it.kind === 'work') {
      const w = workLine(r);
      return `<li class="sr-item sr-work${isNew(it) ? ' is-new' : ''}">${pic(w.picName)}<p>${w.html}</p><time datetime="${esc(r.created_at)}">${esc(time(r.created_at))}</time></li>`;
    }
    const who = nameOf(team, r.user_id);
    if (it.kind === 'file') {
      return `<li class="sr-item sr-card${isNew(it) ? ' is-new' : ''}">${face(who)}<div class="sr-main">
        <div class="sr-by"><b>${esc(who)}</b> shared a file in <a href="/staff/files?folder=${encodeURIComponent(r.folder)}">${esc(r.folder)}</a><time datetime="${esc(r.created_at)}">${esc(time(r.created_at))}</time></div>
        ${r.note ? `<p class="sr-text">${esc(r.note)}</p>` : ''}${fileChip(r)}</div></li>`;
    }
    const mine = r.user_id === me;
    return `<li class="sr-item sr-card${isNew(it) ? ' is-new' : ''}">${face(who)}<div class="sr-main">
      <div class="sr-by"><b>${esc(who)}</b><time datetime="${esc(r.created_at)}">${esc(time(r.created_at))}</time>${mine || admin ? `<form method="post" action="/staff/post/${r.id}/delete" class="sr-del" data-confirm="Remove this post?"><button class="sr-delbtn" type="submit">Remove</button></form>` : ''}</div>
      <p class="sr-text">${esc(r.body)}</p>${fileChip(it.file)}
    </div></li>`;
  };
  const last = items.length ? items[items.length - 1].at : '';
  const filters = [['all', 'Everything'], ['posts', 'Posts'], ['files', 'Files'], ['work', 'NIIS work']];
  return shell(ctx, 'timeline', { title: 'Staff Room', notice, body: `
  <form method="post" action="/staff/post" enctype="multipart/form-data" class="panel sr-compose">
    ${face(ctx.user.name)}
    <label class="sr-sr" for="sr-body">Post to the team</label>
    <textarea id="sr-body" name="body" rows="2" maxlength="2000" required placeholder="Share an update with the team…"></textarea>
    <div class="sr-compose-row">
      <label class="sr-attach">${icon('doc')}<span>Attach a file</span><input type="file" name="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.jpg,.jpeg,.png,.webp,.txt"></label>
      <label class="sr-folder">Folder<select name="folder">${folderOpts(folders)}</select></label>
      <button class="btn btn-teal" type="submit">Post</button>
    </div>
  </form>
  <nav class="sr-filter" aria-label="Show">${filters.map(([k, l]) => `<a class="sr-flt" href="/staff${k === 'all' ? '' : '?show=' + k}"${k === show ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
  ${groups.length ? groups.map((g) => `<section class="sr-day"><h2 class="sr-dayh">${esc(g.label)}</h2><ol class="sr-list">${g.items.map(entry).join('')}</ol></section>`).join('')
    : P.empty(before ? 'Nothing older.' : show === 'all' ? 'Nothing on the timeline yet. Post the first update above.' : 'Nothing here yet.')}
  ${items.length >= 80 ? `<p class="sr-more"><a class="btn btn-ghost" href="/staff?${show !== 'all' ? 'show=' + show + '&' : ''}before=${encodeURIComponent(last)}">Older</a></p>` : ''}` });
};

// ---------------------------------------------------------------- Messages: the Team channel and direct conversations
exports.messages = (ctx, { team, other, thread, convo, teamUnread, files, folders, notice }) => {
  const me = ctx.user.id;
  const colleagues = team.filter((u) => u.id !== me)
    .sort((a, b) => String((convo[b.id] || {}).last || '').localeCompare(String((convo[a.id] || {}).last || '')) || a.name.localeCompare(b.name));
  const badge = (n) => (n ? `<i class="sr-count">${n > 99 ? '99+' : n}</i>` : '');
  const list = `<nav class="sr-threads" aria-label="Conversations">
    <a class="sr-thread" href="/staff/messages"${other ? '' : ' aria-current="page"'}>${pic('people')}<span><b>Team</b><small>Everyone in NIIS</small></span>${badge(other ? teamUnread : 0)}</a>
    ${colleagues.map((u) => `<a class="sr-thread" href="/staff/messages?with=${u.id}"${other && other.id === u.id ? ' aria-current="page"' : ''}>${face(u.name)}<span><b>${esc(u.name)}</b><small>${esc(ROLE[u.role] || u.role)}</small></span>${badge((convo[u.id] || {}).unread)}</a>`).join('')}
    ${colleagues.length ? '' : '<p class="muted">No colleagues yet. An administrator adds NIIS Staff accounts in Users.</p>'}
  </nav>`;
  const bubbles = thread.length ? `<div class="thread">${thread.map((m) => {
    const mine = m.sender_id === me;
    return `<div class="msg ${mine ? 'msg-user' : 'msg-admin'}"><div class="msg-head mono">${mine ? 'You' : esc(nameOf(team, m.sender_id))} · ${esc(String(m.created_at).slice(0, 16).replace('T', ' '))}</div>
      <div class="msg-body">${esc(m.body)}</div>${m.file_id ? fileChip(files.get(m.file_id)) : ''}</div>`;
  }).join('')}<span id="end"></span></div>` : `<p class="muted">${other ? `No messages with ${esc(other.name)} yet.` : 'No team messages yet.'} Write the first one below.</p>`;
  const form = `<form method="post" action="/staff/messages" enctype="multipart/form-data" class="ob-compose sr-mcompose">
    ${other ? `<input type="hidden" name="to" value="${other.id}">` : ''}
    <div class="ob-crow"><label class="ob-sr" for="ob-msg">Message</label><textarea id="ob-msg" name="body" rows="2" required maxlength="2000" placeholder="${other ? 'Write to ' + esc(other.name.split(' ')[0]) + '…' : 'Write to the team…'}"></textarea><button class="ob-sendbtn" type="submit" aria-label="Send">${icon('arrow')}</button></div>
    <div class="sr-mfile"><label class="sr-attach">${icon('doc')}<span>Attach a file</span><input type="file" name="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.jpg,.jpeg,.png,.webp,.txt"></label>
      <label class="sr-folder">Folder<select name="folder">${folderOpts(folders)}</select></label></div>
  </form>`;
  return shell(ctx, 'messages', { title: 'Messages', notice, body: `
  <div class="sr-msgs">${list}
    <div class="ob-phone"><div class="ob-pscreen"><i class="ob-notch" aria-hidden="true"></i><p class="ob-phd"><b>${other ? esc(other.name) : 'Team'}</b><small>${other ? esc(ROLE[other.role] || other.role) : 'Everyone in NIIS sees these'}</small></p>
      <div class="ob-pthread">${bubbles}</div>${form}</div></div>
  </div>` });
};

// ---------------------------------------------------------------- Shared files
exports.files = (ctx, { all, folder, team, folders, notice }) => {
  const me = ctx.user.id;
  const admin = ctx.perms.includes('manage_users');
  const count = {}; all.forEach((x) => { count[x.folder] = (count[x.folder] || 0) + 1; });
  const shown = folder ? all.filter((x) => x.folder === folder) : all;
  const rows = shown.map((x) => `<tr>
    <td><a href="/staff/files/${x.id}"><b>${esc(x.name)}</b></a>${x.note ? `<br><span class="muted">${esc(x.note)}</span>` : ''}</td>
    <td>${esc(x.folder)}</td><td>${esc(nameOf(team, x.user_id))}</td><td class="num">${esc(kb(x.size))}</td>
    <td class="mono muted">${esc(String(x.created_at).slice(0, 10))}</td>
    <td class="cx-row-actions"><a class="btn btn-sm btn-ghost" href="/staff/files/${x.id}">${icon('download')} Download</a>
      ${x.user_id === me || admin ? `<form method="post" action="/staff/files/${x.id}/delete" class="inline-form" data-confirm="Remove ${esc(x.name)} for everyone?"><button class="btn btn-sm btn-ghost" type="submit">Remove</button></form>` : ''}</td>
  </tr>`).join('');
  return shell(ctx, 'files', { title: 'Shared files', notice, body: `
  <nav class="sr-folders" aria-label="Folders">
    <a class="sr-fold" href="/staff/files"${folder ? '' : ' aria-current="page"'}><i class="sr-ftab" aria-hidden="true"></i><b>All files</b><small>${fmt(all.length)}</small></a>
    ${folders.map((x) => `<a class="sr-fold" href="/staff/files?folder=${encodeURIComponent(x)}"${x === folder ? ' aria-current="page"' : ''}><i class="sr-ftab" aria-hidden="true"></i><b>${esc(x)}</b><small>${fmt(count[x] || 0)}</small></a>`).join('')}
  </nav>
  <form method="post" action="/staff/files/upload" enctype="multipart/form-data" class="panel sr-upload">
    <h3>Share a file</h3>
    <label>File<input type="file" name="file" required accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.jpg,.jpeg,.png,.webp,.txt"></label>
    <label>Folder<select name="folder">${folderOpts(folders, folder || 'General')}</select></label>
    <label>Note<input name="note" maxlength="300" placeholder="What it is, in a few words"></label>
    <button class="btn btn-teal" type="submit">Share</button>
    <p class="muted sr-wide">Up to 4 MB: PDF, Word, Excel, CSV, PowerPoint, JPG, PNG, WebP or plain text. Every staff member and administrator can open it.</p>
  </form>
  ${shown.length ? `<div class="cx-scroll"><table class="data-table cx-table sr-ftable"><thead><tr><th>File</th><th>Folder</th><th>Shared by</th><th class="num">Size</th><th>Shared on</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
    : P.empty(folder ? `Nothing in ${esc(folder)} yet.` : 'No files shared yet.')}` });
};

// ---------------------------------------------------------------- People: every staff member and administrator, as ID badges
exports.people = (ctx, { team, notice }) => {
  const me = ctx.user.id;
  const cards = team.map((u) => `<li class="ob-badge"><i class="ob-strap" aria-hidden="true"></i><i class="ob-bclip" aria-hidden="true"></i><article class="ob-bcard">
    <p class="ob-bhd">NIIS Team</p>
    <span class="ob-bph"><span class="sr-bface" aria-hidden="true">${esc(initials(u.name))}</span></span>
    <h4 class="ob-bnm">${esc(u.name)}</h4><p class="ob-brl">${esc(ROLE[u.role] || u.role)}</p>
    <dl class="ob-bdl">
      <div class="ob-bwide"><dt>Email</dt><dd><a href="mailto:${esc(u.email)}">${esc(u.email).replace('@', '@<wbr>')}</a></dd></div>
      <div class="ob-bwide"><dt>Organization</dt><dd>${esc(u.organization || 'Not given')}</dd></div>
      <div class="ob-bwide"><dt>Supervises</dt><dd>${u.counties.length ? esc(u.counties.join(', ')) : 'No county'}</dd></div>
    </dl>
    <i class="ob-bar" aria-hidden="true"></i>
    ${u.id !== me ? `<div class="ob-bact"><a class="btn btn-sm btn-ghost" href="/staff/messages?with=${u.id}">${icon('chat')} Message</a></div>` : '<div class="ob-bact"><span class="muted">You</span></div>'}
  </article></li>`).join('');
  return shell(ctx, 'people', { title: 'People', notice, body: team.length ? `<ul class="ob-badges">${cards}</ul>` : P.empty('No staff accounts yet. An administrator adds them in Users.') });
};

exports.notReady = (ctx) => P.shell(ctx, { title: 'Staff Room', active: 'staffroom', body: `
  ${P.head({ kicker: 'NIIS Staff', title: 'Staff Room' })}
  ${P.empty('The Staff Room needs docs/sql/staff-role.sql: run it once in the Supabase SQL editor, then reload this page.')}` });
