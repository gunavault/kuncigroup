/**
 * Pure rules of the v13 field operations, safe for client components (no database or server imports):
 * inspection checklists and scores, report periods, equipment readiness and the field approval roles.
 */
import type { Role } from "@prisma/client";
import { equipmentStatusLabels, jobDocumentLabels } from "./registry";

const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));
const object = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export const DEFAULT_AREA_TARGET = 90; // KPI CLN-01 master minimum
const round2 = (n: number) => Math.round(n * 100) / 100;
/** Calendar date in WIB (UTC+7), the business day of every Kunci site. */
export const wibDate = (d: Date) => new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 10);
export const isIsoDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// ---------------------------------------------------------------- inspection checklists
export type ChecklistItem = { item: string; weight: number };
export type ChecklistResult = ChecklistItem & { pass: boolean };

/** One item per line, optional weight 1–10 after "=" ("Lantai bersih = 2"); 1–60 unique items. */
export function parseChecklistItems(text: unknown): ChecklistItem[] {
  const rows = str(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!rows.length || rows.length > 60) throw new Error("Checklist wajib berisi 1–60 butir pemeriksaan.");
  const items = rows.map((row) => {
    const m = row.match(/^(.*?)\s*=\s*(\d{1,3})$/);
    const item = (m ? m[1] : row).trim(), weight = m ? Number(m[2]) : 1;
    if (item.length < 3 || item.length > 200) throw new Error(`Butir checklist "${item.slice(0, 40)}" wajib 3–200 karakter.`);
    if (!Number.isInteger(weight) || weight < 1 || weight > 10) throw new Error(`Bobot butir "${item.slice(0, 40)}" harus 1–10.`);
    return { item, weight };
  });
  const keys = items.map((i) => i.item.toLowerCase());
  if (new Set(keys).size !== keys.length) throw new Error("Butir checklist tidak boleh berulang.");
  return items;
}

/** Scores pass/fail answers against the master checklist: every master item once, weights from the master. */
export function scoreChecklist(template: ChecklistItem[], input: unknown) {
  if (!Array.isArray(input) || !input.length) throw new Error("Nilai setiap butir checklist (Lulus/Gagal) sebelum menyimpan inspeksi.");
  const given = new Map<string, boolean>();
  for (const row of input) {
    const r = object(row), item = str(r.item).trim().toLowerCase();
    if (typeof r.pass !== "boolean") throw new Error(`Hasil butir "${str(r.item).slice(0, 40)}" wajib Lulus atau Gagal.`);
    if (given.has(item)) throw new Error("Butir checklist dinilai lebih dari sekali.");
    given.set(item, r.pass);
  }
  const results: ChecklistResult[] = template.map((t) => {
    const pass = given.get(t.item.toLowerCase());
    if (pass === undefined) throw new Error(`Butir "${t.item.slice(0, 60)}" belum dinilai.`);
    return { ...t, pass };
  });
  if (given.size !== template.length) throw new Error("Hasil checklist memuat butir di luar master checklist. Muat ulang checklist.");
  const total = results.reduce((s, r) => s + r.weight, 0);
  const passed = results.reduce((s, r) => s + (r.pass ? r.weight : 0), 0);
  return { results, total, passed };
}

export function points(v: unknown, label: string) {
  const n = Number(v);
  if (str(v).trim() === "" || !Number.isInteger(n) || n < 0 || n > 10000) throw new Error(`${label} wajib bilangan bulat 0–10.000.`);
  return n;
}
/** Score in % with two decimals: passed ÷ total × 100 (KPI CLN-01 formula). */
export function inspectionScore(total: number, passed: number) {
  if (!(total > 0) || passed < 0 || passed > total) throw new Error("Poin lulus harus antara 0 dan total poin (total > 0).");
  return round2((passed / total) * 100);
}
export const areaTarget = (area: Record<string, unknown>) => {
  const t = Number(area.targetScore);
  return str(area.targetScore).trim() !== "" && Number.isFinite(t) && t > 0 && t <= 100 ? t : DEFAULT_AREA_TARGET;
};

