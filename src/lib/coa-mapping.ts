/**
 * Pemetaan COA perusahaan ke COA standar terpadu (src/lib/coa-standard.ts).
 * - Usulan otomatis memakai nama, kategori akun dan klaster proyek perusahaan (bila seluruh proyek satu
 *   klaster, mis. CLEANING, akun pendapatan/biaya langsung diusulkan ke akun rinci divisi tersebut).
 *   Usulan hanya ditampilkan; perhitungan KPI dan kontribusi divisi hanya memakai pemetaan yang sudah
 *   disimpan (dikonfirmasi) Finance.
 * - Akun standar yang belum ada diaktifkan ke COA global oleh Administrator (COA dipakai bersama seluruh
 *   perusahaan). Tidak ada akun lama yang diubah kodenya dan tidak ada jurnal yang dibentuk.
 */
import { Prisma, type Role } from "@prisma/client";
import { db } from "./db";
import { authorizeCompany, allowedBranches, assignedRole, AccessError, type Actor } from "./auth";
import { atomic, object, str, json } from "./operations/shared";
import { saveMaster } from "./operations/engine";
import { coaGuidance, isStandardCode, referenceCostCenters, referenceProfitCenters, standardAccounts, standardByCode, type StdDivision } from "./coa-standard";

const SETTING = "_coa_standard";
export type Cluster = "CLEANING" | "SECURITY" | "CULINARY";
export type MappingLevel = "RINCI" | "KELOMPOK";
export type Suggestion = { std: string | null; level: MappingLevel | null; reason: string };
type Target = string | null | ((c: Cluster | null) => string);
const R = (re: RegExp, category: string, target: Target, reason: string) => ({ re, category, target, reason });
const cl = (m: Partial<Record<Cluster, string>>, fallback: string) => (c: Cluster | null) => (c && m[c]) || fallback;

