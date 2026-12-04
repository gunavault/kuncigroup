/**
 * Field operations for the v13 monitoring modules: scored area inspections, area plotting, issues &
 * complaints with SLA stamps, operational report submission, personnel deployment and equipment status.
 * Pure rules are exported for tests; the transaction helpers are called by the engine (saveRecord,
 * transitionRecord, effects) so workflow, scoping and the audit trail stay in one place.
 * Server-side values (scores, SLA snapshots, submission and resolution stamps) are always recomputed or
 * written by the workflow; values sent by the client for those keys are discarded.
 */
import type { Role } from "@prisma/client";
import { authorizeCompany, AccessError, type Actor } from "../auth";
import { json, object, str, type Tx } from "./shared";

export * from "./field-rules";
import { isIsoDate, wibDate, parseChecklistItems, scoreChecklist, points, inspectionScore, areaTarget, reportPeriod, reportDueDate, issueHandlerRoles, crewSize, normalizePhone, missingJobDocuments } from "./field-rules";
const FUTURE_TOLERANCE = 5 * 60000;

// ---------------------------------------------------------------- helpers with the database
async function master(tx: Tx, companyId: string, kind: string, id: unknown, label: string) {
  const m = await tx.masterRecord.findFirst({ where: { id: str(id), companyId, kind, active: true } });
  if (!m) throw new Error(`${label} tidak ditemukan atau tidak aktif.`);
  return m;
}
async function attachmentGuard(tx: Tx, companyId: string, id: unknown) {
  if (str(id) && !(await tx.attachment.count({ where: { id: str(id), companyId } })))
    throw new Error("Lampiran harus diunggah pada perusahaan yang sama.");
}
async function areaOfProject(tx: Tx, companyId: string, areaId: unknown, projectId: unknown, message: string) {
  if (!str(areaId)) return null;
  const area = await master(tx, companyId, "AREA", areaId, "Area");
  if (str(projectId) && str(object(area.data).projectId) !== str(projectId)) throw new Error(message);
  return area;
}
/** The active checklist for an area type, else the general one; null when neither exists. */
export async function checklistFor(tx: Tx, companyId: string, areaType: string) {
  const rows = await tx.masterRecord.findMany({ where: { companyId, kind: "CHECKLIST", active: true }, orderBy: { code: "asc" } });
  return rows.find((r) => str(object(r.data).areaType) === areaType) ?? rows.find((r) => str(object(r.data).areaType) === "GENERAL") ?? null;
}
const COMPUTED: Record<string, string[]> = {
  quality: ["score", "targetScore", "areaType", "checklistTemplateId"],
  issues: ["slaResponseMinutes", "slaResolutionMinutes", "categoryName"],
  "site-reports": ["periodEnd", "dueDate", "frequency"],
  jobs: ["durationDays", "documentsMissing"],
};

