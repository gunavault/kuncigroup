import "dotenv/config";
import { test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { todayWib } from "../src/lib/mobile";

test("the mobile business day is WIB", () => {
  assert.equal(todayWib(new Date("2026-12-01T16:59:00Z")), "2026-12-01");
  assert.equal(todayWib(new Date("2026-12-01T17:00:00Z")), "2026-12-02", "midnight WIB is 17:00 UTC");
});

const schema = `mob_${randomUUID().replaceAll("-", "")}`, url = new URL(process.env.DATABASE_URL!);
url.searchParams.set("schema", schema);
process.env.DATABASE_URL = url.toString();
const client = new pg.Client({ connectionString: url.toString() });
await client.connect();
await client.query(`CREATE SCHEMA "${schema}"`);
await client.query(`SET search_path TO "${schema}"`);
for (const d of readdirSync("prisma/migrations").filter((d) => /^\d/.test(d)).sort())
  await client.query(readFileSync(`prisma/migrations/${d}/migration.sql`, "utf8").replace(/^﻿/, ""));
const { db } = await import("../src/lib/db");
const { saveMaster, saveRecord, transitionRecord } = await import("../src/lib/operations/engine");
const { mobileHome, mobileInbox, mobileLookup } = await import("../src/lib/mobile");
type Actor = import("../src/lib/auth").Actor;
const admin: Actor = { id: "owner", name: "Owner", email: "owner@example.test", superuser: true, grants: [], mustChangePassword: false };
const actor = (id: string, role: import("@prisma/client").Role, branches: string[] = []): Actor => ({ id, name: id, email: `${id}@example.test`, superuser: false, grants: [{ companyId: "A", role, branchIds: branches }], mustChangePassword: false });
const staff = actor("staff", "STAFF", ["A-1"]), manager = actor("manager", "MANAGER"), supervisor = actor("supervisor", "SUPERVISOR"), hr = actor("hr", "HR"), auditor = actor("auditor", "AUDITOR"), branch2 = actor("branch2", "MANAGER", ["A-2"]);

await test("mobile app: home, approval inbox, GPS attendance and barcode lookup reuse the engine rules", async (t) => {
  t.after(async () => {
    await db.$disconnect();
    await client.query(`DROP SCHEMA "${schema}" CASCADE`);
    await client.end();
  });
  await db.company.create({ data: { id: "A", code: "A", name: "Company A", settings: { approval: { "cash-advance": { requireOpsVerification: true } } } } });
  for (const id of ["A-1", "A-2"]) await db.branch.create({ data: { id, companyId: "A", code: id, name: `Cabang ${id}`, latitude: -6.2, longitude: 106.8, radius: 200 } });
  const master = (kind: string, code: string, data: Record<string, unknown>, branchId: string | null = "A-1") => saveMaster(admin, { companyId: "A", branchId, kind, code, name: code, data });
  const employee = await master("EMPLOYEE", "EMP-STAFF", { position: "Cleaner", userId: "staff" });
  const product = await master("PRODUCT", "CHEM-1", { type: "STOCK", uom: "L", barcode: "8991234567890" }, null);
  const asset = await master("ASSET", "MSN-01", { serial: "SN-77", barcode: "AST-0001", custodian: "Budi", location: "Site A" });
  const wh1 = await master("WAREHOUSE", "WH-1", { type: "SITE" }), wh2 = await master("WAREHOUSE", "WH-2", { type: "SITE" }, "A-2");
  await db.stockLot.createMany({ data: [
    { companyId: "A", branchId: "A-1", warehouseId: wh1.id, productId: product.id, lotCode: "LOT-LATE", expiresAt: new Date("2027-06-30Z"), quantity: "5", value: "50", unitCost: "10" },
    { companyId: "A", branchId: "A-1", warehouseId: wh1.id, productId: product.id, lotCode: "LOT-SOON", expiresAt: new Date("2027-01-31Z"), quantity: "2.5", value: "25", unitCost: "10" },
    { companyId: "A", branchId: "A-2", warehouseId: wh2.id, productId: product.id, lotCode: "LOT-OTHER", expiresAt: null, quantity: "7", value: "70", unitCost: "10" },
  ] });
  const today = todayWib();

  await t.test("home shows what the user may do; staff have no approval inbox", async () => {
    const home = await mobileHome(staff, "A");
    assert.equal(home.employee!.id, employee.id);
    assert.deepEqual(home.can, { approve: false, request: true, attend: true, kpi: false });
    assert.deepEqual(home.branches.map((b) => b.id), ["A-1"], "branch scope");
    assert.equal(home.attendance, null);
    const boss = await mobileHome(manager, "A");
    assert.deepEqual([boss.employee, boss.can.approve, boss.can.kpi, boss.can.attend], [null, true, true, false]);
    assert.deepEqual((await mobileInbox(auditor, "A")).items, [], "auditors only read");
    await assert.rejects(mobileHome(actor("x", "STAFF"), "B"));
  });

  await t.test("GPS attendance: check-in inside the radius, check-out position checked with the same rule", async () => {
    const draft = await saveRecord(staff, { companyId: "A", branchId: "A-1", module: "attendances", title: `Absensi EMP ${today}`, date: today, lines: [], data: { employeeId: employee.id, checkIn: `${today}T07:58`, latitude: "-6.2001", longitude: "106.8001", accuracy: "15" } });
    const d0 = draft.data as Record<string, unknown>;
    assert.deepEqual([d0.geofence, d0.checkOutGeofence], ["INSIDE", undefined]);
    assert.equal((await mobileHome(staff, "A")).attendance!.status, "DRAFT");
    await assert.rejects(saveRecord(staff, { id: draft.id, version: draft.version, companyId: "A", branchId: "A-1", module: "attendances", title: draft.title, date: today, lines: [], data: { employeeId: employee.id, checkIn: `${today}T07:58`, latitude: "-6.2001", longitude: "106.8001", accuracy: "15", checkOutLatitude: "-6.25", checkOutLongitude: "106.8" } }), /check-out tidak valid/, "a check-out position needs the check-out time");
    const out = await saveRecord(staff, { id: draft.id, version: draft.version, companyId: "A", branchId: "A-1", module: "attendances", title: draft.title, date: today, lines: [], data: { employeeId: employee.id, checkIn: `${today}T07:58`, checkOut: `${today}T17:02`, latitude: "-6.2001", longitude: "106.8001", accuracy: "15", checkOutLatitude: "-6.25", checkOutLongitude: "106.8", checkOutAccuracy: "20" } });
    const d1 = out.data as Record<string, unknown>;
    assert.equal(d1.checkOutGeofence, "OUTSIDE");
    assert.ok(Number(d1.checkOutDistance) > 5000);
    const submitted = await transitionRecord(staff, { companyId: "A", id: out.id, version: out.version, action: "submit" });
    const inbox = await mobileInbox(hr, "A");
    assert.deepEqual(inbox.items.map((i) => [i.module, i.action]), [["attendances", "approve"]], "HR approves attendance only");
    await assert.rejects(transitionRecord(hr, { companyId: "A", id: submitted.id, version: submitted.version, action: "approve" }), /Alasan pengecualian GPS/, "an outside check-out needs a reason too");
  });

  await t.test("inbox: OPS verification first, then approval by someone else; makers never see their own", async () => {
    let advance = await saveRecord(staff, { companyId: "A", branchId: "A-1", module: "cash-advance", title: "Kasbon chemical", date: today, data: { employeeId: employee.id, dueDate: today, purpose: "Pembelian chemical darurat" }, lines: [{ description: "Chemical", quantity: "1", unitPrice: "250000", data: {} }] });
    advance = await transitionRecord(staff, { companyId: "A", id: advance.id, version: advance.version, action: "submit" });
    const forSupervisor = await mobileInbox(supervisor, "A");
    assert.deepEqual(forSupervisor.items.filter((i) => i.module === "cash-advance").map((i) => [i.number, i.action, i.amount]), [[advance.number, "verify", "250000"]]);
    assert.equal((await mobileInbox(manager, "A")).items.find((i) => i.id === advance.id)!.action, "verify", "before OPS verification a manager can only verify, not approve");
    advance = await transitionRecord(supervisor, { companyId: "A", id: advance.id, version: advance.version, action: "verify" });
    const forManager = (await mobileInbox(manager, "A")).items.find((i) => i.id === advance.id)!;
    assert.deepEqual([forManager.action, forManager.actionLabel, forManager.lines[0].description], ["approve", "Setujui", "Chemical"]);
    assert.equal((await mobileInbox(supervisor, "A")).items.some((i) => i.id === advance.id), false, "the verifier may not approve");
    assert.equal((await mobileInbox(branch2, "A")).items.some((i) => i.id === advance.id), false, "other branches stay out of scope");
    assert.equal((await mobileHome(manager, "A")).inbox, (await mobileInbox(manager, "A")).total);
  });

  await t.test("lookup finds products by barcode or lot (FEFO), assets by barcode, within the branch scope", async () => {
    const byBarcode = await mobileLookup(staff, "A", " 8991234567890 ");
    assert.deepEqual([byBarcode.kind, byBarcode.product!.code, byBarcode.lots.map((l) => l.lotCode), byBarcode.onHand], ["PRODUCT", "CHEM-1", ["LOT-SOON", "LOT-LATE"], 7.5], "only branch A-1 lots, earliest expiry first");
    const all = await mobileLookup(manager, "A", "CHEM-1");
    assert.deepEqual(all.lots.map((l) => l.lotCode), ["LOT-SOON", "LOT-LATE", "LOT-OTHER"], "lots without expiry come last");
    const byLot = await mobileLookup(staff, "A", "LOT-LATE");
    assert.deepEqual([byLot.kind, byLot.product!.id], ["LOT", product.id]);
    assert.equal((await mobileLookup(staff, "A", "LOT-OTHER")).found, false, "a lot in another branch is not visible");
    const byAsset = await mobileLookup(staff, "A", "AST-0001");
    assert.deepEqual([byAsset.kind, byAsset.asset!.id, byAsset.asset!.custodian], ["ASSET", asset.id, "Budi"]);
    assert.equal((await mobileLookup(staff, "A", "TIDAK-ADA")).found, false);
    await assert.rejects(mobileLookup(staff, "A", "   "), /tidak valid/);
  });
});
