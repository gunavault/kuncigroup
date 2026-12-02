// Imports what the ERP does not have yet from the reference Odoo export (data/odoo/export/*.json,
// produced read-only by scripts/odoo-export.mjs). Dry-run by default; --apply writes.
//   npx tsx scripts/import-odoo.ts [--apply]
// Rules:
// - masters that already exist are matched (code, unique normalised name or Odoo code) and only get an
//   Odoo cross-reference plus values that are still empty; nothing typed by users is overwritten;
// - documents arrive as IMPORTED (CANCELLED when cancelled in Odoo) and never post; customer invoices
//   already imported from the Drive register are linked, not duplicated;
// - on-hand stock becomes STOCK_SNAPSHOT source facts (status REVIEW) with the Odoo AVCO unit cost,
//   for the existing review → opening → posting flow;
// - personal data was excluded at export; contact data of individual partners is not copied;
// - re-running updates only rows this importer created and that are still IMPORTED.
import "dotenv/config";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "../src/lib/db";
import { validTaxId } from "../src/lib/operations/approval";
import { normalizeName, paymentTermFromOdoo } from "../src/lib/commercial-terms";

const apply = process.argv.includes("--apply");
const dir = "data/odoo/export";
if (!existsSync(`${dir}/_summary.json`)) throw new Error("Ekspor Odoo belum ada: jalankan scripts/odoo-export.mjs.");
type Row = Record<string, any>;
const load = (m: string): Row[] => (existsSync(`${dir}/${m}.json`) ? JSON.parse(readFileSync(`${dir}/${m}.json`, "utf8")).rows : []);
const exportedAt = JSON.parse(readFileSync(`${dir}/_summary.json`, "utf8")).at.slice(0, 10);
const id2 = (v: unknown) => (Array.isArray(v) ? Number(v[0]) : null);
const nm = (v: unknown) => (Array.isArray(v) ? String(v[1]) : "");
const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const money2 = (v: unknown) => (Math.round((Number(v) || 0) * 100) / 100).toFixed(2);
const qty3 = (v: unknown) => (Math.round((Number(v) || 0) * 1000) / 1000).toFixed(3);
const companyOf = (companies: Row[]) => (v: unknown) => {
  const c = companies.find((x) => x.id === id2(v));
  return !c ? "KBA" : /berkah/i.test(c.name) ? "KBA" : /cipta/i.test(c.name) ? "KCG" : null;
};
const report: Record<string, number | string[]> = {};
const bump = (k: string, n = 1) => (report[k] = ((report[k] as number) ?? 0) + n);
const note = (k: string, v: string) => ((report[k] = [...((report[k] as string[]) ?? []), v]));

const odooCompanies = load("res.company"), co = companyOf(odooCompanies);
const ACTOR = "odoo-import", SOURCE_FILE = "odoo-reference", BATCH = `odoo-${exportedAt}`;
// The Odoo address is not part of the public code: it comes from the environment or the private access file.
const odooUrl = process.env.ODOO_URL || (existsSync("data/odoo/access.json") ? String(JSON.parse(readFileSync("data/odoo/access.json", "utf8")).url ?? "") : "");