// First matching rule wins; null target = no equivalent in the standard document.
const rules = [
  R(/penampung|suspense/, "ASET", null, "akun penampung sementara; selesaikan saldonya sebelum dipetakan"),
  R(/akumulasi.*kendaraan/, "ASET", "1-2905", "akumulasi penyusutan kendaraan"),
  R(/akumulasi.*bangunan/, "ASET", "1-2901", "akumulasi penyusutan bangunan"),
  R(/akumulasi.*mesin/, "ASET", cl({ CLEANING: "1-2902", CULINARY: "1-2904" }, "1-2900"), "akumulasi penyusutan mesin"),
  R(/akumulasi.*(paten|goodwill)/, "ASET", null, "amortisasi aset takberwujud tidak ada di COA standar"),
  R(/akumulasi|depresiasi/, "ASET", "1-2900", "akumulasi penyusutan gabungan; dokumen memecah per jenis aset"),
  R(/kas kecil/, "ASET", "1-1101", "kas kecil kantor pusat (imprest)"),
  R(/\bbca\b/, "ASET", "1-1111", "padanan nama bank; pastikan fungsi rekening sama dengan dokumen"),
  R(/mandiri/, "ASET", "1-1112", "padanan nama bank; pastikan fungsi rekening sama dengan dokumen"),
  R(/\bkas\b|bank|bni|bjb|rekening/, "ASET", "1-1100", "kas/bank tanpa padanan rinci"),
  R(/cash advance|kasbon|piutang karyawan/, "ASET", "1-1210", "piutang karyawan / kasbon"),
  R(/piutang (dagang|usaha)/, "ASET", cl({ CLEANING: "1-1201", SECURITY: "1-1202", CULINARY: "1-1203" }, "1-1200"), "piutang usaha"),
  R(/piutang|peminjaman|pinjaman/, "ASET", "1-1200", "piutang lain-lain; tidak ada akun rinci di dokumen"),
  R(/sewa.*(dibayar|dimuka)/, "ASET", "1-1402", "sewa dibayar dimuka"),
  R(/asuransi.*(bayar|dimuka)/, "ASET", "1-1403", "asuransi dibayar dimuka"),
  R(/uang jaminan|uang muka/, "ASET", "1-1400", "uang muka & jaminan"),
  R(/ppn masukan/, "ASET", "1-1501", "PPN masukan"),
  R(/pph.*23/, "ASET", cl({ CLEANING: "1-1502", SECURITY: "1-1503", CULINARY: "1-1504" }, "1-1500"), "PPh 23 dibayar dimuka"),
  R(/pajak penghasilan dibayar|pph.*25/, "ASET", "1-1505", "angsuran PPh 25"),
  R(/pajak tangguhan/, "ASET", null, "aset pajak tangguhan tidak ada di COA standar"),
  R(/persediaan bahan baku/, "ASET", cl({ CLEANING: "1-1301", CULINARY: "1-1305" }, "1-1300"), "persediaan bahan"),
  R(/persediaan|perlengkapan/, "ASET", "1-1300", "persediaan; dokumen memecah per jenis"),
  R(/tanah|land|bangunan/, "ASET", "1-2101", "tanah & bangunan"),
  R(/peralatan kantor|inventaris/, "ASET", "1-2107", "inventaris kantor & IT"),
  R(/kendaraan/, "ASET", "1-2106", "kendaraan operasional"),
  R(/mesin/, "ASET", cl({ CLEANING: "1-2102", CULINARY: "1-2104" }, "1-2000"), "mesin & peralatan"),
  R(/goodwill|paten/, "ASET", null, "aset takberwujud tidak ada di COA standar"),
  R(/aset tetap/, "ASET", "1-2000", "aset tetap gabungan"),
  R(/penampung|penyeimbang/, "KEWAJIBAN", null, "akun penampung/penyeimbang sementara"),
  R(/(tenaga kerja|gaji).*masih (harus|hrs)/, "KEWAJIBAN", "2-1201", "akrual gaji tenaga lapangan"),
  R(/masih (harus|hrs) dibayar|(hutang|utang) operasional/, "KEWAJIBAN", "2-1200", "beban masih harus dibayar"),
  R(/ppn keluaran/, "KEWAJIBAN", "2-1301", "PPN keluaran"),
  R(/pph badan/, "KEWAJIBAN", "2-1306", "utang PPh badan"),
  R(/pajak/, "KEWAJIBAN", "2-1300", "utang pajak; dokumen memecah per jenis pajak"),
  R(/pembiayaan|leasing/, "KEWAJIBAN", "2-2101", "utang pembiayaan/leasing"),
  R(/(hutang|utang) (dagang|usaha)|suplier|supplier/, "KEWAJIBAN", "2-1100", "utang usaha; dokumen memecah per jenis pemasok"),
  R(/afiliasi|pemegang saham|customer/, "KEWAJIBAN", "2-1000", "kewajiban lancar lain; tidak ada akun rinci di dokumen"),
  R(/ikhtisar/, "EKUITAS", null, "akun penutup sistem (ikhtisar laba rugi)"),
  R(/laba ditahan/, "EKUITAS", "3-3000", "saldo laba ditahan"),
  R(/laba (periode|tahun) berjalan/, "EKUITAS", "3-4000", "laba tahun berjalan"),
  R(/deviden|dividen|prive/, "EKUITAS", "3-5000", "dividen / prive"),
  R(/modal/, "EKUITAS", "3-1000", "modal disetor"),
  R(/retur|potongan penjualan/, "PENDAPATAN", "4-9101", "potongan/retur penjualan"),
  R(/bunga/, "PENDAPATAN", "7-1101", "pendapatan bunga/jasa giro"),
  R(/ongkir|ongkos kirim/, "PENDAPATAN", cl({ CULINARY: "4-3106" }, "7-1000"), "pendapatan ongkos kirim"),
  R(/lain/, "PENDAPATAN", "7-1000", "pendapatan lain-lain"),
  R(/pendapatan jasa|penjualan/, "PENDAPATAN", cl({ CLEANING: "4-1101", SECURITY: "4-2101", CULINARY: "4-3101" }, "4-0000"), "pendapatan usaha"),
  R(/pendapatan/, "PENDAPATAN", "4-0000", "pendapatan usaha tanpa padanan rinci"),
  R(/ikhtisar/, "BEBAN", null, "akun penutup sistem"),
  R(/pajak penghasilan kini/, "BEBAN", "7-2901", "beban PPh badan kini"),
  R(/tangguhan/, "BEBAN", "7-2000", "beban pajak tangguhan tidak dirinci di dokumen"),
  R(/pajak atas/, "BEBAN", "7-2000", "pajak final atas pendapatan lain"),
  R(/administrasi bank/, "BEBAN", "7-2101", "administrasi bank"),
  R(/bunga/, "BEBAN", "7-2102", "beban bunga"),
  R(/pph|pajak/, "BEBAN", "7-2000", "beban pajak selain PPh badan kini"),
  R(/beban lain/, "BEBAN", "7-2000", "beban lain-lain"),
  R(/tenaga kerja langsung/, "BEBAN", cl({ CLEANING: "5-1101", SECURITY: "5-2101", CULINARY: "5-3106" }, "5-0000"), "tenaga kerja langsung"),
  R(/tenaga kerja/, "BEBAN", cl({ CLEANING: "5-1000", SECURITY: "5-2000", CULINARY: "5-3000" }, "5-0000"), "tenaga kerja lapangan lain"),
  R(/listrik dan air produksi|pembakaran/, "BEBAN", cl({ CULINARY: "5-3105" }, "5-0000"), "energi produksi"),
  R(/bahan baku/, "BEBAN", cl({ CLEANING: "5-1106", CULINARY: "5-3103" }, "5-0000"), "pemakaian bahan"),
  R(/angkut pembelian|potongan pembelian/, "BEBAN", "5-0000", "komponen harga pokok pembelian"),
  R(/sewa hanggar|gse/, "BEBAN", "5-0000", "biaya langsung proyek"),
  R(/penyusutan|depresiasi|amortisasi/, "BEBAN", "6-3000", "penyusutan & amortisasi; dokumen memecah per jenis aset"),
  R(/perbaikan|pemeliharaan|pembangunan/, "BEBAN", "6-3000", "pemeliharaan"),
  R(/gaji/, "BEBAN", "6-2101", "gaji staf kantor pusat"),
  R(/internet|telepon|listrik/, "BEBAN", "6-2104", "utilitas kantor"),
  R(/transport|perjalanan dinas/, "BEBAN", "6-2110", "perjalanan dinas & transportasi"),
  R(/pemasaran|iklan/, "BEBAN", "6-1104", "iklan & pemasaran"),
  R(/entertain|jamuan/, "BEBAN", "6-1105", "jamuan klien"),
  R(/komisi/, "BEBAN", "6-1102", "komisi penjualan"),
  R(/workshop|pendidikan|pelatihan/, "BEBAN", "6-2107", "pelatihan"),
  R(/kendaraan/, "BEBAN", "6-3103", "pemeliharaan kendaraan"),
  R(/perijinan|perizinan|legal/, "BEBAN", "6-2108", "perizinan & legalitas"),
  R(/sewa/, "BEBAN", "6-2103", "sewa kantor"),
  R(/atk|alat tulis|office supplies|materai|cetak/, "BEBAN", "6-2105", "ATK & cetakan"),
  R(/asuransi/, "BEBAN", "6-3109", "asuransi"),
  R(/ongkir|pengiriman/, "BEBAN", cl({ CULINARY: "5-3109" }, "6-0000"), "pengiriman"),
  R(/catering|konsumsi/, "BEBAN", "6-2000", "konsumsi; tidak dirinci di dokumen"),
  R(/operasional/, "BEBAN", "6-0000", "beban operasional lain"),
];

