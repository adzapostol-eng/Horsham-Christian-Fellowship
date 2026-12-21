// Service worker: lets the website open like an app and keep working when the signal drops.
// It only touches public pages and public data. Sign-in pages, accounts, the admin and every private
// API call always go straight to the network and are never stored.
const CACHE = 'hcf-v1';
const SHELL = ['/offline.html', '/assets/site.css', '/assets/site.js', '/assets/icon-192.png'];
const PAGES = new Set(['/', '/ministries', '/serve', '/give', '/events', '/groups', '/team']);
const DATA = new Set(['/api/public/site', '/api/public/opportunities', '/api/public/team']);

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

const networkFirst = async req => {
  try { const r = await fetch(req); if (r.ok) (await caches.open(CACHE)).put(req, r.clone()); return r; }
  catch { return (await caches.match(req)) || null; }
};
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const p = url.pathname;
  if (req.mode === 'navigate') {
    if (PAGES.has(p)) { e.respondWith(networkFirst(new Request(p)).then(r => r || caches.match('/offline.html'))); return; }
    e.respondWith(fetch(req).catch(() => caches.match('/offline.html'))); // other pages are never stored
    return;
  }
  if (DATA.has(p)) { e.respondWith(networkFirst(req).then(r => r || new Response('{}', { status: 503, headers: { 'Content-Type': 'application/json' } }))); return; }
  if (p.startsWith('/assets/')) {
    e.respondWith(caches.match(req).then(hit => { const net = fetch(req).then(r => { if (r.ok) caches.open(CACHE).then(c => c.put(req, r.clone())); return r; }).catch(() => hit); return hit || net; }));
  }
});
