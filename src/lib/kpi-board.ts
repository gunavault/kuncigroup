/**
 * KPI board per company and month: automatic realizations computed from ERP data where the data
 * exists, manual realizations (with evidence) for the rest, scores and division summaries.
 * Automatic values are never overwritten by manual input; missing data stays "no realization".
 */
import { Prisma, type Role } from "@prisma/client";
import { db } from "./db";
import { authorizeCompany, allowedBranches, assignedRole, AccessError, type Actor } from "./auth";
import { atomic, object, json, str } from "./operations/shared";
import { groupOf } from "./management-report";
import { divisionLabel, divisionScore, kpiByCode, kpiCatalog, kpiScore, kpisForModule, meetsMinimum, predicate, type Division, type KpiDefinition } from "./kpi-catalog";

const VIEW_ROLES: Role[] = ["ADMIN", "DIRECTOR", "MANAGER", "FINANCE", "HR", "AUDITOR", "SUPERVISOR"];
const EDIT_ROLES: Role[] = ["ADMIN", "DIRECTOR", "MANAGER", "FINANCE", "HR"];
const monthKey = (m: string) => `_kpi:${m}`;
const isMonth = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const rp = (n: number) => `Rp${Math.round(n).toLocaleString("id-ID")}`;
const r1 = (n: number) => Math.round(n * 10) / 10, r2 = (n: number) => Math.round(n * 100) / 100;
type Auto = { value: number | null; basis: string; details?: { label: string; value: string }[] };
type Manual = { value: number; evidence: string; by: string; name: string; at: string };

function scope(actor: Actor, companyId: string, roles: readonly Role[]) {
  const role = authorizeCompany(actor, companyId, [...roles]);
  if (allowedBranches(actor, companyId).length) throw new AccessError("KPI perusahaan memerlukan akses seluruh perusahaan.");
  return role;
}

async function latestMonth(companyId: string) {
  const [ledger] = await db.$queryRaw<{ m: string | null }[]>(Prisma.sql`SELECT to_char(max(transaction_date),'YYYY-MM') m FROM journal_entries WHERE company_id=${companyId} AND status='POSTED' AND type NOT IN ('OPENING','CLOSING')`);
  return ledger?.m ?? new Date().toISOString().slice(0, 7);
}

