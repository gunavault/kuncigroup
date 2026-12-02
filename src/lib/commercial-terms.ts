/**
 * Commercial terms taken over from the Odoo reference: payment terms (due dates), supplier
 * price lists and customer follow-up levels. Pure functions, used by the record engine, the
 * service report and the Odoo importer.
 */
export type PaymentTermBasis = "INVOICE_DATE" | "END_OF_MONTH" | "END_OF_NEXT_MONTH" | "ON_DAY_OF_MONTH";
export type PaymentTerm = { days: number; basis: PaymentTermBasis; dayOfMonth?: number | null };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const day = (s: string) => new Date(s + "T00:00:00Z");
const endOfMonth = (d: Date, add = 0) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1 + add, 0));
const plusDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);

/** Due date of the final installment, following Odoo's delay types. */
export function dueDate(documentDate: string, term: PaymentTerm): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(documentDate)) throw new Error("Tanggal dokumen tidak valid.");
  const d = day(documentDate), n = Math.max(0, Math.trunc(Number(term.days) || 0));
  if (term.basis === "END_OF_MONTH") return iso(plusDays(endOfMonth(d), n));
  if (term.basis === "END_OF_NEXT_MONTH") return iso(plusDays(endOfMonth(d, 1), n));
  if (term.basis === "ON_DAY_OF_MONTH") {
    // Odoo "days_end_of_month_on_the": N days, then the given day of the following month.
    const after = endOfMonth(plusDays(d, n));
    const target = Math.min(Math.max(1, Math.trunc(Number(term.dayOfMonth) || 1)), 28);
    return iso(new Date(Date.UTC(after.getUTCFullYear(), after.getUTCMonth() + 1, target)));
  }
  return iso(plusDays(d, n));
}

type OdooTermLine = { value: string; value_amount: number; delay_type: string; nb_days: number; days_next_month?: string | number };
const BASIS: Record<string, PaymentTermBasis> = {
  days_after: "INVOICE_DATE",
  days_after_end_of_month: "END_OF_MONTH",
  days_after_end_of_next_month: "END_OF_NEXT_MONTH",
  days_end_of_month_on_the: "ON_DAY_OF_MONTH",
};
/** Odoo payment term + lines → ERP PAYMENT_TERM master data (the last installment decides the due date). */
export function paymentTermFromOdoo(term: { name: string; early_discount?: boolean; discount_percentage?: number; discount_days?: number }, lines: OdooTermLine[]) {
  if (!lines.length) throw new Error(`Termin ${term.name} tidak memiliki baris.`);
  const last = [...lines].sort((a, b) => a.nb_days - b.nb_days).at(-1)!;
  const basis = BASIS[last.delay_type];
  if (!basis) throw new Error(`Jenis jatuh tempo Odoo tidak dikenal: ${last.delay_type}`);
  const installments = lines.map((l) => `${l.value === "percent" ? `${l.value_amount}%` : l.value_amount} · ${l.nb_days} hari${l.delay_type === "days_after" ? "" : ` (${BASIS[l.delay_type]})`}`).join("; ");
  return {
    days: last.nb_days,
    basis,
    dayOfMonth: basis === "ON_DAY_OF_MONTH" ? Number(last.days_next_month) || null : null,
    installments: lines.length > 1 ? installments : "",
    earlyDiscount: term.early_discount ? `${term.discount_percentage}% bila dibayar dalam ${term.discount_days} hari` : "",
  };
}

export type SupplierPrice = { id: string; partnerId: string; productId: string; price: string; minQty?: string | number | null; validFrom?: string | null; validTo?: string | null; leadDays?: number | string | null };
/**
 * Price for a purchase line: same supplier and product, valid on the document date, minimum
 * quantity not above the ordered quantity; the highest qualifying minimum quantity wins (volume
 * price), then the most recent validity start.
 */
export function pickSupplierPrice<T extends SupplierPrice>(prices: T[], q: { partnerId: string; productId: string; quantity: number; date: string }): T | null {
  const ok = prices.filter(
    (p) =>
      p.partnerId === q.partnerId &&
      p.productId === q.productId &&
      Number(p.minQty ?? 0) <= q.quantity &&
      (!p.validFrom || p.validFrom <= q.date) &&
      (!p.validTo || p.validTo >= q.date) &&
      Number(p.price) > 0,
  );
  return ok.sort((a, b) => Number(b.minQty ?? 0) - Number(a.minQty ?? 0) || String(b.validFrom ?? "").localeCompare(String(a.validFrom ?? "")))[0] ?? null;
}

/** Follow-up level reached by an overdue invoice: the highest level whose delay has passed. */
export function followupLevel<T extends { days: number }>(levels: T[], overdueDays: number): T | null {
  return [...levels].filter((l) => overdueDays >= l.days).sort((a, b) => b.days - a.days)[0] ?? null;
}

export const normalizeName = (v: unknown) => String(v ?? "").toUpperCase().replace(/\b(PT|CV|TBK|PERSERO)\b/g, "").replace(/[^A-Z0-9]/g, "");
