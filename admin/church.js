// Church management screens: people directory, attendance, groups, events and messages.
// Loaded after app.js, which shares its helpers through window.APP.
{
const A = window.APP;
A.openMember = (id, preset) => openMember(id, preset);
A.openEvent = id => openEvent(id);
A.openGroup = id => openGroup(id);
const { $, esc, uid, iso, parse, addDays, today, fmtDay, fmtTime, S, put, del, api, toast, openDlg, confirmDlg, closeDlg, undoable, stat, csv, download, paint, V, queueOp, uname, descIds, BK } = A;

const STATUS_BASE = { member: 'Member', regular: 'Regular attender', visitor: 'Visitor', child: 'Child', inactive: 'Inactive' };
// Statuses are editable: built-in ones can be renamed, new ones can be added (saved with the website settings).
const stMap = () => { const S0 = A.getSite(), m = { ...STATUS_BASE }; for (const h of S0.hiddenStatuses || []) delete m[h]; for (const [k, v] of Object.entries(S0.statusLabels || {})) if (k in m && v) m[k] = v; for (const c of S0.customStatuses || []) m[c.id] = c.label; return m; };
const defaultStatus = () => { const m = stMap(); return 'member' in m ? 'member' : Object.keys(m)[0] || 'member'; };
const STATUS = new Proxy({}, { get: (_, k) => stMap()[k], ownKeys: () => Reflect.ownKeys(stMap()), has: (_, k) => k in stMap(), getOwnPropertyDescriptor: (_, k) => (k in stMap() ? { enumerable: true, configurable: true, value: stMap()[k] } : undefined) });
function manageStatuses() {
  const used = k => people().filter(m => m.status === k).length;
  const draw = () => {
    const S0 = A.getSite(), cur = stMap(), keys = Object.keys(cur), gone = (S0.hiddenStatuses || []).filter(k => STATUS_BASE[k]), dflt = defaultStatus();
    const row = k => `<div style="display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap"><input data-st="${esc(k)}" maxlength="30" value="${esc(cur[k])}" style="flex:1;min-width:140px"><span class="muted" style="font-size:13px;min-width:64px">${used(k)} ${used(k) === 1 ? 'person' : 'people'}</span>${k !== dflt && used(k) ? `<button type="button" class="btn s" data-tomem="${esc(k)}">Move to ${esc(cur[dflt])}</button>` : ''}<button type="button" class="btn s d" data-delst="${esc(k)}" ${used(k) || keys.length < 2 ? `disabled title="${keys.length < 2 ? 'Keep at least one status' : 'Move these people to another status first'}"` : ''}>Delete</button></div>`;
    return keys.map(row).join('') + `<div style="display:flex;gap:8px;margin-top:12px"><input id="stNew" maxlength="30" placeholder="New status, e.g. Youth, Leader, Moved away" style="flex:1"><button type="button" class="btn s" id="stAdd">Add</button></div>` + (gone.length ? `<p class="muted" style="margin:14px 0 6px;font-size:13px">Deleted built-in statuses</p>${gone.map(k => `<button type="button" class="btn s g" data-restore="${esc(k)}" style="margin:0 6px 6px 0">Restore ${esc(STATUS_BASE[k])}</button>`).join('')}` : '');
  };
  const save = () => { const S0 = A.getSite(), labels = {}, custom = (S0.customStatuses || []).map(c => ({ ...c })); for (const i of document.querySelectorAll('[data-st]')) { const k = i.dataset.st, v = i.value.trim(); if (!v) continue; const c = custom.find(x => x.id === k); if (c) c.label = v; else if (STATUS_BASE[k] && v !== STATUS_BASE[k]) labels[k] = v; } A.setSite({ ...S0, statusLabels: labels, customStatuses: custom }); };
  openDlg('Member statuses', '<p class="muted" style="margin:0 0 12px">Rename, add or delete statuses. You can only delete a status nobody has, and at least one must remain.</p><div id="stBox">' + draw() + '</div>', { ok: 'Save', onOk: () => { save(); toast('Statuses saved.'); const sel = document.getElementById('mSt'); if (sel) { const cur = sel.value; sel.innerHTML = '<option value="">All active</option>' + Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join(''); sel.value = cur; } A.paint(); } });
  const box = document.getElementById('stBox');
  box.onclick = e => {
    if (e.target.id === 'stAdd') { const v = document.getElementById('stNew').value.trim(); if (!v) return; if (Object.values(stMap()).some(x => x.toLowerCase() === v.toLowerCase())) { toast('That status already exists.'); return; } save(); A.setSite({ ...A.getSite(), customStatuses: [...(A.getSite().customStatuses || []), { id: 's' + Math.random().toString(36).slice(2, 8), label: v }] }); box.innerHTML = draw(); return; }
    const tm = e.target.closest('[data-tomem]'); if (tm) { const list = people().filter(m => m.status === tm.dataset.tomem), to = defaultStatus(); if (!confirm(`Change ${list.length} ${list.length === 1 ? 'person' : 'people'} to ${stMap()[to]}?`)) return; save(); list.forEach(m => put('members', { ...m, status: to })); box.innerHTML = draw(); toast('Moved.'); return; }
    const d = e.target.closest('[data-delst]');
    if (d) { const k = d.dataset.delst; save(); const S0 = A.getSite(); A.setSite(STATUS_BASE[k] ? { ...S0, hiddenStatuses: [...new Set([...(S0.hiddenStatuses || []), k])] } : { ...S0, customStatuses: (S0.customStatuses || []).filter(c => c.id !== k) }); box.innerHTML = draw(); return; }
    const r = e.target.closest('[data-restore]'); if (r) { save(); const S0 = A.getSite(); A.setSite({ ...S0, hiddenStatuses: (S0.hiddenStatuses || []).filter(x => x !== r.dataset.restore) }); box.innerHTML = draw(); }
  };
}
const DAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
const slug = t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const lc = t => String(t || '').trim().toLowerCase();
const people = () => [...S.members.values()].sort((a, b) => String(a.name).localeCompare(b.name));
const active = () => people().filter(m => m.status !== 'inactive');
const nameOf = m => [m.first, m.last].filter(Boolean).join(' ').trim() || m.name || 'Unnamed';
const clk = d => new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const chip = (cls, t) => `<span class="flag ${cls}">${esc(t)}</span>`;
const dayLabel = d => d ? fmtDay(d, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const attendanceOf = id => [...S.attendance.values()].filter(a => (a.present || []).includes(id)).sort((a, b) => b.date.localeCompare(a.date));
const groupsOf = id => [...S.groups.values()].filter(g => (g.memberIds || []).includes(id));
const services = () => String(A.getSite().attServices ?? 'Sunday service\nMidweek').split('\n').map(x => x.trim()).filter(Boolean);
const tagsOf = m => (m.tags || []);
const allTags = () => [...new Set(people().flatMap(tagsOf))].sort();
const bday = m => { const b = m.birthday; if (!/^\d{4}-\d{2}-\d{2}$/.test(b || '')) return null; return { m: +b.slice(5, 7), d: +b.slice(8, 10), y: +b.slice(0, 4) }; };
function nextBirthday(m) {
  const b = bday(m); if (!b) return null;
  const t = parse(today()); let d = new Date(t.getFullYear(), b.m - 1, b.d);
  if (d < t) d = new Date(t.getFullYear() + 1, b.m - 1, b.d);
  return { date: iso(d), days: Math.round((d - t) / 864e5), turning: b.y > 1900 ? d.getFullYear() - b.y : null };
}
const householdName = id => S.families.get(id)?.name || '';

/* ================= PEOPLE ================= */
const MB = { q: '', status: '', tag: '', tab: 'people' };
function matchQ(m, q) { q = lc(q); return !q || lc(m.name).includes(q) || lc(m.email).includes(q) || lc(m.phone).includes(q) || lc(householdName(m.familyId)).includes(q); }
function householdOpts(sel) { return `<option value="">No household</option>${[...S.families.values()].sort((a, b) => a.name.localeCompare(b.name)).map(f => `<option value="${esc(f.id)}" ${f.id === sel ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}<option value="__new">New household…</option>`; }
function openMember(id, preset = {}) {
  const isNew = !id; let m = isNew ? { id: uid('m'), first: '', last: '', email: '', phone: '', address: '', birthday: '', status: defaultStatus(), familyId: '', tags: [], notes: '', joined: today(), ...preset } : S.members.get(id);
  if (!m) return;
  let teamPhoto = m.teamPhoto || '', more = false;
  if (preset.team) m = { ...m, onTeam: true, teamOrder: m.teamOrder || [...S.members.values()].filter(x => x.onTeam).length + 1 };
  const hist = isNew ? [] : attendanceOf(m.id), gs = isNew ? [] : groupsOf(m.id);
  const fam = m.familyId ? people().filter(x => x.familyId === m.familyId && x.id !== m.id) : [];
  const cutoff = addDays(today(), -84), recent = hist.filter(a => a.date >= cutoff).length;
  openDlg(isNew ? 'Add person' : nameOf(m), `
   <div class="two"><label>First name<input name="first" required value="${esc(m.first)}" autocomplete="off"></label><label>Last name<input name="last" value="${esc(m.last)}" autocomplete="off"></label></div>
   <div class="two"><label>Email<input type="email" name="email" value="${esc(m.email)}"></label><label>Phone<input type="tel" name="phone" value="${esc(m.phone)}"></label></div>
   <div class="two"><label>Status<select name="status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === m.status ? 'selected' : ''}>${v}</option>`).join('')}</select></label><label>Birthday<input type="date" name="birthday" value="${esc(m.birthday)}"></label></div>
   <div class="two"><label>Household<select name="familyId" id="m-fam">${householdOpts(m.familyId)}</select></label><label>Joined<input type="date" name="joined" value="${esc(m.joined)}"></label></div>
   <label id="m-famnew" hidden>New household name<input name="famName" placeholder="e.g. The Brown family" value="${esc(m.last ? 'The ' + m.last + ' family' : '')}"></label>
   <label>Address<textarea name="address" rows="2">${esc(m.address)}</textarea></label>
   <label>Tags <span class="muted" style="font-weight:500">comma separated, e.g. youth, new member, elder</span><input name="tags" value="${esc(tagsOf(m).join(', '))}"></label>
   <details ${m.onTeam ? 'open' : ''}><summary style="font-weight:600;cursor:pointer;margin-bottom:8px">Meet our team page</summary>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="onTeam" ${m.onTeam ? 'checked' : ''}> Show this person on the public website</label>
    <div class="two"><label>Title<input name="teamTitle" maxlength="80" placeholder="e.g. Senior Pastor" value="${esc(m.teamTitle)}"></label><label>Order <span class="muted" style="font-weight:500">1 shows first</span><input type="number" name="teamOrder" min="1" max="99" value="${esc(m.teamOrder)}"></label></div>
    <label>Short bio<textarea name="teamBio" rows="4" maxlength="1200">${esc(m.teamBio)}</textarea></label>
    <div style="display:flex;gap:12px;align-items:center"><img id="tPhoto" alt="" width="64" height="64" style="border-radius:50%;object-fit:cover;background:#eee;${m.teamPhoto ? '' : 'display:none'}" src="${m.teamPhoto ? esc(m.teamPhoto) : ''}"><label style="flex:1">Photo <span class="muted" style="font-weight:500">optional, shrunk automatically</span><input type="file" id="tFile" accept="image/*"></label><button type="button" class="btn s g" id="tClear">Remove</button></div>
    <p class="muted" style="margin:6px 0 0;font-size:13px">Only the name, title, bio and photo are shown publicly. Email, phone and notes stay private.</p></details>
   <label>Private notes <span class="muted" style="font-weight:500">only staff can see these</span><textarea name="notes" rows="3">${esc(m.notes)}</textarea></label>
   ${isNew ? '' : `<div><div style="font-weight:600;font-size:14px;margin-bottom:6px">At a glance</div><p style="margin:0" class="muted">${hist.length ? `Last at church ${esc(dayLabel(hist[0].date))}. ${recent} time${recent === 1 ? '' : 's'} in the last 12 weeks, ${hist.length} in total.` : 'No attendance recorded yet.'}</p>
   ${gs.length ? `<p style="margin:6px 0 0">Groups: ${gs.map(g => esc(g.name)).join(', ')}</p>` : ''}
   ${fam.length ? `<p style="margin:6px 0 0">Household: ${fam.map(x => esc(nameOf(x))).join(', ')}</p>` : ''}</div>`}`,
   { ok: isNew ? 'Add person' : 'Save',
     left: (preset.team ? '<button type="submit" class="btn left" id="mMore">Save and add another</button>' : '') + (isNew ? '' : `<button type="button" class="btn d left" id="mDel">Delete</button>${m.personId && S.people.has(m.personId) ? '' : '<button type="button" class="btn" id="mVol">Also a volunteer</button>'}`),
     onOk: fd => {
       const first = fd.get('first').trim(), last = fd.get('last').trim();
       let familyId = fd.get('familyId');
       if (familyId === '__new') { const f = { id: uid('f'), name: fd.get('famName').trim() || (last ? 'The ' + last + ' family' : 'New household') }; put('families', f); familyId = f.id; }
       put('members', { ...m, first, last, name: [first, last].filter(Boolean).join(' '), email: fd.get('email').trim(), phone: fd.get('phone').trim(), status: fd.get('status'), birthday: fd.get('birthday'), joined: fd.get('joined'), familyId, address: fd.get('address').trim(), tags: fd.get('tags').split(',').map(x => x.trim()).filter(Boolean), notes: fd.get('notes').trim(), onTeam: fd.get('onTeam') === 'on', teamTitle: fd.get('teamTitle').trim(), teamBio: fd.get('teamBio').trim(), teamOrder: fd.get('teamOrder') ? +fd.get('teamOrder') : '', teamPhoto });
       if (preset.after) preset.after(m.id);
       if (more) setTimeout(addTeamMember, 50);
     } });
  const mm = $('#mMore'); if (mm) mm.onclick = () => { more = true; };
  const tf = $('#tFile'), tp = $('#tPhoto');
  tf.onchange = () => { const f = tf.files[0]; if (!f) return; const rd = new FileReader(), im = new Image();
    im.onload = () => { const n = 240, c = document.createElement('canvas'); c.width = c.height = n; const w = im.naturalWidth || im.width || n, h = im.naturalHeight || im.height || n, side = Math.min(w, h), x = (w - side) / 2, y = (h - side) / 2; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, n, n); g.drawImage(im, x, y, side, side, 0, 0, n, n); teamPhoto = c.toDataURL('image/jpeg', 0.82); tp.src = teamPhoto; tp.style.display = ''; };
    im.onerror = () => toast('That file is not an image.');
    rd.onload = () => { im.src = rd.result; }; rd.readAsDataURL(f); };
  $('#tClear').onclick = () => { teamPhoto = ''; tp.style.display = 'none'; tf.value = ''; };
  $('#m-fam').onchange = e => { $('#m-famnew').hidden = e.target.value !== '__new'; };
  const del_ = $('#mDel'); if (del_) del_.onclick = () => { closeDlg(); undoable(nameOf(m) + ' deleted.', () => { del('members', m.id); for (const g of S.groups.values()) if ((g.memberIds || []).includes(m.id)) put('groups', { ...g, memberIds: g.memberIds.filter(x => x !== m.id) }); }); };
  const vol = $('#mVol'); if (vol) vol.onclick = () => { const pid = uid('p'); put('people', { id: pid, name: nameOf(m), email: m.email, phone: m.phone, unitIds: [], blackouts: [], memberId: m.id }); put('members', { ...m, personId: pid }); closeDlg(); toast(nameOf(m) + ' added to volunteers.'); };
}
function importVolunteers() {
  const have = new Set([...S.members.values()].map(m => m.personId).filter(Boolean)), emails = new Set(people().map(m => lc(m.email)).filter(Boolean));
  let n = 0;
  for (const p of S.people.values()) {
    if (have.has(p.id) || (p.email && emails.has(lc(p.email)))) continue;
    const [first, ...rest] = String(p.name).split(' ');
    const id = uid('m'); put('members', { id, first, last: rest.join(' '), name: p.name, email: p.email || '', phone: p.phone || '', address: '', birthday: '', status: 'regular', familyId: '', tags: ['volunteer'], notes: '', joined: today(), personId: p.id }); n++;
  }
  toast(n ? n + ' volunteer' + (n === 1 ? '' : 's') + ' added to the directory.' : 'Everyone is already in the directory.');
}
const ACC = { list: null, err: '' };
async function loadAcc() { try { ACC.list = (await api('/api/admin/visitors')).visitors; ACC.err = ''; } catch (e) { ACC.err = e.message; } paint(); }
function accBody() {
  if (ACC.err) return `<div class="empty">${esc(ACC.err)}</div>`;
  if (!ACC.list) return '<div class="empty">Loading…</div>';
  if (!ACC.list.length) return '<div class="empty">No one has created a website account yet. People can do this from "Sign in" on your website.</div>';
  const opts = (v) => { const guess = people().find(m => lc(m.email) && lc(m.email) === lc(v.email)); return `<option value="">Choose a person…</option>${people().map(m => `<option value="${esc(m.id)}" ${(v.memberId || (guess && guess.id)) === m.id ? 'selected' : ''}>${esc(nameOf(m))}${m.email ? ' (' + esc(m.email) + ')' : ''}</option>`).join('')}`; };
  return `<p class="muted" style="margin:0 0 12px">People who made an account on your website. Link each account to the right person in your directory to show them their groups, serving and check-in code. Check it is really them first, because anyone can type any email address.</p>
   <div class="scroll"><table class="stack"><thead><tr><th>Account</th><th>Created</th><th>Linked to</th><th></th></tr></thead><tbody>${ACC.list.map(v => `<tr><td><b>${esc(v.name)}</b><br><small class="muted">${esc(v.email)}</small></td><td>${esc(new Date(v.created).toLocaleDateString())}</td><td><select data-vsel="${v.id}" style="min-width:200px">${opts(v)}</select></td><td style="white-space:nowrap">${v.memberId ? chip('ok', 'Linked') + ' <button type="button" class="btn s g" data-vunlink="' + v.id + '">Unlink</button>' : '<button type="button" class="btn s p" data-vlink="' + v.id + '">Link</button>'} <button type="button" class="btn s d" data-vdel="${v.id}">Delete</button></td></tr>`).join('')}</tbody></table></div>`;
}
function peopleBody() {
  if (MB.tab === 'accounts') return accBody();
  const list = people();
  if (MB.tab === 'households') {
    const fams = [...S.families.values()].sort((a, b) => a.name.localeCompare(b.name));
    return fams.length ? fams.map(f => { const ms = list.filter(m => m.familyId === f.id); return `<section class="panel" style="margin-bottom:12px"><div class="bar" style="justify-content:space-between"><h2 style="margin:0">${esc(f.name)}</h2><button type="button" class="btn s" data-fam="${esc(f.id)}">Rename</button></div>${ms.length ? ms.map(m => `<div class="ciRow"><div><b>${esc(nameOf(m))}</b> <span class="muted">${esc(STATUS[m.status] || '')}</span></div><button type="button" class="btn s g" data-m="${esc(m.id)}">Open</button></div>`).join('') : '<p class="muted" style="margin:6px 0 0">Nobody in this household yet.</p>'}</section>`; }).join('') : '<div class="empty">Households appear when you group people into a family from their profile.</div>';
  }
  const rows = list.filter(m => (!MB.status || m.status === MB.status) && (!MB.tag || tagsOf(m).includes(MB.tag)) && (MB.status || m.status !== 'inactive' || MB.q) && matchQ(m, MB.q));
  const nb = list.filter(m => m.status !== 'inactive').map(m => ({ m, b: nextBirthday(m) })).filter(x => x.b && x.b.days <= 30).sort((a, b) => a.b.days - b.b.days);
  const t = today(), monthAgo = addDays(t, -30), mo = active();
  const stats = `<div class="stats">${stat(mo.length, 'people')}${stat(list.filter(m => m.status === 'member').length, 'members')}${stat(list.filter(m => m.status === 'visitor').length, 'visitors')}${stat(list.filter(m => (m.joined || '') >= monthAgo).length, 'new in the last 30 days', true)}${stat(nb.length, 'birthdays in 30 days')}</div>`;
  const table = rows.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Name</th><th>Status</th><th>Contact</th><th>Household</th><th>Last at church</th></tr></thead><tbody>${rows.map(m => { const h = attendanceOf(m.id)[0]; return `<tr data-m="${esc(m.id)}" style="cursor:pointer"><td><b>${esc(nameOf(m))}</b>${tagsOf(m).length ? `<br><small class="muted">${esc(tagsOf(m).join(', '))}</small>` : ''}</td><td>${chip(m.status === 'member' ? 'ok' : m.status === 'visitor' ? 'warn' : m.status === 'inactive' ? 'bad' : '', STATUS[m.status] || m.status)}</td><td>${esc(m.email)}${m.email && m.phone ? '<br>' : ''}<small class="muted">${esc(m.phone)}</small></td><td>${esc(householdName(m.familyId))}</td><td>${h ? esc(dayLabel(h.date)) : '<span class="muted">—</span>'}</td></tr>`; }).join('')}</tbody></table></div>` : `<div class="empty">${list.length ? 'Nobody matches that search.' : 'Add the first person, or import your volunteers.'}</div>`;
  const bd = nb.length ? `<section class="panel" style="margin-bottom:18px"><h2 style="margin:0 0 6px">Birthdays coming up</h2>${nb.slice(0, 8).map(x => `<div class="ciRow"><span><b>${esc(nameOf(x.m))}</b>${x.b.turning ? ` turns ${x.b.turning}` : ''}</span><span class="muted">${x.b.days === 0 ? 'Today' : x.b.days === 1 ? 'Tomorrow' : esc(fmtDay(x.b.date))}</span></div>`).join('')}</section>` : '';
  return stats + bd + table;
}
V.members = {
  shell() { return `<div class="top"><div><h1>People</h1><p>Your church directory: members, regulars, visitors and households.</p></div><div class="bar"><button type="button" class="btn" id="mImp">Import volunteers</button><button type="button" class="btn" id="mExp">Export CSV</button>${A.can('settings') ? '<button type="button" class="btn" id="mStat">Statuses</button>' : ''}<button type="button" class="btn p" id="mAdd">Add person</button></div></div>
   <div class="bar" style="margin-bottom:16px"><input id="mQ" type="search" placeholder="Search name, email, phone or household" value="${esc(MB.q)}" style="flex:1;min-width:220px"><select id="mTab" style="width:auto" aria-label="View"><option value="people">People</option><option value="households">Households</option><option value="accounts">Website accounts</option></select><select id="mSt" style="width:auto" aria-label="Status"><option value="">All active</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><select id="mTag" style="width:auto" aria-label="Tag"><option value="">Any tag</option>${allTags().map(t => `<option>${esc(t)}</option>`).join('')}</select></div><div id="body"></div>`; },
  body: peopleBody,
  bind() {
    $('#mTab').value = MB.tab; $('#mSt').value = MB.status; $('#mTag').value = MB.tag;
    $('#mQ').oninput = e => { MB.q = e.target.value; paint(); };
    $('#mTab').onchange = e => { MB.tab = e.target.value; if (MB.tab === 'accounts') loadAcc(); paint(); };
    if (MB.tab === 'accounts') loadAcc();
    if ($('#mStat')) $('#mStat').onclick = manageStatuses;
    $('#mSt').onchange = e => { MB.status = e.target.value; paint(); };
    $('#mTag').onchange = e => { MB.tag = e.target.value; paint(); };
    $('#mAdd').onclick = () => openMember(null);
    $('#mImp').onclick = importVolunteers;
    $('#mExp').onclick = () => download('people.csv', csv([['First name', 'Last name', 'Status', 'Email', 'Phone', 'Birthday', 'Household', 'Address', 'Tags', 'Joined']].concat(people().map(m => [m.first, m.last, STATUS[m.status], m.email, m.phone, m.birthday, householdName(m.familyId), m.address, tagsOf(m).join('; '), m.joined]))));
    $('#body').onclick = async e => {
      const vl = e.target.closest('[data-vlink],[data-vunlink],[data-vdel]');
      if (vl) {
        const id = vl.dataset.vlink || vl.dataset.vunlink || vl.dataset.vdel;
        try {
          if (vl.dataset.vdel) { if (!confirm('Delete this website account? They can create a new one.')) return; await api('/api/admin/visitors/' + id, { method: 'DELETE' }); }
          else { const memberId = vl.dataset.vlink ? document.querySelector(`[data-vsel="${id}"]`).value : ''; if (vl.dataset.vlink && !memberId) { toast('Choose a person to link first.'); return; } await api('/api/admin/visitors/' + id + '/link', { method: 'POST', body: JSON.stringify({ memberId }) }); toast(memberId ? 'Account linked.' : 'Account unlinked.'); }
          loadAcc();
        } catch (err) { toast(err.message); }
        return;
      }
      const r = e.target.closest('[data-m]'); if (r) return openMember(r.dataset.m);
      const f = e.target.closest('[data-fam]'); if (f) { const fam = S.families.get(f.dataset.fam); openDlg('Rename household', `<label>Household name<input name="n" required value="${esc(fam.name)}"></label>`, { ok: 'Save', left: '<button type="button" class="btn d left" id="fDel">Delete household</button>', onOk: fd => put('families', { ...fam, name: fd.get('n').trim() }) }); $('#fDel').onclick = () => { closeDlg(); for (const m of S.members.values()) if (m.familyId === fam.id) put('members', { ...m, familyId: '' }); del('families', fam.id); }; }
    };
  }
};

/* ================= EDIT WEBSITE ================= */
const WS = { page: '/' };
const WSPAGES = [['/', 'Home'], ['/ministries', 'Ministries'], ['/serve', 'Serve'], ['/team', 'Our team'], ['/events', 'Events'], ['/groups', 'Groups'], ['/give', 'Give']];
V.website = {
  shell() {
    const S0 = A.getSite(), f = (k, v) => esc(S0[k] ?? v ?? '');
    return `<div class="top"><div><h1>Edit website</h1><p>Change your church's details and see the public site update beside them.</p></div><div class="bar"><a class="btn" id="wsOpen" href="/" target="_blank" rel="noopener" style="text-decoration:none">Open in new tab</a></div></div>
    <div class="wsgrid"><div>
     <form class="panel" id="wsForm"><h2>Church details</h2><div class="form">
      <label>Church name<input name="name" required maxlength="80" value="${f('name')}"></label>
      <label>Tagline <span class="muted" style="font-weight:500">the line under the name on the home page</span><input name="tagline" maxlength="140" value="${f('tagline')}"></label>
      <label>About us<textarea name="about" rows="5" maxlength="1500">${f('about')}</textarea></label>
      <label>Service times <span class="muted" style="font-weight:500">one per line</span><textarea name="services" rows="3" maxlength="500">${f('services')}</textarea></label>
      <label>Address<textarea name="address" rows="2" maxlength="300">${f('address')}</textarea></label>
      <div class="two"><label>Public email<input type="email" name="email" maxlength="120" value="${f('email')}"></label><label>Public phone<input type="tel" name="phone" maxlength="40" value="${f('phone')}"></label></div>
      <div><button type="submit" class="btn p">Save and refresh preview</button></div></div></form>
     <section class="panel" style="margin-top:16px"><h2>Logo and banner</h2><p class="muted" style="margin:0 0 12px">The logo shows in the website header and footer, the admin menu, sign-in pages, check-in pages and the browser tab. The banner is the picture behind the home page and every page heading.</p>
      <div id="brandBox"><span class="muted">Loading…</span></div></section>
     <section class="panel" style="margin-top:16px"><h2>Arrange pages</h2><p class="muted" style="margin:0 0 10px">Use the arrows to reorder. The eye shows or hides.</p><div id="lay"></div></section>
     <section class="panel" style="margin-top:16px"><h2>Other pages</h2><p class="muted" style="margin:0 0 10px">These are edited where the information lives.</p>
      <div class="bar"><a class="btn s" href="#ministries">Ministries</a><a class="btn s" href="#team">Our team</a><a class="btn s" href="#events">Events</a><a class="btn s" href="#groups">Groups</a><a class="btn s" href="#giving">Giving page</a></div></section>
    </div><div><div class="bar no-print" style="margin-bottom:8px"><select id="wsPage" aria-label="Preview page" style="width:auto">${WSPAGES.map(([p, t]) => `<option value="${p}">${t}</option>`).join('')}</select><button type="button" class="btn s" id="wsReload">Refresh</button></div>
     <div class="wsprev"><iframe id="wsFrame" title="Preview of your website" src="${esc(WS.page)}"></iframe></div></div></div>`;
  },
  body() { return ''; },
  bind() {
    const brandUI = async known => {
      let b = known || { logo: '', banner: '', bannerEvents: '' }; if (!known) try { b = await A.api('/api/admin/brand'); } catch {}
      const box = $('#brandBox'); if (!box) return;
      const blk = (k, title, hint, prev) => `<div style="margin-bottom:16px"><div style="font-weight:600;margin-bottom:6px">${title} <span class="muted" style="font-weight:500">${hint}</span></div><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">${b[k] ? `<img src="${esc(b[k])}" alt="" style="${prev};background:#f3eee9;border-radius:10px;object-fit:contain">` : '<span class="muted">None yet</span>'}<label class="btn s" style="cursor:pointer;margin:0">${b[k] ? 'Replace' : 'Upload'}<input type="file" accept="image/png,image/jpeg,image/webp" data-up="${k}" hidden></label>${b[k] ? `<button type="button" class="btn s g" data-rm="${k}">Remove</button>` : ''}</div></div>`;
      box.innerHTML = blk('logo', 'Logo', 'square or wide, transparent PNG is best', 'height:64px;max-width:200px') + blk('banner', 'Banner', 'a wide photo, about 1600 × 600 (home page and other pages)', 'height:80px;max-width:100%') + blk('bannerEvents', 'Events page banner', 'a wide photo for the Events page only', 'height:80px;max-width:100%');
      const save = nb => { b = { ...b, ...nb }; A.queueOp('settings', 'brand', { id: 'brand', logo: b.logo || '', banner: b.banner || '', bannerEvents: b.bannerEvents || '', icon16: b.icon16 || '', icon32: b.icon32 || '', icon192: b.icon192 || '', icon512: b.icon512 || '', v: Date.now() }); brandUI(b); toast('Saved.'); setTimeout(() => window.refreshBrand && window.refreshBrand(), 600); setTimeout(() => $('#wsReload') && $('#wsReload').click(), 700); };
      box.onchange = e => {
        const inp = e.target.closest('[data-up]'); if (!inp || !inp.files[0]) return;
        const kind = inp.dataset.up, fr = new FileReader();
        fr.onload = () => {
          const im = new Image();
          im.onerror = () => toast('That file is not a picture we can read.');
          im.onload = () => {
            const w = im.naturalWidth, h = im.naturalHeight, max = kind === 'logo' ? 320 : 1600, sc = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(w * sc)); c.height = Math.max(1, Math.round(h * sc));
            const g = c.getContext('2d'); if (kind !== 'logo') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); } g.drawImage(im, 0, 0, c.width, c.height);
            let out = kind === 'logo' ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.82);
            if (kind === 'logo' && out.length > 300000) out = c.toDataURL('image/webp', 0.9);
            for (let q = 0.7; out.length > 450000 && q > 0.3; q -= 0.1) out = c.toDataURL('image/jpeg', q);
            if (out.length > 550000) return toast('That picture is too large. Try a smaller one.');
            const ic = {};
            if (kind === 'logo') for (const n of [16, 32, 192, 512]) { const k = document.createElement('canvas'); k.width = k.height = n; const x = k.getContext('2d'); x.fillStyle = '#3d0f22'; x.fillRect(0, 0, n, n); const f = Math.min(n * 0.62 / im.naturalWidth, n * 0.62 / im.naturalHeight), dw = im.naturalWidth * f, dh = im.naturalHeight * f; x.drawImage(im, (n - dw) / 2, (n - dh) / 2, dw, dh); ic['icon' + n] = k.toDataURL('image/png'); }
            save({ [kind]: out, ...ic });
          };
          im.src = fr.result;
        };
        fr.readAsDataURL(inp.files[0]);
      };
      box.onclick = e => { const r = e.target.closest('[data-rm]'); if (r) save(r.dataset.rm === 'logo' ? { logo: '', icon16: '', icon32: '', icon192: '', icon512: '' } : { [r.dataset.rm]: '' }); };
    };
    brandUI();
    const HN = { hero: 'Welcome banner', welcome: 'Welcome cards', mission: 'Our mission', serve: 'Serve this week', ministries: 'Find your people (ministries)', watch: 'Watch online', team: 'Meet our team', life: 'Life together', testi: 'What people say', partner: 'Partner with us', faq: 'Common questions', connect: 'Connect and grow', loop: 'Stay in the loop', contact: 'Contact us', visit: 'Plan your visit' }, MN = { home: 'Home', ministries: 'Ministries', serve: 'Serve', team: 'Our team', events: 'Events', groups: 'Groups', give: 'Give', visit: 'Plan a visit' };
    const fix = (v, all) => [...new Set([...(v || []).filter(x => all.includes(x)), ...all])];
    const drawLay = () => {
      const S0 = A.getSite(), H = fix(S0.homeOrder, Object.keys(HN)), M = fix(S0.menuOrder, Object.keys(MN)), hh = S0.homeHidden || [], mh = S0.menuHidden || [];
      const row = (grp, k, name, hid, first, last, lock) => `<div data-k="${k}" style="display:flex;align-items:center;gap:6px;padding:6px 0;border-bottom:1px solid var(--line,#eee);${hid ? 'opacity:.5' : ''}">${A.GRIP}<span style="flex:1;font-weight:600">${esc(name)}</span><button type="button" class="btn s g" data-lay="${grp}" data-k="${k}" data-d="-1" ${first ? 'disabled' : ''} aria-label="Move ${esc(name)} up">↑</button><button type="button" class="btn s g" data-lay="${grp}" data-k="${k}" data-d="1" ${last ? 'disabled' : ''} aria-label="Move ${esc(name)} down">↓</button>${lock ? '<span style="width:44px"></span>' : `<button type="button" class="btn s g" data-lay="${grp}" data-k="${k}" data-d="0" aria-label="${hid ? 'Show' : 'Hide'} ${esc(name)}">${hid ? 'Show' : 'Hide'}</button>`}</div>`;
      $('#lay').innerHTML = `<h3 style="margin:0 0 4px;font-size:15px">Home page sections</h3><div id="layHome">${H.map((k, i) => row('home', k, HN[k], hh.includes(k), i === 0, i === H.length - 1, k === 'hero')).join('')}</div><h3 style="margin:16px 0 4px;font-size:15px">Menu and app tabs</h3><div id="layMenu">${M.map((k, i) => row('menu', k, MN[k], mh.includes(k), i === 0, i === M.length - 1, k === 'home')).join('')}</div><p style="margin:12px 0 0"><button type="button" class="btn s g" id="layReset">Reset to default</button></p>`;
      A.sortable($('#layHome'), o => { A.setSite({ ...A.getSite(), homeOrder: o }); drawLay(); setTimeout(go, 700); });
      A.sortable($('#layMenu'), o => { A.setSite({ ...A.getSite(), menuOrder: o }); drawLay(); setTimeout(go, 700); });
    };
    drawLay();
    $('#lay').onclick = e => {
      if (e.target.id === 'layReset') { A.setSite({ ...A.getSite(), homeOrder: [], homeHidden: [], menuOrder: [], menuHidden: [] }); drawLay(); toast('Layout reset.'); setTimeout(go, 700); return; }
      const b = e.target.closest('[data-lay]'); if (!b) return;
      const S0 = A.getSite(), g = b.dataset.lay, k = b.dataset.k, d = +b.dataset.d, oK = g === 'home' ? 'homeOrder' : 'menuOrder', hK = g === 'home' ? 'homeHidden' : 'menuHidden';
      const list = fix(S0[oK], Object.keys(g === 'home' ? HN : MN)), n = { ...S0 };
      if (d === 0) { const h = new Set(S0[hK] || []); h.has(k) ? h.delete(k) : h.add(k); n[hK] = [...h]; }
      else { const i = list.indexOf(k), j = i + d; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; n[oK] = list; }
      A.setSite(n); drawLay(); setTimeout(go, 700);
    };
    const fr = $('#wsFrame'), go = () => { fr.src = WS.page + (WS.page.includes('?') ? '&' : '?') + '_=' + Date.now(); $('#wsOpen').href = WS.page; };
    $('#wsPage').value = WS.page; $('#wsPage').onchange = e => { WS.page = e.target.value; go(); };
    $('#wsReload').onclick = go;
    $('#wsForm').onsubmit = e => { e.preventDefault(); A.setSite({ ...A.getSite(), ...Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, String(v).trim()])), id: 'site', sample: false }); toast('Saved.'); setTimeout(go, 700); };
  }
};

