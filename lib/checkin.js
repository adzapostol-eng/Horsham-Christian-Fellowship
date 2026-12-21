// Volunteer check-in / check-out with personal QR codes.
// Each volunteer has a secret link (/c/<token>) shown as a QR code on a printable badge. Opening it on a phone,
// or scanning it at the admin's check-in desk, records when they arrived and left a shift they are assigned to.
const crypto = require('node:crypto');
const { db, docs } = require('./db');

db.exec(`
CREATE TABLE IF NOT EXISTS ci_tokens (person_id TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS checkins (
  person_id TEXT NOT NULL, slot_id TEXT NOT NULL, day TEXT NOT NULL, in_ts INTEGER NOT NULL, out_ts INTEGER,
  by TEXT NOT NULL DEFAULT 'self', PRIMARY KEY (person_id, slot_id)
);
CREATE INDEX IF NOT EXISTS checkins_day ON checkins(day);
`);

const pad = n => String(n).padStart(2, '0');
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const httpErr = (status, message) => Object.assign(new Error(message), { status });
const at = (day, hm) => { const [y, m, d] = day.split('-').map(Number), [h, mi] = String(hm || '00:00').split(':').map(Number); return new Date(y, m - 1, d, h || 0, mi || 0).getTime(); };
const EARLY = 60 * 6e4, LATE = 180 * 6e4; // self check-in opens an hour before the shift and closes three hours after it ends

/* ---------- tokens ---------- */
function tokenFor(personId) {
  const row = db.prepare('SELECT token FROM ci_tokens WHERE person_id = ?').get(personId);
  if (row) return row.token;
  const token = crypto.randomBytes(18).toString('base64url');
  db.prepare('INSERT INTO ci_tokens (person_id, token) VALUES (?, ?)').run(personId, token);
  return token;
}
function resetToken(personId) {
  if (!docs.get('people', personId) && !docs.get('members', personId)) throw httpErr(404, 'Volunteer not found.');
  db.prepare('DELETE FROM ci_tokens WHERE person_id = ?').run(personId);
  return tokenFor(personId);
}
function personByToken(token) {
  if (!/^[\w-]{20,40}$/.test(String(token || ''))) return null;
  const row = db.prepare('SELECT person_id FROM ci_tokens WHERE token = ?').get(String(token));
  return row ? docs.get('people', row.person_id) : null;
}
function memberByToken(token) {
  if (!/^[\w-]{20,40}$/.test(String(token || ''))) return null;
  const row = db.prepare('SELECT person_id FROM ci_tokens WHERE token = ?').get(String(token));
  return row ? docs.get('members', row.person_id) : null;
}
function badges(kind) {
  const col = kind === 'members' ? 'members' : 'people';
  return docs.all(col).filter(p => p && p.name).sort((a, b) => a.name.localeCompare(b.name)).map(p => ({ id: p.id, name: p.name, token: tokenFor(p.id) }));
}

/* ---------- shifts ---------- */
const unitName = id => docs.get('units', id)?.name || '';
const rec = (pid, sid) => db.prepare('SELECT in_ts, out_ts, by FROM checkins WHERE person_id = ? AND slot_id = ?').get(pid, sid);
function describe(slot, pid, now) {
  const r = rec(pid, slot.id), s = at(slot.date, slot.start), e = at(slot.date, slot.end);
  const open = now >= s - EARLY && now <= e + LATE;
  return {
    slot: slot.id, title: slot.title, role: slot.role, unit: unitName(slot.unitId), date: slot.date, start: slot.start, end: slot.end,
    state: r ? (r.out_ts ? 'out' : 'in') : 'none', inAt: r?.in_ts || null, outAt: r?.out_ts || null, canAct: open
  };
}
function todaysShifts(pid, day = localDate()) {
  const now = Date.now();
  return docs.all('slots').filter(s => s.date === day && (s.assigned || []).some(a => a.p === pid && a.st !== 'declined'))
    .sort((a, b) => String(a.start).localeCompare(String(b.start))).map(s => describe(s, pid, now));
}

