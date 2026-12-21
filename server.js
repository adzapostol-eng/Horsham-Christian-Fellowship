// Horsham Christian Fellowship: public church website + volunteer scheduling admin, in one small Node server.
// No third-party packages: node:http for the web, node:sqlite for storage.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { docs, users, sessions } = require('./lib/db');
const analytics = require('./lib/analytics');
const giving = require('./lib/giving');
const checkin = require('./lib/checkin');
const roles = require('./lib/roles');
const roleCfg = () => docs.get('rolecfg', 'cfg') || { id: 'cfg', edited: {}, custom: {} };

const visitors = require('./lib/visitors');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const COOKIE = 'flock_sid';
const VCOOKIE = 'hcf_vid';
const ADMIN_COLS = new Set(['units', 'people', 'slots', 'settings', 'members', 'families', 'groups', 'events', 'attendance']);

/* ---------- small helpers ---------- */
const pad = n => String(n).padStart(2, '0');
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return localDate(new Date(y, m - 1, d + n)); };
const clean = (v, max = 200) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const emailOk = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const uid = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8' };
const SECURITY = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'SAMEORIGIN'
};

function send(res, status, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(status, { ...SECURITY, 'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
}
function serveFile(res, file, status = 200) {
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Not found');
    const ext = path.extname(file);
    res.writeHead(status, { ...SECURITY, 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300' });
    res.end(buf);
  });
}
function readJson(req, limit = 2e6) {
  return new Promise((resolve, reject) => {
    if (!/application\/json/.test(req.headers['content-type'] || '')) return reject(Object.assign(new Error('Expected JSON'), { status: 415 }));
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Too large'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(Object.assign(new Error('Bad JSON'), { status: 400 })); } });
    req.on('error', reject);
  });
}
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=').map(decodeURIComponent)).filter(a => a[0]));
const isHttps = req => process.env.COOKIE_SECURE === '1' || req.headers['x-forwarded-proto'] === 'https' || req.socket.encrypted;
const vCookie = (req, token, maxAge) => `${VCOOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`;
const sessionCookie = (req, token, maxAge) => `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`;
const ip = req => (process.env.TRUST_PROXY === '1' && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress;

// Simple in-memory rate limiter: `max` hits per `win` ms per key.
const hits = new Map();
function limited(key, max, win) {
  const now = Date.now(), a = (hits.get(key) || []).filter(t => now - t < win);
  a.push(now); hits.set(key, a);
  return a.length > max;
}
setInterval(() => { const now = Date.now(); for (const [k, a] of hits) if (!a.some(t => now - t < 36e5)) hits.delete(k); sessions.sweep(); visitors.sessions.sweep(); analytics.prune(); }, 6e5).unref();
const trk = (req, o) => analytics.track({ ip: ip(req), ua: req.headers['user-agent'] || '', dnt: req.headers.dnt === '1' || req.headers['sec-gpc'] === '1', ...o });

/* ---------- live updates for signed-in admins (Server-Sent Events) ---------- */
const streams = new Set();
function broadcast(ops, origin) {
  for (const s of streams) {
    const mine = ops.filter(o => roles.canRead(s.role, o.col)); // each person only hears about data their role may read
    if (mine.length) s.write(`data: ${JSON.stringify({ ops: mine, origin })}\n\n`);
  }
}
setInterval(() => { for (const s of streams) s.write(': ping\n\n'); }, 25000).unref();

/* ---------- public data (never exposes volunteers' names or contact details) ---------- */
const live = s => (s.assigned || []).filter(a => a.st !== 'declined');
function unitPath(units, id) { const out = []; let u = units.get(id), g = 0; while (u && g++ < 30) { out.unshift(u.name); u = units.get(u.parentId); } return out; }
function unitColor(units, id) { let u = units.get(id), g = 0; while (u && g++ < 30) { if (u.color) return u.color; u = units.get(u.parentId); } return '#7a4a5a'; }
// Church logo and banner: uploaded images kept as data URLs in the "brand" settings document, served as plain images.
const IMG_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const brandImg = kind => { const b = docs.get('settings', 'brand') || {}, d = b[kind]; return typeof d === 'string' && d.length < 600000 && IMG_RE.test(d) ? { d, v: String(b.v || '') } : null; };
// Photos for the home page sections, one settings document per section (key "homepic-<name>").
// Editable text for the home page sections, sent to the public site.
const SECTION_TEXT = ['welcomeTitle', 'welcomeText', 'wantTitle', 'wantText', 'missionTitle', 'missionText', 'partnerTitle', 'partnerText', 'teamTitle', 'lifeTitle', 'watchTitle', 'watchText', 'watchLink', 'watchSchedule', 'watchShowSchedule'];
for (let i = 1; i <= 3; i++) SECTION_TEXT.push('value' + i + 'Title', 'value' + i + 'Text', 't' + i + 'Quote', 't' + i + 'Name');
for (let i = 1; i <= 4; i++) SECTION_TEXT.push('team' + i + 'Name', 'team' + i + 'Role');
SECTION_TEXT.push('serveTitle', 'serveHelpTitle', 'serveHelpText', 'ministriesTitle', 'ministriesText', 'eventsTitle', 'eventsText', 'giveTitle', 'giveText', 'groupsTitle', 'groupsText', 'pageTeamTitle', 'pageTeamText');
for (let i = 1; i <= 5; i++) SECTION_TEXT.push('faq' + i + 'Q', 'faq' + i + 'A');
const HOME_PICS = ['watch', 'mission', 'partner', 'team1', 'team2', 'team3', 'team4', 'life1', 'life2', 'life3', 'life4'];
const homePic = key => { const d = (docs.get('settings', 'homepic-' + key) || {}).d; return typeof d === 'string' && d.length < 600000 && IMG_RE.test(d) ? d : null; };
function sendBrand(req, res, kind) {
  const img = brandImg(kind); if (!img) return send(res, 404, { error: 'No image' });
  const etag = '"' + kind + '-' + img.v + '"';
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag }); return res.end(); }
  const m = img.d.match(/^data:(image\/[a-z]+);base64,(.*)$/);
  res.writeHead(200, { 'Content-Type': m[1], 'Cache-Control': 'no-cache', ETag: etag, 'X-Content-Type-Options': 'nosniff' }); res.end(Buffer.from(m[2], 'base64'));
}
const HOME_SECS = ['hero', 'welcome', 'mission', 'want', 'watch', 'team', 'life', 'testi', 'partner', 'connect', 'faq', 'loop', 'contact', 'visit'], MENU_KEYS = ['home', 'ministries', 'serve', 'team', 'events', 'groups', 'give', 'visit'];
const idList = (v, ok) => Array.isArray(v) ? [...new Set(v.filter(x => ok.includes(x)))] : [];
function layoutOf(site) {
  const o = (v, ok) => { const a = idList(v, ok); return [...a, ...ok.filter(x => !a.includes(x))]; };
  return { home: o(site.homeOrder, HOME_SECS), homeHidden: idList(site.homeHidden, HOME_SECS.filter(x => x !== 'hero')), menu: o(site.menuOrder, MENU_KEYS), menuHidden: idList(site.menuHidden, MENU_KEYS.filter(x => x !== 'home')) };
}
// A ministry's banner or logo picture: only a small, well-formed JPEG/PNG/WebP data URL is published.
const unitImage = u => (typeof u.image === 'string' && u.image.length < 300000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(u.image) ? u.image : '');
// A ministry's public contact is whatever an admin typed into its "Public contact" fields: nothing is taken from the people directory.
function unitContact(u) {
  const email = emailOk(String(u.contactEmail || '').trim()) ? String(u.contactEmail).trim().slice(0, 120) : '', phone = clean(u.contactPhone, 40), name = clean(u.contactName, 80);
  return email || phone ? { name, email, phone } : null;
}
// New website accounts become "member", unless the church deleted that status (then the first status that remains).
function newMemberStatus() {
  const site = docs.site(), base = ['member', 'regular', 'visitor', 'child', 'inactive'].filter(k => !(site.hiddenStatuses || []).includes(k));
  return base.includes('member') ? 'member' : base[0] || (site.customStatuses && site.customStatuses[0] && site.customStatuses[0].id) || 'member';
}
function publicSite() {
  const site = docs.site();
  const units = docs.all('units');
  const map = new Map(units.map(u => [u.id, u]));
  return {
    layout: layoutOf(site),
    homePics: HOME_PICS.filter(k => homePic(k)),
    brand: { eventsBanner: !!brandImg('bannerEvents'), logo: !!brandImg('logo'), banner: !!brandImg('banner'), v: String((docs.get('settings', 'brand') || {}).v || '') },
    site: { name: site.name, tagline: site.tagline, about: site.about, services: site.services, address: site.address, email: site.email, phone: site.phone, ...Object.fromEntries(SECTION_TEXT.map(k => [k, String(site[k] || '').slice(0, 600)])) },
    giving: giving.publicInfo(),
    events: publicEvents(),
    hasTeam: docs.all('members').some(m => m.onTeam && m.name),
    groups: docs.all('groups').filter(g => g.open && g.name).map(g => ({ id: g.id, name: g.name, description: g.description || '', day: g.day || '', time: g.time || '', place: g.place || '' })).sort((a, b) => a.name.localeCompare(b.name)),
    ministries: units.map(u => ({ id: u.id, name: u.name, kind: u.kind, parentId: map.has(u.parentId) ? u.parentId : null, description: u.description || '', color: unitColor(map, u.id), contact: unitContact(u), image: unitImage(u) }))
  };
}
const regCount = e => (e.regs || []).reduce((n, r) => n + (Number(r.n) || 1), 0);
// Sign-ups for one date. One-off events keep all their sign-ups; a repeating event keeps each sign-up with its date (r.d).
const regsOn = (e, date) => (e.regs || []).filter(r => !r.d || r.d === date);
const countOn = (e, date) => regsOn(e, date).reduce((n, r) => n + (Number(r.n) || 1), 0);
// Dates on which an event happens between two dates (inclusive). A repeating event has a rule: weekly or monthly, until a date.
function occurrences(e, from, to) {
  if (!e.repeat) return e.date >= from && e.date <= to ? [e.date] : [];
  const until = e.repeatUntil && e.repeatUntil < to ? e.repeatUntil : to, out = [];
  if (e.repeat === 'weekly' && Array.isArray(e.days) && e.days.length) { // weekly on chosen days of the week
    const want = new Set(e.days.map(Number));
    for (let i = 0; i <= 800; i++) { const d = addDays(e.date, i); if (d > until) break; const [y, m, dd] = d.split('-').map(Number); if (want.has(new Date(y, m - 1, dd).getDay()) && d >= from) out.push(d); }
    return out;
  }
  const [y0, m0, day0] = e.date.split('-').map(Number);
  for (let n = 0; n < 800; n++) {
    let d;
    if (e.repeat === 'weekly') d = addDays(e.date, 7 * n);
    else { // monthly: same day each month, or the last day of shorter months; counted from the start date each time
      const first = new Date(y0, m0 - 1 + n, 1), last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
      d = localDate(new Date(first.getFullYear(), first.getMonth(), Math.min(day0, last)));
    }
    if (d > until) break;
    if (d >= from) out.push(d);
  }
  return out;
}