/** Proposal for one account; standard-format accounts map to themselves. */
export function suggestStandard(account: { code: string; name: string; category: string }, cluster: Cluster | null): Suggestion {
  if (standardByCode.has(account.code)) return { std: account.code, level: "RINCI", reason: "akun standar aktif" };
  const name = account.name.toLowerCase();
  for (const rule of rules) {
    if (rule.category !== account.category || !rule.re.test(name)) continue;
    const code = typeof rule.target === "function" ? rule.target(cluster) : rule.target;
    if (!code) return { std: null, level: null, reason: rule.reason };
    const std = standardByCode.get(code)!;
    const viaCluster = typeof rule.target === "function" && !std.header;
    return { std: code, level: std.header ? "KELOMPOK" : "RINCI", reason: viaCluster ? `${rule.reason} (usulan dari klaster proyek ${cluster})` : std.header ? `${rule.reason}; perlu dipecah ke akun rinci` : rule.reason };
  }
  return { std: null, level: null, reason: "tidak ada usulan; tetapkan manual" };
}

/** The company's project cluster when every project shares one (evidence for division-level proposals). */
export async function companyCluster(companyId: string) {
  const rows = await db.$queryRaw<{ cl: string | null; n: number }[]>(Prisma.sql`SELECT data->>'cluster' AS cl, count(*)::int AS n FROM master_records WHERE "companyId"=${companyId} AND kind='PROJECT' AND active GROUP BY 1`);
  const known = rows.filter((r) => r.cl && ["CLEANING", "SECURITY", "CULINARY"].includes(r.cl));
  return { cluster: known.length === 1 && rows.length === 1 ? (known[0].cl as Cluster) : null, projects: rows.reduce((s, r) => s + r.n, 0), clusters: rows.map((r) => ({ cluster: r.cl ?? "—", projects: r.n })) };
}

