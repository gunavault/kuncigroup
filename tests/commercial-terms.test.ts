import test from "node:test";
import assert from "node:assert/strict";
import { dueDate, paymentTermFromOdoo, pickSupplierPrice, followupLevel, normalizeName } from "../src/lib/commercial-terms";

test("due dates follow the Odoo delay types", () => {
  assert.equal(dueDate("2026-01-15", { days: 0, basis: "INVOICE_DATE" }), "2026-01-15", "immediate payment");
  assert.equal(dueDate("2026-01-15", { days: 30, basis: "INVOICE_DATE" }), "2026-02-14");
  assert.equal(dueDate("2026-01-15", { days: 0, basis: "END_OF_MONTH" }), "2026-01-31");
  assert.equal(dueDate("2026-01-15", { days: 0, basis: "END_OF_NEXT_MONTH" }), "2026-02-28", "End of Following Month");
  assert.equal(dueDate("2026-01-15", { days: 10, basis: "END_OF_NEXT_MONTH" }), "2026-03-10", "10 Days after End of Next Month");
  assert.equal(dueDate("2026-01-15", { days: 90, basis: "ON_DAY_OF_MONTH", dayOfMonth: 10 }), "2026-05-10", "90 days, on the 10th");
  assert.equal(dueDate("2026-12-20", { days: 15, basis: "INVOICE_DATE" }), "2027-01-04", "crosses the year");
  assert.throws(() => dueDate("20-01-2026", { days: 1, basis: "INVOICE_DATE" }));
});

test("Odoo payment terms map to the last installment, keeping split and discount information", () => {
  const line = (value_amount: number, nb_days: number, delay_type = "days_after", value = "percent") => ({ value, value_amount, nb_days, delay_type, days_next_month: "10" });
  assert.deepEqual(paymentTermFromOdoo({ name: "15 Days" }, [line(100, 15)]), { days: 15, basis: "INVOICE_DATE", dayOfMonth: null, installments: "", earlyDiscount: "" });
  const split = paymentTermFromOdoo({ name: "30% Now, Balance 60 Days" }, [line(30, 0), line(70, 60)]);
  assert.equal(split.days, 60);
  assert.match(split.installments, /30% · 0 hari; 70% · 60 hari/);
  const tenth = paymentTermFromOdoo({ name: "90 days, on the 10th" }, [line(100, 90, "days_end_of_month_on_the")]);
  assert.deepEqual([tenth.basis, tenth.dayOfMonth], ["ON_DAY_OF_MONTH", 10]);
  assert.match(paymentTermFromOdoo({ name: "2/7 Net 30", early_discount: true, discount_percentage: 2, discount_days: 7 }, [line(100, 30)]).earlyDiscount, /2% bila dibayar dalam 7 hari/);
  assert.throws(() => paymentTermFromOdoo({ name: "x" }, [line(100, 1, "unknown")]), /tidak dikenal/);
  assert.throws(() => paymentTermFromOdoo({ name: "kosong" }, []), /tidak memiliki baris/);
});

test("supplier price: same supplier and product, valid date, highest qualifying minimum quantity", () => {
  const prices = [
    { id: "base", partnerId: "v1", productId: "p1", price: "100", minQty: 0 },
    { id: "volume", partnerId: "v1", productId: "p1", price: "90", minQty: 10 },
    { id: "expired", partnerId: "v1", productId: "p1", price: "50", minQty: 0, validTo: "2025-12-31" },
    { id: "future", partnerId: "v1", productId: "p1", price: "40", minQty: 0, validFrom: "2027-01-01" },
    { id: "other-vendor", partnerId: "v2", productId: "p1", price: "10", minQty: 0 },
    { id: "zero", partnerId: "v1", productId: "p2", price: "0", minQty: 0 },
  ];
  assert.equal(pickSupplierPrice(prices, { partnerId: "v1", productId: "p1", quantity: 5, date: "2026-06-01" })?.id, "base");
  assert.equal(pickSupplierPrice(prices, { partnerId: "v1", productId: "p1", quantity: 12, date: "2026-06-01" })?.id, "volume");
  assert.equal(pickSupplierPrice(prices, { partnerId: "v1", productId: "p2", quantity: 1, date: "2026-06-01" }), null, "zero price is not a price");
  assert.equal(pickSupplierPrice(prices, { partnerId: "v3", productId: "p1", quantity: 1, date: "2026-06-01" }), null);
});

test("follow-up level is the highest delay already passed; partner names compare without legal forms", () => {
  const levels = [{ name: "15 Days", days: 15 }, { name: "30 Days", days: 30 }];
  assert.equal(followupLevel(levels, 10), null);
  assert.equal(followupLevel(levels, 15)?.name, "15 Days");
  assert.equal(followupLevel(levels, 45)?.name, "30 Days");
  assert.equal(normalizeName("PT. Garuda Maintenance Facility Aero Asia Tbk"), normalizeName("Garuda Maintenance Facility Aero Asia"));
  assert.notEqual(normalizeName("PT KUNCI BOGA LESTARI"), normalizeName("PT KUNCI BERKAH ABADI"));
});
