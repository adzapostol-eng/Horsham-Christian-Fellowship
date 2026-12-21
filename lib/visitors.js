// Website accounts for visitors and members ("My account").
// Anyone can create one, but it only shows what that person did while signed in. It shows directory data
// (groups, shifts, check-in QR code) only after a staff member links the account to a person in the directory,
// because there is no email verification and so an email address alone proves nothing.
const crypto = require('node:crypto');
const { db } = require('./db');

db.exec(`
CREATE TABLE IF NOT EXISTS visitors (
  id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '',
  salt TEXT NOT NULL, hash TEXT NOT NULL, created TEXT NOT NULL, member_id TEXT
);
CREATE TABLE IF NOT EXISTS visitor_sessions (token TEXT PRIMARY KEY, visitor_id INTEGER NOT NULL REFERENCES visitors(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
`);
const httpErr = (status, message) => Object.assign(new Error(message), { status });
const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 64).toString('hex');
const DAY = 864e5;
const pub = r => r && { id: r.id, email: r.email, name: r.name, phone: r.phone, created: r.created, memberId: r.member_id || '' };

function register({ name, email, phone, password }) {
  if (String(password || '').length < 8) throw httpErr(400, 'Please choose a password of at least 8 characters.');
  const salt = crypto.randomBytes(16).toString('hex');
  try {
    const r = db.prepare('INSERT INTO visitors (email, name, phone, salt, hash, created) VALUES (?, ?, ?, ?, ?, ?)').run(email.toLowerCase(), name, phone || '', salt, hashPw(password, salt), new Date().toISOString());
    return Number(r.lastInsertRowid);
  } catch { throw httpErr(409, 'An account with this email already exists. Please sign in instead.'); }
}
function login(email, password) {
  const u = db.prepare('SELECT * FROM visitors WHERE email = ?').get(String(email).toLowerCase());
  if (!u) { hashPw(password, 'timing-equaliser'); return null; }
  const ok = crypto.timingSafeEqual(Buffer.from(u.hash, 'hex'), Buffer.from(hashPw(password, u.salt), 'hex'));
  return ok ? u.id : null;
}
const sessions = {
  create(id) { const token = crypto.randomBytes(32).toString('hex'); db.prepare('INSERT INTO visitor_sessions (token, visitor_id, expires) VALUES (?, ?, ?)').run(token, id, Date.now() + 60 * DAY); return token; },
  user(token) {
    if (!token) return null;
    const s = db.prepare('SELECT visitor_id, expires FROM visitor_sessions WHERE token = ?').get(token);
    if (!s || s.expires < Date.now()) { if (s) sessions.end(token); return null; }
    return pub(db.prepare('SELECT * FROM visitors WHERE id = ?').get(s.visitor_id));
  },
  end: token => db.prepare('DELETE FROM visitor_sessions WHERE token = ?').run(token),
  endForUser: (id, keep) => db.prepare('DELETE FROM visitor_sessions WHERE visitor_id = ? AND token != ?').run(id, keep || ''),
  sweep: () => db.prepare('DELETE FROM visitor_sessions WHERE expires < ?').run(Date.now())
};
function setProfile(id, name, phone) { db.prepare('UPDATE visitors SET name = ?, phone = ? WHERE id = ?').run(name, phone, id); }
function checkPassword(id, pw) { const u = db.prepare('SELECT * FROM visitors WHERE id = ?').get(id); return !!u && crypto.timingSafeEqual(Buffer.from(u.hash, 'hex'), Buffer.from(hashPw(pw, u.salt), 'hex')); }
function setPassword(id, pw) { const salt = crypto.randomBytes(16).toString('hex'); db.prepare('UPDATE visitors SET salt = ?, hash = ? WHERE id = ?').run(salt, hashPw(pw, salt), id); }
const list = () => db.prepare('SELECT * FROM visitors ORDER BY created DESC').all().map(pub);
const link = (id, memberId) => db.prepare('UPDATE visitors SET member_id = ? WHERE id = ?').run(memberId || null, id);
const remove = id => db.prepare('DELETE FROM visitors WHERE id = ?').run(id);
module.exports = { register, login, sessions, setProfile, checkPassword, setPassword, list, link, remove };