/* ---------- actions ---------- */
function act(person, slotId, action, { force = false, by = 'self' } = {}) {
  const slot = docs.get('slots', slotId);
  if (!slot || !(slot.assigned || []).some(a => a.p === person.id && a.st !== 'declined')) throw httpErr(403, 'You are not assigned to that shift.');
  const d = describe(slot, person.id, Date.now());
  if (!force && !d.canAct) throw httpErr(409, slot.date === localDate() ? 'Check-in for this shift is not open right now.' : 'You can only check in on the day of the shift.');
  const now = Date.now();
  if (action === 'in') {
    if (d.state !== 'none') throw httpErr(409, d.state === 'in' ? 'You are already checked in.' : 'You already checked out of this shift.');
    db.prepare('INSERT INTO checkins (person_id, slot_id, day, in_ts, by) VALUES (?, ?, ?, ?, ?)').run(person.id, slot.id, slot.date, now, by);
  } else if (action === 'out') {
    if (d.state === 'none') throw httpErr(409, 'You have not checked in yet.');
    if (d.state === 'out') throw httpErr(409, 'You already checked out.');
    db.prepare('UPDATE checkins SET out_ts = ? WHERE person_id = ? AND slot_id = ?').run(now, person.id, slot.id);
  } else if (action === 'undo') {
    if (!force) throw httpErr(403, 'Only staff can undo a check-in.');
    db.prepare('DELETE FROM checkins WHERE person_id = ? AND slot_id = ?').run(person.id, slot.id);
  } else throw httpErr(400, 'Unknown action.');
  return describe(slot, person.id, Date.now());
}

// What a volunteer sees after opening their own link.
function view(token) {
  const mem = !personByToken(token) && memberByToken(token);
  if (mem) return { name: mem.name, church: docs.site().name, shifts: [], member: true };
  const p = personByToken(token);
  if (!p) throw httpErr(404, 'This check-in link is not valid any more. Please ask a team member for a new QR code.');
  return { name: p.name, church: docs.site().name, shifts: todaysShifts(p.id) };
}
function selfAct(token, slotId, action) {
  const p = personByToken(token);
  if (!p) throw httpErr(404, 'This check-in link is not valid any more.');
  if (action === 'undo') throw httpErr(403, 'Only staff can undo a check-in.');
  return act(p, String(slotId), action);
}

// Desk scanner: one scan checks the volunteer in, the next scan checks them out.
function scan(token) {
  const p = personByToken(token);
  if (!p) throw httpErr(404, 'That QR code is not recognised. It may have been replaced.');
  const shifts = todaysShifts(p.id);
  if (!shifts.length) throw httpErr(409, `${p.name} is not scheduled to serve today.`);
  const inShift = shifts.find(s => s.state === 'in');
  if (inShift) return { name: p.name, action: 'out', shift: act(p, inShift.slot, 'out', { by: 'desk' }) };
  const next = shifts.filter(s => s.state === 'none' && s.canAct)[0];
  if (!next) throw httpErr(409, shifts.every(s => s.state === 'out') ? `${p.name} has already checked out of today's shifts.` : `Check-in is not open yet for ${p.name}'s shift.`);
  return { name: p.name, action: 'in', shift: act(p, next.slot, 'in', { by: 'desk' }) };
}

/* ---------- admin views ---------- */
function board(day = localDate()) {
  const now = Date.now();
  const slots = docs.all('slots').filter(s => s.date === day).sort((a, b) => String(a.start).localeCompare(String(b.start)) || String(a.title).localeCompare(String(b.title)));
  const shifts = slots.map(s => ({
    slot: s.id, title: s.title, role: s.role, unit: unitName(s.unitId), start: s.start, end: s.end,
    people: (s.assigned || []).filter(a => a.st !== 'declined').map(a => {
      const p = docs.get('people', a.p); if (!p) return null;
      const d = describe(s, p.id, now);
      return { id: p.id, name: p.name, state: d.state, inAt: d.inAt, outAt: d.outAt };
    }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name))
  })).filter(s => s.people.length);
  const all = shifts.flatMap(s => s.people);
  return { day, shifts, totals: { expected: all.length, here: all.filter(p => p.state === 'in').length, done: all.filter(p => p.state === 'out').length } };
}
function adminAct(personId, slotId, action) {
  const p = docs.get('people', personId);
  if (!p) throw httpErr(404, 'Volunteer not found.');
  return act(p, String(slotId), action, { force: true, by: 'staff' });
}
function hours(from, to) {
  const rows = db.prepare('SELECT person_id, slot_id, day, in_ts, out_ts, by FROM checkins WHERE day >= ? AND day <= ? ORDER BY day, in_ts').all(from, to);
  return rows.map(r => {
    const p = docs.get('people', r.person_id), s = docs.get('slots', r.slot_id);
    return { day: r.day, name: p?.name || '(removed)', email: p?.email || '', ministry: s ? unitName(s.unitId) : '', role: s?.role || '', shift: s?.title || '', start: s?.start || '', end: s?.end || '', inAt: r.in_ts, outAt: r.out_ts, minutes: r.out_ts ? Math.max(0, Math.round((r.out_ts - r.in_ts) / 6e4)) : null, by: r.by };
  });
}

module.exports = { tokenFor, memberByToken, badges, resetToken, view, selfAct, scan, board, adminAct, hours };
