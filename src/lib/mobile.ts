/**
 * Read models for the mobile app (PWA under /m): home summary, approval inbox and barcode lookup.
 * Every write from the mobile app goes through the existing engine (saveRecord / transitionRecord), so
 * workflow, segregation of duties, scoping and the audit trail are identical to the web app.
 */
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { authorizeCompany, allowedBranches, assignedRole, type Actor } from "./auth";
import { object, str } from "./operations/shared";
import { modulePolicy, opsVerifierRoles, requiredTier, meetsTier } from "./operations/approval";
import { definitions, financialModules } from "./operations/registry";
import { approverRoles, hrModules } from "./operations/field-ops";
import { masterBranchScope } from "./operations/master-scope";
import { cents } from "./money";

const KPI_ROLES = ["ADMIN", "DIRECTOR", "MANAGER", "FINANCE", "HR", "AUDITOR", "SUPERVISOR"];
/** Today in WIB (UTC+7), the business day of every Kunci site. */
export const todayWib = (now = new Date()) => new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
const moduleName = (key: string) => definitions.find((d) => d.key === key)?.name ?? key;

/** Records the actor can act on now: verify (OPS), approve, or post. Advisory: the engine enforces the rules. */
export async function mobileInbox(actor: Actor, companyId: string) {
  const role = authorizeCompany(actor, companyId);
  const assigned = assignedRole(actor, companyId);
  if (["STAFF", "AUDITOR"].includes(role) || assigned === "EMPLOYEE") return { items: [], total: 0 };
  const branches = allowedBranches(actor, companyId);
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId }, select: { settings: true } });
  const where: Prisma.BusinessRecordWhereInput = {
    companyId, status: { in: ["SUBMITTED", "APPROVED"] },
    ...(branches.length ? { branchId: { in: branches } } : {}),
    ...(role === "HR" ? { module: { in: hrModules } } : {}),
  };
  const records = await db.businessRecord.findMany({ where, orderBy: [{ date: "asc" }, { createdAt: "asc" }], take: 300, include: { lines: { take: 6, orderBy: { id: "asc" } } } });
  const own = (id: string) => !actor.superuser && id === actor.id;
  const items = records.map((r) => {
    const d = object(r.data), policy = modulePolicy(company.settings, r.module);
    let action: "verify" | "approve" | "post" | null = null;
    if (r.status === "SUBMITTED") {
      if (policy?.requireOpsVerification && !d.opsVerifiedBy) {
        if ((actor.superuser || opsVerifierRoles.includes(assigned)) && !own(r.actorId)) action = "verify";
      } else if (approverRoles(r.module).includes(role) && !own(r.actorId) && !(role === "HR" && !hrModules.includes(r.module)) && !(d.opsVerifiedBy && own(str(d.opsVerifiedBy)))
        // Issues are verified only once resolved, and never by whoever resolved them.
        && !(r.module === "issues" && (!d.resolved || own(str((d.resolved as Record<string, unknown>).by))))) {
        // Amount tiers: a document above the actor's limit waits for a higher approver.
        const tier = policy ? requiredTier(policy, cents(String(r.amount))) : null;
        if (!tier || meetsTier(assigned, actor.superuser, tier)) action = "approve";
      }
    } else {
      const receipt = r.module === "purchase" && d.documentType === "RECEIPT";
      const needsFinance = !receipt && (financialModules.has(r.module) || (r.module === "inventory" && d.operation !== "TRANSFER") || (r.module === "maintenance" && Number(r.amount) > 0));
      if (needsFinance ? ["ADMIN", "FINANCE"].includes(role) && !own(str(r.approvedBy)) : ["ADMIN", "MANAGER", "SUPERVISOR", "FINANCE"].includes(role)) action = "post";
    }
    return { r, d, action };
  }).filter((x) => x.action);
  const users = new Map((await db.user.findMany({ where: { id: { in: [...new Set(items.map((x) => x.r.actorId))] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const branchNames = new Map((await db.branch.findMany({ where: { companyId }, select: { id: true, name: true } })).map((b) => [b.id, b.name]));
  return {
    total: items.length,
    items: items.slice(0, 100).map(({ r, d, action }) => ({
      id: r.id, version: r.version, module: r.module, moduleName: moduleName(r.module), number: r.number, title: r.title,
      date: r.date.toISOString().slice(0, 10), amount: String(r.amount), status: r.status, action,
      actionLabel: action === "verify" ? "Verifikasi OPS" : action === "approve" ? "Setujui" : "Posting",
      maker: users.get(r.actorId) ?? "—", branch: r.branchId ? branchNames.get(r.branchId) ?? "—" : "Kantor pusat",
      documentType: str(d.documentType) || null, orderNumber: str(d.orderNumber) || null, note: str(d.purpose || d.notes || d.reason || "").slice(0, 300) || null,
      lines: r.lines.map((l) => ({ description: l.description, quantity: String(l.quantity), unitPrice: String(l.unitPrice), total: String(l.total) })),
    })),
  };
}

/** Home summary for the signed-in user. */
export async function mobileHome(actor: Actor, companyId: string) {
  const role = authorizeCompany(actor, companyId);
  const assigned = assignedRole(actor, companyId);
  const branches = allowedBranches(actor, companyId);
  const today = todayWib();
  const [companies, employee, branchList, mine, inbox] = await Promise.all([
    db.company.findMany({ where: actor.superuser ? {} : { id: { in: actor.grants.map((g) => g.companyId) } }, select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
    db.masterRecord.findFirst({ where: { companyId, kind: "EMPLOYEE", active: true, data: { path: ["userId"], equals: actor.id } }, select: { id: true, code: true, name: true, branchId: true } }),
    db.branch.findMany({ where: { companyId, ...(branches.length ? { id: { in: branches } } : {}) }, select: { id: true, code: true, name: true, latitude: true, longitude: true, radius: true }, orderBy: { code: "asc" } }),
    db.businessRecord.findMany({ where: { companyId, actorId: actor.id }, orderBy: { createdAt: "desc" }, take: 12, select: { id: true, number: true, title: true, module: true, status: true, amount: true, date: true } }),
    mobileInbox(actor, companyId),
  ]);
  const attendance = employee
    ? await db.businessRecord.findFirst({ where: { companyId, module: "attendances", date: new Date(`${today}T00:00:00Z`), data: { path: ["employeeId"], equals: employee.id }, status: { notIn: ["CANCELLED", "REJECTED"] } }, orderBy: { createdAt: "desc" }, select: { id: true, number: true, status: true, version: true, data: true, branchId: true } })
    : null;
  return {
    actor: { id: actor.id, name: actor.name, email: actor.email }, role, assigned, companyId, companies, today,
    employee, branches: branchList.map((b) => ({ ...b, latitude: b.latitude === null ? null : Number(b.latitude), longitude: b.longitude === null ? null : Number(b.longitude) })),
    attendance: attendance ? { id: attendance.id, number: attendance.number, status: attendance.status, version: attendance.version, branchId: attendance.branchId, checkIn: str(object(attendance.data).checkIn) || null, checkOut: str(object(attendance.data).checkOut) || null, geofence: str(object(attendance.data).geofence) || null } : null,
    mine: mine.map((m) => ({ ...m, moduleName: moduleName(m.module), amount: String(m.amount), date: m.date.toISOString().slice(0, 10) })),
    inbox: inbox.total,
    can: {
      approve: !["STAFF", "AUDITOR"].includes(role) && assigned !== "EMPLOYEE",
      request: Boolean(employee) && !["AUDITOR"].includes(role),
      attend: Boolean(employee) && !["AUDITOR"].includes(role),
      kpi: KPI_ROLES.includes(role) && !branches.length,
    },
  };
}

/** Choices for reporting an issue from the phone: active categories, projects and areas in scope. */
export async function mobileIssueOptions(actor: Actor, companyId: string) {
  authorizeCompany(actor, companyId);
  const branches = allowedBranches(actor, companyId), scope = masterBranchScope(branches);
  const [categories, projects, areas, employee] = await Promise.all([
    db.masterRecord.findMany({ where: { companyId, kind: "ISSUE_CATEGORY", active: true }, select: { id: true, code: true, name: true, data: true }, orderBy: { code: "asc" } }),
    db.masterRecord.findMany({ where: { AND: [{ companyId, kind: "PROJECT", active: true }, scope] }, select: { id: true, code: true, name: true, branchId: true }, orderBy: { code: "asc" } }),
    db.masterRecord.findMany({ where: { AND: [{ companyId, kind: "AREA", active: true }, scope] }, select: { id: true, code: true, name: true, data: true }, orderBy: { code: "asc" } }),
    db.masterRecord.findFirst({ where: { companyId, kind: "EMPLOYEE", active: true, data: { path: ["userId"], equals: actor.id } }, select: { data: true } }),
  ]);
  const own = str(object(employee?.data).projectId);
  return {
    categories: categories.map((c) => ({ id: c.id, code: c.code, name: c.name, responseMinutes: Number(object(c.data).responseMinutes) || null, resolutionMinutes: Number(object(c.data).resolutionMinutes) || null })),
    projects, areas: areas.map((a) => ({ id: a.id, code: a.code, name: a.name, projectId: str(object(a.data).projectId) })),
    defaultProjectId: projects.some((p) => p.id === own) ? own : projects.length === 1 ? projects[0].id : null,
  };
}

/** Barcode / code lookup for products, assets and lots within the actor's company and branches. */
export async function mobileLookup(actor: Actor, companyId: string, raw: string) {
  authorizeCompany(actor, companyId);
  const branches = allowedBranches(actor, companyId);
  const code = raw.trim();
  if (!code || code.length > 120) throw new Error("Kode pindaian tidak valid.");
  const master = await db.masterRecord.findFirst({
    where: { companyId, kind: { in: ["PRODUCT", "ASSET"] }, AND: [{ OR: [{ id: code }, { code }, { data: { path: ["barcode"], equals: code } }] }, masterBranchScope(branches)] },
  });
  const lot = master ? null : await db.stockLot.findFirst({ where: { companyId, lotCode: code, ...(branches.length ? { branchId: { in: branches } } : {}) } });
  const productId = master?.kind === "PRODUCT" ? master.id : lot?.productId ?? null;
  const product = master?.kind === "PRODUCT" ? master : productId ? await db.masterRecord.findFirst({ where: { id: productId, companyId } }) : null;
  const lots = productId
    ? await db.stockLot.findMany({ where: { companyId, productId, quantity: { gt: 0 }, ...(branches.length ? { branchId: { in: branches } } : {}) }, orderBy: [{ expiresAt: { sort: "asc", nulls: "last" } }, { lotCode: "asc" }], take: 50 })
    : [];
  const warehouses = new Map((await db.masterRecord.findMany({ where: { companyId, kind: "WAREHOUSE", id: { in: [...new Set(lots.map((l) => l.warehouseId))] } }, select: { id: true, name: true } })).map((w) => [w.id, w.name]));
  const asset = master?.kind === "ASSET" ? object(master.data) : null;
  return {
    code, found: Boolean(master || lot),
    kind: master?.kind ?? (lot ? "LOT" : null),
    product: product ? { id: product.id, code: product.code, name: product.name, uom: str(object(product.data).uom), type: str(object(product.data).type), barcode: str(object(product.data).barcode) || null } : null,
    asset: master && asset ? { id: master.id, code: master.code, name: master.name, serial: str(asset.serial) || null, custodian: str(asset.custodian) || null, location: str(asset.location) || null, condition: str(asset.condition) || null, nextMaintenance: str(asset.nextMaintenance) || null } : null,
    lots: lots.map((l) => ({ lotCode: l.lotCode, warehouse: warehouses.get(l.warehouseId) ?? "—", quantity: String(l.quantity), expiresAt: l.expiresAt?.toISOString().slice(0, 10) ?? null, quarantined: l.quarantined })),
    onHand: lots.reduce((s, l) => s + Number(l.quantity), 0),
  };
}
