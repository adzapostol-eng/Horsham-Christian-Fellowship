(() => {
  const $ = s => document.querySelector(s);
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const token = location.pathname.split('/').pop();
  const hm = t => { const [h, m] = String(t).split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
  const clock = ts => new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  async function post(path, body) {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Something went wrong. Please try again.');
    return d;
  }
  let D = null;
  function draw() {
    $('#church').textContent = D.church;
    $('#who').textContent = 'Hello, ' + D.name.split(' ')[0];
    $('#sub').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    $('#list').innerHTML = D.shifts.length ? D.shifts.map(s => {
      const status = s.state === 'in' ? `<p style="margin:8px 0 0;font-weight:700;color:#1b7a45">Checked in at ${esc(clock(s.inAt))}</p>` : s.state === 'out' ? `<p style="margin:8px 0 0;font-weight:700;color:#1b7a45">Done. In ${esc(clock(s.inAt))}, out ${esc(clock(s.outAt))}. Thank you!</p>` : '';
      const btn = s.state === 'none' ? `<button type="button" class="btn" data-a="in" data-s="${esc(s.slot)}" ${s.canAct ? '' : 'disabled'} style="width:100%;margin-top:12px;font-size:18px;padding:16px">Check in</button>${s.canAct ? '' : '<p class="note" style="margin:8px 0 0">Check-in opens an hour before your shift.</p>'}` : s.state === 'in' ? `<button type="button" class="btn" data-a="out" data-s="${esc(s.slot)}" style="width:100%;margin-top:12px;font-size:18px;padding:16px">Check out</button>` : '';
      return `<section class="gbox" style="margin-bottom:14px"><b style="font-size:19px">${esc(s.role)}</b><br><span class="note" style="display:inline">${esc(s.unit)}${s.unit ? ' · ' : ''}${esc(s.title)}</span><p style="margin:6px 0 0">${esc(hm(s.start))} – ${esc(hm(s.end))}</p>${status}${btn}</section>`;
    }).join('') : (D.member ? '<div class="empty">Welcome! Show this QR code at the welcome desk and we will mark you present.</div>' : '<div class="empty">You are not scheduled to serve today. Thank you for being part of the team!</div>');
  }
  async function load() {
    try { D = await post('/api/checkin/view', { token }); $('#msg').textContent = ''; draw(); }
    catch (e) { $('#list').innerHTML = ''; $('#msg').textContent = e.message; }
  }
  $('#list').addEventListener('click', async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    b.disabled = true; $('#msg').textContent = '';
    try { await post('/api/checkin/act', { token, slot: b.dataset.s, action: b.dataset.a }); await load(); }
    catch (err) { $('#msg').textContent = err.message; b.disabled = false; }
  });
  load();
})();
