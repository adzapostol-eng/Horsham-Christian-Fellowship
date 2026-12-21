// Regenerates the app icons in public/ (needs Playwright: node scripts/make-icons.js).
const { chromium } = require('playwright');
const path = require('node:path');
const logo = '<path d="M17 5v6M14 8h6" stroke="#3d0f22" stroke-width="2.4" stroke-linecap="round"/><path d="M9 28V18l8-6 8 6v10z" fill="#fff"/><path d="M15 28v-5a2 2 0 0 1 4 0v5z" fill="#3d0f22"/>';
const any = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34"><rect width="34" height="34" rx="8" fill="#ff7a5c"/>${logo}</svg>`;
// Maskable icons are cropped into circles or squircles by the phone, so keep the artwork in the middle 60%.
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34"><rect width="34" height="34" fill="#ff7a5c"/><g transform="translate(6.8 6.8) scale(.6)">${logo}</g></svg>`;
const full = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34"><rect width="34" height="34" fill="#ff7a5c"/>${logo}</svg>`; // iOS rounds its own corners
(async () => {
  const b = await chromium.launch(), out = f => path.join(__dirname, '..', 'public', f);
  for (const [file, svg, size] of [['icon-192.png', any, 192], ['icon-512.png', any, 512], ['icon-maskable-512.png', maskable, 512], ['apple-touch-icon.png', full, 180]]) {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    await p.setContent(`<body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body>`);
    await p.screenshot({ path: out(file), omitBackground: true });
    await p.close();
  }
  await b.close();
})();
