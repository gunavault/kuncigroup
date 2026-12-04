/**
 * Area cleanliness monitoring from scored area inspections (Quality documents with an area): score per
 * site and per area against the area target, areas not inspected in the month, failed inspections with
 * their corrective action and a six-month trend. Scores aggregate points (Σ passed ÷ Σ total), the KPI
 * CLN-01 formula; verified inspections (approved/posted) are separated from those awaiting verification.
 */
import { Prisma } from "@prisma/client";
import { db } from "../db";
import { str } from "../operations/shared";
import { areaTypeLabels } from "../operations/registry";
import { areaTarget } from "../operations/field-ops";
import { type Ctx, type Card, type Section, type Row, data, limited, pct, round2, projectLabel, projectVisible, shiftMonth } from "./core";

const RECORDED = ["SUBMITTED", "APPROVED", "POSTED"] as const;
const VERIFIED = new Set(["APPROVED", "POSTED"]);
type Inspection = { number: string; date: Date; status: string; data: Record<string, unknown> };
const score = (list: Inspection[]) => {
  const total = list.reduce((s, i) => s + (Number(i.data.totalPoints) || 0), 0), passed = list.reduce((s, i) => s + (Number(i.data.passedPoints) || 0), 0);
  return total > 0 ? round2((passed / total) * 100) : null;
};

export async function inspections(companyId: string, from: Date, to: Date, where: Prisma.BusinessRecordWhereInput = {}) {
  const rows = await db.businessRecord.findMany({
    where: { companyId, module: "quality", status: { in: [...RECORDED] }, date: { gte: from, lte: to }, ...where },
    select: { number: true, date: true, status: true, data: true }, orderBy: { date: "asc" }, take: 20000,
  });
  return rows.map((r) => ({ ...r, data: data(r.data) })).filter((r) => str(r.data.areaId) && Number(r.data.totalPoints) > 0);
}

