/**
 * Operational report monitoring: for every active report type and every applicable active project, the
 * report periods that start in the month (from the type's "required from" date) are expected. A period is
 * on time when submitted by its due date, late when submitted after it, missing when the due date has passed
 * without submission and pending when not yet due. Submission time is stamped by the server at submit.
 */
import { Prisma } from "@prisma/client";
import { db } from "../db";
import { str } from "../operations/shared";
import { reportFrequencyLabels } from "../operations/registry";
import { reportSlots, reportDueDate } from "../operations/field-ops";
import { type Ctx, type Card, type Section, type Row, data, limited, pct, dayDiff, projectLabel, projectVisible } from "./core";

const RANK: Record<string, number> = { POSTED: 4, APPROVED: 3, SUBMITTED: 2, DRAFT: 1, REJECTED: 0 };

export async function reportsTab(c: Ctx) {
  const { companyId } = c;
  const [types, inactiveTypes] = await Promise.all([
    db.masterRecord.findMany({ where: { companyId, kind: "REPORT_TYPE", active: true }, select: { id: true, code: true, name: true, data: true }, orderBy: { code: "asc" } }),
    db.masterRecord.count({ where: { companyId, kind: "REPORT_TYPE", active: false } }),
  ]);
  const branchSql = c.branchIds ? Prisma.sql`AND "branchId" IN (${Prisma.join(c.branchIds)})` : Prisma.empty;
  const reports = await db.$queryRaw<{ id: string; number: string; status: string; data: unknown }[]>(Prisma.sql`
    SELECT id, number, status::text status, data FROM business_records WHERE "companyId"=${companyId} AND module='site-reports' AND status NOT IN ('CANCELLED')
      AND data->>'periodStart' BETWEEN ${c.monthStart} AND ${c.monthEnd} ${branchSql} LIMIT 20000`);
  const best = new Map<string, { number: string; status: string; d: Record<string, unknown> }>();
  for (const r of reports) {
    const d = data(r.data), key = `${str(d.reportTypeId)}|${str(d.projectId)}|${str(d.periodStart)}`, current = best.get(key);
    if (!current || (RANK[r.status] ?? 0) > (RANK[current.status] ?? 0)) best.set(key, { number: r.number, status: r.status, d });
  }
  const projects = [...c.projects.values()].filter((p) => p.active);
  const summary: Row[] = [], missing: Row[] = [], late: Row[] = [];
  let expected = 0, submitted = 0, onTime = 0, lateCount = 0, missingCount = 0, pendingCount = 0;
  for (const t of types) {
    const td = data(t.data), frequency = str(td.frequency), activeFrom = str(td.activeFrom) || c.monthStart, dueDays = Number(td.dueDays) || 0;
    const applicable = projects.filter((p) => (!str(td.projectId) || str(td.projectId) === p.id) && (!str(td.cluster) || str(p.data.cluster) === str(td.cluster)));
    for (const p of applicable) {
      const from = [c.monthStart, activeFrom, str(p.data.startAt)].filter(Boolean).sort().at(-1)!;
      const slots = reportSlots(frequency, from, c.monthEnd).filter((s) => !str(p.data.dueDate) || s.start <= str(p.data.dueDate)).filter((s) => s.start <= c.today);
      if (!slots.length) continue;
      const g = { expected: slots.length, submitted: 0, onTime: 0, late: 0, missing: 0, pending: 0 };
      for (const s of slots) {
        const due = reportDueDate(s.end, dueDays), r = best.get(`${t.id}|${p.id}|${s.start}`), sent = r && str(r.d.submittedAt);
        if (sent) {
          g.submitted++;
          if (r.d.onTime === true) g.onTime++;
          else { g.late++; late.push({ number: r.number, project: `${p.code} · ${p.name}`, type: t.name, period: s.start, due, submittedAt: str(r.d.submittedAt), status: r.status }); }
        } else if (due < c.today) { g.missing++; missing.push({ project: `${p.code} · ${p.name}`, type: t.name, period: s.start, periodEnd: s.end, due, overdue: dayDiff(due, c.today), draft: r ? `${r.number} (${r.status})` : "—" }); }
        else g.pending++;
      }
      expected += g.expected; submitted += g.submitted; onTime += g.onTime; lateCount += g.late; missingCount += g.missing; pendingCount += g.pending;
      summary.push({ project: `${p.code} · ${p.name}`, type: t.name, frequency: reportFrequencyLabels[frequency] ?? frequency, ...g, compliance: pct(g.onTime, g.expected - g.pending) });
    }
  }
  summary.sort((a, b) => Number(a.compliance ?? 101) - Number(b.compliance ?? 101));
  missing.sort((a, b) => Number(b.overdue) - Number(a.overdue));
  const typeName = new Map(types.map((t) => [t.id, t.name]));
  const register: Row[] = reports.map((r) => ({ r, d: data(r.data) })).filter(({ d }) => projectVisible(c, d.projectId)).map(({ r, d }) => ({
    number: r.number, type: typeName.get(str(d.reportTypeId)) ?? "Jenis nonaktif", project: projectLabel(c, d.projectId), period: str(d.periodStart), due: str(d.dueDate) || null,
    submittedAt: str(d.submittedAt) || null, timeliness: !str(d.submittedAt) ? "Belum dikirim" : d.onTime === true ? "Tepat waktu" : "Terlambat", status: r.status,
  })).sort((a, b) => String(a.period).localeCompare(String(b.period)));
  const awaiting = reports.filter((r) => r.status === "SUBMITTED").length;

  const compliance = pct(onTime, expected - pendingCount);
  const cards: Card[] = [
    { key: "expected", label: "Laporan wajib (periode berjalan)", value: types.length ? expected : null, detail: types.length ? `${pendingCount} periode belum jatuh tempo` : "Master jenis laporan wajib belum diisi" },
    { key: "submitted", label: "Laporan terkirim", value: submitted, detail: `${awaiting} menunggu verifikasi` },
    { key: "compliance", label: "Tepat waktu", value: compliance, format: "percent", detail: "Tepat waktu ÷ periode yang sudah jatuh tempo atau terkirim", tone: compliance === null ? undefined : compliance >= 95 ? "good" : "bad" },
    { key: "late", label: "Terlambat", value: lateCount, detail: "Dikirim setelah batas kirim", tone: lateCount ? "warn" : undefined },
    { key: "missing", label: "Belum masuk (lewat batas)", value: missingCount, detail: "Periode jatuh tempo tanpa laporan terkirim", tone: missingCount ? "bad" : undefined },
    { key: "types", label: "Jenis laporan aktif", value: types.length, detail: "Master Jenis laporan wajib" },
  ];
  const sections: Section[] = [
    { key: "summary", title: "Kepatuhan laporan per site & jenis", columns: [
      { key: "project", label: "Site" }, { key: "type", label: "Jenis laporan" }, { key: "frequency", label: "Frekuensi" }, { key: "expected", label: "Wajib", format: "number" },
      { key: "submitted", label: "Terkirim", format: "number" }, { key: "onTime", label: "Tepat waktu", format: "number" }, { key: "late", label: "Terlambat", format: "number" },
      { key: "missing", label: "Belum masuk", format: "number" }, { key: "pending", label: "Belum jatuh tempo", format: "number" }, { key: "compliance", label: "Kepatuhan", format: "percent" },
    ], ...limited(summary), empty: types.length ? "Belum ada periode laporan wajib dalam cakupan bulan ini." : "Belum ada master Jenis laporan wajib." },
    { key: "missing", title: "Laporan belum masuk (lewat batas kirim)", columns: [
      { key: "project", label: "Site" }, { key: "type", label: "Jenis laporan" }, { key: "period", label: "Periode mulai", format: "date" }, { key: "periodEnd", label: "Periode akhir", format: "date" },
      { key: "due", label: "Batas kirim", format: "date" }, { key: "overdue", label: "Lewat (hari)", format: "number" }, { key: "draft", label: "Draft tersimpan" },
    ], ...limited(missing), empty: "Tidak ada laporan wajib yang lewat batas kirim." },
    { key: "late", title: "Laporan terlambat", columns: [
      { key: "number", label: "Nomor" }, { key: "project", label: "Site" }, { key: "type", label: "Jenis laporan" }, { key: "period", label: "Periode", format: "date" },
      { key: "due", label: "Batas kirim", format: "date" }, { key: "submittedAt", label: "Dikirim", format: "datetime" }, { key: "status", label: "Status" },
    ], ...limited(late), empty: "Tidak ada laporan terlambat." },
    { key: "register", title: `Register laporan periode ${c.month}`, columns: [
      { key: "number", label: "Nomor" }, { key: "type", label: "Jenis" }, { key: "project", label: "Site" }, { key: "period", label: "Periode", format: "date" },
      { key: "due", label: "Batas kirim", format: "date" }, { key: "submittedAt", label: "Dikirim", format: "datetime" }, { key: "timeliness", label: "Ketepatan" }, { key: "status", label: "Status" },
    ], ...limited(register), empty: "Belum ada laporan untuk periode bulan ini." },
  ];
  const notes = [
    "Periode wajib dihitung mulai tanggal 'Wajib mulai' pada master jenis laporan dan tanggal mulai kontrak proyek; laporan mingguan Senin–Minggu, bulanan tanggal 1 s.d. akhir bulan.",
    ...(types.length ? [] : [inactiveTypes
      ? `${inactiveTypes} jenis laporan wajib masih nonaktif (misalnya dari template), sehingga kepatuhan laporan belum dipantau. Tinjau frekuensi, batas kirim, penerima dan tanggal 'Wajib mulai', lalu aktifkan; periode sejak tanggal 'Wajib mulai' langsung dihitung.`
      : "Tambahkan master Jenis laporan wajib (frekuensi, batas kirim, penerima) agar kepatuhan laporan dapat dipantau, atau pasang template dari halaman Monitoring."]),
  ];
  return { cards, sections, notes };
}