/** Automatic realizations that the ERP can prove for the month. */
async function automatic(companyId: string, month: string, codes: Set<string>): Promise<Record<string, Auto>> {
  const out: Record<string, Auto> = {};
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId } });
  const config = object(object(company.settings).accounting);
  const facts = (sheet: string) => db.sourceFact.findMany({ where: { companyId, sheet }, select: { row: true, data: true } });
  const cells = (d: unknown) => object(object(d).cells);
  const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

  if (codes.has("MGT-01")) {
    // Gross margin over the fiscal period that contains the month: where labour is booked as a period
    // estimate (working-paper AJP), a single month's margin is not meaningful.
    const [period] = await db.$queryRaw<{ id: string; name: string }[]>(Prisma.sql`SELECT id, name FROM fiscal_periods WHERE company_id=${companyId} AND start_date<=${`${month}-01`}::date AND end_date>=${`${month}-01`}::date ORDER BY start_date DESC LIMIT 1`);
    const periodId = period?.id ?? "";
    const groupsRows = await db.$queryRaw<{ code: string; g: string | null }[]>(Prisma.sql`SELECT DISTINCT data->>'accountCode' AS code, data->>'16' AS g FROM source_facts WHERE "companyId"=${companyId} AND kind='FINANCIAL_JOURNAL'`);
    const groups = new Map(groupsRows.filter((g) => g.code && g.g).map((g) => [g.code, String(g.g)]));
    const rows = await db.$queryRaw<{ code: string; category: string; net: string }[]>(Prisma.sql`
      SELECT a.code, a.category::text AS category, SUM(l.debit-l.credit)::text AS net FROM journal_lines l JOIN journal_entries e ON e.id=l.journal_entry_id JOIN chart_of_accounts a ON a.id=l.account_id
      WHERE e.company_id=${companyId} AND e.status='POSTED' AND e.type NOT IN ('OPENING','CLOSING') AND e.fiscal_period_id=${periodId} AND a.category IN ('PENDAPATAN','BEBAN') GROUP BY 1,2`);
    let revenue = 0, direct = 0;
    for (const r of rows) {
      const g = groupOf(r.code, r.category, groups);
      if (g === "PENDAPATAN") revenue -= Number(r.net);
      if (g === "HPP") direct += Number(r.net);
    }
    const sites = await db.$queryRaw<{ site: string | null; rev: string; direct: string }[]>(Prisma.sql`
      SELECT f.data->>'13' AS site,
        SUM(CASE WHEN f.data->>'16'='PENDAPATAN' THEN coalesce(f.credit,0)-coalesce(f.debit,0) ELSE 0 END)::text AS rev,
        SUM(CASE WHEN f.data->>'16'='HPP' THEN coalesce(f.debit,0)-coalesce(f.credit,0) ELSE 0 END)::text AS direct
      FROM source_facts f JOIN journal_entries e ON e.id=f.data->'ledger'->>'journalId'
      WHERE f."companyId"=${companyId} AND f.kind='FINANCIAL_JOURNAL' AND e.status='POSTED' AND e.fiscal_period_id=${periodId}
      GROUP BY 1 HAVING SUM(CASE WHEN f.data->>'16'='PENDAPATAN' THEN coalesce(f.credit,0)-coalesce(f.debit,0) ELSE 0 END)>0`);
    out["MGT-01"] = !period
      ? { value: null, basis: `Tidak ada periode fiskal yang memuat ${month}.` }
      : revenue > 0
        ? { value: r2(((revenue - direct) / revenue) * 100), basis: `Buku besar periode ${period.name}: pendapatan ${rp(revenue)}, biaya langsung (HPP, termasuk estimasi tenaga kerja) ${rp(direct)}.`, details: sites.map((s) => ({ label: `${s.site ?? "Tanpa site"} (atribusi site kertas kerja; estimasi tenaga kerja tanpa site tidak ikut)`, value: `${r2(((Number(s.rev) - Number(s.direct)) / Number(s.rev)) * 100)}%` })) }
        : { value: null, basis: `Belum ada pendapatan terposting pada periode ${period.name}.` };
  }

  if (codes.has("MGT-06") || codes.has("CLN-04")) {
    const inv = (await facts("INV")).map((f) => cells(f.data)).filter((c) => /INV/i.test(String(c["2"] ?? "")) && day(c["3"]));
    if (codes.has("MGT-06")) {
      // Only receipts proven by date and amount count; a receipt date without an amount is not proof of payment.
      const amountKnown = (c: Record<string, unknown>) => [c["16"], c["15"]].some((v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)));
      const dated = inv.filter((c) => day(c["13"])?.startsWith(month)), paid = dated.filter(amountKnown);
      const days = paid.map((c) => (Date.parse(day(c["13"])!) - Date.parse(day(c["3"])!)) / 86400000).filter((d) => d >= 0);
      const excluded = dated.length - paid.length;
      out["MGT-06"] = days.length
        ? { value: r1(days.reduce((s, d) => s + d, 0) / days.length), basis: `${days.length} invoice dilunasi pada ${month} (register INV kertas kerja): rata-rata hari dari tanggal invoice ke tanggal terima.${excluded ? ` ${excluded} invoice bertanggal terima tanpa nominal penerimaan tidak dihitung.` : ""}` }
        : { value: null, basis: `Tidak ada pelunasan invoice tercatat pada ${month}.` };
    }
    if (codes.has("CLN-04")) {
      const ratios = object(config.ratios), ids = Array.isArray(ratios.chemicalExpenseIds) ? (ratios.chemicalExpenseIds as string[]) : [];
      const accounts = ids.length ? await db.account.findMany({ where: { id: { in: ids } }, select: { code: true } }) : [];
      const rab = await db.sourceFact.findMany({ where: { companyId, kind: "BUDGET_RAB" }, select: { data: true } });
      const billed = new Set(inv.filter((c) => day(c["3"])!.startsWith(month)).map((c) => String(c["24"] ?? c["6"] ?? "").trim()));
      let budget = 0;
      const sites: string[] = [];
      for (const r of rab) {
        const d = object(r.data);
        if (!["CHEMICAL", "CONSUMABLE"].includes(str(d.category)) || !billed.has(str(d.site))) continue;
        budget += Number(d.monthly) || 0;
        if (!sites.includes(str(d.site))) sites.push(str(d.site));
      }
      if (!accounts.length) out["CLN-04"] = { value: null, basis: "Akun biaya chemical belum dipetakan (Pengaturan → klasifikasi akun rasio)." };
      else if (!budget) out["CLN-04"] = { value: null, basis: `Tidak ada site dengan RAB chemical yang ditagihkan pada ${month}.` };
      else {
        const [act] = await db.$queryRaw<{ v: string | null }[]>(Prisma.sql`
          SELECT SUM(coalesce(f.debit,0)-coalesce(f.credit,0))::text AS v FROM source_facts f JOIN journal_entries e ON e.id=f.data->'ledger'->>'journalId'
          WHERE f."companyId"=${companyId} AND f.kind='FINANCIAL_JOURNAL' AND e.status='POSTED' AND to_char(e.transaction_date,'YYYY-MM')=${month}
            AND f.data->>'13' IN (${Prisma.join(sites)}) AND f.data->>'accountCode' IN (${Prisma.join(accounts.map((a) => a.code))})`);
        const actual = Number(act?.v ?? 0), variance = r2(((actual - budget) / budget) * 100);
        const text = `RAB chemical & consumable ${rp(budget)} (site ${sites.join(", ")}) vs realisasi pembelian ${rp(actual)} pada akun ${accounts.map((a) => a.code).join(", ")} (${variance}%).`;
        // A realization far below the budget means purchases are not attributed to the site (e.g. booked at
        // head office) or consumption is not recorded; scoring it as "efficient" would be misleading.
        out["CLN-04"] = actual < budget * 0.5
          ? { value: null, basis: `Indikatif, tidak diberi skor: ${text} Realisasi < 50% RAB menandakan pembelian/pemakaian belum teratribusi ke site. Isi realisasi dari kartu stok gudang.` }
          : { value: variance, basis: `${text} Proksi dari pembelian yang dibukukan per site; pemakaian dari kartu stok belum tersedia.` };
      }
    }
  }

  if (codes.has("CLN-06")) {
    const rows = await db.$queryRaw<{ s: string | null; n: number; mn: string; mx: string }[]>(Prisma.sql`
      SELECT data->>'attendanceStatus' AS s, count(*)::int AS n, min("effectiveDate")::text AS mn, max("effectiveDate")::text AS mx FROM source_facts
      WHERE "companyId"=${companyId} AND kind='ATTENDANCE' AND to_char("effectiveDate",'YYYY-MM')=${month} GROUP BY 1`);
    const count = (s: string) => rows.filter((r) => r.s === s).reduce((t, r) => t + r.n, 0);
    const filled = count("HADIR"), unknown = count("TIDAK_DIKETAHUI"), off = count("OFF");
    const required = rows.reduce((t, r) => t + r.n, 0) - off - unknown;
    const from = rows.map((r) => r.mn).sort()[0], to = rows.map((r) => r.mx).sort().at(-1);
    out["CLN-06"] = required > 0
      ? { value: r2((filled / required) * 100), basis: `Absensi harian ${from} s.d. ${to}: ${filled} hari hadir dari ${required} hari kerja terjadwal (OFF dan ${unknown} status tidak diketahui dikecualikan). Proksi: personel pengganti (backup) belum tercatat.` }
      : { value: null, basis: `Belum ada absensi harian pada ${month}.` };
  }

  if (codes.has("MGT-04")) {
    const employees = await db.masterRecord.findMany({ where: { companyId, kind: "EMPLOYEE" }, select: { active: true, data: true } });
    const missing = employees.filter((e) => !e.active && !str(object(e.data).resignedAt)).length;
    if (!employees.length) out["MGT-04"] = { value: null, basis: "Belum ada master karyawan." };
    else if (missing) out["MGT-04"] = { value: null, basis: `${missing} karyawan nonaktif belum memiliki tanggal keluar; turnover tidak dihitung agar tidak menyesatkan. Lengkapi tanggal resign di master karyawan.` };
    else {
      const start = `${month}-01`, end = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10);
      const activeOn = (d: string) => employees.filter((e) => { const x = object(e.data), j = str(x.joinedAt), r = str(x.resignedAt); return (!j || j <= d) && (!r || r > d); }).length;
      const left = employees.filter((e) => { const r = str(object(e.data).resignedAt); return r >= start && r <= end; }).length;
      const avg = (activeOn(start) + activeOn(end)) / 2;
      out["MGT-04"] = avg > 0 ? { value: r2((left / avg) * 100), basis: `${left} karyawan keluar pada ${month}; rata-rata aktif ${r1(avg)}.` } : { value: null, basis: "Tidak ada karyawan aktif pada bulan ini." };
    }
  }
  return out;
}