function publicEvents() {
  const t = localDate(), to = addDays(t, 120);
  return docs.all('events').filter(e => e.public && e.title && (e.repeat || e.date >= t))
    .flatMap(e => occurrences(e, t, to).map(date => ({
      id: e.id, title: e.title, date, start: e.start || '', end: e.end || '', location: e.location || '', description: e.description || '', image: unitImage(e),
      repeat: e.repeat || '', days: Array.isArray(e.days) ? e.days : [], allDay: !!e.allDay, endDate: e.endDate || '', register: !!e.reg, spots: e.capacity > 0 ? Math.max(0, e.capacity - countOn(e, date)) : null
    })))
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).slice(0, 60);
}
function publicOpportunities() {
  const units = new Map(docs.all('units').map(u => [u.id, u]));
  const t = localDate(), end = addDays(t, 60);
  return docs.all('slots')
    .filter(s => s.date >= t && s.date <= end)
    .map(s => ({ id: s.id, date: s.date, start: s.start, end: s.end || '', title: s.title, role: s.role, unitId: s.unitId, ministry: unitPath(units, s.unitId), color: unitColor(units, s.unitId), notes: s.notes || '', needed: +s.needed || 0, open: Math.max(0, (+s.needed || 0) - live(s).length) }))
    .filter(s => s.open > 0)
    .sort((a, b) => (a.date + a.start + a.title).localeCompare(b.date + b.start + b.title));
}
function findOrCreatePerson({ name, email, phone }) {
  const people = docs.all('people');
  let p = people.find(x => (x.email || '').toLowerCase() === email.toLowerCase());
  if (!p) p = { id: uid('p'), name, email, phone, unitIds: [], blackouts: [], fromWeb: true, joined: new Date().toISOString() };
  else { p = { ...p }; if (!p.phone && phone) p.phone = phone; }
  return p;
}

