// v11 browser QA: integrated KPI (27 indicators) on the home dashboard, the full board in Dashboards
// and the module mini dashboards. Read-only on the cloud; locally it also saves and clears a manual
// realization. UI_URL=http://127.0.0.1:3005 node scripts/qa-ui-v11.mjs  (or the cloud URL)
import 'dotenv/config';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
const base = process.env.UI_URL ?? 'http://127.0.0.1:3005', cloud = new URL(base).protocol === 'https:';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } }), page = await context.newPage(), errors = [];
const folder = `data/ui-qa-v11/${cloud ? 'cloud' : 'local'}`;
mkdirSync(folder, { recursive: true }); page.setDefaultTimeout(180000);
page.on('pageerror', (e) => errors.push(e.message));
const check = async (name, fn) => { await fn(); console.log('PASS', name); };
try {
  const login = cloud
    ? { email: 'admin@kuncigroup.cloud', password: process.env.APP_PASSWORD || readFileSync('data/kunci-cloud-access.txt', 'utf8').match(/^Password aplikasi: (.+)$/m)?.[1].trim() }
    : existsSync('data/qa-v7-login.json') ? JSON.parse(readFileSync('data/qa-v7-login.json', 'utf8')) : null;
  if (login) assert.equal((await context.request.post(base + '/api/session', { headers: { origin: base }, data: login })).status(), 200, 'login');
  const board = await (await context.request.get(`${base}/api/operations?company=KBA&view=kpi`)).json();
  await check('KPI API returns all 27 indicators with targets, weights and four division scores', async () => {
    assert.equal(board.items.length, 27);
    assert.equal(board.divisions.length, 4);
    for (const d of board.divisions) assert.equal(board.items.filter((i) => i.division === d.division).reduce((s, i) => s + i.weight, 0), 100);
    const auto = board.items.filter((i) => i.origin === 'AUTO').map((i) => i.code);
    assert.ok(auto.includes('MGT-01') && auto.includes('MGT-06'), `automatic realizations present: ${auto.join(',')}`);
    for (const i of board.items) assert.ok(i.basis.length > 10, `${i.code} explains its basis`);
  });
  await check('home dashboard shows the KPI summary per division', async () => {
    await page.goto(`${base}/?company=KBA`);
    const region = page.getByRole('region', { name: 'KPI terpadu' });
    await region.getByText('Divisi Cleaning Service').waitFor();
    const text = await region.innerText();
    for (const d of ['Divisi Cleaning Service', 'Divisi Security Services', 'Divisi Culinary & Food Catering', 'Manajemen & Bisnis Terpadu']) assert.match(text, new RegExp(d));
    await page.screenshot({ path: `${folder}/home-kpi.png` });
  });
  await check('Dashboards module shows the full board with every indicator and its realization basis', async () => {
    await page.goto(`${base}/?company=KBA&module=dashboards`);
    const region = page.getByRole('region', { name: 'KPI terpadu' });
    await region.waitFor();
    for (const code of ['CLN-01', 'SEC-07', 'CAT-03', 'MGT-06']) await region.getByText(code, { exact: true }).first().waitFor();
    assert.equal(await region.locator('table.kpi-indicators tbody tr').count(), 27, 'every indicator has a row in its division table');
    await page.screenshot({ path: `${folder}/dashboards-kpi.png`, fullPage: true });
    if (!cloud) {
      const row = region.locator('tr', { hasText: 'CLN-02' });
      await row.getByRole('button', { name: /Isi realisasi|Ubah/ }).click();
      const form = page.getByRole('form', { name: 'Isi realisasi KPI' });
      await form.getByRole('textbox').first().fill('97');
      await form.locator('textarea').fill('Logbook kerja team leader, QA lokal v11 (dihapus setelah uji)');
      await form.getByRole('button', { name: 'Simpan' }).click();
      await page.getByText('Realisasi CLN-02 tersimpan beserta buktinya.').waitFor();
      await region.locator('tr', { hasText: 'CLN-02' }).getByText(/^97 %$/).waitFor();
      assert.match(await region.locator('tr', { hasText: 'CLN-02' }).innerText(), /diisi manual/);
      await region.locator('tr', { hasText: 'CLN-02' }).getByRole('button', { name: 'Ubah' }).click();
      await page.getByRole('form', { name: 'Isi realisasi KPI' }).getByRole('button', { name: 'Hapus realisasi' }).click();
      await page.getByText('Realisasi CLN-02 dihapus.').waitFor();
      await region.locator('tr', { hasText: 'CLN-02' }).getByRole('button', { name: 'Isi realisasi' }).waitFor();
    }
  });
  await check('module mini dashboards show their own indicators', async () => {
    for (const [module, codes] of [['attendances', ['CLN-06', 'SEC-02', 'SEC-05']], ['sales', ['MGT-06', 'MGT-02']], ['employees', ['MGT-04', 'MGT-05']]]) {
      const r = await (await context.request.get(`${base}/api/operations?company=KBA&view=kpi&module=${module}`)).json();
      for (const c of codes) assert.ok(r.items.some((i) => i.code === c), `${module}: ${c}`);
      await page.goto(`${base}/?company=KBA&module=${module}`);
      const strip = page.getByRole('region', { name: 'KPI modul' });
      await strip.waitFor();
      await strip.getByText(codes[0], { exact: true }).waitFor();
    }
    await page.screenshot({ path: `${folder}/employees-mini-kpi.png` });
    await page.goto(`${base}/accounting?company=KBA`);
    const strip = page.getByRole('region', { name: 'KPI modul' }).first();
    await strip.waitFor();
    await strip.getByText('MGT-01', { exact: true }).waitFor();
  });
  await check('phone width keeps the KPI board usable without page overflow', async () => {
    const phone = await context.newPage();
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`${base}/?company=KBA&module=dashboards`);
    await phone.getByRole('region', { name: 'KPI terpadu' }).waitFor();
    const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 2, `no horizontal page scroll (${overflow}px)`);
    await phone.screenshot({ path: `${folder}/phone-kpi.png` });
    await phone.close();
  });
  assert.deepEqual(errors, [], 'no uncaught page errors');
} finally {
  await browser.close();
}
