// Public church website: renders the header, footer and each page from the server's public API.
{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const page = document.body.dataset.page;
const pad = n => String(n).padStart(2, '0');
const parse = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const fmtDay = (s, o = { weekday: 'long', month: 'long', day: 'numeric' }) => parse(s).toLocaleDateString(undefined, o);
const fmtTime = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const LOGO = '<svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><rect width="34" height="34" rx="9" fill="#ff7a5c"/><path d="M17 5v6M14 8h6" stroke="#3d0f22" stroke-width="2.4" stroke-linecap="round"/><path d="M9 28V18l8-6 8 6v10z" fill="#fff"/><path d="M15 28v-5a2 2 0 0 1 4 0v5z" fill="#3d0f22"/></svg>';

// Anonymous, cookie-free visit counting (see README). Ignored automatically when the visitor sends Do Not Track.
const refSource = () => {
  const u = new URLSearchParams(location.search).get('utm_source'); if (u) return u.slice(0, 40);
  try { const h = new URL(document.referrer).hostname.replace(/^www\./, ''); return h === location.hostname.replace(/^www\./, '') ? 'internal' : h; } catch { return ''; }
};
const track = type => { try { fetch('/api/public/hit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: location.pathname, type, ref: refSource() }), keepalive: true }).catch(() => {}); } catch {} };

let ME_DATA = null;
let BRAND = { logo: false, banner: false, v: '' };
let LAY = { home: ['hero', 'serve', 'ministries', 'visit'], homeHidden: [], menu: ['home', 'ministries', 'serve', 'team', 'events', 'groups', 'give', 'visit'], menuHidden: [] };
const arrange = (list, order, hidden) => order.map(k => list.find(x => x[2] === k)).filter(x => x && !hidden.includes(x[2]));
let SITE = {}, MINS = [], OPS = [], GIV = { mode: 'none' }, EVS = [], GRS = [], HAS_TEAM = false, ME = null;
const byId = id => MINS.find(m => m.id === id);
const kids = id => MINS.filter(m => (m.parentId || null) === (id || null)).sort((a, b) => a.name.localeCompare(b.name));
const desc = id => [id, ...kids(id).flatMap(k => desc(k.id))];
const openIn = id => { const s = new Set(desc(id)); return OPS.filter(o => s.has(o.unitId)).reduce((n, o) => n + o.open, 0); };
const lines = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);

/* ---------- app mode: install, offline support and a phone-style tab bar ---------- */
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
function installHelp() {
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), android = /Android/.test(ua);
  const steps = installEvt ? '<p style="margin:0 0 14px">Add this website to your home screen so it opens like an app.</p><button type="button" class="btn" id="doInstall">Install app</button>'
    : ios ? '<ol style="line-height:1.8;padding-left:20px;margin:0"><li>Open this page in <b>Safari</b> (other iPhone browsers cannot install apps).</li><li>Tap the <b>Share</b> button (the square with an arrow).</li><li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol>'
    : android ? '<ol style="line-height:1.8;padding-left:20px;margin:0"><li>Open this page in <b>Chrome</b>.</li><li>Tap the <b>⋮</b> menu.</li><li>Choose <b>Install app</b> or <b>Add to Home screen</b>.</li></ol>'
    : '<p style="margin:0">In Chrome or Edge, click the <b>install</b> icon at the right of the address bar. On a phone, open this page there and follow the steps shown.</p>';
  dlg.innerHTML = `<form><div class="dh"><h2 style="font-size:28px">Get the app</h2><button type="button" class="x" data-x aria-label="Close">✕</button></div>${steps}<p class="note" style="margin-top:14px">It uses almost no space, updates itself, and needs no app store.</p></form>`;
  dlg.showModal();
  const b = dlg.querySelector('#doInstall'); if (b) b.onclick = async () => { installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; dlg.close(); };
}
document.addEventListener('click', e => { if (e.target.closest('#getApp')) { e.preventDefault(); installHelp(); } });
function tabbar() {
  if (!standalone()) return;
  document.body.classList.add('app');
  const ic = d => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const all = [['/', 'Home', 'home', ic('<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>')], ['/serve', 'Serve', 'serve', ic('<path d="M12 21s-8-5.3-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.7-8 11-8 11z"/>')],
    ...(EVS.length ? [['/events', 'Events', 'events', ic('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>')]] : [['/ministries', 'Ministries', 'ministries', ic('<circle cx="12" cy="8" r="3"/><path d="M5 21c.6-4 3.4-6 7-6s6.4 2 7 6"/>')]]),
    ...(GIV.mode !== 'none' ? [['/give', 'Give', 'give', ic('<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M12 8v12M3 13h18M12 8c-2-4-6-3-5 0M12 8c2-4 6-3 5 0"/>')]] : GRS.length ? [['/groups', 'Groups', 'groups', ic('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="9"/>')]] : []),
    [ME ? '/account' : '/login', ME ? 'Me' : 'Sign in', ME ? 'account' : 'login', ic('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>')]];
  const nav = document.createElement('nav'); nav.className = 'tabbar'; nav.setAttribute('aria-label', 'App');
  nav.innerHTML = all.slice(0, 5).map(([h, t, k, i]) => `<a href="${h}" ${k === page ? 'aria-current="page"' : ''}>${i}<span>${t}</span></a>`).join('');
  document.body.append(nav);
}

/* ---------- chrome ---------- */
function chrome() {
  const all0 = [['/', 'Home', 'home'], ['/ministries', 'Ministries', 'ministries'], ['/serve', 'Serve', 'serve'], ...(HAS_TEAM ? [['/team', 'Our team', 'team']] : []), ...(EVS.length ? [['/events', 'Events', 'events']] : []), ...(GRS.length ? [['/groups', 'Groups', 'groups']] : []), ...(GIV.mode !== 'none' ? [['/give', 'Give', 'give']] : []), ['/#visit', 'Plan a visit', 'visit']];
  const links = [...arrange(all0, LAY.menu, LAY.menuHidden), [ME ? '/account' : '/login', ME ? 'My account' : 'Sign in', ME ? 'account' : 'login']];
  $('#hd').innerHTML = `<div class="wrap"><a class="logo" href="/"><span data-brand="38" style="display:flex">${LOGO}</span><span data-edit="name">${esc(SITE.name)}</span></a><nav aria-label="Main">${links.map(([h, t, k]) => `<a href="${h}" class="${k === page ? 'on' : ''} ${k === (GIV.mode !== 'none' ? 'give' : 'serve') ? 'cta' : ''}">${t}</a>`).join('')}</nav></div>`;
  const contact = [SITE.address && esc(SITE.address).replace(/\n/g, ', '), SITE.email && `<a href="mailto:${esc(SITE.email)}">${esc(SITE.email)}</a>`, SITE.phone && `<a href="tel:${esc(SITE.phone.replace(/[^\d+]/g, ''))}">${esc(SITE.phone)}</a>`].filter(Boolean);
  $('#ft').innerHTML = `<div class="wrap"><div><span data-brand="44" style="display:block;margin-bottom:10px"></span><b data-edit="name">${esc(SITE.name)}</b><br>${contact.join('<br>') || esc(SITE.tagline)}</div><div><a href="/ministries">Ministries</a> · <a href="/serve">Serve</a> · ${HAS_TEAM ? '<a href="/team">Our team</a> · ' : ''}${EVS.length ? '<a href="/events">Events</a> · ' : ''}${GRS.length ? '<a href="/groups">Groups</a> · ' : ''}${GIV.mode !== 'none' ? '<a href="/give">Give</a> · ' : ''}<a href="/#visit">Plan a visit</a> · <a href="${ME ? '/account' : '/login'}">${ME ? 'My account' : 'Sign in'}</a>${standalone() ? '' : ' · <a href="#" id="getApp">Get the app</a>'}<br><a href="/admin">Staff sign in</a><br><small>We count visits anonymously, with no cookies.</small></div></div>`;
}

/* ---------- shared pieces ---------- */
const contactOf = id => { for (let m = byId(id), n = 0; m && n < 8; m = byId(m.parentId), n++) if (m.contact) return m.contact; return null; };
const contactLink = (c, label) => c ? `<span class="ct">${c.email ? `<a href="mailto:${esc(c.email)}?subject=${encodeURIComponent(label || 'Question')}">✉ Email ${esc(c.name || 'the leader')}</a>` : ''}${c.phone ? ` <a href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">${esc(c.phone)}</a>` : ''}</span>` : '';
const opCard = o => { const d = parse(o.date); return `<article class="op"><div class="cal" style="--c:${esc(o.color)}"><small>${esc(d.toLocaleDateString(undefined, { month: 'short' }))}</small><b>${d.getDate()}</b><small>${esc(d.toLocaleDateString(undefined, { weekday: 'short' }))}</small></div>
 <div><span class="path"><span class="dot" style="--c:${esc(o.color)}"></span>${esc(o.ministry.slice(-2).join(' › '))}</span><h3 data-edit-slot="${esc(o.id)}">${esc(o.role)}</h3><div class="meta">${esc(o.title)} · ${esc(fmtTime(o.start))}${o.end ? '–' + esc(fmtTime(o.end)) : ''}</div>${contactLink(contactOf(o.unitId), o.role + ' shift')}
 <div class="row"><span class="spots">${o.open} spot${o.open === 1 ? '' : 's'} open</span><button type="button" class="btn s" data-sign="${esc(o.id)}">Sign up</button></div></div></article>`; };
document.addEventListener('click', e => {
  const s = e.target.closest('[data-sign]'); if (s) return signup(s.dataset.sign);
  const i = e.target.closest('[data-int]'); if (i) return interest(i.dataset.int ? [i.dataset.int] : []);
});

/* ---------- dialogs ---------- */
const dlg = document.createElement('dialog'); document.body.append(dlg);
dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-x]')) dlg.close(); });
async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Something went wrong. Please try again.');
  return d;
}
const doneView = (title, text) => `<div class="dh"><span></span><button type="button" class="x" data-x aria-label="Close">✕</button></div><div class="done"><svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#1d7a4f"/><path d="M19 33l9 9 17-19" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg><h2 style="font-size:28px">${esc(title)}</h2><p class="note" style="font-size:16px;margin-top:8px">${esc(text)}</p></div><button type="button" class="btn" data-x>Done</button>`;
const personFieldsFn = () => `<div class="two"><label>Your name<input name="name" id="d-name" required maxlength="80" autocomplete="name" value="${esc(ME?.name)}"></label><label>Email<input type="email" name="email" id="d-email" required maxlength="120" autocomplete="email" value="${esc(ME?.email)}"></label></div>
 <label>Phone <span class="note" style="display:inline">optional</span><input type="tel" name="phone" id="d-phone" maxlength="40" autocomplete="tel" value="${esc(ME?.phone)}"></label>
 <label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>`;
