/**
 * Pencocokan tiga arah (3-way matching) pembelian: PO (ORDER) ↔ penerimaan barang (RECEIPT) ↔
 * tagihan pemasok (BILL).
 * - Dipesan: baris PO. Diterima: penerimaan berstatus POSTED yang menautkan nomor PO, ditambah
 *   kuantitas diterima yang tercatat di Odoo untuk PO hasil impor. Ditagih: tagihan yang diajukan,
 *   disetujui atau diposting dengan nomor PO yang sama, ditambah kuantitas tertagih Odoo.
 * - Pengecualian (tagihan melebihi penerimaan/PO, harga di atas PO, penerimaan melebihi PO, barang
 *   di luar PO, tagihan persediaan tanpa PO) hanya dapat disetujui dengan alasan; persetujuan
 *   dicatat di dokumen dan diperiksa ulang saat posting.
 * Penerimaan barang tidak membentuk jurnal maupun mutasi stok: stok dan hutang tetap terbentuk saat
 * tagihan diposting, sehingga tidak ada pencatatan ganda.
 */
import type { Role } from "@prisma/client";
import { db } from "./db";
import { authorizeCompany, allowedBranches, assignedRole, AccessError, type Actor } from "./auth";
import { atomic, object, str, json, type Tx } from "./operations/shared";

export type ThreeWayPolicy = { qtyTolerancePercent: number; priceTolerancePercent: number; requireOrderForStock: boolean };
export const defaultThreeWayPolicy: ThreeWayPolicy = { qtyTolerancePercent: 0, priceTolerancePercent: 0, requireOrderForStock: false };
const clampPct = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n * 100) / 100, 20) : 0;
};
export function threeWayPolicy(settings: unknown): ThreeWayPolicy {
  const p = object(object(settings).threeWay);
  return {
    qtyTolerancePercent: clampPct(p.qtyTolerancePercent),
    priceTolerancePercent: clampPct(p.priceTolerancePercent),
    requireOrderForStock: p.requireOrderForStock === true,
  };
}

export type ExceptionCode = "TAGIHAN_MELEBIHI_PENERIMAAN" | "TAGIHAN_MELEBIHI_PO" | "SELISIH_HARGA" | "PENERIMAAN_MELEBIHI_PO" | "BARANG_DI_LUAR_PO" | "TAGIHAN_TANPA_PO";
export type MatchException = { code: ExceptionCode; key: string; message: string };
export type LineStatus = "COCOK" | "MENUNGGU_PENERIMAAN" | "MENUNGGU_TAGIHAN" | "PENGECUALIAN";
export type OrderStatus = "COCOK" | "MENUNGGU_PENERIMAAN" | "MENUNGGU_TAGIHAN" | "PENGECUALIAN" | "PENGECUALIAN_DISETUJUI" | "PO_BELUM_DISETUJUI";
export type DocLine = { productId: string | null; description: string; quantity: string | number; unitPrice: string | number; data?: unknown };
export type MatchLine = {
  key: string; productId: string | null; description: string;
  ordered: number; received: number; billed: number; orderPrice: number; billPrice: number | null;
  receivedFromOdoo: number; billedFromOdoo: number; status: LineStatus;
};

/** Quantities in thousandths and prices in cents keep the comparison exact. */
const milli = (v: unknown) => Math.round(Number(v || 0) * 1000);
const cent = (v: unknown) => Math.round(Number(v || 0) * 100);
const fmtQty = (m: number) => (m / 1000).toLocaleString("id-ID", { maximumFractionDigits: 3 });
const fmtRp = (c: number) => `Rp${(c / 100).toLocaleString("id-ID", { maximumFractionDigits: 2 })}`;
export const lineKey = (l: { productId?: string | null; description: string }) =>
  l.productId || `uraian:${l.description.trim().toLowerCase().replace(/\s+/g, " ")}`;
const exceeds = (value: number, base: number, pct: number) => value > base + Math.round((base * pct) / 100);

