/**
 * Operational monitoring (v13): seven recaps over the masters, transactions and source registers of a
 * company — material & chemical stock, equipment, attendance & area plotting, personnel, area cleanliness,
 * operational reports and issues & complaints — plus a one-click standard template for the monitoring
 * masters (checklists, issue categories, report types) that never overwrites existing masters.
 */
import { db } from "../db";
import { authorizeCompany, allowedBranches, AccessError, type Actor } from "../auth";
import { atomic, json } from "../operations/shared";
import { parseChecklistItems } from "../operations/field-ops";
import { monitoringContext, tabsFor, scopeLabel, type MonitoringView } from "./core";
import { stockTab } from "./stock";
import { equipmentTab } from "./equipment";
import { attendanceTab } from "./attendance";
import { personnelTab } from "./personnel";
import { cleanlinessTab } from "./cleanliness";
import { reportsTab } from "./reports";
import { issuesTab } from "./issues";
import { jobsTab } from "./jobs";

export { monitoringTabs } from "./core";
export type { MonitoringView, MonitoringTab, Section, Card, Column } from "./core";

const builders = { stock: stockTab, equipment: equipmentTab, attendance: attendanceTab, personnel: personnelTab, cleanliness: cleanlinessTab, reports: reportsTab, jobs: jobsTab, issues: issuesTab };

export async function monitoringView(actor: Actor, companyId: string, options: { tab?: string; month?: string; date?: string; branchId?: string } = {}): Promise<MonitoringView> {
  const c = await monitoringContext(actor, companyId, options);
  const result = await builders[c.tab](c);
  return { tab: c.tab, month: c.month, date: c.date, scope: scopeLabel(c), financial: c.financial, generatedAt: new Date().toISOString(), tabs: tabsFor(c.role).map((t) => ({ key: t.key, label: t.label })), ...result };
}

/**
 * Standard starting template for the monitoring masters, based on common cleaning-service practice and the
 * KPI master targets. Creates only codes that do not exist yet; report types are created inactive so that
 * no report becomes "missing" before management activates the obligation and its start date.
 */
const template = {
  CHECKLIST: [
    ["CL-UMUM", "Checklist umum area", "GENERAL", ["Lantai bersih, kering dan bebas noda = 2", "Tempat sampah kosong (≤ 3/4) dan bersih", "Debu pada permukaan, kusen dan perabot dibersihkan", "Kaca dan cermin bersih tanpa noda", "Tidak ada bau tidak sedap", "Peralatan kebersihan tersimpan rapi"]],
    ["CL-TOILET", "Checklist toilet & sanitasi", "TOILET", ["Lantai toilet kering dan bersih = 2", "Kloset dan urinoir bersih tanpa kerak = 2", "Wastafel dan kran bersih", "Cermin bersih tanpa noda", "Sabun, tisu dan pengharum tersedia = 2", "Tempat sampah dikosongkan", "Tidak ada bau tidak sedap = 2", "Checklist kebersihan harian terisi"]],
    ["CL-LOBBY", "Checklist lobi & resepsionis", "LOBBY", ["Lantai bersih dan mengilap = 2", "Kaca pintu masuk bebas sidik jari", "Meja resepsionis dan perabot bebas debu", "Tempat sampah dikosongkan", "Keset dan karpet bersih", "Tanaman dan dekorasi bebas debu"]],
    ["CL-OFFICE", "Checklist ruang kerja / kantor", "OFFICE", ["Lantai/karpet bersih = 2", "Meja dan kursi bebas debu", "Tempat sampah dikosongkan", "Jendela dan partisi kaca bersih", "Pantry kecil/dispenser bersih"]],
    ["CL-PANTRY", "Checklist pantry & dapur", "PANTRY", ["Meja dan sink bersih tanpa sisa makanan = 2", "Lantai kering dan bebas minyak = 2", "Peralatan dicuci dan tersimpan", "Tempat sampah tertutup dan dikosongkan", "Kulkas/dispenser bersih"]],
    ["CL-KORIDOR", "Checklist koridor & tangga", "CORRIDOR", ["Lantai koridor dan anak tangga bersih = 2", "Pegangan tangga bersih", "Sudut dan plint bebas debu", "Tidak ada barang menghalangi jalur evakuasi = 2"]],
    ["CL-OUTDOOR", "Checklist luar ruang & parkir", "OUTDOOR", ["Area bebas sampah dan daun berserakan = 2", "Saluran air tidak tersumbat", "Tempat sampah luar dikosongkan", "Rambu dan marka bersih"]],
  ],
  ISSUE_CATEGORY: [
    ["ISS-KEBERSIHAN", "Kebersihan area", 10, 20, "CLEANING"],
    ["ISS-TOILET", "Toilet & sanitasi", 10, 20, "CLEANING"],
    ["ISS-SAMPAH", "Sampah & limbah", 10, 30, "CLEANING"],
    ["ISS-TUMPAHAN", "Tumpahan / kondisi darurat kebersihan", 5, 15, "CLEANING"],
    ["ISS-ALAT", "Kerusakan alat / mesin", 30, 1440, "CLEANING"],
    ["ISS-MATERIAL", "Material / chemical habis", 30, 1440, "CLEANING"],
    ["ISS-PERSONEL", "Personel (kehadiran / sikap)", 30, 480, "MANAGEMENT"],
    ["ISS-LAIN", "Lainnya", 60, 1440, "MANAGEMENT"],
  ],
  REPORT_TYPE: [
    ["LAP-HARIAN", "Laporan harian kebersihan", "DAILY", 1, "INTERNAL"],
    ["LAP-MINGGUAN", "Laporan mingguan supervisor", "WEEKLY", 2, "INTERNAL"],
    ["LAP-BULANAN", "Laporan bulanan ke klien", "MONTHLY", 5, "CLIENT"],
  ],
} as const;

