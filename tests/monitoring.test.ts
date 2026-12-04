import "dotenv/config";
import { test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
const schema = `mon_${randomUUID().replaceAll("-", "")}`, url = new URL(process.env.DATABASE_URL!);
url.searchParams.set("schema", schema); process.env.DATABASE_URL = url.toString();
const client = new pg.Client({ connectionString: url.toString() });
await client.connect(); await client.query(`CREATE SCHEMA "${schema}"`); await client.query(`SET search_path TO "${schema}"`);
for (const d of readdirSync("prisma/migrations").filter((d) => /^\d/.test(d)).sort()) await client.query(readFileSync(`prisma/migrations/${d}/migration.sql`, "utf8").replace(/^﻿/, ""));
const { db } = await import("../src/lib/db");
const { saveMaster, saveRecord, transitionRecord } = await import("../src/lib/operations/engine");
const { validateMaster } = await import("../src/lib/operations/validation");
const rules = await import("../src/lib/operations/field-rules");
const { monitoringView, applyMonitoringTemplate } = await import("../src/lib/monitoring");
const { kpiBoard } = await import("../src/lib/kpi-board");
const { mobileInbox, mobileIssueOptions } = await import("../src/lib/mobile");
const { operationSnapshot } = await import("../src/lib/operations/read");
type Actor = import("../src/lib/auth").Actor;
type Role = import("@prisma/client").Role;
const admin: Actor = { id: "admin", name: "Admin", email: "admin@example.test", superuser: true, grants: [], mustChangePassword: false };
const actor = (id: string, role: Role, branchIds: string[] = []): Actor => ({ id, name: id, email: `${id}@example.test`, superuser: false, grants: [{ companyId: "A", role, branchIds }], mustChangePassword: false });
const manager = actor("manager", "MANAGER"), supervisor = actor("supervisor", "SUPERVISOR", ["A-1"]), staff = actor("staff", "STAFF", ["A-1"]);
const hr = actor("hr", "HR"), finance = actor("finance", "FINANCE"), otherSupervisor = actor("supervisor-2", "SUPERVISOR", ["A-2"]);
const wib = (d: Date) => new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 10);
const today = wib(new Date()), thisMonth = today.slice(0, 7);
const lastMonth = new Date(Date.UTC(Number(thisMonth.slice(0, 4)), Number(thisMonth.slice(5)) - 2, 1)).toISOString().slice(0, 7);
const card = (v: Awaited<ReturnType<typeof monitoringView>>, key: string) => v.cards.find((c) => c.key === key)?.value;
const section = (v: Awaited<ReturnType<typeof monitoringView>>, key: string) => v.sections.find((s) => s.key === key)!;
const master = (kind: string, code: string, data: Record<string, unknown>, who: Actor = admin, extra: Record<string, unknown> = {}) =>
  saveMaster(who, { companyId: "A", kind, code, name: `${kind} ${code}`, data, ...extra });
const record = (who: Actor, module: string, data: Record<string, unknown>, date = today, branchId: string | null = "A-1") =>
  saveRecord(who, { companyId: "A", branchId, module, title: `Uji ${module}`, date, data, lines: [] });
async function step(who: Actor, r: { id: string; version: number }, action: string, extra: Record<string, unknown> = {}) {
  const current = await db.businessRecord.findUniqueOrThrow({ where: { id: r.id } });
  return transitionRecord(who, { companyId: "A", id: r.id, version: current.version, action, ...extra });
}