type Agg = { productId: string | null; description: string; qty: number; value: number; odooReceived: number; odooBilled: number };
function aggregate(lines: DocLine[], withOdoo = false) {
  const out = new Map<string, Agg>();
  for (const l of lines) {
    const key = lineKey({ productId: l.productId, description: l.description });
    const a = out.get(key) ?? { productId: l.productId ?? null, description: l.description, qty: 0, value: 0, odooReceived: 0, odooBilled: 0 };
    const q = milli(l.quantity);
    a.qty += q;
    a.value += Math.round((q * cent(l.unitPrice)) / 1000);
    if (withOdoo) {
      const d = object(l.data);
      a.odooReceived += milli(d.qtyReceived);
      a.odooBilled += milli(d.qtyInvoiced);
    }
    out.set(key, a);
  }
  return out;
}

/**
 * Pure matching of one PO against its receipts and bills. `pendingBill` is the bill being approved or
 * posted (counted even while it is still SUBMITTED/APPROVED). Exceptions concern only the keys the
 * pending bill/receipt touches when one is given, otherwise every line of the PO.
 */
export function matchOrder(
  input: { number: string; lines: DocLine[]; odoo?: boolean; receipts: DocLine[][]; bills: DocLine[][]; pendingBill?: DocLine[]; pendingReceipt?: DocLine[] },
  policy: ThreeWayPolicy = defaultThreeWayPolicy,
) {
  const ordered = aggregate(input.lines, Boolean(input.odoo));
  const received = aggregate([...input.receipts.flat(), ...(input.pendingReceipt ?? [])]);
  const billed = aggregate([...input.bills.flat(), ...(input.pendingBill ?? [])]);
  const touched = new Set([...(input.pendingBill ?? []), ...(input.pendingReceipt ?? [])].map((l) => lineKey(l)));
  const exceptions: MatchException[] = [];
  const keys = new Set([...ordered.keys(), ...received.keys(), ...billed.keys()]);
  const lines: MatchLine[] = [];
  for (const key of keys) {
    const o = ordered.get(key), r = received.get(key), b = billed.get(key);
    const description = o?.description ?? b?.description ?? r?.description ?? key;
    const ord = o?.qty ?? 0;
    const rec = (r?.qty ?? 0) + (o?.odooReceived ?? 0);
    const bil = (b?.qty ?? 0) + (o?.odooBilled ?? 0);
    const orderPrice = o && o.qty ? Math.round((o.value * 1000) / o.qty) : 0;
    const billPrice = b && b.qty ? Math.round((b.value * 1000) / b.qty) : null;
    const found: [ExceptionCode, string][] = [];
    if (!o) found.push(["BARANG_DI_LUAR_PO", `tidak ada di PO ${input.number}`]);
    else {
      if (exceeds(rec, ord, policy.qtyTolerancePercent)) found.push(["PENERIMAAN_MELEBIHI_PO", `diterima ${fmtQty(rec)} melebihi dipesan ${fmtQty(ord)}`]);
      if (exceeds(bil, ord, policy.qtyTolerancePercent)) found.push(["TAGIHAN_MELEBIHI_PO", `ditagih ${fmtQty(bil)} melebihi dipesan ${fmtQty(ord)}`]);
      if (exceeds(bil, rec, policy.qtyTolerancePercent)) found.push(["TAGIHAN_MELEBIHI_PENERIMAAN", `ditagih ${fmtQty(bil)} melebihi diterima ${fmtQty(rec)}`]);
      if (billPrice !== null && exceeds(billPrice, orderPrice, policy.priceTolerancePercent))
        found.push(["SELISIH_HARGA", `harga tagihan ${fmtRp(billPrice)} di atas harga PO ${fmtRp(orderPrice)}${policy.priceTolerancePercent ? ` (toleransi ${policy.priceTolerancePercent}%)` : ""}`]);
    }
    // Every line shows its status; only lines touched by the pending document raise its exceptions.
    if (!touched.size || touched.has(key)) for (const [code, message] of found) exceptions.push({ code, key, message: `${description}: ${message}` });
    const lineExceptions = found.length > 0;
    lines.push({
      key, productId: o?.productId ?? b?.productId ?? r?.productId ?? null, description,
      ordered: ord / 1000, received: rec / 1000, billed: bil / 1000, orderPrice: orderPrice / 100, billPrice: billPrice === null ? null : billPrice / 100,
      receivedFromOdoo: (o?.odooReceived ?? 0) / 1000, billedFromOdoo: (o?.odooBilled ?? 0) / 1000,
      status: lineExceptions ? "PENGECUALIAN" : rec < ord ? "MENUNGGU_PENERIMAAN" : bil < rec ? "MENUNGGU_TAGIHAN" : "COCOK",
    });
  }
  lines.sort((a, b) => a.description.localeCompare(b.description, "id"));
  const status: OrderStatus = lines.some((l) => l.status === "PENGECUALIAN") ? "PENGECUALIAN"
    : lines.some((l) => l.status === "MENUNGGU_PENERIMAAN") ? "MENUNGGU_PENERIMAAN"
      : lines.some((l) => l.status === "MENUNGGU_TAGIHAN") ? "MENUNGGU_TAGIHAN" : "COCOK";
  return { lines, exceptions, status };
}