/** Module rules applied when a draft is saved, after references were validated. */
export async function prepareFieldRecord(tx: Tx, s: { companyId: string; module: string; date: string }, data: Record<string, unknown>) {
  const { companyId, module } = s;
  for (const key of COMPUTED[module] ?? []) delete data[key];
  if (module === "quality") {
    const scored = ["checklistResults", "totalPoints", "passedPoints"].some((k) => data[k] !== undefined && data[k] !== "" && data[k] !== null);
    if (!str(data.areaId)) {
      if (scored) throw new Error("Pilih area untuk inspeksi kebersihan berskor.");
      if (!["PASS", "FAIL"].includes(str(data.result))) throw new Error("Hasil pemeriksaan wajib diisi.");
    } else {
      if (str(data.lotId)) throw new Error("Inspeksi area tidak digabung dengan QC lot bahan; buat dokumen terpisah.");
      const area = await areaOfProject(tx, companyId, data.areaId, data.projectId, "Area tidak berada pada proyek yang dipilih.");
      const ad = object(area!.data);
      data.projectId = str(ad.projectId);
      const template = await checklistFor(tx, companyId, str(ad.areaType));
      let total: number, passed: number;
      if (template) {
        const result = scoreChecklist(parseChecklistItems(object(template.data).items), data.checklistResults);
        data.checklistResults = result.results;
        data.checklistTemplateId = template.id;
        ({ total, passed } = result);
      } else {
        delete data.checklistResults;
        total = points(data.totalPoints, "Total poin maksimal");
        passed = points(data.passedPoints, "Poin lulus");
      }
      const score = inspectionScore(total, passed), target = areaTarget(ad);
      Object.assign(data, { totalPoints: total, passedPoints: passed, score, targetScore: target, areaType: str(ad.areaType), result: score >= target ? "PASS" : "FAIL" });
      for (const key of ["temperature", "minimum", "maximum"]) if (str(data[key]) !== "") throw new Error("Inspeksi area tidak memakai pengukuran suhu.");
    }
    await attachmentGuard(tx, companyId, data.attachmentId);
  }
  if (module === "shifts" || module === "deployments")
    await areaOfProject(tx, companyId, data.areaId, data.projectId, module === "shifts" ? "Area plotting harus berada pada proyek sif yang sama." : "Area harus berada pada site tujuan.");
  if (module === "inventory" && data.operation === "ISSUE" && !str(data.projectId) && str(data.warehouseId)) {
    const warehouse = await tx.masterRecord.findFirst({ where: { id: str(data.warehouseId), companyId, kind: "WAREHOUSE" } });
    const projectId = str(object(warehouse?.data).projectId);
    if (projectId && (await tx.masterRecord.count({ where: { id: projectId, companyId, kind: "PROJECT", active: true } }))) data.projectId = projectId;
  }
  if (module === "issues") {
    const reported = Date.parse(str(data.reportedAt));
    if (!Number.isFinite(reported)) throw new Error("Waktu laporan diterima tidak valid.");
    if (reported > Date.now() + FUTURE_TOLERANCE) throw new Error("Waktu laporan diterima tidak boleh di masa depan.");
    if (wibDate(new Date(reported)) !== s.date) throw new Error("Tanggal transaksi harus sama dengan tanggal laporan diterima (WIB).");
    await areaOfProject(tx, companyId, data.areaId, data.projectId, "Area tidak berada pada proyek issue.");
    const category = await master(tx, companyId, "ISSUE_CATEGORY", data.categoryId, "Kategori issue");
    const cd = object(category.data);
    Object.assign(data, { slaResponseMinutes: Number(cd.responseMinutes), slaResolutionMinutes: Number(cd.resolutionMinutes), categoryName: category.name });
    if (str(data.description).trim().length < 10) throw new Error("Uraian issue minimal 10 karakter.");
    await attachmentGuard(tx, companyId, data.attachmentId);
  }
  if (module === "jobs") {
    for (const [key, label] of [["bookingDate", "Tanggal pengerjaan"], ["finishDate", "Tanggal selesai"], ["woDate", "Tanggal WO"], ["quotationDate", "Tanggal quotation"]] as const)
      if (str(data[key]) && !isIsoDate(str(data[key]))) throw new Error(`${label} tidak valid.`);
    if (str(data.finishDate) && str(data.finishDate) < str(data.bookingDate)) throw new Error("Tanggal selesai tidak boleh sebelum tanggal pengerjaan.");
    if (str(data.finishDate) && str(data.finishDate) > wibDate(new Date())) throw new Error("Tanggal selesai tidak boleh di masa depan.");
    if (str(data.contactPhone)) {
      const phone = normalizePhone(data.contactPhone);
      if (!phone || phone.length < 9 || phone.length > 15) throw new Error("No. WhatsApp kontak tidak valid.");
      data.contactPhone = phone;
    }
    if (str(data.crewCount) !== "" && (!Number.isInteger(Number(data.crewCount)) || Number(data.crewCount) < 0 || Number(data.crewCount) > 1000)) throw new Error("Jumlah petugas harus bilangan bulat 0–1.000.");
    if (str(data.crewCount) === "" && crewSize(data.crew)) data.crewCount = crewSize(data.crew);
    for (const [key, label] of [["quotationValue", "Nilai quotation"], ["paymentTermDays", "Termin bayar"]] as const)
      if (str(data[key]) !== "" && !(Number(data[key]) >= 0 && Number(data[key]) <= (key === "paymentTermDays" ? 365 : 1e13))) throw new Error(`${label} tidak valid.`);
    if (str(data.description).trim().length < 3) throw new Error("Deskripsi pekerjaan minimal 3 karakter.");
    data.invoiceNumber = str(data.invoiceNumber).trim();
    if (str(data.finishDate)) data.durationDays = Math.round((Date.parse(`${str(data.finishDate)}T00:00:00Z`) - Date.parse(`${str(data.bookingDate)}T00:00:00Z`)) / 86400000) + 1;
    data.documentsMissing = missingJobDocuments(data);
    await attachmentGuard(tx, companyId, data.attachmentId);
  }
  if (module === "site-reports") {
    const type = await master(tx, companyId, "REPORT_TYPE", data.reportTypeId, "Jenis laporan");
    const project = await master(tx, companyId, "PROJECT", data.projectId, "Proyek");
    const td = object(type.data);
    if (str(td.projectId) && str(td.projectId) !== project.id) throw new Error("Jenis laporan ini khusus untuk proyek lain.");
    if (str(td.cluster) && str(object(project.data).cluster) !== str(td.cluster)) throw new Error("Jenis laporan ini tidak berlaku untuk klaster proyek tersebut.");
    const period = reportPeriod(str(td.frequency), str(data.periodStart));
    if (str(td.activeFrom) && period.start < str(td.activeFrom)) throw new Error(`Jenis laporan ini wajib mulai ${str(td.activeFrom)}.`);
    if (period.start > wibDate(new Date())) throw new Error("Periode laporan belum dimulai.");
    if (str(data.manpower) !== "" && (!Number.isInteger(Number(data.manpower)) || Number(data.manpower) < 0 || Number(data.manpower) > 100000))
      throw new Error("Personel bertugas harus bilangan bulat 0–100.000.");
    Object.assign(data, { periodEnd: period.end, frequency: str(td.frequency), dueDate: reportDueDate(period.end, Number(td.dueDays) || 0) });
    await attachmentGuard(tx, companyId, data.attachmentId);
  }
}

