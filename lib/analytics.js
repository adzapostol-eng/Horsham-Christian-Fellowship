// First-party, privacy-friendly analytics.
//  - Website: anonymous page views and events. No cookies, no third parties, no IP addresses stored.
//    A visitor is a daily-rotating hash, so the same person on two days counts twice and can never be tracked across days.
//    Do Not Track / Global Privacy Control are respected, and obvious bots are ignored.
//  - Serving: computed on the fly from ministries, volunteers and shifts.
const crypto = require('node:crypto');
const { db, docs } = require('./db');

db.exec(`
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS hits (day TEXT NOT NULL, path TEXT NOT NULL, vid TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', device TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS hits_day ON hits(day);
CREATE TABLE IF NOT EXISTS events (day TEXT NOT NULL, type TEXT NOT NULL, vid TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS events_day ON events(day);
`);
const secretRow = db.prepare("SELECT v FROM meta WHERE k = 'secret'").get();
const SECRET = secretRow ? secretRow.v : (() => { const v = crypto.randomBytes(32).toString('hex'); db.prepare("INSERT INTO meta (k, v) VALUES ('secret', ?)").run(v); return v; })();

const pad = n => String(n).padStart(2, '0');
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return localDate(new Date(y, m - 1, d + n)); };
const weekStart = s => { const [y, m, d] = s.split('-').map(Number); return localDate(new Date(y, m - 1, d - new Date(y, m - 1, d).getDay())); };

/* ---------- recording ---------- */
const BOT = /bot|crawl|spider|slurp|preview|monitor|uptime|curl|wget|python|node-fetch|axios|lighthouse|pingdom|facebookexternalhit/i;
const PAGE_PATHS = new Set(['/', '/serve', '/ministries', '/give']);
const EVENT_TYPES = new Set(['signup_open', 'interest_open', 'signup', 'interest', 'give_start']);
const hitIns = db.prepare('INSERT INTO hits (day, path, vid, ref, device, ts) VALUES (?, ?, ?, ?, ?, ?)');
const evIns = db.prepare('INSERT INTO events (day, type, vid, ts) VALUES (?, ?, ?, ?)');

function track({ ip, ua, dnt, path, ref, type }) {
  try {
    if (dnt || !ua || BOT.test(ua)) return;
    const day = localDate();
    const vid = crypto.createHash('sha256').update(`${SECRET}|${day}|${ip}|${ua}`).digest('hex').slice(0, 16);
    if (type) { if (EVENT_TYPES.has(type)) evIns.run(day, type, vid, Date.now()); return; }
    const p = String(path || '').split('?')[0].replace(/\/+$/, '') || '/';
    if (!PAGE_PATHS.has(p)) return;
    let r = String(ref || '').toLowerCase().replace(/^www\./, '');
    r = /^[a-z0-9._-]{1,80}$/.test(r) ? r : '';
    const device = /ipad|tablet/i.test(ua) ? 'Tablet' : /mobi|android|iphone/i.test(ua) ? 'Phone' : 'Desktop';
    hitIns.run(day, p, vid, r, device, Date.now());
  } catch (e) { console.error('analytics', e.message); }
}
function prune() {
  const cut = addDays(localDate(), -400);
  db.prepare('DELETE FROM hits WHERE day < ?').run(cut);
  db.prepare('DELETE FROM events WHERE day < ?').run(cut);
}

/* ---------- website report ---------- */
function web(days) {
  const today = localDate(), from = addDays(today, -(days - 1));
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const t = one('SELECT COUNT(*) AS pv, COUNT(DISTINCT day || vid) AS uv FROM hits WHERE day >= ?', from);
  const daily = new Map(all('SELECT day, COUNT(*) AS pv, COUNT(DISTINCT vid) AS uv FROM hits WHERE day >= ? GROUP BY day', from).map(r => [r.day, r]));
  const series = [];
  for (let i = 0; i < days; i++) { const d = addDays(from, i), r = daily.get(d); series.push({ day: d, pv: r ? r.pv : 0, uv: r ? r.uv : 0 }); }
  const ev = Object.fromEntries(all('SELECT type, COUNT(*) AS n FROM events WHERE day >= ? GROUP BY type', from).map(r => [r.type, r.n]));
  return {
    days, from, to: today,
    totals: { pv: t.pv, uv: t.uv, serveUv: one("SELECT COUNT(DISTINCT day || vid) AS n FROM hits WHERE day >= ? AND path = '/serve'", from).n },
    series,
    pages: all('SELECT path, COUNT(*) AS pv, COUNT(DISTINCT day || vid) AS uv FROM hits WHERE day >= ? GROUP BY path ORDER BY pv DESC', from),
    referrers: all("SELECT CASE WHEN ref = '' THEN 'Direct' ELSE ref END AS name, COUNT(DISTINCT day || vid) AS n FROM hits WHERE day >= ? AND ref != 'internal' GROUP BY name ORDER BY n DESC LIMIT 8", from),
    devices: all('SELECT device AS name, COUNT(DISTINCT day || vid) AS n FROM hits WHERE day >= ? GROUP BY device ORDER BY n DESC', from),
    events: { signupOpen: ev.signup_open || 0, signup: ev.signup || 0, interestOpen: ev.interest_open || 0, interest: ev.interest || 0, giveStart: ev.give_start || 0 }
  };
}

