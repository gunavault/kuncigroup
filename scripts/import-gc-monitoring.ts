// Imports the GC job monitoring workbook ("Laporan Pemantauan": SO, pekerjaan, dokumen, invoice & pembayaran)
// as IMPORTED job orders (module "jobs"). Dry run by default; idempotent by source key (SO number, else
// quotation number). Nothing is posted or verified: every row stays IMPORTED until a user reviews it.
//   node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/import-gc-monitoring.ts --file <workbook.xlsx> [--company KCG] [--apply] [--report outputs/…json]
// Rules:
// - the issuing company follows the invoice prefix (KCG/…, KBA/…) or quotation prefix (L-KBA-…), else --company;
// - the client is the customer of the matched ERP invoice, else a unique exact name match, else left empty;
// - date cells are dates; text dates are read as D/M/Y and kept raw with an issue when invalid (never guessed);
// - sheet invoice/payment values are stored as source evidence (source*) for the cross-check, never as ERP truth;
// - the payment term in days comes from the workbook's dashboard input ("Termin Bayar (hari)").
// Prints counts and row numbers only (no client names, phone numbers or addresses).
import ExcelJS from "exceljs";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { Prisma } from "@prisma/client";
import { db } from "../src/lib/db";
import { normalizeName } from "../src/lib/commercial-terms";
import { crewSize, normalizePhone } from "../src/lib/operations/field-rules";

const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const file = arg("--file"), fallbackCompany = arg("--company") ?? "KCG", apply = process.argv.includes("--apply"), reportPath = arg("--report");
if (!file) throw new Error("Gunakan --file <workbook.xlsx>.");
if (reportPath && !/^(outputs|data|tmp)[\\/]/.test(reportPath)) throw new Error("Laporan rinci hanya boleh ditulis ke outputs/, data/ atau tmp/ (tidak masuk git).");
const ACTOR = "gc-monitoring-import";
const HEADERS: Record<string, string> = {
  A: "No", C: "No. Quotation", F: "SO No", G: "Kategori Client", H: "Client Name", I: "No. WhatsApp", J: "SO Date", L: "Booking Date (Tanggal Pengerjaan)",
  O: "Jenis Layanan", P: "Petugas", T: "Status GC", X: "GC Ceklis", AC: "Documentation", AG: "No. Invoice", AH: "Nilai Invoice (Rp)", AO: "Status Pembayaran",
};
const CATEGORY: Record<string, string> = { "agent properti": "AGENT_PROPERTY", "kunci properti": "KUNCI_PROPERTY", "new/ recomendation": "NEW_RECOMMENDATION", "new/recomendation": "NEW_RECOMMENDATION", "new/ recommendation": "NEW_RECOMMENDATION", member: "MEMBER", existing: "EXISTING", lanud: "LANUD", compliment: "COMPLIMENT" };
const SERVICE: Record<string, string> = { "general cleaning": "GENERAL_CLEANING", "gc + add on": "GC_ADD_ON", "add on / detailing": "ADD_ON_DETAILING", "cuci karpet": "CARPET", "sofa & kasur": "SOFA_MATTRESS", "man power": "MAN_POWER", "aircraft cleaning": "AIRCRAFT", "cuci poles mobil": "CAR_POLISH", survey: "SURVEY" };
const STATUS: Record<string, string> = { completed: "COMPLETED", "in progress": "IN_PROGRESS", "waiting progress": "WAITING", "not started": "NOT_STARTED", "canceled out": "CANCELED", cancelled: "CANCELED", canceled: "CANCELED" };
const MONTHS: Record<string, number> = { januari: 1, februari: 2, maret: 3, april: 4, mei: 5, juni: 6, juli: 7, agustus: 8, september: 9, oktober: 10, november: 11, desember: 12 };