/**
 * Database rules for the monitoring masters, applied when a master is saved. Returns the branch to store:
 * areas and manpower plans follow their project's site branch and stock limits their warehouse's branch
 * unless a branch was chosen, so branch-scoped supervisors see the masters of their own site.
 */
export async function prepareFieldMaster(tx: Tx, companyId: string, kind: string, data: Record<string, unknown>, id: string, branchId: string | null, active: boolean) {
  const others = { companyId, kind, active: true, ...(id ? { id: { not: id } } : {}) };
  if (kind === "AREA" || kind === "MANPOWER_PLAN") {
    const project = await master(tx, companyId, "PROJECT", data.projectId, "Proyek");
    if (kind === "MANPOWER_PLAN" && active) {
      const same = await tx.masterRecord.findMany({ where: { ...others, data: { path: ["projectId"], equals: project.id } }, select: { code: true, data: true } });
      const clash = same.find((m) => str(object(m.data).positionId) === str(data.positionId) && overlaps(object(m.data), data));
      if (clash) throw new Error(`Formasi proyek dan jabatan ini sudah ada pada periode yang tumpang tindih (${clash.code}).`);
    }
    return branchId ?? project.branchId;
  }
  if (kind === "STOCK_LIMIT") {
    const warehouse = await master(tx, companyId, "WAREHOUSE", data.warehouseId, "Gudang");
    const product = await master(tx, companyId, "PRODUCT", data.productId, "Barang");
    if (str(object(product.data).type) !== "STOCK") throw new Error("Batas stok hanya untuk barang persediaan.");
    const clash = !active ? null : await tx.masterRecord.findFirst({ where: { ...others, AND: [{ data: { path: ["warehouseId"], equals: warehouse.id } }, { data: { path: ["productId"], equals: product.id } }] }, select: { code: true } });
    if (clash) throw new Error(`Batas stok barang ini pada gudang tersebut sudah ada (${clash.code}).`);
    return branchId ?? warehouse.branchId;
  }
  if (kind === "CHECKLIST" && active) {
    const clash = await tx.masterRecord.findFirst({ where: { ...others, data: { path: ["areaType"], equals: str(data.areaType) } }, select: { code: true } });
    if (clash) throw new Error(`Checklist aktif untuk jenis area ini sudah ada (${clash.code}). Ubah checklist tersebut atau nonaktifkan lebih dahulu.`);
  }
  return branchId;
}
const overlaps = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  (str(a.validFrom) || "0000-01-01") <= (str(b.validTo) || "9999-12-31") && (str(b.validFrom) || "0000-01-01") <= (str(a.validTo) || "9999-12-31");

