// v10 browser QA (read-only): Odoo parity — new masters (payment terms, supplier prices, product
// categories, follow-up levels), Odoo documents in Purchase, Odoo stock source rows and the follow-up
// column in receivable ageing. UI_URL=http://127.0.0.1:3005 node scripts/qa-ui-v10.mjs (or the cloud URL)
import 'dotenv/config';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
const base = process.env.UI_URL ?? 'http://127.0.0.1:3005', cloud = new URL(base).protocol === 'https:';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } }), page = await context.newPage(), errors = [];
const folder = `data/ui-qa-v10/${cloud ? 'cloud' : 'local'}`;
mkdirSync(folder, { recursive: true }); page.setDefaultTimeout(180000);
page.on('pageerror', (e) => errors.push(e.message));
const check = async (name, fn) => { await fn(); console.log('PASS', name); };
try {
  const login = cloud
    ? { email: 'admin@kuncigroup.cloud', password: process.env.APP_PASSWORD || readFileSync('data/kunci-cloud-access.txt', 'utf8').match(/^Password aplikasi: (.+)$/m)?.[1].trim() }
    : existsSync('data/qa-v7-login.json') ? JSON.parse(readFileSync('data/qa-v7-login.json', 'utf8')) : null;
  if (login) assert.equal((await context.request.post(base + '/api/session', { headers: { origin: base }, data: login })).status(), 200, 'login');
  const snap = await (await context.request.get(`${base}/api/operations?company=KBA`)).json();
  await check('default snapshot carries the new masters but not the large supplier price list', async () => {
    const kinds = new Set(snap.masters.map((m) => m.kind));
    for (const k of ['PAYMENT_TERM', 'PRODUCT_CATEGORY', 'FOLLOWUP_LEVEL']) assert.ok(kinds.has(k), k);
    assert.ok(!kinds.has('SUPPLIER_PRICE'), 'supplier prices load only on their tab');
    assert.ok(snap.masters.filter((m) => m.kind === 'PRODUCT').length >= 1500, 'Odoo products available');
    assert.ok(snap.masters.length < 5000, 'snapshot stays below the master limit');
  });
  await check('supplier price tab loads its rows with suppliers and products', async () => {
    const r = await (await context.request.get(`${base}/api/operations?company=KBA&kind=SUPPLIER_PRICE`)).json();
    const prices = r.masters.filter((m) => m.kind === 'SUPPLIER_PRICE');
    assert.ok(prices.length >= 1000);
    const ids = new Set(r.masters.map((m) => m.id));
    assert.ok(prices.slice(0, 50).every((p) => ids.has(p.data.partnerId) && ids.has(p.data.productId)), 'referenced supplier and product present');
    await page.goto(`${base}/?company=KBA&module=masters`);
    await page.getByRole('button', { name: 'Daftar harga pemasok' }).click();
    await page.getByText(/SP-\d+/).first().waitFor();
    await page.screenshot({ path: `${folder}/supplier-prices.png` });
  });
  await check('purchase module lists Odoo orders and bills as imported, unposted documents', async () => {
    const r = await (await context.request.get(`${base}/api/operations?company=KBA&module=purchase`)).json();
    const odoo = r.records.filter((x) => String(x.number).startsWith('ODOO-'));
    assert.ok(odoo.length > 0 || r.recordTotal > 0, 'Odoo purchase documents present');
    assert.ok(odoo.every((x) => ['IMPORTED', 'CANCELLED'].includes(x.status)), 'nothing posted by the import');
  });
  await check('Odoo on-hand stock is available as stock source rows for review', async () => {
    const inv = await (await context.request.get(`${base}/api/operations?company=KBA&view=module-kpis&module=inventory`)).json();
    assert.ok(inv.cards.some((c) => c.key === 'sourceStock' && Number(c.value) >= 200), 'stock source rows include Odoo quants');
  });
  await check('receivable ageing shows due date and follow-up columns', async () => {
    const erp = await (await context.request.get(`${base}/api/erp?company=KBA`)).json();
    const svc = await (await context.request.get(`${base}/api/service-report?company=KBA&period=${erp.period.id}`)).json();
    assert.ok(svc.workingPaper.receivables.followupLevels.length >= 2, 'Odoo follow-up levels loaded');
    await page.goto(`${base}/accounting?company=KBA&view=service`);
    const region = page.getByRole('region', { name: 'Umur piutang kertas kerja' });
    await region.waitFor();
    assert.match(await region.innerText(), /Tingkat penagihan/);
    await page.screenshot({ path: `${folder}/ar-followup.png`, fullPage: true });
  });
  assert.deepEqual(errors, [], 'no uncaught page errors');
} finally {
  await browser.close();
}
