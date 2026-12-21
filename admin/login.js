{
  const $ = s => document.querySelector(s);
  let setup = false;
  fetch('/api/auth/me').then(r => r.json()).then(d => {
    if (d.user) return location.replace('/admin');
    if (d.needsSetup) {
      setup = true;
      $('#h').textContent = 'Create the first admin';
      $('#sub').textContent = 'No one has signed up yet. This account will be able to add other admins later.';
      $('#nameRow').hidden = false; $('#name').required = true;
      $('#password').autocomplete = 'new-password'; $('#password').minLength = 8;
      $('#go').textContent = 'Create account';
    }
  }).catch(() => {});
  $('#f').addEventListener('submit', async e => {
    e.preventDefault();
    $('#err').textContent = ''; $('#go').disabled = true;
    try {
      const body = Object.fromEntries(new FormData(e.target));
      const r = await fetch(setup ? '/api/auth/setup' : '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Something went wrong.');
      location.replace('/admin');
    } catch (err) { $('#err').textContent = err.message; }
    finally { $('#go').disabled = false; }
  });
}