/** Override stamps cover the exact exception codes per line that were approved with a reason. */
export const exceptionId = (e: Pick<MatchException, "code" | "key">) => `${e.code}|${e.key}`;
export function covered(exceptions: MatchException[], override: unknown) {
  const ids = new Set((Array.isArray(object(override).exceptions) ? (object(override).exceptions as unknown[]) : []).map((x) => exceptionId(object(x) as MatchException)));
  return exceptions.every((e) => ids.has(exceptionId(e)));
}

type Rec = { id: string; number: string; status: string; branchId: string | null; date: Date; amount: unknown; title: string; sourceKey: string | null; data: unknown; lines: { productId: string | null; description: string; quantity: unknown; unitPrice: unknown; data: unknown }[] };
const docLines = (r: Pick<Rec, "lines">): DocLine[] => r.lines.map((l) => ({ productId: l.productId, description: l.description, quantity: String(l.quantity), unitPrice: String(l.unitPrice), data: l.data }));
const dt = (r: { data: unknown }) => str(object(r.data).documentType);
const linkedNumber = (r: { data: unknown }) => str(object(r.data).orderNumber).trim();
const COUNTED_BILLS = ["SUBMITTED", "APPROVED", "POSTED"];
const LINKABLE_ORDERS = ["APPROVED", "POSTED"];

