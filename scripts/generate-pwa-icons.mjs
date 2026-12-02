// Generates the PWA icons in public/icons (and the favicon) from one SVG mark. Re-run after changing the mark:
//   node scripts/generate-pwa-icons.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const mark = (full) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  ${full ? '<rect width="100" height="100" fill="#12493d"/>' : '<rect width="100" height="100" rx="22" fill="#12493d"/>'}
  <text x="50" y="${full ? 63 : 68}" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${full ? 44 : 60}" fill="#ffffff" text-anchor="middle">K</text>
  <circle cx="${full ? 67 : 74}" cy="${full ? 35 : 28}" r="${full ? 5 : 6.5}" fill="#f2a600"/>
</svg>`;
// [file, size, full-bleed]: maskable and Apple icons are full-bleed squares (the platform applies its own mask).
const icons = [['public/icons/icon-192.png', 192, false], ['public/icons/icon-512.png', 512, false], ['public/icons/icon-maskable-512.png', 512, true], ['public/icons/apple-touch-icon.png', 180, true], ['src/app/icon.png', 64, false]];
mkdirSync('public/icons', { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage();
  for (const [file, size, full] of icons) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px">${mark(full).replace('<svg ', `<svg width="${size}" height="${size}" `)}</div></body></html>`);
    await page.screenshot({ path: file, omitBackground: !full, clip: { x: 0, y: 0, width: size, height: size } });
    console.log('ikon', file, size);
  }
} finally {
  await browser.close();
}
