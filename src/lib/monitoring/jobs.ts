/**
 * Job order & billing monitoring (the GC monitoring sheet in the ERP): orders per month, finished jobs that
 * still have to be billed (aging since the finish date), billing instructions waiting for Finance, document
 * and data completeness, the payment status of the linked sales invoices and a cross-check of imported
 * monitoring-sheet values against the ERP invoices.
 * Invoice payments come from ERP payments (posted invoices), else the source invoice register, else the
 * monitoring sheet; the source of each figure is shown. A due date comes from the invoice, else the customer's
 * payment term, else the job's payment term; without one no invoice is called overdue.
 */
import { db } from "../db";
import { str } from "../operations/shared";
import { clientCategoryLabels, serviceTypeLabels, jobStatusLabels } from "../operations/registry";
import { jobBilling, jobBillingLabels, jobDataIssues, missingJobDocuments, type JobBillingStatus } from "../operations/field-rules";
import { dueDate as termDueDate, type PaymentTermBasis } from "../commercial-terms";
import { type Ctx, type Card, type Section, type Row, data, limited, pct, idn, round1, round2, plus, projectVisible } from "./core";

const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const OPEN = ["IMPORTED", "DRAFT", "SUBMITTED", "APPROVED"];
const num = (v: unknown) => { const s = str(v).replace(/,/g, "").trim(); return s && Number.isFinite(Number(s)) ? Number(s) : null; };
const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}/.test(str(v)) ? str(v).slice(0, 10) : null);

