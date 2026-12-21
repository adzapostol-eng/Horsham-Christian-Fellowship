/* Shows the church's uploaded logo wherever an element has data-brand="<height in px>". */
(() => {
  let img = null, tried = false;
  const put = () => {
    if (!img) return;
    document.querySelectorAll('[data-brand]').forEach(el => {
      if (el.dataset.done) return; el.dataset.done = 1;
      const i = new Image(); i.src = img.src; i.alt = '';
      i.style.cssText = 'height:' + (el.dataset.brand || 34) + 'px;width:auto;max-width:150px;object-fit:contain;border-radius:8px;display:block';
      el.replaceChildren(i);
    });
    const l = document.querySelector('link[rel=icon]'); if (l) { l.removeAttribute('type'); l.href = img.src; }
  };
  window.applyBrand = () => { if (img) return put(); if (tried) return; tried = true; const t = new Image(); t.onload = () => { img = t; put(); }; t.src = '/brand/logo'; };
  window.applyBrand();
})();