// ---------------------------------------------------------------- operational reports
export type ReportFrequency = "DAILY" | "WEEKLY" | "MONTHLY";
/** Normalizes a report period: daily = one day, weekly = Monday–Sunday, monthly = 1st – last day. */
export function reportPeriod(frequency: string, start: string) {
  if (!isIsoDate(start)) throw new Error("Awal periode laporan tidak valid.");
  if (frequency === "DAILY") return { start, end: start };
  if (frequency === "WEEKLY") {
    if (new Date(`${start}T00:00:00Z`).getUTCDay() !== 1) throw new Error("Laporan mingguan dimulai hari Senin.");
    return { start, end: addDays(start, 6) };
  }
  if (frequency === "MONTHLY") {
    if (!start.endsWith("-01")) throw new Error("Laporan bulanan dimulai tanggal 1.");
    const d = new Date(`${start}T00:00:00Z`);
    return { start, end: new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10) };
  }
  throw new Error("Frekuensi laporan tidak dikenal.");
}
export const reportDueDate = (periodEnd: string, dueDays: number) => addDays(periodEnd, dueDays);
/** Report periods that start within [from, to] (inclusive), aligned to the frequency. */
export function reportSlots(frequency: string, from: string, to: string) {
  const slots: { start: string; end: string }[] = [];
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) return slots;
  let cursor = from;
  if (frequency === "WEEKLY") while (new Date(`${cursor}T00:00:00Z`).getUTCDay() !== 1) cursor = addDays(cursor, 1);
  if (frequency === "MONTHLY" && !cursor.endsWith("-01")) {
    const d = new Date(`${cursor}T00:00:00Z`);
    cursor = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
  }
  while (cursor <= to && slots.length < 400) {
    const p = reportPeriod(frequency, cursor);
    slots.push(p);
    cursor = addDays(p.end, 1);
  }
  return slots;
}

// ---------------------------------------------------------------- equipment
/** Readiness status of an asset: the explicit status, else the source register condition text. */
export function equipmentStatus(data: Record<string, unknown>): string | null {
  const explicit = str(data.equipmentStatus);
  if (explicit in equipmentStatusLabels) return explicit;
  const c = str(data.condition).trim().toLowerCase();
  if (["good", "baik", "baru", "bagus", "siap pakai"].includes(c)) return "READY";
  if (["needs_service", "perlu servis", "perlu perbaikan", "rusak ringan"].includes(c)) return "NEEDS_SERVICE";
  if (["damaged", "rusak", "rusak berat"].includes(c)) return "DAMAGED";
  return null;
}
export const handoverStatus: Record<string, string> = { GOOD: "READY", DAMAGED: "DAMAGED", NEEDS_SERVICE: "NEEDS_SERVICE" };
/** Units on an asset row (a register row may group several units). */
export const assetUnits = (data: Record<string, unknown>) => {
  const n = Number(data.quantity);
  return str(data.quantity).trim() !== "" && Number.isFinite(n) && n > 0 ? n : 1;
};

// ---------------------------------------------------------------- roles
/** Field documents are verified by operations (Supervisor and above), not by Finance or HR. */
export const fieldVerifiedModules = new Set(["issues", "site-reports"]);
export const approverRoles = (module: string): Role[] =>
  fieldVerifiedModules.has(module) ? ["ADMIN", "MANAGER", "SUPERVISOR"] : module === "jobs" ? ["ADMIN", "MANAGER", "FINANCE"] : ["ADMIN", "MANAGER", "FINANCE", "HR"];
/** Field documents a Supervisor may complete for the staff who raised them (progress, response, resolution). */
export const supervisorEditableModules = new Set(["issues", "site-reports", "jobs"]);
/** Modules HR may create, approve and post (in addition to reading). */
export const hrModules = ["attendances", "timesheets", "shifts", "deployments"];
export const issueHandlerRoles: Role[] = ["ADMIN", "MANAGER", "SUPERVISOR"];

// ---------------------------------------------------------------- job orders (GC & on-call services)
export const REQUIRED_JOB_DOCUMENTS = Object.keys(jobDocumentLabels);
/** Crew size from a list of names separated by commas or semicolons (as the GC monitoring sheet counts). */
export const crewSize = (crew: unknown) => {
  const s = str(crew).trim();
  return s ? s.split(/[;,]/).filter((x) => x.trim()).length : 0;
};
/** Digits of a phone number in the 62… form; null when there are no digits. */
export function normalizePhone(v: unknown) {
  let d = str(v).replace(/\D/g, "");
  if (!d || /^0+$/.test(d)) return null;
  if (d.startsWith("0")) d = "62" + d.slice(1);
  return d;
}
/** Contact check of the monitoring sheet: empty, or fewer than 12 digits ("kurang digit"). */
export function phoneIssue(v: unknown) {
  const d = normalizePhone(v);
  if (!d) return "No. WA kosong";
  if (d.length < 12) return "No. WA kurang digit (cek)";
  if (d.length > 15 || !d.startsWith("62")) return "No. WA tidak berformat 62… (cek)";
  return null;
}
export const missingJobDocuments = (d: Record<string, unknown>) => REQUIRED_JOB_DOCUMENTS.filter((k) => d[k] !== true).map((k) => jobDocumentLabels[k]);