/* ---------- visitor accounts ("My account") ---------- */
function myData(v) {
  const t = localDate(), out = { visitor: { name: v.name, email: v.email, phone: v.phone }, linked: false, events: [], groupRequests: [] };
  out.events = docs.all('events').filter(e => (e.regs || []).some(r => r.vid === v.id)).sort((a, b) => a.date.localeCompare(b.date)).map(e => ({ title: e.title, date: e.date, start: e.start || '', location: e.location || '', upcoming: e.date >= t, n: (e.regs.find(r => r.vid === v.id) || {}).n || 1 }));
  out.groupRequests = docs.all('groups').filter(g => (g.requests || []).some(r => r.vid === v.id)).map(g => ({ name: g.name }));
  const mem = v.memberId && docs.get('members', v.memberId);
  if (!mem) return out;
  out.linked = true;
  out.groups = docs.all('groups').filter(g => (g.memberIds || []).includes(mem.id)).map(g => ({ name: g.name, day: g.day || '', time: g.time || '', place: g.place || '' }));
  const att = docs.all('attendance').filter(a => (a.present || []).includes(mem.id)).map(a => a.date).sort().reverse();
  out.attendance = { last: att[0] || '', recent: att.filter(d => d >= addDays(t, -84)).length };
  out.qr = '/c/' + checkin.tokenFor(mem.id);
  const per = mem.personId && docs.get('people', mem.personId);
  if (per) {
    const units = new Map(docs.all('units').map(u => [u.id, u]));
    out.shifts = docs.all('slots').filter(s => s.date >= t && (s.assigned || []).some(a => a.p === per.id && a.st !== 'declined')).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).slice(0, 12).map(s => ({ date: s.date, start: s.start, end: s.end || '', role: s.role, title: s.title, unit: units.get(s.unitId)?.name || '', status: (s.assigned.find(a => a.p === per.id) || {}).st }));
    out.shiftLink = '/c/' + checkin.tokenFor(per.id);
  }
  return out;
}
async function meApi(req, res, url, vis) {
  const p = url.pathname, m = req.method;
  if (p === '/api/me' && m === 'GET') return send(res, 200, vis ? myData(vis) : { visitor: null });
  if (m !== 'POST') return send(res, 404, { error: 'Not found' });
  if (req.headers['x-requested-with'] !== 'flock') return send(res, 403, { error: 'Bad request origin.' });
  const token = cookies(req)[VCOOKIE];
  if (p === '/api/me/register') {
    if (limited('vreg:' + ip(req), 5, 36e5)) return send(res, 429, { error: 'Too many new accounts from here. Please try again later.' });
    const b = await readJson(req, 5000);
    if (b.website) return send(res, 200, { ok: true });
    const name = clean(b.name, 80), email = clean(b.email, 120), phone = clean(b.phone, 40);
    if (!name || !emailOk(email)) return send(res, 400, { error: 'Please give your name and a valid email address.' });
    const id = visitors.register({ name, email, phone, password: String(b.password || '') });
    // Everyone who makes an account is added to the directory as a member and linked to it. If someone with that
    // email is already in the directory we do NOT link automatically (anyone could type another person's email);
    // staff link those in People → Website accounts.
    if (!docs.all('members').some(x => (x.email || '').toLowerCase() === email.toLowerCase())) {
      const parts = name.split(/\s+/), first = parts.shift() || name, last = parts.join(' ');
      const mem = { id: 'm' + crypto.randomBytes(6).toString('hex'), first, last, name, email, phone, address: '', birthday: '', status: newMemberStatus(), familyId: '', tags: ['website account'], notes: '', joined: new Date().toISOString().slice(0, 10) };
      docs.put('members', mem); visitors.link(id, mem.id);
      broadcast([{ col: 'members', id: mem.id, data: mem }], 'web-account');
    }
    return send(res, 200, { ok: true }, { 'Set-Cookie': vCookie(req, visitors.sessions.create(id), 60 * 86400) });
  }
  if (p === '/api/me/login') {
    if (limited('vlogin:' + ip(req), 10, 9e5)) return send(res, 429, { error: 'Too many attempts. Wait 15 minutes and try again.' });
    const b = await readJson(req, 2000);
    const id = visitors.login(clean(b.email, 120), String(b.password || ''));
    if (!id) return send(res, 401, { error: 'That email and password do not match.' });
    return send(res, 200, { ok: true }, { 'Set-Cookie': vCookie(req, visitors.sessions.create(id), 60 * 86400) });
  }
  if (p === '/api/me/logout') { if (token) visitors.sessions.end(token); return send(res, 200, { ok: true }, { 'Set-Cookie': vCookie(req, '', 0) }); }
  if (!vis) return send(res, 401, { error: 'Please sign in.' });
  if (p === '/api/me/profile') {
    const b = await readJson(req, 2000), name = clean(b.name, 80);
    if (!name) return send(res, 400, { error: 'Please enter your name.' });
    visitors.setProfile(vis.id, name, clean(b.phone, 40));
    return send(res, 200, { ok: true });
  }
  if (p === '/api/me/password') {
    const b = await readJson(req, 2000);
    if (!visitors.checkPassword(vis.id, String(b.current || ''))) return send(res, 400, { error: 'Your current password is not right.' });
    if (String(b.next || '').length < 8) return send(res, 400, { error: 'The new password needs at least 8 characters.' });
    visitors.setPassword(vis.id, String(b.next)); visitors.sessions.endForUser(vis.id, token);
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: 'Not found' });
}