async function savedMapping(companyId: string) {
  const row = await db.moduleSetting.findUnique({ where: { companyId_key: { companyId, key: SETTING } } });
  const s = object(row?.settings);
  return { mapping: object(s.mapping) as Record<string, string>, reviewedName: str(s.reviewedName), reviewedAt: str(s.reviewedAt) };
}
/** Confirmed standard code of an account (activated standard accounts map to themselves). */
export async function confirmedMapping(companyId: string) {
  const { mapping } = await savedMapping(companyId);
  return (code: string) => (isStandardCode(code) && standardByCode.has(code) ? code : mapping[code] || null);
}

const VIEW_ROLES: Role[] = ["ADMIN", "DIRECTOR", "MANAGER", "FINANCE", "AUDITOR"];
function fullScope(actor: Actor, companyId: string, roles: Role[]) {
  const role = authorizeCompany(actor, companyId, roles);
  if (allowedBranches(actor, companyId).length) throw new AccessError("COA standar memerlukan akses seluruh perusahaan.");
  return role;
}
const divisionLabel: Record<StdDivision | "BELUM_TERPISAH", string> = { CLEANING: "Cleaning Service", SECURITY: "Security Services", CATERING: "Culinary & Catering", SHARED: "Bersama / kantor pusat", BELUM_TERPISAH: "Belum terpisah per divisi" };

/** Revenue per business line from the confirmed mapping over [from, to] (posted, excluding opening/closing). */
export async function divisionRevenue(companyId: string, from: string, to: string) {
  const std = await confirmedMapping(companyId);
  const rows = await db.$queryRaw<{ code: string; net: string }[]>(Prisma.sql`
    SELECT a.code, SUM(l.credit-l.debit)::text AS net FROM journal_lines l JOIN journal_entries e ON e.id=l.journal_entry_id JOIN chart_of_accounts a ON a.id=l.account_id
    WHERE e.company_id=${companyId} AND e.status='POSTED' AND e.type NOT IN ('OPENING','CLOSING') AND a.category='PENDAPATAN'
      AND e.transaction_date BETWEEN ${from}::date AND ${to}::date GROUP BY 1`);
  const totals = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    const code = std(r.code), s = code ? standardByCode.get(code) : null;
    if (s?.group !== "PENDAPATAN" && s) continue; // other income (7-1xxx) is not a business line
    const division = s && !s.header && s.division !== "SHARED" ? s.division : "BELUM_TERPISAH";
    const v = Number(r.net);
    totals.set(division, (totals.get(division) ?? 0) + v);
    total += v;
  }
  return {
    from, to, total,
    lines: [...totals].map(([division, amount]) => ({ division, label: divisionLabel[division as StdDivision], amount, share: total ? Math.round((amount / total) * 10000) / 100 : null })).sort((a, b) => b.amount - a.amount),
  };
}

