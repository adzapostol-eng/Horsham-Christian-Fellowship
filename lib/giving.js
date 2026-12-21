// Online giving through Stripe Checkout.
// Card details never touch this server: donors pay on Stripe's hosted page, and Stripe tells us
// about completed gifts through a signed webhook. Set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET.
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

const KEY = () => process.env.STRIPE_SECRET_KEY || '';
const WEBHOOK_SECRET = () => process.env.STRIPE_WEBHOOK_SECRET || '';
const API = () => (process.env.STRIPE_API_BASE || 'https://api.stripe.com').replace(/\/+$/, '');
const CURRENCIES = ['usd', 'gbp', 'eur', 'cad', 'aud', 'nzd'];

/* ---------- settings (edited in the admin's Giving page) ---------- */
function settings() {
  const s = docs.site();
  const lines = t => String(t || '').split('\n').map(x => clean(x, 60)).filter(Boolean);
  const funds = lines(s.givingFunds === undefined ? 'General fund\nMissions\nBuilding fund' : s.givingFunds).slice(0, 12);
  const amounts = String(s.givingAmounts || '10, 25, 50, 100, 250').split(/[,\s]+/).map(Number).filter(n => n >= 1 && n <= 100000).slice(0, 6);
  const link = /^https:\/\/\S+$/.test(String(s.givingLink || '').trim()) ? String(s.givingLink).trim().slice(0, 500) : '';
  return {
    funds: funds.length ? funds : ['General fund'],
    amounts: amounts.length ? amounts : [10, 25, 50, 100, 250],
    currency: CURRENCIES.includes(s.givingCurrency) ? s.givingCurrency : 'usd',
    info: String(s.givingInfo || '').replace(/\r/g, '').trim().slice(0, 2000),
    bankLink: /^https:\/\/\S+$/.test(String(s.givingBankLink || '').trim()) ? String(s.givingBankLink).trim().slice(0, 500) : '',
    bankLabel: clean(s.givingBankLabel, 40) || 'Give through my bank',
    preferInfo: s.givingMethod === 'info' && !!String(s.givingInfo || '').trim(),
    preferLink: s.givingMethod === 'link' && !!link,
    link, note: clean(s.givingNote, 300), churchName: s.name
  };
}
const mode = () => {
  const s = settings();
  if (s.preferInfo) return 'info';
  if (KEY() && !s.preferLink) return 'stripe';
  return s.link ? 'link' : s.info ? 'info' : 'none';
};
function publicInfo() {
  const s = settings(), m = mode();
  return { mode: m, funds: s.funds, amounts: s.amounts, currency: s.currency, link: m === 'link' ? s.link : '', info: m === 'info' ? s.info : '', bankLink: m === 'info' ? s.bankLink : '', bankLabel: s.bankLabel, note: s.note };
}

/* ---------- starting a gift ---------- */
async function checkout({ amount, fund, recurring, email, origin }) {
  const s = settings();
  if (!KEY() || s.preferLink || s.preferInfo) throw httpErr(503, 'Online giving is not set up yet.');
  if (!Number.isFinite(amount) || amount < 1 || amount > 100000) throw httpErr(400, 'Please enter an amount between 1 and 100,000.');
  if (!s.funds.includes(fund)) throw httpErr(400, 'Please choose a fund.');
  const params = {
    mode: recurring ? 'subscription' : 'payment',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': s.currency,
    'line_items[0][price_data][unit_amount]': String(Math.round(amount * 100)),
    'line_items[0][price_data][product_data][name]': clean(`${s.churchName} — ${fund}`, 200),
    success_url: origin + '/give?thanks=1',
    cancel_url: origin + '/give?cancelled=1',
    'metadata[fund]': fund
  };
  if (recurring) { params['line_items[0][price_data][recurring][interval]'] = 'month'; params['subscription_data[metadata][fund]'] = fund; }
  else { params.submit_type = 'donate'; params['payment_intent_data[metadata][fund]'] = fund; }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '')) params.customer_email = email;
  const r = await fetch(API() + '/v1/checkout/sessions', { method: 'POST', headers: { Authorization: 'Bearer ' + KEY(), 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !/^https:\/\//.test(d.url || '')) { console.error('Stripe checkout failed:', r.status, d.error?.message || ''); throw new Error('Stripe checkout failed'); }
  return d.url;
}

/* ---------- Stripe webhook ---------- */
function verify(raw, header) {
  const secret = WEBHOOK_SECRET();
  if (!secret) return false;
  const parts = Object.fromEntries(String(header || '').split(',').map(p => p.split('=')).filter(a => a.length === 2));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const want = crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest();
  return String(header).split(',').filter(p => p.startsWith('v1=')).some(p => { const got = Buffer.from(p.slice(3), 'hex'); return got.length === want.length && crypto.timingSafeEqual(got, want); });
}
const ins = db.prepare('INSERT OR IGNORE INTO gifts (id, ts, day, amount, currency, fund, recurring, name, email, status, pi) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
function record(g) {
  const now = new Date();
  const known = settings().funds;
  const fund = known.includes(g.fund) ? g.fund : (clean(g.fund, 60) || 'General fund');
  ins.run(String(g.id), now.getTime(), localDate(now), Math.max(0, Math.round(g.amount || 0)), String(g.currency || 'usd').toLowerCase(), fund, g.recurring ? 1 : 0, clean(g.name, 120), clean(g.email, 120).toLowerCase(), 'paid', String(g.pi || ''));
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
  const r = db.prepare("DELETE FROM gifts WHERE id = ? AND method != 'stripe'").run(String(id));
  if (!r.changes) throw httpErr(404, 'Only gifts you recorded by hand can be deleted.');
}
function handle(ev) {
  const o = ev?.data?.object || {};
  switch (ev.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      if (o.payment_status === 'paid') record({ id: o.id, amount: o.amount_total, currency: o.currency, fund: o.metadata?.fund, recurring: o.mode === 'subscription', name: o.customer_details?.name, email: o.customer_details?.email || o.customer_email, pi: o.payment_intent });
      break;
    case 'invoice.paid': // later months of a recurring gift (the first month arrives with the checkout session)
      if (o.billing_reason === 'subscription_cycle') record({ id: o.id, amount: o.amount_paid, currency: o.currency, fund: o.subscription_details?.metadata?.fund || o.lines?.data?.[0]?.metadata?.fund, recurring: true, name: o.customer_name, email: o.customer_email, pi: o.payment_intent });
      break;
    case 'charge.refunded':
      if (o.refunded && o.payment_intent) db.prepare("UPDATE gifts SET status = 'refunded' WHERE pi = ?").run(String(o.payment_intent));
      break;
  }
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
    setup: { stripe: !!KEY(), webhook: !!WEBHOOK_SECRET(), mode: mode() },
    totals: { sum: sum(paid), count: paid.length, avg: paid.length ? Math.round(sum(paid) / paid.length) : 0, donors: new Set(paid.map(r => r.email).filter(Boolean)).size, recurringSum: sum(recurring), recurringCount: recurring.length, refunded: rows.filter(r => r.status === 'refunded').length, otherCurrency: rows.filter(r => r.currency !== cur).length },
    byFund: [...byFund.values()].sort((a, b) => b.sum - a.sum),
    months, funds: settings().funds,
    gifts: rows.slice(0, all ? 5000 : 100)
  };
}

module.exports = { addManual, removeManual, publicInfo, mode, checkout, verify, handle, report, settings };
