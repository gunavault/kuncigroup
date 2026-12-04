/**
 * Issue & complaint monitoring: issues reported in the month by category and site, open issues with their
 * age against the SLA snapshot taken when the issue was recorded, first-response and resolution times and
 * SLA compliance of issues resolved in the month. Times are minutes from "reported at" to the server-stamped
 * response/resolution (or the stated time recorded with it).
 */
import { db } from "../db";
import { str } from "../operations/shared";
import { issuePriorityLabels, issueSourceLabels } from "../operations/registry";
import { wibDate } from "../operations/field-ops";
import { type Ctx, type Card, type Section, type Row, data, limited, pct, idn, round1, projectLabel, projectVisible, masterNames } from "./core";

export type IssueState = "DRAFT" | "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED" | "REJECTED";
export const issueStateLabels: Record<IssueState, string> = { DRAFT: "Draft (belum dilaporkan)", OPEN: "Baru", IN_PROGRESS: "Ditangani", RESOLVED: "Selesai, menunggu verifikasi", CLOSED: "Ditutup", REJECTED: "Ditolak" };
export function issueState(status: string, d: Record<string, unknown>): IssueState {
  if (status === "POSTED") return "CLOSED";
  if (status === "REJECTED") return "REJECTED";
  if (status === "DRAFT") return "DRAFT";
  if (status === "APPROVED" || d.resolved) return "RESOLVED";
  return d.responded ? "IN_PROGRESS" : "OPEN";
}
const minutes = (v: unknown) => { const n = Number(data(v).minutes); return Number.isFinite(n) ? n : null; };
const avg = (list: number[]) => (list.length ? round1(list.reduce((s, n) => s + n, 0) / list.length) : null);

