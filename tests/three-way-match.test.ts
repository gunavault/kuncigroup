import "dotenv/config";
import { test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { matchOrder, covered, threeWayPolicy, lineKey } from "../src/lib/three-way-match";

const line = (productId: string | null, quantity: string, unitPrice: string, data: Record<string, unknown> = {}) => ({ productId, description: productId ?? "Jasa", quantity, unitPrice, data });

test("3-way matching: ordered, received and billed quantities and prices per line", () => {
  const po = [line("P1", "10", "100"), line("P2", "5", "50")];
  const full = matchOrder({ number: "PO-1", lines: po, receipts: [[line("P1", "10", "100"), line("P2", "5", "50")]], bills: [[line("P1", "10", "100"), line("P2", "5", "50")]] });
  assert.equal(full.status, "COCOK");
  assert.deepEqual(full.exceptions, []);

  const partial = matchOrder({ number: "PO-1", lines: po, receipts: [[line("P1", "4", "100")]], bills: [] });
  assert.equal(partial.status, "MENUNGGU_PENERIMAAN");
  assert.deepEqual(partial.lines.map((l) => [l.key, l.status]), [["P1", "MENUNGGU_PENERIMAAN"], ["P2", "MENUNGGU_PENERIMAAN"]]);

  const unbilled = matchOrder({ number: "PO-1", lines: po, receipts: [[line("P1", "10", "100"), line("P2", "5", "50")]], bills: [[line("P1", "10", "100")]] });
  assert.equal(unbilled.status, "MENUNGGU_TAGIHAN");

  const over = matchOrder({ number: "PO-1", lines: po, receipts: [[line("P1", "6", "100")]], bills: [], pendingBill: [line("P1", "10", "100")] });
  assert.deepEqual(over.exceptions.map((e) => e.code), ["TAGIHAN_MELEBIHI_PENERIMAAN"]);
  assert.match(over.exceptions[0].message, /ditagih 10 melebihi diterima 6/);
  assert.equal(over.status, "PENGECUALIAN");
  // P2 is not touched by the pending bill: it shows its status but raises no exception for this bill.
  assert.equal(over.lines.find((l) => l.key === "P2")!.status, "MENUNGGU_PENERIMAAN");

  const price = matchOrder({ number: "PO-1", lines: po, receipts: [[line("P1", "10", "100")]], bills: [], pendingBill: [line("P1", "10", "105")] });
  assert.deepEqual(price.exceptions.map((e) => e.code), ["SELISIH_HARGA"]);
  assert.match(price.exceptions[0].message, /Rp105 di atas harga PO Rp100/);
  const tolerated = matchOrder({ number: "PO-1", lines: po, receipts: [[line("P1", "10", "100")]], bills: [], pendingBill: [line("P1", "10", "105")] }, { qtyTolerancePercent: 0, priceTolerancePercent: 5, requireOrderForStock: false });
  assert.deepEqual(tolerated.exceptions, [], "5% price tolerance accepts Rp105 against Rp100");
  const cheaper = matchOrder({ number: "PO-1", lines: po, receipts: [[line("P1", "10", "100")]], bills: [], pendingBill: [line("P1", "10", "95")] });
  assert.deepEqual(cheaper.exceptions, [], "a lower bill price is not an exception");

  const qtyTol = { qtyTolerancePercent: 2, priceTolerancePercent: 0, requireOrderForStock: false };
  assert.deepEqual(matchOrder({ number: "PO-1", lines: [line("P1", "10", "100")], receipts: [[line("P1", "10.2", "100")]], bills: [] }, qtyTol).exceptions, []);
  assert.deepEqual(matchOrder({ number: "PO-1", lines: [line("P1", "10", "100")], receipts: [[line("P1", "10.3", "100")]], bills: [] }, qtyTol).exceptions.map((e) => e.code), ["PENERIMAAN_MELEBIHI_PO"]);

  const outside = matchOrder({ number: "PO-1", lines: po, receipts: [], bills: [], pendingBill: [line("P9", "1", "10")] });
  assert.deepEqual(outside.exceptions.map((e) => e.code), ["BARANG_DI_LUAR_PO"]);
  assert.equal(lineKey({ productId: null, description: "  Jasa  Kebersihan " }), "uraian:jasa kebersihan");
});

test("3-way matching uses Odoo received/invoiced quantities on imported orders", () => {
  const odoo = matchOrder({ number: "ODOO-KBA/P00001", odoo: true, lines: [line("P1", "8", "100", { qtyReceived: 8, qtyInvoiced: 8 }), line("P2", "4", "50", { qtyReceived: 2, qtyInvoiced: 3 })], receipts: [], bills: [] });
  assert.deepEqual(odoo.lines.map((l) => [l.key, l.received, l.billed, l.status]), [["P1", 8, 8, "COCOK"], ["P2", 2, 3, "PENGECUALIAN"]]);
  assert.deepEqual(odoo.exceptions.map((e) => e.code), ["TAGIHAN_MELEBIHI_PENERIMAAN"]);
  assert.equal(odoo.lines[0].receivedFromOdoo, 8);
});

test("overrides cover exactly the approved exception codes per line; policy is clamped", () => {
  const e = [{ code: "SELISIH_HARGA" as const, key: "P1", message: "x" }];
  assert.ok(covered(e, { exceptions: [{ code: "SELISIH_HARGA", key: "P1" }] }));
  assert.ok(!covered(e, { exceptions: [{ code: "TAGIHAN_MELEBIHI_PO", key: "P1" }] }));
  assert.ok(!covered(e, undefined));
  assert.ok(covered([], undefined));
  assert.deepEqual(threeWayPolicy({ threeWay: { qtyTolerancePercent: 50, priceTolerancePercent: -1, requireOrderForStock: "yes" } }), { qtyTolerancePercent: 20, priceTolerancePercent: 0, requireOrderForStock: false });
});

const schema = `ops_${randomUUID().replaceAll("-", "")}`, url = new URL(process.env.DATABASE_URL!);
url.searchParams.set("schema", schema);
process.env.DATABASE_URL = url.toString();
const client = new pg.Client({ connectionString: url.toString() });
await client.connect();
await client.query(`CREATE SCHEMA "${schema}"`);
await client.query(`SET search_path TO "${schema}"`);
for (const d of readdirSync("prisma/migrations").filter((d) => /^\d/.test(d)))
  await client.query(readFileSync(`prisma/migrations/${d}/migration.sql`, "utf8").replace(/^﻿/, ""));
const { db } = await import("../src/lib/db");
const { saveMaster, saveRecord, transitionRecord } = await import("../src/lib/operations/engine");
const { threeWayView, threeWayRecord, threeWayOrderLines, threeWayLinkable, saveThreeWayPolicy } = await import("../src/lib/three-way-match");
type Actor = import("../src/lib/auth").Actor;
const admin: Actor = { id: "owner", name: "Owner", email: "owner@example.test", superuser: true, grants: [], mustChangePassword: false };
const actor = (id: string, role: import("@prisma/client").Role): Actor => ({ id, name: id, email: `${id}@example.test`, superuser: false, grants: [{ companyId: "A", role, branchIds: [] }], mustChangePassword: false });
const manager = actor("manager", "MANAGER"), finance = actor("finance", "FINANCE"), supervisor = actor("supervisor", "SUPERVISOR"), staff = actor("staff", "STAFF");

await test("3-way matching in the purchase workflow (PO → receipt → bill) with exception approval", async (t) => {
  t.after(async () => {
    await db.$disconnect();
    await client.query(`DROP SCHEMA "${schema}" CASCADE`);
    await client.end();
  });
  const map: Record<string, string> = {};
  let n = 0;
  for (const key of ["cash", "bank", "receivable", "payable", "revenue", "inventory", "advance", "expense", "cogs", "taxInput", "taxOutput", "withholding", "withheldPayable", "clearing", "capitalId", "summaryId"]) {
    const category = ["cash", "bank", "receivable", "inventory", "advance", "taxInput", "withholding"].includes(key) ? "ASET" : ["expense", "cogs"].includes(key) ? "BEBAN" : key === "revenue" ? "PENDAPATAN" : ["capitalId", "summaryId"].includes(key) ? "EKUITAS" : "KEWAJIBAN";
    map[key] = key;
    await db.account.create({ data: { id: key, code: String(1000 + n++), name: key, category, normalBalance: category === "ASET" || category === "BEBAN" ? "DEBIT" : "KREDIT", isCash: ["cash", "bank"].includes(key), role: key === "capitalId" ? "CAPITAL" : key === "summaryId" ? "INCOME_SUMMARY" : null } });
  }
  await db.company.create({ data: { id: "A", code: "A", name: "Company A", settings: { accounting: map } } });
  await db.branch.create({ data: { id: "A-1", companyId: "A", code: "A-1", name: "A-1", latitude: -6.2, longitude: 106.8, radius: 200 } });
  const master = (kind: string, code: string, data: Record<string, unknown>) => saveMaster(admin, { companyId: "A", branchId: "A-1", kind, code, name: code, data });
  const vendor = await master("PARTNER", "VEN1", { type: "VENDOR" }), vendor2 = await master("PARTNER", "VEN2", { type: "VENDOR" });
  const warehouse = await master("WAREHOUSE", "WH1", { type: "CENTRAL" });
  const chem = await master("PRODUCT", "CHEM", { type: "STOCK", uom: "L", cost: "100" }), soap = await master("PRODUCT", "SOAP", { type: "STOCK", uom: "PCS", cost: "200" });
  const date = "2026-11-20";
  const doc = (documentType: string, lines: ReturnType<typeof line>[], extra: Record<string, unknown> = {}, partner = vendor.id) =>
    saveRecord(admin, { companyId: "A", branchId: "A-1", module: "purchase", title: `Uji ${documentType}`, date, data: { documentType, partnerId: partner, dueDate: date, warehouseId: warehouse.id, ...extra }, lines: lines.map((l) => ({ ...l, productId: l.productId ?? undefined, description: l.description })) });
  const step = (who: Actor, r: { id: string; version: number }, action: string, reason?: string) => transitionRecord(who, { companyId: "A", id: r.id, version: r.version, action, reason });

  let po = await doc("ORDER", [line(chem.id, "10", "100"), line(soap.id, "4", "200")], { orderNumber: "IGNORED" });
  assert.equal((po.data as Record<string, unknown>).orderNumber, undefined, "an order never carries a PO link");
  po = await step(admin, po, "submit");
  await assert.rejects(doc("RECEIPT", [line(chem.id, "1", "100")], { orderNumber: po.number }), /hanya PO yang sudah disetujui/);
  po = await step(manager, po, "approve");

  await t.test("receipts must link an approved PO of the same supplier and only PO items", async () => {
    await assert.rejects(doc("RECEIPT", [line(chem.id, "1", "100")]), /wajib menautkan nomor PO/);
    await assert.rejects(doc("RECEIPT", [line(chem.id, "1", "100")], { orderNumber: "PO-TIDAK-ADA" }), /tidak ditemukan/);
    await assert.rejects(doc("RECEIPT", [line(chem.id, "1", "100")], { orderNumber: po.number }, vendor2.id), /Pemasok dokumen berbeda/);
    const other = await master("PRODUCT", "OTHER", { type: "STOCK", uom: "PCS" });
    await assert.rejects(doc("RECEIPT", [line(other.id, "1", "100")], { orderNumber: po.number }), /tidak ada di PO/);
  });

  let receipt: Awaited<ReturnType<typeof doc>>;
  await t.test("a receipt is valued at the PO price, posts without journal or stock and needs no Finance", async () => {
    receipt = await doc("RECEIPT", [line(chem.id, "6", "1")], { orderNumber: po.number });
    assert.equal(String(receipt.lines[0].unitPrice), "100", "the PO price replaces the typed price");
    receipt = await step(admin, receipt, "submit");
    receipt = await step(manager, receipt, "approve");
    receipt = await step(supervisor, receipt, "post");
    assert.equal(receipt.status, "POSTED");
    assert.equal(await db.journalEntry.count({ where: { companyId: "A" } }), 0);
    assert.equal(await db.stockMovement.count({ where: { recordId: receipt.id } }), 0);
  });

  await t.test("the document form lists approved POs and the remaining lines to receive or bill", async () => {
    const linkable = await threeWayLinkable(manager, "A");
    assert.ok(linkable.orders.some((o) => o.number === po.number && o.partnerId === vendor.id));
    const rest = await threeWayOrderLines(manager, "A", po.number);
    assert.deepEqual(rest.lines.map((l) => [l.productId === chem.id ? "CHEM" : "SOAP", l.toReceive, l.toBill]).sort(), [["CHEM", 4, 6], ["SOAP", 4, 0]]);
    assert.equal(rest.lines.find((l) => l.productId === chem.id)!.unitPrice, "100.00");
    await assert.rejects(threeWayOrderLines(manager, "A", "PO-TIDAK-ADA"), /tidak ditemukan/);
    await assert.rejects(threeWayLinkable(staff, "A"), /Tidak diizinkan|akses|izin/i);
  });

  let bill: Awaited<ReturnType<typeof doc>>;
  await t.test("billing more than received needs an approved exception with a reason, then posts", async () => {
    bill = await doc("BILL", [line(chem.id, "10", "100")], { orderNumber: po.number, matchOverride: { by: "forged", exceptions: [{ code: "TAGIHAN_MELEBIHI_PENERIMAAN", key: chem.id }] } });
    assert.equal((bill.data as Record<string, unknown>).matchOverride, undefined, "workflow stamps from the client are stripped");
    bill = await step(admin, bill, "submit");
    const preview = await threeWayRecord(manager, "A", bill.id);
    assert.deepEqual(preview.exceptions.map((e) => e.code), ["TAGIHAN_MELEBIHI_PENERIMAAN"]);
    await assert.rejects(step(manager, bill, "approve"), /ditagih 10 melebihi diterima 6.*alasan minimal 10 karakter/);
    await assert.rejects(step(manager, bill, "approve", "ok"), /alasan minimal 10 karakter/);
    bill = await step(manager, bill, "approve", "Sisa 4 liter sudah diterima gudang, BAPB menyusul");
    const stamp = (bill.data as Record<string, any>).matchOverride;
    assert.equal(stamp.by, "manager");
    assert.deepEqual(stamp.exceptions.map((e: { code: string }) => e.code), ["TAGIHAN_MELEBIHI_PENERIMAAN"]);
    bill = await step(finance, bill, "post");
    assert.equal(bill.status, "POSTED");
    assert.equal(await db.stockMovement.count({ where: { recordId: bill.id } }), 1, "stock is received once, by the bill");
    const audit = await db.auditEvent.findFirstOrThrow({ where: { entityId: bill.id, action: "DOCUMENT_APPROVED" } });
    assert.match(JSON.stringify(audit.details), /Sisa 4 liter/);
  });

  await t.test("the register shows the approved exception until the rest is received, then the PO matches", async () => {
    let view = await threeWayView(finance, "A", {});
    let row = view.orders.find((o) => o.number === po.number)!;
    assert.equal(row.status, "PENGECUALIAN_DISETUJUI");
    assert.equal(row.overrides[0].name, "manager");
    let rest = await doc("RECEIPT", [line(chem.id, "4", "100"), line(soap.id, "4", "200")], { orderNumber: po.number });
    rest = await step(admin, rest, "submit");
    rest = await step(manager, rest, "approve");
    await step(supervisor, rest, "post");
    view = await threeWayView(finance, "A", {});
    row = view.orders.find((o) => o.number === po.number)!;
    assert.equal(row.status, "MENUNGGU_TAGIHAN", "soap is received but not yet billed");
    const label = (id: string | null) => (id === chem.id ? "CHEM" : id === soap.id ? "SOAP" : "?");
    assert.deepEqual(row.lines.map((l) => [label(l.productId), l.ordered, l.received, l.billed]).sort(), [["CHEM", 10, 10, 10], ["SOAP", 4, 4, 0]]);
    assert.equal(view.summary.MENUNGGU_TAGIHAN, 1);
    await assert.rejects(threeWayView(staff, "A", {}), /Tidak diizinkan|akses|izin/i);
  });

  await t.test("price above the PO needs approval unless within the Finance tolerance", async () => {
    let po2 = await doc("ORDER", [line(chem.id, "5", "200")]);
    po2 = await step(admin, po2, "submit");
    po2 = await step(manager, po2, "approve");
    let rec = await doc("RECEIPT", [line(chem.id, "5", "200")], { orderNumber: po2.number });
    rec = await step(admin, rec, "submit");
    rec = await step(manager, rec, "approve");
    await step(supervisor, rec, "post");
    let b = await doc("BILL", [line(chem.id, "5", "210")], { orderNumber: po2.number });
    b = await step(admin, b, "submit");
    await assert.rejects(step(manager, b, "approve"), /harga tagihan Rp210 di atas harga PO Rp200/);
    await assert.rejects(saveThreeWayPolicy(manager, { companyId: "A", qtyTolerancePercent: 0, priceTolerancePercent: 5 }), /Tidak diizinkan|izin|akses/i);
    await assert.rejects(saveThreeWayPolicy(finance, { companyId: "A", qtyTolerancePercent: 0, priceTolerancePercent: 25 }), /0–20%/);
    await saveThreeWayPolicy(finance, { companyId: "A", qtyTolerancePercent: 0, priceTolerancePercent: 5 });
    b = await step(manager, b, "approve");
    assert.equal((b.data as Record<string, unknown>).matchOverride, undefined, "no exception, no stamp");
    assert.equal(await db.auditEvent.count({ where: { action: "THREE_WAY_POLICY_SAVED" } }), 1);
  });

  await t.test("posting re-checks the match: a later bill that over-bills blocks an unstamped approval", async () => {
    await saveThreeWayPolicy(finance, { companyId: "A", qtyTolerancePercent: 0, priceTolerancePercent: 0 });
    let po3 = await doc("ORDER", [line(soap.id, "2", "200")]);
    po3 = await step(admin, po3, "submit");
    po3 = await step(manager, po3, "approve");
    let rec = await doc("RECEIPT", [line(soap.id, "2", "200")], { orderNumber: po3.number });
    rec = await step(admin, rec, "submit");
    rec = await step(manager, rec, "approve");
    await step(supervisor, rec, "post");
    let first = await doc("BILL", [line(soap.id, "2", "200")], { orderNumber: po3.number });
    first = await step(admin, first, "submit");
    first = await step(manager, first, "approve");
    let second = await doc("BILL", [line(soap.id, "2", "200")], { orderNumber: po3.number });
    second = await step(admin, second, "submit");
    await step(manager, second, "approve", "Tagihan kedua untuk pengiriman ulang barang pengganti");
    await assert.rejects(step(finance, first, "post"), /berubah sejak persetujuan/);
  });

  await t.test("Finance can require a PO for stock bills", async () => {
    await saveThreeWayPolicy(finance, { companyId: "A", qtyTolerancePercent: 0, priceTolerancePercent: 0, requireOrderForStock: true });
    let b = await doc("BILL", [line(chem.id, "1", "100")]);
    b = await step(admin, b, "submit");
    await assert.rejects(step(manager, b, "approve"), /tanpa PO/);
    b = await step(manager, b, "approve", "Pembelian darurat tanpa PO disetujui direksi");
    assert.equal((b.data as Record<string, any>).matchOverride.exceptions[0].code, "TAGIHAN_TANPA_PO");
  });
});
