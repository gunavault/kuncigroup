/**
 * Equipment monitoring: readiness of site equipment (units by status), service schedule, maintenance of
 * the month, open equipment issues and register completeness. Readiness uses the explicit equipment status
 * or, when absent, the condition text of the source register; units with no known status are excluded and
 * reported rather than assumed ready.
 */
import { db } from "../db";
import { str } from "../operations/shared";
import { equipmentStatusLabels } from "../operations/registry";
import { equipmentStatus, assetUnits } from "../operations/field-ops";
/** KPI CLN-05 is scored only when at least this share of site units has a known status. */
export const READINESS_COVERAGE = 0.8;
import { type Ctx, type Card, type Section, type Row, data, limited, plus, dayDiff, pct, idn, projectLabel } from "./core";

const NOT_READY = ["NEEDS_SERVICE", "UNDER_REPAIR", "DAMAGED", "LOST"];
export const isSiteEquipment = (d: Record<string, unknown>) => str(d.assetScope) === "PROJECT" || Boolean(str(d.projectId));

export async function equipmentTab(c: Ctx) {
  const { companyId } = c;
  const assets = await db.masterRecord.findMany({ where: { AND: [{ companyId, kind: "ASSET", active: true }, c.masterScope] }, select: { id: true, code: true, name: true, data: true }, orderBy: { code: "asc" } });
  const site = assets.filter((a) => isSiteEquipment(data(a.data)));
  const siteKey = (d: Record<string, unknown>) => (str(d.projectId) ? projectLabel(c, d.projectId) : str(d.location) ? `Lokasi: ${str(d.location)}` : "Site belum ditetapkan");

  const groups = new Map<string, Record<string, number>>();
  let units = 0, ready = 0, unknown = 0, notReady = 0;
  for (const a of site) {
    const d = data(a.data), status = equipmentStatus(d) ?? "UNKNOWN", n = assetUnits(d);
    if (status === "DISPOSED") continue;
    const g = groups.get(siteKey(d)) ?? { units: 0, READY: 0, NEEDS_SERVICE: 0, UNDER_REPAIR: 0, DAMAGED: 0, LOST: 0, UNKNOWN: 0 };
    g.units += n; g[status] = (g[status] ?? 0) + n;
    groups.set(siteKey(d), g);
    units += n;
    if (status === "READY") ready += n; else if (status === "UNKNOWN") unknown += n; else notReady += n;
  }
  const readinessRows: Row[] = [...groups.entries()].map(([s, g]) => ({
    site: s, units: g.units, ready: g.READY, needsService: g.NEEDS_SERVICE, repair: g.UNDER_REPAIR, damaged: g.DAMAGED, lost: g.LOST, unknown: g.UNKNOWN,
    readiness: pct(g.READY, g.units - g.UNKNOWN),
  })).sort((a, b) => Number(a.readiness ?? 101) - Number(b.readiness ?? 101));

  const notReadyRows: Row[] = assets.map((a) => ({ a, d: data(a.data) })).filter(({ d }) => NOT_READY.includes(equipmentStatus(d) ?? "") || (isSiteEquipment(d) && !equipmentStatus(d))).map(({ a, d }) => ({
    asset: `${a.code} · ${a.name}`, site: siteKey(d), status: equipmentStatusLabels[equipmentStatus(d) ?? ""] ?? "Belum diketahui", units: assetUnits(d),
    custodian: str(d.custodian) || "—", lastRecord: str(d.lastStatusRecord || d.lastHandover) || "—",
  }));

  const horizon = plus(c.today, 14);
  const serviceRows: Row[] = assets.map((a) => ({ a, d: data(a.data) })).filter(({ d }) => str(d.nextMaintenance) && str(d.nextMaintenance) <= horizon).map(({ a, d }) => ({
    asset: `${a.code} · ${a.name}`, site: siteKey(d), nextMaintenance: str(d.nextMaintenance), days: dayDiff(c.today, str(d.nextMaintenance)),
    lastMaintenance: str(d.lastMaintenance) || null, status: str(d.nextMaintenance) < c.today ? "Terlambat" : "≤ 14 hari",
  })).sort((a, b) => Number(a.days) - Number(b.days));
  const overdue = serviceRows.filter((r) => r.status === "Terlambat").length;

  const maintenance = await db.businessRecord.findMany({ where: { companyId, module: "maintenance", status: { not: "CANCELLED" }, date: { gte: c.from, lte: c.to }, ...c.recordBranch }, select: { number: true, date: true, status: true, amount: true, data: true }, orderBy: { date: "asc" }, take: 2000 });
  const assetName = new Map(assets.map((a) => [a.id, `${a.code} · ${a.name}`]));
  const maintenanceRows: Row[] = maintenance.map((m) => {
    const d = data(m.data);
    return {
      number: m.number, date: m.date.toISOString().slice(0, 10), asset: assetName.get(str(d.assetId)) ?? "Aset di luar cakupan",
      type: ({ PREVENTIVE: "Preventif", CORRECTIVE: "Korektif", INSPECTION: "Pemeriksaan" } as Record<string, string>)[str(d.maintenanceType)] ?? str(d.maintenanceType),
      conditionAfter: equipmentStatusLabels[str(d.conditionAfter)] ?? "—", status: m.status, ...(c.financial ? { cost: Number(m.amount) } : {}),
    };
  });

  const equipmentIssues = await db.businessRecord.findMany({ where: { companyId, module: "issues", status: { in: ["DRAFT", "SUBMITTED", "APPROVED"] }, ...c.recordBranch }, select: { number: true, title: true, status: true, data: true }, take: 5000 });
  const issueRows: Row[] = equipmentIssues.filter((i) => str(data(i.data).assetId) && !data(i.data).resolved).map((i) => {
    const d = data(i.data);
    return { number: i.number, title: i.title, asset: assetName.get(str(d.assetId)) ?? "Aset di luar cakupan", priority: str(d.priority), reportedAt: str(d.reportedAt) || null, status: i.status === "DRAFT" ? "Draft" : d.responded ? "Ditangani" : "Baru" };
  });

  const gaps: Row[] = site.map((a) => ({ a, d: data(a.data) })).map(({ a, d }) => ({
    asset: `${a.code} · ${a.name}`,
    problems: [!str(d.projectId) ? "Proyek/site belum diisi" : "", !equipmentStatus(d) ? "Status kesiapan belum diisi" : "", !str(d.nextMaintenance) ? "Jadwal servis berikutnya belum diisi" : ""].filter(Boolean).join("; "),
  })).filter((r) => r.problems);

  const cards: Card[] = [
    { key: "units", label: "Unit alat site", value: units, detail: `${site.length} baris register (lingkup site/proyek)` },
    { key: "readiness", label: "Kesiapan alat (CLN-05)", value: pct(ready, units - unknown), format: "percent",
      detail: `${ready} unit siap dari ${units - unknown} unit berstatus diketahui · cakupan status ${idn(pct(units - unknown, units) ?? 0)}%${units && (units - unknown) / units < READINESS_COVERAGE ? " (di bawah 80%: belum dinilai sebagai KPI)" : ""}`,
      tone: pct(ready, units - unknown) === null || (units - unknown) / units < READINESS_COVERAGE ? undefined : (pct(ready, units - unknown) ?? 0) >= 95 ? "good" : "bad" },
    { key: "notReady", label: "Unit tidak siap", value: notReady, detail: "Perlu servis, dalam perbaikan, rusak atau hilang", tone: notReady ? "warn" : undefined },
    { key: "unknown", label: "Status belum diketahui", value: unknown, detail: "Tidak dihitung dalam persentase kesiapan", tone: unknown ? "warn" : undefined },
    { key: "overdue", label: "Servis terlambat", value: overdue, detail: `${serviceRows.length - overdue} jadwal servis dalam 14 hari`, tone: overdue ? "bad" : undefined },
    { key: "issues", label: "Issue alat terbuka", value: issueRows.length, detail: "Issue dengan alat terkait yang belum selesai" },
  ];
  const sections: Section[] = [
    { key: "readiness", title: "Kesiapan alat per site", description: "Unit = jumlah unit pada baris register. Persentase dihitung dari unit berstatus diketahui.", columns: [
      { key: "site", label: "Site" }, { key: "units", label: "Unit", format: "number" }, { key: "ready", label: "Siap pakai", format: "number" }, { key: "needsService", label: "Perlu servis", format: "number" },
      { key: "repair", label: "Perbaikan", format: "number" }, { key: "damaged", label: "Rusak", format: "number" }, { key: "lost", label: "Hilang", format: "number" },
      { key: "unknown", label: "Belum diketahui", format: "number" }, { key: "readiness", label: "Kesiapan", format: "percent" },
    ], ...limited(readinessRows), empty: "Belum ada alat lingkup site/proyek. Isi Ruang lingkup aset = Site/proyek atau proyek penempatan pada master aset." },
    { key: "notReady", title: "Alat tidak siap / status belum diketahui", columns: [
      { key: "asset", label: "Aset" }, { key: "site", label: "Site" }, { key: "status", label: "Status" }, { key: "units", label: "Unit", format: "number" },
      { key: "custodian", label: "Pemegang" }, { key: "lastRecord", label: "Dokumen terakhir" },
    ], ...limited(notReadyRows), empty: "Semua alat berstatus siap pakai." },
    { key: "service", title: "Jadwal servis terlambat & 14 hari ke depan", columns: [
      { key: "asset", label: "Aset" }, { key: "site", label: "Site" }, { key: "nextMaintenance", label: "Servis berikutnya", format: "date" },
      { key: "days", label: "Selisih hari", format: "number" }, { key: "lastMaintenance", label: "Servis terakhir", format: "date" }, { key: "status", label: "Status" },
    ], ...limited(serviceRows), empty: "Tidak ada servis terlambat atau jatuh tempo dalam 14 hari." },
    { key: "maintenance", title: `Maintenance ${c.month}`, columns: [
      { key: "number", label: "Nomor" }, { key: "date", label: "Tanggal", format: "date" }, { key: "asset", label: "Aset" }, { key: "type", label: "Jenis" },
      { key: "conditionAfter", label: "Status setelah" }, { key: "status", label: "Status dokumen" }, ...(c.financial ? [{ key: "cost", label: "Biaya", format: "money" as const }] : []),
    ], ...limited(maintenanceRows), empty: "Belum ada dokumen maintenance pada bulan ini." },
    { key: "issues", title: "Issue alat terbuka", columns: [
      { key: "number", label: "Nomor" }, { key: "title", label: "Uraian" }, { key: "asset", label: "Alat" }, { key: "priority", label: "Prioritas" },
      { key: "reportedAt", label: "Dilaporkan", format: "datetime" }, { key: "status", label: "Status" },
    ], ...limited(issueRows), empty: "Tidak ada issue alat terbuka." },
    { key: "gaps", title: "Kelengkapan data alat site", columns: [{ key: "asset", label: "Aset" }, { key: "problems", label: "Perlu dilengkapi" }], ...limited(gaps), empty: "Data alat site lengkap." },
  ];
  const notes = [
    "Status kesiapan memakai Status kesiapan alat; bila kosong, kondisi register sumber (mis. \"Baik\") dipakai sebagai siap pakai. Status diperbarui otomatis oleh maintenance (status setelah pekerjaan) dan serah terima aset.",
    ...(site.length ? [] : ["Belum ada alat berlingkup site. Register aset saat ini sebagian besar aset kantor pusat; tandai alat kerja site agar kesiapan per site terhitung."]),
  ];
  return { cards, sections, notes };
}