export async function kpiBoard(actor: Actor, companyId: string, options: { month?: string; module?: string } = {}) {
  const role = scope(actor, companyId, VIEW_ROLES);
  const month = options.month && isMonth(options.month) ? options.month : await latestMonth(companyId);
  const defs = options.module ? kpisForModule(options.module) : kpiCatalog;
  const [policyRow, manualRow] = await Promise.all([
    db.moduleSetting.findUnique({ where: { companyId_key: { companyId, key: "_kpi_policy" } } }),
    db.moduleSetting.findUnique({ where: { companyId_key: { companyId, key: monthKey(month) } } }),
  ]);
  const cap = Number(object(policyRow?.settings).cap) || 100;
  const manual = object(object(manualRow?.settings).values) as Record<string, Manual>;
  const auto = await automatic(companyId, month, new Set(defs.map((d) => d.code)));
  const items = defs.map((def) => {
    const a = auto[def.code], m = manual[def.code];
    const value = a?.value ?? (m ? Number(m.value) : null);
    const origin: "AUTO" | "MANUAL" | null = a?.value !== null && a?.value !== undefined ? "AUTO" : m ? "MANUAL" : null;
    const score = kpiScore(def, value, cap);
    return {
      ...def, divisionLabel: divisionLabel[def.division], value, origin, score, meetsMinimum: meetsMinimum(def, value),
      basis: origin === "MANUAL" ? `Diisi ${m!.name} (${m!.at.slice(0, 10)}). Bukti: ${m!.evidence}` : a?.basis ?? "Belum ada realisasi. Isi realisasi bulanan beserta bukti sesuai sumber data KPI.",
      autoAvailable: Boolean(a), details: a?.details ?? [], manualAllowed: a?.value === null || a?.value === undefined,
    };
  });
  const divisions = (["CLEANING", "SECURITY", "CATERING", "MANAGEMENT"] as Division[])
    .map((d) => ({ division: d, label: divisionLabel[d], kpis: items.filter((i) => i.division === d).length, ...divisionScore(items.filter((i) => i.division === d)) }))
    .filter((d) => d.kpis > 0);
  const canSetPolicy = actor.superuser || ["ADMIN", "DIRECTOR"].includes(assignedRole(actor, companyId));
  return { companyId, month, cap, role, canEdit: EDIT_ROLES.includes(role as Role), canSetPolicy, items, divisions,
    note: "Skor mengikuti Master KPI: higher is better = realisasi ÷ target ideal; lower is better = target ideal ÷ realisasi; zero tolerance = 0 kasus 100%, ≥1 kasus 0%. Skor divisi hanya dari indikator yang memiliki realisasi; cakupan bobot ditampilkan." };
}

