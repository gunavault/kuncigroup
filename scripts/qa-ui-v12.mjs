// v12 browser QA: 3-way matching register, COA standard workspace, executive KPI dashboard and the mobile
// app (PWA) at phone size. Read-only on the cloud; locally it also writes and clears one executive note and
// switches the KPI target profile and back.  UI_URL=http://127.0.0.1:3005 node scripts/qa-ui-v12.mjs  (or the cloud URL)
import 'dotenv/config';
import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
const base = process.env.UI_URL ?? 'http://127.0.0.1:3005', cloud = new URL(base).protocol === 'https:';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const folder = `data/ui-qa-v12/${cloud ? 'cloud' : 'local'}`;
mkdirSync(folder, { recursive: true });
const errors = [];
const check = async (name, fn) => { await fn(); console.log('PASS', name); };
const login = cloud
  ? { email: 'admin@kuncigroup.cloud', password: process.env.APP_PASSWORD || readFileSync('data/kunci-cloud-access.txt', 'utf8').match(/^Password aplikasi: (.+)$/m)?.[1].trim() }
  : existsSync('data/qa-v7-login.json') ? JSON.parse(readFileSync('data/qa-v7-login.json', 'utf8')) : null;
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.setDefaultTimeout(180000);
  page.on('pageerror', (e) => errors.push(e.message));
  if (login) assert.equal((await context.request.post(base + '/api/session', { headers: { origin: base }, data: login })).status(), 200, 'login');
  const get = async (path) => { const r = await context.request.get(base + path); assert.ok(r.ok(), `${path}: ${r.status()}`); return r.json(); };

  await check('3-way matching register lists purchase orders with received/billed status and line detail', async () => {
    const view = await get('/api/operations?company=KBA&view=three-way');
    assert.ok(view.total >= 1, 'purchase orders are matched');
    assert.deepEqual(Object.keys(view.summary).sort(), ['COCOK', 'MENUNGGU_PENERIMAAN', 'MENUNGGU_TAGIHAN', 'PENGECUALIAN', 'PENGECUALIAN_DISETUJUI', 'PO_BELUM_DISETUJUI']);
    for (const o of view.orders) for (const l of o.lines) assert.ok(l.ordered >= 0 && l.received >= 0 && l.billed >= 0);
    await page.goto(`${base}/?company=KBA&module=purchase`);
    const panel = page.getByRole('region', { name: 'Pencocokan 3 arah' });
    await panel.getByRole('heading', { name: /Pencocokan 3 arah/ }).waitFor();
    await panel.getByRole('button', { name: 'Rincian' }).first().click();
    await panel.getByRole('table', { name: /Rincian pencocokan/ }).waitFor();
    assert.match(await panel.innerText(), /Dipesan[\s\S]*Diterima[\s\S]*Ditagih/);
    await page.screenshot({ path: `${folder}/three-way.png`, fullPage: false });
  });

  await check('purchase form offers receipts (RECEIPT), the PO number field and copying the remaining PO lines', async () => {
    await page.goto(`${base}/?company=KBA&module=purchase`);
    await page.getByRole('button', { name: 'Buat dokumen' }).click();
    const dialog = page.getByRole('dialog').first();
    await dialog.waitFor();
    const type = dialog.locator('label', { hasText: 'Jenis dokumen' }).locator('select');
    await type.selectOption('RECEIPT');
    await dialog.getByText('Nomor PO (pencocokan 3 arah)').waitFor();
    assert.ok(await dialog.getByRole('button', { name: 'Salin sisa baris dari PO' }).isDisabled(), 'disabled until a PO is chosen');
    await page.keyboard.press('Escape');
  });

  await check('COA standard workspace: catalogue status, proposals from the project cluster, centers and guidance', async () => {
    const coa = await get('/api/operations?company=KBA&view=coa-standard');
    assert.equal(coa.summary.standardDetail, 147);
    assert.equal(coa.standard.length, 180);
    assert.ok(coa.summary.accountsUsed > 0);
    assert.equal(coa.costCenters.template.length, 11);
    await page.goto(`${base}/accounting?company=KBA&view=coa`);
    const panel = page.getByRole('region', { name: 'COA standar' });
    await panel.getByRole('heading', { name: /COA standar terpadu/ }).waitFor();
    await panel.getByRole('table', { name: 'Pemetaan akun perusahaan ke COA standar' }).waitFor();
    await page.screenshot({ path: `${folder}/coa-mapping.png` });
    await panel.getByRole('tab', { name: 'Katalog COA standar' }).click();
    await panel.getByRole('table', { name: 'Katalog COA standar' }).getByText('4-3101').waitFor();
    await panel.getByRole('tab', { name: 'Profit & cost center' }).click();
    await panel.getByRole('table', { name: 'Templat cost center' }).getByText('CC-02-TRN').waitFor();
    await panel.getByRole('tab', { name: 'Panduan kritis' }).click();
    await panel.getByText('Pemotongan PPh Pasal 23').waitFor();
  });

  await check('executive KPI dashboard: company score, division status vs target, charts, trend and division details', async () => {
    const board = await get('/api/operations?company=KBA&view=kpi&trend=1');
    assert.equal(board.items.length, 27);
    assert.equal(board.trend.length, 6);
    assert.ok(board.consolidated && 'score' in board.consolidated);
    for (const d of board.divisions) assert.equal(board.items.filter((i) => i.division === d.division).reduce((s, i) => s + i.weight, 0), 100);
    await page.goto(`${base}/?company=KBA&module=dashboards`);
    const region = page.getByRole('region', { name: 'KPI terpadu' });
    await region.getByText('Skor konsolidasi perusahaan').waitFor();
    await region.getByRole('img', { name: /Skor akhir per divisi/ }).waitFor();
    await region.getByRole('img', { name: /Tren skor divisi/ }).waitFor();
    await region.getByRole('table', { name: 'Ringkasan unit bisnis / divisi' }).waitFor();
    assert.equal(await region.locator('table.kpi-indicators tbody tr').count(), 27);
    await region.getByRole('button', { name: /Tampilkan tabel tren/ }).click();
    assert.equal(await region.getByRole('table', { name: 'Tabel tren skor divisi' }).locator('tbody tr').count(), 6);
    await page.screenshot({ path: `${folder}/kpi-executive.png` });
    if (!cloud) {
      const row = region.getByRole('table', { name: 'Ringkasan unit bisnis / divisi' }).locator('tr', { hasText: 'Divisi Cleaning Service' });
      await row.getByRole('button', { name: /Tulis catatan|Ubah catatan/ }).click();
      const form = page.getByRole('form', { name: /Catatan eksekutif/ });
      await form.locator('textarea').fill('QA lokal v12: catatan eksekutif sementara, dihapus setelah uji.');
      await form.getByRole('button', { name: 'Simpan' }).click();
      await page.getByText('Catatan eksekutif tersimpan.').waitFor();
      await region.getByText('QA lokal v12: catatan eksekutif sementara').waitFor();
      await row.getByRole('button', { name: 'Ubah catatan' }).click();
      await page.getByRole('form', { name: /Catatan eksekutif/ }).getByRole('button', { name: 'Hapus' }).click();
      await page.getByText('Catatan eksekutif dihapus.').waitFor();
      const profile = region.locator('label', { hasText: 'Acuan target' }).locator('select');
      await profile.selectOption('DASHBOARD');
      await page.getByText('Acuan target KPI tersimpan.').waitFor();
      await region.locator('table.kpi-indicators tr', { hasText: 'MGT-06' }).getByText(/30 hari/).first().waitFor();
      await region.locator('label', { hasText: 'Acuan target' }).locator('select').selectOption('MASTER');
      await page.getByText('Acuan target KPI tersimpan.').waitFor();
    }
  });

  await check('mobile app (PWA): manifest, icons, service worker header and offline page', async () => {
    const m = await get('/manifest.webmanifest');
    assert.deepEqual([m.name, m.start_url, m.scope, m.display], ['Kunci Group ERP', '/m', '/m', 'standalone']);
    for (const icon of m.icons) assert.equal((await context.request.get(base + icon.src)).status(), 200, icon.src);
    assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
    const sw = await context.request.get(base + '/sw.js');
    assert.equal(sw.status(), 200);
    assert.match(sw.headers()['cache-control'] ?? '', /no-cache/);
    const worker = await sw.text();
    assert.match(worker, /startsWith\("\/api\/"\)/, 'API responses are never cached');
    assert.match(worker, /immutable/, 'only immutable static assets are stored');
    assert.equal((await context.request.get(base + '/offline.html')).status(), 200);
  });
  await context.close();

  const phone = await browser.newContext({ ...devices['Pixel 7'], geolocation: { latitude: -6.2, longitude: 106.8 }, permissions: ['geolocation'] });
  const m = await phone.newPage();
  m.setDefaultTimeout(180000);
  m.on('pageerror', (e) => errors.push(e.message));
  await check('mobile login, home, navigation and service worker at phone size', async () => {
    await m.goto(`${base}/m`);
    // A local dev server without APP_PASSWORD signs in as the local admin automatically.
    await m.getByRole('heading', { name: /^(Kunci ERP Mobile|Halo, .*)$/ }).first().waitFor();
    if (login && await m.getByRole('heading', { name: 'Kunci ERP Mobile' }).isVisible()) {
      await m.getByLabel('Email atau nama pengguna').fill(login.email);
      await m.getByLabel('Kata sandi').fill(login.password);
      await m.getByRole('button', { name: 'Masuk' }).click();
    }
    await m.getByRole('heading', { name: /^Halo, / }).waitFor();
    const nav = m.getByRole('navigation', { name: 'Navigasi aplikasi mobile' });
    for (const label of ['Beranda', 'Pindai']) await nav.getByRole('link', { name: new RegExp(label) }).waitFor();
    await m.getByRole('region', { name: 'Dokumen saya' }).waitFor();
    const registered = await m.evaluate(async () => Boolean(await navigator.serviceWorker?.getRegistration('/m')));
    assert.ok(registered, 'service worker registered for /m');
    const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 2, `no horizontal scroll on home (${overflow}px)`);
    await m.screenshot({ path: `${folder}/mobile-home.png` });
  });
  await check('mobile approvals, scan lookup and KPI screens', async () => {
    const nav = m.getByRole('navigation', { name: 'Navigasi aplikasi mobile' });
    if (await nav.getByRole('link', { name: /Persetujuan/ }).count()) {
      await nav.getByRole('link', { name: /Persetujuan/ }).click();
      await m.getByRole('heading', { name: 'Persetujuan' }).waitFor();
      await m.screenshot({ path: `${folder}/mobile-inbox.png` });
    }
    const products = await (await phone.request.get(`${base}/api/operations?company=KBA&kind=PRODUCT`)).json();
    const sample = products.masters.find((p) => p.kind === 'PRODUCT');
    await nav.getByRole('link', { name: /Pindai/ }).click();
    await m.getByRole('heading', { name: 'Pindai' }).waitFor();
    await m.getByLabel('Kode atau barcode').fill(sample.code);
    await m.getByRole('button', { name: 'Cari' }).click();
    await m.getByRole('region', { name: 'Hasil pindai' }).getByText(sample.name, { exact: false }).first().waitFor();
    await m.screenshot({ path: `${folder}/mobile-scan.png` });
    if (await nav.getByRole('link', { name: /KPI/ }).count()) {
      await nav.getByRole('link', { name: /KPI/ }).click();
      await m.getByRole('region', { name: 'KPI terpadu' }).getByText('Skor konsolidasi perusahaan').waitFor();
      const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 2, `no horizontal scroll on the KPI screen (${overflow}px)`);
      await m.screenshot({ path: `${folder}/mobile-kpi.png` });
    }
  });
  await phone.close();
  assert.deepEqual(errors, [], 'no uncaught page errors');
} finally {
  await browser.close();
}