type Cell = ExcelJS.CellValue;
const plain = (v: Cell): unknown => {
  if (v && typeof v === "object" && !(v instanceof Date)) {
    if ("result" in v) return (v as { result: unknown }).result ?? null;
    if ("richText" in v) return (v as { richText: { text: string }[] }).richText.map((t) => t.text).join("");
    if ("text" in v) return (v as { text: string }).text;
    if ("error" in v) return { error: (v as { error: string }).error };
  }
  return v;
};
const text = (v: Cell) => { const p = plain(v); return p === null || p === undefined || p instanceof Date || typeof p === "object" ? "" : String(p).trim(); };
const iso = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d && y >= 2020 && y <= 2035 ? t.toISOString().slice(0, 10) : null; };
/** A date cell, or a D/M/Y (or "28 November 2026") text date; invalid values are reported, never guessed. */
function dateOf(v: Cell, label: string, issues: string[]) {
  const p = plain(v);
  if (p === null || p === undefined || p === "") return null;
  if (p instanceof Date) { const d = iso(p.getUTCFullYear(), p.getUTCMonth() + 1, p.getUTCDate()); if (!d) issues.push(`${label} di luar rentang: ${p.toISOString().slice(0, 10)}`); return d; }
  const s = String(p).trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (m) { const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]); const d = iso(y, Number(m[2]), Number(m[1])); if (!d) issues.push(`${label} tidak valid: ${s}`); return d; }
  m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (m && MONTHS[m[2].toLowerCase()]) { const d = iso(Number(m[3]), MONTHS[m[2].toLowerCase()], Number(m[1])); if (!d) issues.push(`${label} tidak valid: ${s}`); return d; }
  if (s !== "0") issues.push(`${label} tidak dikenali: ${s}`);
  return null;
}
const money = (v: Cell) => { const p = plain(v); if (typeof p === "number") return p; const s = String(p ?? "").replace(/[^\d.-]/g, ""); return s && s !== "-" && Number.isFinite(Number(s)) ? Number(s) : null; };