type FieldRecord = { id: string; companyId: string; branchId: string | null; module: string; number: string; title: string; actorId: string };

/** Submission rules: one active report per type, project and period; the submission time is stamped by the server. */
export async function submitFieldRecord(tx: Tx, actor: Actor, r: FieldRecord, d: Record<string, unknown>) {
  if (r.module === "jobs") {
    if (d.jobStatus !== "COMPLETED") throw new Error("Instruksi penagihan hanya untuk job order berstatus Selesai.");
    if (!str(d.finishDate)) throw new Error("Isi tanggal selesai sebelum instruksi penagihan.");
    if (!str(d.soNumber)) throw new Error("Isi nomor SO sebelum instruksi penagihan.");
    const missing = missingJobDocuments(d);
    if (missing.length) throw new Error(`Dokumen penagihan belum lengkap: ${missing.join(", ")}.`);
    d.instructionAt = new Date().toISOString();
    d.instructionBy = actor.name;
  }
  if (r.module === "site-reports") {
    const duplicate = await tx.businessRecord.findFirst({
      where: {
        companyId: r.companyId, module: "site-reports", id: { not: r.id }, status: { in: ["SUBMITTED", "APPROVED", "POSTED"] },
        AND: [{ data: { path: ["reportTypeId"], equals: str(d.reportTypeId) } }, { data: { path: ["projectId"], equals: str(d.projectId) } }, { data: { path: ["periodStart"], equals: str(d.periodStart) } }],
      },
      select: { number: true },
    });
    if (duplicate) throw new Error(`Laporan untuk jenis, proyek dan periode ini sudah dikirim (${duplicate.number}).`);
    const now = new Date();
    d.submittedAt = now.toISOString();
    d.onTime = wibDate(now) <= str(d.dueDate);
  }
}

async function isAssignee(tx: Tx, companyId: string, d: Record<string, unknown>, actor: Actor) {
  if (!str(d.assigneeId)) return false;
  const employee = await tx.masterRecord.findFirst({ where: { id: str(d.assigneeId), companyId, kind: "EMPLOYEE" }, select: { data: true } });
  return str(object(employee?.data).userId) === actor.id;
}
/** Time of a handling step: now by default, or a stated WIB time between the previous step and now. */
function actionTime(input: unknown, notBefore: string, label: string, previous: string) {
  const now = Date.now();
  const at = str(input) ? Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/.test(str(input)) ? str(input) : `${str(input)}+07:00`) : now;
  if (!Number.isFinite(at)) throw new Error(`Waktu ${label} tidak valid.`);
  if (at > now + FUTURE_TOLERANCE) throw new Error(`Waktu ${label} tidak boleh di masa depan.`);
  if (notBefore && at < Date.parse(notBefore)) throw new Error(`Waktu ${label} tidak boleh sebelum ${previous}.`);
  return new Date(at).toISOString();
}
export const minutesBetween = (from: string, to: string) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 60000));

/**
 * Issue handling while the issue is open (SUBMITTED): first response, resolution and reopening.
 * Stamps are workflow keys (never accepted from a saved draft) and every action is audited.
 */