async function findOrder(tx: Tx, companyId: string, number: string) {
  const order = await tx.businessRecord.findFirst({ where: { companyId, module: "purchase", number, data: { path: ["documentType"], equals: "ORDER" } }, include: { lines: true } });
  return order;
}
async function linkedDocs(tx: Tx, companyId: string, numbers: string[], excludeId?: string) {
  if (!numbers.length) return [] as Rec[];
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM business_records WHERE "companyId"=${companyId} AND module='purchase' AND data->>'orderNumber' = ANY(${numbers}::text[]) AND data->>'documentType' IN ('RECEIPT','BILL')`;
  const ids = rows.map((r) => r.id).filter((id) => id !== excludeId);
  return ids.length ? ((await tx.businessRecord.findMany({ where: { id: { in: ids } }, include: { lines: true } })) as Rec[]) : [];
}

/**
 * Validates and normalizes the PO link of a receipt or bill being saved: the PO must exist, be approved
 * (or posted) and belong to the same supplier. Receipt lines must be PO items; they are valued at the
 * PO price. Called by saveRecord inside its transaction.
 */
export async function linkPurchaseOrder(tx: Tx, companyId: string, data: Record<string, unknown>, lines: { productId?: string; description: string; quantity: string; unitPrice: string }[]) {
  const type = dt({ data });
  if (!["RECEIPT", "BILL"].includes(type)) {
    delete data.orderNumber;
    return;
  }
  const number = linkedNumber({ data });
  if (!number) {
    if (type === "RECEIPT") throw new Error("Penerimaan barang wajib menautkan nomor PO.");
    delete data.orderNumber;
    return;
  }
  const order = await findOrder(tx, companyId, number);
  if (!order) throw new Error(`PO ${number} tidak ditemukan pada perusahaan ini.`);
  if (!LINKABLE_ORDERS.includes(order.status)) throw new Error(`PO ${number} berstatus ${order.status}; hanya PO yang sudah disetujui dapat ditautkan.`);
  if (str(object(order.data).partnerId) !== str(data.partnerId)) throw new Error(`Pemasok dokumen berbeda dengan pemasok PO ${number}.`);
  data.orderNumber = order.number;
  if (type === "RECEIPT") {
    const prices = aggregate(docLines(order as Rec));
    for (const l of lines) {
      const a = prices.get(lineKey({ productId: l.productId ?? null, description: l.description }));
      if (!a) throw new Error(`Baris "${l.description}" tidak ada di PO ${number}.`);
      l.unitPrice = (Math.round((a.value * 1000) / a.qty) / 100).toFixed(2);
    }
  }
}

/** Exceptions a receipt or bill would create if approved/posted now. */
export async function documentExceptions(tx: Tx, r: { id: string; companyId: string; data: unknown; lines: Rec["lines"] }) {
  const type = dt(r);
  const company = await tx.company.findUniqueOrThrow({ where: { id: r.companyId }, select: { settings: true } });
  const policy = threeWayPolicy(company.settings);
  const number = linkedNumber(r);
  if (!number) {
    if (type !== "BILL" || !policy.requireOrderForStock) return { exceptions: [] as MatchException[], policy, order: null };
    const productIds = r.lines.map((l) => l.productId).filter(Boolean) as string[];
    const stock = productIds.length ? await tx.masterRecord.count({ where: { companyId: r.companyId, id: { in: productIds }, data: { path: ["type"], equals: "STOCK" } } }) : 0;
    return { exceptions: stock ? [{ code: "TAGIHAN_TANPA_PO", key: "-", message: "Tagihan barang persediaan tanpa PO (kebijakan pencocokan 3 arah mewajibkan PO)." } as MatchException] : [], policy, order: null };
  }
  const order = await findOrder(tx, r.companyId, number);
  if (!order) return { exceptions: [{ code: "BARANG_DI_LUAR_PO", key: "-", message: `PO ${number} tidak ditemukan.` } as MatchException], policy, order: null };
  const others = await linkedDocs(tx, r.companyId, [number], r.id);
  const mine = docLines(r);
  const result = matchOrder({
    number, lines: docLines(order as Rec), odoo: str(order.sourceKey).startsWith("odoo:"),
    receipts: others.filter((d) => dt(d) === "RECEIPT" && d.status === "POSTED").map(docLines),
    bills: others.filter((d) => dt(d) === "BILL" && COUNTED_BILLS.includes(d.status)).map(docLines),
    ...(type === "BILL" ? { pendingBill: mine } : { pendingReceipt: mine }),
  }, policy);
  // A receipt only answers for over-receipt; billing exceptions belong to the bill.
  const exceptions = type === "RECEIPT" ? result.exceptions.filter((e) => ["PENERIMAAN_MELEBIHI_PO", "BARANG_DI_LUAR_PO"].includes(e.code)) : result.exceptions.filter((e) => e.code !== "PENERIMAAN_MELEBIHI_PO");
  return { exceptions, policy, order: { id: order.id, number: order.number, status: order.status }, lines: result.lines };
}

const VIEW_ROLES: Role[] = ["ADMIN", "DIRECTOR", "MANAGER", "FINANCE", "SUPERVISOR", "AUDITOR"];
/** Read-only transactions get the same generous timeout as the other report reads (small server under load). */
const READ = { timeout: 30000 } as const;
const statusLabel: Record<OrderStatus, string> = {
  COCOK: "Cocok", MENUNGGU_PENERIMAAN: "Menunggu penerimaan", MENUNGGU_TAGIHAN: "Menunggu tagihan",
  PENGECUALIAN: "Pengecualian perlu persetujuan", PENGECUALIAN_DISETUJUI: "Pengecualian disetujui", PO_BELUM_DISETUJUI: "PO belum disetujui",
};

/** Approved purchase orders a receipt or bill can link (for the PO picker in the document form). */
async function linkableOrders(companyId: string, branches: string[]) {
  const orders = await db.businessRecord.findMany({
    where: { companyId, module: "purchase", status: { in: LINKABLE_ORDERS as ("APPROVED" | "POSTED")[] }, data: { path: ["documentType"], equals: "ORDER" }, ...(branches.length ? { branchId: { in: branches } } : {}) },
    select: { number: true, title: true, date: true, data: true }, orderBy: { date: "desc" }, take: 300,
  });
  return orders.map((o) => ({ number: o.number, title: o.title, date: o.date.toISOString().slice(0, 10), partnerId: str(object(o.data).partnerId), warehouseId: str(object(o.data).warehouseId) }));
}

/** Remaining PO lines to receive or bill, used to prefill a receipt or bill. */
async function remainingLines(companyId: string, number: string, branches: string[]) {
  return db.$transaction(async (tx) => {
    const order = await findOrder(tx, companyId, number);
    if (!order || !LINKABLE_ORDERS.includes(order.status)) throw new Error(`PO ${number} tidak ditemukan atau belum disetujui.`);
    if (branches.length && (!order.branchId || !branches.includes(order.branchId))) throw new AccessError("PO di luar cakupan cabang Anda.");
    const docs = await linkedDocs(tx, companyId, [number]);
    const company = await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { settings: true } });
    const result = matchOrder({
      number, lines: docLines(order as Rec), odoo: str(order.sourceKey).startsWith("odoo:"),
      receipts: docs.filter((d) => dt(d) === "RECEIPT" && d.status === "POSTED").map(docLines),
      bills: docs.filter((d) => dt(d) === "BILL" && COUNTED_BILLS.includes(d.status)).map(docLines),
    }, threeWayPolicy(company.settings));
    return {
      order: { number: order.number, partnerId: str(object(order.data).partnerId), warehouseId: str(object(order.data).warehouseId), branchId: order.branchId },
      lines: result.lines.filter((l) => l.ordered > 0).map((l) => ({
        productId: l.productId, description: l.description, unitPrice: l.orderPrice.toFixed(2),
        toReceive: Math.max(0, Math.round((l.ordered - l.received) * 1000) / 1000), toBill: Math.max(0, Math.round((l.received - l.billed) * 1000) / 1000),
      })),
    };
  }, READ);
}

function viewScope(actor: Actor, companyId: string) {
  authorizeCompany(actor, companyId, VIEW_ROLES);
  return allowedBranches(actor, companyId);
}
/** PO numbers a receipt or bill may link, for the document form. */
export async function threeWayLinkable(actor: Actor, companyId: string) {
  return { orders: await linkableOrders(companyId, viewScope(actor, companyId)) };
}
/** Remaining PO lines to receive or bill. */
export async function threeWayOrderLines(actor: Actor, companyId: string, number: string) {
  return remainingLines(companyId, number, viewScope(actor, companyId));
}
/** Exceptions a receipt or bill would raise if approved now (preview before approval). */
export async function threeWayRecord(actor: Actor, companyId: string, id: string) {
  viewScope(actor, companyId);
  const r = await db.businessRecord.findFirstOrThrow({ where: { id, companyId, module: "purchase" }, include: { lines: true } });
  authorizeCompany(actor, companyId, VIEW_ROLES, r.branchId);
  return db.$transaction((tx) => documentExceptions(tx, r), READ);
}

/** Matching register of purchase orders for the Purchase module (scoped by company and branch). */
export async function threeWayView(actor: Actor, companyId: string, options: { status?: string; q?: string; page?: number } = {}) {
  const branches = viewScope(actor, companyId);
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId }, select: { settings: true } });
  const policy = threeWayPolicy(company.settings);
  const orders = (await db.businessRecord.findMany({
    where: { companyId, module: "purchase", status: { notIn: ["CANCELLED", "REJECTED"] }, data: { path: ["documentType"], equals: "ORDER" }, ...(branches.length ? { branchId: { in: branches } } : {}) },
    include: { lines: true }, orderBy: [{ date: "desc" }, { number: "desc" }],
  })) as Rec[];
  const docs = await db.$transaction((tx) => linkedDocs(tx, companyId, orders.map((o) => o.number)), READ);
  const partners = new Map((await db.masterRecord.findMany({ where: { companyId, kind: "PARTNER", id: { in: orders.map((o) => str(object(o.data).partnerId)).filter(Boolean) } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));
  const rows = orders.map((o) => {
    const mine = docs.filter((d) => linkedNumber(d) === o.number);
    const bills = mine.filter((d) => dt(d) === "BILL" && COUNTED_BILLS.includes(d.status));
    const result = matchOrder({
      number: o.number, lines: docLines(o), odoo: str(o.sourceKey).startsWith("odoo:"),
      receipts: mine.filter((d) => dt(d) === "RECEIPT" && d.status === "POSTED").map(docLines), bills: bills.map(docLines),
    }, policy);
    const overrides = bills.map((b) => object(object(b.data).matchOverride)).filter((x) => x.by);
    let status: OrderStatus = ["DRAFT", "SUBMITTED"].includes(o.status) ? "PO_BELUM_DISETUJUI" : result.status;
    if (status === "PENGECUALIAN" && overrides.length && covered(result.exceptions, { exceptions: overrides.flatMap((x) => (Array.isArray(x.exceptions) ? x.exceptions : [])) })) status = "PENGECUALIAN_DISETUJUI";
    return {
      id: o.id, number: o.number, title: o.title, date: o.date.toISOString().slice(0, 10), status, statusLabel: statusLabel[status], poStatus: o.status,
      supplier: partners.get(str(object(o.data).partnerId)) ?? "—", amount: String(o.amount), source: str(o.sourceKey).startsWith("odoo:") ? "ODOO" : "ERP",
      lines: result.lines, exceptions: result.exceptions,
      overrides: overrides.map((x) => ({ name: str(x.name), reason: str(x.reason), at: str(x.at) })),
      documents: mine.map((d) => ({ id: d.id, number: d.number, type: dt(d), status: d.status, amount: String(d.amount), date: d.date.toISOString().slice(0, 10) })),
    };
  });
  const q = (options.q ?? "").trim().toLowerCase();
  const filtered = rows.filter((r) => (!options.status || r.status === options.status) && (!q || `${r.number} ${r.title} ${r.supplier}`.toLowerCase().includes(q)));
  const summary = Object.fromEntries((Object.keys(statusLabel) as OrderStatus[]).map((s) => [s, rows.filter((r) => r.status === s).length]));
  const page = Math.max(0, options.page ?? 0);
  return {
    companyId, policy, summary, statusLabel, total: filtered.length, page,
    orders: filtered.slice(page * 25, page * 25 + 25),
    canPolicy: actor.superuser || (["ADMIN", "FINANCE"].includes(assignedRole(actor, companyId)) && !branches.length),
    note: "Diterima = penerimaan barang berstatus POSTED (ditambah kuantitas diterima Odoo untuk PO hasil impor). Ditagih = tagihan diajukan/disetujui/diposting (ditambah kuantitas tertagih Odoo). Penerimaan tidak membentuk jurnal atau stok; keduanya terbentuk saat tagihan diposting.",
  };
}

export async function saveThreeWayPolicy(actor: Actor, input: unknown) {
  const d = object(input), companyId = str(d.companyId);
  authorizeCompany(actor, companyId, ["ADMIN", "FINANCE"]);
  if (allowedBranches(actor, companyId).length) throw new AccessError("Kebijakan pencocokan 3 arah memerlukan akses seluruh perusahaan.");
  const qty = Number(d.qtyTolerancePercent), price = Number(d.priceTolerancePercent);
  for (const [v, label] of [[qty, "Toleransi kuantitas"], [price, "Toleransi harga"]] as const)
    if (!Number.isFinite(v) || v < 0 || v > 20) throw new Error(`${label} harus 0–20%.`);
  const policy: ThreeWayPolicy = { qtyTolerancePercent: Math.round(qty * 100) / 100, priceTolerancePercent: Math.round(price * 100) / 100, requireOrderForStock: d.requireOrderForStock === true };
  return atomic(companyId, async (tx) => {
    const c = await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { settings: true } });
    await tx.company.update({ where: { id: companyId }, data: { settings: json({ ...object(c.settings), threeWay: policy }) } });
    await tx.auditEvent.create({ data: { companyId, actorId: actor.id, action: "THREE_WAY_POLICY_SAVED", entityId: companyId, details: json({ policy, previous: threeWayPolicy(c.settings) }) } });
    return policy;
  });
}