/** Catering food cost ratio (CAT-03) for a month from confirmed mappings: 5-3101..5-3104 ÷ 4-3xxx. */
export async function cateringFoodCost(companyId: string, month: string) {
  const std = await confirmedMapping(companyId);
  const rows = await db.$queryRaw<{ code: string; net: string }[]>(Prisma.sql`
    SELECT a.code, SUM(l.debit-l.credit)::text AS net FROM journal_lines l JOIN journal_entries e ON e.id=l.journal_entry_id JOIN chart_of_accounts a ON a.id=l.account_id
    WHERE e.company_id=${companyId} AND e.status='POSTED' AND e.type NOT IN ('OPENING','CLOSING') AND a.category IN ('PENDAPATAN','BEBAN')
      AND to_char(e.transaction_date,'YYYY-MM')=${month} GROUP BY 1`);
  let revenue = 0, food = 0;
  for (const r of rows) {
    const code = std(r.code);
    if (!code) continue;
    if (/^4-3\d{3}$/.test(code) && code !== "4-3000") revenue -= Number(r.net);
    if (["5-3101", "5-3102", "5-3103", "5-3104"].includes(code)) food += Number(r.net);
  }
  return { revenue, food, ratio: revenue > 0 ? Math.round((food / revenue) * 10000) / 100 : null };
}

