/**
 * Defaults applied when a sales or purchase document is saved, before validation:
 * - an empty due date is computed from the partner's payment term (customer term for sales,
 *   supplier term for purchases), and the basis is kept on the document;
 * - a purchase line with a product and a zero unit price takes the supplier price list price
 *   (same supplier and product, valid on the date, minimum quantity met).
 * Values the user typed are never overwritten.
 */
import { db } from "../db";
import { cents } from "../money";
import { object, str } from "./shared";
import { dueDate, pickSupplierPrice, type PaymentTermBasis } from "../commercial-terms";

type Doc = { companyId: string; module: string; date: string; data: Record<string, unknown>; lines: { productId?: string; quantity: string; unitPrice: string; data: Record<string, unknown> }[] };

export async function applyCommercialDefaults(s: Doc) {
  if (s.module !== "sales" && s.module !== "purchase") return;
  const partnerId = str(s.data.partnerId);
  if (!partnerId) return;
  const partner = await db.masterRecord.findFirst({ where: { id: partnerId, companyId: s.companyId, kind: "PARTNER" } });
  if (!partner) return;
  const pd = object(partner.data);
  if (!str(s.data.dueDate)) {
    const termId = str(s.module === "sales" ? pd.paymentTermId : pd.supplierPaymentTermId);
    const term = termId ? await db.masterRecord.findFirst({ where: { id: termId, companyId: s.companyId, kind: "PAYMENT_TERM" } }) : null;
    if (term) {
      const td = object(term.data);
      s.data.dueDate = dueDate(s.date, { days: Number(td.days) || 0, basis: (str(td.basis) || "INVOICE_DATE") as PaymentTermBasis, dayOfMonth: Number(td.dayOfMonth) || null });
      s.data.dueDateBasis = `Termin ${term.code} · ${term.name}`;
    }
  }
  if (s.module === "purchase") {
    const open = s.lines.filter((l) => l.productId && cents(l.unitPrice) === 0n);
    if (!open.length) return;
    const rows = await db.masterRecord.findMany({ where: { companyId: s.companyId, kind: "SUPPLIER_PRICE", active: true, data: { path: ["partnerId"], equals: partnerId } } });
    const prices = rows.map((r) => {
      const d = object(r.data);
      return { id: r.id, code: r.code, partnerId: str(d.partnerId), productId: str(d.productId), price: str(d.price), minQty: str(d.minQty) || 0, validFrom: str(d.validFrom) || null, validTo: str(d.validTo) || null };
    });
    for (const l of open) {
      const p = pickSupplierPrice(prices, { partnerId, productId: l.productId!, quantity: Number(l.quantity) || 0, date: s.date });
      if (!p) continue;
      l.unitPrice = (Math.round(Number(p.price) * 100) / 100).toFixed(2);
      l.data = { ...l.data, priceSource: `Daftar harga pemasok ${p.code}` };
    }
  }
}