function signup(id) {
  const o = OPS.find(x => x.id === id); if (!o) return;
  track('signup_open');
  dlg.innerHTML = `<form><div class="dh"><h2 style="font-size:28px">Sign up to serve</h2><button type="button" class="x" data-x aria-label="Close">✕</button></div>
   <div class="summary"><b>${esc(o.role)}</b> · ${esc(o.ministry.join(' › '))}<small>${esc(o.title)} — ${esc(fmtDay(o.date))}, ${esc(fmtTime(o.start))}${o.end ? '–' + esc(fmtTime(o.end)) : ''}</small>${o.notes ? `<small>${esc(o.notes)}</small>` : ''}</div>
   ${personFieldsFn()}<p class="msg bad" role="alert"></p><button type="submit" class="btn">Count me in</button><p class="note">A ministry leader will confirm with you by email. We only use your details to organise serving.</p></form>`;
  const f = dlg.querySelector('form');
  f.onsubmit = async e => {
    e.preventDefault(); const b = f.querySelector('[type=submit]'); b.disabled = true;
    try {
      const d = await post('/api/public/signup', { ...Object.fromEntries(new FormData(f)), slotId: id });
      if (d.skipped?.length && !d.done?.length) throw new Error(d.skipped[0].why);
      dlg.innerHTML = `<form>${doneView('Thank you!', `You're down for ${o.role} on ${fmtDay(o.date)}. A leader will be in touch to confirm.`)}</form>`;
      refreshOps();
    } catch (err) { f.querySelector('.msg').textContent = err.message; b.disabled = false; }
  };
  dlg.showModal();
}
function interest(pre) {
  track('interest_open');
  const tree = (id, d) => kids(id).map(m => `<label style="padding-left:${d * 22}px"><input type="checkbox" name="u" value="${esc(m.id)}" ${pre.includes(m.id) ? 'checked' : ''}><span class="dot" style="--c:${esc(m.color)}"></span>${esc(m.name)}</label>${tree(m.id, d + 1)}`).join('');
  dlg.innerHTML = `<form><div class="dh"><h2 style="font-size:28px">Find your place</h2><button type="button" class="x" data-x aria-label="Close">✕</button></div>
   <p class="note" style="font-size:16px">Tell us where you'd like to help and a leader will reach out. No experience needed.</p>
   ${personFieldsFn()}${MINS.length ? `<div><div style="font-weight:700;font-size:15px;margin-bottom:6px">I'm interested in</div><div class="checks">${tree(null, 0)}</div></div>` : ''}
   <label>Anything we should know? <span class="note" style="display:inline">optional</span><textarea name="message" id="d-msg" maxlength="1000"></textarea></label>
   <p class="msg bad" role="alert"></p><button type="submit" class="btn">Send</button></form>`;
  const f = dlg.querySelector('form');
  f.onsubmit = async e => {
    e.preventDefault(); const b = f.querySelector('[type=submit]'); b.disabled = true;
    const fd = new FormData(f);
    try { await post('/api/public/interest', { name: fd.get('name'), email: fd.get('email'), phone: fd.get('phone'), message: fd.get('message'), website: fd.get('website'), unitIds: fd.getAll('u') }); dlg.innerHTML = `<form>${doneView('Thanks for reaching out!', 'A leader from the ministries you picked will contact you soon.')}</form>`; }
    catch (err) { f.querySelector('.msg').textContent = err.message; b.disabled = false; }
  };
  dlg.showModal();
}

/* ---------- pages ---------- */
const R = {};
// Turns a YouTube or Facebook live/video link into an embeddable address. Any other link returns ''.
const streamEmbed = u => {
  try {
    const x = new URL(u); if (x.protocol !== 'https:') return '';
    const h = x.hostname.replace(/^(www|m)\./, ''), ok = id => /^[\w-]{6,}$/.test(id || '');
    if (h === 'youtube.com') { let id = ''; if (x.pathname === '/watch') id = x.searchParams.get('v'); else { const m = x.pathname.match(/^\/(live|embed)\/([\w-]+)/); if (m) id = m[2]; } return ok(id) ? 'https://www.youtube.com/embed/' + id : ''; }
    if (h === 'youtu.be') { const id = x.pathname.slice(1); return ok(id) ? 'https://www.youtube.com/embed/' + id : ''; }
    if (h === 'facebook.com' || h === 'fb.watch') return 'https://www.facebook.com/plugins/video.php?href=' + encodeURIComponent(u) + '&show_text=false';
  } catch {}
  return '';
};
R.home = () => {
  const main = document.querySelector('main');
  for (const k of LAY.home) { const el = main.querySelector(`[data-sec="${k}"]`); if (el) { main.append(el); el.hidden = LAY.homeHidden.includes(k); } }
  $('#hName').textContent = SITE.name; $('#hTag').textContent = SITE.tagline || '';
  $('#times').innerHTML = lines(SITE.services).slice(0, 4).map(t => `<span>${esc(t)}</span>`).join('');
  $('#about').textContent = SITE.about || '';
  $('#missionTitle').textContent = SITE.missionTitle || 'Our mission';
  $('#missionText').textContent = SITE.missionText || 'Add your mission statement in the website editor.';
  $('#partnerTitle').textContent = SITE.partnerTitle || 'Partner with us';
  $('#partnerText').textContent = SITE.partnerText || 'Help us make a difference in our community.';
  $('#teamTitle').textContent = SITE.teamTitle || 'Meet our team';
  $('#lifeTitle').textContent = SITE.lifeTitle || 'Life together';
  $('#wantTitle').textContent = SITE.wantTitle || 'Want to serve?';
  $('#wantText').textContent = SITE.wantText || "Every team needs you. Sign up below and we'll get you connected.";
  $('#wantList').innerHTML = kids(null).map(m => {
    const ids = new Set([m.id, ...desc(m.id)]), o = openIn(m.id), roles = OPS.filter(x => ids.has(x.unitId)).slice(0, 4);
    return `<article class="want" style="--c:${esc(m.color)}"><div class="wtop"><h3>${esc(m.name)}</h3>${o ? `<span class="wbadge">${o} open spot${o === 1 ? '' : 's'}</span>` : ''}</div><ul class="wpos">${roles.length ? roles.map(r => `<li><span>${esc(r.role)}</span></li>`).join('') : '<li class="muted">No open roles right now</li>'}</ul><a class="btn s" href="/serve?m=${encodeURIComponent(m.id)}">Sign up →</a></article>`;
  }).join('');
  $('#welcomeTitle').textContent = SITE.welcomeTitle || 'Welcome to the family';
  $('#welcomeText').textContent = SITE.welcomeText || 'Come as you are and find a place to belong.';
  for (let i = 1; i <= 3; i++) { $('#value' + i + 'Title').textContent = SITE['value' + i + 'Title'] || 'Card ' + i; $('#value' + i + 'Text').textContent = SITE['value' + i + 'Text'] || 'Add your text in the website editor.'; }
  for (let i = 1; i <= 3; i++) { $('#t' + i + 'Quote').textContent = SITE['t' + i + 'Quote'] || 'Add a testimony in the website editor.'; $('#t' + i + 'Name').textContent = SITE['t' + i + 'Name'] || 'Member'; }
  for (let i = 1; i <= 5; i++) { $('#faq' + i + 'Q').textContent = SITE['faq' + i + 'Q'] || 'Question ' + i; $('#faq' + i + 'A').textContent = SITE['faq' + i + 'A'] || 'Answer ' + i; }
  const up = EVS.filter(e => e.date >= today()).slice(0, 3);
  $('#connectList').innerHTML = up.length ? up.map(e => { const d = parse(e.date); return `<article class="cev"><div class="cdate"><b>${d.getDate()}</b><small>${esc(d.toLocaleDateString(undefined, { month: 'short' }))}</small></div><div><h3>${esc(e.title)}</h3><p>${e.allDay ? 'All day' : esc(fmtTime(e.start))}${e.location ? ' · ' + esc(e.location) : ''}</p></div></article>`; }).join('') : '<p class="center">No upcoming events yet. Check back soon.</p>';
  $('#watchTitle').textContent = SITE.watchTitle || 'Watch online'; $('#watchText').textContent = SITE.watchText || 'Watch our services online.';
  const wl = $('#watchLink'), okLink = /^https:\/\//.test(SITE.watchLink || '');
  if (okLink) { wl.href = SITE.watchLink; wl.textContent = 'Watch live ↗'; wl.hidden = false; }
  else if (STAFF) { wl.removeAttribute('href'); wl.textContent = 'Add a live stream link (YouTube or Facebook)'; wl.hidden = false; }
  else wl.hidden = true;
  const emb = streamEmbed(SITE.watchLink), vb = $('#vbox'), HOME_PICS_ON = window.HOME_PICS_ON || [];
  if (vb && STAFF) {
    vb.dataset.editWatch = '1';
    if (emb) { vb.classList.add('live'); vb.innerHTML = `<iframe src="${esc(emb)}" title="Live stream" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe><button type="button" class="wedit" data-edit-watch="1">Edit watch online</button>`; }
    else { vb.classList.remove('live'); vb.innerHTML = `<span class="play"></span><span class="vtext">${okLink ? 'Live stream: ' + esc(SITE.watchLink) : 'Click here to set the live stream link (YouTube or Facebook)'}</span>`; }
  }
  else if (vb && !emb) { const sch = SITE.watchShowSchedule !== 'false' && SITE.watchSchedule ? `<span class="vsch">${esc(SITE.watchSchedule)}</span>` : ''; vb.innerHTML = `<span class="play"></span><span class="vtext">${esc(SITE.watchText || 'Stream our services live or watch past messages')}</span>${sch}`; if (HOME_PICS_ON.includes('watch')) { vb.style.backgroundImage = 'url(/homepic/watch?v=' + Date.now() + ')'; vb.classList.add('has-thumb'); } }
  else if (vb && emb) { vb.classList.add('live'); vb.innerHTML = `<iframe src="${esc(emb)}" title="Live stream" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>`; }
  for (let i = 1; i <= 4; i++) { $('#team' + i + 'Name').textContent = SITE['team' + i + 'Name'] || 'Team member'; $('#team' + i + 'Role').textContent = SITE['team' + i + 'Role'] || 'Role'; }
  for (const k of (window.HOME_PICS_ON || [])) { const img = document.querySelector(`[data-photo="${k}"]`); if (img) { img.src = '/homepic/' + k + '?v=' + Date.now(); img.hidden = false; img.parentElement.classList.add('has-pic'); } }
  $('#vTimes').textContent = lines(SITE.services).join('\n') || 'Service times coming soon';
  const dl = [['Where', SITE.address], ['Email', SITE.email && `<a href="mailto:${esc(SITE.email)}">${esc(SITE.email)}</a>`, true], ['Phone', SITE.phone && `<a href="tel:${esc(SITE.phone.replace(/[^\d+]/g, ''))}">${esc(SITE.phone)}</a>`, true]].filter(x => x[1]);
  const EDK = { Where: 'address', Email: 'email', Phone: 'phone' };
  $('#vInfo').innerHTML = dl.length ? dl.map(([k, v, raw]) => `<div><dt>${k}</dt><dd${EDK[k] ? ` data-edit="${EDK[k]}"` : ''}>${raw ? v : esc(v)}</dd></div>`).join('') : '<div><dt>Contact</dt><dd>Add your address, email and phone in the admin settings.</dd></div>';
};
R.serve = () => {
  const sel = $('#fMin'), q = $('#fQ');
  const opts = (id, d) => kids(id).map(m => `<option value="${esc(m.id)}">${'\u00a0\u00a0\u00a0'.repeat(d)}${esc(m.name)}</option>${opts(m.id, d + 1)}`).join('');
  const cur = sel.value || new URLSearchParams(location.search).get('m') || '';
  sel.innerHTML = '<option value="">Every ministry</option>' + opts(null, 0); sel.value = byId(cur) ? cur : '';
  const draw = () => {
    const set = sel.value ? new Set(desc(sel.value)) : null, s = q.value.trim().toLowerCase();
    const list = OPS.filter(o => (!set || set.has(o.unitId)) && (!s || [o.role, o.title, ...o.ministry].join(' ').toLowerCase().includes(s)));
    const days = [...new Set(list.map(o => o.date))];
    $('#count').textContent = `${list.length} way${list.length === 1 ? '' : 's'} to serve in the next 60 days`;
    $('#list').innerHTML = days.length ? days.map(d => `<section class="day"><h2>${d === today() ? 'Today · ' : ''}${esc(fmtDay(d))}</h2><div class="ops">${list.filter(o => o.date === d).map(opCard).join('')}</div></section>`).join('') : '<div class="empty">Nothing open here right now. Use the form below to tell us where you would like to help.</div>';
    const u = new URL(location.href); sel.value ? u.searchParams.set('m', sel.value) : u.searchParams.delete('m'); history.replaceState(null, '', u);
  };
  sel.onchange = draw; q.oninput = draw; draw();
};
R.ministries = () => {
  const node = (m, d) => { const k = kids(m.id), o = openIn(m.id); return `<div class="node" style="padding-left:${d * 22}px">${m.image ? `<img class="unit-thumb" src="${esc(m.image)}" alt="">` : ''}<div><b data-edit-unit="${esc(m.id)}">${esc(m.name)}</b><span class="kind">${m.kind === 'group' ? 'Group' : 'Ministry'}</span>${m.description ? `<p>${esc(m.description)}</p>` : ''}${contactLink(m.contact, m.name)}</div><div class="acts">${o ? `<a class="link" href="/serve?m=${encodeURIComponent(m.id)}">${o} open spot${o === 1 ? '' : 's'}</a>` : ''}<button type="button" class="btn s o" data-int="${esc(m.id)}">I'm interested</button></div></div>${k.map(x => node(x, d + 1)).join('')}`; };
  $('#tree').innerHTML = kids(null).map(m => { const o = openIn(m.id); return `<section class="top" style="--c:${esc(m.color)}" id="m-${esc(m.id)}">${m.image ? `<img class="unit-pic" src="${esc(m.image)}" alt="">` : ''}<div class="hd"><div><h2 style="font-size:30px" data-edit-unit="${esc(m.id)}">${esc(m.name)}</h2>${m.description ? `<p>${esc(m.description)}</p>` : ''}${contactLink(m.contact, m.name)}</div><div style="display:flex;gap:10px;flex-wrap:wrap">${o ? `<a class="btn s" href="/serve?m=${encodeURIComponent(m.id)}">${o} open spot${o === 1 ? '' : 's'}</a>` : ''}<button type="button" class="btn s" data-int="${esc(m.id)}">I'm interested</button></div></div>${kids(m.id).length ? `<div class="kids">${kids(m.id).map(k => node(k, 0)).join('')}</div>` : ''}</section>`; }).join('') || '<div class="empty">Ministries will appear here soon.</div>';
};
R.give = () => {
  const box = $('#giveBox');
  if (GIV.mode === 'none') { box.innerHTML = '<div class="empty">Please ask a member of our team how to give.</div>'; return; }
  const lead = GIV.mode === 'bank' ? 'Thank you for supporting our church family. You can give by bank:' : 'Thank you for supporting our church family. You can give in person:';
  box.innerHTML = `<p style="margin-top:0" data-edit="givingNote">${esc(GIV.note || lead)}</p>${GIV.info ? `<div class="gbox" style="white-space:pre-wrap;line-height:1.7" data-edit="${GIV.mode === 'bank' ? 'givingBankInfo' : 'givingInfo'}">${esc(GIV.info)}</div>` : ''}${GIV.mode === 'bank' && /^https:\/\//.test(GIV.bankLink || '') ? `<p><a class="btn" href="${esc(GIV.bankLink)}" rel="noopener" data-edit="givingBankLabel">${esc(GIV.bankLabel || 'Give through my bank')}</a></p>` : ''}`;
};
R.events = () => {
  $('#evList').innerHTML = EVS.length ? EVS.map(e => { const d = parse(e.date); return `<article class="op">${e.image ? `<img class="ev-pic" src="${esc(e.image)}" alt="">` : ''}<div class="cal"><small>${esc(d.toLocaleDateString(undefined, { month: 'short' }))}</small><b>${d.getDate()}</b><small>${esc(d.toLocaleDateString(undefined, { weekday: 'short' }))}</small></div><div><h3 data-edit-event="${esc(e.id)}">${esc(e.title)}</h3><div class="meta">${e.repeat ? esc(e.repeat === 'weekly' ? 'Every ' + (e.days && e.days.length ? e.days.slice().sort().map(k => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][k]).join(', ') : d.toLocaleDateString(undefined, { weekday: 'long' })) : 'Every month') + ' · ' : ''}${e.allDay ? 'All day' : esc(fmtTime(e.start)) + (e.end ? '–' + esc(fmtTime(e.end)) : '')}${e.endDate ? ' · to ' + esc(fmtDay(e.endDate)) : ''}${e.location ? ' · ' + esc(e.location) : ''}</div>${e.description ? `<p style="margin:0 0 10px;white-space:pre-wrap">${esc(e.description)}</p>` : ''}<div class="row">${e.register ? (e.spots === 0 ? '<span class="spots">Full</span>' : `<span class="spots">${e.spots === null ? 'Open to all' : e.spots + ' spot' + (e.spots === 1 ? '' : 's') + ' left'}</span><button type="button" class="btn s" data-reg="${esc(e.id)}" data-day="${esc(e.date)}">Sign up</button>`) : '<span class="spots">Just turn up</span>'}</div></div></article>`; }).join('') : '<div class="empty">No events are planned right now. Please check back soon.</div>';
};
R.groups = () => {
  $('#grList').innerHTML = GRS.length ? GRS.map(g => `<article class="op" style="grid-template-columns:1fr"><div><h3 data-edit-group="${esc(g.id)}">${esc(g.name)}</h3><div class="meta">${esc([g.day, g.time && fmtTime(g.time), g.place].filter(Boolean).join(' · '))}</div>${g.description ? `<p style="margin:0 0 10px;white-space:pre-wrap">${esc(g.description)}</p>` : ''}<div class="row"><span></span><button type="button" class="btn s" data-grp="${esc(g.id)}">Ask to join</button></div></div></article>`).join('') : '<div class="empty">No groups are open for sign-up right now.</div>';
};
function simpleForm(title, summary, extra, button, path, extraBody, okText) {
  dlg.innerHTML = `<form><div class="dh"><h2 style="font-size:28px">${esc(title)}</h2><button type="button" class="x" data-x aria-label="Close">✕</button></div><div class="summary">${summary}</div>${personFieldsFn()}${extra}<p class="msg bad" role="alert"></p><button type="submit" class="btn">${esc(button)}</button></form>`;
  const f = dlg.querySelector('form');
  f.onsubmit = async e => {
    e.preventDefault(); const b = f.querySelector('[type=submit]'); b.disabled = true;
    try { await post(path, { ...Object.fromEntries(new FormData(f)), ...extraBody }); dlg.innerHTML = `<form>${doneView('Thank you!', okText)}</form>`; }
    catch (err) { f.querySelector('.msg').textContent = err.message; b.disabled = false; }
  };
  dlg.showModal();
}
document.addEventListener('click', e => {
  const r = e.target.closest('[data-reg]');
  if (r) { const ev = EVS.find(x => x.id === r.dataset.reg && x.date === r.dataset.day); if (ev) simpleForm('Sign up', `<b>${esc(ev.title)}</b><small>${esc(fmtDay(ev.date))}${ev.start ? ', ' + esc(fmtTime(ev.start)) : ''}</small>`, '<label>How many people? <span class="note" style="display:inline">including you</span><input type="number" name="guests" min="1" max="10" value="1"></label>', 'Save my place', '/api/public/event-register', { eventId: ev.id, date: ev.date }, `You're signed up for ${ev.title}. See you there!`); }
  const g = e.target.closest('[data-grp]');
  if (g) { const gr = GRS.find(x => x.id === g.dataset.grp); if (gr) simpleForm('Ask to join', `<b>${esc(gr.name)}</b>`, '<label>Anything we should know? <span class="note" style="display:inline">optional</span><textarea name="message" maxlength="500"></textarea></label>', 'Send request', '/api/public/group-join', { groupId: gr.id }, `Thanks! A group leader will be in touch about ${gr.name}.`); }
});
R.team = async () => {
  const box = $('#teamList');
  try {
    const list = await (await fetch('/api/public/team')).json();
    const ini = n => String(n).split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
    let staff = false;
    try { const me = await (await fetch('/api/auth/me', { credentials: 'same-origin' })).json(); staff = !!(me.user && ['owner', 'admin', 'pastor'].includes(me.user.role)); } catch {}
    const addTile = staff ? '<a class="tm tmadd" href="/admin?addteam=1#team"><span class="tmav" aria-hidden="true" style="background:transparent;color:inherit;border:2px dashed currentColor">+</span><h3>Add more</h3><p class="meta" style="margin:0;text-align:center">Only you can see this because you are signed in as staff.</p></a>' : '';
    box.innerHTML = list.length || staff ? `<div class="teamgrid">${list.map(m => `<article class="tm">${m.photo ? `<img src="${esc(m.photo)}" alt="Photo of ${esc(m.name)}" width="120" height="120">` : `<span class="tmav" aria-hidden="true">${esc(ini(m.name))}</span>`}<h3 data-edit-member="${esc(m.id)}">${esc(m.name)}</h3>${m.title ? `<p class="meta" style="margin:0 0 8px">${esc(m.title)}</p>` : ''}${m.bio ? `<p style="white-space:pre-wrap;margin:0">${esc(m.bio)}</p>` : ''}</article>`).join('')}${addTile}</div>` : '<div class="empty">Our team will be introduced here soon.</div>';
  } catch { box.innerHTML = '<div class="empty">We could not load this page. Please refresh.</div>'; }
};
const mePost = async (path, body) => {
  const r = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'flock' }, body: JSON.stringify(body || {}) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Something went wrong. Please try again.');
  return d;
};
R.login = () => {
  if (ME) { location.replace('/account'); return; }
  let mode = 'in';
  const box = $('#loginBox');
  const draw = () => {
    box.innerHTML = `<div class="freq" role="group" aria-label="Sign in or create an account"><button type="button" data-mode="in" aria-pressed="${mode === 'in'}">Sign in</button><button type="button" data-mode="up" aria-pressed="${mode === 'up'}">Create account</button></div>
     <form id="lf" novalidate>${mode === 'up' ? '<label>Your name<input name="name" required maxlength="80" autocomplete="name"></label>' : ''}
      <label>Email<input type="email" name="email" required maxlength="120" autocomplete="email"></label>
      ${mode === 'up' ? '<label>Phone <span class="note" style="display:inline">optional</span><input type="tel" name="phone" maxlength="40" autocomplete="tel"></label><label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>' : ''}
      <label>Password${mode === 'up' ? ' <span class="note" style="display:inline">at least 8 characters</span>' : ''}<input type="password" name="password" required minlength="${mode === 'up' ? 8 : 1}" autocomplete="${mode === 'up' ? 'new-password' : 'current-password'}"></label>
      <p class="msg bad" id="lmsg" role="alert"></p><button type="submit" class="btn">${mode === 'up' ? 'Create my account' : 'Sign in'}</button>
      <p class="note">${mode === 'up' ? 'Your account lets you see your sign-ups. A staff member can link it to our church directory so you also see your groups, serving and check-in code.' : 'New here? Choose Create account above.'}</p></form>`;
    $('#lf').onsubmit = async e => {
      e.preventDefault(); const b = $('#lf button[type=submit]'); b.disabled = true;
      try { await mePost(mode === 'up' ? '/api/me/register' : '/api/me/login', Object.fromEntries(new FormData(e.target))); location.href = '/account'; }
      catch (err) { $('#lmsg').textContent = err.message; b.disabled = false; }
    };
  };
  box.onclick = e => { const m = e.target.closest('[data-mode]'); if (m) { mode = m.dataset.mode; draw(); } };
  draw();
};
R.account = async () => {
  const box = $('#acctBox');
  if (!ME) { location.replace('/login'); return; }
  const d = ME_DATA, t = (n) => new Date(n);
  const row = (a, b) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-top:1px solid #0001"><span>${a}</span><span class="note" style="display:inline;text-align:right">${b}</span></div>`;
  const evs = d.events.map(e => row(`<b>${esc(e.title)}</b>${e.n > 1 ? ' (' + e.n + ' people)' : ''}`, esc(fmtDay(e.date, { month: 'short', day: 'numeric' })) + (e.upcoming ? '' : ' · past'))).join('');
  const reqs = d.groupRequests.map(g => row(`<b>${esc(g.name)}</b>`, 'Request sent')).join('');
  const linked = d.linked ? `
    <section class="gbox" style="margin-bottom:18px;text-align:center"><h2 style="font-size:22px;margin:0 0 6px">My check-in code</h2><p class="note" style="margin:0 0 10px">Show this at the welcome desk and we will mark you present.</p><div id="myqr" style="width:200px;height:200px;margin:0 auto"></div></section>
    ${(d.groups || []).length ? `<section class="gbox" style="margin-bottom:18px"><h2 style="font-size:22px;margin:0 0 6px">My groups</h2>${d.groups.map(g => row(`<b>${esc(g.name)}</b>`, esc([g.day, g.time && fmtTime(g.time), g.place].filter(Boolean).join(' · ')))).join('')}</section>` : ''}
    ${d.shifts ? `<section class="gbox" style="margin-bottom:18px"><h2 style="font-size:22px;margin:0 0 6px">Where I'm serving</h2>${d.shifts.length ? d.shifts.map(s => row(`<b>${esc(s.role)}</b> · ${esc(s.unit)}`, esc(fmtDay(s.date, { weekday: 'short', month: 'short', day: 'numeric' })) + ', ' + esc(fmtTime(s.start)) + (s.status === 'pending' ? ' · awaiting confirmation' : ''))).join('') : '<p class="note">Nothing scheduled yet.</p>'}${d.shiftLink ? `<p style="margin:12px 0 0"><a class="btn s" href="${esc(d.shiftLink)}">Check in to a shift</a></p>` : ''}</section>` : ''}
    ${d.attendance && d.attendance.last ? `<p class="note" style="margin:0 0 18px">Last at church ${esc(fmtDay(d.attendance.last, { month: 'long', day: 'numeric', year: 'numeric' }))}. ${d.attendance.recent} time${d.attendance.recent === 1 ? '' : 's'} in the last 12 weeks.</p>` : ''}`
    : '<section class="gbox" style="margin-bottom:18px"><p style="margin:0">Your account is not linked to our church directory yet. A staff member can do that, or ask at the welcome desk. After that you will see your groups, where you serve, and your check-in code here.</p></section>';
  box.innerHTML = `<p style="margin-top:0"><b style="font-size:20px">Hello, ${esc(d.visitor.name.split(' ')[0])}</b></p>${linked}
   <section class="gbox" style="margin-bottom:18px"><h2 style="font-size:22px;margin:0 0 6px">My sign-ups</h2>${evs || reqs ? evs + reqs : '<p class="note">Events and groups you sign up for while signed in appear here. <a href="/events">See events</a></p>'}</section>
   <form class="gbox" id="pf" style="margin-bottom:18px"><h2 style="font-size:22px;margin:0 0 6px">My details</h2><div class="two"><label>Name<input name="name" required maxlength="80" value="${esc(d.visitor.name)}"></label><label>Phone<input type="tel" name="phone" maxlength="40" value="${esc(d.visitor.phone)}"></label></div><p class="note" style="margin:6px 0">Email: ${esc(d.visitor.email)}</p><p class="msg" id="pmsg" role="status"></p><button type="submit" class="btn s">Save details</button></form>
   <form class="gbox" id="pw" style="margin-bottom:18px"><h2 style="font-size:22px;margin:0 0 6px">Change password</h2><div class="two"><label>Current<input type="password" name="current" required autocomplete="current-password"></label><label>New<input type="password" name="next" required minlength="8" autocomplete="new-password"></label></div><p class="msg" id="wmsg" role="status"></p><button type="submit" class="btn s">Change password</button></form>
   <button type="button" class="btn s" id="so">Sign out</button>`;
  $('#pf').onsubmit = async e => { e.preventDefault(); const m = $('#pmsg'); try { await mePost('/api/me/profile', Object.fromEntries(new FormData(e.target))); m.className = 'msg'; m.textContent = 'Saved.'; } catch (err) { m.className = 'msg bad'; m.textContent = err.message; } };
  $('#pw').onsubmit = async e => { e.preventDefault(); const m = $('#wmsg'); try { await mePost('/api/me/password', Object.fromEntries(new FormData(e.target))); e.target.reset(); m.className = 'msg'; m.textContent = 'Password changed. Other devices were signed out.'; } catch (err) { m.className = 'msg bad'; m.textContent = err.message; } };
  $('#so').onclick = async () => { try { await mePost('/api/me/logout'); } catch {} location.href = '/'; };
  if (d.linked && d.qr) {
    const sc = document.createElement('script'); sc.src = '/assets/qrcode.js';
    sc.onload = () => { const q = qrcode(0, 'M'); q.addData(location.origin + d.qr); q.make(); $('#myqr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); const sv = $('#myqr svg'); if (sv) { sv.setAttribute('width', '200'); sv.setAttribute('height', '200'); } };
    document.head.append(sc);
  }
};
R.notfound = () => {};

async function refreshOps() { try { OPS = await (await fetch('/api/public/opportunities')).json(); R[page]?.(); } catch {} }
(async () => {
  try {
    const [s, o, me] = await Promise.all([fetch('/api/public/site').then(r => r.json()), fetch('/api/public/opportunities').then(r => r.json()), fetch('/api/me', { credentials: 'same-origin' }).then(r => r.json()).catch(() => ({}))]);
    ME = me.visitor || null; ME_DATA = me.visitor ? me : null;
    SITE = s.site; MINS = s.ministries; OPS = o; GIV = s.giving || GIV; EVS = s.events || []; GRS = s.groups || []; HAS_TEAM = !!s.hasTeam; LAY = s.layout || LAY; BRAND = s.brand || BRAND; window.HOME_PICS_ON = s.homePics || [];
  document.querySelectorAll('[data-text]').forEach(el => { const v = SITE[el.dataset.text]; if (v) el.textContent = v; });
    document.title = (document.body.dataset.title ? document.body.dataset.title + ' · ' : '') + SITE.name;
    if (page === 'events' && BRAND.eventsBanner) { document.body.classList.add('has-events-banner'); document.documentElement.style.setProperty('--banner-events', `url(/brand/banner-events?v=${encodeURIComponent(BRAND.v)})`); }
    chrome(); staffBar(); if (BRAND.banner) { document.body.classList.add('has-banner'); document.documentElement.style.setProperty('--banner', `url(/brand/banner?v=${encodeURIComponent(BRAND.v)})`); } window.applyBrand && window.applyBrand(); tabbar(); R[page]?.();
    // Owners and administrators get a shortcut to the website editor.
    try { const me = await (await fetch('/api/auth/me', { credentials: 'same-origin' })).json(); if (me.user && ['owner', 'admin'].includes(me.user.role) && window.top === window) { const a = document.createElement('a'); a.href = '/admin#website'; a.textContent = 'Edit website'; a.className = 'btn s'; a.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:50;box-shadow:0 6px 20px #0004;text-decoration:none'; document.body.append(a); } } catch {}
    if (page !== 'notfound') track();
  } catch { const m = $('main'); if (m) m.insertAdjacentHTML('afterbegin', '<div class="wrap"><div class="empty" style="margin:24px 0">We could not load this page. Please refresh to try again.</div></div>'); }
})();

/* ---------- live editing: staff see this inside the Edit website preview ---------- */
const STAFF = (() => { try { return window.self !== window.top && window.parent && window.parent.APP && window.parent.APP.can ? window.parent.APP : null; } catch { return null; } })();
const EDIT_FIELDS = { serveTitle: ['Serve page heading', 'text', 80], serveHelpTitle: ['Serve help heading', 'text', 80], serveHelpText: ['Serve help text', 'area', 200], ministriesTitle: ['Ministries heading', 'text', 80], ministriesText: ['Ministries intro', 'area', 200], eventsTitle: ['Events heading', 'text', 80], eventsText: ['Events intro', 'area', 200], giveTitle: ['Give heading', 'text', 80], giveText: ['Give intro', 'area', 200], groupsTitle: ['Groups heading', 'text', 80], groupsText: ['Groups intro', 'area', 200], pageTeamTitle: ['Team page heading', 'text', 80], pageTeamText: ['Team page intro', 'area', 200], wantTitle: ['Serve heading', 'text', 80], wantText: ['Serve line', 'text', 200], welcomeTitle: ['Welcome heading', 'text', 80], welcomeText: ['Welcome line', 'text', 160], value1Title: ['Card 1 title', 'text', 60], value1Text: ['Card 1 text', 'area', 200], value2Title: ['Card 2 title', 'text', 60], value2Text: ['Card 2 text', 'area', 200], value3Title: ['Card 3 title', 'text', 60], value3Text: ['Card 3 text', 'area', 200], t1Quote: ['Testimony 1 quote', 'area', 300], t1Name: ['Testimony 1 name', 'text', 60], t2Quote: ['Testimony 2 quote', 'area', 300], t2Name: ['Testimony 2 name', 'text', 60], t3Quote: ['Testimony 3 quote', 'area', 300], t3Name: ['Testimony 3 name', 'text', 60], faq1Q: ['Question 1', 'text', 120], faq1A: ['Answer 1', 'area', 500], faq2Q: ['Question 2', 'text', 120], faq2A: ['Answer 2', 'area', 500], faq3Q: ['Question 3', 'text', 120], faq3A: ['Answer 3', 'area', 500], faq4Q: ['Question 4', 'text', 120], faq4A: ['Answer 4', 'area', 500], faq5Q: ['Question 5', 'text', 120], faq5A: ['Answer 5', 'area', 500], watchTitle: ['Watch online title', 'text', 80], watchText: ['Watch online text', 'area', 200], watchLink: ['Live stream link (YouTube or Facebook, https://)', 'text', 500], lifeTitle: ['Life together title', 'text', 80], teamTitle: ['Team title', 'text', 80], team1Name: ['Team member 1 name', 'text', 60], team1Role: ['Team member 1 role', 'text', 60], team2Name: ['Team member 2 name', 'text', 60], team2Role: ['Team member 2 role', 'text', 60], team3Name: ['Team member 3 name', 'text', 60], team3Role: ['Team member 3 role', 'text', 60], team4Name: ['Team member 4 name', 'text', 60], team4Role: ['Team member 4 role', 'text', 60], missionTitle: ['Mission title', 'text', 80], missionText: ['Mission text', 'area', 600], partnerTitle: ['Partner title', 'text', 80], partnerText: ['Partner text', 'area', 400], name: ['Church name', 'text', 80], tagline: ['Tagline', 'text', 140], about: ['About us', 'area', 1500], services: ['Service times (one per line)', 'area', 500], address: ['Address', 'area', 300], email: ['Public email', 'text', 120], phone: ['Public phone', 'text', 40], givingNote: ['Giving note', 'area', 300], givingInfo: ['How to give in person', 'area', 2000], givingBankInfo: ['Bank details', 'area', 2000], givingBankLabel: ['Bank button text', 'text', 40], givingBankLink: ['Bank or payment link (https://)', 'text', 500] };
const MANAGE = { home: ['website', 'Edit website'], ministries: ['ministries', 'Ministries'], serve: ['schedule', 'Schedule'], team: ['team', 'Our team'], events: ['events', 'Events'], groups: ['groups', 'Groups'], give: ['giving', 'Giving'] };
function editField(k) {
  const [label, kind, max] = EDIT_FIELDS[k], v = STAFF.getSite()[k] || '';
  const input = kind === 'area' ? `<textarea name="v" rows="5" maxlength="${max}">${esc(v)}</textarea>` : `<input name="v" maxlength="${max}" value="${esc(v)}">`;
  STAFF.openDlg('Edit ' + label.toLowerCase(), `<label>${esc(label)}${input}</label><p class="muted" style="margin:10px 0 0">Saved for everyone right away.</p>`, { ok: 'Save', onOk: fd => {
    const val = String(fd.get('v') || '').trim();
    if (k === 'name' && !val) return false;
    if (k === 'givingBankLink' && val && !/^https:\/\/\S+$/.test(val)) { alert('The bank link must start with https://'); return false; }
    STAFF.setSite({ ...STAFF.getSite(), [k]: val });
    setTimeout(() => { const f = window.parent.document.getElementById('wsFrame'); if (f) f.src = f.src; }, 700);
  } });
}
// Watch online panel: title, subtitle, stream link, schedule, thumbnail.
function editWatch() {
  const S0 = STAFF.getSite(), inp = (label, name, val, max, extra = '') => `<label>${label}<input name="${name}" maxlength="${max}" value="${esc(val)}" ${extra}></label>`;
  STAFF.openDlg('Watch online', `${inp('Title', 't', S0.watchTitle || 'Watch online', 80)}${inp('Subtitle', 'st', S0.watchText || '', 200)}${inp('Live stream link', 'link', S0.watchLink || '', 500, 'placeholder="https://"')}<p class="muted" style="margin:-4px 0 10px;font-size:13px">Paste a YouTube or Facebook channel, live or video link. The player appears while the stream is live.</p>${inp('Schedule', 'sch', S0.watchSchedule || '', 80)}<label style="display:flex;gap:8px;align-items:center;margin:6px 0 12px"><input type="checkbox" name="show" ${S0.watchShowSchedule === 'false' ? '' : 'checked'} style="width:18px;height:18px;margin:0"> Show schedule</label><label>Thumbnail <span class="muted" style="font-weight:500">shown when no stream is live</span><input type="file" name="f" accept="image/png,image/jpeg,image/webp"></label><label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" name="rm" style="width:18px;height:18px;margin:0"> Remove thumbnail</label>`, { ok: 'Save', onOk: fd => {
    const link = String(fd.get('link') || '').trim();
    if (link && !/^https:\/\//.test(link)) { alert('The link must start with https://'); return false; }
    STAFF.setSite({ ...STAFF.getSite(), watchTitle: String(fd.get('t') || '').trim(), watchText: String(fd.get('st') || '').trim(), watchLink: link, watchSchedule: String(fd.get('sch') || '').trim(), watchShowSchedule: fd.get('show') === 'on' ? 'true' : 'false' });
    const reload = () => setTimeout(() => { const fr = window.parent.document.getElementById('wsFrame'); if (fr) fr.src = fr.src; }, 900);
    const f = fd.get('f');
    if (fd.get('rm') === 'on') { STAFF.queueOp('settings', 'homepic-watch', { id: 'homepic-watch', d: '', v: Date.now() }); reload(); }
    else if (f && f.size) {
      const fr = new FileReader();
      fr.onload = () => { const im = new Image(); im.onerror = () => alert('That file is not a picture we can read.'); im.onload = () => { let d = ''; for (const [w, q] of [[1200, 0.85], [1000, 0.8], [800, 0.75], [640, 0.7]]) { const sc = Math.min(1, w / im.width), c = document.createElement('canvas'); c.width = Math.round(im.width * sc); c.height = Math.round(im.height * sc); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); d = c.toDataURL('image/jpeg', q); if (d.length < 180000) break; } if (d.length < 180000) { STAFF.queueOp('settings', 'homepic-watch', { id: 'homepic-watch', d, v: Date.now() }); } reload(); }; im.src = fr.result; };
      fr.readAsDataURL(f);
    } else reload();
  } });
}
// Photo for a home page section: upload (resized to 1200px JPEG) or remove.
function editPhoto(k) {
  STAFF.openDlg('Section photo', `<label>Picture <span class="muted" style="font-weight:500">PNG, JPEG or WebP</span><input type="file" name="f" accept="image/png,image/jpeg,image/webp"></label><label style="display:flex;gap:8px;align-items:center;margin-top:12px"><input type="checkbox" name="rm" style="width:18px;height:18px;margin:0"> Remove the photo</label><p class="muted" style="margin:10px 0 0">Saved for everyone right away.</p>`, { ok: 'Save', onOk: fd => {
    const f = fd.get('f'), save = d => { STAFF.queueOp('settings', 'homepic-' + k, { id: 'homepic-' + k, d, v: Date.now() }); setTimeout(() => { const fr = window.parent.document.getElementById('wsFrame'); if (fr) fr.src = fr.src; }, 900); };
    if (fd.get('rm') === 'on') { save(''); return; }
    if (!f || !f.size) return;
    const fr = new FileReader();
    fr.onload = () => { const im = new Image(); im.onerror = () => alert('That file is not a picture we can read.'); im.onload = () => { let d = ''; for (const [w, q] of [[1200, 0.85], [1000, 0.8], [800, 0.75], [640, 0.7]]) { const sc = Math.min(1, w / im.width), c = document.createElement('canvas'); c.width = Math.round(im.width * sc); c.height = Math.round(im.height * sc); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); d = c.toDataURL('image/jpeg', q); if (d.length < 180000) break; } if (d.length >= 180000) { alert('That picture is too large even when shrunk. Try a smaller picture.'); return; } save(d); }; im.src = fr.result; };
    fr.readAsDataURL(f);
  } });
}
// After a staff dialog in the admin closes, redraw the preview so the change shows.
function reloadWhenClosed() {
  const d = window.parent.document.querySelector('dialog'); if (!d) return;
  d.addEventListener('close', () => { const f = window.parent.document.getElementById('wsFrame'); if (f) f.src = f.src; }, { once: true });
}
function staffBar() {
  if (!STAFF) return;
  document.body.classList.add('editing');
  const m = MANAGE[page], bar = document.createElement('div');
  bar.id = 'editBar';
  bar.innerHTML = `<span>Click any highlighted text to change it.</span>${m ? `<button type="button" data-manage="${m[0]}">Manage ${esc(m[1])} →</button>` : ''}`;
  document.body.prepend(bar);
  bar.onclick = e => { const b = e.target.closest('[data-manage]'); if (b) window.parent.location.hash = b.dataset.manage; };
  document.addEventListener('click', e => {
    if (e.target.closest('#editBar')) return;
    const t = e.target.closest('[data-edit-watch],[data-edit-photo],[data-edit],[data-edit-unit],[data-edit-member],[data-edit-slot],[data-edit-event],[data-edit-group]'); if (!t) return;
    e.preventDefault(); e.stopPropagation();
    if (t.dataset.editWatch) return editWatch();
    if (t.dataset.editPhoto) return editPhoto(t.dataset.editPhoto);
    if (t.dataset.edit) return editField(t.dataset.edit);
    if (t.dataset.editUnit) { const u = STAFF.S.units.get(t.dataset.editUnit); if (u) { reloadWhenClosed(); STAFF.unitForm(u); } return; }
    if (t.dataset.editEvent) { reloadWhenClosed(); STAFF.openEvent(t.dataset.editEvent); return; }
    if (t.dataset.editGroup) { reloadWhenClosed(); STAFF.openGroup(t.dataset.editGroup); return; }
    if (t.dataset.editSlot) { const sl = STAFF.S.slots.get(t.dataset.editSlot); if (sl) { reloadWhenClosed(); STAFF.shiftForm(sl); } return; }
    if (t.dataset.editMember) { reloadWhenClosed(); STAFF.openMember(t.dataset.editMember, { team: true }); }
  }, true);
}
}