type Invoice = { id: string; number: string; title: string; date: string; status: string; amount: number; settled: number; d: Record<string, unknown> };
export async function jobsTab(c: Ctx) {
  const { companyId } = c;
  const yearStart = new Date(`${c.month.slice(0, 4)}-01-01T00:00:00Z`);
  const jobs = (await db.businessRecord.findMany({
    where: { companyId, module: "jobs", ...c.recordBranch, OR: [{ date: { gte: yearStart } }, { status: { in: OPEN as never[] } }] },
    select: { id: true, number: true, title: true, date: true, status: true, data: true }, orderBy: { date: "asc" }, take: 20000,
  })).map((j) => ({ ...j, d: data(j.data), day: j.date.toISOString().slice(0, 10) })).filter((j) => !str(j.d.projectId) || projectVisible(c, j.d.projectId));

  // Sales invoices of the company, resolvable by ERP number, source invoice number or title prefix.
  const sales: Invoice[] = (await db.businessRecord.findMany({ where: { companyId, module: "sales", status: { notIn: ["CANCELLED", "REJECTED"] } }, select: { id: true, number: true, title: true, date: true, status: true, amount: true, settled: true, data: true }, take: 50000 }))
    .map((s) => ({ id: s.id, number: s.number, title: s.title, date: s.date.toISOString().slice(0, 10), status: s.status, amount: Number(s.amount), settled: Number(s.settled), d: data(s.data) }))
    .filter((s) => !str(s.d.documentType) || s.d.documentType === "INVOICE");
  const byKey = new Map<string, Invoice[]>();
  const index = (k: string, s: Invoice) => { if (k) byKey.set(k, [...(byKey.get(k) ?? []), s]); };
  for (const s of sales) { index(s.number, s); index(str(s.d.originalInvoiceNumber), s); index(s.title.split(" · ")[0].trim(), s); }
  const resolve = (d: Record<string, unknown>) => {
    if (str(d.invoiceRecordId)) return sales.find((s) => s.id === str(d.invoiceRecordId)) ?? null;
    const hits = [...new Set(byKey.get(str(d.invoiceNumber)) ?? [])];
    return hits.length === 1 ? hits[0] : null;
  };
  const partners = new Map((await db.masterRecord.findMany({ where: { companyId, kind: "PARTNER" }, select: { id: true, code: true, name: true, data: true } })).map((p) => [p.id, p]));
  const terms = new Map((await db.masterRecord.findMany({ where: { companyId, kind: "PAYMENT_TERM" }, select: { id: true, code: true, name: true, data: true } })).map((t) => [t.id, t]));
  const payments = await db.businessRecord.findMany({ where: { companyId, module: "payments", status: "POSTED", data: { path: ["direction"], equals: "RECEIVE" } }, select: { date: true, data: true } });
  const lastPayment = new Map<string, string>();
  for (const p of payments) { const ref = str(data(p.data).referenceId), at = p.date.toISOString().slice(0, 10); if (!lastPayment.has(ref) || lastPayment.get(ref)! < at) lastPayment.set(ref, at); }

  const evaluate = (j: (typeof jobs)[number]) => {
    const inv = resolve(j.d);
    let paid: number | null = null, paidBasis = "Belum ada bukti penerimaan", paidDate: string | null = null;
    if (inv?.status === "POSTED") { paid = inv.settled; paidBasis = "Pembayaran ERP"; paidDate = lastPayment.get(inv.id) ?? lastPayment.get(inv.number) ?? null; }
    else if (inv && num(inv.d.sourceReceived) !== null) { paid = num(inv.d.sourceReceived); paidBasis = "Register invoice sumber"; }
    else if (num(j.d.sourcePaidAmount) !== null) { paid = num(j.d.sourcePaidAmount); paidBasis = "Lembar pemantauan"; }
    if (!paidDate && day(j.d.sourcePaidDate)) paidDate = day(j.d.sourcePaidDate);
    let due: string | null = null, dueBasis = "";
    if (inv) {
      if (day(inv.d.dueDate)) { due = day(inv.d.dueDate); dueBasis = "Jatuh tempo invoice"; }
      else {
        const term = terms.get(str(data(partners.get(str(inv.d.partnerId))?.data).paymentTermId));
        const td = data(term?.data);
        if (term) { due = termDueDate(inv.date, { days: Number(td.days) || 0, basis: (str(td.basis) || "INVOICE_DATE") as PaymentTermBasis, dayOfMonth: Number(td.dayOfMonth) || null }); dueBasis = `Termin klien ${term.code}`; }
        else if (num(j.d.paymentTermDays) !== null) { due = plus(inv.date, num(j.d.paymentTermDays)!); dueBasis = `Termin job ${num(j.d.paymentTermDays)} hari`; }
      }
    }
    const billing = jobBilling({ clientCategory: str(j.d.clientCategory), jobStatus: str(j.d.jobStatus), recordStatus: j.status, finishDate: day(j.d.finishDate), invoice: inv ? { amount: inv.amount, paid, date: inv.date, dueDate: due } : null, invoiceNumber: str(j.d.invoiceNumber) }, c.today);
    const partner = partners.get(str(j.d.partnerId));
    return { j, inv, paid, paidBasis, paidDate, due, dueBasis, billing, client: partner ? `${partner.code} · ${partner.name}` : str(j.d.clientName) || "Klien belum dipadankan", issues: jobDataIssues(j.d, j.status, c.today, str(j.d.contactPhone) || data(partner?.data).phone) };
  };
  const rows = jobs.map(evaluate);
  const active = rows.filter((r) => r.j.status !== "CANCELLED");
  const month = rows.filter((r) => r.j.day.startsWith(c.month));
  const label = (s: JobBillingStatus) => jobBillingLabels[s];

  // Monthly summary of the year (orders by SO date).
  const summary: Row[] = MONTHS.map((name, i) => {
    const m = `${c.month.slice(0, 4)}-${String(i + 1).padStart(2, "0")}`, items = rows.filter((r) => r.j.day.startsWith(m));
    const invoiced = items.filter((r) => r.inv && !["COMPLIMENTARY", "CANCELED"].includes(r.billing.status));
    const value = invoiced.reduce((s, r) => s + r.inv!.amount, 0), paid = invoiced.reduce((s, r) => s + (r.paid ?? 0), 0);
    return { month: name, orders: items.length, completed: items.filter((r) => r.j.d.jobStatus === "COMPLETED").length, canceled: items.filter((r) => r.billing.status === "CANCELED").length,
      ...(c.financial ? { value: round2(value), paid: round2(paid), outstanding: round2(invoiced.reduce((s, r) => s + (r.billing.outstanding ?? 0), 0)), rate: pct(paid, value) } : {}) } as Row;
  }).filter((r) => Number(r.orders) > 0 || String(r.month) === MONTHS[Number(c.month.slice(5)) - 1]);

  const toBill = active.filter((r) => r.billing.status === "TO_BILL" && r.j.status !== "POSTED");
  const toBillRows: Row[] = toBill.map((r) => ({
    number: r.j.number, so: str(r.j.d.soNumber) || "—", client: r.client, service: serviceTypeLabels[str(r.j.d.serviceType)] ?? "—", finish: day(r.j.d.finishDate),
    aging: r.billing.aging, docs: missingJobDocuments(r.j.d).join(", ") || "Lengkap", stage: r.j.status === "IMPORTED" ? "Impor lembar pemantauan" : r.j.status === "DRAFT" ? "Draft OPS" : r.j.status === "SUBMITTED" ? "Instruksi diajukan" : "Diterima Finance",
  })).sort((a, b) => Number(b.aging ?? -1) - Number(a.aging ?? -1));
  const oldest = Math.max(-1, ...toBill.map((r) => r.billing.aging ?? -1));
  const unrecorded = active.filter((r) => r.billing.status === "UNRECORDED");

  const billedRows: Row[] = active.filter((r) => r.inv).map((r) => ({
    number: r.j.number, so: str(r.j.d.soNumber) || "—", invoice: str(r.j.d.invoiceNumber) || r.inv!.number, client: r.client,
    ...(c.financial ? { value: r.inv!.amount, paid: r.paid, outstanding: r.billing.outstanding } : {}),
    invoiceDate: r.inv!.date, due: r.due, dueBasis: r.dueBasis || "Belum diketahui", status: label(r.billing.status), daysLate: r.billing.daysLate, paidBasis: r.paidBasis,
  })).sort((a, b) => Number(b.daysLate ?? -1) - Number(a.daysLate ?? -1));
  const overdue = active.filter((r) => r.billing.status === "OVERDUE");

  // Cross-check of imported monitoring-sheet values against the ERP invoices.
  const crossRows: Row[] = [];
  for (const r of rows.filter((x) => x.j.status !== "CANCELLED")) {
    const notes: string[] = [];
    const sheetValue = num(r.j.d.sourceInvoiceValue), sheetPaid = num(r.j.d.sourcePaidAmount);
    if (str(r.j.d.invoiceNumber) && !r.inv) notes.push(`Invoice ${str(r.j.d.invoiceNumber)} tidak ditemukan di Sales ERP`);
    if (r.inv && sheetValue !== null && Math.abs(sheetValue - r.inv.amount) >= 0.01) notes.push(c.financial ? `Nilai invoice lembar ${sheetValue.toLocaleString("id-ID")} ≠ ERP ${r.inv.amount.toLocaleString("id-ID")}` : "Nilai invoice lembar berbeda dengan ERP");
    if (r.inv && sheetPaid !== null && r.paidBasis !== "Lembar pemantauan" && r.paid !== null && Math.abs(sheetPaid - r.paid) >= 0.01) notes.push(c.financial ? `Pembayaran lembar ${sheetPaid.toLocaleString("id-ID")} ≠ ${r.paidBasis} ${r.paid.toLocaleString("id-ID")}` : "Pembayaran lembar berbeda dengan sumber ERP");
    if (r.inv && day(r.j.d.sourceInvoiceDate) && day(r.j.d.sourceInvoiceDate) !== r.inv.date) notes.push(`Tanggal invoice lembar ${day(r.j.d.sourceInvoiceDate)} ≠ ERP ${r.inv.date}`);
    if (str(r.j.d.sourcePaymentStatus) === "Paid in Full" && r.billing.status !== "PAID") notes.push(`Lembar: lunas; ERP: ${label(r.billing.status).toLowerCase()} (${r.paidBasis.toLowerCase()})`);
    if (notes.length) crossRows.push({ number: r.j.number, so: str(r.j.d.soNumber) || "—", invoice: str(r.j.d.invoiceNumber) || "—", notes: notes.join("; ") });
  }

  const issueRows: Row[] = rows.filter((r) => r.issues.length && (OPEN.includes(r.j.status) || r.j.day.startsWith(c.month))).map((r) => ({ number: r.j.number, so: str(r.j.d.soNumber) || "—", client: r.client, status: jobStatusLabels[str(r.j.d.jobStatus)] ?? "—", issues: r.issues.join("; ") }));

  const distribution: Row[] = [];
  const share = (group: string, labels: Record<string, string>, key: (r: (typeof rows)[number]) => string) => {
    const counts = new Map<string, number>();
    for (const r of month) counts.set(key(r), (counts.get(key(r)) ?? 0) + 1);
    for (const [k, n] of [...counts.entries()].sort((a, b) => b[1] - a[1])) distribution.push({ group, item: labels[k] ?? (k || "Belum diisi"), count: n, share: pct(n, month.length) });
  };
  share("Status pekerjaan", jobStatusLabels, (r) => str(r.j.d.jobStatus));
  share("Status pembayaran", jobBillingLabels as Record<string, string>, (r) => r.billing.status);
  share("Kategori klien", clientCategoryLabels, (r) => str(r.j.d.clientCategory));
  share("Jenis layanan", serviceTypeLabels, (r) => str(r.j.d.serviceType));

  const register: Row[] = month.map((r) => ({
    number: r.j.number, soDate: r.j.day, so: str(r.j.d.soNumber) || "—", client: r.client, category: clientCategoryLabels[str(r.j.d.clientCategory)] ?? "—",
    service: serviceTypeLabels[str(r.j.d.serviceType)] ?? "—", booking: day(r.j.d.bookingDate), finish: day(r.j.d.finishDate), crew: num(r.j.d.crewCount),
    status: jobStatusLabels[str(r.j.d.jobStatus)] ?? "—", billing: label(r.billing.status), record: r.j.status,
  }));

  const monthInvoiced = month.filter((r) => r.inv && !["COMPLIMENTARY", "CANCELED"].includes(r.billing.status));
  const invoicedValue = monthInvoiced.reduce((s, r) => s + r.inv!.amount, 0), paidValue = monthInvoiced.reduce((s, r) => s + (r.paid ?? 0), 0);
  const payDays = active.filter((r) => r.inv && r.paidDate && r.billing.status === "PAID").map((r) => Math.round((Date.parse(`${r.paidDate}T00:00:00Z`) - Date.parse(`${r.inv!.date}T00:00:00Z`)) / 86400000)).filter((n) => n >= 0);
  const docsMissing = active.filter((r) => ["COMPLETED", "WAITING"].includes(str(r.j.d.jobStatus)) && r.j.status !== "POSTED" && missingJobDocuments(r.j.d).length).length;
  const imported = rows.filter((r) => r.j.status === "IMPORTED").length;
  const cards: Card[] = [
    { key: "orders", label: "Order (SO) bulan ini", value: month.length, detail: `${month.filter((r) => r.billing.status === "CANCELED").length} dibatalkan · tanggal SO ${c.month}` },
    { key: "completed", label: "Order selesai", value: month.filter((r) => r.j.d.jobStatus === "COMPLETED").length, detail: `${month.filter((r) => ["IN_PROGRESS", "NOT_STARTED"].includes(str(r.j.d.jobStatus))).length} masih berjalan / belum mulai` },
    { key: "toBill", label: "Perlu ditagih", value: toBill.length, detail: `${oldest >= 0 ? `Selesai tanpa invoice; tertua H+${oldest}` : "Selesai tanpa invoice"}${unrecorded.length ? ` · ${unrecorded.length} invoice tertulis belum tercatat di Sales` : ""}`, tone: toBill.length ? "warn" : "good" },
    { key: "finance", label: "Instruksi menunggu Finance", value: rows.filter((r) => ["SUBMITTED", "APPROVED"].includes(r.j.status)).length, detail: "Diajukan OPS, invoice belum ditautkan" },
    { key: "docs", label: "Dokumen belum lengkap", value: docsMissing, detail: "Job selesai tanpa GC ceklis, job report, fuel form/recap, SO atau dokumentasi", tone: docsMissing ? "bad" : undefined },
    { key: "issues", label: "Data perlu dilengkapi", value: issueRows.length, detail: "SO, klien, No. WA, petugas, status atau tanggal" , tone: issueRows.length ? "warn" : undefined },
    c.financial
      ? { key: "outstanding", label: "Outstanding invoice job", value: round2(active.reduce((s, r) => s + (r.billing.outstanding ?? 0), 0)), format: "money", detail: `${overdue.length} invoice lewat jatuh tempo · Rp${Math.round(overdue.reduce((s, r) => s + (r.billing.outstanding ?? 0), 0)).toLocaleString("id-ID")}`, tone: overdue.length ? "bad" : undefined }
      : { key: "overdue", label: "Invoice lewat jatuh tempo", value: overdue.length, detail: "Berdasarkan jatuh tempo yang diketahui", tone: overdue.length ? "bad" : undefined },
    c.financial
      ? { key: "rate", label: "Tingkat penagihan bulan ini", value: pct(paidValue, invoicedValue), format: "percent", detail: payDays.length ? `Terbayar ÷ nilai invoice · rata-rata lama bayar ${idn(round1(payDays.reduce((s, n) => s + n, 0) / payDays.length), 1)} hari` : "Terbayar ÷ nilai invoice job" }
      : { key: "linked", label: "Job terhubung invoice", value: active.filter((r) => r.inv).length, detail: "Invoice Sales yang ditemukan" },
  ];
  const sections: Section[] = [
    { key: "summary", title: `Ringkasan bulanan ${c.month.slice(0, 4)}`, description: "Berdasarkan tanggal SO; nilai dari invoice Sales yang terhubung.", columns: [
      { key: "month", label: "Bulan" }, { key: "orders", label: "Total SO", format: "number" }, { key: "completed", label: "Selesai", format: "number" }, { key: "canceled", label: "Batal", format: "number" },
      ...(c.financial ? [{ key: "value", label: "Nilai invoice", format: "money" as const }, { key: "paid", label: "Terbayar", format: "money" as const }, { key: "outstanding", label: "Outstanding", format: "money" as const }, { key: "rate", label: "% tertagih", format: "percent" as const }] : []),
    ], rows: summary, empty: "Belum ada job order pada tahun ini." },
    { key: "toBill", title: "Perlu ditagih (selesai, invoice belum terbit)", description: "Aging = hari sejak tanggal selesai.", columns: [
      { key: "number", label: "Job order" }, { key: "so", label: "No. SO" }, { key: "client", label: "Klien" }, { key: "service", label: "Layanan" }, { key: "finish", label: "Selesai", format: "date" },
      { key: "aging", label: "Aging (hari)", format: "number" }, { key: "docs", label: "Dokumen kurang" }, { key: "stage", label: "Tahap" },
    ], ...limited(toBillRows), empty: "Tidak ada job selesai yang belum ditagih." },
    { key: "billing", title: "Penagihan & pembayaran job", columns: [
      { key: "number", label: "Job order" }, { key: "so", label: "No. SO" }, { key: "invoice", label: "No. invoice" }, { key: "client", label: "Klien" },
      ...(c.financial ? [{ key: "value", label: "Nilai", format: "money" as const }, { key: "paid", label: "Terbayar", format: "money" as const }, { key: "outstanding", label: "Outstanding", format: "money" as const }] : []),
      { key: "invoiceDate", label: "Tgl invoice", format: "date" }, { key: "due", label: "Jatuh tempo", format: "date" }, { key: "dueBasis", label: "Dasar jatuh tempo" },
      { key: "status", label: "Status" }, { key: "daysLate", label: "Hari terlambat", format: "number" }, { key: "paidBasis", label: "Sumber pembayaran" },
    ], ...limited(billedRows), empty: "Belum ada job order yang terhubung ke invoice Sales." },
    { key: "crosscheck", title: "Cek silang lembar pemantauan vs ERP", description: "Hanya baris dengan perbedaan; nilai lembar dari impor lembar pemantauan.", columns: [
      { key: "number", label: "Job order" }, { key: "so", label: "No. SO" }, { key: "invoice", label: "No. invoice" }, { key: "notes", label: "Perbedaan" },
    ], ...limited(crossRows), empty: "Tidak ada perbedaan antara lembar pemantauan dan ERP." },
    { key: "issues", title: "Cek kelengkapan data job", columns: [
      { key: "number", label: "Job order" }, { key: "so", label: "No. SO" }, { key: "client", label: "Klien" }, { key: "status", label: "Status" }, { key: "issues", label: "Perlu dilengkapi" },
    ], ...limited(issueRows), empty: "Data job order lengkap." },
    { key: "distribution", title: `Distribusi ${c.month}`, columns: [{ key: "group", label: "Kelompok" }, { key: "item", label: "Kategori" }, { key: "count", label: "Jumlah", format: "number" }, { key: "share", label: "%", format: "percent" }], rows: distribution, empty: "Belum ada job order pada bulan ini." },
    { key: "register", title: `Register job order ${c.month}`, columns: [
      { key: "number", label: "Job order" }, { key: "soDate", label: "Tgl SO", format: "date" }, { key: "so", label: "No. SO" }, { key: "client", label: "Klien" }, { key: "category", label: "Kategori" },
      { key: "service", label: "Layanan" }, { key: "booking", label: "Pengerjaan", format: "date" }, { key: "finish", label: "Selesai", format: "date" }, { key: "crew", label: "Petugas", format: "number" },
      { key: "status", label: "Status pekerjaan" }, { key: "billing", label: "Penagihan" }, { key: "record", label: "Dokumen" },
    ], ...limited(register), empty: "Belum ada job order pada bulan ini." },
  ];
  const notes = [
    "Alur: SO → pekerjaan → instruksi penagihan (dokumen GC ceklis, job report, fuel form, fuel recap, SO, dokumentasi) → diterima Finance → invoice Sales ditautkan saat finalisasi. Pembayaran mengikuti penerimaan di ERP.",
    ...(imported ? [`${imported} job berasal dari impor lembar pemantauan dan belum diverifikasi; buka dokumen, periksa, lalu simpan dengan catatan verifikasi.`] : []),
    ...(unrecorded.length ? [`${unrecorded.length} job mencantumkan nomor invoice yang belum tercatat di Sales ERP; catat atau impor invoice tersebut agar pembayaran dapat dipantau.`] : []),
    ...(rows.some((r) => r.inv && !r.due) ? ["Sebagian invoice belum memiliki jatuh tempo (invoice impor tanpa termin klien); status terlambat tidak dinilai untuk invoice tersebut. Isi termin pembayaran klien atau termin job."] : []),
  ];
  return { cards, sections, notes };
}