async function main() {
  const bytes = readFileSync(file!), sha256 = createHash("sha256").update(bytes).digest("hex");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes as unknown as ArrayBuffer);
  const ws = wb.getWorksheet("Laporan Pemantauan");
  if (!ws) throw new Error('Lembar "Laporan Pemantauan" tidak ditemukan.');
  for (const [col, title] of Object.entries(HEADERS)) if (text(ws.getCell(`${col}2`).value) !== title) throw new Error(`Tata letak berubah: kolom ${col} bukan "${title}" (tertulis "${text(ws.getCell(`${col}2`).value)}").`);
  const dash = wb.getWorksheet("Dashboard");
  // The term input sits to the right of its (merged) label on the dashboard row.
  let termDays: number | null = null;
  if (dash) for (let col = 1; col <= 20 && termDays === null; col++) if (/Termin Bayar/i.test(text(dash.getRow(5).getCell(col).value)))
    for (let next = col + 1; next <= col + 4; next++) { const v = plain(dash.getRow(5).getCell(next).value); if (typeof v === "number") { termDays = v; break; } }

  const companies = new Map((await db.company.findMany({ select: { id: true, code: true } })).map((c) => [c.code, c.id]));
  const companyOf = (invoice: string, quotation: string) => {
    const m = invoice.match(/^([A-Z]{3})\//) ?? quotation.match(/^L-([A-Z]{3})-/);
    return m && companies.has(m[1]) ? companies.get(m[1])! : companies.get(fallbackCompany) ?? fallbackCompany;
  };
  const rows: { row: number; no: number; companyId: string; sourceKey: string; date: string; title: string; data: Record<string, unknown>; issues: string[]; invoiceId?: string }[] = [];
  const skipped: { row: number; reason: string }[] = [];
  for (let r = 3; r <= ws.rowCount; r++) {
    const no = plain(ws.getCell(`A${r}`).value);
    if (typeof no !== "number") continue;
    const issues: string[] = [];
    const so = text(ws.getCell(`F${r}`).value), quotation = text(ws.getCell(`C${r}`).value), client = text(ws.getCell(`H${r}`).value);
    if (!so && !quotation && !client) { skipped.push({ row: r, reason: "baris kosong" }); continue; }
    let invoice = text(ws.getCell(`AG${r}`).value);
    if (/^(compliment|–|-)$/i.test(invoice)) invoice = "";
    const companyId = companyOf(invoice, quotation);
    const soDate = dateOf(ws.getCell(`J${r}`).value, "Tgl SO", issues), quotationDate = dateOf(ws.getCell(`D${r}`).value, "Tgl quotation", issues);
    const bookingDate = dateOf(ws.getCell(`L${r}`).value, "Tgl pengerjaan", issues);
    const date = soDate ?? quotationDate ?? bookingDate;
    if (!date) { skipped.push({ row: r, reason: "tanpa tanggal SO, quotation maupun pengerjaan" }); continue; }
    const category = CATEGORY[text(ws.getCell(`G${r}`).value).toLowerCase()] ?? null;
    if (!category) issues.push(`Kategori klien tidak dikenal: ${text(ws.getCell(`G${r}`).value) || "(kosong)"}`);
    const service = SERVICE[text(ws.getCell(`O${r}`).value).toLowerCase()] ?? null;
    if (!service) issues.push(`Jenis layanan tidak dikenal: ${text(ws.getCell(`O${r}`).value) || "(kosong)"}`);
    const status = STATUS[text(ws.getCell(`T${r}`).value).toLowerCase()] ?? null;
    if (!status) issues.push("Status pekerjaan kosong/tidak dikenal");
    const crew = text(ws.getCell(`P${r}`).value), crewCount = money(ws.getCell(`Q${r}`).value) ?? (crewSize(crew) || null);
    const mark = (col: string) => /^x$/i.test(text(ws.getCell(`${col}${r}`).value));
    const sourceKey = `gc-monitoring:${companyId}:${so ? `SO-${so}` : quotation ? `Q-${quotation}` : `ROW-${no}`}`;
    const data: Record<string, unknown> = {
      clientName: client, contactPhone: normalizePhone(text(ws.getCell(`I${r}`).value)) ?? "", clientCategory: category, serviceType: service,
      quotationRef: quotation, quotationDate, quotationValue: money(ws.getCell(`E${r}`).value), soNumber: so,
      woDate: dateOf(ws.getCell(`K${r}`).value, "Tgl WO", issues), bookingDate, finishDate: dateOf(ws.getCell(`R${r}`).value, "Tgl selesai", issues),
      description: text(ws.getCell(`M${r}`).value), address: text(ws.getCell(`N${r}`).value), crew, crewCount, jobStatus: status,
      statusNote: [text(ws.getCell(`U${r}`).value), text(ws.getCell(`AR${r}`).value)].filter(Boolean).join(" · "),
      docChecklist: mark("X"), docJobReport: mark("Y"), docFuelForm: mark("Z"), docFuelRecap: mark("AA"), docSo: mark("AB"), docPhotos: mark("AC"),
      docContract: mark("AD"), docQuotation: mark("AE"), docOther: text(ws.getCell(`AF${r}`).value),
      invoiceNumber: invoice, paymentTermDays: termDays,
      sourceInstructionDate: dateOf(ws.getCell(`V${r}`).value, "Tgl instruksi", issues), sourceInvoiceValue: money(ws.getCell(`AH${r}`).value),
      sourceInvoiceDate: dateOf(ws.getCell(`AI${r}`).value, "Tgl invoice", issues), sourceInvoiceSentDate: dateOf(ws.getCell(`AJ${r}`).value, "Tgl kirim invoice", issues),
      sourcePaidDate: dateOf(ws.getCell(`AL${r}`).value, "Tgl bayar", issues), sourcePaymentMethod: text(ws.getCell(`AM${r}`).value), sourcePaidAmount: money(ws.getCell(`AN${r}`).value),
      sourcePaymentStatus: text(ws.getCell(`AO${r}`).value), sourceOutstanding: money(ws.getCell(`AP${r}`).value),
      sourceDataCheck: text(ws.getCell(`AS${r}`).value), sourceCorrectionNote: text(ws.getCell(`AT${r}`).value),
      sourceRow: `Laporan Pemantauan!A${r}`, sourceFile: basename(file!), sourceSha256: sha256.slice(0, 16), sourceVerification: "PENDING",
    };
    if (data.finishDate && bookingDate && String(data.finishDate) < bookingDate) issues.push(`Tgl selesai ${data.finishDate} sebelum tgl pengerjaan ${bookingDate} (cek format tanggal)`);
    data.sourceDateIssues = issues.filter((i) => /^Tgl/.test(i));
    rows.push({ row: r, no, companyId, sourceKey, date, title: `${so ? `SO ${so}` : `Quotation ${quotation}`} · ${text(ws.getCell(`O${r}`).value) || text(ws.getCell(`M${r}`).value) || "Job order"}`.slice(0, 250), data, issues });
  }

  // Links: invoice by ERP number / source invoice number / title prefix; client from the invoice, else unique name.
  const ids = [...new Set(rows.map((r) => r.companyId))];
  const [sales, partners, existing] = await Promise.all([
    db.businessRecord.findMany({ where: { companyId: { in: ids }, module: "sales", status: { notIn: ["CANCELLED", "REJECTED"] } }, select: { id: true, companyId: true, number: true, title: true, data: true } }),
    db.masterRecord.findMany({ where: { companyId: { in: ids }, kind: "PARTNER" }, select: { id: true, companyId: true, name: true } }),
    db.businessRecord.findMany({ where: { sourceKey: { in: rows.map((r) => r.sourceKey) } }, select: { sourceKey: true } }),
  ]);
  const have = new Set(existing.map((e) => e.sourceKey));
  const counts = { rows: rows.length, skipped: skipped.length, create: 0, existing: 0, duplicateKeys: 0, invoiceMatched: 0, invoiceMissing: 0, partnerFromInvoice: 0, partnerByName: 0, partnerMissing: 0, valueDifferences: 0, rowsWithIssues: 0, byCompany: {} as Record<string, number> };
  const seen = new Set<string>();
  for (const r of rows) {
    if (seen.has(r.sourceKey)) { r.sourceKey = `${r.sourceKey}:ROW-${r.no}`; counts.duplicateKeys++; }
    seen.add(r.sourceKey);
    const invoiceNo = String(r.data.invoiceNumber);
    const hits = invoiceNo ? sales.filter((s) => s.companyId === r.companyId && (s.number === invoiceNo || s.title === invoiceNo || s.title.startsWith(`${invoiceNo} `) || (s.data as Record<string, unknown>)?.originalInvoiceNumber === invoiceNo)) : [];
    const invoice = hits.length === 1 ? hits[0] : null;
    if (invoiceNo) { if (invoice) counts.invoiceMatched++; else { counts.invoiceMissing++; r.issues.push(hits.length > 1 ? "No. invoice cocok dengan lebih dari satu invoice" : "No. invoice tidak ditemukan di Sales"); } }
    const fromInvoice = String((invoice?.data as Record<string, unknown> | undefined)?.partnerId ?? "");
    const byName = partners.filter((p) => p.companyId === r.companyId && normalizeName(p.name) === normalizeName(r.data.clientName) && normalizeName(r.data.clientName));
    if (fromInvoice) { r.data.partnerId = fromInvoice; counts.partnerFromInvoice++; }
    else if (byName.length === 1) { r.data.partnerId = byName[0].id; counts.partnerByName++; }
    else { counts.partnerMissing++; r.issues.push("Klien belum dipadankan ke master partner"); }
    r.invoiceId = invoice?.id;
    if (r.issues.length) counts.rowsWithIssues++;
    if (have.has(r.sourceKey)) counts.existing++; else { counts.create++; counts.byCompany[r.companyId] = (counts.byCompany[r.companyId] ?? 0) + 1; }
  }
  // Sheet invoice values that differ from the ERP invoice (cross-check, reported by row).
  const amounts = new Map((await db.businessRecord.findMany({ where: { id: { in: rows.map((r) => r.invoiceId).filter((x): x is string => !!x) } }, select: { id: true, amount: true } })).map((s) => [s.id, Number(s.amount)]));
  for (const r of rows) if (r.invoiceId && typeof r.data.sourceInvoiceValue === "number" && Math.abs((amounts.get(r.invoiceId) ?? NaN) - (r.data.sourceInvoiceValue as number)) >= 0.01) { counts.valueDifferences++; r.issues.push("Nilai invoice lembar berbeda dengan ERP"); }

  const report = { mode: apply ? "APPLY" : "DRY_RUN", file: basename(file!), sha256: sha256.slice(0, 16), termDays, counts, skipped, issues: rows.filter((r) => r.issues.length).map((r) => ({ row: r.row, issues: r.issues })) };
  if (reportPath) writeFileSync(resolve(reportPath), JSON.stringify(report, null, 2));
  if (!apply) { console.log(JSON.stringify({ ...report, issues: `${report.issues.length} baris bercatatan${reportPath ? ` (rinci di ${reportPath})` : ""}` }, null, 2)); return; }

  const created: string[] = [];
  for (const companyId of [...new Set(rows.map((r) => r.companyId))]) {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM companies WHERE id=${companyId} FOR UPDATE`;
      const fileId = `gc-monitoring-${sha256.slice(0, 16)}-${companyId}`;
      await tx.sourceFile.upsert({ where: { id: fileId }, create: { id: fileId, companyId, name: basename(file!), mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", path: `Unggahan pengguna / ${basename(file!)}`, url: "", sha256, status: "IMPORTED", rowCount: rows.filter((r) => r.companyId === companyId).length, notes: JSON.stringify({ sheet: "Laporan Pemantauan", termDays }) }, update: { status: "IMPORTED" } });
      for (const r of rows.filter((x) => x.companyId === companyId && !have.has(x.sourceKey))) {
        const number = `IMP-${companyId}-JOB-${createHash("sha1").update(r.sourceKey).digest("hex").slice(0, 12).toUpperCase()}`;
        await tx.businessRecord.create({ data: { companyId, module: "jobs", number, title: r.title, date: new Date(`${r.date}T00:00:00Z`), status: "IMPORTED", actorId: ACTOR, sourceKey: r.sourceKey, sourceFileId: fileId, sourceRow: `Laporan Pemantauan!A${r.row}`, data: r.data as Prisma.InputJsonValue } });
        created.push(number);
      }
      await tx.auditEvent.create({ data: { companyId, actorId: ACTOR, action: "GC_MONITORING_IMPORTED", entityId: fileId, details: { file: basename(file!), sha256: sha256.slice(0, 16), created: created.length, counts } } });
    }, { timeout: 60000 });
  }
  console.log(JSON.stringify({ ...report, issues: `${report.issues.length} baris bercatatan`, result: "DIIMPOR", created: created.length }, null, 2));
}
main().finally(() => db.$disconnect());