await db.$transaction(
  async (tx) => {
    if (apply) {
      for (const companyId of ["KBA", "KCG"]) {
        await tx.dataImportBatch.upsert({ where: { id: `${BATCH}-${companyId}` }, create: { id: `${BATCH}-${companyId}`, companyId, name: `Odoo referensi ${exportedAt}`, status: "IMPORTED", completedAt: new Date() }, update: { completedAt: new Date() } });
        await tx.sourceFile.upsert({ where: { id: `${SOURCE_FILE}-${companyId}` }, create: { id: `${SOURCE_FILE}-${companyId}`, companyId, name: "Odoo referensi (ekspor read-only)", mime: "application/json", path: "Odoo / ekspor read-only", url: odooUrl, status: "IMPORTED", notes: JSON.stringify({ exportedAt }) }, update: { notes: JSON.stringify({ exportedAt }) } });
      }
    }
    const masters = await tx.masterRecord.findMany({ where: { companyId: { in: ["KBA", "KCG"] } } });
    const byKey = new Map(masters.filter((m) => m.sourceKey).map((m) => [m.sourceKey!, m]));
    const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
    /** Creates (or refreshes) an importer-owned master, or enriches a matched existing one without overwriting. */
    const upsertMaster = async (companyId: string, kind: string, sourceKey: string, code: string, name: string, data: Record<string, unknown>, match?: (typeof masters)[number] | null, branchId: string | null = null) => {
      const own = byKey.get(sourceKey);
      if (own) {
        bump(`${kind}:diperbarui`);
        if (apply) await tx.masterRecord.update({ where: { id: own.id }, data: { name, data: { ...obj(own.data), ...data } as Prisma.InputJsonValue } });
        return own.id;
      }
      if (match) {
        const old = obj(match.data), fill = Object.fromEntries(Object.entries(data).filter(([k, v]) => v !== null && v !== "" && (old[k] === undefined || old[k] === null || old[k] === "")));
        bump(`${kind}:dipadankan`);
        if (apply && Object.keys(fill).length) await tx.masterRecord.update({ where: { id: match.id }, data: { data: { ...old, ...fill } as Prisma.InputJsonValue } });
        return match.id;
      }
      let unique = code, n = 2;
      while (masters.some((m) => m.companyId === companyId && m.kind === kind && m.code === unique)) unique = `${code}-${n++}`;
      bump(`${kind}:baru`);
      const created = { id: `odoo-${createHash("sha1").update(sourceKey).digest("hex").slice(0, 24)}`, companyId, kind, code: unique, name, branchId, data: { ...data, source: "ODOO" }, sourceKey, sourceFileId: `${SOURCE_FILE}-${companyId}`, active: true };
      if (apply) await tx.masterRecord.create({ data: { ...created, data: created.data as Prisma.InputJsonValue } });
      masters.push({ ...created, createdAt: new Date(), updatedAt: new Date(), sourceRow: null } as (typeof masters)[number]);
      byKey.set(sourceKey, masters.at(-1)!);
      return created.id;
    };
    const uniqueBy = (companyId: string, kind: string, name: string) => {
      const hits = masters.filter((m) => m.companyId === companyId && m.kind === kind && normalizeName(m.name) === normalizeName(name));
      return hits.length === 1 ? hits[0] : null;
    };

    // Payment terms (both companies) and follow-up levels.
    const termLines = load("account.payment.term.line");
    const termId = new Map<string, string>();
    for (const t of load("account.payment.term"))
      for (const companyId of ["KBA", "KCG"]) {
        const data = { ...paymentTermFromOdoo(t as never, termLines.filter((l) => id2(l.payment_id) === t.id) as never), odooId: t.id };
        termId.set(`${companyId}:${t.id}`, await upsertMaster(companyId, "PAYMENT_TERM", `odoo:account.payment.term:${t.id}:${companyId}`, `TERM-${t.id}`, t.name, data));
      }
    for (const f of load("account_followup.followup.line")) {
      const companyId = co(f.company_id);
      if (!companyId) continue;
      await upsertMaster(companyId, "FOLLOWUP_LEVEL", `odoo:account_followup.followup.line:${f.id}`, `FU-${f.delay}`, f.name, { days: f.delay, action: [f.send_email && "kirim email pengingat", f.send_sms && "kirim SMS", f.join_invoices && "lampirkan invoice", f.manual_action && (f.manual_action_note || "tindakan manual")].filter(Boolean).join("; ") || "Pengingat pembayaran", odooId: f.id });
    }

    // Product categories, products (+ AVCO unit cost from the valuation history) and supplier prices (KBA).
    const catId = new Map<number, string>();
    for (const c of load("product.category")) catId.set(c.id, await upsertMaster("KBA", "PRODUCT_CATEGORY", `odoo:product.category:${c.id}`, `CAT-${c.id}`, c.complete_name || c.name, { parent: nm(c.parent_id), odooId: c.id }, uniqueBy("KBA", "PRODUCT_CATEGORY", c.complete_name || c.name)));
    const variants = load("product.product"), tmplOfVariant = new Map(variants.map((v) => [v.id, id2(v.product_tmpl_id)!]));
    const costOfVariant = new Map<number, { value: number; date: string }>();
    for (const v of load("product.value")) {
      const p = id2(v.product_id);
      if (!p || v.lot_id || v.move_id) continue;
      const cur = costOfVariant.get(p);
      if (!cur || String(v.date) > cur.date) costOfVariant.set(p, { value: Number(v.value), date: String(v.date) });
    }
    const productId = new Map<number, string>();
    for (const t of load("product.template")) {
      const variant = variants.find((v) => id2(v.product_tmpl_id) === t.id);
      const code = String(t.default_code ?? "").trim();
      const match = (code && masters.find((m) => m.companyId === "KBA" && m.kind === "PRODUCT" && normalizeName(m.code) === normalizeName(code))) || uniqueBy("KBA", "PRODUCT", t.name);
      const cost = variant ? costOfVariant.get(variant.id) : undefined;
      const data = {
        type: t.is_storable ? "STOCK" : "SERVICE", odooType: t.type, uom: nm(t.uom_id) || "Unit", salePrice: Number(t.list_price) ? money2(t.list_price) : "",
        cost: cost && cost.value > 0 ? money2(cost.value) : "", costBasis: cost && cost.value > 0 ? `AVCO Odoo per ${cost.date.slice(0, 10)}` : "",
        categoryId: t.categ_id ? catId.get(id2(t.categ_id)!) ?? "" : "", coretaxCode: nm(t.l10n_id_product_code).split(" ")[0] || "",
        barcode: variant?.barcode || "", odooId: t.id, odooVariantId: variant?.id ?? null,
      };
      productId.set(t.id, await upsertMaster("KBA", "PRODUCT", `odoo:product.template:${t.id}`, code || `ODOO-${t.id}`, t.name, data, match || null));
    }
    const variantProduct = (v: unknown) => { const t = tmplOfVariant.get(id2(v)!); return t ? productId.get(t) ?? null : null; };

    // Partners (business partners only; individuals keep their name only).
    const partnerId = new Map<string, string>();
    const poPartners = new Set(load("purchase.order").map((p) => id2(p.partner_id))), billPartners = new Set(load("account.move").filter((m) => /^in_/.test(m.move_type)).map((m) => id2(m.partner_id))), invoicePartners = new Set(load("account.move").filter((m) => /^out_/.test(m.move_type)).map((m) => id2(m.partner_id)));
    for (const p of load("res.partner")) {
      const used = poPartners.has(p.id) || billPartners.has(p.id) || invoicePartners.has(p.id);
      if (!(p.customer_rank > 0 || p.supplier_rank > 0 || p.is_company || used) || p.employee) continue;
      const companyId = co(p.company_id);
      if (!companyId) continue;
      const vendor = p.supplier_rank > 0 || poPartners.has(p.id) || billPartners.has(p.id), customer = p.customer_rank > 0 || invoicePartners.has(p.id);
      // Odoo returns false for empty values; never read it as the text "false".
      const vat = p.vat ? String(p.vat).replace(/[.\-\s]/g, "") : "";
      const business = Boolean(p.is_company);
      const data = {
        type: vendor && customer ? "BOTH" : vendor ? "VENDOR" : "CUSTOMER",
        email: business ? p.email || "" : "", phone: business ? p.phone || "" : "", address: business ? String(p.contact_address_complete || "").trim() : "",
        taxId: validTaxId(vat) ? vat : "", pkp: Boolean(p.l10n_id_pkp && validTaxId(vat)),
        paymentTermId: p.property_payment_term_id ? termId.get(`${companyId}:${id2(p.property_payment_term_id)}`) ?? "" : "",
        supplierPaymentTermId: p.property_supplier_payment_term_id ? termId.get(`${companyId}:${id2(p.property_supplier_payment_term_id)}`) ?? "" : "",
        odooId: p.id,
      };
      if (vat && !validTaxId(vat)) note("partner:NPWP_tidak_valid_dilewati", p.name);
      partnerId.set(`${companyId}:${p.id}`, await upsertMaster(companyId, "PARTNER", `odoo:res.partner:${p.id}`, p.ref || `ODOO-P${p.id}`, p.name, data, uniqueBy(companyId, "PARTNER", p.name)));
    }
    const partnerOf = (companyId: string, v: unknown) => partnerId.get(`${companyId}:${id2(v)}`) ?? partnerId.get(`KBA:${id2(v)}`) ?? "";

    // Supplier price list.
    for (const s of load("product.supplierinfo")) {
      const companyId = co(s.company_id) ?? "KBA", prod = productId.get(id2(s.product_tmpl_id)!), vendor = partnerOf(companyId, s.partner_id);
      if (!prod || !vendor || !(Number(s.price) > 0)) { bump("SUPPLIER_PRICE:dilewati_tanpa_padanan"); continue; }
      await upsertMaster(companyId, "SUPPLIER_PRICE", `odoo:product.supplierinfo:${s.id}`, `SP-${s.id}`, `${nm(s.partner_id)} · ${nm(s.product_tmpl_id)}`.slice(0, 250), {
        partnerId: vendor, productId: prod, price: money2(s.price), minQty: Number(s.min_qty) || 0, leadDays: Number(s.delay) || 0,
        validFrom: day(s.date_start) ?? "", validTo: day(s.date_end) ?? "", vendorCode: s.product_code || "", odooId: s.id,
      });
    }

    // Warehouses: link existing ones by Odoo code or unique name; create the rest (branch only on a unique match).
    const branches = await tx.branch.findMany({ where: { companyId: { in: ["KBA", "KCG"] } } });
    const plain = (s: string) => normalizeName(String(s).replace(/^PT\s+KUNCI\s+\w+\s+\w+\s*-\s*/i, "").replace(/^(LOKASI|GUDANG)\s+/i, ""));
    const warehouseId = new Map<number, { id: string; branchId: string | null; code: string }>();
    for (const w of load("stock.warehouse")) {
      const companyId = co(w.company_id);
      if (!companyId) continue;
      const pool = masters.filter((m) => m.companyId === companyId && m.kind === "WAREHOUSE");
      const byCode = pool.filter((m) => String(obj(m.data).odooCode ?? "") === w.code || m.code === w.code);
      const byName = pool.filter((m) => plain(m.name) === plain(w.name));
      const match = byCode.length === 1 ? byCode[0] : byName.length === 1 ? byName[0] : null;
      const branchHits = branches.filter((b) => b.companyId === companyId && plain(b.name) === plain(w.name));
      const branchId = match?.branchId ?? (branchHits.length === 1 ? branchHits[0].id : null);
      if (!match && !branchId) note("gudang:cabang_belum_unik", `${w.code} ${w.name}`);
      const key = `odoo-warehouse:${w.code}`, keys = Array.isArray(obj(match?.data).importKeys) ? (obj(match!.data).importKeys as string[]) : [];
      const idOf = await upsertMaster(companyId, "WAREHOUSE", `odoo:stock.warehouse:${w.id}`, w.code, String(w.name).replace(/^PT\s+Kunci\s+\w+\s+\w+\s*-\s*/i, "Gudang "), { type: w.code.endsWith("HO") ? "CENTRAL" : "SITE", odooCode: w.code, importKeys: [...new Set([...keys, key])], odooId: w.id }, match, branchId);
      if (match && apply && !keys.includes(key)) await tx.masterRecord.update({ where: { id: match.id }, data: { data: { ...obj((await tx.masterRecord.findUniqueOrThrow({ where: { id: match.id } })).data), importKeys: [...keys, key] } as Prisma.InputJsonValue } });
      warehouseId.set(w.id, { id: idOf, branchId, code: w.code });
    }
    const pickingTypeWarehouse = new Map(load("stock.picking.type").map((p) => [p.id, id2(p.warehouse_id)]));

    // Documents.
    const existing = await tx.businessRecord.findMany({ where: { companyId: { in: ["KBA", "KCG"] } }, select: { id: true, number: true, status: true, sourceKey: true, data: true, companyId: true, module: true } });
    const recordByKey = new Map(existing.filter((r) => r.sourceKey).map((r) => [r.sourceKey!, r]));
    const usedNumbers = new Set((await tx.businessRecord.findMany({ select: { number: true } })).map((r) => r.number));
    const saveDoc = async (doc: { companyId: string; branchId?: string | null; module: string; sourceKey: string; number: string; title: string; date: string; amount: string; data: Record<string, unknown>; cancelled: boolean; lines: { productId: string | null; description: string; quantity: string; unitPrice: string; total: string; data?: Record<string, unknown> }[] }) => {
      const old = recordByKey.get(doc.sourceKey);
      if (old) {
        if (old.status !== "IMPORTED") { bump(`${doc.module}:dilewati_sudah_diproses`); return; }
        bump(`${doc.module}:diperbarui`);
        if (apply) await tx.businessRecord.update({ where: { id: old.id }, data: { title: doc.title, amount: doc.amount, data: { ...obj(old.data), ...doc.data } as Prisma.InputJsonValue, ...(doc.cancelled ? { status: "CANCELLED" } : {}) } });
        return;
      }
      bump(`${doc.module}:${doc.cancelled ? "baru_dibatalkan" : "baru"}`);
      // ERP document lines are non-negative; Odoo discount/negative lines are kept as source adjustments.
      const valid = (l: (typeof doc.lines)[number]) => Number(l.quantity) > 0 && Number(l.unitPrice) >= 0 && Number(l.total) >= 0;
      const adjustments = doc.lines.filter((l) => !valid(l));
      if (adjustments.length) { bump("baris_negatif_jadi_penyesuaian", adjustments.length); doc.lines = doc.lines.filter(valid); doc.data.sourceAdjustments = adjustments.map(({ description, quantity, unitPrice, total }) => ({ description, quantity, unitPrice, total })); }
      // Odoo reuses names across companies, sequences and drafts ("/"); keep the Odoo name when unique, else add the Odoo id.
      const odooRef = String(doc.sourceKey.split(":").pop());
      if (usedNumbers.has(doc.number) || /\/(\/|false)?$/.test(doc.number)) doc.number = `${doc.number.replace(/\/(false)?$/, "")}#${odooRef}`;
      usedNumbers.add(doc.number);
      if (!apply) return;
      const r = await tx.businessRecord.create({
        data: {
          companyId: doc.companyId, branchId: doc.branchId ?? null, module: doc.module, number: doc.number, title: doc.title.slice(0, 250), date: new Date(doc.date + "T00:00:00Z"), status: "IMPORTED", amount: doc.amount,
          actorId: ACTOR, sourceKey: doc.sourceKey, sourceFileId: `${SOURCE_FILE}-${doc.companyId}`, data: { ...doc.data, sourceSystem: "ODOO" } as Prisma.InputJsonValue,
          lines: { create: doc.lines.map((l) => ({ productId: l.productId, description: l.description.slice(0, 500) || "-", quantity: l.quantity, unitPrice: l.unitPrice, total: l.total, data: (l.data ?? {}) as Prisma.InputJsonValue })) },
        },
      });
      if (doc.cancelled) await tx.businessRecord.update({ where: { id: r.id }, data: { status: "CANCELLED" } });
    };

    const poLines = load("purchase.order.line");
    for (const p of load("purchase.order")) {
      const companyId = co(p.company_id);
      if (!companyId) continue;
      const wh = warehouseId.get(pickingTypeWarehouse.get(id2(p.picking_type_id)!) ?? -1);
      await saveDoc({
        companyId, branchId: wh?.branchId, module: "purchase", sourceKey: `odoo:purchase.order:${p.id}`, number: `ODOO-${companyId}/${p.name}`, title: `${p.name} · ${nm(p.partner_id)}`, date: day(p.date_order)!, amount: money2(p.amount_total), cancelled: p.state === "cancel",
        data: { documentType: ["draft", "sent"].includes(p.state) ? "RFQ" : "ORDER", partnerId: partnerOf(companyId, p.partner_id), dueDate: day(p.date_planned) ?? day(p.date_order), warehouseId: wh?.id ?? "", sourceNumber: p.name, sourceStatus: p.state, subtotal: money2(p.amount_untaxed), tax: money2(p.amount_tax), sourceTotal: money2(p.amount_total), receiptStatus: p.receipt_status ?? "", invoiceStatus: p.invoice_status ?? "", odooId: p.id },
        lines: poLines.filter((l) => id2(l.order_id) === p.id && !l.display_type).map((l) => ({ productId: variantProduct(l.product_id), description: l.name, quantity: qty3(l.product_qty), unitPrice: money2(l.price_unit), total: money2(l.price_subtotal), data: { qtyReceived: l.qty_received, qtyInvoiced: l.qty_invoiced, taxes: (l.tax_ids ?? l.taxes_id ?? []).length, odooLineId: l.id } })),
      });
    }
    const moveLines = load("account.move.line");
    const salesByInvoice = new Map(existing.filter((r) => r.module === "sales" && !String(r.sourceKey ?? "").startsWith("odoo:")).map((r) => [normalizeName(obj(r.data).originalInvoiceNumber ?? r.number), r]));
    for (const m of load("account.move")) {
      const companyId = co(m.company_id);
      if (!companyId || m.move_type === "entry") continue;
      const lines = moveLines.filter((l) => id2(l.move_id) === m.id && l.display_type === "product").map((l) => ({ productId: variantProduct(l.product_id), description: l.name || nm(l.product_id), quantity: qty3(l.quantity || 1), unitPrice: money2(l.price_unit), total: money2(l.price_subtotal), data: { odooLineId: l.id, account: nm(l.account_id) } }));
      const base = { partnerId: partnerOf(companyId, m.partner_id), dueDate: day(m.invoice_date_due) ?? day(m.invoice_date) ?? day(m.date), sourceNumber: m.name, sourceRef: m.ref || "", sourceStatus: m.state, paymentState: m.payment_state, residual: money2(m.amount_residual), subtotal: money2(m.amount_untaxed), tax: money2(m.amount_tax), sourceTotal: money2(m.amount_total), odooId: m.id };
      if (/^out_/.test(m.move_type)) {
        const dup = m.ref ? salesByInvoice.get(normalizeName(m.ref)) : null;
        if (dup) {
          bump("sales:dipadankan_invoice_drive");
          if (apply && !obj(dup.data).odooId) await tx.businessRecord.update({ where: { id: dup.id }, data: { data: { ...obj(dup.data), odooId: m.id, odooNumber: m.name } as Prisma.InputJsonValue } });
          continue;
        }
        if (m.state === "draft" && !m.ref && !lines.length) { note("sales:draft_kosong_dilewati", `${m.name || "(tanpa nomor)"} ${nm(m.partner_id)}`); continue; }
        await saveDoc({ companyId, module: "sales", sourceKey: `odoo:account.move:${m.id}`, number: `ODOO-${companyId}/${m.name || `DRAFT-${m.id}`}`, title: `${m.ref || m.name || "Draft invoice"} · ${nm(m.partner_id)}`, date: day(m.invoice_date) ?? day(m.date)!, amount: money2(m.amount_total), cancelled: m.state === "cancel", data: { documentType: m.move_type === "out_refund" ? "INVOICE" : "INVOICE", creditNote: m.move_type === "out_refund", originalInvoiceNumber: m.ref || "", ...base }, lines });
      } else {
        await saveDoc({ companyId, module: "purchase", sourceKey: `odoo:account.move:${m.id}`, number: `ODOO-${companyId}/${m.name || `DRAFT-${m.id}`}`, title: `${m.ref || m.name || "Draft tagihan"} · ${nm(m.partner_id)}`, date: day(m.invoice_date) ?? day(m.date)!, amount: money2(m.amount_total), cancelled: m.state === "cancel", data: { documentType: "BILL", receipt: m.move_type === "in_receipt", refund: m.move_type === "in_refund", ...base }, lines });
      }
    }
    for (const p of load("account.payment")) {
      const companyId = co(p.company_id);
      if (!companyId) continue;
      await saveDoc({ companyId, module: "payments", sourceKey: `odoo:account.payment:${p.id}`, number: `ODOO-${companyId}/${p.name || `PAY-${p.id}`}`, title: `${p.name || "Pembayaran"} · ${nm(p.partner_id)}`, date: day(p.date)!, amount: money2(p.amount), cancelled: p.state === "canceled" || p.state === "cancel", data: { referenceId: p.memo || p.payment_reference || p.name || "", direction: p.payment_type === "inbound" ? "RECEIVE" : "PAY", amount: money2(p.amount), sourceStatus: p.state, partnerName: nm(p.partner_id), journal: nm(p.journal_id), odooId: p.id }, lines: [] });
    }
    const employeeName = (v: unknown) => nm(v).replace(/\s*-\s*(Man|Adm|Admin|Manager|Staf).*/i, "").trim();
    for (const c of load("cash.advance")) {
      const companyId = co(c.company_id);
      if (!companyId) continue;
      await saveDoc({ companyId, module: "cash-advance", sourceKey: `odoo:cash.advance:${c.id}`, number: `ODOO-${companyId}/${c.name}`, title: `${c.name} · ${nm(c.employee_id)}`, date: day(c.date)!, amount: money2(c.amount), cancelled: c.state === "cancelled",
        data: { purpose: c.reason || c.name, sourceEmployee: employeeName(c.employee_id), sourceStatus: c.state, odooId: c.id, sourceNumber: c.name }, lines: [{ productId: null, description: c.reason || c.name, quantity: "1.000", unitPrice: money2(c.amount), total: money2(c.amount) }] });
    }
    const settlementLines = load("cash.settlement.line");
    for (const s of load("cash.settlement")) {
      const companyId = co(s.company_id);
      if (!companyId) continue;
      const lines = settlementLines.filter((l) => id2(l.settlement_id) === s.id).map((l) => ({ productId: null, description: l.name || l.description || "Pertanggungjawaban", quantity: "1.000", unitPrice: money2(l.amount), total: money2(l.amount) }));
      await saveDoc({ companyId, module: "expenses", sourceKey: `odoo:cash.settlement:${s.id}`, number: `ODOO-${companyId}/${s.name}`, title: `${s.name} · pertanggungjawaban ${nm(s.advance_id || s.cash_advance_id)}`, date: day(s.date)!, amount: money2(lines.reduce((t, l) => t + Number(l.total), 0)), cancelled: s.state === "cancelled",
        data: { advanceId: nm(s.advance_id || s.cash_advance_id), sourceEmployee: employeeName(s.employee_id), sourceStatus: s.state, odooId: s.id }, lines });
    }
    for (const e of load("hr.expense")) {
      const companyId = co(e.company_id);
      if (!companyId) continue;
      await saveDoc({ companyId, module: "expenses", sourceKey: `odoo:hr.expense:${e.id}`, number: `ODOO-${companyId}/EXP-${e.id}`, title: `${e.name} · ${nm(e.employee_id)}`, date: day(e.date)!, amount: money2(e.total_amount), cancelled: e.state === "refused",
        data: { notes: e.description || "", sourceEmployee: employeeName(e.employee_id), sourceStatus: e.state, paymentMode: e.payment_mode, odooId: e.id }, lines: [{ productId: variantProduct(e.product_id), description: e.name, quantity: qty3(e.quantity || 1), unitPrice: money2(e.price_unit || e.total_amount), total: money2(e.total_amount) }] });
    }

    // On-hand stock per product and warehouse → STOCK_SNAPSHOT facts for review.
    const locations = new Map(load("stock.location").map((l) => [l.id, l]));
    const stock = new Map<string, { companyId: string; productId: string; wh: { id: string; branchId: string | null; code: string }; qty: number; locations: string[]; cost: number | null; uom: string; quantIds: number[] }>();
    for (const q of load("stock.quant")) {
      const loc = locations.get(id2(q.location_id)!);
      if (!loc || loc.usage !== "internal" || !(Number(q.quantity) > 0)) continue;
      const companyId = co(q.company_id), prod = variantProduct(q.product_id), wh = warehouseId.get(id2(loc.warehouse_id) ?? -1);
      if (!companyId || !prod || !wh) { bump("stok:dilewati_tanpa_padanan"); continue; }
      const k = `${companyId}:${prod}:${wh.id}`, cur = stock.get(k) ?? { companyId, productId: prod, wh, qty: 0, locations: [], cost: costOfVariant.get(id2(q.product_id)!)?.value ?? null, uom: "", quantIds: [] };
      cur.qty += Number(q.quantity);
      cur.locations.push(nm(q.location_id));
      cur.quantIds.push(q.id);
      stock.set(k, cur);
    }
    for (const [k, s] of stock) {
      bump(`stok:${s.wh.branchId ? "fakta" : "fakta_tanpa_cabang"}`);
      if (!apply) continue;
      const id = `odoo-stock-${createHash("sha1").update(k).digest("hex").slice(0, 24)}`;
      const data = { name: masters.find((m) => m.id === s.productId)?.name ?? "", warehouseRef: `odoo-warehouse:${s.wh.code}`, locations: [...new Set(s.locations)], unitCost: s.cost && s.cost > 0 ? money2(s.cost) : null, valuationBasis: s.cost && s.cost > 0 ? "Biaya rata-rata (AVCO) terakhir di Odoo" : "Biaya unit belum tersedia di Odoo", quantIds: s.quantIds, source: "ODOO", exportedAt };
      await tx.sourceFact.upsert({
        where: { id },
        create: { id, companyId: s.companyId, branchId: s.wh.branchId, batchId: `${BATCH}-${s.companyId}`, kind: "STOCK_SNAPSHOT", sourceKey: `odoo:stock:${k}`, sourceFileId: `${SOURCE_FILE}-${s.companyId}`, sheet: "stock.quant", row: s.quantIds[0], effectiveDate: new Date(exportedAt + "T00:00:00Z"), productId: s.productId, quantity: qty3(s.qty), amount: s.cost && s.cost > 0 ? money2(s.cost * s.qty) : null, status: "REVIEW", data: data as Prisma.InputJsonValue },
        update: { quantity: qty3(s.qty), amount: s.cost && s.cost > 0 ? money2(s.cost * s.qty) : null, data: data as Prisma.InputJsonValue },
      });
    }
    if (apply) await tx.auditEvent.create({ data: { companyId: "KBA", actorId: ACTOR, action: "ODOO_REFERENCE_IMPORTED", entityId: BATCH, details: { exportedAt, report } as Prisma.InputJsonValue } });
  },
  { timeout: 600000, maxWait: 60000 },
);
console.log(JSON.stringify({ mode: apply ? "APPLIED" : "DRY_RUN", exportedAt, report }, null, 1));
await db.$disconnect();