/** COA standard workspace: catalogue status, account mapping (confirmed or proposed), gaps, centers and guidance. */
export async function coaStandardView(actor: Actor, companyId: string) {
  fullScope(actor, companyId, VIEW_ROLES);
  const [accounts, usage, saved, cluster, departments, projects, branches, lastMonth] = await Promise.all([
    db.account.findMany({ orderBy: { code: "asc" } }),
    db.$queryRaw<{ code: string; n: number; last: string }[]>(Prisma.sql`SELECT a.code, count(*)::int AS n, max(e.transaction_date)::text AS last FROM journal_lines l JOIN journal_entries e ON e.id=l.journal_entry_id JOIN chart_of_accounts a ON a.id=l.account_id WHERE e.company_id=${companyId} GROUP BY 1`),
    savedMapping(companyId),
    companyCluster(companyId),
    db.masterRecord.findMany({ where: { companyId, kind: "DEPARTMENT" }, select: { code: true, name: true, active: true, data: true }, orderBy: { code: "asc" } }),
    db.masterRecord.findMany({ where: { companyId, kind: "PROJECT" }, select: { code: true, name: true, active: true, data: true }, orderBy: { code: "asc" } }),
    db.branch.findMany({ where: { companyId }, select: { code: true, name: true }, orderBy: { code: "asc" } }),
    db.$queryRaw<{ m: string | null }[]>(Prisma.sql`SELECT to_char(max(transaction_date),'YYYY-MM') m FROM journal_entries WHERE company_id=${companyId} AND status='POSTED' AND type NOT IN ('OPENING','CLOSING')`),
  ]);
  const used = new Map(usage.map((u) => [u.code, u]));
  const rows = accounts.map((a) => {
    const suggestion = suggestStandard(a, cluster.cluster);
    const hasSaved = Object.prototype.hasOwnProperty.call(saved.mapping, a.code);
    const std = standardByCode.has(a.code) ? a.code : hasSaved ? saved.mapping[a.code] || null : suggestion.std;
    const s = std ? standardByCode.get(std) : null;
    return {
      id: a.id, code: a.code, name: a.name, category: a.category, active: a.active, used: used.get(a.code)?.n ?? 0, last: used.get(a.code)?.last ?? null,
      std, stdName: s?.name ?? null, level: s ? (s.header ? "KELOMPOK" : "RINCI") : null, division: s?.division ?? null,
      status: standardByCode.has(a.code) ? "AKUN_STANDAR" : hasSaved ? "TERKONFIRMASI" : suggestion.std ? "USULAN" : "TANPA_PADANAN",
      reason: hasSaved ? `ditetapkan ${saved.reviewedName || "Finance"}` : suggestion.reason, suggestion,
    };
  });
  const mappedTo = new Map<string, { code: string; name: string; level: string; status: string }[]>();
  for (const r of rows) if (r.std && r.used) mappedTo.set(r.std, [...(mappedTo.get(r.std) ?? []), { code: r.code, name: r.name, level: r.level!, status: r.status }]);
  const existing = new Set(accounts.map((a) => a.code));
  const standard = standardAccounts.map((s) => ({
    ...s, active: existing.has(s.code), mappedFrom: mappedTo.get(s.code) ?? [],
    status: existing.has(s.code) ? "AKTIF" : s.header ? "KELOMPOK" : mappedTo.get(s.code)?.length ? "TERPETAKAN" : "BELUM_ADA",
  }));
  const detail = standard.filter((s) => !s.header);
  const sections = [...new Set(standard.map((s) => s.section))].map((section) => {
    const items = detail.filter((s) => s.section === section);
    return { section, total: items.length, active: items.filter((s) => s.status === "AKTIF").length, mapped: items.filter((s) => s.status === "TERPETAKAN").length, missing: items.filter((s) => s.status === "BELUM_ADA").length };
  });
  const usedRows = rows.filter((r) => r.used > 0);
  const year = (lastMonth[0]?.m ?? new Date().toISOString().slice(0, 7)).slice(0, 4);
  const centers = new Set(departments.map((d) => d.code));
  const role = assignedRole(actor, companyId);
  return {
    companyId, cluster, reviewed: saved.reviewedAt ? { name: saved.reviewedName, at: saved.reviewedAt } : null,
    canMap: actor.superuser || ["ADMIN", "FINANCE"].includes(role), canActivate: actor.superuser || role === "ADMIN", canCostCenter: actor.superuser || ["ADMIN", "MANAGER", "HR"].includes(role),
    summary: {
      sections, standardDetail: detail.length, active: detail.filter((s) => s.status === "AKTIF").length, mapped: detail.filter((s) => s.status === "TERPETAKAN").length, missing: detail.filter((s) => s.status === "BELUM_ADA").length,
      accountsUsed: usedRows.length, usedConfirmed: usedRows.filter((r) => ["TERKONFIRMASI", "AKUN_STANDAR"].includes(r.status) && r.std).length,
      usedProposed: usedRows.filter((r) => r.status === "USULAN").length, usedGroupOnly: usedRows.filter((r) => r.level === "KELOMPOK").length, usedWithout: usedRows.filter((r) => !r.std).length,
    },
    standard, accounts: rows,
    revenue: await divisionRevenue(companyId, `${year}-01-01`, `${year}-12-31`),
    profitCenters: {
      branches, reference: referenceProfitCenters,
      projects: projects.map((p) => ({ code: p.code, name: p.name, active: p.active, cluster: str(object(p.data).cluster) || "—" })),
    },
    costCenters: {
      existing: departments.map((d) => ({ code: d.code, name: d.name, active: d.active, division: str(object(d.data).division) || "—" })),
      template: referenceCostCenters.map((c) => ({ ...c, exists: centers.has(c.code) })),
    },
    guidance: coaGuidance,
    note: "COA standar adalah acuan: akun lama tidak diubah kodenya dan tidak ada jurnal yang dibentuk. Usulan pemetaan wajib ditinjau Finance; KPI dan kontribusi divisi hanya memakai pemetaan yang sudah disimpan.",
  };
}