export async function issueAction(tx: Tx, actor: Actor, role: Role, r: FieldRecord & { status: string }, d: Record<string, unknown>, action: string, input: Record<string, unknown>) {
  if (r.module !== "issues") throw new Error("Aksi ini khusus Issue & Keluhan.");
  if (r.status !== "SUBMITTED") throw new Error("Issue harus berstatus terbuka (sudah diajukan).");
  const handler = actor.superuser || issueHandlerRoles.includes(role) || (await isAssignee(tx, r.companyId, d, actor));
  const note = str(input.reason).trim(), recordedAt = new Date().toISOString(), reported = str(d.reportedAt);
  if (action === "reopen") {
    if (!handler && r.actorId !== actor.id) throw new AccessError("Issue hanya dapat dibuka kembali oleh pelapor, penanggung jawab, Supervisor, Manager atau Administrator.");
    if (!d.resolved) throw new Error("Issue belum diselesaikan.");
    if (note.length < 10 || note.length > 1000) throw new Error("Alasan membuka kembali wajib 10–1.000 karakter.");
    const history = Array.isArray(d.reopened) ? d.reopened : [];
    d.reopened = [...history.slice(-9), { at: recordedAt, by: actor.id, name: actor.name, reason: note, previous: d.resolved }];
    delete d.resolved;
    return `Issue ${r.number} dibuka kembali: ${note.slice(0, 200)}`;
  }
  if (!handler) throw new AccessError("Respons dan penyelesaian issue dicatat Supervisor, Manager, Administrator atau penanggung jawab.");
  if (note.length > 2000) throw new Error("Catatan maksimal 2.000 karakter.");
  if (action === "respond") {
    if (d.responded) throw new Error("Respons awal sudah tercatat.");
    const at = actionTime(input.at, reported, "respons", "waktu laporan diterima");
    d.responded = { at, by: actor.id, name: actor.name, note, recordedAt, minutes: minutesBetween(reported, at) };
    return null;
  }
  if (action === "resolve") {
    if (d.resolved) throw new Error("Penyelesaian issue sudah tercatat.");
    if (note.length < 10) throw new Error("Uraian penyelesaian wajib 10–2.000 karakter.");
    const responded = object(d.responded);
    const at = actionTime(input.at, str(responded.at) || reported, "penyelesaian", d.responded ? "waktu respons" : "waktu laporan diterima");
    if (!d.responded) d.responded = { at, by: actor.id, name: actor.name, note: "Respons tercatat bersamaan dengan penyelesaian.", recordedAt, minutes: minutesBetween(reported, at) };
    d.resolved = { at, by: actor.id, name: actor.name, note, recordedAt, minutes: minutesBetween(reported, at) };
    return `Issue ${r.number} selesai ditangani dan menunggu verifikasi: ${r.title}`;
  }
  throw new Error("Aksi issue tidak dikenal.");
}

/** Extra approval rules for field documents. */
export function approveFieldRecord(actor: Actor, r: FieldRecord, d: Record<string, unknown>) {
  if (r.module === "issues") {
    if (!d.resolved) throw new Error("Catat penyelesaian issue sebelum verifikasi.");
    if (!actor.superuser && object(d.resolved).by === actor.id) throw new Error("Penyelesai issue tidak dapat memverifikasi penyelesaiannya sendiri.");
  }
  if (r.module === "site-reports" && !d.submittedAt) throw new Error("Laporan belum tercatat terkirim.");
  if (r.module === "jobs" && !d.instructionAt) throw new Error("Instruksi penagihan belum tercatat.");
}

/**
 * Finalizing a job order links it to the sales invoice issued for it (exact ERP number, or the source
 * invoice number of an imported invoice; the customer must match). Complimentary jobs close without an
 * invoice. Only Finance or an Administrator links invoices.
 */
