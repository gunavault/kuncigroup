import "dotenv/config";
import { test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { standardAccounts, standardByCode, referenceCostCenters, coaGuidance } from "../src/lib/coa-standard";
import { suggestStandard } from "../src/lib/coa-mapping";
import { groupOf } from "../src/lib/management-report";
import { accountSchema } from "../src/lib/validation";
import { suggestRatioMapping } from "../src/lib/ratio-mapping";

test("the standard COA transcribes the document: 173 rows plus 7 section headers, consistent balances and parents", () => {
  assert.equal(standardAccounts.length, 180);
  assert.equal(new Set(standardAccounts.map((a) => a.code)).size, 180, "codes are unique");
  assert.equal(standardAccounts.filter((a) => !a.header).length, 147, "postable accounts");
  for (const a of standardAccounts) {
    assert.match(a.code, /^\d-\d{4}$/);
    if (a.code.endsWith("-0000")) assert.equal(a.parent, null);
    else assert.ok(a.parent && standardByCode.get(a.parent)!.header, `${a.code} sits under a header`);
    if (a.header) continue;
    // The normal balance the ERP derives (category + contra) must equal the document's normal balance.
    const derived = (a.category === "ASET" || a.category === "BEBAN") !== a.contra ? "DEBIT" : "KREDIT";
    assert.equal(derived, a.normal, `${a.code} ${a.name}`);
  }
  const g = (c: string) => standardByCode.get(c)!;
  assert.deepEqual([g("1-1209").contra, g("1-1209").normal, g("3-5000").contra, g("3-5000").normal, g("4-9102").normal], [true, "KREDIT", true, "DEBIT", "DEBIT"]);
  assert.deepEqual(standardAccounts.filter((a) => a.cash).map((a) => a.code), ["1-1101", "1-1102", "1-1103", "1-1111", "1-1112"], "tender escrow is restricted, not cash");
  assert.deepEqual([g("7-1101").category, g("7-1101").group, g("7-2901").group, g("5-3105").group, g("6-2104").group, g("7-2101").group], ["PENDAPATAN", "LAIN", "PAJAK", "HPP", "BEBAN", "LAIN"]);
  assert.deepEqual([g("4-3101").division, g("1-1201").division, g("5-2107").division, g("6-2101").division, g("1-1306").division], ["CATERING", "CLEANING", "SECURITY", "SHARED", "CATERING"]);
  assert.equal(referenceCostCenters.length, 11);
  assert.equal(coaGuidance.length, 4);
});

test("mapping proposals follow names, categories and the company's single project cluster", () => {
  const chart = [
    ["11101", "Kas Kecil", "ASET"], ["11103", "BCA PT. KUNCI BERKAH ABADI", "ASET"], ["11108", "Bank BJB KBA", "ASET"], ["11102", "Cash Advance (CA)", "ASET"],
    ["11202", "Piutang Dagang", "ASET"], ["11213", "PPh Pasal 23 Dibayar Dimuka", "ASET"], ["11214", "Aset Pajak Tangguhan", "ASET"], ["11412", "Akumulasi Depresiasi Kendaraan Bermotor", "ASET"],
    ["99901", "Penampung: Pembayaran Pinjaman", "ASET"], ["21101", "Hutang Dagang Suplier", "KEWAJIBAN"], ["21107", "PPN Keluaran", "KEWAJIBAN"], ["21111", "Beban Tenaga Kerja Masih Harus Dibayar (estimasi)", "KEWAJIBAN"],
    ["31105", "Ikhtisar Laba Rugi", "EKUITAS"], ["41101", "Pendapatan Jasa", "PENDAPATAN"], ["71101", "Pendapatan bunga", "PENDAPATAN"], ["51104", "Tenaga Kerja Langsung", "BEBAN"],
    ["51101", "Pembelian bahan baku", "BEBAN"], ["51109", "Biaya Gaji Pegawai", "BEBAN"], ["81102", "Pajak atas pendapatan bunga", "BEBAN"], ["81108", "Beban Bunga Pembiayaan", "BEBAN"],
    ["51140", "Sewa Hanggar dan GSE Proyek", "BEBAN"], ["51123", "Biaya Sewa", "BEBAN"], ["91101", "Beban Pajak Penghasilan Kini", "BEBAN"],
  ] as const;
  const map = (cluster: "CLEANING" | null) => Object.fromEntries(chart.map(([code, name, category]) => { const s = suggestStandard({ code, name, category }, cluster); return [code, s.std ? `${s.std}:${s.level}` : null]; }));
  assert.deepEqual(map("CLEANING"), {
    "11101": "1-1101:RINCI", "11103": "1-1111:RINCI", "11108": "1-1100:KELOMPOK", "11102": "1-1210:RINCI", "11202": "1-1201:RINCI", "11213": "1-1502:RINCI", "11214": null, "11412": "1-2905:RINCI",
    "99901": null, "21101": "2-1100:KELOMPOK", "21107": "2-1301:RINCI", "21111": "2-1201:RINCI", "31105": null, "41101": "4-1101:RINCI", "71101": "7-1101:RINCI", "51104": "5-1101:RINCI",
    "51101": "5-1106:RINCI", "51109": "6-2101:RINCI", "81102": "7-2000:KELOMPOK", "81108": "7-2102:RINCI", "51140": "5-0000:KELOMPOK", "51123": "6-2103:RINCI", "91101": "7-2901:RINCI",
  });
  const neutral = map(null);
  assert.deepEqual([neutral["11202"], neutral["41101"], neutral["51104"]], ["1-1200:KELOMPOK", "4-0000:KELOMPOK", "5-0000:KELOMPOK"], "without a single cluster, division accounts stay at group level");
  assert.match(suggestStandard({ code: "41101", name: "Pendapatan Jasa", category: "PENDAPATAN" }, "CLEANING").reason, /klaster proyek CLEANING/);
  for (const [code, name, category] of chart) {
    const s = suggestStandard({ code, name, category }, "CLEANING");
    if (s.std) assert.equal(standardByCode.get(s.std)!.category, category, `${code} keeps its category`);
  }
  assert.deepEqual(suggestStandard({ code: "4-3101", name: "x", category: "PENDAPATAN" }, null), { std: "4-3101", level: "RINCI", reason: "akun standar aktif" });
});

test("standard codes group correctly in reports and pass account validation; ratio proposals include them", () => {
  const none = new Map<string, string>();
  assert.deepEqual([groupOf("5-1101", "BEBAN", none), groupOf("6-2101", "BEBAN", none), groupOf("7-1101", "PENDAPATAN", none), groupOf("7-2901", "BEBAN", none), groupOf("7-2101", "BEBAN", none), groupOf("4-1101", "PENDAPATAN", none)], ["HPP", "BEBAN", "LAIN", "PAJAK", "LAIN", "PENDAPATAN"]);
  assert.deepEqual([groupOf("81101", "BEBAN", none), groupOf("91101", "BEBAN", none), groupOf("41101", "PENDAPATAN", none), groupOf("51101", "BEBAN", new Map([["51101", "HPP"]]))], ["LAIN", "PAJAK", "PENDAPATAN", "HPP"], "working-paper codes are unchanged");
  for (const ok of ["1-1101", "11101", "111"]) assert.ok(accountSchema.safeParse({ code: ok, name: "Akun", category: "ASET" }).success, ok);
  for (const bad of ["1-11011", "A-1101", "1-110", "11"]) assert.ok(!accountSchema.safeParse({ code: bad, name: "Akun", category: "ASET" }).success, bad);
  const accounts = [
    { id: "a", code: "1-1201", name: "Piutang Usaha – Kontrak Cleaning Service", category: "ASET", isCash: false },
    { id: "b", code: "2-1301", name: "PPN Keluaran (VAT Out)", category: "KEWAJIBAN", isCash: false },
    { id: "c", code: "5-1106", name: "Pemakaian Bahan Kimia & Consumables Cleaning", category: "BEBAN", isCash: false },
  ];
  const m = suggestRatioMapping(accounts);
  assert.ok(m.currentAssetIds.includes("a") && m.receivableIds.includes("a"));
  assert.ok(m.currentLiabilityIds.includes("b"));
  assert.ok(m.chemicalExpenseIds.includes("c"));
});

const schema = `coa_${randomUUID().replaceAll("-", "")}`, url = new URL(process.env.DATABASE_URL!);
url.searchParams.set("schema", schema);
process.env.DATABASE_URL = url.toString();
const client = new pg.Client({ connectionString: url.toString() });
await client.connect();
await client.query(`CREATE SCHEMA "${schema}"`);
await client.query(`SET search_path TO "${schema}"`);
for (const d of readdirSync("prisma/migrations").filter((d) => /^\d/.test(d)).sort())
  await client.query(readFileSync(`prisma/migrations/${d}/migration.sql`, "utf8").replace(/^﻿/, ""));
const { db } = await import("../src/lib/db");
const { createJournal } = await import("../src/lib/accounting");
const { coaStandardView, saveCoaMapping, activateStandardAccounts, applyCostCenterTemplate, divisionRevenue } = await import("../src/lib/coa-mapping");
type Actor = import("../src/lib/auth").Actor;
const actor = (id: string, role: import("@prisma/client").Role, branches: string[] = []): Actor => ({ id, name: id, email: `${id}@example.test`, superuser: false, mustChangePassword: false, grants: [{ companyId: "A", role, branchIds: branches }] });
const finance = actor("finance", "FINANCE"), admin = actor("admin", "ADMIN"), hr = actor("hr", "HR"), auditor = actor("auditor", "AUDITOR");

await test("COA standard workspace: proposals, Finance mapping, Administrator activation and cost centers", async (t) => {
  t.after(async () => {
    await db.$disconnect();
    await client.query(`DROP SCHEMA "${schema}" CASCADE`);
    await client.end();
  });
  await db.company.create({ data: { id: "A", code: "A", name: "Company A" } });
  await db.branch.create({ data: { id: "A-1", companyId: "A", code: "A-1", name: "A-1", latitude: -6.2, longitude: 106.8, radius: 200 } });
  await db.fiscalPeriod.create({ data: { id: "P", companyId: "A", name: "2026", startDate: new Date("2026-01-01Z"), endDate: new Date("2026-12-31Z") } });
  for (const [id, code, name, category, isCash] of [["kas", "11101", "Kas Kecil", "ASET", true], ["ar", "11202", "Piutang Dagang", "ASET", false], ["rev", "41101", "Pendapatan Jasa", "PENDAPATAN", false], ["labor", "51104", "Tenaga Kerja Langsung", "BEBAN", false], ["susp", "99901", "Penampung: Lain-lain", "ASET", false], ["cap", "31101", "Modal", "EKUITAS", false]] as const)
    await db.account.create({ data: { id, code, name, category, isCash, normalBalance: ["ASET", "BEBAN"].includes(category) ? "DEBIT" : "KREDIT" } });
  const line = (accountId: string, debit: string, credit: string) => ({ accountId, debit, credit });
  await createJournal({ periodId: "P", date: "2026-02-01", type: "GENERAL", description: "Invoice", lines: [line("ar", "1000", "0"), line("rev", "0", "1000")] }, finance.id);
  await createJournal({ periodId: "P", date: "2026-02-02", type: "GENERAL", description: "Gaji lapangan", cashActivity: "OPERATING", lines: [line("labor", "400", "0"), line("kas", "0", "400")] }, finance.id);
  for (const code of ["P1", "P2"]) await db.masterRecord.create({ data: { companyId: "A", kind: "PROJECT", code, name: code, data: { cluster: "CLEANING" } } });

  await t.test("the view proposes mappings from the CLEANING cluster but division revenue waits for Finance", async () => {
    const v = await coaStandardView(finance, "A");
    assert.equal(v.cluster.cluster, "CLEANING");
    const acc = (c: string) => v.accounts.find((a) => a.code === c)!;
    assert.deepEqual([acc("41101").std, acc("41101").status, acc("11202").std, acc("99901").status], ["4-1101", "USULAN", "1-1201", "TANPA_PADANAN"]);
    assert.equal(v.standard.find((s) => s.code === "4-1101")!.status, "TERPETAKAN");
    assert.equal(v.standard.find((s) => s.code === "4-3101")!.status, "BELUM_ADA");
    assert.equal(v.summary.standardDetail, 147);
    assert.equal(v.summary.accountsUsed, 4);
    assert.deepEqual(v.revenue.lines.map((l) => l.division), ["BELUM_TERPISAH"], "proposals never drive division revenue");
    assert.deepEqual([v.canMap, v.canActivate, v.canCostCenter], [true, false, false]);
    assert.ok(v.costCenters.template.every((c) => !c.exists));
    await assert.rejects(coaStandardView(actor("staff", "STAFF"), "A"));
    await assert.rejects(coaStandardView(actor("branch-fin", "FINANCE", ["A-1"]), "A"), /seluruh perusahaan/);
  });

  await t.test("Finance confirms mappings; categories and codes are validated; the change is audited", async () => {
    await assert.rejects(saveCoaMapping(auditor, { companyId: "A", mapping: { "41101": "4-1101" } }));
    await assert.rejects(saveCoaMapping(finance, { companyId: "A", mapping: { "41101": "9-9999" } }), /tidak dikenal/);
    await assert.rejects(saveCoaMapping(finance, { companyId: "A", mapping: { "00000": "4-1101" } }), /tidak ada di COA/);
    await assert.rejects(saveCoaMapping(finance, { companyId: "A", mapping: { "41101": "1-1101" } }), /tidak dapat dipetakan/);
    const r = await saveCoaMapping(finance, { companyId: "A", mapping: { "41101": "4-1101", "99901": "" } });
    assert.deepEqual(r, { saved: 2, changes: 2 });
    const v = await coaStandardView(finance, "A");
    assert.deepEqual([v.accounts.find((a) => a.code === "41101")!.status, v.accounts.find((a) => a.code === "99901")!.std], ["TERKONFIRMASI", null]);
    assert.deepEqual(v.revenue.lines.map((l) => [l.division, l.amount, l.share]), [["CLEANING", 1000, 100]]);
    assert.equal(v.reviewed!.name, "finance");
    assert.deepEqual((await divisionRevenue("A", "2026-03-01", "2026-03-31")).lines, [], "no revenue outside the window");
    assert.equal(await db.auditEvent.count({ where: { companyId: "A", action: "COA_MAPPING_SAVED" } }), 1);
  });

  await t.test("only an Administrator activates missing standard accounts in the global chart, idempotently", async () => {
    await assert.rejects(activateStandardAccounts(finance, { companyId: "A", codes: ["1-1501"] }));
    await assert.rejects(activateStandardAccounts(admin, { companyId: "A", codes: ["1-1500"] }), /header/);
    await assert.rejects(activateStandardAccounts(admin, { companyId: "A", codes: ["9-0001"] }), /tidak dikenal/);
    await assert.rejects(activateStandardAccounts(admin, { companyId: "A", codes: [] }), /1–200/);
    const r = await activateStandardAccounts(admin, { companyId: "A", codes: ["1-1501", "4-3101", "1-1209", "3-5000", "1-1111"] });
    assert.deepEqual(r, { created: ["1-1501", "4-3101", "1-1209", "3-5000", "1-1111"], skipped: 0 });
    const made = new Map((await db.account.findMany({ where: { code: { in: r.created } } })).map((a) => [a.code, a]));
    assert.deepEqual([made.get("1-1209")!.isContra, made.get("1-1209")!.normalBalance, made.get("3-5000")!.normalBalance, made.get("4-3101")!.category, made.get("1-1111")!.isCash], [true, "KREDIT", "DEBIT", "PENDAPATAN", true]);
    assert.deepEqual(await activateStandardAccounts(admin, { companyId: "A", codes: ["1-1501", "4-3101"] }), { created: [], skipped: 2 });
    // The new accounts are postable, and revenue on 4-3101 counts as catering without any mapping.
    await createJournal({ periodId: "P", date: "2026-02-10", type: "GENERAL", description: "Katering harian", lines: [line(made.get("1-1501")!.id, "100", "0"), line(made.get("4-3101")!.id, "0", "100")] }, finance.id);
    const v = await coaStandardView(finance, "A");
    assert.equal(v.standard.find((s) => s.code === "4-3101")!.status, "AKTIF");
    assert.equal(v.accounts.find((a) => a.code === "4-3101")!.status, "AKUN_STANDAR");
    assert.deepEqual(v.revenue.lines.map((l) => [l.division, l.amount]), [["CLEANING", 1000], ["CATERING", 100]]);
    assert.equal(await db.auditEvent.count({ where: { action: "ACCOUNT_CREATED", companyId: "A" } }), 5);
    assert.equal(await db.auditEvent.count({ where: { action: "COA_STANDARD_ACTIVATED", companyId: "A" } }), 2);
  });

  await t.test("cost centers from the document become Department masters on request", async () => {
    await assert.rejects(applyCostCenterTemplate(finance, { companyId: "A" }));
    await assert.rejects(applyCostCenterTemplate(hr, { companyId: "A", codes: ["CC-99-XXX"] }), /tidak ada di templat/);
    const r = await applyCostCenterTemplate(hr, { companyId: "A", codes: ["CC-00-FIN", "CC-01-OPS"] });
    assert.deepEqual(r, { created: ["CC-00-FIN", "CC-01-OPS"], skipped: 0 });
    const all = await applyCostCenterTemplate(admin, { companyId: "A" });
    assert.deepEqual([all.created.length, all.skipped], [9, 2]);
    const dept = await db.masterRecord.findFirstOrThrow({ where: { companyId: "A", kind: "DEPARTMENT", code: "CC-01-OPS" } });
    assert.deepEqual([(dept.data as Record<string, unknown>).division, dept.name], ["CLEANING", "Operasional Cleaning Service"]);
    const v = await coaStandardView(finance, "A");
    assert.ok(v.costCenters.template.every((c) => c.exists));
    assert.equal(v.costCenters.existing.length, 11);
  });
});
