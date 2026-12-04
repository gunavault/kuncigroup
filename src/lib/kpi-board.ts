/**
 * KPI board per company and month: automatic realizations computed from ERP data where the data
 * exists, manual realizations (with evidence and optional breakdown) for the rest, scores, weighted
 * points, division status against the minimum division score, the consolidated company score, a
 * six-month trend and executive notes per division.
 * Automatic values are never overwritten by manual input; missing data stays "no realization".
 * Target profile: MASTER (Master KPI, minimum & ideal) or DASHBOARD (Executive KPI Dashboard, single
 * targets); chosen by Directors/Administrators, MASTER by default.
 */
import { Prisma, type Role } from "@prisma/client";
import { db } from "./db";
import { authorizeCompany, allowedBranches, assignedRole, AccessError, type Actor } from "./auth";
import { atomic, object, json, str } from "./operations/shared";
import { groupOf } from "./management-report";
import { cateringFoodCost, divisionRevenue } from "./coa-mapping";
import { cleanlinessKpi, complaintKpi, readinessKpi } from "./monitoring/kpi";
import {
  consolidatedScore, DIVISION_TARGET, divisionLabel, divisionScore, divisionStatus, headlineCodes, kpiByCode, kpiScore, meetsMinimum,
  predicate, profileCatalog, profileLabel, type Division, type KpiDefinition, type TargetProfile,
} from "./kpi-catalog";

const VIEW_ROLES: Role[] = ["ADMIN", "DIRECTOR", "MANAGER", "FINANCE", "HR", "AUDITOR", "SUPERVISOR"];
const EDIT_ROLES: Role[] = ["ADMIN", "DIRECTOR", "MANAGER", "FINANCE", "HR"];
const DIVISIONS: Division[] = ["CLEANING", "SECURITY", "CATERING", "MANAGEMENT"];
const monthKey = (m: string) => `_kpi:${m}`;
const isMonth = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const rp = (n: number) => `Rp${Math.round(n).toLocaleString("id-ID")}`;
const r1 = (n: number) => Math.round(n * 10) / 10, r2 = (n: number) => Math.round(n * 100) / 100;
export const shiftMonth = (m: string, delta: number) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + delta, 1)).toISOString().slice(0, 7);
const monthEnd = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).toISOString().slice(0, 10);
type Auto = { value: number | null; basis: string; details?: { label: string; value: string }[] };
type Breakdown = { label: string; value: number }[];
type Manual = { value: number; evidence: string; by: string; name: string; at: string; unit?: string; profile?: TargetProfile; breakdown?: Breakdown };
type Note = { text: string; by: string; name: string; at: string };
export type KpiPolicy = { cap: number; profile: TargetProfile; divisionTarget: number };

export function readPolicy(settings: unknown): KpiPolicy {
  const s = object(settings), cap = Number(s.cap), target = Number(s.divisionTarget);
  return {
    cap: Number.isFinite(cap) && cap >= 100 && cap <= 120 ? cap : 100,
    profile: s.profile === "DASHBOARD" ? "DASHBOARD" : "MASTER",
    divisionTarget: Number.isFinite(target) && target >= 80 && target <= 100 ? target : DIVISION_TARGET,
  };
}

function scope(actor: Actor, companyId: string, roles: readonly Role[]) {
  const role = authorizeCompany(actor, companyId, [...roles]);
  if (allowedBranches(actor, companyId).length) throw new AccessError("KPI perusahaan memerlukan akses seluruh perusahaan.");
  return role;
}

async function latestMonth(companyId: string) {
  const [ledger] = await db.$queryRaw<{ m: string | null }[]>(Prisma.sql`SELECT to_char(max(transaction_date),'YYYY-MM') m FROM journal_entries WHERE company_id=${companyId} AND status='POSTED' AND type NOT IN ('OPENING','CLOSING')`);
  return ledger?.m ?? new Date().toISOString().slice(0, 7);
}

