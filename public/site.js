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

let SITE = {}, MINS = [], OPS = [], GIV = { mode: 'none' };
const byId = id => MINS.find(m => m.id === id);
const kids = id => MINS.filter(m => (m.parentId || null) === (id || null)).sort((a, b) => a.name.localeCompare(b.name));
const desc = id => [id, ...kids(id).flatMap(k => desc(k.id))];
const openIn = id => { const s = new Set(desc(id)); return OPS.filter(o => s.has(o.unitId)).reduce((n, o) => n + o.open, 0); };
const lines = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);

/* ---------- chrome ---------- */
function chrome() {
  const links = [['/', 'Home', 'home'], ['/ministries', 'Ministries', 'ministries'], ['/serve', 'Serve', 'serve'], ...(GIV.mode !== 'none' ? [['/give', 'Give', 'give']] : []), ['/#visit', 'Plan a visit', 'visit']];
  $('#hd').innerHTML = `<div class="wrap"><a class="logo" href="/">${LOGO}<span>${esc(SITE.name)}</span></a><nav aria-label="Main">${links.map(([h, t, k]) => `<a href="${h}" class="${k === page ? 'on' : ''} ${k === (GIV.mode !== 'none' ? 'give' : 'serve') ? 'cta' : ''}">${t}</a>`).join('')}</nav></div>`;
  const contact = [SITE.address && esc(SITE.address).replace(/\n/g, ', '), SITE.email && `<a href="mailto:${esc(SITE.email)}">${esc(SITE.email)}</a>`, SITE.phone && `<a href="tel:${esc(SITE.phone.replace(/[^\d+]/g, ''))}">${esc(SITE.phone)}</a>`].filter(Boolean);
  $('#ft').innerHTML = `<div class="wrap"><div><b>${esc(SITE.name)}</b><br>${contact.join('<br>') || esc(SITE.tagline)}</div><div><a href="/ministries">Ministries</a> · <a href="/serve">Serve</a> · ${GIV.mode !== 'none' ? '<a href="/give">Give</a> · ' : ''}<a href="/#visit">Plan a visit</a><br><a href="/admin">Staff sign in</a><br><small>We count visits anonymously, with no cookies.</small></div></div>`;
}