export async function linkJobInvoice(tx: Tx, role: Role, actor: Actor, r: FieldRecord, d: Record<string, unknown>, input: Record<string, unknown>) {
  if (!actor.superuser && !["ADMIN", "FINANCE"].includes(role)) throw new AccessError("Penautan invoice job order dilakukan Finance atau Administrator.");
  const number = str(input.invoice).trim() || str(d.invoiceNumber).trim();
  d.invoiceLinkedAt = new Date().toISOString();
  if (!number) {
    if (d.clientCategory === "COMPLIMENT") { d.invoiceNumber = ""; return; }
    throw new Error("Isi nomor invoice penjualan untuk menutup job order (kosong hanya untuk komplimen).");
  }
  const found = await tx.businessRecord.findMany({
    where: { companyId: r.companyId, module: "sales", status: { notIn: ["CANCELLED", "REJECTED"] }, OR: [{ number }, { title: number }, { title: { startsWith: `${number} ` } }, { data: { path: ["originalInvoiceNumber"], equals: number } }] },
    select: { id: true, number: true, data: true },
  });
  const invoices = found.filter((x) => !str(object(x.data).documentType) || object(x.data).documentType === "INVOICE");
  if (!invoices.length) throw new Error(`Invoice ${number} tidak ditemukan di Sales perusahaan ini.`);
  if (invoices.length > 1) throw new Error(`Nomor ${number} cocok dengan lebih dari satu invoice; gunakan nomor dokumen ERP.`);
  const invoice = invoices[0], customer = str(object(invoice.data).partnerId);
  if (str(d.partnerId) && customer && customer !== str(d.partnerId)) throw new Error("Klien pada invoice berbeda dengan klien job order.");
  Object.assign(d, { invoiceNumber: number, invoiceRecordId: invoice.id });
}

/** Message for the notification channel; null keeps the default workflow message. */
export function fieldNotice(r: FieldRecord, d: Record<string, unknown>, action: string): string | null {
  if (r.module === "issues" && action === "submit")
    return `Issue baru ${r.number} (${str(d.priority)}): ${r.title}. Target respons ${str(d.slaResponseMinutes)} menit, penyelesaian ${str(d.slaResolutionMinutes)} menit.`;
  if (r.module === "issues" && action === "approve") return `Penyelesaian issue ${r.number} telah diverifikasi; siap ditutup.`;
  if (r.module === "jobs" && action === "submit") return `Instruksi penagihan ${r.number}: ${r.title}. Dokumen lengkap, menunggu Finance.`;
  if (r.module === "jobs" && action === "approve") return `Instruksi penagihan ${r.number} diterima Finance; siap diterbitkan invoice.`;
  if (r.module === "site-reports" && action === "submit") return `Laporan ${r.number} dikirim ${d.onTime ? "tepat waktu" : `terlambat (batas ${str(d.dueDate)})`}: ${r.title}.`;
  return null;
}

/** Effects when a field document is finalized (posted), in the posting transaction. */
export async function postFieldRecord(tx: Tx, actor: Actor, r: FieldRecord & { date: Date }, d: Record<string, unknown>) {
  if (r.module === "issues") {
    if (!d.resolved) throw new Error("Issue belum diselesaikan.");
    d.closedAt = new Date().toISOString();
    d.closedBy = actor.name;
    await tx.businessRecord.update({ where: { id: r.id }, data: { data: json(d) } });
  }
  if (r.module === "quality" && str(d.areaId) && d.result === "FAIL" && str(d.correctiveAction).trim().length < 10)
    throw new Error("Inspeksi area gagal wajib memiliki tindakan koreksi (minimal 10 karakter) sebelum finalisasi.");
  if (r.module === "deployments") {
    const effective = str(d.effectiveDate);
    if (effective > wibDate(new Date())) throw new Error(`Penempatan berlaku ${effective}; finalisasi pada atau setelah tanggal tersebut.`);
    const employee = await tx.masterRecord.findFirst({ where: { id: str(d.employeeId), companyId: r.companyId, kind: "EMPLOYEE", active: true } });
    const project = await tx.masterRecord.findFirst({ where: { id: str(d.projectId), companyId: r.companyId, kind: "PROJECT", active: true } });
    if (!employee || !project) throw new Error("Karyawan atau proyek tujuan tidak aktif.");
    if (employee.branchId) authorizeCompany(actor, r.companyId, undefined, employee.branchId);
    if (project.branchId) authorizeCompany(actor, r.companyId, undefined, project.branchId);
    const ed = object(employee.data);
    const history = Array.isArray(ed.deploymentHistory) ? ed.deploymentHistory : [];
    await tx.masterRecord.update({
      where: { id: employee.id },
      data: {
        branchId: project.branchId ?? employee.branchId,
        data: json({
          ...ed, projectId: project.id, location: project.name,
          deploymentHistory: [...history.slice(-19), { from: str(ed.projectId) || null, to: project.id, areaId: str(d.areaId) || null, effectiveDate: effective, record: r.number }],
        }),
      },
    });
  }
}