/** Per-request memo so a six-month trend does not repeat company-wide reads. */
type Cache = Partial<{
  company: Promise<{ settings: unknown }>; inv: Promise<Record<string, unknown>[]>; groups: Promise<Map<string, string>>;
  rab: Promise<{ data: unknown }[]>; employees: Promise<{ active: boolean; data: unknown }[]>; mgt01: Map<string, Promise<Auto>>;
}>;
const memo = <K extends keyof Cache>(cache: Cache, key: K, load: () => NonNullable<Cache[K]>) => (cache[key] ??= load()) as NonNullable<Cache[K]>;

/** Automatic realizations that the ERP can prove for the month. */
async function automatic(companyId: string, month: string, codes: Set<string>, profile: TargetProfile, cache: Cache = {}): Promise<Record<string, Auto>> {
  const out: Record<string, Auto> = {};
  const company = await memo(cache, "company", () => db.company.findUniqueOrThrow({ where: { id: companyId }, select: { settings: true } }));
  const config = object(object(company.settings).accounting), ratios = object(config.ratios);
  const ratioIds = (key: string) => (Array.isArray(ratios[key]) ? (ratios[key] as unknown[]).map(str).filter(Boolean) : []);
  const cells = (d: unknown) => object(object(d).cells);
  const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
  const inv = () => memo(cache, "inv", async () => (await db.sourceFact.findMany({ where: { companyId, sheet: "INV" }, select: { data: true } })).map((f) => cells(f.data)).filter((c) => /INV/i.test(String(c["2"] ?? "")) && day(c["3"])));

  if (codes.has("MGT-01")) {
    // Gross margin over the fiscal period that contains the month: where labour is booked as a period
    // estimate (working-paper AJP), a single month's margin is not meaningful.
    const [period] = await db.$queryRaw<{ id: string; name: string }[]>(Prisma.sql`SELECT id, name FROM fiscal_periods WHERE company_id=${companyId} AND start_date<=${`${month}-01`}::date AND end_date>=${`${month}-01`}::date ORDER BY start_date DESC LIMIT 1`);
    const byPeriod = (cache.mgt01 ??= new Map());
    const key = period?.id ?? `none:${month}`;
    if (!byPeriod.has(key)) byPeriod.set(key, (async (): Promise<Auto> => {
      if (!period) return { value: null, basis: `Tidak ada periode fiskal yang memuat ${month}.` };
      const groups = await memo(cache, "groups", async () => {
        const rows = await db.$queryRaw<{ code: string; g: string | null }[]>(Prisma.sql`SELECT DISTINCT data->>'accountCode' AS code, data->>'16' AS g FROM source_facts WHERE "companyId"=${companyId} AND kind='FINANCIAL_JOURNAL'`);
        return new Map(rows.filter((g) => g.code && g.g).map((g) => [g.code, String(g.g)]));
      });
      const rows = await db.$queryRaw<{ code: string; category: string; net: string }[]>(Prisma.sql`
        SELECT a.code, a.category::text AS category, SUM(l.debit-l.credit)::text AS net FROM journal_lines l JOIN journal_entries e ON e.id=l.journal_entry_id JOIN chart_of_accounts a ON a.id=l.account_id
        WHERE e.company_id=${companyId} AND e.status='POSTED' AND e.type NOT IN ('OPENING','CLOSING') AND e.fiscal_period_id=${period.id} AND a.category IN ('PENDAPATAN','BEBAN') GROUP BY 1,2`);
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
        WHERE f."companyId"=${companyId} AND f.kind='FINANCIAL_JOURNAL' AND e.status='POSTED' AND e.fiscal_period_id=${period.id}
        GROUP BY 1 HAVING SUM(CASE WHEN f.data->>'16'='PENDAPATAN' THEN coalesce(f.credit,0)-coalesce(f.debit,0) ELSE 0 END)>0`);
      return revenue > 0
        ? { value: r2(((revenue - direct) / revenue) * 100), basis: `Buku besar periode ${period.name}: pendapatan ${rp(revenue)}, biaya langsung (HPP, termasuk estimasi tenaga kerja) ${rp(direct)}.`, details: sites.map((s) => ({ label: `${s.site ?? "Tanpa site"} (atribusi site kertas kerja; estimasi tenaga kerja tanpa site tidak ikut)`, value: `${r2(((Number(s.rev) - Number(s.direct)) / Number(s.rev)) * 100)}%` })) }
        : { value: null, basis: `Belum ada pendapatan terposting pada periode ${period.name}.` };
    })());
    out["MGT-01"] = await byPeriod.get(key)!;
  }

  if (codes.has("MGT-06")) {
    if (profile === "DASHBOARD") {
      // Collection period from the ledger: average receivable balance ÷ credit revenue of the month × 30.
      const ids = ratioIds("receivableIds").length ? ratioIds("receivableIds") : [str(config.receivable)].filter(Boolean);
      const credit = ratioIds("creditSalesRevenueIds");
      if (!ids.length) out["MGT-06"] = { value: null, basis: "Akun piutang usaha belum dipetakan (Pengaturan → klasifikasi akun rasio)." };
      else {
        const start = `${month}-01`, end = monthEnd(month);
        const [bal] = await db.$queryRaw<{ s: string | null; e: string | null }[]>(Prisma.sql`
          SELECT SUM(CASE WHEN e.transaction_date < ${start}::date THEN l.debit-l.credit ELSE 0 END)::text AS s,
                 SUM(CASE WHEN e.transaction_date <= ${end}::date THEN l.debit-l.credit ELSE 0 END)::text AS e
          FROM journal_lines l JOIN journal_entries e ON e.id=l.journal_entry_id
          WHERE e.company_id=${companyId} AND e.status='POSTED' AND e.type <> 'CLOSING' AND l.account_id IN (${Prisma.join(ids)})`);
        const [rev] = credit.length
          ? await db.$queryRaw<{ v: string | null }[]>(Prisma.sql`
              SELECT SUM(l.credit-l.debit)::text AS v FROM journal_lines l JOIN journal_entries e ON e.id=l.journal_entry_id
              WHERE e.company_id=${companyId} AND e.status='POSTED' AND e.type NOT IN ('OPENING','CLOSING') AND to_char(e.transaction_date,'YYYY-MM')=${month} AND l.account_id IN (${Prisma.join(credit)})`)
          : await db.$queryRaw<{ v: string | null }[]>(Prisma.sql`
              SELECT SUM(l.credit-l.debit)::text AS v FROM journal_lines l JOIN journal_entries e ON e.id=l.journal_entry_id JOIN chart_of_accounts a ON a.id=l.account_id
              WHERE e.company_id=${companyId} AND e.status='POSTED' AND e.type NOT IN ('OPENING','CLOSING') AND a.category='PENDAPATAN' AND to_char(e.transaction_date,'YYYY-MM')=${month}
                AND EXISTS (SELECT 1 FROM journal_lines r WHERE r.journal_entry_id=e.id AND r.debit>0 AND r.account_id IN (${Prisma.join(ids)}))`);
        const opening = Number(bal?.s ?? 0), closing = Number(bal?.e ?? 0), sales = Number(rev?.v ?? 0), average = (opening + closing) / 2;
        const source = credit.length ? "akun penjualan kredit pemetaan Finance" : "pendapatan yang dijurnal bersama debit piutang (penjualan kredit)";
        out["MGT-06"] = sales > 0
          ? { value: r1((average / sales) * 30), basis: `Buku besar ${month}: rata-rata saldo piutang ${rp(average)} (awal ${rp(opening)}, akhir ${rp(closing)}) ÷ ${source} ${rp(sales)} × 30 hari.` }
          : { value: null, basis: `Tidak ada ${source} pada ${month}; periode penagihan tidak dihitung.` };
      }
    } else {
      // Only receipts proven by date and amount count; a receipt date without an amount is not proof of payment.
      const amountKnown = (c: Record<string, unknown>) => [c["16"], c["15"]].some((v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)));
      const dated = (await inv()).filter((c) => day(c["13"])?.startsWith(month)), paid = dated.filter(amountKnown);
      const days = paid.map((c) => (Date.parse(day(c["13"])!) - Date.parse(day(c["3"])!)) / 86400000).filter((d) => d >= 0);
      const excluded = dated.length - paid.length;
      out["MGT-06"] = days.length
        ? { value: r1(days.reduce((s, d) => s + d, 0) / days.length), basis: `${days.length} invoice dilunasi pada ${month} (register INV kertas kerja): rata-rata hari dari tanggal invoice ke tanggal terima.${excluded ? ` ${excluded} invoice bertanggal terima tanpa nominal penerimaan tidak dihitung.` : ""}` }
        : { value: null, basis: `Tidak ada pelunasan invoice tercatat pada ${month}.` };
    }
  }

  if (codes.has("CLN-04")) {
    const ids = ratioIds("chemicalExpenseIds");
    const accounts = ids.length ? await db.account.findMany({ where: { id: { in: ids } }, select: { code: true } }) : [];
    const rab = await memo(cache, "rab", () => db.sourceFact.findMany({ where: { companyId, kind: "BUDGET_RAB" }, select: { data: true } }));
    const billed = new Set((await inv()).filter((c) => day(c["3"])!.startsWith(month)).map((c) => String(c["24"] ?? c["6"] ?? "").trim()));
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
    const employees = await memo(cache, "employees", () => db.masterRecord.findMany({ where: { companyId, kind: "EMPLOYEE" }, select: { active: true, data: true } }));
    const missing = employees.filter((e) => !e.active && !str(object(e.data).resignedAt)).length;
    if (!employees.length) out["MGT-04"] = { value: null, basis: "Belum ada master karyawan." };
    else if (missing) out["MGT-04"] = { value: null, basis: `${missing} karyawan nonaktif belum memiliki tanggal keluar; turnover tidak dihitung agar tidak menyesatkan. Lengkapi tanggal resign di master karyawan.` };
    else {
      const annual = profile === "DASHBOARD";
      const start = annual ? `${shiftMonth(month, -11)}-01` : `${month}-01`, end = monthEnd(month);
      const activeOn = (d: string) => employees.filter((e) => { const x = object(e.data), j = str(x.joinedAt), r = str(x.resignedAt); return (!j || j <= d) && (!r || r > d); }).length;
      const left = employees.filter((e) => { const r = str(object(e.data).resignedAt); return r >= start && r <= end; }).length;
      const avg = (activeOn(start) + activeOn(end)) / 2;
      out["MGT-04"] = avg > 0
        ? { value: r2((left / avg) * 100), basis: `${left} karyawan keluar ${annual ? `${start} s.d. ${end} (12 bulan)` : `pada ${month}`}; rata-rata aktif ${r1(avg)}.` }
        : { value: null, basis: "Tidak ada karyawan aktif pada periode ini." };
    }
  }

  // Monitoring documents (v13): scored area inspections, verified client complaints, equipment readiness.
  if (codes.has("CLN-01")) out["CLN-01"] = await cleanlinessKpi(companyId, month);
  if (codes.has("CLN-03")) out["CLN-03"] = await complaintKpi(companyId, month);
  if (codes.has("CLN-05")) out["CLN-05"] = await readinessKpi(companyId, month);

  if (codes.has("CAT-03")) {
    const fc = await cateringFoodCost(companyId, month);
    out["CAT-03"] = fc.ratio === null
      ? { value: null, basis: `Belum ada pendapatan katering pada akun yang dipetakan Finance ke COA standar 4-3xxx untuk ${month}.` }
      : { value: fc.ratio, basis: `Buku besar ${month}: biaya bahan baku katering ${rp(fc.food)} (COA standar 5-3101–5-3104) ÷ pendapatan katering ${rp(fc.revenue)} (4-3xxx), dari pemetaan COA yang dikonfirmasi Finance.` };
  }
  return out;
}

async function evaluate(companyId: string, month: string, defs: KpiDefinition[], policy: KpiPolicy, cache: Cache) {
  const row = await db.moduleSetting.findUnique({ where: { companyId_key: { companyId, key: monthKey(month) } } });
  const settings = object(row?.settings);
  const manual = object(settings.values) as Record<string, Manual>;
  const notes = object(settings.notes) as Record<string, Note>;
  const auto = await automatic(companyId, month, new Set(defs.map((d) => d.code)), policy.profile, cache);
  const items = defs.map((def) => {
    const a = auto[def.code], m = manual[def.code];
    // Entries saved before profiles existed are in the master unit.
    const storedUnit = m ? (m.unit ?? kpiByCode.get(def.code)!.unit) : null;
    const otherUnit = Boolean(m) && storedUnit !== def.unit;
    const autoValue = a && a.value !== null && a.value !== undefined ? a.value : null;
    const manualValue = m && !otherUnit ? Number(m.value) : null;
    const value = autoValue ?? manualValue;
    const origin: "AUTO" | "MANUAL" | null = autoValue !== null ? "AUTO" : manualValue !== null ? "MANUAL" : null;
    const score = kpiScore(def, value, policy.cap);
    return {
      ...def, divisionLabel: divisionLabel[def.division], value, origin, score, meetsMinimum: meetsMinimum(def, value),
      points: score === null ? null : r2((score * def.weight) / 100),
      basis: origin === "MANUAL"
        ? `Diisi ${m!.name} (${m!.at.slice(0, 10)}). Bukti: ${m!.evidence}`
        : otherUnit && autoValue === null
          ? `Realisasi tersimpan dalam satuan "${storedUnit}" (profil target lain); isi ulang sesuai satuan aktif "${def.unit}".`
          : a?.basis ?? "Belum ada realisasi. Isi realisasi bulanan beserta bukti sesuai sumber data KPI.",
      autoAvailable: Boolean(a), details: a?.details ?? [], manualAllowed: autoValue === null,
      breakdown: origin === "MANUAL" ? (m!.breakdown ?? []) : [], headline: headlineCodes[def.division].includes(def.code),
    };
  });
  const divisions = DIVISIONS.map((d) => {
    const own = items.filter((i) => i.division === d), summary = divisionScore(own);
    return {
      division: d, label: divisionLabel[d], kpis: own.length, ...summary, weight: own.reduce((s, i) => s + i.weight, 0),
      points: r2(own.reduce((s, i) => s + (i.points ?? 0), 0)), target: policy.divisionTarget, status: divisionStatus(summary.score, policy.divisionTarget),
      note: notes[d] ?? null, headline: headlineCodes[d],
    };
  }).filter((d) => d.kpis > 0);
  return { items, divisions };
}

export async function kpiBoard(actor: Actor, companyId: string, options: { month?: string; module?: string; trend?: boolean } = {}) {
  const role = scope(actor, companyId, VIEW_ROLES);
  const month = options.month && isMonth(options.month) ? options.month : await latestMonth(companyId);
  const policyRow = await db.moduleSetting.findUnique({ where: { companyId_key: { companyId, key: "_kpi_policy" } } });
  const policy = readPolicy(policyRow?.settings);
  const catalog = profileCatalog(policy.profile);
  const defs = options.module ? (options.module === "dashboards" ? catalog : catalog.filter((d) => d.modules.includes(options.module!))) : catalog;
  const cache: Cache = {};
  const { items, divisions } = await evaluate(companyId, month, defs, policy, cache);
  const consolidated = options.module ? null : (() => {
    const c = consolidatedScore(divisions);
    return { ...c, target: policy.divisionTarget, status: divisionStatus(c.score, policy.divisionTarget), kpis: items.length };
  })();
  let trend: { month: string; consolidated: number | null; divisions: Record<string, number | null> }[] = [];
  let revenue: Awaited<ReturnType<typeof divisionRevenue>> | null = null;
  if (options.trend && !options.module) {
    for (let i = -5; i <= 0; i++) {
      const m = shiftMonth(month, i);
      const r = i === 0 ? { divisions } : await evaluate(companyId, m, catalog, policy, cache);
      trend.push({ month: m, consolidated: consolidatedScore(r.divisions).score, divisions: Object.fromEntries(r.divisions.map((d) => [d.division, d.score])) });
    }
    revenue = await divisionRevenue(companyId, `${month.slice(0, 4)}-01-01`, monthEnd(month));
  } else trend = [];
  const assigned = assignedRole(actor, companyId);
  return {
    companyId, month, role, policy, profiles: Object.entries(profileLabel).map(([id, label]) => ({ id, label })),
    cap: policy.cap, canEdit: EDIT_ROLES.includes(role as Role), canSetPolicy: actor.superuser || ["ADMIN", "DIRECTOR"].includes(assigned),
    canNote: actor.superuser || ["ADMIN", "DIRECTOR", "MANAGER"].includes(assigned),
    items, divisions, consolidated, trend, revenue,
    note: `Acuan target: ${profileLabel[policy.profile]}. Skor: higher is better = realisasi ÷ target ideal; lower is better = target ideal ÷ realisasi; zero tolerance = 0 kasus 100%, ≥1 kasus 0%. Skor divisi hanya dari indikator yang memiliki realisasi (cakupan bobot ditampilkan); poin = skor × bobot. Skor konsolidasi = rata-rata skor divisi yang memiliki data.`,
  };
}

const parseBreakdown = (v: unknown): Breakdown => {
  if (v === undefined || v === null || v === "") return [];
  if (!Array.isArray(v) || v.length > 12) throw new Error("Rincian maksimal 12 baris.");
  return v.map((row) => {
    const r = object(row), label = str(r.label).trim(), value = Number(r.value);
    if (label.length < 1 || label.length > 60) throw new Error("Label rincian wajib 1–60 karakter.");
    if (!Number.isFinite(value)) throw new Error(`Nilai rincian "${label}" harus angka.`);
    return { label, value: r2(value) };
  });
};

export async function saveKpiRealization(actor: Actor, input: unknown) {
  const d = object(input), companyId = str(d.companyId), month = str(d.month), code = str(d.code), evidence = str(d.evidence).trim();
  const role = scope(actor, companyId, EDIT_ROLES);
  const policy = readPolicy((await db.moduleSetting.findUnique({ where: { companyId_key: { companyId, key: "_kpi_policy" } } }))?.settings);
  const def = profileCatalog(policy.profile).find((k) => k.code === code);
  if (!def) throw new Error("Kode KPI tidak dikenal.");
  if (!isMonth(month)) throw new Error("Bulan KPI harus berformat YYYY-MM.");
  const clear = d.value === null || d.value === "";
  const value = Number(d.value);
  const breakdown = clear ? [] : parseBreakdown(d.breakdown);
  if (!clear) {
    if (!Number.isFinite(value)) throw new Error("Realisasi harus angka.");
    if (def.polarity === "ZERO" && (!Number.isInteger(value) || value < 0)) throw new Error("Jumlah kasus harus bilangan bulat ≥ 0.");
    if (def.unit === "skor 1–5" && (value < 1 || value > 5)) throw new Error("Skor kepuasan harus 1–5.");
    if ((def.unit === "%" || def.unit.startsWith("% /")) && (value < 0 || value > 100)) throw new Error("Persentase harus 0–100.");
    if (def.absolute && value < 0) throw new Error("Varians absolut tidak boleh negatif.");
    if (["menit", "hari"].includes(def.unit) && value < 0) throw new Error("Nilai waktu tidak boleh negatif.");
    if (evidence.length < 10 || evidence.length > 1000) throw new Error("Bukti/sumber data wajib 10–1.000 karakter.");
  }
  const auto = await automatic(companyId, month, new Set([code]), policy.profile);
  if (auto[code]?.value !== null && auto[code]?.value !== undefined) throw new Error("Realisasi KPI ini dihitung otomatis dari data ERP dan tidak dapat ditimpa.");
  return atomic(companyId, async (tx) => {
    const key = monthKey(month);
    const row = await tx.moduleSetting.findUnique({ where: { companyId_key: { companyId, key } } });
    const settings = object(row?.settings);
    const values = { ...(object(settings.values) as Record<string, Manual>) };
    const previous = values[code] ?? null;
    if (clear) delete values[code];
    else values[code] = { value, evidence, by: actor.id, name: actor.name, at: new Date().toISOString(), unit: def.unit, profile: policy.profile, ...(breakdown.length ? { breakdown } : {}) };
    const next = json({ ...settings, values });
    await tx.moduleSetting.upsert({ where: { companyId_key: { companyId, key } }, create: { companyId, key, enabled: true, settings: next }, update: { settings: next } });
    await tx.auditEvent.create({ data: { companyId, actorId: actor.id, action: clear ? "KPI_REALIZATION_CLEARED" : "KPI_REALIZATION_SAVED", entityId: `${month}:${code}`, details: json({ code, month, value: clear ? null : value, unit: def.unit, breakdown, evidence, previous, role }) } });
    return { ok: true };
  });
}

export async function saveKpiNote(actor: Actor, input: unknown) {
  const d = object(input), companyId = str(d.companyId), month = str(d.month), division = str(d.division) as Division, text = str(d.text).trim();
  scope(actor, companyId, VIEW_ROLES);
  if (!actor.superuser && !["ADMIN", "DIRECTOR", "MANAGER"].includes(assignedRole(actor, companyId))) throw new AccessError("Catatan eksekutif diisi Direksi, Manajer atau Administrator.");
  if (!isMonth(month)) throw new Error("Bulan KPI harus berformat YYYY-MM.");
  if (!DIVISIONS.includes(division)) throw new Error("Divisi tidak dikenal.");
  if (text && (text.length < 10 || text.length > 600)) throw new Error("Catatan eksekutif wajib 10–600 karakter.");
  return atomic(companyId, async (tx) => {
    const key = monthKey(month);
    const row = await tx.moduleSetting.findUnique({ where: { companyId_key: { companyId, key } } });
    const settings = object(row?.settings);
    const notes = { ...(object(settings.notes) as Record<string, Note>) };
    const previous = notes[division] ?? null;
    if (text) notes[division] = { text, by: actor.id, name: actor.name, at: new Date().toISOString() };
    else delete notes[division];
    const next = json({ ...settings, notes });
    await tx.moduleSetting.upsert({ where: { companyId_key: { companyId, key } }, create: { companyId, key, enabled: true, settings: next }, update: { settings: next } });
    await tx.auditEvent.create({ data: { companyId, actorId: actor.id, action: text ? "KPI_NOTE_SAVED" : "KPI_NOTE_CLEARED", entityId: `${month}:${division}`, details: json({ month, division, text, previous }) } });
    return { ok: true };
  });
}

export async function saveKpiPolicy(actor: Actor, input: unknown) {
  const d = object(input), companyId = str(d.companyId);
  // Director-only: DIRECTOR acts as MANAGER for general permissions, so check the assigned role.
  scope(actor, companyId, VIEW_ROLES);
  if (!actor.superuser && !["ADMIN", "DIRECTOR"].includes(assignedRole(actor, companyId))) throw new AccessError("Kebijakan KPI ditetapkan Direksi atau Administrator.");
  const row = await db.moduleSetting.findUnique({ where: { companyId_key: { companyId, key: "_kpi_policy" } } });
  const current = readPolicy(row?.settings);
  const next = { ...current };
  if (d.cap !== undefined) {
    const cap = Number(d.cap);
    if (!Number.isFinite(cap) || cap < 100 || cap > 120) throw new Error("Batas skor maksimal 100–120% sesuai kebijakan manajemen.");
    next.cap = cap;
  }
  if (d.profile !== undefined) {
    if (!["MASTER", "DASHBOARD"].includes(str(d.profile))) throw new Error("Acuan target KPI tidak dikenal.");
    next.profile = str(d.profile) as TargetProfile;
  }
  if (d.divisionTarget !== undefined) {
    const t = Number(d.divisionTarget);
    if (!Number.isFinite(t) || t < 80 || t > 100) throw new Error("Target minimum skor divisi harus 80–100%.");
    next.divisionTarget = t;
  }
  return atomic(companyId, async (tx) => {
    await tx.moduleSetting.upsert({ where: { companyId_key: { companyId, key: "_kpi_policy" } }, create: { companyId, key: "_kpi_policy", enabled: true, settings: json(next) }, update: { settings: json(next) } });
    await tx.auditEvent.create({ data: { companyId, actorId: actor.id, action: "KPI_POLICY_SAVED", entityId: companyId, details: json({ ...next, previous: current }) } });
    return { ok: true, policy: next };
  });
}

export { predicate };