/* ================= TEAM PAGE ================= */
function addTeamMember() {
  const rest = people().filter(m => !m.onTeam);
  openDlg('Add to Meet our team', `<label>Who?<select name="who"><option value="__new">New person…</option>${rest.map(m => `<option value="${esc(m.id)}">${esc(nameOf(m))}</option>`).join('')}</select></label><p class="muted" style="margin:0">Pick someone already in your directory, or add a new person. You will set their title, bio and photo next.</p>`,
    { ok: 'Next', onOk: fd => { const who = fd.get('who'); setTimeout(() => openMember(who === '__new' ? null : who, who === '__new' ? { status: 'regular', team: true } : { team: true }), 0); } });
}
V.team = {
  shell() { return `<div class="top"><div><h1>Meet our team</h1><p>The people shown on your public Our team page.</p></div><div class="bar"><a class="btn" href="/team" target="_blank" rel="noopener" style="text-decoration:none">View page</a><button type="button" class="btn p" id="tAdd">Add more people</button></div></div><div id="body"></div>`; },
  body() {
    const list = people().filter(m => m.onTeam).sort((a, b) => (+a.teamOrder || 99) - (+b.teamOrder || 99) || a.name.localeCompare(b.name));
    return list.length ? `<div class="scroll"><table class="stack"><thead><tr><th></th><th>Name</th><th>Title</th><th>Order</th><th>Move</th><th></th></tr></thead><tbody>${list.map(m => `<tr data-m="${esc(m.id)}" data-k="${esc(m.id)}" style="cursor:pointer"><td style="width:56px;white-space:nowrap">${A.GRIP}${m.teamPhoto ? `<img src="${esc(m.teamPhoto)}" alt="" width="40" height="40" style="border-radius:50%;object-fit:cover">` : `<span class="av" style="--c:${A.pcolor(m.id)}">${esc(A.initials(m.name))}</span>`}</td><td><b>${esc(nameOf(m))}</b></td><td>${esc(m.teamTitle)}</td><td>${esc(m.teamOrder || '')}</td><td style="white-space:nowrap"><button type="button" class="btn s g" data-mv="${esc(m.id)}" data-d="-1" aria-label="Move up">↑</button> <button type="button" class="btn s g" data-mv="${esc(m.id)}" data-d="1" aria-label="Move down">↓</button></td><td><button type="button" class="btn s g" data-off="${esc(m.id)}">Remove from page</button></td></tr>`).join('')}</tbody></table></div><p style="margin-top:14px"><button type="button" class="btn p" id="tAdd2">+ Add more</button></p>` : '<div class="empty">Nobody is on the team page yet. Add your pastors, elders and leaders.</div><p style="text-align:center"><button type="button" class="btn p" id="tAdd2">+ Add more</button></p>';
  },
  bind() {
    $('#tAdd').onclick = addTeamMember;
    if (new URLSearchParams(location.search).has('addteam')) { history.replaceState(null, '', '/admin#team'); setTimeout(addTeamMember, 300); }
    if (!$('#body')._sort) { $('#body')._sort = 1; A.sortable($('#body'), ord => ord.forEach((id, n) => { const m = S.members.get(id); if (m && +m.teamOrder !== n + 1) put('members', { ...m, teamOrder: n + 1 }); })); }
    $('#body').onclick = e => {
      if (e.target.closest('#tAdd2')) return addTeamMember();
      if (e.target.closest('[data-grip]')) return;
      const mv = e.target.closest('[data-mv]');
      if (mv) { e.stopPropagation(); const list = people().filter(m => m.onTeam).sort((a, b) => (+a.teamOrder || 99) - (+b.teamOrder || 99) || a.name.localeCompare(b.name)), i = list.findIndex(m => m.id === mv.dataset.mv), j = i + +mv.dataset.d; if (i < 0 || j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; list.forEach((m, n) => { if (+m.teamOrder !== n + 1) put('members', { ...m, teamOrder: n + 1 }); }); return; }
      const off = e.target.closest('[data-off]'); if (off) { const m = S.members.get(off.dataset.off); undoable(nameOf(m) + ' removed from the team page.', () => put('members', { ...m, onTeam: false })); return; }
      const r = e.target.closest('[data-m]'); if (r) openMember(r.dataset.m, { team: true });
    };
  }
};

/* ================= ATTENDANCE ================= */
const AT = { date: today(), service: '', q: '', stream: null, timer: 0 };
const attId = (d, s) => 'a-' + d + '-' + slug(s);
const attDoc = (d, s) => S.attendance.get(attId(d, s)) || { id: attId(d, s), date: d, service: s, present: [] };
function togglePresent(mid) {
  const d = attDoc(AT.date, AT.service), has = d.present.includes(mid);
  put('attendance', { ...d, present: has ? d.present.filter(x => x !== mid) : [...d.present, mid] });
}
function stopAtCam() { clearInterval(AT.timer); AT.timer = 0; if (AT.stream) { AT.stream.getTracks().forEach(t => t.stop()); AT.stream = null; } const v = $('#atVid'); if (v) { v.srcObject = null; v.hidden = true; } }
addEventListener('hashchange', stopAtCam);
let atLast = '', atLastAt = 0;
async function atScan(text) {
  text = String(text || '').trim(); if (!text || (text === atLast && Date.now() - atLastAt < 4000)) return; atLast = text; atLastAt = Date.now();
  const r = $('#atRes');
  try { const d = await api('/api/admin/attend/scan', { method: 'POST', body: JSON.stringify({ token: text, date: AT.date, service: AT.service }) }); r.className = 'ok'; r.textContent = d.already ? d.name + ' was already marked present.' : d.name + ' is marked present.'; }
  catch (e) { r.className = 'bad'; r.textContent = e.message; }
  r.hidden = false;
}
async function startAtCam() {
  if (!('BarcodeDetector' in window)) { toast('This browser cannot scan with the camera. Use a handheld scanner, or search by name.'); return; }
  try {
    const det = new BarcodeDetector({ formats: ['qr_code'] }); AT.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const v = $('#atVid'); v.srcObject = AT.stream; v.hidden = false; await v.play();
    AT.timer = setInterval(async () => { try { const r = await det.detect(v); if (r[0]) atScan(r[0].rawValue); } catch {} }, 400);
  } catch { stopAtCam(); toast('Could not open the camera. Check the browser permission.'); }
}
function attBody() {
  const doc = attDoc(AT.date, AT.service), here = new Set(doc.present);
  const mine = [...S.attendance.values()].filter(a => a.service === AT.service).sort((a, b) => a.date.localeCompare(b.date));
  const last12 = mine.filter(a => a.date >= addDays(AT.date, -84) && a.date <= AT.date);
  const avg = last12.length ? Math.round(last12.reduce((n, a) => n + a.present.length, 0) / last12.length) : 0;
  const prev = mine.filter(a => a.date < AT.date).pop();
  const vis = doc.present.filter(id => S.members.get(id)?.status === 'visitor').length;
  const stats = `<div class="stats">${stat(doc.present.length, 'here on ' + fmtDay(AT.date, { month: 'short', day: 'numeric' }), true)}${stat(vis, 'visitors')}${stat(prev ? prev.present.length : '—', 'at the previous one')}${stat(avg || '—', 'average, last 12 weeks')}</div>`;
  const q = lc(AT.q), list = (q ? people().filter(m => matchQ(m, q)) : active()).slice(0, 400);
  const rows = list.map(m => `<div class="ciRow"><div><b>${esc(nameOf(m))}</b> ${m.status === 'visitor' ? chip('warn', 'Visitor') : ''}<br><small class="muted">${esc(householdName(m.familyId))}</small></div>${here.has(m.id) ? `<button type="button" class="btn s" data-here="${esc(m.id)}" style="background:#e3f4ea;color:#14633a">Here ✓</button>` : `<button type="button" class="btn s p" data-here="${esc(m.id)}">Mark here</button>`}</div>`).join('');
  const cols = [...Array(Math.max(0, 12 - last12.length)).fill(null), ...last12.slice(-12)], top = Math.max(1, ...last12.map(x => x.present.length));
  const bars = last12.length ? `<div class="scroll"><div class="chart">${cols.map(a => a ? `<div title="${esc(fmtDay(a.date))}: ${a.present.length}"><i class="v" style="height:${a.present.length / top * 100}%"></i></div>` : '<div></div>').join('')}</div><div class="axis">${cols.map(a => `<span>${a ? esc(fmtDay(a.date, { month: 'numeric', day: 'numeric' })) : ''}</span>`).join('')}</div></div>` : '<div class="empty">Attendance history will appear here.</div>';
  const cut = addDays(AT.date, -28);
  const away = active().filter(m => (m.status === 'member' || m.status === 'regular')).map(m => ({ m, h: attendanceOf(m.id)[0] })).filter(x => x.h && x.h.date < cut).sort((a, b) => b.h.date.localeCompare(a.h.date)).slice(0, 15);
  return stats + `<section style="margin-bottom:24px"><div class="sh"><h2>Attendance over time</h2><span class="muted" style="font-size:14px">${esc(AT.service)}</span></div>${bars}</section>
   <div class="two2"><section><div class="sh"><h2>Who is here</h2></div>${rows || '<div class="empty">Nobody found.</div>'}</section>
   <section><div class="sh"><h2>Not seen in 4+ weeks</h2></div>${away.length ? away.map(x => `<div class="ciRow"><span><b>${esc(nameOf(x.m))}</b><br><small class="muted">${esc(x.m.phone || x.m.email)}</small></span><span class="muted">${esc(dayLabel(x.h.date))}</span></div>`).join('') : '<p class="muted">Everyone who comes regularly has been seen recently.</p>'}</section></div>`;
}
V.attendance = {
  shell() {
    const sv = services(); if (!AT.service || !sv.includes(AT.service)) AT.service = sv[0] || 'Sunday service';
    return `<div class="top"><div><h1>Attendance</h1><p>Mark who came to a service or meeting.</p></div><div class="bar"><a class="btn" href="#badges" id="atBadges" style="text-decoration:none">Print QR badges</a><button type="button" class="btn" id="atExp">Export CSV</button><button type="button" class="btn p" id="atVisitor">New visitor</button></div></div>
    <div class="bar" style="margin-bottom:14px"><input type="date" id="atDate" value="${esc(AT.date)}" max="${esc(today())}" style="width:auto"><select id="atSvc" style="width:auto">${services().map(s => `<option ${s === AT.service ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select><button type="button" class="btn s g" id="atEdit">Edit services</button><input id="atQ" type="search" placeholder="Search by name" value="${esc(AT.q)}" style="flex:1;min-width:180px"></div>
    <section class="panel" style="margin-bottom:18px"><h2 style="margin:0 0 4px">Scan a QR badge</h2><form id="atForm" class="bar"><input id="atCode" placeholder="Handheld scanner or paste a link" autocomplete="off" style="flex:1;min-width:220px"><button type="submit" class="btn p">Mark present</button><button type="button" class="btn" id="atCam">Use camera</button></form><video id="atVid" hidden playsinline muted></video><p id="atRes" hidden role="status" style="margin:12px 0 0;padding:12px 14px;border-radius:12px;font-weight:700"></p></section><div id="body"></div>`;
  },
  body: attBody,
  bind() {
    stopAtCam();
    $('#atDate').onchange = e => { AT.date = e.target.value || today(); paint(); };
    $('#atSvc').onchange = e => { AT.service = e.target.value; paint(); };
    $('#atBadges').onclick = () => { BK.kind = 'members'; };
    $('#atEdit').onclick = () => openDlg('Services and meetings', `<label>One per line<textarea name="s" rows="5">${esc(services().join('\n'))}</textarea></label>`, { ok: 'Save', onOk: fd => { A.setSite({ ...A.getSite(), attServices: fd.get('s').trim() }); } });
    $('#atForm').onsubmit = e => { e.preventDefault(); const i = $('#atCode'); atScan(i.value); i.value = ''; i.focus(); };
    $('#atCam').onclick = startAtCam;
    $('#atVisitor').onclick = () => openMember(null, { status: defaultStatus(), after: id => { const d = attDoc(AT.date, AT.service); put('attendance', { ...d, present: [...new Set([...d.present, id])] }); } });
    $('#atExp').onclick = () => { const rows = [...S.attendance.values()].sort((a, b) => a.date.localeCompare(b.date)).flatMap(a => a.present.map(id => { const m = S.members.get(id); return [a.date, a.service, m ? nameOf(m) : '(removed)', m ? STATUS[m.status] : '']; })); download('attendance.csv', csv([['Date', 'Service', 'Person', 'Status']].concat(rows))); };
    $('#atQ').oninput = e => { AT.q = e.target.value; paint(); };
    $('#body').onclick = e => { const b = e.target.closest('[data-here]'); if (b) togglePresent(b.dataset.here); };
  }
};

/* ================= GROUPS ================= */
const memberPicks = (sel, q) => people().filter(m => m.status !== 'inactive' && (!q || matchQ(m, q))).slice(0, 150).map(m => `<label style="display:flex;gap:8px;align-items:center;padding:4px 0"><input type="checkbox" name="mem" value="${esc(m.id)}" ${sel.has(m.id) ? 'checked' : ''}>${esc(nameOf(m))}</label>`).join('') || '<span class="muted">Nobody found.</span>';
function openGroup(id) {
  const isNew = !id, g = isNew ? { id: uid('g'), name: '', description: '', leaderId: '', day: '', time: '', place: '', open: false, memberIds: [], requests: [] } : S.groups.get(id);
  if (!g) return;
  const sel = new Set(g.memberIds || []);
  const reqs = (gg) => (gg.requests || []).map(r => `<div class="ciRow"><div><b>${esc(r.name)}</b><br><small class="muted">${esc(r.email)} ${esc(r.phone || '')}</small>${r.message ? `<br><small>${esc(r.message)}</small>` : ''}</div><div style="display:flex;gap:6px"><button type="button" class="btn s p" data-ok="${esc(r.id)}">Add</button><button type="button" class="btn s g" data-no="${esc(r.id)}">Dismiss</button></div></div>`).join('');
  openDlg(isNew ? 'New group' : g.name, `
   <label>Group name<input name="name" required value="${esc(g.name)}"></label>
   <label>Description<textarea name="description" rows="3">${esc(g.description)}</textarea></label>
   <div class="two"><label>Leader<select name="leaderId"><option value="">No leader yet</option>${people().map(m => `<option value="${esc(m.id)}" ${m.id === g.leaderId ? 'selected' : ''}>${esc(nameOf(m))}</option>`).join('')}</select></label><label>Meets<select name="day"><option value="">Choose a day</option>${DAYS.map(d => `<option ${d === g.day ? 'selected' : ''}>${d}</option>`).join('')}</select></label></div>
   <div class="two"><label>Time<input type="time" name="time" value="${esc(g.time)}"></label><label>Where<input name="place" value="${esc(g.place)}"></label></div>
   <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="open" ${g.open ? 'checked' : ''}> Show on the website and accept requests to join</label>
   ${(g.requests || []).length ? `<div id="gReqs"><div style="font-weight:600;font-size:14px;margin-bottom:6px">Requests to join</div>${reqs(g)}</div>` : ''}
   <div><div style="font-weight:600;font-size:14px;margin-bottom:6px">Members <span class="muted" id="gCount" style="font-weight:500"></span></div><input type="search" id="gQ" placeholder="Search people" style="margin-bottom:6px"><div id="gList" style="max-height:220px;overflow:auto">${memberPicks(sel, '')}</div></div>`,
   { ok: isNew ? 'Create group' : 'Save', left: isNew ? '' : '<button type="button" class="btn d left" id="gDel">Delete</button><button type="button" class="btn left" id="gMsg">Message group</button>',
     onOk: fd => { put('groups', { ...(S.groups.get(g.id) || g), name: fd.get('name').trim(), description: fd.get('description').trim(), leaderId: fd.get('leaderId'), day: fd.get('day'), time: fd.get('time'), place: fd.get('place').trim(), open: fd.get('open') === 'on', memberIds: [...sel] }); } });
  const cnt = () => { $('#gCount').textContent = '(' + sel.size + ')'; }; cnt();
  $('#gList').onchange = e => { e.target.checked ? sel.add(e.target.value) : sel.delete(e.target.value); cnt(); };
  $('#gQ').oninput = e => { $('#gList').innerHTML = memberPicks(sel, e.target.value); };
  const gr = $('#gReqs'); if (gr) gr.onclick = e => {
    const ok = e.target.closest('[data-ok]'), no = e.target.closest('[data-no]'), cur = S.groups.get(g.id); if (!cur) return;
    const rid = (ok || no)?.dataset.ok || (ok || no)?.dataset.no; const r = (cur.requests || []).find(x => x.id === rid); if (!r) return;
    let next = { ...cur, requests: cur.requests.filter(x => x.id !== rid) };
    if (ok) { let m = people().find(x => r.email && lc(x.email) === lc(r.email)); if (!m) { const [first, ...rest] = r.name.split(' '); m = { id: uid('m'), first, last: rest.join(' '), name: r.name, email: r.email, phone: r.phone || '', address: '', birthday: '', status: defaultStatus(), familyId: '', tags: [], notes: 'Asked to join ' + cur.name, joined: today() }; put('members', m); } next.memberIds = [...new Set([...(cur.memberIds || []), m.id])]; sel.add(m.id); cnt(); $('#gList').innerHTML = memberPicks(sel, $('#gQ').value); }
    put('groups', next); e.target.closest('.ciRow').remove();
  };
  const d = $('#gDel'); if (d) d.onclick = () => { closeDlg(); undoable('Group deleted.', () => del('groups', g.id)); };
  const mg = $('#gMsg'); if (mg) mg.onclick = () => { MSG.aud = 'group:' + g.id; closeDlg(); location.hash = '#messages'; };
}
V.groups = {
  shell() { return `<div class="top"><div><h1>Groups</h1><p>Small groups, classes and teams that meet during the week.</p></div><div class="bar"><button type="button" class="btn p" id="gAdd">New group</button></div></div><div id="body"></div>`; },
  body() {
    const gs = [...S.groups.values()].sort((a, b) => a.name.localeCompare(b.name));
    return gs.length ? `<div class="gridc">${gs.map(g => { const l = S.members.get(g.leaderId); return `<button type="button" class="panel gcard" data-g="${esc(g.id)}"><h2 style="margin:0 0 4px">${esc(g.name)}</h2><p class="muted" style="margin:0 0 8px">${esc([g.day, g.time && fmtTime(g.time), g.place].filter(Boolean).join(' · ') || 'No schedule yet')}</p><p style="margin:0">${(g.memberIds || []).length} member${(g.memberIds || []).length === 1 ? '' : 's'}${l ? ' · Led by ' + esc(nameOf(l)) : ''}</p><p style="margin:8px 0 0">${g.open ? chip('ok', 'On website') : ''} ${(g.requests || []).length ? chip('warn', g.requests.length + ' request' + (g.requests.length === 1 ? '' : 's')) : ''}</p></button>`; }).join('')}</div>` : '<div class="empty">No groups yet. Create your first small group.</div>';
  },
  bind() { $('#gAdd').onclick = () => openGroup(null); $('#body').onclick = e => { const b = e.target.closest('[data-g]'); if (b) openGroup(b.dataset.g); }; }
};

/* ================= EVENTS ================= */
const EV = { when: 'upcoming' };
const regN = e => (e.regs || []).reduce((n, r) => n + (+r.n || 1), 0);
// Sign-up can't be used with a repeating event: greys out the box while a repeat is chosen.
function syncEventReg() { const r = document.querySelector('dialog #ev-rep'); if (!r) return; const rep = r.value; const days = document.getElementById('evDaysRow'), until = document.getElementById('evUntilRow'); if (days) days.hidden = rep !== 'weekly'; if (until) until.hidden = !rep; }
document.addEventListener('change', e => { if (e.target && e.target.id === 'ev-rep') syncEventReg(); });
function openEvent(id) {
  const isNew = !id, e0 = isNew ? { id: uid('e'), title: '', date: today(), start: '10:00', end: '', location: '', description: '', capacity: 0, public: true, reg: true, regs: [], allDay: false, endDate: '', repeat: '', days: [], repeatUntil: '' } : S.events.get(id);
  if (!e0) return;
  const regList = ev => (ev.regs || []).map(r => `<div class="ciRow"><div><b>${esc(r.name)}</b>${+r.n > 1 ? ` <span class="muted">+${r.n - 1}</span>` : ''}${r.d ? ` <span class="chip">${esc(fmtDay(r.d))}</span>` : ''}<br><small class="muted">${esc(r.email)} ${esc(r.phone || '')}</small></div>`).join('');
  let pic = e0.image || '';
  const wd = e0.date ? new Date(...e0.date.split('-').map((x, k) => k === 1 ? +x - 1 : +x)).getDay() : 1;
  const days = (e0.days && e0.days.length ? e0.days : [wd]).map(Number);
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const tab = (k, t, on) => `<button type="button" class="btn s ${on ? '' : 'g'}" data-evtab="${k}" aria-pressed="${on}">${t}</button>`;
  const sw = (name, label, on) => `<label style="display:flex;flex-direction:row;gap:10px;align-items:center;justify-content:flex-start"><input type="checkbox" name="${name}" style="width:20px;height:20px;min-height:0;padding:0;flex:none;margin:0" ${on ? 'checked' : ''}> ${label}</label>`;
  openDlg(isNew ? 'New event' : e0.title, `
   <div class="bar" style="margin-bottom:12px">${tab('det', 'Details', true)}${tab('reg', 'Registration', false)}</div>
   <div id="panDet">
    <label>Title<input name="title" required value="${esc(e0.title)}"></label>
    <div class="two"><label>Date<input type="date" name="date" required value="${esc(e0.date)}"></label><label>Where<input name="location" value="${esc(e0.location)}"></label></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:4px 0 12px">
     ${sw('allDay', 'All day event', e0.allDay)}
     ${sw('multi', 'Multi-day event', !!e0.endDate)}
    </div>
    <div class="two"><label>From<input type="time" name="start" value="${esc(e0.start)}"></label><label>To<input type="time" name="end" value="${esc(e0.end)}"></label></div>
    <div id="evEndRow" ${e0.endDate ? '' : 'hidden'}><label>Last day<input type="date" name="endDate" value="${esc(e0.endDate || '')}"></label></div>
    <fieldset style="border:1px solid #e5e0da;border-radius:12px;padding:12px;margin:14px 0 0"><legend style="font-weight:600;font-size:14px;padding:0 6px">Recurring</legend>
     <div class="two"><label>Repeats<select name="repeat" id="ev-rep"><option value="" ${!e0.repeat ? 'selected' : ''}>Does not repeat</option><option value="weekly" ${e0.repeat === 'weekly' ? 'selected' : ''}>Weekly</option><option value="monthly" ${e0.repeat === 'monthly' ? 'selected' : ''}>Monthly (same date)</option></select></label>
     <div id="evDaysRow"><div style="font-weight:600;font-size:14px;margin-bottom:6px">Every</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 12px">${DAYS.map((d, k) => `<label style="display:flex;flex-direction:row;gap:8px;align-items:center;font-weight:500"><input type="checkbox" name="days" value="${k}" style="width:18px;height:18px;min-height:0;padding:0;margin:0" ${days.includes(k) ? 'checked' : ''}> ${d}</label>`).join('')}</div></div></div>
     <div id="evUntilRow" style="margin-top:10px"><div style="font-weight:600;font-size:14px;margin-bottom:6px">Ends</div><div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap"><label style="font-weight:500;display:flex;gap:8px;align-items:center"><input type="radio" name="endType" value="never" style="width:20px;height:20px;min-height:0;padding:0;flex:none;margin:0" ${e0.repeatUntil ? '' : 'checked'}> Never</label><label style="font-weight:500;display:flex;gap:8px;align-items:center"><input type="radio" name="endType" value="on" style="width:20px;height:20px;min-height:0;padding:0;flex:none;margin:0" ${e0.repeatUntil ? 'checked' : ''}> On <input type="date" name="repeatUntil" value="${esc(e0.repeatUntil || '')}" style="width:auto;margin:0"></label></div></div>
    </fieldset>
    <div style="margin-top:14px"><div style="font-weight:600;font-size:14px;margin-bottom:6px">Picture <span class="muted" style="font-weight:500">optional, shown at the top of the event on the website</span></div><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div id="evPicBox" style="width:160px;height:72px;border-radius:10px;background:#f3eee9;display:grid;place-items:center;overflow:hidden">${pic ? `<img src="${esc(pic)}" alt="" style="width:100%;height:100%;object-fit:cover">` : '<span class="muted" style="font-size:13px">No picture</span>'}</div><label class="btn s" style="cursor:pointer;margin:0">Upload<input type="file" accept="image/png,image/jpeg,image/webp" id="evPic" hidden></label><button type="button" class="btn s g" id="evPicX" ${pic ? '' : 'hidden'}>Remove</button></div></div>
    <label style="margin-top:14px">Description<textarea name="description" rows="4">${esc(e0.description)}</textarea></label>
    <div style="margin-top:10px">${sw('public', 'Show on the website', e0.public)}</div>
   </div>
   <div id="panReg" hidden>
    <div style="display:grid;gap:12px">
     ${sw('reg', 'Let people sign up online', e0.reg)}
     <label>Spaces <span class="muted" style="font-weight:500">for each date. 0 means unlimited</span><input type="number" name="capacity" min="0" value="${+e0.capacity || 0}"></label>
     <p class="muted" id="regNote" style="margin:0;font-size:14px"></p>
    </div>
    ${isNew ? '<p class="muted">Save the event first to see its sign-ups.</p>' : `<div style="margin-top:16px"><div class="bar" style="justify-content:space-between;margin-bottom:6px"><div style="font-weight:600;font-size:14px">Sign-ups <span class="muted" id="rCount" style="font-weight:500"></span></div><div class="bar"><button type="button" class="btn s" id="rAdd">+ Add person</button><button type="button" class="btn s" id="rExp">Export CSV</button></div></div><div class="ulist" id="rList"></div></div>`}
   </div>`,
   { ok: isNew ? 'Create event' : 'Save', left: isNew ? '' : '<button type="button" class="btn d left" id="eDel">Delete</button><button type="button" class="btn left" id="eMsg">Message sign-ups</button>',
     onOk: fd => {
       const cur = S.events.get(e0.id) || e0, rep = ['weekly', 'monthly'].includes(fd.get('repeat')) ? fd.get('repeat') : '';
       const allDay = fd.get('allDay') === 'on', dOk = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
       put('events', { ...cur, image: pic, title: fd.get('title').trim(), date: fd.get('date'), start: allDay ? '' : fd.get('start'), end: allDay ? '' : fd.get('end'), allDay,
         endDate: fd.get('multi') === 'on' && dOk(fd.get('endDate')) ? fd.get('endDate') : '', location: fd.get('location').trim(), description: fd.get('description').trim(),
         capacity: Math.max(0, +fd.get('capacity') || 0), public: fd.get('public') === 'on', reg: fd.get('reg') === 'on',
         repeat: rep, days: rep === 'weekly' ? fd.getAll('days').map(Number).filter(n => n >= 0 && n <= 6) : [],
         repeatUntil: rep && fd.get('endType') === 'on' && dOk(fd.get('repeatUntil')) ? fd.get('repeatUntil') : '' }); } });
  const showTab = k => { document.getElementById('panDet').hidden = k !== 'det'; document.getElementById('panReg').hidden = k !== 'reg'; document.querySelectorAll('[data-evtab]').forEach(b => { const on = b.dataset.evtab === k; b.classList.toggle('g', !on); b.setAttribute('aria-pressed', on); }); };
  document.querySelector('dialog').addEventListener('click', e => { const t = e.target.closest('[data-evtab]'); if (t) showTab(t.dataset.evtab); });
  document.querySelector('dialog').addEventListener('change', e => { if (e.target.name === 'multi') document.getElementById('evEndRow').hidden = !e.target.checked; if (e.target.name === 'allDay') { document.querySelector('dialog [name=start]').disabled = e.target.checked; document.querySelector('dialog [name=end]').disabled = e.target.checked; } });
  if (!isNew) document.querySelector('dialog [name=allDay]') && document.querySelector('dialog [name=allDay]').dispatchEvent(new Event('change'));
  syncEventReg();
  if (!isNew) {
  const upd = () => { const c = S.events.get(e0.id); $('#rList').innerHTML = regList(c); $('#rCount').textContent = '(' + regN(c) + (c.capacity > 0 ? ' of ' + c.capacity : '') + ')'; }; upd();
  $('#rList').onclick = ev => { const b = ev.target.closest('[data-rm]'); if (!b) return; const c = S.events.get(e0.id); put('events', { ...c, regs: c.regs.filter(r => r.id !== b.dataset.rm) }); upd(); };
  $('#rList').onchange = ev => { const b = ev.target.closest('[data-came]'); if (!b) return; const c = S.events.get(e0.id); put('events', { ...c, regs: c.regs.map(r => r.id === b.dataset.came ? { ...r, came: b.checked } : r) }); };
  $('#rAdd').onclick = () => { const c = S.events.get(e0.id); const name = prompt('Name'); if (!name) return; const email = prompt('Email (optional)') || ''; put('events', { ...c, regs: [...(c.regs || []), { id: uid('r'), name: name.trim().slice(0, 80), email: email.trim().slice(0, 120), phone: '', n: 1, at: new Date().toISOString() }] }); upd(); };
  $('#rExp').onclick = () => { const c = S.events.get(e0.id); download('signups.csv', csv([['Name', 'Email', 'Phone', 'People', 'Signed up', 'Came']].concat((c.regs || []).map(r => [r.name, r.email, r.phone, r.n || 1, r.at, r.came ? 'yes' : ''])))); };
  $('#eDel').onclick = () => { closeDlg(); undoable('Event deleted.', () => del('events', e0.id)); };
  }
  const epb = () => { $('#evPicBox').innerHTML = pic ? `<img src="${esc(pic)}" alt="" style="width:100%;height:100%;object-fit:cover">` : '<span class="muted" style="font-size:13px">No picture</span>'; $('#evPicX').hidden = !pic; };
  $('#evPic').onchange = e => { const f = e.target.files[0]; if (!f) return; const fr = new FileReader(); fr.onload = () => { const im = new Image(); im.onerror = () => toast('That file is not a picture we can read.'); im.onload = () => {
    const sc = Math.min(1, 1200 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * sc)); c.height = Math.max(1, Math.round(im.naturalHeight * sc));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
    let out = c.toDataURL('image/jpeg', 0.82); for (let q = 0.7; out.length > 240000 && q > 0.3; q -= 0.1) out = c.toDataURL('image/jpeg', q);
    if (out.length > 260000) return toast('That picture is too large. Try a smaller one.'); pic = out; epb(); }; im.src = fr.result; }; fr.readAsDataURL(f); };
  $('#evPicX').onclick = () => { pic = ''; epb(); };
  if (!isNew) $('#eMsg').onclick = () => { MSG.aud = 'event:' + e0.id; closeDlg(); location.hash = '#messages'; };
}
V.events = {
  shell() { return `<div class="top"><div><h1>Events</h1><p>Plan events and take sign-ups on your website.</p></div><div class="bar"><select id="eWhen" style="width:auto"><option value="upcoming">Upcoming</option><option value="past">Past</option></select><button type="button" class="btn p" id="eAdd">New event</button></div></div><div id="body"></div>`; },
  body() {
    const t = today(), all = [...S.events.values()], list = all.filter(e => EV.when === 'upcoming' ? e.date >= t : e.date < t).sort((a, b) => EV.when === 'upcoming' ? (a.date + a.start).localeCompare(b.date + b.start) : (b.date + b.start).localeCompare(a.date + a.start));
    return list.length ? `<div class="scroll"><table class="stack"><thead><tr><th>When</th><th>Event</th><th>Where</th><th>Sign-ups</th><th></th></tr></thead><tbody>${list.map(e => `<tr data-e="${esc(e.id)}" style="cursor:pointer"><td>${esc(fmtDay(e.date))}<br><small class="muted">${esc(fmtTime(e.start))}${e.repeat ? ' · repeats ' + (e.repeat === 'weekly' ? 'weekly' : 'monthly') + (e.repeatUntil ? ' until ' + esc(fmtDay(e.repeatUntil)) : '') : ''}</small></td><td><b>${esc(e.title)}</b></td><td>${esc(e.location)}</td><td>${regN(e)}${e.capacity > 0 ? ' / ' + e.capacity : ''}</td><td>${e.public ? chip('ok', 'On website') : chip('', 'Private')}</td></tr>`).join('')}</tbody></table></div>` : `<div class="empty">${EV.when === 'upcoming' ? 'No upcoming events. Create one to get started.' : 'No past events.'}</div>`;
  },
  bind() { $('#eWhen').value = EV.when; $('#eWhen').onchange = e => { EV.when = e.target.value; paint(); }; $('#eAdd').onclick = () => openEvent(null); $('#body').onclick = e => { const r = e.target.closest('[data-e]'); if (r) openEvent(r.dataset.e); }; }
};

/* ================= MESSAGES ================= */
const MSG = { aud: 'active', subject: '', body: '' };
function audiences() {
  const o = [['active', 'Everyone (not inactive)'], ...Object.entries(STATUS).map(([k, v]) => ['status:' + k, 'Status: ' + v]), ['birthday', 'Birthdays this month']];
  for (const g of [...S.groups.values()].sort((a, b) => a.name.localeCompare(b.name))) o.push(['group:' + g.id, 'Group: ' + g.name]);
  for (const e of [...S.events.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30)) o.push(['event:' + e.id, 'Signed up: ' + e.title + ' (' + e.date + ')']);
  for (const u of A.units().filter(x => !x.parentId).sort(A.byName)) o.push(['unit:' + u.id, 'Volunteers: ' + u.name]);
  return o;
}
function recipients(aud) {
  let r = [];
  const fromM = m => ({ name: nameOf(m), email: m.email, phone: m.phone });
  if (aud === 'active') r = active().map(fromM);
  else if (aud.startsWith('status:')) r = people().filter(m => m.status === aud.slice(7)).map(fromM);
  else if (aud === 'birthday') { const mo = parse(today()).getMonth() + 1; r = active().filter(m => bday(m)?.m === mo).map(fromM); }
  else if (aud.startsWith('group:')) { const g = S.groups.get(aud.slice(6)); r = (g?.memberIds || []).map(id => S.members.get(id)).filter(Boolean).map(fromM); }
  else if (aud.startsWith('event:')) { const e = S.events.get(aud.slice(6)); r = (e?.regs || []).map(x => ({ name: x.name, email: x.email, phone: x.phone })); }
  else if (aud.startsWith('unit:')) { const ids = new Set(descIds(aud.slice(5))); r = [...S.people.values()].filter(p => (p.unitIds || []).some(u => ids.has(u))).map(p => ({ name: p.name, email: p.email, phone: p.phone })); }
  const seen = new Set(); return r.filter(x => { const k = lc(x.email) || x.phone || x.name; if (seen.has(k)) return false; seen.add(k); return true; });
}
const phoneClean = p => String(p || '').replace(/[^\d+]/g, '');
function msgBody() {
  const rc = recipients(MSG.aud), em = rc.filter(r => r.email), ph = rc.filter(r => phoneClean(r.phone));
  const chunks = []; for (let i = 0; i < em.length; i += 40) chunks.push(em.slice(i, i + 40));
  const enc = encodeURIComponent, subj = enc(MSG.subject), body = enc(MSG.body);
  const mail = chunks.map((c, i) => `<a class="btn p" style="text-decoration:none" href="mailto:?bcc=${enc(c.map(x => x.email).join(','))}&subject=${subj}&body=${body}">Open in email app${chunks.length > 1 ? ` (part ${i + 1} of ${chunks.length})` : ''}</a>`).join(' ');
  const sms = ph.length ? `<a class="btn" style="text-decoration:none" href="sms:${ph.map(x => phoneClean(x.phone)).join(',')}?&body=${body}">Open in text app</a>` : '';
  return `<section class="panel"><div class="stats" style="margin:0 0 12px">${stat(rc.length, 'people')}${stat(em.length, 'have an email', true)}${stat(ph.length, 'have a phone number')}</div>
   ${rc.length - em.length ? `<p class="muted" style="margin:0 0 12px">${rc.length - em.length} ${rc.length - em.length === 1 ? 'person has' : 'people have'} no email address.</p>` : ''}
   <div class="bar">${mail || '<span class="muted">Nobody here has an email address.</span>'}${sms}</div>
   <div class="bar" style="margin-top:10px"><button type="button" class="btn s" id="mCopyE" ${em.length ? '' : 'disabled'}>Copy email addresses</button><button type="button" class="btn s" id="mCopyP" ${ph.length ? '' : 'disabled'}>Copy phone numbers</button><button type="button" class="btn s" id="mCsv" ${rc.length ? '' : 'disabled'}>Download list (CSV)</button></div>
   <p class="note2">Messages are sent from your own email and phone, so nothing is stored or sent by this website. Addresses go in the Bcc line so people cannot see each other.</p></section>`;
}
V.messages = {
  shell() { return `<div class="top"><div><h1>Messages</h1><p>Write once, then send from your own email or phone.</p></div></div>
   <section class="panel" style="margin-bottom:18px"><label>Send to<select id="msAud">${audiences().map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select></label>
   <label>Subject<input id="msSubj" maxlength="150" value="${esc(MSG.subject)}"></label><label>Message<textarea id="msBody" rows="7">${esc(MSG.body)}</textarea></label></section><div id="body"></div>`; },
  body: msgBody,
  bind() {
    if (![...$('#msAud').options].some(o => o.value === MSG.aud)) MSG.aud = 'active';
    $('#msAud').value = MSG.aud;
    $('#msAud').onchange = e => { MSG.aud = e.target.value; paint(); };
    $('#msSubj').oninput = e => { MSG.subject = e.target.value; paint(); };
    $('#msBody').oninput = e => { MSG.body = e.target.value; paint(); };
    $('#body').onclick = e => {
      const rc = recipients(MSG.aud);
      const cp = (txt, ok) => navigator.clipboard.writeText(txt).then(() => toast(ok), () => toast('Could not copy. Select and copy manually.'));
      if (e.target.id === 'mCopyE') cp(rc.filter(r => r.email).map(r => r.email).join(', '), 'Email addresses copied.');
      if (e.target.id === 'mCopyP') cp(rc.filter(r => phoneClean(r.phone)).map(r => phoneClean(r.phone)).join(', '), 'Phone numbers copied.');
      if (e.target.id === 'mCsv') download('recipients.csv', csv([['Name', 'Email', 'Phone']].concat(rc.map(r => [r.name, r.email, r.phone]))));
    };
  }
};
}