export async function saveKpiRealization(actor: Actor, input: unknown) {
  const d = object(input), companyId = str(d.companyId), month = str(d.month), code = str(d.code), evidence = str(d.evidence).trim();
  const role = scope(actor, companyId, EDIT_ROLES);
  const def = kpiByCode.get(code) as KpiDefinition | undefined;
  if (!def) throw new Error("Kode KPI tidak dikenal.");
  if (!isMonth(month)) throw new Error("Bulan KPI harus berformat YYYY-MM.");
  const clear = d.value === null || d.value === "";
  const value = Number(d.value);
  if (!clear) {
    if (!Number.isFinite(value)) throw new Error("Realisasi harus angka.");
    if (def.polarity === "ZERO" && (!Number.isInteger(value) || value < 0)) throw new Error("Jumlah kasus harus bilangan bulat ≥ 0.");
    if (def.unit === "skor 1–5" && (value < 1 || value > 5)) throw new Error("Skor kepuasan harus 1–5.");
    if (def.unit === "%" && (value < 0 || value > 100)) throw new Error("Persentase harus 0–100.");
    if (["menit", "hari"].includes(def.unit) && value < 0) throw new Error("Nilai waktu tidak boleh negatif.");
    if (evidence.length < 10 || evidence.length > 1000) throw new Error("Bukti/sumber data wajib 10–1.000 karakter.");
  }
  const auto = await automatic(companyId, month, new Set([code]));
  if (auto[code]?.value !== null && auto[code]?.value !== undefined) throw new Error("Realisasi KPI ini dihitung otomatis dari data ERP dan tidak dapat ditimpa.");
  return atomic(companyId, async (tx) => {
    const key = monthKey(month);
    const row = await tx.moduleSetting.findUnique({ where: { companyId_key: { companyId, key } } });
    const values = { ...(object(object(row?.settings).values) as Record<string, Manual>) };
    const previous = values[code] ?? null;
    if (clear) delete values[code];
    else values[code] = { value, evidence, by: actor.id, name: actor.name, at: new Date().toISOString() };
    await tx.moduleSetting.upsert({ where: { companyId_key: { companyId, key } }, create: { companyId, key, enabled: true, settings: json({ values }) }, update: { settings: json({ values }) } });
    await tx.auditEvent.create({ data: { companyId, actorId: actor.id, action: clear ? "KPI_REALIZATION_CLEARED" : "KPI_REALIZATION_SAVED", entityId: `${month}:${code}`, details: json({ code, month, value: clear ? null : value, evidence, previous, role }) } });
    return { ok: true };
  });
}

export async function saveKpiPolicy(actor: Actor, input: unknown) {
  const d = object(input), companyId = str(d.companyId), cap = Number(d.cap);
  // Director-only: DIRECTOR acts as MANAGER for general permissions, so check the assigned role.
  scope(actor, companyId, VIEW_ROLES);
  if (!actor.superuser && !["ADMIN", "DIRECTOR"].includes(assignedRole(actor, companyId))) throw new AccessError("Batas skor KPI ditetapkan Direksi atau Administrator.");
  if (!Number.isFinite(cap) || cap < 100 || cap > 120) throw new Error("Batas skor maksimal 100–120% sesuai kebijakan manajemen.");
  return atomic(companyId, async (tx) => {
    await tx.moduleSetting.upsert({ where: { companyId_key: { companyId, key: "_kpi_policy" } }, create: { companyId, key: "_kpi_policy", enabled: true, settings: json({ cap }) }, update: { settings: json({ cap }) } });
    await tx.auditEvent.create({ data: { companyId, actorId: actor.id, action: "KPI_POLICY_SAVED", entityId: companyId, details: json({ cap }) } });
    return { ok: true };
  });
}

export { predicate };