/* ---------- serving report ---------- */
function serving(days) {
  const today = localDate(), from = addDays(today, -(days - 1)), ahead = addDays(today, 27);
  const units = docs.all('units'), people = docs.all('people'), slots = docs.all('slots');
  const umap = new Map(units.map(u => [u.id, u]));
  const kids = new Map();
  for (const u of units) { const p = umap.has(u.parentId) ? u.parentId : ''; if (!kids.has(p)) kids.set(p, []); kids.get(p).push(u); }
  for (const a of kids.values()) a.sort((x, y) => x.name.localeCompare(y.name));
  const desc = (id, seen = new Set()) => { if (seen.has(id)) return []; seen.add(id); return [id, ...(kids.get(id) || []).flatMap(k => desc(k.id, seen))]; };
  const path = id => { const o = []; let u = umap.get(id), g = 0; while (u && g++ < 30) { o.unshift(u.name); u = umap.get(u.parentId); } return o; };
  const live = s => (s.assigned || []).filter(a => a.st !== 'declined');
  const need = s => +s.needed || 0;
  const filled = s => Math.min(live(s).length, need(s));
  const sum = (list, f) => list.reduce((n, s) => n + f(s), 0);

  const past = slots.filter(s => s.date >= from && s.date < today);
  const up = slots.filter(s => s.date >= today && s.date <= ahead);

  const byMinistry = [];
  const walk = (list, depth) => { for (const u of list) {
    const ids = new Set(desc(u.id)), p = past.filter(s => ids.has(s.unitId)), f = up.filter(s => ids.has(s.unitId));
    if (p.length || f.length) byMinistry.push({ id: u.id, name: u.name, depth, kind: u.kind, pastNeeded: sum(p, need), pastFilled: sum(p, filled), upNeeded: sum(f, need), upFilled: sum(f, filled) });
    walk(kids.get(u.id) || [], depth + 1);
  } };
  walk(kids.get('') || [], 0);

  const weeks = [];
  const thisWeek = weekStart(today);
  for (let i = -8; i <= 8; i++) {
    const a = addDays(thisWeek, i * 7), b = addDays(a, 6);
    let needed = 0, confirmed = 0, pending = 0;
    for (const s of slots) if (s.date >= a && s.date <= b) {
      const n = need(s), c = Math.min((s.assigned || []).filter(x => x.st === 'confirmed').length, n), p = Math.min((s.assigned || []).filter(x => x.st === 'pending').length, n - c);
      needed += n; confirmed += c; pending += p;
    }
    weeks.push({ start: a, current: i === 0, needed, confirmed, pending, open: needed - confirmed - pending });
  }

  const status = { confirmed: 0, pending: 0, declined: 0, total: 0 };
  for (const s of slots) if (s.date >= from && s.date <= ahead) for (const a of s.assigned || []) { if (status[a.st] != null) status[a.st]++; status.total++; }

  const served = new Map(), upcoming = new Map(), last = new Map();
  for (const s of slots) for (const a of live(s)) {
    if (s.date >= from && s.date < today) served.set(a.p, (served.get(a.p) || 0) + 1);
    if (s.date >= today && s.date <= ahead) upcoming.set(a.p, (upcoming.get(a.p) || 0) + 1);
    if (s.date < today && (!last.get(a.p) || s.date > last.get(a.p))) last.set(a.p, s.date);
  }
  const cutoff = addDays(today, -60);
  const roster = people.map(p => ({ id: p.id, name: p.name, served: served.get(p.id) || 0, upcoming: upcoming.get(p.id) || 0, last: last.get(p.id) || null, hasTeam: (p.unitIds || []).some(u => umap.has(u)) }));
  const activeList = roster.filter(r => r.upcoming > 0 || (r.last && r.last >= cutoff));
  const inactive = roster.filter(r => r.hasTeam && !(r.upcoming > 0 || (r.last && r.last >= cutoff))).sort((a, b) => (a.last || '').localeCompare(b.last || '')).slice(0, 8);
  const servers = roster.filter(r => r.served > 0);

  const toDay = iso => localDate(new Date(iso));
  let webSignups = 0, webInterest = 0, webPeople = 0;
  for (const s of slots) for (const a of s.assigned || []) if (a.via === 'web' && a.at && toDay(a.at) >= from) webSignups++;
  for (const p of people) { for (const i of p.interest || []) if (i.at && toDay(i.at) >= from) webInterest++; if (p.fromWeb && p.joined && toDay(p.joined) >= from) webPeople++; }

  const attention = up.filter(s => need(s) > live(s).length).map(s => ({ id: s.id, date: s.date, start: s.start, role: s.role, ministry: path(s.unitId).slice(-2), open: need(s) - live(s).length, needed: need(s) }))
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).slice(0, 8);
  const roles = new Map();
  for (const s of past) { const k = s.unitId + '|' + s.role, r = roles.get(k) || { role: s.role, ministry: path(s.unitId).slice(-2), shifts: 0, needed: 0, filled: 0 }; r.shifts++; r.needed += need(s); r.filled += filled(s); roles.set(k, r); }
  const hardToFill = [...roles.values()].filter(r => r.shifts >= 2 && r.filled / r.needed < 0.9).sort((a, b) => a.filled / a.needed - b.filled / b.needed).slice(0, 6);

  return {
    days, from, to: today, ahead,
    totals: { pastNeeded: sum(past, need), pastFilled: sum(past, filled), upNeeded: sum(up, need), upFilled: sum(up, filled), pastShifts: past.length, upShifts: up.length },
    byMinistry, weeks, status,
    vol: { total: people.length, active: activeList.length, inactiveCount: roster.filter(r => r.hasTeam).length - activeList.filter(r => r.hasTeam).length, avgServed: servers.length ? Math.round(sum(servers, r => r.served) / servers.length * 10) / 10 : 0, top: servers.sort((a, b) => b.served - a.served || a.name.localeCompare(b.name)).slice(0, 8), inactive },
    web: { signups: webSignups, interest: webInterest, newPeople: webPeople },
    attention, hardToFill
  };
}

module.exports = { track, prune, web, serving, localDate };
