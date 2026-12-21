// Giving without online payment processing: a Give page that shows how to give (and optional links),
// plus gifts recorded by hand in the admin (cash, cheque, bank transfer).
const crypto = require('node:crypto');
const { db, docs } = require('./db');

db.exec(`
CREATE TABLE IF NOT EXISTS gifts (
  id TEXT PRIMARY KEY, ts INTEGER NOT NULL, day TEXT NOT NULL, amount INTEGER NOT NULL, currency TEXT NOT NULL,
  fund TEXT NOT NULL, recurring INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'paid', pi TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS gifts_day ON gifts(day);
CREATE INDEX IF NOT EXISTS gifts_pi ON gifts(pi);
`);

for (const [col, def] of [['method', "TEXT NOT NULL DEFAULT 'stripe'"], ['note', "TEXT NOT NULL DEFAULT ''"]]) {
  if (!db.prepare('PRAGMA table_info(gifts)').all().some(c => c.name === col)) db.exec(`ALTER TABLE gifts ADD COLUMN ${col} ${def}`);
}
const METHODS = ['cash', 'cheque', 'bank', 'other'];

const pad = n => String(n).padStart(2, '0');
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return localDate(new Date(y, m - 1, d + n)); };
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const httpErr = (status, message) => Object.assign(new Error(message), { status });

const CURRENCIES = ['usd', 'gbp', 'eur', 'cad', 'aud', 'nzd'];

/* ---------- settings (edited in the admin's Giving page) ---------- */
function settings() {
  const s = docs.site();
  const lines = t => String(t || '').split('\n').map(x => clean(x, 60)).filter(Boolean);
  const funds = lines(s.givingFunds === undefined ? 'General fund\nMissions\nBuilding fund' : s.givingFunds).slice(0, 12);
  const link = /^https:\/\/\S+$/.test(String(s.givingLink || '').trim()) ? String(s.givingLink).trim().slice(0, 500) : '';
  return {
    funds: funds.length ? funds : ['General fund'],
    currency: CURRENCIES.includes(s.givingCurrency) ? s.givingCurrency : 'usd',
    info: String(s.givingInfo || '').replace(/\r/g, '').trim().slice(0, 2000),
    bankLink: /^https:\/\/\S+$/.test(String(s.givingBankLink || '').trim()) ? String(s.givingBankLink).trim().slice(0, 500) : '',
    bankLabel: clean(s.givingBankLabel, 40) || 'Give through my bank',
    link, note: clean(s.givingNote, 300), churchName: s.name
  };
}
const mode = () => {
  const s = docs.site(), c = settings();
  if (s.givingMethod === 'link' && c.link) return 'link';
  if (s.givingMethod === 'info' && (c.info || c.bankLink)) return 'info';
  return c.info || c.bankLink ? 'info' : c.link ? 'link' : 'none';
};
function publicInfo() {
  const s = settings(), m = mode();
  return { mode: m, link: m === 'link' ? s.link : '', info: m === 'info' ? s.info : '', bankLink: m === 'info' ? s.bankLink : '', bankLabel: s.bankLabel, note: s.note };
}

function addManual(b) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(b.day || '') ? b.day : localDate();
  if (day > localDate()) throw httpErr(400, 'The date cannot be in the future.');
  const amount = Math.round(Number(b.amount) * 100);
  if (!Number.isFinite(amount) || amount < 1 || amount > 10000000) throw httpErr(400, 'Please enter an amount greater than zero.');
  const method = METHODS.includes(b.method) ? b.method : 'cash';
  const fund = clean(b.fund, 60) || 'General fund';
  const email = clean(b.email, 120).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpErr(400, 'That email address does not look right.');
  const [y, m, d] = day.split('-').map(Number);
  db.prepare('INSERT INTO gifts (id, ts, day, amount, currency, fund, recurring, name, email, status, pi, method, note) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)')
    .run('man_' + crypto.randomUUID(), new Date(y, m - 1, d, 12).getTime(), day, amount, settings().currency, fund, clean(b.name, 120), email, 'paid', '', method, clean(b.note, 200));
}
function removeManual(id) {
  const r = db.prepare("DELETE FROM gifts WHERE id = ?").run(String(id));
  if (!r.changes) throw httpErr(404, 'That gift was not found.');
}
/* ---------- reporting ---------- */
function report(days, all) {
  const today = localDate(), from = addDays(today, -(days - 1));
  const cur = settings().currency;
  const rows = db.prepare('SELECT id, ts, day, amount, currency, fund, recurring, name, email, status, method, note FROM gifts WHERE day >= ? ORDER BY ts DESC').all(from);
  const paid = rows.filter(r => r.status === 'paid' && r.currency === cur);
  const sum = l => l.reduce((n, r) => n + r.amount, 0);
  const byFund = new Map();
  for (const r of paid) { const f = byFund.get(r.fund) || { fund: r.fund, sum: 0, count: 0 }; f.sum += r.amount; f.count++; byFund.set(r.fund, f); }
  const months = [];
  const base = new Date(); base.setDate(1);
  for (let i = 11; i >= 0; i--) { const d = new Date(base.getFullYear(), base.getMonth() - i, 1); months.push({ month: `${d.getFullYear()}-${pad(d.getMonth() + 1)}`, sum: 0, count: 0 }); }
  const idx = new Map(months.map(m => [m.month, m]));
  for (const r of db.prepare("SELECT day, amount FROM gifts WHERE status = 'paid' AND currency = ? AND day >= ?").all(cur, months[0].month + '-01')) { const m = idx.get(r.day.slice(0, 7)); if (m) { m.sum += r.amount; m.count++; } }
  const recurring = paid.filter(r => r.recurring);
  return {
    days, from, to: today, currency: cur,
    totals: { sum: sum(paid), count: paid.length, avg: paid.length ? Math.round(sum(paid) / paid.length) : 0, donors: new Set(paid.map(r => r.email).filter(Boolean)).size, recurringSum: sum(recurring), recurringCount: recurring.length, refunded: rows.filter(r => r.status === 'refunded').length, otherCurrency: rows.filter(r => r.currency !== cur).length },
    byFund: [...byFund.values()].sort((a, b) => b.sum - a.sum),
    months, funds: settings().funds,
    gifts: rows.slice(0, all ? 5000 : 100)
  };
}

module.exports = { addManual, removeManual, publicInfo, mode, report, settings };