await test("monitoring operasional v13", async (t) => {
  t.after(async () => { await db.$disconnect(); await client.query(`DROP SCHEMA "${schema}" CASCADE`); await client.end(); });
  await db.company.createMany({ data: [{ id: "A", code: "A", name: "Company A" }, { id: "B", code: "B", name: "Company B" }] });
  await db.branch.createMany({ data: [{ id: "A-1", companyId: "A", code: "1", name: "Site Satu" }, { id: "A-2", companyId: "A", code: "2", name: "Site Dua" }] });
  await db.masterRecord.createMany({ data: [
    { id: "P1", companyId: "A", branchId: "A-1", kind: "PROJECT", code: "P1", name: "Gedung Satu", data: { cluster: "CLEANING", startAt: `${lastMonth}-01` } },
    { id: "P2", companyId: "A", branchId: "A-2", kind: "PROJECT", code: "P2", name: "Gedung Dua", data: { cluster: "CLEANING" } },
    { id: "POS-CSO", companyId: "A", kind: "POSITION", code: "CSO", name: "Cleaning Service Officer", data: {} },
    { id: "E1", companyId: "A", branchId: "A-1", kind: "EMPLOYEE", code: "E1", name: "Personel Satu", data: { position: "CSO", positionId: "POS-CSO", projectId: "P1", joinedAt: "2025-01-01", contractEnd: today, employmentStatus: "PKWT" } },
    { id: "E2", companyId: "A", branchId: "A-1", kind: "EMPLOYEE", code: "E2", name: "Personel Dua", data: { position: "CSO", positionId: "POS-CSO", projectId: "P1", joinedAt: "2025-01-01", userId: "staff" } },
    { id: "W1", companyId: "A", branchId: "A-1", kind: "WAREHOUSE", code: "W1", name: "Gudang Satu", data: { type: "SITE", projectId: "P1" } },
    { id: "CHEM", companyId: "A", kind: "PRODUCT", code: "CHEM", name: "Pembersih lantai", data: { type: "STOCK", uom: "liter", materialClass: "CHEMICAL" } },
  ] });

  await t.test("pure rules: checklist, score, report periods and equipment status", () => {
    assert.deepEqual(rules.parseChecklistItems("Lantai bersih = 2\nKaca bersih\n\n"), [{ item: "Lantai bersih", weight: 2 }, { item: "Kaca bersih", weight: 1 }]);
    assert.throws(() => rules.parseChecklistItems("Lantai bersih\nlantai BERSIH"), /berulang/);
    assert.throws(() => rules.parseChecklistItems("Lantai bersih = 11"), /1–10/);
    assert.throws(() => rules.parseChecklistItems(""), /1–60/);
    const template = rules.parseChecklistItems("Lantai bersih = 2\nKaca bersih\nSampah kosong");
    const scored = rules.scoreChecklist(template, [{ item: "lantai bersih", pass: true }, { item: "Kaca bersih", pass: false }, { item: "Sampah kosong", pass: true }]);
    assert.deepEqual([scored.total, scored.passed], [4, 3]);
    assert.equal(rules.inspectionScore(scored.total, scored.passed), 75);
    assert.throws(() => rules.scoreChecklist(template, [{ item: "Lantai bersih", pass: true }]), /belum dinilai/);
    assert.throws(() => rules.scoreChecklist(template, [...scored.results, { item: "Butir tambahan", pass: true }]), /di luar master/);
    assert.equal(rules.areaTarget({}), 90);
    assert.equal(rules.areaTarget({ targetScore: "95" }), 95);
    assert.deepEqual(rules.reportPeriod("WEEKLY", "2026-11-30"), { start: "2026-11-30", end: "2026-12-06" });
    assert.throws(() => rules.reportPeriod("WEEKLY", "2026-12-01"), /Senin/);
    assert.deepEqual(rules.reportPeriod("MONTHLY", "2026-02-01"), { start: "2026-02-01", end: "2026-02-28" });
    assert.throws(() => rules.reportPeriod("MONTHLY", "2026-02-02"), /tanggal 1/);
    assert.equal(rules.reportSlots("DAILY", "2026-11-28", "2026-11-30").length, 3);
    assert.deepEqual(rules.reportSlots("WEEKLY", "2026-11-04", "2026-11-30").map((s) => s.start), ["2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]);
    assert.deepEqual(rules.reportSlots("MONTHLY", "2026-10-15", "2026-12-31").map((s) => s.start), ["2026-11-01", "2026-12-01"]);
    assert.equal(rules.equipmentStatus({ condition: "Baik" }), "READY");
    assert.equal(rules.equipmentStatus({ condition: "Baik", equipmentStatus: "DAMAGED" }), "DAMAGED");
    assert.equal(rules.equipmentStatus({ condition: "" }), null);
    assert.deepEqual(rules.approverRoles("issues"), ["ADMIN", "MANAGER", "SUPERVISOR"]);
  });

  await t.test("monitoring masters validate their own rules", async () => {
    assert.throws(() => validateMaster("PRODUCT", { type: "STOCK", uom: "liter", hazardClass: "CORROSIVE" }), /LDKB\/SDS/);
    assert.doesNotThrow(() => validateMaster("PRODUCT", { type: "STOCK", uom: "liter", hazardClass: "CORROSIVE", sdsReference: "SDS-001" }));
    assert.throws(() => validateMaster("ISSUE_CATEGORY", { responseMinutes: "30", resolutionMinutes: "10" }), /lebih cepat/);
    assert.throws(() => validateMaster("ISSUE_CATEGORY", { responseMinutes: "1.5", resolutionMinutes: "10" }), /bilangan bulat/);
    assert.throws(() => validateMaster("STOCK_LIMIT", { warehouseId: "W1", productId: "CHEM", minimum: "10", maximum: "5" }), /maksimum/);
    assert.throws(() => validateMaster("CHECKLIST", { areaType: "TOILET", items: "ab" }), /3–200/);
    assert.throws(() => validateMaster("AREA", { projectId: "P1", areaType: "TOILET", targetScore: "120" }), /Target skor/);
    assert.throws(() => validateMaster("MANPOWER_PLAN", { projectId: "P1", requiredCount: "0" }), /1–10/);
    assert.throws(() => validateMaster("REPORT_TYPE", { frequency: "DAILY", audience: "CLIENT", dueDays: "99", activeFrom: today }), /0–60/);
  });

  await t.test("areas, checklists, limits and formations follow their site's branch and stay unique", async () => {
    const area = await master("AREA", "TOILET-1", { projectId: "P1", areaType: "TOILET", requiredPersonnel: "2", targetScore: "80" });
    assert.equal(area.branchId, "A-1", "area inherits the project's branch");
    await master("AREA", "LOBBY-2", { projectId: "P2", areaType: "LOBBY", requiredPersonnel: "1" });
    await master("CHECKLIST", "CL-TOILET", { areaType: "TOILET", items: "Lantai kering = 2\nKloset bersih = 2\nSabun tersedia" });
    await assert.rejects(master("CHECKLIST", "CL-TOILET-2", { areaType: "TOILET", items: "Lantai kering" }), /sudah ada/);
    const limit = await master("STOCK_LIMIT", "LIM-1", { warehouseId: "W1", productId: "CHEM", minimum: "10", maximum: "50" });
    assert.equal(limit.branchId, "A-1");
    await assert.rejects(master("STOCK_LIMIT", "LIM-2", { warehouseId: "W1", productId: "CHEM", minimum: "5" }), /sudah ada/);
    await assert.rejects(master("MANPOWER_PLAN", "MP-X", { projectId: "P1", requiredCount: "3" }, finance), /tidak diizinkan/);
    await master("MANPOWER_PLAN", "MP-1", { projectId: "P1", positionId: "POS-CSO", requiredCount: "3" }, hr);
    await assert.rejects(master("MANPOWER_PLAN", "MP-2", { projectId: "P1", positionId: "POS-CSO", requiredCount: "4" }), /tumpang tindih/);
    await master("ISSUE_CATEGORY", "ISS-TOILET", { responseMinutes: "10", resolutionMinutes: "30", division: "CLEANING" });
    await master("REPORT_TYPE", "LAP-HARIAN", { frequency: "DAILY", dueDays: "1", audience: "CLIENT", projectId: "P1", activeFrom: `${lastMonth}-01` });
    await master("REPORT_TYPE", "LAP-MINGGUAN", { frequency: "WEEKLY", dueDays: "2", audience: "INTERNAL", projectId: "P1", activeFrom: `${lastMonth}-01` });
  });

  await t.test("area inspection: server-side score from the master checklist, corrective action before final", async () => {
    const area = await db.masterRecord.findFirstOrThrow({ where: { code: "TOILET-1" } });
    await assert.rejects(record(supervisor, "quality", { areaId: area.id, checklist: "Temuan uji", checklistResults: [{ item: "Lantai kering", pass: true }] }), /belum dinilai/);
    await assert.rejects(record(supervisor, "quality", { totalPoints: "5", passedPoints: "5", checklist: "Tanpa area", result: "PASS" }), /Pilih area/);
    await assert.rejects(record(supervisor, "quality", { checklist: "QC bahan tanpa hasil" }), /Hasil pemeriksaan wajib/);
    await assert.rejects(record(admin, "quality", { areaId: area.id, projectId: "P2", checklist: "Salah proyek", checklistResults: [] }), /proyek yang dipilih/);
    await assert.rejects(record(supervisor, "quality", { areaId: area.id, projectId: "P2", checklist: "Site lain", checklistResults: [] }), /Cabang di luar/);
    const good = await record(supervisor, "quality", {
      areaId: area.id, inspectionBy: "SUPERVISOR", checklist: "Semua butir baik", score: "1", result: "FAIL",
      checklistResults: [{ item: "Lantai kering", pass: true }, { item: "Kloset bersih", pass: true }, { item: "Sabun tersedia", pass: false }],
    });
    const gd = good.data as Record<string, unknown>;
    assert.deepEqual([gd.totalPoints, gd.passedPoints, gd.score, gd.targetScore, gd.result, gd.projectId], [5, 4, 80, 80, "PASS", "P1"], "client score/result are recomputed");
    const bad = await record(supervisor, "quality", { areaId: area.id, checklist: "Kloset kotor", checklistResults: [{ item: "Lantai kering", pass: true }, { item: "Kloset bersih", pass: false }, { item: "Sabun tersedia", pass: false }] });
    assert.equal((bad.data as Record<string, unknown>).result, "FAIL");
    for (const r of [good, bad]) { await step(supervisor, r, "submit"); await step(manager, r, "approve"); }
    await assert.rejects(step(supervisor, bad, "post"), /tindakan koreksi/);
    await step(supervisor, good, "post");
    const cleanliness = await monitoringView(admin, "A", { tab: "cleanliness" });
    assert.equal(card(cleanliness, "inspections"), 2);
    assert.equal(card(cleanliness, "score"), 60, "Σ passed 6 ÷ Σ total 10 over verified inspections");
    assert.equal(card(cleanliness, "findings"), 1);
    assert.equal(section(cleanliness, "idle").rows.length, 1, "the P2 lobby was not inspected");
    const kpi = (await kpiBoard(admin, "A", { month: thisMonth })).items.find((i) => i.code === "CLN-01")!;
    assert.deepEqual([kpi.value, kpi.origin], [60, "AUTO"]);
  });

  await t.test("area plotting: shifts must use an area of the same project; plotting is recapped per day", async () => {
    const area = await db.masterRecord.findFirstOrThrow({ where: { code: "TOILET-1" } }), other = await db.masterRecord.findFirstOrThrow({ where: { code: "LOBBY-2" } });
    const shift = { employeeId: "E1", projectId: "P1", startAt: `${today}T07:00`, endAt: `${today}T15:00` };
    await assert.rejects(record(admin, "shifts", { ...shift, areaId: other.id }), /proyek sif yang sama/);
    const s = await record(admin, "shifts", { ...shift, areaId: area.id });
    await step(admin, s, "submit"); await step(manager, s, "approve"); await step(manager, s, "post");
    const view = await monitoringView(admin, "A", { tab: "attendance", date: today });
    const row = section(view, "plotting").rows.find((r) => String(r.area).includes("TOILET-1"))!;
    assert.deepEqual([row.required, row.plotted, row.present, row.gap], [2, 1, 0, -1]);
    assert.equal(card(view, "plotting"), 33.3, "1 of 3 required positions across both areas");
    assert.equal(section(view, "noShow").rows.length, 1);
  });

  await t.test("issues: SLA snapshot, server-stamped handling, segregation of duties and CLN-03", async () => {
    const reportedAt = new Date(Date.now() - 90 * 60000), date = wib(reportedAt);
    const local = new Date(reportedAt.getTime() + 7 * 3600000).toISOString().slice(0, 16);
    const base = { projectId: "P1", categoryId: (await db.masterRecord.findFirstOrThrow({ where: { code: "ISS-TOILET" } })).id, priority: "HIGH", source: "CLIENT", reportedAt: local, description: "Toilet lantai 2 kotor dan berbau" };
    await assert.rejects(record(staff, "issues", { ...base, reportedAt: new Date(Date.now() + 7 * 3600000 + 3600000).toISOString().slice(0, 16) }, wib(new Date(Date.now() + 3600000))), /masa depan/);
    await assert.rejects(record(staff, "issues", base, date === today ? `${lastMonth}-01` : today), /Tanggal transaksi/);
    const issue = await record(staff, "issues", { ...base, resolved: { by: "staff", minutes: 1 }, slaResolutionMinutes: 9999 }, date);
    const d = issue.data as Record<string, unknown>;
    assert.equal(d.resolved, undefined, "workflow stamps are never accepted from a draft");
    assert.deepEqual([d.slaResponseMinutes, d.slaResolutionMinutes], [10, 30], "SLA snapshot from the category");
    await step(staff, issue, "submit");
    await assert.rejects(step(staff, issue, "respond"), /Supervisor, Manager/);
    await step(supervisor, issue, "respond", { reason: "Petugas dikirim" });
    await assert.rejects(step(supervisor, issue, "respond"), /sudah tercatat/);
    await assert.rejects(step(supervisor, issue, "resolve", { reason: "pendek" }), /10–2.000/);
    await step(supervisor, issue, "resolve", { reason: "Toilet dibersihkan dan diberi pengharum" });
    await step(staff, issue, "reopen", { reason: "Masih berbau setelah dibersihkan" });
    let current = await db.businessRecord.findUniqueOrThrow({ where: { id: issue.id } });
    assert.equal((current.data as Record<string, unknown>).resolved, undefined);
    await assert.rejects(step(manager, issue, "approve"), /Catat penyelesaian/);
    await step(supervisor, issue, "resolve", { reason: "Saluran dibersihkan, bau hilang" });
    assert.equal((await mobileInbox(supervisor, "A")).items.some((i) => i.id === issue.id), false, "the resolver is not offered the verification");
    await assert.rejects(step(supervisor, issue, "approve"), /Penyelesai issue/);
    await step(manager, issue, "approve");
    await step(supervisor, issue, "post");
    current = await db.businessRecord.findUniqueOrThrow({ where: { id: issue.id } });
    const cd = current.data as Record<string, unknown>;
    assert.equal(current.status, "POSTED");
    assert.ok(cd.closedAt && Array.isArray(cd.reopened) && cd.reopened.length === 1);
    const minutes = (cd.resolved as { minutes: number }).minutes;
    assert.ok(minutes >= 89 && minutes <= 95, `resolution minutes ${minutes}`);
    const audit = await db.auditEvent.findMany({ where: { entityId: issue.id }, select: { action: true } });
    for (const a of ["ISSUE_RESPONDED", "ISSUE_RESOLVED", "ISSUE_REOPENED", "DOCUMENT_POSTED"]) assert.ok(audit.some((x) => x.action === a), a);
    const view = await monitoringView(admin, "A", { tab: "issues", month: date.slice(0, 7) });
    assert.equal(card(view, "reported"), 1);
    assert.equal(card(view, "open"), 0);
    assert.equal(card(view, "sla"), 0, "90 minutes exceed the 30-minute resolution target");
    const kpi = (await kpiBoard(admin, "A", { month: (cd.resolved as { at: string }).at && wib(new Date((cd.resolved as { at: string }).at)).slice(0, 7) })).items.find((i) => i.code === "CLN-03")!;
    assert.equal(kpi.origin, "AUTO");
    assert.equal(kpi.value, minutes);
    const kinds = new Set((await operationSnapshot(staff, "A", {})).masters.map((m) => m.kind));
    for (const k of ["AREA", "CHECKLIST", "ISSUE_CATEGORY", "REPORT_TYPE", "PROJECT"]) assert.ok(kinds.has(k), `staff forms receive ${k}`);
    const options = await mobileIssueOptions(staff, "A");
    assert.deepEqual([options.projects.map((p) => p.id), options.areas.map((a) => a.code), options.defaultProjectId], [["P1"], ["TOILET-1"], "P1"], "a site's staff reports for their own site");
    assert.ok(options.categories.some((x) => x.code === "ISS-TOILET" && x.resolutionMinutes === 30));
    const open = await record(staff, "issues", { ...base, description: "Sabun habis di toilet lobi" }, date);
    await step(staff, open, "submit");
    const scoped = await monitoringView(otherSupervisor, "A", { tab: "issues", month: date.slice(0, 7) });
    assert.equal(card(scoped, "reported"), 0, "another site's supervisor does not see site A-1 issues");
    assert.equal(card(await monitoringView(supervisor, "A", { tab: "issues", month: date.slice(0, 7) }), "open"), 1);
  });

  await t.test("operational reports: period rules, duplicates, timeliness and missing reports", async () => {
    const daily = await db.masterRecord.findFirstOrThrow({ where: { code: "LAP-HARIAN" } }), weekly = await db.masterRecord.findFirstOrThrow({ where: { code: "LAP-MINGGUAN" } });
    const base = { reportTypeId: daily.id, projectId: "P1", summary: "Pekerjaan rutin selesai" };
    const notMonday = [`${lastMonth}-02`, `${lastMonth}-03`].find((d) => new Date(`${d}T00:00:00Z`).getUTCDay() !== 1)!;
    await assert.rejects(record(supervisor, "site-reports", { ...base, reportTypeId: weekly.id, periodStart: notMonday }), /Senin/);
    await assert.rejects(record(admin, "site-reports", { ...base, projectId: "P2", periodStart: today }), /khusus untuk proyek lain/);
    const late = await record(supervisor, "site-reports", { ...base, periodStart: `${lastMonth}-02`, manpower: "5" });
    assert.equal((late.data as Record<string, unknown>).dueDate, rules.addDays(`${lastMonth}-02`, 1));
    await step(supervisor, late, "submit");
    assert.equal((await db.businessRecord.findUniqueOrThrow({ where: { id: late.id } }).then((r) => r.data as Record<string, unknown>)).onTime, false);
    const duplicate = await record(supervisor, "site-reports", { ...base, periodStart: `${lastMonth}-02` });
    await assert.rejects(step(supervisor, duplicate, "submit"), /sudah dikirim/);
    const onTime = await record(supervisor, "site-reports", { ...base, periodStart: today });
    await step(supervisor, onTime, "submit");
    assert.equal((await db.businessRecord.findUniqueOrThrow({ where: { id: onTime.id } }).then((r) => r.data as Record<string, unknown>)).onTime, true);
    await assert.rejects(step(finance, onTime, "approve"), /hak persetujuan/, "finance does not verify field reports");
    await step(manager, onTime, "approve");
    const view = await monitoringView(admin, "A", { tab: "reports", month: lastMonth });
    const slots = rules.reportSlots("DAILY", `${lastMonth}-01`, `${lastMonth}-31` > rules.addDays(`${thisMonth}-01`, -1) ? rules.addDays(`${thisMonth}-01`, -1) : `${lastMonth}-31`);
    const overdue = slots.filter((x) => rules.addDays(x.end, 1) < today && x.start !== `${lastMonth}-02`).length;
    const row = section(view, "summary").rows.find((r) => r.type === daily.name)!;
    assert.deepEqual([row.expected, row.submitted, row.late, row.missing], [slots.length, 1, 1, overdue]);
    assert.equal(card(view, "missing"), Number(section(view, "summary").rows.reduce((s, r) => s + Number(r.missing), 0)));
  });

  await t.test("equipment readiness, maintenance status and asset handover", async () => {
    await db.masterRecord.createMany({ data: [
      { id: "AST-1", companyId: "A", branchId: "A-1", kind: "ASSET", code: "AST-1", name: "Mesin poles", data: { assetScope: "PROJECT", projectId: "P1", quantity: 2, condition: "Baik" } },
      { id: "AST-2", companyId: "A", branchId: "A-1", kind: "ASSET", code: "AST-2", name: "Vacuum", data: { assetScope: "PROJECT", projectId: "P1", equipmentStatus: "DAMAGED", nextMaintenance: "2020-01-01" } },
      { id: "AST-3", companyId: "A", branchId: "A-1", kind: "ASSET", code: "AST-3", name: "Tangga", data: { assetScope: "PROJECT" } },
    ] });
    let view = await monitoringView(admin, "A", { tab: "equipment" });
    assert.deepEqual([card(view, "units"), card(view, "readiness"), card(view, "unknown"), card(view, "overdue")], [4, 66.7, 1, 1]);
    const early = (await kpiBoard(admin, "A", { month: thisMonth })).items.find((i) => i.code === "CLN-05")!;
    assert.equal(early.value, null, "3 of 4 units known (75%) is below the 80% coverage rule");
    assert.match(early.basis, /minimal 80%/);
    const fix = await record(admin, "maintenance", { assetId: "AST-2", maintenanceType: "CORRECTIVE", dueDate: today, nextDueDate: rules.addDays(today, 90), conditionAfter: "READY", result: "Motor diganti" });
    await step(admin, fix, "submit"); await step(manager, fix, "approve"); await step(manager, fix, "post");
    const ad = (await db.masterRecord.findUniqueOrThrow({ where: { id: "AST-2" } })).data as Record<string, unknown>;
    assert.deepEqual([ad.equipmentStatus, ad.lastStatusRecord, ad.nextMaintenance], ["READY", fix.number, rules.addDays(today, 90)]);
    const handover = await record(admin, "asset-handover", { assetId: "AST-3", employeeId: "E1", projectId: "P1", location: "Gudang site", condition: "NEEDS_SERVICE" });
    await step(admin, handover, "submit"); await step(manager, handover, "approve"); await step(manager, handover, "post");
    const hd = (await db.masterRecord.findUniqueOrThrow({ where: { id: "AST-3" } })).data as Record<string, unknown>;
    assert.deepEqual([hd.equipmentStatus, hd.projectId], ["NEEDS_SERVICE", "P1"]);
    view = await monitoringView(admin, "A", { tab: "equipment" });
    assert.deepEqual([card(view, "readiness"), card(view, "notReady"), card(view, "overdue")], [75, 1, 0]);
    const kpi = (await kpiBoard(admin, "A", { month: thisMonth })).items.find((i) => i.code === "CLN-05")!;
    assert.deepEqual([kpi.value, kpi.origin], [75, "AUTO"]);
    const past = (await kpiBoard(admin, "A", { month: lastMonth })).items.find((i) => i.code === "CLN-05")!;
    assert.equal(past.value, null, "current status is never used for a past month");
  });

  await t.test("personnel formation, deployment and HR scope", async () => {
    let view = await monitoringView(hr, "A", { tab: "personnel" });
    assert.deepEqual([card(view, "active"), card(view, "fill"), card(view, "shortage")], [2, 66.7, 1]);
    assert.ok(section(view, "deadlines").rows.some((r) => r.employee === "Personel Satu" && r.type === "Akhir kontrak"));
    await assert.rejects(monitoringView(hr, "A", { tab: "stock" }), /di luar akses/);
    await assert.rejects(monitoringView(staff, "A", { tab: "issues" }), /tidak diizinkan/);
    const supervisorView = await monitoringView(supervisor, "A", { tab: "personnel" });
    assert.equal(supervisorView.sections.some((s) => s.key === "deadlines"), false, "contract details are HR-only");
    const move = await record(hr, "deployments", { employeeId: "E2", projectId: "P2", effectiveDate: rules.addDays(today, 3), reason: "Rotasi ke site dua" }, today, null);
    await step(hr, move, "submit"); await step(manager, move, "approve");
    await assert.rejects(step(hr, move, "post"), /setelah tanggal/);
    const now = await record(hr, "deployments", { employeeId: "E1", projectId: "P2", effectiveDate: today, reason: "Rotasi ke site dua" }, today, null);
    await step(hr, now, "submit"); await step(manager, now, "approve"); await step(hr, now, "post");
    const moved = await db.masterRecord.findUniqueOrThrow({ where: { id: "E1" } });
    const md = moved.data as Record<string, unknown>;
    assert.deepEqual([moved.branchId, md.projectId, md.location, (md.deploymentHistory as unknown[]).length], ["A-2", "P2", "Gedung Dua", 1]);
    view = await monitoringView(hr, "A", { tab: "personnel" });
    assert.equal(card(view, "fill"), 33.3);
  });

  await t.test("stock monitoring: limits on unopened locations, chemical safety and financial visibility", async () => {
    await master("PRODUCT", "HCL", { type: "STOCK", uom: "liter", materialClass: "CHEMICAL", hazardClass: "CORROSIVE", sdsReference: "SDS-HCL-01" });
    const view = await monitoringView(admin, "A", { tab: "stock" });
    assert.equal(section(view, "limits").rows[0].status, "Saldo lokasi belum dibuka", "never reported as zero stock");
    assert.equal(card(view, "below"), 0);
    const safety = section(view, "safety").rows;
    assert.ok(safety.some((r) => String(r.product).includes("CHEM") && String(r.problems).includes("Klasifikasi bahaya")));
    assert.ok(safety.some((r) => String(r.product).includes("HCL") && String(r.problems).includes("APD")));
    assert.equal(view.financial, true);
    const sup = await monitoringView(supervisor, "A", { tab: "stock" });
    assert.equal(sup.financial, false);
    assert.equal(section(sup, "locations").columns.some((c) => c.key === "value"), false, "no stock value for supervisors");
  });

  await t.test("job order rules: crew, contact check and billing status follow the GC monitoring sheet", () => {
    assert.equal(rules.crewSize("Shift 04.00-08.00: A, B, C; Shift 15.00-20.00: D, E"), 5);
    assert.equal(rules.crewSize(""), 0);
    assert.equal(rules.phoneIssue("62811000001"), "No. WA kurang digit (cek)");
    assert.equal(rules.phoneIssue("0812 0000 0001"), null);
    assert.equal(rules.phoneIssue("0"), "No. WA kosong");
    const base = { clientCategory: "MEMBER", jobStatus: "COMPLETED", recordStatus: "DRAFT", finishDate: "2026-11-20" };
    assert.equal(rules.jobBilling({ ...base, clientCategory: "COMPLIMENT", invoice: null }, "2026-12-03").status, "COMPLIMENTARY");
    assert.equal(rules.jobBilling({ ...base, jobStatus: "CANCELED", invoice: null }, "2026-12-03").status, "CANCELED");
    assert.deepEqual(rules.jobBilling({ ...base, invoice: null }, "2026-12-03"), { status: "TO_BILL", outstanding: null, daysLate: null, aging: 13 });
    assert.equal(rules.jobBilling({ ...base, jobStatus: "IN_PROGRESS", invoice: null }, "2026-12-03").status, "NOT_BILLED");
    assert.equal(rules.jobBilling({ ...base, invoice: null, invoiceNumber: "INV/GC-9001/X/26" }, "2026-12-03").status, "UNRECORDED", "an invoice written on the job but missing in Sales is not 'to bill'");
    const invoice = { amount: 1000, paid: 1000, date: "2026-11-20", dueDate: "2026-11-27" };
    assert.equal(rules.jobBilling({ ...base, invoice }, "2026-12-03").status, "PAID");
    assert.deepEqual(rules.jobBilling({ ...base, invoice: { ...invoice, paid: 400 } }, "2026-12-03"), { status: "OVERDUE", outstanding: 600, daysLate: 6, aging: null });
    assert.equal(rules.jobBilling({ ...base, invoice: { ...invoice, paid: 400, dueDate: "2026-12-10" } }, "2026-12-03").status, "PARTIAL");
    assert.equal(rules.jobBilling({ ...base, invoice: { ...invoice, paid: null, dueDate: null } }, "2026-12-03").status, "PENDING", "no due date: never overdue; unknown payment: never paid");
    const issues = rules.jobDataIssues({ jobStatus: "IN_PROGRESS", bookingDate: "2026-11-01" }, "DRAFT", "2026-12-03", "62811000001");
    assert.deepEqual(issues, ["SO No kosong", "Klien belum dipadankan ke master partner", "No. WA kurang digit (cek)", "Petugas kosong", "Status belum diperbarui (tanggal pengerjaan sudah lewat)"]);
  });

  await t.test("job orders: billing instruction with documents, Finance acceptance, invoice link and recap", async () => {
    const client = await master("PARTNER", "CL-1", { type: "CUSTOMER", phone: "6281200000001" });
    const other = await master("PARTNER", "CL-2", { type: "CUSTOMER" });
    const finishDay = rules.addDays(today, -40), invoiceDay = rules.addDays(today, -30);
    await db.businessRecord.create({ data: { companyId: "A", module: "sales", number: "IMP-A-INV1", title: "INV/GC-0001/X/26 · Paket GC", date: new Date(`${invoiceDay}T00:00:00Z`), status: "IMPORTED", amount: "500000", actorId: "import", data: { documentType: "INVOICE", partnerId: client.id, originalInvoiceNumber: "INV/GC-0001/X/26", sourceReceived: "200000" } } });
    const docs = Object.fromEntries(Object.keys((await import("../src/lib/operations/registry")).jobDocumentLabels).map((k) => [k, true]));
    const base = { partnerId: client.id, clientCategory: "KUNCI_PROPERTY", serviceType: "GENERAL_CLEANING", soNumber: "SO-001", bookingDate: finishDay, description: "General cleaning unit apartemen", address: "Tower A unit 7", crew: "Petugas A, Petugas B, Petugas C", jobStatus: "IN_PROGRESS", paymentTermDays: "7" };
    const job = await record(staff, "jobs", base, finishDay);
    assert.equal((job.data as Record<string, unknown>).crewCount, 3, "crew counted from the names");
    await assert.rejects(step(staff, job, "submit"), /berstatus Selesai/);
    await assert.rejects(record(staff, "jobs", { ...base, finishDate: rules.addDays(finishDay, -1) }, finishDay), /sebelum tanggal pengerjaan/);
    const done = await saveRecord(supervisor, { id: job.id, version: job.version, companyId: "A", branchId: "A-1", module: "jobs", title: "Uji jobs", date: finishDay, data: { ...base, jobStatus: "COMPLETED", finishDate: finishDay, docChecklist: true }, lines: [] });
    await assert.rejects(step(staff, done, "submit"), /Dokumen penagihan belum lengkap: Job report/);
    const ready = await saveRecord(supervisor, { id: job.id, version: done.version, companyId: "A", branchId: "A-1", module: "jobs", title: "Uji jobs", date: finishDay, data: { ...base, jobStatus: "COMPLETED", finishDate: finishDay, ...docs }, lines: [] });
    await step(staff, ready, "submit");
    assert.ok((await db.businessRecord.findUniqueOrThrow({ where: { id: job.id } }).then((r) => r.data as Record<string, unknown>)).instructionAt);
    await assert.rejects(step(supervisor, job, "approve"), /hak persetujuan/, "billing instructions are accepted by Finance");
    await step(finance, job, "approve");
    await assert.rejects(step(manager, job, "post", { invoice: "INV/GC-0001/X/26" }), /Finance atau Administrator/);
    await assert.rejects(step(finance, job, "post", { invoice: "INV/GC-9999/X/26" }), /tidak ditemukan/);
    await assert.rejects(step(finance, job, "post", { invoice: "" }), /kosong hanya untuk komplimen/);
    await step(finance, job, "post", { invoice: "INV/GC-0001/X/26" });
    const closed = await db.businessRecord.findUniqueOrThrow({ where: { id: job.id } });
    assert.equal(closed.status, "POSTED");
    assert.equal((closed.data as Record<string, unknown>).invoiceRecordId, (await db.businessRecord.findFirstOrThrow({ where: { number: "IMP-A-INV1" } })).id);
    // A finished job without an invoice, with incomplete data, and an imported sheet row that differs from the ERP.
    await record(staff, "jobs", { ...base, soNumber: "", partnerId: other.id, contactPhone: "62811000001", jobStatus: "COMPLETED", finishDate: rules.addDays(today, -3), bookingDate: rules.addDays(today, -3), crew: "" }, rules.addDays(today, -3));
    await db.businessRecord.create({ data: { companyId: "A", branchId: "A-1", module: "jobs", number: "IMP-A-JOB-1", title: "SO 150 · lembar", date: new Date(`${finishDay}T00:00:00Z`), status: "IMPORTED", actorId: "gc-monitoring-import", data: { ...base, soNumber: "SO-002", jobStatus: "COMPLETED", finishDate: finishDay, ...docs, invoiceNumber: "INV/GC-0001/X/26", sourceInvoiceValue: 450000, sourcePaymentStatus: "Paid in Full" } } });
    const view = await monitoringView(admin, "A", { tab: "jobs", month: finishDay.slice(0, 7) });
    const billing = section(view, "billing").rows.find((r) => r.number === closed.number)!;
    assert.deepEqual([billing.status, billing.outstanding, billing.paidBasis, billing.dueBasis], ["Lewat jatuh tempo", 300000, "Register invoice sumber", "Termin job 7 hari"]);
    assert.equal(billing.daysLate, 23, "30 days since the invoice minus the 7-day term");
    const current = await monitoringView(admin, "A", { tab: "jobs" });
    const toBill = section(current, "toBill").rows.find((r) => r.so === "—")!;
    assert.equal(toBill.aging, 3);
    assert.ok(String(section(current, "issues").rows.find((r) => r.so === "—")!.issues).includes("No. WA kurang digit (cek)"));
    const cross = section(view, "crosscheck").rows.find((r) => r.number === "IMP-A-JOB-1")!;
    assert.match(String(cross.notes), /Nilai invoice lembar 450\.000 ≠ ERP 500\.000/);
    assert.match(String(cross.notes), /Lembar: lunas/);
    assert.equal((await monitoringView(supervisor, "A", { tab: "jobs", month: finishDay.slice(0, 7) })).cards.some((c) => c.key === "outstanding"), false, "no receivable amounts for supervisors");
  });

  await t.test("standard monitoring template is additive and idempotent", async () => {
    await assert.rejects(applyMonitoringTemplate(supervisor, { companyId: "A" }), /tidak diizinkan/);
    const manual = async () => (await monitoringView(admin, "A", { tab: "cleanliness" })).notes.find((n) => n.includes("belum memiliki checklist untuk jenis areanya"));
    assert.match((await manual()) ?? "", /^1 area aktif/, "the lobby area has no checklist and there is no general one");
    const first = await applyMonitoringTemplate(admin, { companyId: "A" });
    assert.equal(await manual(), undefined, "the general checklist of the template now covers every area");
    assert.ok(first.created.includes("CL-UMUM") && first.skipped.includes("CL-TOILET"), "an active toilet checklist already exists");
    assert.ok(first.created.includes("LAP-BULANAN"));
    assert.equal((await db.masterRecord.findFirstOrThrow({ where: { companyId: "A", code: "LAP-BULANAN" } })).active, false, "report obligations start inactive");
    const second = await applyMonitoringTemplate(admin, { companyId: "A" });
    assert.equal(second.created.length, 0);
    const mini = await (await import("../src/lib/operations/mini-dashboard")).moduleMiniDashboard(admin, "A", "monitoring");
    assert.equal(mini.cards.length, 6);
  });

  await t.test("recap notes tell a missing template from template masters still to complete", async () => {
    const notes = async (tab: string) => (await monitoringView(admin, "B", { tab })).notes.join("\n");
    assert.match(await notes("cleanliness"), /Belum ada master Area kerja \/ zona dan Checklist inspeksi/);
    assert.match(await notes("reports"), /pasang template dari halaman Monitoring/);
    assert.equal((await applyMonitoringTemplate(admin, { companyId: "B" })).created.length, 18);
    const cleanliness = await notes("cleanliness");
    assert.match(cleanliness, /Checklist inspeksi sudah tersedia \(7 aktif\), tetapi master Area kerja \/ zona belum diisi/);
    assert.doesNotMatch(cleanliness, /pasang template/);
    const reports = await monitoringView(admin, "B", { tab: "reports" });
    assert.match(reports.notes.join("\n"), /3 jenis laporan wajib masih nonaktif/);
    assert.doesNotMatch(reports.notes.join("\n"), /pasang template/);
    assert.equal(card(reports, "types"), 0, "inactive report obligations are not monitored yet");
  });
});
