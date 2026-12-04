/**
 * Automatic KPI realizations proven by the monitoring documents (company-wide, cleaning projects only):
 * - CLN-01: Σ passed ÷ Σ total checklist points of verified area inspections in the month;
 * - CLN-03: average minutes from report to resolution of verified client complaints resolved in the month;
 * - CLN-05: ready units ÷ units with a known status of site equipment, for the current month only, because
 *   the equipment status is a current state and has no history to evaluate past months with.
 * Without documents the value stays null (manual realization with evidence remains possible).
 */
import { db } from "../db";
import { str } from "../operations/shared";
import { equipmentStatus, assetUnits, wibDate } from "../operations/field-ops";
import { inspections } from "./cleanliness";
import { isSiteEquipment, READINESS_COVERAGE } from "./equipment";
import { data, monthEndOf, round1, round2 } from "./core";

type Auto = { value: number | null; basis: string; details?: { label: string; value: string }[] };
const bounds = (month: string) => ({ from: new Date(`${month}-01T00:00:00Z`), to: new Date(`${monthEndOf(month)}T00:00:00Z`) });
async function cleaningProjects(companyId: string) {
  const rows = await db.masterRecord.findMany({ where: { companyId, kind: "PROJECT" }, select: { id: true, code: true, name: true, data: true } });
  return new Map(rows.filter((p) => str(data(p.data).cluster) === "CLEANING").map((p) => [p.id, `${p.code} · ${p.name}`]));
}

export async function cleanlinessKpi(companyId: string, month: string): Promise<Auto> {
  const { from, to } = bounds(month), projects = await cleaningProjects(companyId);
  const list = (await inspections(companyId, from, to)).filter((i) => ["APPROVED", "POSTED"].includes(i.status) && projects.has(str(i.data.projectId)));
  if (!list.length) return { value: null, basis: `Belum ada inspeksi kebersihan area terverifikasi pada ${month} (Quality → inspeksi area).` };
  const sum = (items: typeof list, key: string) => items.reduce((s, i) => s + (Number(i.data[key]) || 0), 0);
  const total = sum(list, "totalPoints"), passed = sum(list, "passedPoints");
  const byProject = new Map<string, typeof list>();
  for (const i of list) byProject.set(str(i.data.projectId), [...(byProject.get(str(i.data.projectId)) ?? []), i]);
  return {
    value: round2((passed / total) * 100),
    basis: `${list.length} inspeksi area terverifikasi pada ${month} (${new Set(list.map((i) => str(i.data.areaId))).size} area): ${passed} dari ${total} poin checklist lulus.`,
    details: [...byProject.entries()].map(([p, items]) => ({ label: projects.get(p) ?? p, value: `${round2((sum(items, "passedPoints") / sum(items, "totalPoints")) * 100)}% (${items.length} inspeksi)` })),
  };
}

export async function complaintKpi(companyId: string, month: string): Promise<Auto> {
  const projects = await cleaningProjects(companyId);
  const rows = await db.businessRecord.findMany({ where: { companyId, module: "issues", status: { in: ["APPROVED", "POSTED"] }, data: { path: ["source"], equals: "CLIENT" } }, select: { data: true }, take: 20000 });
  const resolved = rows.map((r) => data(r.data)).filter((d) => projects.has(str(d.projectId)) && d.resolved && wibDate(new Date(str(data(d.resolved).at))).startsWith(month));
  const minutes = resolved.map((d) => Number(data(d.resolved).minutes)).filter((n) => Number.isFinite(n));
  if (!minutes.length) return { value: null, basis: `Belum ada keluhan klien terverifikasi yang selesai pada ${month} (Issue & Keluhan).` };
  const met = resolved.filter((d) => Number(data(d.resolved).minutes) <= Number(d.slaResolutionMinutes)).length;
  return {
    value: round1(minutes.reduce((s, n) => s + n, 0) / minutes.length),
    basis: `${minutes.length} keluhan klien terverifikasi selesai pada ${month}: rata-rata menit sejak laporan diterima hingga selesai; ${met} memenuhi target penyelesaian kategori.`,
  };
}

export async function readinessKpi(companyId: string, month: string): Promise<Auto> {
  const current = wibDate(new Date()).slice(0, 7);
  if (month !== current) return { value: null, basis: `Status kesiapan alat adalah kondisi terkini (${current}); tidak dipakai untuk menilai ${month}.` };
  const projects = await cleaningProjects(companyId);
  const assets = await db.masterRecord.findMany({ where: { companyId, kind: "ASSET", active: true }, select: { data: true } });
  let units = 0, ready = 0, unknown = 0;
  for (const a of assets) {
    const d = data(a.data);
    if (!isSiteEquipment(d) || (str(d.projectId) && !projects.has(str(d.projectId)))) continue;
    const status = equipmentStatus(d), n = assetUnits(d);
    if (status === "DISPOSED") continue;
    if (!status) { unknown += n; continue; }
    units += n;
    if (status === "READY") ready += n;
  }
  if (!units) return { value: null, basis: `Belum ada alat site berstatus kesiapan diketahui${unknown ? ` (${unknown} unit tanpa status)` : ""}.` };
  // A score from a small known share of the inventory would misstate readiness; it waits for coverage.
  if (units / (units + unknown) < READINESS_COVERAGE)
    return { value: null, basis: `Status kesiapan baru diketahui untuk ${units} dari ${units + unknown} unit alat site (${round1((units / (units + unknown)) * 100)}%); KPI dinilai bila minimal 80% unit berstatus diketahui. Lengkapi Status kesiapan alat di register aset.` };
  return { value: round2((ready / units) * 100), basis: `${ready} dari ${units} unit alat site siap pakai per ${wibDate(new Date())}${unknown ? `; ${unknown} unit tanpa status tidak dihitung` : ""}.` };
}