export async function saveCoaMapping(actor: Actor, input: unknown) {
  const d = object(input), companyId = str(d.companyId), mapping = object(d.mapping);
  fullScope(actor, companyId, ["ADMIN", "FINANCE"]);
  const accounts = new Map((await db.account.findMany({ select: { code: true, category: true } })).map((a) => [a.code, a]));
  const clean: Record<string, string> = {};
  const entries = Object.entries(mapping);
  if (entries.length > 1000) throw new Error("Pemetaan terlalu banyak.");
  for (const [code, value] of entries) {
    const account = accounts.get(code);
    if (!account) throw new Error(`Akun ${code} tidak ada di COA.`);
    const target = str(value).trim();
    if (target) {
      const s = standardByCode.get(target);
      if (!s) throw new Error(`Kode standar ${target} tidak dikenal.`);
      if (s.category !== account.category) throw new Error(`Akun ${code} (${account.category}) tidak dapat dipetakan ke ${target} (${s.category}).`);
    }
    clean[code] = target;
  }
  return atomic(companyId, async (tx) => {
    const row = await tx.moduleSetting.findUnique({ where: { companyId_key: { companyId, key: SETTING } } });
    const previous = object(object(row?.settings).mapping) as Record<string, string>;
    const merged = { ...previous, ...clean };
    const changes = Object.keys(clean).filter((k) => previous[k] !== clean[k]).map((k) => ({ code: k, from: previous[k] ?? null, to: clean[k] }));
    const settings = json({ mapping: merged, reviewedBy: actor.id, reviewedName: actor.name, reviewedAt: new Date().toISOString() });
    await tx.moduleSetting.upsert({ where: { companyId_key: { companyId, key: SETTING } }, create: { companyId, key: SETTING, enabled: true, settings }, update: { settings } });
    await tx.auditEvent.create({ data: { companyId, actorId: actor.id, action: "COA_MAPPING_SAVED", entityId: companyId, details: json({ changes }) } });
    return { saved: Object.keys(clean).length, changes: changes.length };
  });
}

export async function activateStandardAccounts(actor: Actor, input: unknown) {
  const d = object(input), companyId = str(d.companyId);
  const codes = Array.isArray(d.codes) ? [...new Set(d.codes.map(str))] : [];
  fullScope(actor, companyId, ["ADMIN"]);
  if (!actor.superuser && assignedRole(actor, companyId) !== "ADMIN") throw new AccessError("Aktivasi akun ke COA global memerlukan Administrator.");
  if (!codes.length || codes.length > 200) throw new Error("Pilih 1–200 akun standar.");
  const picked = codes.map((c) => {
    const s = standardByCode.get(c);
    if (!s) throw new Error(`Kode standar ${c} tidak dikenal.`);
    if (s.header) throw new Error(`${c} adalah akun kelompok (header) dan tidak dapat dipakai untuk posting.`);
    return s;
  });
  return atomic(companyId, async (tx) => {
    const existing = new Set((await tx.account.findMany({ where: { code: { in: codes } }, select: { code: true } })).map((a) => a.code));
    const created: string[] = [];
    for (const s of picked) {
      if (existing.has(s.code)) continue;
      const normalBalance = (s.category === "ASET" || s.category === "BEBAN") !== s.contra ? "DEBIT" : "KREDIT";
      const a = await tx.account.create({ data: { code: s.code, name: s.name, category: s.category, isContra: s.contra, isCash: s.cash, normalBalance } });
      await tx.auditEvent.create({ data: { companyId, actorId: actor.id, action: "ACCOUNT_CREATED", entityId: a.id, details: json({ code: s.code, source: "COA_STANDAR" }) } });
      created.push(s.code);
    }
    await tx.auditEvent.create({ data: { companyId, actorId: actor.id, action: "COA_STANDARD_ACTIVATED", entityId: companyId, details: json({ created, skipped: codes.filter((c) => !created.includes(c)) }) } });
    return { created, skipped: codes.length - created.length };
  });
}

/** Creates the document's cost centers as Department masters (skipping codes that already exist). */
export async function applyCostCenterTemplate(actor: Actor, input: unknown) {
  const d = object(input), companyId = str(d.companyId);
  const codes = Array.isArray(d.codes) ? [...new Set(d.codes.map(str))] : referenceCostCenters.map((c) => c.code);
  fullScope(actor, companyId, ["ADMIN", "MANAGER", "HR"]);
  const existing = new Set((await db.masterRecord.findMany({ where: { companyId, kind: "DEPARTMENT", code: { in: codes } }, select: { code: true } })).map((m) => m.code));
  const created: string[] = [];
  for (const code of codes) {
    const c = referenceCostCenters.find((x) => x.code === code);
    if (!c) throw new Error(`Cost center ${code} tidak ada di templat.`);
    if (existing.has(code)) continue;
    await saveMaster(actor, { companyId, kind: "DEPARTMENT", code: c.code, name: c.name, data: { division: c.division, responsibility: c.responsibility } });
    created.push(code);
  }
  return { created, skipped: codes.length - created.length };
}
