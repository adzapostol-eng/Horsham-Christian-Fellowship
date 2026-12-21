/* Shows the church's uploaded logo and banner: data-brand="<px>" gets the logo, data-banner gets the banner as a background. */
(() => {
  let img = null, ban = null, tried = false;
  // The browser-tab icon: the square icon made from the logo (falls back to the logo itself).
  const setFavicon = () => {
    const sq = new Image();
    const v = Date.now();
    const sizes = [[16, '/brand/favicon-16.png'], [32, '/brand/favicon-32.png']];
    const ok = new Image();
    ok.onload = () => {
      document.querySelectorAll('link[rel=icon]').forEach(l => l.remove());
      for (const [n, src] of sizes) { const l = document.createElement('link'); l.rel = 'icon'; l.type = 'image/png'; l.sizes = n + 'x' + n; l.href = src + '?v=' + v; document.head.appendChild(l); }
      document.querySelectorAll('link[rel=apple-touch-icon]').forEach(l => l.remove()); const big = document.createElement('link'); big.rel = 'apple-touch-icon'; big.href = '/brand/icon-192.png?v=' + v; document.head.appendChild(big);
    };
    ok.src = '/brand/favicon-32.png';
  };
  const put = () => {
    if (img) {
      document.querySelectorAll('[data-brand]').forEach(el => {
        if (el.dataset.done) return; el.dataset.done = 1;
        const i = new Image(); i.src = img.src; i.alt = '';
        i.style.cssText = 'height:' + (el.dataset.brand || 34) + 'px;width:auto;max-width:150px;object-fit:contain;border-radius:8px;display:block';
        el.replaceChildren(i);
      });
      setFavicon();
    }
    if (ban) document.querySelectorAll('[data-banner]').forEach(el => { el.style.cssText += ';background:linear-gradient(rgba(61,15,34,.45),rgba(61,15,34,.6)),url(/brand/banner) center/cover no-repeat;display:block'; });
  };
  window.applyBrand = () => {
    if (tried) return put(); tried = true;
    const a = new Image(); a.onload = () => { img = a; put(); const t = new Image(); t.onload = () => { const l = document.querySelector('link[rel=apple-touch-icon]'); if (l) l.href = '/brand/icon-192.png'; }; t.src = '/brand/icon-192.png'; }; a.src = '/brand/logo';
    const b = new Image(); b.onload = () => { ban = b; put(); }; b.src = '/brand/banner';
  };
  // Call after the church changes its logo or banner: reload the pictures and redraw the logos on this page.
  window.refreshBrand = () => { tried = false; img = null; ban = null; document.querySelectorAll('[data-brand]').forEach(el => { delete el.dataset.done; el.replaceChildren(); }); window.applyBrand(); };
  window.applyBrand();
  // Elements drawn later (for example, the admin's QR badges) get the logo too.
  new MutationObserver(() => { if (img && document.querySelector('[data-brand]:not([data-done])')) put(); }).observe(document.body, { childList: true, subtree: true });
})();
