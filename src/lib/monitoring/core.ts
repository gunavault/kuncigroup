/**
 * Shared context for the operational monitoring recaps (v13). Every recap is scoped to the company, to the
 * actor's branches (and the selected branch) and to one month; money appears only for financial roles.
 * Recaps never invent values: empty sources stay empty and are explained in the notes.
 */
import type { Prisma, Role } from "@prisma/client";
import { db } from "../db";
import { authorizeCompany, allowedBranches, AccessError, type Actor } from "../auth";
import { masterBranchScope } from "../operations/master-scope";
import { object, str } from "../operations/shared";
import { wibDate } from "../operations/field-ops";

export const monitoringTabs = [
  { key: "stock", label: "Stok material & chemical" },
  { key: "equipment", label: "Peralatan & mesin" },
  { key: "attendance", label: "Absensi & plotting area" },
  { key: "personnel", label: "Personel" },
  { key: "cleanliness", label: "Kebersihan area" },
  { key: "reports", label: "Laporan operasional" },
  { key: "jobs", label: "Job order & penagihan" },
  { key: "issues", label: "Issue & keluhan" },
] as const;
export type MonitoringTab = (typeof monitoringTabs)[number]["key"];
export type Format = "number" | "money" | "percent" | "date" | "datetime" | "minutes" | "text";
export type Column = { key: string; label: string; format?: Format };
export type Row = Record<string, string | number | null>;
export type Section = { key: string; title: string; description?: string; columns: Column[]; rows: Row[]; empty: string; total?: number };
export type Card = { key: string; label: string; value: number | null; format?: Format; detail: string; tone?: "good" | "warn" | "bad" };
export type MonitoringView = {
  tab: MonitoringTab; month: string; date: string; scope: string; financial: boolean; generatedAt: string;
  tabs: { key: MonitoringTab; label: string }[]; cards: Card[]; sections: Section[]; notes: string[];
};

const VIEW_ROLES: Role[] = ["ADMIN", "MANAGER", "FINANCE", "HR", "SUPERVISOR", "AUDITOR"];
const HR_TABS: MonitoringTab[] = ["attendance", "personnel", "cleanliness"];
export const ROW_LIMIT = 200;

export type Project = { id: string; code: string; name: string; branchId: string | null; active: boolean; data: Record<string, unknown> };
export type Ctx = {
  actor: Actor; companyId: string; role: Role; tab: MonitoringTab;
  month: string; monthStart: string; monthEnd: string; from: Date; to: Date; today: string; asOf: string; date: string;
  branches: string[]; branchId?: string; financial: boolean; hrDetail: boolean;
  recordBranch: Prisma.BusinessRecordWhereInput; masterScope: Prisma.MasterRecordWhereInput; branchIds: string[] | null;
  projects: Map<string, Project>;
};

export const isMonth = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
export const monthEndOf = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).toISOString().slice(0, 10);
export const shiftMonth = (m: string, delta: number) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + delta, 1)).toISOString().slice(0, 7);
export const round1 = (n: number) => Math.round(n * 10) / 10;
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const pct = (n: number, d: number) => (d > 0 ? round1((n / d) * 100) : null);
/** A number written for Indonesian readers inside a sentence (decimal comma, thousands dot). */
export const idn = (n: number | null | undefined, digits = 2) => (n === null || n === undefined ? "—" : n.toLocaleString("id-ID", { maximumFractionDigits: digits }));
export const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
export const plus = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
export const data = (v: unknown) => object(v);
export const limited = (rows: Row[]) => ({ rows: rows.slice(0, ROW_LIMIT), ...(rows.length > ROW_LIMIT ? { total: rows.length } : {}) });

export function tabsFor(role: Role) {
  return monitoringTabs.filter((t) => role !== "HR" || HR_TABS.includes(t.key));
}

/** Authorizes the recap and resolves the month, the plotting date and the branch scope. */
export async function monitoringContext(actor: Actor, companyId: string, options: { tab?: string; month?: string; date?: string; branchId?: string }): Promise<Ctx> {
  const role = authorizeCompany(actor, companyId, VIEW_ROLES, options.branchId || undefined);
  const tab = (monitoringTabs.find((t) => t.key === options.tab)?.key ?? "stock") as MonitoringTab;
  if (!tabsFor(role).some((t) => t.key === tab)) throw new AccessError("Rekap ini di luar akses peran Anda.");
  const today = wibDate(new Date());
  const month = options.month && isMonth(options.month) ? options.month : today.slice(0, 7);
  const monthStart = `${month}-01`, monthEnd = monthEndOf(month);
  const asOf = monthEnd < today ? monthEnd : today;
  const date = options.date && /^\d{4}-\d{2}-\d{2}$/.test(options.date) && options.date.startsWith(month) ? options.date : asOf < monthStart ? monthStart : asOf;
  const branches = allowedBranches(actor, companyId);
  const branchId = options.branchId || undefined;
  const branchIds = branchId ? [branchId] : branches.length ? branches : null;
  const masterScope = masterBranchScope(branches, branchId);
  const projectRows = await db.masterRecord.findMany({ where: { AND: [{ companyId, kind: "PROJECT" }, masterScope] }, select: { id: true, code: true, name: true, branchId: true, active: true, data: true }, orderBy: { code: "asc" } });
  return {
    actor, companyId, role, tab, month, monthStart, monthEnd, today, asOf, date,
    from: new Date(`${monthStart}T00:00:00Z`), to: new Date(`${monthEnd}T00:00:00Z`),
    branches, branchId, branchIds,
    financial: ["ADMIN", "MANAGER", "FINANCE", "AUDITOR"].includes(role),
    hrDetail: ["ADMIN", "MANAGER", "HR", "AUDITOR"].includes(role),
    recordBranch: branchIds ? { branchId: { in: branchIds } } : {},
    masterScope,
    projects: new Map(projectRows.map((p) => [p.id, { ...p, data: object(p.data) }])),
  };
}

export const projectLabel = (c: Ctx, id: unknown) => {
  const p = c.projects.get(str(id));
  return p ? `${p.code} · ${p.name}` : str(id) ? "Proyek di luar cakupan" : "Tanpa proyek";
};
/** Records of other branches or out-of-scope projects are excluded from branch-scoped recaps. */
export const projectVisible = (c: Ctx, id: unknown) => !c.branchIds || c.projects.has(str(id));
export const scopeLabel = (c: Ctx) => `${c.branchId ? "Cabang terpilih" : c.branches.length ? "Cabang dalam hak akses" : "Seluruh perusahaan"} · ${c.month}`;
export const employeeNames = async (companyId: string, ids: string[]) =>
  new Map((await db.masterRecord.findMany({ where: { companyId, kind: "EMPLOYEE", id: { in: [...new Set(ids.filter(Boolean))] } }, select: { id: true, name: true } })).map((e) => [e.id, e.name]));
export const masterNames = async (companyId: string, ids: string[]) =>
  new Map((await db.masterRecord.findMany({ where: { companyId, id: { in: [...new Set(ids.filter(Boolean))] } }, select: { id: true, code: true, name: true } })).map((m) => [m.id, `${m.code} · ${m.name}`]));