export async function issuesTab(c: Ctx) {
  const { companyId } = c;
  const now = Date.now();
  const rows = (await db.businessRecord.findMany({
    where: { companyId, module: "issues", status: { not: "CANCELLED" }, ...c.recordBranch, OR: [{ date: { gte: c.from, lte: c.to } }, { status: { in: ["DRAFT", "SUBMITTED", "APPROVED"] } }, { updatedAt: { gte: c.from } }] },
    select: { number: true, title: true, status: true, date: true, data: true }, orderBy: { date: "asc" }, take: 10000,
  })).map((r) => ({ ...r, d: data(r.data) })).filter((r) => projectVisible(c, r.d.projectId));
  const categories = await masterNames(companyId, rows.map((r) => str(r.d.categoryId)));
  const inMonth = (iso: unknown) => Boolean(str(iso)) && wibDate(new Date(str(iso))).startsWith(c.month);
  const reported = rows.filter((r) => r.status !== "DRAFT" && inMonth(r.d.reportedAt));
  const responded = rows.filter((r) => r.d.responded && inMonth(data(r.d.responded).at));
  const resolved = rows.filter((r) => r.d.resolved && inMonth(data(r.d.resolved).at) && r.status !== "REJECTED");
  const open = rows.filter((r) => ["OPEN", "IN_PROGRESS"].includes(issueState(r.status, r.d)));
  const age = (r: (typeof rows)[number]) => Math.max(0, Math.round((now - Date.parse(str(r.d.reportedAt))) / 60000));
  const overdue = open.filter((r) => age(r) > (Number(r.d.slaResolutionMinutes) || Infinity));
  const met = (r: (typeof rows)[number]) => (minutes(r.d.resolved) ?? Infinity) <= (Number(r.d.slaResolutionMinutes) || 0);
  const responseMet = (r: (typeof rows)[number]) => (minutes(r.d.responded) ?? Infinity) <= (Number(r.d.slaResponseMinutes) || 0);

  const group = (key: (r: (typeof rows)[number]) => string, label: (k: string) => string) => {
    const keys = new Set([...reported, ...resolved, ...open].map(key));
    return [...keys].map((k) => {
      const rep = reported.filter((r) => key(r) === k), res = resolved.filter((r) => key(r) === k), op = open.filter((r) => key(r) === k);
      return {
        name: label(k), reported: rep.length, resolved: res.length, open: op.length, overdue: op.filter((r) => overdue.includes(r)).length,
        avgResponse: avg(responded.filter((r) => key(r) === k).map((r) => minutes(r.d.responded)!).filter((n) => n !== null)),
        avgResolution: avg(res.map((r) => minutes(r.d.resolved)!).filter((n) => n !== null)), sla: pct(res.filter(met).length, res.length),
      } as Row;
    }).sort((a, b) => Number(b.reported) - Number(a.reported));
  };
  const categoryRows = group((r) => str(r.d.categoryId), (k) => categories.get(k) ?? "Kategori nonaktif");
  const projectRows = group((r) => str(r.d.projectId), (k) => projectLabel(c, k));
  const assignees = await masterNames(companyId, open.map((r) => str(r.d.assigneeId)));
  const openRows: Row[] = open.map((r) => ({
    number: r.number, title: r.title, reportedAt: str(r.d.reportedAt) || null, project: projectLabel(c, r.d.projectId), category: categories.get(str(r.d.categoryId)) ?? "—",
    priority: issuePriorityLabels[str(r.d.priority)] ?? str(r.d.priority), state: issueStateLabels[issueState(r.status, r.d)], assignee: assignees.get(str(r.d.assigneeId)) ?? "—",
    age: age(r), sla: Number(r.d.slaResolutionMinutes) || null, slaStatus: overdue.includes(r) ? "Lewat SLA" : "Dalam SLA",
  })).sort((a, b) => Number(b.age) - Number(a.age));
  const resolvedRows: Row[] = resolved.map((r) => ({
    number: r.number, title: r.title, source: issueSourceLabels[str(r.d.source)] ?? str(r.d.source), category: categories.get(str(r.d.categoryId)) ?? "—",
    response: minutes(r.d.responded), resolution: minutes(r.d.resolved), slaResponse: Number(r.d.slaResponseMinutes) || null, slaResolution: Number(r.d.slaResolutionMinutes) || null,
    result: met(r) ? "Memenuhi SLA" : "Lewat SLA", state: issueStateLabels[issueState(r.status, r.d)],
  }));

  const responseAvg = avg(responded.map((r) => minutes(r.d.responded)!).filter((n) => n !== null));
  const resolutionAvg = avg(resolved.map((r) => minutes(r.d.resolved)!).filter((n) => n !== null));
  const slaRate = pct(resolved.filter(met).length, resolved.length);
  const cards: Card[] = [
    { key: "reported", label: "Issue dilaporkan bulan ini", value: reported.length, detail: `${reported.filter((r) => r.d.source === "CLIENT").length} keluhan klien` },
    { key: "open", label: "Issue terbuka", value: open.length, detail: `${open.filter((r) => issueState(r.status, r.d) === "OPEN").length} belum direspons`, tone: open.length ? "warn" : undefined },
    { key: "overdue", label: "Terbuka lewat SLA", value: overdue.length, detail: "Umur issue melebihi target penyelesaian kategori", tone: overdue.length ? "bad" : "good" },
    { key: "response", label: "Rata-rata respons", value: responseAvg, format: "minutes", detail: `${responded.length} respons pada bulan ini · ${idn(pct(responded.filter(responseMet).length, responded.length))}% sesuai target` },
    { key: "resolution", label: "Rata-rata penyelesaian", value: resolutionAvg, format: "minutes", detail: `${resolved.length} issue selesai pada bulan ini (dasar KPI CLN-03 untuk keluhan klien terverifikasi)` },
    { key: "sla", label: "Penyelesaian sesuai SLA", value: slaRate, format: "percent", detail: "Issue selesai dalam target penyelesaian kategori", tone: slaRate === null ? undefined : slaRate >= 95 ? "good" : "bad" },
  ];
  const groupColumns = (label: string) => [
    { key: "name", label }, { key: "reported", label: "Dilaporkan", format: "number" as const }, { key: "resolved", label: "Selesai", format: "number" as const },
    { key: "open", label: "Terbuka", format: "number" as const }, { key: "overdue", label: "Lewat SLA", format: "number" as const },
    { key: "avgResponse", label: "Respons rata-rata", format: "minutes" as const }, { key: "avgResolution", label: "Penyelesaian rata-rata", format: "minutes" as const }, { key: "sla", label: "Sesuai SLA", format: "percent" as const },
  ];
  const sections: Section[] = [
    { key: "open", title: "Issue terbuka", description: "Diurutkan dari yang paling lama; umur dihitung sejak laporan diterima.", columns: [
      { key: "number", label: "Nomor" }, { key: "title", label: "Uraian" }, { key: "reportedAt", label: "Dilaporkan", format: "datetime" }, { key: "project", label: "Site" },
      { key: "category", label: "Kategori" }, { key: "priority", label: "Prioritas" }, { key: "state", label: "Status" }, { key: "assignee", label: "Penanggung jawab" },
      { key: "age", label: "Umur", format: "minutes" }, { key: "sla", label: "Target selesai", format: "minutes" }, { key: "slaStatus", label: "SLA" },
    ], ...limited(openRows), empty: "Tidak ada issue terbuka." },
    { key: "categories", title: "Rekap per kategori", columns: groupColumns("Kategori"), ...limited(categoryRows), empty: "Belum ada issue pada bulan ini." },
    { key: "projects", title: "Rekap per site", columns: groupColumns("Site"), ...limited(projectRows), empty: "Belum ada issue pada bulan ini." },
    { key: "resolved", title: `Issue selesai ${c.month}`, columns: [
      { key: "number", label: "Nomor" }, { key: "title", label: "Uraian" }, { key: "source", label: "Sumber" }, { key: "category", label: "Kategori" },
      { key: "response", label: "Respons", format: "minutes" }, { key: "resolution", label: "Penyelesaian", format: "minutes" }, { key: "slaResponse", label: "Target respons", format: "minutes" },
      { key: "slaResolution", label: "Target selesai", format: "minutes" }, { key: "result", label: "SLA" }, { key: "state", label: "Status" },
    ], ...limited(resolvedRows), empty: "Belum ada issue yang selesai pada bulan ini." },
  ];
  const notes = [
    "Target SLA diambil dari kategori saat issue dicatat, sehingga perubahan kategori kemudian tidak mengubah penilaian issue lama. KPI CLN-03 memakai keluhan klien yang penyelesaiannya sudah diverifikasi.",
  ];
  return { cards, sections, notes };
}
