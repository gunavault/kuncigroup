// v13 browser QA: operational monitoring (7 recaps) on KBA, read-only; locally it also exercises the DEMO
// training company end to end: monitoring template, an area with a checklist, a scored area inspection
// through the checklist widget, and an issue through report → response → resolution → verification → close.
//   UI_URL=http://127.0.0.1:3001 node scripts/qa-ui-v13.mjs   (or the cloud URL: read-only checks only)
import 'dotenv/config';
import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
const base = process.env.UI_URL ?? 'http://127.0.0.1:3001', cloud = new URL(base).protocol === 'https:';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const folder = `data/ui-qa-v13/${cloud ? 'cloud' : 'local'}`;
mkdirSync(folder, { recursive: true });
const errors = [];
const check = async (name, fn) => { await fn(); console.log('PASS', name); };
const login = cloud
  ? { email: 'admin@kuncigroup.cloud', password: process.env.APP_PASSWORD || readFileSync('data/kunci-cloud-access.txt', 'utf8').match(/^Password aplikasi: (.+)$/m)?.[1].trim() }
  : existsSync('data/qa-v7-login.json') ? JSON.parse(readFileSync('data/qa-v7-login.json', 'utf8')) : null;
let project = null, area = null;
const tabs = ['Stok material & chemical', 'Peralatan & mesin', 'Absensi & plotting area', 'Personel', 'Kebersihan area', 'Laporan operasional', 'Job order & penagihan', 'Issue & keluhan'];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.setDefaultTimeout(120000);
  page.on('pageerror', (e) => errors.push(e.message));
  // A local development server signs in the local administrator automatically; log in only when needed.
  const signedIn = Boolean((await (await context.request.get(base + '/api/session')).json()).actor);
  if (!signedIn && login) assert.equal((await context.request.post(base + '/api/session', { headers: { origin: base }, data: login })).status(), 200, 'login');
  const api = async (path) => { const r = await context.request.get(base + path); assert.ok(r.ok(), `${path}: ${r.status()}`); return r.json(); };
  // The workspace keeps the active company in the top bar, not in the URL.
  const open = async (company, module) => {
    await page.goto(`${base}/?module=${module}`);
    const picker = page.getByRole('combobox', { name: 'Perusahaan aktif' });
    await picker.locator('option', { hasText: company }).first().waitFor({ state: 'attached' });
    // Wait for the workspace snapshot of the chosen company before using its forms.
    if ((await picker.inputValue()) !== company)
      await Promise.all([page.waitForResponse((r) => r.url().includes(`/api/operations?company=${company}`) && r.ok()), picker.selectOption(company)]);
    await page.getByRole('heading', { level: 1 }).waitFor();
  };
  const post = async (action, companyId, data) => {
    const r = await context.request.post(base + '/api/operations', { headers: { origin: base }, data: { action, companyId, data } });
    const b = await r.json(); assert.ok(r.ok(), `${action}: ${b.error}`); return b.result;
  };

  await check('KBA monitoring: seven recaps load with cards, sections and notes', async () => {
    for (const tab of ['stock', 'equipment', 'attendance', 'personnel', 'cleanliness', 'reports', 'jobs', 'issues']) {
      const v = await api(`/api/operations?company=KBA&view=monitoring&tab=${tab}&month=2026-10`);
      assert.equal(v.tabs.length, 8);
      assert.ok(v.cards.length >= 6 && v.sections.length >= 4, tab);
      for (const s of v.sections) for (const r of s.rows) for (const c of s.columns) assert.ok(c.key in r, `${tab}.${s.key}.${c.key}`);
    }
    const attendance = await api('/api/operations?company=KBA&view=monitoring&tab=attendance&month=2026-10');
    assert.ok(attendance.cards.find((c) => c.key === 'rate').value > 0, 'source attendance register is recapped');
    const stock = await api('/api/operations?company=KBA&view=monitoring&tab=stock&month=2026-10');
    assert.ok(stock.sections.find((s) => s.key === 'locations').rows.every((r) => r.status !== 'Belum dibuka' || r.value === null), 'unopened locations are empty, not zero');
    await open('KBA', 'monitoring');
    const board = page.getByRole('region', { name: 'Monitoring operasional' });
    await board.getByRole('tablist', { name: 'Area monitoring' }).waitFor();
    await board.locator('input[type=month]').fill('2026-10');
    for (const [i, label] of tabs.entries()) {
      await board.getByRole('tab', { name: label }).click();
      await board.getByRole('tabpanel', { name: label }).waitFor();
      await page.screenshot({ path: `${folder}/kba-${i + 1}.png`, fullPage: true });
    }
  });

  await check('KCG job orders: imported GC monitoring sheet is recapped with billing, cross-check and data checks', async () => {
    const v = await api('/api/operations?company=KCG&view=monitoring&tab=jobs&month=2026-10');
    const card = (k) => v.cards.find((c) => c.key === k)?.value;
    if (!cloud) {
      assert.ok(card('orders') >= 1, 'imported jobs are recapped');
      assert.ok(v.sections.find((s) => s.key === 'crosscheck').rows.length >= 1, 'sheet vs ERP differences are listed');
      assert.ok(v.sections.find((s) => s.key === 'billing').rows.every((r) => r.dueBasis), 'every invoice shows its due-date basis');
    }
    await open('KCG', 'monitoring');
    const board = page.getByRole('region', { name: 'Monitoring operasional' });
    await board.locator('input[type=month]').fill('2026-10');
    await board.getByRole('tab', { name: 'Job order & penagihan' }).click();
    await board.getByRole('tabpanel', { name: 'Job order & penagihan' }).waitFor();
    await board.getByRole('heading', { name: /Penagihan & pembayaran job/ }).waitFor();
    await page.screenshot({ path: `${folder}/kcg-jobs.png`, fullPage: true });
    await open('KCG', 'jobs');
    await page.getByRole('heading', { name: /Register Job Order & Penagihan/ }).waitFor();
    await page.screenshot({ path: `${folder}/kcg-jobs-register.png`, fullPage: false });
  });

  await check('monitoring at phone width: tabs wrap and tables scroll inside their panel', async () => {
    const phone = await browser.newContext({ ...devices['Pixel 7'] });
    if (!signedIn && login) await phone.request.post(base + '/api/session', { headers: { origin: base }, data: login });
    const p = await phone.newPage();
    await p.goto(`${base}/?company=KBA&module=monitoring`);
    await p.getByRole('tablist', { name: 'Area monitoring' }).waitFor();
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `no horizontal page scroll (${overflow}px)`);
    await p.screenshot({ path: `${folder}/phone.png`, fullPage: false });
    await phone.close();
  });

  if (!cloud) await check('DEMO end to end: template, area, checklist inspection and issue lifecycle', async () => {
    const tag = `QA13-${Date.now().toString(36).toUpperCase()}`;
    project = await post('master', 'DEMO', { companyId: 'DEMO', kind: 'PROJECT', code: `${tag}-P`, name: `Gedung latihan ${tag}`, data: { cluster: 'CLEANING' } });
    const template = await post('monitoringTemplate', 'DEMO', {});
    assert.ok(template.created.length + template.skipped.length >= 18);
    area = await post('master', 'DEMO', { companyId: 'DEMO', kind: 'AREA', code: `${tag}-WC`, name: `Toilet lantai 1 ${tag}`, data: { projectId: project.id, areaType: 'TOILET', requiredPersonnel: '1' } });
    page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Petugas membersihkan toilet dan mengisi sabun' : undefined));
    await open('DEMO', 'quality');
    await page.getByRole('button', { name: 'Buat dokumen' }).click();
    const dialog = page.getByRole('dialog').first();
    await dialog.locator('label', { hasText: 'Judul / uraian' }).locator('input').fill(`Inspeksi ${tag}`);
    await dialog.locator('label', { hasText: /^Proyek/ }).first().locator('select').selectOption(project.id);
    await dialog.locator('label', { hasText: 'Area diinspeksi' }).locator('select').selectOption(area.id);
    const group = dialog.getByRole('group', { name: 'Checklist per butir' });
    await group.getByText('CL-TOILET').waitFor();
    const rows = group.locator('.checklist-row');
    const n = await rows.count();
    for (let i = 0; i < n; i++) await rows.nth(i).getByRole('button', { name: i === n - 1 ? 'Gagal' : 'Lulus' }).click();
    await group.getByText(/Skor .*%/).waitFor();
    await dialog.locator('label', { hasText: 'Hasil checklist / temuan' }).locator('textarea').fill('Checklist harian terlambat diisi');
    await page.screenshot({ path: `${folder}/demo-inspection-form.png`, fullPage: false });
    await dialog.getByRole('button', { name: /Simpan/ }).click();
    await dialog.waitFor({ state: 'detached' });
    const saved = (await api(`/api/operations?company=DEMO&module=quality&q=${tag}`)).records[0];
    assert.equal(saved.data.areaId, area.id);
    assert.ok(saved.data.score > 0 && saved.data.score < 100, `server score ${saved.data.score}`);
    const category = (await api('/api/operations?company=DEMO&kind=ISSUE_CATEGORY')).masters.find((m) => m.code === 'ISS-TOILET');
    const now = new Date(Date.now() + 7 * 3600000).toISOString();
    const issue = await post('record', 'DEMO', { companyId: 'DEMO', module: 'issues', title: `Keluhan ${tag}`, date: now.slice(0, 10), data: { projectId: project.id, areaId: area.id, categoryId: category.id, priority: 'HIGH', source: 'CLIENT', reportedAt: now.slice(0, 16), description: 'Sabun di toilet lantai 1 habis' }, lines: [] });
    await open('DEMO', 'issues');
    await page.getByText(issue.number).click();
    for (const action of ['Laporkan issue', 'Catat respons awal', 'Catat penyelesaian', 'Verifikasi penyelesaian', 'Post / finalisasi']) {
      await page.getByRole('button', { name: action }).click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
      await page.getByText(issue.number).first().click();
    }
    const closed = (await api(`/api/operations?company=DEMO&view=record&id=${issue.id}`)).record;
    assert.equal(closed.status, 'POSTED');
    assert.ok(closed.data.responded && closed.data.resolved && closed.data.closedAt);
    await page.screenshot({ path: `${folder}/demo-issue-closed.png`, fullPage: false });
    await page.keyboard.press('Escape');
    const v = await api(`/api/operations?company=DEMO&view=monitoring&tab=issues`);
    assert.ok(v.cards.find((c) => c.key === 'reported').value >= 1);
    // Drafts are not inspections yet; once submitted the inspection is recapped.
    const before = (await api('/api/operations?company=DEMO&view=monitoring&tab=cleanliness')).cards.find((c) => c.key === 'inspections').value;
    await post('transition', 'DEMO', { id: saved.id, companyId: 'DEMO', version: saved.version, action: 'submit' });
    const after = (await api('/api/operations?company=DEMO&view=monitoring&tab=cleanliness')).cards.find((c) => c.key === 'inspections').value;
    assert.equal(after, before + 1, 'a submitted inspection is counted, a draft is not');
  });
  if (!cloud) await check('mobile (DEMO): an employee reports an issue with category, source, site and area', async () => {
    const uid = (await (await context.request.get(base + '/api/session')).json()).actor.id;
    const employees = (await api('/api/operations?company=DEMO&kind=EMPLOYEE')).masters;
    if (!employees.some((e) => e.data.userId === uid)) await post('master', 'DEMO', { companyId: 'DEMO', kind: 'EMPLOYEE', code: 'QA13-EMP', name: 'Petugas latihan QA', data: { position: 'CSO', userId: uid } });
    const phone = await browser.newContext({ ...devices['Pixel 7'] });
    await phone.addInitScript(() => { try { localStorage.setItem('kunci-company', 'DEMO'); } catch {} });
    if (!signedIn && login) await phone.request.post(base + '/api/session', { headers: { origin: base }, data: login });
    const p = await phone.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`${base}/m/pengajuan`);
    await p.getByRole('tab', { name: 'Lapor issue' }).click();
    const form = p.getByRole('form', { name: 'Lapor issue' });
    await form.locator('label', { hasText: 'Kategori' }).locator('select').selectOption({ label: 'Toilet & sanitasi' });
    await form.getByText(/Target respons 10 menit/).waitFor();
    await form.locator('label', { hasText: 'Sumber laporan' }).locator('select').selectOption('CLIENT');
    await form.locator('label', { hasText: 'Proyek / site' }).locator('select').selectOption(project.id);
    await form.locator('label', { hasText: 'Area (opsional)' }).locator('select').selectOption(area.id);
    await form.locator('label', { hasText: 'Uraian issue' }).locator('textarea').fill('Tisu toilet lantai 1 habis, mohon diisi ulang');
    await p.screenshot({ path: `${folder}/mobile-issue.png`, fullPage: true });
    await form.getByRole('button', { name: 'Laporkan issue' }).click();
    await p.getByText(/dilaporkan dan menunggu penanganan/).waitFor();
    const mine = (await api(`/api/operations?company=DEMO&module=issues&q=Tisu`)).records.find((r) => r.data.areaId === area.id);
    assert.equal(mine.status, 'SUBMITTED', 'reported from the phone and open');
    assert.equal(mine.data.slaResolutionMinutes, 20, 'SLA snapshot from the template category');
    await phone.close();
  });
  assert.deepEqual(errors, [], 'no client-side errors');
  console.log('QA v13 selesai tanpa error klien.');
} finally {
  await browser.close();
}