export async function applyMonitoringTemplate(actor: Actor, input: { companyId: string }) {
  const companyId = input.companyId;
  authorizeCompany(actor, companyId, ["ADMIN", "MANAGER"]);
  if (allowedBranches(actor, companyId).length) throw new AccessError("Template master monitoring memerlukan akses seluruh perusahaan.");
  for (const [, , , items] of template.CHECKLIST) parseChecklistItems(items.join("\n"));
  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  return atomic(companyId, async (tx) => {
    const existing = new Set((await tx.masterRecord.findMany({ where: { companyId, kind: { in: ["CHECKLIST", "ISSUE_CATEGORY", "REPORT_TYPE"] } }, select: { kind: true, code: true, data: true, active: true } })).map((m) => `${m.kind}:${m.code}`));
    const activeChecklistTypes = new Set((await tx.masterRecord.findMany({ where: { companyId, kind: "CHECKLIST", active: true }, select: { data: true } })).map((m) => String((m.data as Record<string, unknown>).areaType ?? "")));
    const created: string[] = [], skipped: string[] = [];
    const base = { sourceVerification: "VERIFIED", template: "monitoring-v13", templateNote: "Template standar; tinjau dan sesuaikan dengan kontrak klien." };
    const add = async (kind: string, code: string, name: string, payload: Record<string, unknown>, active = true) => {
      if (existing.has(`${kind}:${code}`)) { skipped.push(code); return; }
      await tx.masterRecord.create({ data: { companyId, kind, code, name, active, data: json({ ...payload, ...base }) } });
      created.push(code);
    };
    for (const [code, name, areaType, items] of template.CHECKLIST) {
      if (activeChecklistTypes.has(areaType)) { skipped.push(code); continue; }
      await add("CHECKLIST", code, name, { areaType, items: items.join("\n") });
    }
    for (const [code, name, responseMinutes, resolutionMinutes, division] of template.ISSUE_CATEGORY)
      await add("ISSUE_CATEGORY", code, name, { responseMinutes, resolutionMinutes, division });
    for (const [code, name, frequency, dueDays, audience] of template.REPORT_TYPE)
      await add("REPORT_TYPE", code, name, { frequency, dueDays, audience, activeFrom: today }, false);
    await tx.auditEvent.create({ data: { companyId, actorId: actor.id, action: "MONITORING_TEMPLATE_APPLIED", entityId: companyId, details: json({ created, skipped }) } });
    return { created, skipped };
  });
}