/* ---------- shared pieces ---------- */
const opCard = o => { const d = parse(o.date); return `<article class="op"><div class="cal" style="--c:${esc(o.color)}"><small>${esc(d.toLocaleDateString(undefined, { month: 'short' }))}</small><b>${d.getDate()}</b><small>${esc(d.toLocaleDateString(undefined, { weekday: 'short' }))}</small></div>
 <div><span class="path"><span class="dot" style="--c:${esc(o.color)}"></span>${esc(o.ministry.slice(-2).join(' › '))}</span><h3>${esc(o.role)}</h3><div class="meta">${esc(o.title)} · ${esc(fmtTime(o.start))}${o.end ? '–' + esc(fmtTime(o.end)) : ''}</div>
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
const personFields = `<div class="two"><label>Your name<input name="name" id="d-name" required maxlength="80" autocomplete="name"></label><label>Email<input type="email" name="email" id="d-email" required maxlength="120" autocomplete="email"></label></div>
 <label>Phone <span class="note" style="display:inline">optional</span><input type="tel" name="phone" id="d-phone" maxlength="40" autocomplete="tel"></label>
 <label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>`;
function signup(id) {
  const o = OPS.find(x => x.id === id); if (!o) return;
  track('signup_open');
  dlg.innerHTML = `<form><div class="dh"><h2 style="font-size:28px">Sign up to serve</h2><button type="button" class="x" data-x aria-label="Close">✕</button></div>
   <div class="summary"><b>${esc(o.role)}</b> · ${esc(o.ministry.join(' › '))}<small>${esc(o.title)} — ${esc(fmtDay(o.date))}, ${esc(fmtTime(o.start))}${o.end ? '–' + esc(fmtTime(o.end)) : ''}</small>${o.notes ? `<small>${esc(o.notes)}</small>` : ''}</div>
   ${personFields}<p class="msg bad" role="alert"></p><button type="submit" class="btn">Count me in</button><p class="note">A ministry leader will confirm with you by email. We only use your details to organise serving.</p></form>`;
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
   ${personFields}${MINS.length ? `<div><div style="font-weight:700;font-size:15px;margin-bottom:6px">I'm interested in</div><div class="checks">${tree(null, 0)}</div></div>` : ''}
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
R.home = () => {
  $('#hName').textContent = SITE.name; $('#hTag').textContent = SITE.tagline || '';
  $('#times').innerHTML = lines(SITE.services).slice(0, 4).map(t => `<span>${esc(t)}</span>`).join('');
  $('#opsHome').innerHTML = OPS.length ? OPS.slice(0, 6).map(opCard).join('') : '<div class="empty">Every shift is covered right now. Tell us where you would like to help and we will be in touch.</div>';
  $('#minsHome').innerHTML = kids(null).map(m => `<article class="min" style="--c:${esc(m.color)}"><h3>${esc(m.name)}</h3>${m.description ? `<p>${esc(m.description)}</p>` : ''}${kids(m.id).length ? `<div class="chips">${kids(m.id).map(k => `<span class="chip">${esc(k.name)}</span>`).join('')}</div>` : ''}<button type="button" class="btn s" data-int="${esc(m.id)}">I'm interested</button></article>`).join('') || '<p>Ministries will appear here soon.</p>';
  $('#about').textContent = SITE.about || '';
  $('#vTimes').textContent = lines(SITE.services).join('\n') || 'Service times coming soon';
  const dl = [['Where', SITE.address], ['Email', SITE.email && `<a href="mailto:${esc(SITE.email)}">${esc(SITE.email)}</a>`, true], ['Phone', SITE.phone && `<a href="tel:${esc(SITE.phone.replace(/[^\d+]/g, ''))}">${esc(SITE.phone)}</a>`, true]].filter(x => x[1]);
  $('#vInfo').innerHTML = dl.length ? dl.map(([k, v, raw]) => `<div><dt>${k}</dt><dd>${raw ? v : esc(v)}</dd></div>`).join('') : '<div><dt>Contact</dt><dd>Add your address, email and phone in the admin settings.</dd></div>';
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
  const node = (m, d) => { const k = kids(m.id), o = openIn(m.id); return `<div class="node" style="padding-left:${d * 22}px"><div><b>${esc(m.name)}</b><span class="kind">${m.kind === 'group' ? 'Group' : 'Ministry'}</span>${m.description ? `<p>${esc(m.description)}</p>` : ''}</div><div class="acts">${o ? `<a class="link" href="/serve?m=${encodeURIComponent(m.id)}">${o} open spot${o === 1 ? '' : 's'}</a>` : ''}<button type="button" class="btn s o" data-int="${esc(m.id)}">I'm interested</button></div></div>${k.map(x => node(x, d + 1)).join('')}`; };
  $('#tree').innerHTML = kids(null).map(m => { const o = openIn(m.id); return `<section class="top" style="--c:${esc(m.color)}" id="m-${esc(m.id)}"><div class="hd"><div><h2 style="font-size:30px">${esc(m.name)}</h2>${m.description ? `<p>${esc(m.description)}</p>` : ''}</div><div style="display:flex;gap:10px;flex-wrap:wrap">${o ? `<a class="btn s" href="/serve?m=${encodeURIComponent(m.id)}">${o} open spot${o === 1 ? '' : 's'}</a>` : ''}<button type="button" class="btn s" data-int="${esc(m.id)}">I'm interested</button></div></div>${kids(m.id).length ? `<div class="kids">${kids(m.id).map(k => node(k, 0)).join('')}</div>` : ''}</section>`; }).join('') || '<div class="empty">Ministries will appear here soon.</div>';
};
R.give = () => {
  const q = new URLSearchParams(location.search), box = $('#giveBox');
  const banner = q.get('thanks') ? '<p class="gbanner ok">Thank you for your generosity! Your gift has been received. Stripe will email you a receipt if you gave your email address.</p>' : q.get('cancelled') ? '<p class="gbanner">No problem. Nothing was charged. You can give whenever you are ready.</p>' : '';
  if (GIV.mode === 'link' && /^https:\/\//.test(GIV.link)) { box.innerHTML = `${banner}<p style="margin-top:0">${esc(GIV.note || 'Thank you for supporting our church family. Giving is handled securely on our giving partner\'s website.')}</p><a class="btn" href="${esc(GIV.link)}" rel="noopener">Give online</a>`; return; }
  if (GIV.mode === 'info') { box.innerHTML = `<p style="margin-top:0">${esc(GIV.note || 'Thank you for supporting our church family. Here is how you can give:')}</p><div class="gbox" style="white-space:pre-wrap;line-height:1.7">${esc(GIV.info)}</div>${/^https:\/\//.test(GIV.bankLink || '') ? `<p><a class="btn" href="${esc(GIV.bankLink)}" rel="noopener">${esc(GIV.bankLabel || 'Give through my bank')}</a></p>` : ''}`; return; }
  if (GIV.mode !== 'stripe') { box.innerHTML = `${banner}<div class="empty">Online giving is not set up yet. Please ask a member of our team how to give.</div>`; return; }
  const money = n => new Intl.NumberFormat(undefined, { style: 'currency', currency: GIV.currency.toUpperCase(), maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
  const S = { monthly: false, amount: GIV.amounts[1] || GIV.amounts[0], custom: '' };
  box.innerHTML = `${banner}<form id="gf" novalidate>
   <div class="freq" role="group" aria-label="How often"><button type="button" data-f="once" aria-pressed="true">Give once</button><button type="button" data-f="monthly" aria-pressed="false">Monthly</button></div>
   <div class="amts" role="group" aria-label="Amount">${GIV.amounts.map(a => `<button type="button" data-a="${a}" aria-pressed="false">${money(a)}</button>`).join('')}<label class="cust"><span class="sr">Other amount</span><input id="g-custom" inputmode="decimal" placeholder="Other amount" autocomplete="off"></label></div>
   <label>Fund<select id="g-fund">${GIV.funds.map(f => `<option>${esc(f)}</option>`).join('')}</select></label>
   <label>Email for your receipt <span class="note" style="display:inline">optional</span><input type="email" id="g-email" maxlength="120" autocomplete="email"></label>
   <p class="msg bad" id="g-msg" role="alert"></p>
   <button type="submit" class="btn" id="g-go"></button>
   <p class="note">${esc(GIV.note || 'You will finish on Stripe\'s secure payment page. We never see or store your card details.')}</p></form>`;
  const amt = () => (S.custom !== '' ? Number(S.custom) : S.amount), go = $('#g-go');
  const paint = () => {
    box.querySelectorAll('[data-f]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.f === 'monthly') === S.monthly)));
    box.querySelectorAll('[data-a]').forEach(b => b.setAttribute('aria-pressed', String(S.custom === '' && Number(b.dataset.a) === S.amount)));
    const a = amt(); go.textContent = a >= 1 ? `Give ${money(a)}${S.monthly ? ' every month' : ''}` : 'Give';
  };
  box.addEventListener('click', e => { const f = e.target.closest('[data-f]'), a = e.target.closest('[data-a]'); if (f) S.monthly = f.dataset.f === 'monthly'; if (a) { S.amount = Number(a.dataset.a); S.custom = ''; $('#g-custom').value = ''; } if (f || a) paint(); });
  $('#g-custom').addEventListener('input', e => { S.custom = e.target.value.replace(/[^\d.]/g, ''); paint(); });
  $('#gf').addEventListener('submit', async e => {
    e.preventDefault(); const msg = $('#g-msg'); msg.textContent = '';
    const a = amt(); if (!(a >= 1 && a <= 100000)) { msg.textContent = 'Please enter an amount between 1 and 100,000.'; return; }
    go.disabled = true; track('give_start');
    try {
      const d = await post('/api/public/give', { amount: a, fund: $('#g-fund').value, recurring: S.monthly, email: $('#g-email').value });
      if (!/^https:\/\//.test(d.url || '')) throw new Error('Something went wrong. Please try again.');
      location.href = d.url;
    } catch (err) { msg.textContent = err.message; go.disabled = false; }
  });
  paint();
};
R.notfound = () => {};

async function refreshOps() { try { OPS = await (await fetch('/api/public/opportunities')).json(); R[page]?.(); } catch {} }
(async () => {
  try {
    const [s, o] = await Promise.all([fetch('/api/public/site').then(r => r.json()), fetch('/api/public/opportunities').then(r => r.json())]);
    SITE = s.site; MINS = s.ministries; OPS = o; GIV = s.giving || GIV;
    document.title = (document.body.dataset.title ? document.body.dataset.title + ' · ' : '') + SITE.name;
    chrome(); R[page]?.();
    if (page !== 'notfound') track();
  } catch { const m = $('main'); if (m) m.insertAdjacentHTML('afterbegin', '<div class="wrap"><div class="empty" style="margin:24px 0">We could not load this page. Please refresh to try again.</div></div>'); }
})();
}
