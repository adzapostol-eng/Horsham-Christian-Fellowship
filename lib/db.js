// SQLite storage using Node's built-in driver (Node 22.5+).
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const file = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'flock.db');
fs.mkdirSync(path.dirname(file), { recursive: true });
const db = new DatabaseSync(file);
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS docs (col TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, updated TEXT NOT NULL, PRIMARY KEY (col, id));
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
`);

if (!db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'role')) db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'admin'");
// Make sure the site always has an owner: if it has none yet, the earliest administrator becomes the owner.
if (!db.prepare("SELECT 1 FROM users WHERE role = 'owner'").get()) {
  const first = db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1").get();
  if (first) db.prepare("UPDATE users SET role = 'owner' WHERE id = ?").run(first.id);
}
const COLS = ['units', 'people', 'slots', 'settings'];
const DEFAULT_SITE = {
  id: 'site',
  name: 'Horsham Christian Fellowship',
  tagline: 'A place to belong, grow and serve.',
  about: 'We are a church family that gathers every Sunday to worship, learn and care for one another and our neighbours. Whoever you are, there is a seat for you and a place to serve.',
  services: 'Sunday 9:00 AM\nSunday 11:00 AM\nWednesday 6:30 PM — Students',
  address: '',
  email: '',
  phone: '',
  sample: true
};

const q = {
  all: db.prepare('SELECT data FROM docs WHERE col = ?'),
  get: db.prepare('SELECT data FROM docs WHERE col = ? AND id = ?'),
  put: db.prepare('INSERT INTO docs (col, id, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT(col, id) DO UPDATE SET data = excluded.data, updated = excluded.updated'),
  del: db.prepare('DELETE FROM docs WHERE col = ? AND id = ?'),
  count: db.prepare('SELECT COUNT(*) AS n FROM docs WHERE col = ?')
};

const docs = {
  COLS,
  all: col => q.all.all(col).map(r => JSON.parse(r.data)),
  get: (col, id) => { const r = q.get.get(col, id); return r ? JSON.parse(r.data) : null; },
  put: (col, obj) => q.put.run(col, String(obj.id), JSON.stringify(obj), new Date().toISOString()),
  del: (col, id) => q.del.run(col, String(id)),
  count: col => q.count.get(col).n,
  tx(fn) { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } },
  site: () => ({ ...DEFAULT_SITE, ...(docs.get('settings', 'site') || {}) })
};

const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 64).toString('hex');
const users = {
  count: () => db.prepare('SELECT COUNT(*) AS n FROM users').get().n,
  list: () => db.prepare('SELECT id, email, name, role, created FROM users ORDER BY name').all(),
  create(name, email, pw, role = 'admin') {
    const salt = crypto.randomBytes(16).toString('hex');
    const r = db.prepare('INSERT INTO users (email, name, salt, hash, created, role) VALUES (?, ?, ?, ?, ?, ?)').run(email.toLowerCase(), name, salt, hashPw(pw, salt), new Date().toISOString(), role);
    return Number(r.lastInsertRowid);
  },
  verify(email, pw) {
    const u = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).toLowerCase());
    if (!u) { hashPw(pw, 'timing-equaliser'); return null; }
    const ok = crypto.timingSafeEqual(Buffer.from(u.hash, 'hex'), Buffer.from(hashPw(pw, u.salt), 'hex'));
    return ok ? { id: u.id, email: u.email, name: u.name, role: u.role } : null;
  },
  setPassword(id, pw) {
    const salt = crypto.randomBytes(16).toString('hex');
    db.prepare('UPDATE users SET salt = ?, hash = ? WHERE id = ?').run(salt, hashPw(pw, salt), id);
  },
  setRole: (id, role) => db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id),
  admins: () => db.prepare("SELECT COUNT(*) AS n FROM users WHERE role IN ('admin', 'owner')").get().n,
  remove: id => db.prepare('DELETE FROM users WHERE id = ?').run(id),
  byId: id => db.prepare('SELECT id, email, name, role FROM users WHERE id = ?').get(id)
};

const DAY = 864e5;
const sessions = {
  create(userId) {
    const token = crypto.randomBytes(32).toString('hex');
    db.prepare('INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)').run(token, userId, Date.now() + 30 * DAY);
    return token;
  },
  user(token) {
    if (!token) return null;
    const s = db.prepare('SELECT user_id, expires FROM sessions WHERE token = ?').get(token);
    if (!s || s.expires < Date.now()) { if (s) sessions.end(token); return null; }
    return users.byId(s.user_id) || null;
  },
  end: token => db.prepare('DELETE FROM sessions WHERE token = ?').run(token),
  endForUser: (id, keep) => db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(id, keep || ''),
  sweep: () => db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now())
};

module.exports = { db, docs, users, sessions };