export async function cleanlinessTab(c: Ctx) {
  const { companyId } = c;
  const [areas, list, checklists] = await Promise.all([
    db.masterRecord.findMany({ where: { AND: [{ companyId, kind: "AREA", active: true }, c.masterScope] }, select: { id: true, code: true, name: true, data: true }, orderBy: { code: "asc" } }),
    inspections(companyId, c.from, c.to, c.recordBranch),
    // Checklists are a company-wide catalog; an inspection uses its area type's checklist, else the general one.
    db.masterRecord.findMany({ where: { companyId, kind: "CHECKLIST", active: true }, select: { data: true } }),
  ]);
  const month = list.filter((i) => projectVisible(c, i.data.projectId));
  const verified = month.filter((i) => VERIFIED.has(i.status));
  const areaMap = new Map(areas.map((a) => [a.id, a]));

  const perArea = new Map<string, Inspection[]>();
  for (const i of month) { const k = str(i.data.areaId); perArea.set(k, [...(perArea.get(k) ?? []), i]); }
  const areaRows: Row[] = [...perArea.entries()].map(([id, items]) => {
    const a = areaMap.get(id), ad = data(a?.data), last = items[items.length - 1], avg = score(items), target = a ? areaTarget(ad) : Number(last.data.targetScore) || null;
    return {
      project: projectLabel(c, last.data.projectId), area: a ? `${a.code} · ${a.name}` : "Area nonaktif/di luar cakupan", type: areaTypeLabels[str(ad.areaType || last.data.areaType)] ?? "—",
      inspections: items.length, average: avg, lastScore: Number(last.data.score) || null, lastDate: last.date.toISOString().slice(0, 10), target,
      status: avg === null || target === null ? "—" : avg >= target ? "Memenuhi target" : "Di bawah target",
    };
  }).sort((a, b) => Number(a.average ?? 101) - Number(b.average ?? 101));
  const belowTarget = areaRows.filter((r) => r.status === "Di bawah target").length;

  const perProject = new Map<string, Inspection[]>();
  for (const i of month) { const k = str(i.data.projectId); perProject.set(k, [...(perProject.get(k) ?? []), i]); }
  const projectIds = new Set([...perProject.keys(), ...areas.map((a) => str(data(a.data).projectId))]);
  const projectRows: Row[] = [...projectIds].map((p) => {
    const items = perProject.get(p) ?? [], own = areas.filter((a) => str(data(a.data).projectId) === p);
    const inspected = own.filter((a) => perArea.has(a.id)).length;
    return { project: projectLabel(c, p), inspections: items.length, verified: items.filter((i) => VERIFIED.has(i.status)).length, average: score(items), min: items.length ? Math.min(...items.map((i) => Number(i.data.score) || 0)) : null, areas: own.length, inspected, coverage: pct(inspected, own.length), failed: items.filter((i) => i.data.result === "FAIL").length };
  }).sort((a, b) => Number(a.average ?? 101) - Number(b.average ?? 101));

  // Areas without inspection this month, with their latest inspection date.
  const idle = areas.filter((a) => !perArea.has(a.id));
  const latest = idle.length
    ? await db.$queryRaw<{ a: string; d: string }[]>(Prisma.sql`SELECT data->>'areaId' a, max(date)::text d FROM business_records WHERE "companyId"=${companyId} AND module='quality' AND status IN ('SUBMITTED','APPROVED','POSTED') AND data->>'areaId' IN (${Prisma.join(idle.map((a) => a.id))}) GROUP BY 1`)
    : [];
  const lastDate = new Map(latest.map((l) => [l.a, l.d]));
  const idleRows: Row[] = idle.map((a) => { const d = data(a.data); return { project: projectLabel(c, d.projectId), area: `${a.code} · ${a.name}`, type: areaTypeLabels[str(d.areaType)] ?? "—", frequency: Number(d.cleaningFrequency) || null, lastInspection: lastDate.get(a.id) ?? null }; });

  const findings: Row[] = month.filter((i) => i.data.result === "FAIL").map((i) => {
    const a = areaMap.get(str(i.data.areaId));
    return { number: i.number, date: i.date.toISOString().slice(0, 10), area: a ? `${a.code} · ${a.name}` : "—", score: Number(i.data.score) || null, target: Number(i.data.targetScore) || null, findings: str(i.data.checklist).slice(0, 300), corrective: str(i.data.correctiveAction).slice(0, 300) || "Belum ada tindakan koreksi", status: i.status };
  });
  const openFindings = findings.filter((f) => f.corrective === "Belum ada tindakan koreksi").length;

  const trendFrom = new Date(`${shiftMonth(c.month, -5)}-01T00:00:00Z`);
  const trendList = (await inspections(companyId, trendFrom, c.to, c.recordBranch)).filter((i) => projectVisible(c, i.data.projectId));
  const trendRows: Row[] = Array.from({ length: 6 }, (_, k) => shiftMonth(c.month, k - 5)).map((m) => {
    const items = trendList.filter((i) => i.date.toISOString().slice(0, 7) === m), ver = items.filter((i) => VERIFIED.has(i.status));
    return { month: m, inspections: items.length, verified: ver.length, average: score(ver), allAverage: score(items) };
  });

  const average = score(verified), pending = month.length - verified.length;
  const cards: Card[] = [
    { key: "inspections", label: "Inspeksi area bulan ini", value: month.length, detail: `${verified.length} terverifikasi · ${pending} menunggu verifikasi` },
    { key: "score", label: "Skor kebersihan (CLN-01)", value: average, format: "percent", detail: "Σ poin lulus ÷ Σ total poin, inspeksi terverifikasi", tone: average === null ? undefined : average >= 90 ? "good" : "bad" },
    { key: "below", label: "Area di bawah target", value: belowTarget, detail: "Rata-rata bulan ini < target skor area", tone: belowTarget ? "bad" : undefined },
    { key: "idle", label: "Area belum diinspeksi", value: areas.length ? idle.length : null, detail: areas.length ? `Dari ${areas.length} area aktif` : "Master area belum diisi", tone: idle.length ? "warn" : undefined },
    { key: "findings", label: "Inspeksi gagal", value: findings.length, detail: `${openFindings} belum memiliki tindakan koreksi`, tone: openFindings ? "bad" : undefined },
    { key: "coverage", label: "Cakupan inspeksi", value: pct(areas.length - idle.length, areas.length), format: "percent", detail: "Area aktif yang diinspeksi minimal sekali" },
  ];
  const sections: Section[] = [
    { key: "projects", title: "Skor kebersihan per site", columns: [
      { key: "project", label: "Site" }, { key: "inspections", label: "Inspeksi", format: "number" }, { key: "verified", label: "Terverifikasi", format: "number" }, { key: "average", label: "Skor", format: "percent" },
      { key: "min", label: "Skor terendah", format: "percent" }, { key: "areas", label: "Area", format: "number" }, { key: "inspected", label: "Diinspeksi", format: "number" },
      { key: "coverage", label: "Cakupan", format: "percent" }, { key: "failed", label: "Gagal", format: "number" },
    ], ...limited(projectRows), empty: "Belum ada area atau inspeksi dalam cakupan." },
    { key: "areas", title: "Skor per area", columns: [
      { key: "project", label: "Site" }, { key: "area", label: "Area" }, { key: "type", label: "Jenis" }, { key: "inspections", label: "Inspeksi", format: "number" },
      { key: "average", label: "Rata-rata", format: "percent" }, { key: "lastScore", label: "Skor terakhir", format: "percent" }, { key: "lastDate", label: "Tanggal terakhir", format: "date" },
      { key: "target", label: "Target", format: "percent" }, { key: "status", label: "Status" },
    ], ...limited(areaRows), empty: "Belum ada inspeksi area pada bulan ini." },
    { key: "idle", title: "Area belum diinspeksi bulan ini", columns: [
      { key: "project", label: "Site" }, { key: "area", label: "Area" }, { key: "type", label: "Jenis" }, { key: "frequency", label: "Pembersihan / hari", format: "number" }, { key: "lastInspection", label: "Inspeksi terakhir", format: "date" },
    ], ...limited(idleRows), empty: areas.length ? "Semua area aktif sudah diinspeksi." : "Master area belum diisi." },
    { key: "findings", title: "Inspeksi gagal & tindakan koreksi", columns: [
      { key: "number", label: "Nomor" }, { key: "date", label: "Tanggal", format: "date" }, { key: "area", label: "Area" }, { key: "score", label: "Skor", format: "percent" },
      { key: "target", label: "Target", format: "percent" }, { key: "findings", label: "Temuan" }, { key: "corrective", label: "Tindakan koreksi" }, { key: "status", label: "Status" },
    ], ...limited(findings), empty: "Tidak ada inspeksi gagal pada bulan ini." },
    { key: "trend", title: "Tren 6 bulan", columns: [
      { key: "month", label: "Bulan" }, { key: "inspections", label: "Inspeksi", format: "number" }, { key: "verified", label: "Terverifikasi", format: "number" },
      { key: "average", label: "Skor terverifikasi", format: "percent" }, { key: "allAverage", label: "Skor semua inspeksi", format: "percent" },
    ], rows: trendRows, empty: "Belum ada data." },
  ];
  const checklistTypes = new Set(checklists.map((m) => str(data(m.data).areaType)));
  const manualAreas = checklistTypes.has("GENERAL") ? 0 : areas.filter((a) => !checklistTypes.has(str(data(a.data).areaType))).length;
  const notes = [
    "Skor dihitung dari checklist per butir sesuai master checklist jenis area (bobot dari master); hasil LULUS bila skor ≥ target area (bawaan 90%). Inspeksi gagal wajib memiliki tindakan koreksi sebelum final.",
    ...(!areas.length && !checklists.length ? ["Belum ada master Area kerja / zona dan Checklist inspeksi. Tambahkan dari Master data, atau pasang template checklist standar dari halaman Monitoring."] : []),
    ...(!areas.length && checklists.length ? [`Checklist inspeksi sudah tersedia (${checklists.length} aktif), tetapi master Area kerja / zona belum diisi. Tambahkan area per proyek beserta jenis areanya agar inspeksi dapat dinilai per area.`] : []),
    ...(areas.length && !checklists.length ? ["Belum ada master Checklist inspeksi aktif, sehingga inspeksi area memakai input poin manual. Tambahkan dari Master data, atau pasang template checklist standar dari halaman Monitoring."] : []),
    ...(checklists.length && manualAreas ? [`${manualAreas} area aktif belum memiliki checklist untuk jenis areanya dan tidak ada checklist Umum; inspeksi area tersebut memakai input poin manual.`] : []),
  ];
  return { cards, sections, notes };
}