export type JobBillingInput = {
  clientCategory: string; jobStatus: string; recordStatus: string; finishDate: string | null;
  invoice: { amount: number; paid: number | null; date: string; dueDate: string | null } | null;
  /** Invoice number written on the job; when it cannot be found in Sales the invoice exists but is unrecorded. */
  invoiceNumber?: string;
};
export type JobBillingStatus = "COMPLIMENTARY" | "CANCELED" | "TO_BILL" | "NOT_BILLED" | "UNRECORDED" | "PAID" | "OVERDUE" | "PARTIAL" | "PENDING";
export const jobBillingLabels: Record<JobBillingStatus, string> = {
  COMPLIMENTARY: "Komplimen", CANCELED: "Dibatalkan", TO_BILL: "Perlu ditagih (invoice belum terbit)", NOT_BILLED: "Belum ditagih",
  UNRECORDED: "Invoice belum tercatat di Sales ERP",
  PAID: "Lunas", OVERDUE: "Lewat jatuh tempo", PARTIAL: "Dibayar sebagian", PENDING: "Menunggu pembayaran",
};
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
/**
 * Billing status of a job, following the GC monitoring sheet: complimentary and cancelled jobs are not
 * billed; finished jobs without an invoice must be billed (aging since the finish date); invoiced jobs are
 * paid, partially paid, pending or overdue against the due date. Without a known due date a job is never
 * called overdue, and an unknown paid amount is never treated as paid.
 */
export function jobBilling(j: JobBillingInput, today: string) {
  if (j.clientCategory === "COMPLIMENT") return { status: "COMPLIMENTARY" as JobBillingStatus, outstanding: null, daysLate: null, aging: null };
  if (j.jobStatus === "CANCELED" || j.recordStatus === "CANCELLED") return { status: "CANCELED" as JobBillingStatus, outstanding: null, daysLate: null, aging: null };
  if (!j.invoice && str(j.invoiceNumber).trim()) return { status: "UNRECORDED" as JobBillingStatus, outstanding: null, daysLate: null, aging: null };
  if (!j.invoice) {
    const ready = ["COMPLETED", "WAITING"].includes(j.jobStatus);
    return { status: (ready ? "TO_BILL" : "NOT_BILLED") as JobBillingStatus, outstanding: null, daysLate: null, aging: ready && j.finishDate && j.finishDate <= today ? daysBetween(j.finishDate, today) : null };
  }
  const paid = j.invoice.paid ?? 0, outstanding = Math.round((j.invoice.amount - paid) * 100) / 100;
  if (j.invoice.paid !== null && paid >= j.invoice.amount) return { status: "PAID" as JobBillingStatus, outstanding: 0, daysLate: null, aging: null };
  if (j.invoice.dueDate && j.invoice.dueDate < today) return { status: "OVERDUE" as JobBillingStatus, outstanding, daysLate: daysBetween(j.invoice.dueDate, today), aging: null };
  return { status: (paid > 0 ? "PARTIAL" : "PENDING") as JobBillingStatus, outstanding, daysLate: null, aging: null };
}
/** Data completeness checks of a job (the sheet's "Cek Kelengkapan Data"), as readable issues. */
export function jobDataIssues(d: Record<string, unknown>, recordStatus: string, today: string, contact: unknown) {
  if (recordStatus === "CANCELLED") return [];
  const status = str(d.jobStatus), canceled = status === "CANCELED";
  const issues = [
    !str(d.soNumber) && !canceled ? "SO No kosong" : "",
    !str(d.partnerId) ? "Klien belum dipadankan ke master partner" : "",
    !canceled ? phoneIssue(contact) ?? "" : "",
    !canceled && !str(d.crew) && !(Number(d.crewCount) > 0) ? "Petugas kosong" : "",
    !status ? "Status pekerjaan kosong" : "",
    ["NOT_STARTED", "IN_PROGRESS"].includes(status) && str(d.bookingDate) && str(d.bookingDate) < today ? "Status belum diperbarui (tanggal pengerjaan sudah lewat)" : "",
    ["COMPLETED", "WAITING"].includes(status) && !str(d.finishDate) ? "Tanggal selesai kosong" : "",
    str(d.finishDate) && str(d.bookingDate) && str(d.finishDate) < str(d.bookingDate) ? "Tanggal selesai sebelum tanggal pengerjaan" : "",
    status === "COMPLETED" && missingJobDocuments(d).length ? `Dokumen belum lengkap: ${missingJobDocuments(d).join(", ")}` : "",
    Array.isArray(d.sourceDateIssues) && d.sourceDateIssues.length ? `Tanggal sumber perlu dicek: ${(d.sourceDateIssues as unknown[]).map(str).join("; ")}` : "",
  ];
  return issues.filter(Boolean);
}