/* ---------- routes ---------- */
async function api(req, res, url) {
  const p = url.pathname, m = req.method;
  const token = cookies(req)[COOKIE];
  const me = sessions.user(token);
  const vis = visitors.sessions.user(cookies(req)[VCOOKIE]);

  // Public
  if (p === '/api/public/site' && m === 'GET') return send(res, 200, publicSite());
  if (p === '/api/public/team' && m === 'GET') {
    // Only people an administrator has chosen to show on the "Meet our team" page, and only these fields.
    return send(res, 200, docs.all('members').filter(x => x.onTeam && x.name).sort((a, b) => (Number(a.teamOrder) || 99) - (Number(b.teamOrder) || 99) || a.name.localeCompare(b.name)).map(x => ({
      id: x.id, name: x.name, title: clean(x.teamTitle, 80), bio: clean(x.teamBio, 1200).slice(0, 1200),
      photo: /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(x.teamPhoto || '') && x.teamPhoto.length < 90000 ? x.teamPhoto : ''
    })));
  }
  if (p === '/api/public/opportunities' && m === 'GET') return send(res, 200, publicOpportunities());
  if (p === '/api/public/hit' && m === 'POST') {
    const b = await readJson(req, 2000);
    if (!limited('hit:' + ip(req), 200, 6e5)) trk(req, { path: b.path, ref: b.ref, type: b.type });
    return send(res, 204, '');
  }
  if ((p === '/api/checkin/view' || p === '/api/checkin/act') && m === 'POST') {
    if (limited('ci:' + ip(req), 60, 6e5)) return send(res, 429, { error: 'Too many attempts. Please wait a few minutes.' });
    const b = await readJson(req, 2000);
    if (p === '/api/checkin/view') return send(res, 200, checkin.view(clean(b.token, 60)));
    return send(res, 200, checkin.selfAct(clean(b.token, 60), clean(b.slot, 60), clean(b.action, 10)));
  }
  if (p === '/api/public/event-register' && m === 'POST') {
    if (limited('pub:' + ip(req), 15, 6e5)) return send(res, 429, { error: 'Too many requests from here. Please try again later.' });
    const b = await readJson(req, 5000);
    if (b.website) return send(res, 200, { ok: true });
    const name = clean(b.name, 80), email = clean(b.email, 120), phone = clean(b.phone, 40), n = Math.min(10, Math.max(1, parseInt(b.guests, 10) || 1));
    if (!name || !emailOk(email)) return send(res, 400, { error: 'Please give your name and a valid email address.' });
    const out = docs.tx(() => {
      const ev = docs.get('events', clean(b.eventId, 80));
      if (!ev || !ev.public || !ev.reg) return { error: 'Sign-up for this event is not open.' };
      const t = localDate(), date = ev.repeat ? clean(b.date, 10) : ev.date;
      const when = ev.repeat ? occurrences(ev, t, addDays(t, 120)) : (ev.date >= t ? [ev.date] : []);
      if (!when.includes(date)) return { error: 'Sign-up for this date is not open.' };
      if (regsOn(ev, date).some(r => (r.email || '').toLowerCase() === email.toLowerCase())) return { error: 'This email address is already signed up.' };
      const left = ev.capacity > 0 ? ev.capacity - countOn(ev, date) : Infinity;
      if (left < n) return { error: left > 0 ? `Only ${left} spot${left === 1 ? '' : 's'} left.` : 'Sorry, this event is full.' };
      ev.regs = [...(ev.regs || []), { id: uid('r'), name, email, phone, n, at: new Date().toISOString(), web: true, ...(ev.repeat ? { d: date } : {}), ...(vis ? { vid: vis.id } : {}) }].slice(-2000);
      docs.put('events', ev);
      return { ev };
    });
    if (out.error) return send(res, 409, { error: out.error });
    broadcast([{ col: 'events', id: out.ev.id, data: out.ev }], 'web-event');
    return send(res, 200, { ok: true });
  }
  if (p === '/api/public/group-join' && m === 'POST') {
    if (limited('pub:' + ip(req), 15, 6e5)) return send(res, 429, { error: 'Too many requests from here. Please try again later.' });
    const b = await readJson(req, 5000);
    if (b.website) return send(res, 200, { ok: true });
    const name = clean(b.name, 80), email = clean(b.email, 120), phone = clean(b.phone, 40), message = clean(b.message, 500);
    if (!name || !emailOk(email)) return send(res, 400, { error: 'Please give your name and a valid email address.' });
    const out = docs.tx(() => {
      const g = docs.get('groups', clean(b.groupId, 80));
      if (!g || !g.open) return { error: 'This group is not taking sign-ups.' };
      if ((g.requests || []).some(r => r.email.toLowerCase() === email.toLowerCase())) return { ok: true };
      g.requests = [...(g.requests || []), { id: uid('q'), name, email, phone, message, at: new Date().toISOString(), ...(vis ? { vid: vis.id } : {}) }].slice(-100);
      docs.put('groups', g);
      return { g };
    });
    if (out.error) return send(res, 409, { error: out.error });
    if (out.g) broadcast([{ col: 'groups', id: out.g.id, data: out.g }], 'web-group');
    return send(res, 200, { ok: true });
  }
  if (p.startsWith('/api/me')) return await meApi(req, res, url, vis);
  if (p === '/api/public/signup' && m === 'POST') {
    if (limited('pub:' + ip(req), 15, 6e5)) return send(res, 429, { error: 'Too many sign-ups from here. Please try again later.' });
    const b = await readJson(req, 2e4);
    const name = clean(b.name, 80), email = clean(b.email, 120), phone = clean(b.phone, 40);
    if (b.website) return send(res, 200, { ok: true }); // honeypot
    if (!name || !emailOk(email)) return send(res, 400, { error: 'Please give your name and a valid email address.' });
    const ids = (Array.isArray(b.slotIds) ? b.slotIds : [b.slotId]).map(x => clean(x, 80)).filter(Boolean).slice(0, 10);
    if (!ids.length) return send(res, 400, { error: 'Choose a shift to sign up for.' });
    const t = localDate();
    const result = docs.tx(() => {
      const person = findOrCreatePerson({ name, email, phone });
      const done = [], skipped = [], ops = [];
      for (const id of ids) {
        const s = docs.get('slots', id);
        if (!s || s.date < t) { skipped.push({ id, why: 'This shift is no longer available.' }); continue; }
        if ((s.assigned || []).some(a => a.p === person.id)) { skipped.push({ id, why: 'You are already signed up for this one.' }); continue; }
        if (live(s).length >= (+s.needed || 0)) { skipped.push({ id, why: 'This shift just filled up.' }); continue; }
        const ns = { ...s, assigned: [...(s.assigned || []), { p: person.id, st: 'pending', via: 'web', at: new Date().toISOString() }] };
        docs.put('slots', ns); ops.push({ col: 'slots', id: ns.id, data: ns });
        if (!(person.unitIds || []).includes(s.unitId)) person.unitIds = [...(person.unitIds || []), s.unitId];
        done.push(id);
      }
      if (done.length) { docs.put('people', person); ops.push({ col: 'people', id: person.id, data: person }); }
      return { done, skipped, ops };
    });
    if (result.ops.length) broadcast(result.ops, 'web');
    if (result.done.length) trk(req, { type: 'signup' });
    return send(res, 200, { ok: true, done: result.done, skipped: result.skipped });
  }
  if (p === '/api/public/interest' && m === 'POST') {
    if (limited('pub:' + ip(req), 15, 6e5)) return send(res, 429, { error: 'Too many requests from here. Please try again later.' });
    const b = await readJson(req, 2e4);
    if (b.website) return send(res, 200, { ok: true });
    const name = clean(b.name, 80), email = clean(b.email, 120), phone = clean(b.phone, 40), message = clean(b.message, 1000);
    if (!name || !emailOk(email)) return send(res, 400, { error: 'Please give your name and a valid email address.' });
    const unitIds = (Array.isArray(b.unitIds) ? b.unitIds : []).map(x => clean(x, 80)).filter(id => docs.get('units', id)).slice(0, 20);
    const person = docs.tx(() => {
      const person = findOrCreatePerson({ name, email, phone });
      person.unitIds = [...new Set([...(person.unitIds || []), ...unitIds])];
      person.interest = [...(person.interest || []), { at: new Date().toISOString(), unitIds, message }].slice(-10);
      person.fromWeb = true; person.webNew = true;
      docs.put('people', person);
      return person;
    });
    broadcast([{ col: 'people', id: person.id, data: person }], 'web');
    trk(req, { type: 'interest' });
    return send(res, 200, { ok: true });
  }

  // Auth
  if (p === '/api/auth/me' && m === 'GET') return send(res, 200, { user: me, needsSetup: users.count() === 0 });
  if (p === '/api/auth/setup' && m === 'POST') {
    if (users.count() > 0) return send(res, 403, { error: 'Setup is already done. Sign in instead.' });
    const b = await readJson(req, 1e4);
    const name = clean(b.name, 80), email = clean(b.email, 120);
    if (!name || !emailOk(email) || String(b.password || '').length < 8) return send(res, 400, { error: 'Give your name, a valid email and a password of at least 8 characters.' });
    const id = users.create(name, email, String(b.password), 'owner');
    const t = sessions.create(id);
    return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, t, 30 * 86400) });
  }
  if (p === '/api/auth/login' && m === 'POST') {
    if (limited('login:' + ip(req), 10, 9e5)) return send(res, 429, { error: 'Too many attempts. Wait 15 minutes and try again.' });
    const b = await readJson(req, 1e4);
    const u = users.verify(clean(b.email, 120), String(b.password || ''));
    if (!u) return send(res, 401, { error: 'That email and password do not match.' });
    const t = sessions.create(u.id);
    return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, t, 30 * 86400) });
  }
  if (p === '/api/auth/logout' && m === 'POST') {
    if (token) sessions.end(token);
    return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
  }

  // Everything below needs a signed-in admin.
  if (!p.startsWith('/api/admin/')) return send(res, 404, { error: 'Not found' });
  if (!me) return send(res, 401, { error: 'Please sign in.' });
  if (m !== 'GET' && req.headers['x-requested-with'] !== 'flock') return send(res, 403, { error: 'Bad request origin.' });

  const need = p.startsWith('/api/admin/giving') ? ['giving'] : p.startsWith('/api/admin/analytics') ? ['analytics'] : p.startsWith('/api/admin/checkin') ? ['schedule', 'desk'] : p === '/api/admin/attend/scan' ? ['people', 'desk'] : p.startsWith('/api/admin/users') ? ['team'] : p.startsWith('/api/admin/visitors') ? ['people'] : null;
  if (need && !roles.can(me.role, ...need)) return send(res, 403, { error: 'Your role does not allow this.' });
  if (p === '/api/admin/checkin/badges' && url.searchParams.get('kind') === 'members' && !roles.can(me.role, 'people', 'desk')) return send(res, 403, { error: 'Your role does not allow this.' });

  if (p === '/api/admin/data' && m === 'GET') {
    const out = { site: docs.site(), me, perms: { role: me.role, label: roles.ROLES[me.role]?.label || me.role, caps: roles.caps(me.role) }, roles: Object.fromEntries(Object.entries(roles.ROLES).map(([k, v]) => [k, { label: v.label, desc: v.desc }])) };
    for (const c of ['units', 'people', 'slots', 'members', 'families', 'groups', 'events', 'attendance']) out[c] = roles.canRead(me.role, c) ? docs.all(c) : [];
    return send(res, 200, out);
  }
  if (p === '/api/admin/giving' && m === 'GET') {
    const days = Math.min(365, Math.max(7, parseInt(url.searchParams.get('days'), 10) || 90));
    return send(res, 200, giving.report(days, url.searchParams.get('all') === '1'));
  }
  if (p === '/api/admin/giving/gift' && m === 'POST') {
    giving.addManual(await readJson(req, 5000));
    return send(res, 200, { ok: true });
  }
  if (p.startsWith('/api/admin/giving/gift/') && m === 'DELETE') {
    giving.removeManual(decodeURIComponent(p.slice('/api/admin/giving/gift/'.length)));
    return send(res, 200, { ok: true });
  }
  if (p === '/api/admin/checkin' && m === 'GET') {
    const d = url.searchParams.get('day');
    return send(res, 200, checkin.board(/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d : undefined));
  }
  if (p === '/api/admin/checkin' && m === 'POST') {
    const b = await readJson(req, 2000);
    return send(res, 200, checkin.adminAct(clean(b.person, 60), clean(b.slot, 60), clean(b.action, 10)));
  }
  if (p === '/api/admin/checkin/scan' && m === 'POST') {
    const b = await readJson(req, 2000);
    const t = String(b.token || '').trim().split('/').pop().split(/[?#]/)[0];
    return send(res, 200, checkin.scan(t));
  }
  if (p === '/api/admin/checkin/badges' && m === 'GET') return send(res, 200, { badges: checkin.badges(url.searchParams.get('kind')) });
  if (p === '/api/admin/attend/scan' && m === 'POST') {
    const b = await readJson(req, 2000);
    const t = String(b.token || '').trim().split('/').pop().split(/[?#]/)[0];
    const mem = checkin.memberByToken(t);
    if (!mem) return send(res, 404, { error: 'That QR code is not recognised. It may have been replaced.' });
    const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : localDate(), service = clean(b.service, 80) || 'Sunday service';
    const id = 'a-' + date + '-' + service.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const rec = docs.tx(() => {
      const r = docs.get('attendance', id) || { id, date, service, present: [] };
      const already = r.present.includes(mem.id);
      if (!already) { r.present = [...r.present, mem.id]; docs.put('attendance', r); }
      return { r, already };
    });
    if (!rec.already) broadcast([{ col: 'attendance', id, data: rec.r }], 'server');
    return send(res, 200, { name: mem.name, already: rec.already });
  }
  if (p === '/api/admin/checkin/reset' && m === 'POST') {
    const b = await readJson(req, 2000);
    return send(res, 200, { token: checkin.resetToken(clean(b.person, 60)) });
  }
  if (p === '/api/admin/checkin/hours' && m === 'GET') {
    const ok = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
    const to = ok(url.searchParams.get('to')) ? url.searchParams.get('to') : localDate();
    const from = ok(url.searchParams.get('from')) ? url.searchParams.get('from') : addDays(to, -30);
    return send(res, 200, { rows: checkin.hours(from, to) });
  }
  if (p === '/api/admin/visitors' && m === 'GET') return send(res, 200, { visitors: visitors.list() });
  const vl = p.match(/^\/api\/admin\/visitors\/(\d+)(\/link)?$/);
  if (vl && m === 'POST' && vl[2]) { const b = await readJson(req, 1000), mid = clean(b.memberId, 80); if (mid && !docs.get('members', mid)) return send(res, 404, { error: 'Person not found.' }); visitors.link(Number(vl[1]), mid); return send(res, 200, { ok: true }); }
  if (vl && m === 'DELETE' && !vl[2]) { visitors.remove(Number(vl[1])); return send(res, 200, { ok: true }); }
  if (p === '/api/admin/analytics' && m === 'GET') {
    const days = Math.min(365, Math.max(7, parseInt(url.searchParams.get('days'), 10) || 30));
    return send(res, 200, { serving: analytics.serving(days), web: analytics.web(days) });
  }
  if (p === '/api/admin/events' && m === 'GET') {
    res.writeHead(200, { ...SECURITY, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 3000\n\n');
    res.role = me.role;
    streams.add(res);
    req.on('close', () => streams.delete(res));
    return;
  }
  if (p === '/api/admin/bulk' && m === 'POST') {
    const b = await readJson(req);
    const ops = Array.isArray(b.ops) ? b.ops.slice(0, 2000) : [];
    for (const o of ops) {
      if (!ADMIN_COLS.has(o.col) || typeof o.id !== 'string' || !o.id || o.id.length > 120) return send(res, 400, { error: 'Bad operation.' });
      if (!roles.canWrite(me.role, o.col)) return send(res, 403, { error: 'Your role does not allow changing this.' });
      if (o.data != null && (typeof o.data !== 'object' || Array.isArray(o.data))) return send(res, 400, { error: 'Bad document.' });
      if (o.data && JSON.stringify(o.data).length > 2e5) return send(res, 413, { error: 'Document too large.' });
    }
    const applied = docs.tx(() => ops.map(o => {
      if (o.data) { const d = { ...o.data, id: o.id }; docs.put(o.col, d); return { col: o.col, id: o.id, data: d }; }
      docs.del(o.col, o.id); return { col: o.col, id: o.id, data: null };
    }));
    broadcast(applied, clean(b.client, 60));
    return send(res, 200, { ok: true, count: applied.length });
  }
  if (p === '/api/admin/roles' || p.startsWith('/api/admin/roles/')) {
    if (me.role !== 'owner') return send(res, 403, { error: 'Only the owner can edit roles.' });
    const counts = {}; for (const u of users.list()) counts[u.role] = (counts[u.role] || 0) + 1;
    const view = () => ({ caps: Object.fromEntries(Object.entries(roles.CAPS).map(([k, v]) => [k, { label: v[0], desc: v[1] }])), roles: Object.fromEntries(Object.entries(roles.ROLES).map(([k, v]) => [k, { label: v.label, desc: v.desc, caps: v.caps, locked: roles.LOCKED.includes(k), custom: !!v.custom, users: users.list().filter(u => u.role === k).length }])) });
    if (m === 'GET') return send(res, 200, view());
    const cfg = roleCfg(); cfg.edited = cfg.edited || {}; cfg.custom = cfg.custom || {};
    const save = () => { docs.put('rolecfg', cfg); roles.configure(cfg); };
    if (m === 'POST' && p === '/api/admin/roles') {
      const b = await readJson(req, 4000), label = clean(b.label, 40), desc = clean(b.desc, 240), caps = (Array.isArray(b.caps) ? b.caps : []).filter(c => roles.CAPS[c]);
      if (!label) return send(res, 400, { error: 'Give the role a name.' });
      if (b.reset && b.id) { if (!roles.DEFAULTS[b.id] || roles.LOCKED.includes(b.id)) return send(res, 400, { error: 'That role cannot be reset.' }); delete cfg.edited[b.id]; save(); return send(res, 200, view()); }
      if (!b.id) { const id = 'c' + crypto.randomBytes(4).toString('hex'); cfg.custom[id] = { id, label, desc, caps }; save(); return send(res, 200, view()); }
      if (roles.LOCKED.includes(b.id)) return send(res, 400, { error: 'Owner and Administrator always have full access.' });
      if (cfg.custom[b.id]) cfg.custom[b.id] = { id: b.id, label, desc, caps };
      else if (roles.DEFAULTS[b.id]) cfg.edited[b.id] = { label, desc, caps };
      else return send(res, 404, { error: 'Unknown role.' });
      save(); return send(res, 200, view());
    }
    const del = p.match(/^\/api\/admin\/roles\/(c[a-z0-9]+)$/);
    if (m === 'DELETE' && del) {
      if (!cfg.custom[del[1]]) return send(res, 404, { error: 'Unknown role.' });
      if (counts[del[1]]) return send(res, 409, { error: 'Move the people with this role to another role first.' });
      delete cfg.custom[del[1]]; save(); return send(res, 200, view());
    }
    return send(res, 404, { error: 'Not found' });
  }
  if (p === '/api/admin/brand' && m === 'GET') { if (!roles.can(me.role, 'settings')) return send(res, 403, { error: 'Your role does not allow this.' }); const b = docs.get('settings', 'brand') || {}; return send(res, 200, { bannerEvents: brandImg('bannerEvents') ? b.bannerEvents : '', logo: brandImg('logo') ? b.logo : '', banner: brandImg('banner') ? b.banner : '', icon192: brandImg('icon192') ? b.icon192 : '', icon512: brandImg('icon512') ? b.icon512 : '', icon16: brandImg('icon16') ? b.icon16 : '', icon32: brandImg('icon32') ? b.icon32 : '' }); }
  if (p === '/api/admin/users' && m === 'GET') return send(res, 200, { users: users.list(), me, roles: Object.fromEntries(Object.entries(roles.ROLES).map(([k, v]) => [k, { label: v.label, desc: v.desc }])) });
  if (p === '/api/admin/users' && m === 'POST') {
    const b = await readJson(req, 1e4);
    const name = clean(b.name, 80), email = clean(b.email, 120), role = roles.valid(b.role) && b.role !== 'owner' ? b.role : 'coordinator';
    if (role === 'admin' && me.role !== 'owner') return send(res, 403, { error: 'Only the owner can add administrators.' });
    if (!name || !emailOk(email) || String(b.password || '').length < 8) return send(res, 400, { error: 'Give a name, a valid email and a temporary password of at least 8 characters.' });
    try { users.create(name, email, String(b.password), role); } catch { return send(res, 409, { error: 'Someone already uses that email.' }); }
    return send(res, 200, { ok: true });
  }
  const rl = p.match(/^\/api\/admin\/users\/(\d+)\/role$/);
  if (rl && m === 'POST') {
    const b = await readJson(req, 1000), id = Number(rl[1]);
    if (!roles.valid(b.role)) return send(res, 400, { error: 'Unknown role.' });
    if (id === me.id) return send(res, 400, { error: 'You cannot change your own role. Ask another administrator.' });
    const target = users.byId(id);
    if (!target) return send(res, 404, { error: 'Person not found.' });
    if (target.role === 'owner') return send(res, 403, { error: 'The owner cannot be changed. Hand over ownership to someone else first.' });
    if ((target.role === 'admin' || b.role === 'admin' || b.role === 'owner') && me.role !== 'owner') return send(res, 403, { error: 'Only the owner can do that.' });
    if (b.role === 'owner') users.setRole(me.id, 'admin'); // handing over ownership: the previous owner stays an administrator
    users.setRole(id, b.role);
    sessions.endForUser(id, ''); // they sign in again and get the new access
    return send(res, 200, { ok: true });
  }
  const del = p.match(/^\/api\/admin\/users\/(\d+)$/);
  if (del && m === 'DELETE') {
    if (Number(del[1]) === me.id) return send(res, 400, { error: 'You cannot remove yourself.' });
    const target = users.byId(Number(del[1]));
    if (target?.role === 'owner') return send(res, 403, { error: 'The owner cannot be removed. Hand over ownership first.' });
    if (target?.role === 'admin' && me.role !== 'owner') return send(res, 403, { error: 'Only the owner can remove an administrator.' });
    users.remove(Number(del[1]));
    return send(res, 200, { ok: true });
  }
  if (p === '/api/admin/password' && m === 'POST') {
    const b = await readJson(req, 1e4);
    if (!users.verify(me.email, String(b.current || ''))) return send(res, 400, { error: 'Your current password is not right.' });
    if (String(b.next || '').length < 8) return send(res, 400, { error: 'The new password needs at least 8 characters.' });
    users.setPassword(me.id, String(b.next));
    sessions.endForUser(me.id, token);
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: 'Not found' });
}

function manifest(admin) {
  const name = docs.site().name || 'Church';
  const short = (n => n.length <= 14 ? n : n.split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 5))(name);
  const own = brandImg('icon192') && brandImg('icon512'), v = encodeURIComponent((docs.get('settings', 'brand') || {}).v || '');
  const icons = own ? [{ src: '/brand/icon-192.png?v=' + v, sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: '/brand/icon-512.png?v=' + v, sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: '/brand/icon-512.png?v=' + v, sizes: '512x512', type: 'image/png', purpose: 'maskable' }] : [{ src: '/assets/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: '/assets/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: '/assets/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }];
  return admin
    ? { id: '/admin', name: name + ' admin', short_name: short + ' admin', description: 'Church admin: schedule, people, attendance and check-in.', start_url: '/admin', scope: '/admin', display: 'standalone', orientation: 'any', background_color: '#3d0f22', theme_color: '#3d0f22', icons }
    : { id: '/', name, short_name: short, description: 'Serve, give, join events and groups, and sign in to your account.', start_url: '/', scope: '/', display: 'standalone', orientation: 'portrait', background_color: '#3d0f22', theme_color: '#3d0f22', icons,
        shortcuts: [{ name: 'Serve', url: '/serve', icons: [icons[0]] }, { name: 'Events', url: '/events', icons: [icons[0]] }, { name: 'My account', url: '/account', icons: [icons[0]] }] };
}
const PAGES = { '/': 'public/index.html', '/serve': 'public/serve.html', '/give': 'public/give.html', '/ministries': 'public/ministries.html', '/events': 'public/events.html', '/groups': 'public/groups.html', '/team': 'public/team.html', '/offline.html': 'public/offline.html', '/login': 'public/login.html', '/account': 'public/account.html', '/admin': 'admin/index.html', '/admin/': 'admin/index.html', '/admin/login': 'admin/login.html' };
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    if (url.pathname === '/healthz') return send(res, 200, 'ok');
    if (url.pathname.startsWith('/homepic/') && req.method === 'GET') {
      const key = url.pathname.slice(9), d = HOME_PICS.includes(key) ? homePic(key) : null;
      if (!d) return send(res, 404, { error: 'No image' });
      const mm = d.match(/^data:(image\/[a-z]+);base64,(.*)$/);
      res.writeHead(200, { 'Content-Type': mm[1], 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }); return res.end(Buffer.from(mm[2], 'base64'));
    }
    if (url.pathname === '/brand/logo' && req.method === 'GET') return sendBrand(req, res, 'logo');
    if (url.pathname === '/brand/icon-192.png' && req.method === 'GET') return sendBrand(req, res, 'icon192');
    if (url.pathname === '/brand/favicon-16.png' && req.method === 'GET') return sendBrand(req, res, 'icon16');
    if ((url.pathname === '/brand/favicon-32.png' || url.pathname === '/favicon.ico') && req.method === 'GET') return sendBrand(req, res, 'icon32');
    if (url.pathname === '/brand/icon-512.png' && req.method === 'GET') return sendBrand(req, res, 'icon512');
    if (url.pathname === '/brand/banner-events' && req.method === 'GET') return sendBrand(req, res, 'bannerEvents');
    if (url.pathname === '/brand/banner' && req.method === 'GET') return sendBrand(req, res, 'banner');
    if (url.pathname === '/sw.js') return fs.readFile(path.join(ROOT, 'public/sw.js'), (e, buf) => { if (e) return send(res, 404, 'Not found'); res.writeHead(200, { ...SECURITY, 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': '/' }); res.end(buf); });
    if (url.pathname === '/manifest.webmanifest' || url.pathname === '/admin.webmanifest') return send(res, 200, JSON.stringify(manifest(url.pathname.startsWith('/admin'))), { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-cache' });
    if (PAGES[url.pathname]) return serveFile(res, path.join(ROOT, PAGES[url.pathname]));
    if (/^\/c\/[\w-]{20,40}$/.test(url.pathname)) return serveFile(res, path.join(ROOT, 'public/checkin.html'));
    const m = url.pathname.match(/^\/(assets|admin)\/([\w.-]+)$/);
    if (m) return serveFile(res, path.join(ROOT, m[1] === 'assets' ? 'public' : 'admin', m[2]));
    return serveFile(res, path.join(ROOT, 'public', '404.html'), 404);
  } catch (e) {
    if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong.' });
    if (!e.status) console.error(e);
  }
});
roles.configure(roleCfg());
server.listen(PORT, () => console.log(`Church site is running on http://localhost:${PORT}  (admin: /admin)`));
