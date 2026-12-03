/**
 * Attendance & area plotting monitoring: monthly attendance per site from the reviewed source attendance
 * register (same basis as KPI CLN-06), operational GPS attendance (late arrivals, geofence exceptions) and
 * the area plotting of one day: personnel required per area, plotted by posted shifts and present.
 */
import { Prisma } from "@prisma/client";
import { db } from "../db";
import { str } from "../operations/shared";
import { areaTypeLabels } from "../operations/registry";
import { type Ctx, type Card, type Section, type Row, data, limited, pct, projectLabel, projectVisible, employeeNames } from "./core";

const STATUS_COLUMNS: [string, string][] = [["HADIR", "Hadir"], ["OFF", "Off"], ["C", "Cuti (C)"], ["I", "Izin (I)"], ["S", "Sakit (S)"], ["A", "Alpa (A)"], ["X", "Kode X"], ["TIDAK_LENGKAP", "Tidak lengkap"], ["TIDAK_DIKETAHUI", "Tidak diketahui"]];

export async function attendanceTab(c: Ctx) {
  const { companyId } = c;
  const branchSql = c.branchIds ? Prisma.sql`AND "branchId" IN (${Prisma.join(c.branchIds)})` : Prisma.empty;
  const period = Prisma.sql`"companyId"=${companyId} AND kind='ATTENDANCE' AND "effectiveDate" BETWEEN ${c.monthStart}::date AND ${c.monthEnd}::date ${branchSql}`;
  const [source, range, absentees] = await Promise.all([
    db.$queryRaw<{ p: string | null; s: string | null; n: number }[]>(Prisma.sql`SELECT "projectId" p, data->>'attendanceStatus' s, count(*)::int n FROM source_facts WHERE ${period} GROUP BY 1,2`),
    db.$queryRaw<{ mn: string | null; mx: string | null }[]>(Prisma.sql`SELECT min("effectiveDate")::text mn, max("effectiveDate")::text mx FROM source_facts WHERE ${period}`),
    db.$queryRaw<{ e: string | null; p: string | null; name: string | null; a: number; s: number; i: number; cu: number; h: number }[]>(Prisma.sql`
      SELECT max("employeeId") e, max("projectId") p, max(data->>'name') name,
        count(*) FILTER (WHERE data->>'attendanceStatus'='A')::int a, count(*) FILTER (WHERE data->>'attendanceStatus'='S')::int s,
        count(*) FILTER (WHERE data->>'attendanceStatus'='I')::int i, count(*) FILTER (WHERE data->>'attendanceStatus'='C')::int cu,
        count(*) FILTER (WHERE data->>'attendanceStatus'='HADIR')::int h
      FROM source_facts WHERE ${period} GROUP BY coalesce("employeeId", 'name:' || coalesce(data->>'name', id))
      HAVING count(*) FILTER (WHERE data->>'attendanceStatus' IN ('A','S','I')) > 0
      ORDER BY count(*) FILTER (WHERE data->>'attendanceStatus'='A') DESC, count(*) FILTER (WHERE data->>'attendanceStatus' IN ('A','S','I')) DESC LIMIT 50`),
  ]);

  // Monthly attendance per site (source register).
  const byProject = new Map<string, Record<string, number>>();
  for (const r of source) {
    const key = str(r.p), g = byProject.get(key) ?? {};
    g[str(r.s) || "TIDAK_DIKETAHUI"] = (g[str(r.s) || "TIDAK_DIKETAHUI"] ?? 0) + r.n;
    byProject.set(key, g);
  }
  let hadir = 0, required = 0;
  const sourceRows: Row[] = [...byProject.entries()].map(([p, g]) => {
    const total = Object.values(g).reduce((s, n) => s + n, 0), need = total - (g.OFF ?? 0) - (g.TIDAK_DIKETAHUI ?? 0);
    hadir += g.HADIR ?? 0; required += need;
    return { project: projectLabel(c, p), ...Object.fromEntries(STATUS_COLUMNS.map(([k]) => [k, g[k] ?? 0])), rate: pct(g.HADIR ?? 0, need) } as Row;
  }).sort((a, b) => Number(a.rate ?? 101) - Number(b.rate ?? 101));
  const absenteeRows: Row[] = absentees.filter((a) => projectVisible(c, a.p) || !a.p).map((a) => ({ employee: a.name ?? "—", project: projectLabel(c, a.p), A: a.a, S: a.s, I: a.i, C: a.cu, HADIR: a.h }));

  // Operational GPS attendance of the month.
  const records = await db.businessRecord.findMany({ where: { companyId, module: "attendances", status: { notIn: ["CANCELLED", "REJECTED"] }, date: { gte: c.from, lte: c.to }, ...c.recordBranch }, select: { branchId: true, status: true, data: true }, take: 20000 });
  const branchNames = new Map((await db.branch.findMany({ where: { companyId }, select: { id: true, name: true } })).map((b) => [b.id, b.name]));
  const ops = new Map<string, { records: number; posted: number; late: number; lateMinutes: number; outside: number; unconfigured: number; pending: number }>();
  for (const r of records) {
    const d = data(r.data), key = r.branchId ?? "";
    const g = ops.get(key) ?? { records: 0, posted: 0, late: 0, lateMinutes: 0, outside: 0, unconfigured: 0, pending: 0 };
    g.records++;
    if (r.status === "POSTED") g.posted++; else g.pending++;
    if (Number(d.lateMinutes) > 0) { g.late++; g.lateMinutes += Number(d.lateMinutes); }
    if (d.geofence === "OUTSIDE" || d.checkOutGeofence === "OUTSIDE") g.outside++;
    if (d.geofence === "UNCONFIGURED") g.unconfigured++;
    ops.set(key, g);
  }
  const opsRows: Row[] = [...ops.entries()].map(([b, g]) => ({ branch: branchNames.get(b) ?? "Kantor pusat", records: g.records, posted: g.posted, pending: g.pending, late: g.late, avgLate: g.late ? Math.round(g.lateMinutes / g.late) : null, outside: g.outside, unconfigured: g.unconfigured }));
  const opsTotals = [...ops.values()].reduce((t, g) => ({ records: t.records + g.records, late: t.late + g.late, outside: t.outside + g.outside, unconfigured: t.unconfigured + g.unconfigured }), { records: 0, late: 0, outside: 0, unconfigured: 0 });

  // Area plotting of the selected day: posted shifts overlapping the WIB day.
  const dayStart = new Date(`${c.date}T00:00:00+07:00`), dayEnd = new Date(dayStart.getTime() + 86400000);
  const recordBranchSql = c.branchIds ? Prisma.sql`AND "branchId" IN (${Prisma.join(c.branchIds)})` : Prisma.empty;
  const shifts = await db.$queryRaw<{ id: string; number: string; data: unknown }[]>(Prisma.sql`
    SELECT id, number, data FROM business_records WHERE "companyId"=${companyId} AND module='shifts' AND status='POSTED'
      AND data->>'startAt' < ${dayEnd.toISOString()} AND data->>'endAt' > ${dayStart.toISOString()} ${recordBranchSql} LIMIT 5000`);
  const monthShifts = await db.$queryRaw<{ n: number }[]>(Prisma.sql`
    SELECT count(*)::int n FROM business_records WHERE "companyId"=${companyId} AND module='shifts' AND status='POSTED'
      AND data->>'startAt' >= ${new Date(`${c.monthStart}T00:00:00+07:00`).toISOString()} AND data->>'startAt' < ${new Date(new Date(`${c.monthEnd}T00:00:00+07:00`).getTime() + 86400000).toISOString()} ${recordBranchSql}`);
  const [areas, dayAttendance] = await Promise.all([
    db.masterRecord.findMany({ where: { AND: [{ companyId, kind: "AREA", active: true }, c.masterScope] }, select: { id: true, code: true, name: true, data: true }, orderBy: { code: "asc" } }),
    db.businessRecord.findMany({ where: { companyId, module: "attendances", status: { notIn: ["CANCELLED", "REJECTED"] }, date: new Date(`${c.date}T00:00:00Z`), ...c.recordBranch }, select: { data: true } }),
  ]);
  const present = new Set(dayAttendance.map((a) => str(data(a.data).employeeId)));
  const plotted = new Map<string, Set<string>>();
  const plottedLoose = new Map<string, Set<string>>();
  for (const s of shifts) {
    const d = data(s.data), area = str(d.areaId), target = area ? plotted : plottedLoose, key = area || str(d.projectId);
    if (!target.has(key)) target.set(key, new Set());
    target.get(key)!.add(str(d.employeeId));
  }
  let need = 0, filled = 0;
  const plotRows: Row[] = [];
  for (const a of areas) {
    const d = data(a.data), req = Number(d.requiredPersonnel) || 0, people = plotted.get(a.id) ?? new Set<string>();
    const here = [...people].filter((e) => present.has(e)).length;
    need += req; filled += Math.min(people.size, req);
    plotRows.push({ project: projectLabel(c, d.projectId), area: `${a.code} · ${a.name}`, type: areaTypeLabels[str(d.areaType)] ?? str(d.areaType), required: req || null, plotted: people.size, present: c.date <= c.today ? here : null, gap: req ? people.size - req : null });
  }
  for (const [project, people] of plottedLoose) plotRows.push({ project: projectLabel(c, project), area: "(sif tanpa area)", type: "—", required: null, plotted: people.size, present: c.date <= c.today ? [...people].filter((e) => present.has(e)).length : null, gap: null });
  plotRows.sort((a, b) => String(a.project).localeCompare(String(b.project)) || Number(a.gap ?? 0) - Number(b.gap ?? 0));
  const names = await employeeNames(companyId, shifts.map((s) => str(data(s.data).employeeId)));
  const areaName = new Map(areas.map((a) => [a.id, `${a.code} · ${a.name}`]));
  const missingRows: Row[] = c.date > c.today ? [] : shifts.map((s) => data(s.data)).filter((d) => !present.has(str(d.employeeId))).map((d) => ({
    employee: names.get(str(d.employeeId)) ?? "—", project: projectLabel(c, d.projectId), area: areaName.get(str(d.areaId)) ?? "—", start: str(d.startAt) || null, end: str(d.endAt) || null,
  }));

  const rate = pct(hadir, required), plotting = pct(filled, need);
  const cards: Card[] = [
    { key: "rate", label: "Tingkat kehadiran (sumber)", value: rate, format: "percent", detail: range[0]?.mn ? `Register absensi ${range[0].mn} s.d. ${range[0].mx}; dasar KPI CLN-06` : `Belum ada register absensi ${c.month}`, tone: rate === null ? undefined : rate >= 98 ? "good" : "bad" },
    { key: "present", label: "Hari hadir (sumber)", value: hadir, detail: `${required} hari kerja terjadwal (Off & tidak diketahui dikecualikan)` },
    { key: "gps", label: "Absensi GPS operasional", value: opsTotals.records, detail: `${opsTotals.late} terlambat · ${opsTotals.unconfigured} cabang tanpa titik GPS` },
    { key: "outside", label: "Di luar radius GPS", value: opsTotals.outside, detail: "Wajib alasan pengecualian sebelum disetujui", tone: opsTotals.outside ? "warn" : undefined },
    { key: "plotting", label: `Pemenuhan plotting ${c.date}`, value: plotting, format: "percent", detail: need ? `${filled} dari ${need} kebutuhan personel area terisi` : "Kebutuhan personel per area belum diisi", tone: plotting === null ? undefined : plotting >= 100 ? "good" : "bad" },
    { key: "noShow", label: "Terjadwal belum absen", value: c.date > c.today ? null : missingRows.length, detail: `Sif terposting ${c.date}; ${monthShifts[0]?.n ?? 0} sif pada ${c.month}`, tone: missingRows.length ? "warn" : undefined },
  ];
  const sections: Section[] = [
    { key: "source", title: `Rekap kehadiran per site (${c.month})`, description: "Register absensi sumber (rekap/finger). Tingkat kehadiran = hadir ÷ (total − off − tidak diketahui), sama dengan KPI CLN-06; kode X dan tidak lengkap tetap dihitung sebagai hari terjadwal.", columns: [
      { key: "project", label: "Site" }, ...STATUS_COLUMNS.map(([k, label]) => ({ key: k, label, format: "number" as const })), { key: "rate", label: "Kehadiran", format: "percent" },
    ], ...limited(sourceRows), empty: "Belum ada register absensi sumber pada bulan ini." },
    { key: "plotting", title: `Plotting area ${c.date}`, description: "Kebutuhan dari master area; terplot dari jadwal sif terposting yang mencakup tanggal ini; hadir dari absensi operasional.", columns: [
      { key: "project", label: "Site" }, { key: "area", label: "Area" }, { key: "type", label: "Jenis" }, { key: "required", label: "Kebutuhan", format: "number" },
      { key: "plotted", label: "Terplot", format: "number" }, { key: "present", label: "Hadir", format: "number" }, { key: "gap", label: "Selisih", format: "number" },
    ], ...limited(plotRows), empty: "Belum ada master area atau sif terposting pada tanggal ini." },
    { key: "noShow", title: `Personel terjadwal belum absen (${c.date})`, columns: [
      { key: "employee", label: "Personel" }, { key: "project", label: "Site" }, { key: "area", label: "Area" }, { key: "start", label: "Mulai sif", format: "datetime" }, { key: "end", label: "Selesai sif", format: "datetime" },
    ], ...limited(missingRows), empty: c.date > c.today ? "Tanggal belum berjalan." : shifts.length ? "Seluruh personel terjadwal sudah absen." : "Belum ada sif terposting pada tanggal ini." },
    { key: "operational", title: `Absensi GPS operasional (${c.month})`, columns: [
      { key: "branch", label: "Cabang" }, { key: "records", label: "Catatan", format: "number" }, { key: "posted", label: "Final", format: "number" }, { key: "pending", label: "Belum final", format: "number" },
      { key: "late", label: "Terlambat", format: "number" }, { key: "avgLate", label: "Rata-rata terlambat", format: "minutes" }, { key: "outside", label: "Di luar radius", format: "number" }, { key: "unconfigured", label: "Tanpa titik GPS", format: "number" },
    ], ...limited(opsRows), empty: "Belum ada absensi GPS operasional pada bulan ini." },
    { key: "absence", title: "Personel dengan ketidakhadiran (alpa/sakit/izin)", description: "Dari register sumber; 50 personel teratas, diurutkan dari alpa terbanyak.", columns: [
      { key: "employee", label: "Personel" }, { key: "project", label: "Site" }, { key: "A", label: "Alpa", format: "number" }, { key: "S", label: "Sakit", format: "number" },
      { key: "I", label: "Izin", format: "number" }, { key: "C", label: "Cuti", format: "number" }, { key: "HADIR", label: "Hadir", format: "number" },
    ], ...limited(absenteeRows), empty: "Tidak ada alpa, sakit atau izin pada register bulan ini." },
  ];
  const notes = [
    "Kode X dan status tidak lengkap berasal dari register sumber dan tidak ditafsirkan; tinjau di Data unggahan.",
    ...(areas.length ? [] : ["Belum ada master Area kerja / zona. Tambahkan area per proyek beserta kebutuhan personel per sif agar plotting area dapat dinilai."]),
  ];
  return { cards, sections, notes };
}
