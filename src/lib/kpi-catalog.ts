/**
 * Master KPI terpadu (Cleaning Service, Security Services, Culinary & Food Catering, Manajemen):
 * 27 indicators with formula, unit, polarity, minimum and ideal target, weight, data source,
 * and the ERP modules whose dashboards show them. Scoring follows the master document:
 * - HIGHER (higher is better): actual ÷ ideal × 100%, capped by management policy (100–120%);
 * - LOWER (lower is better): ideal ÷ actual × 100%; for cost variance targets (ideal ≤ 0%) the
 *   same rule is applied to the cost level (100% + variance), e.g. +5% over budget scores 95.2%;
 * - ZERO (zero tolerance): 0 incidents = 100%, one or more = 0%.
 * Division score = Σ(score × weight) over indicators that have a realization; the weight covered
 * is reported, missing indicators are never treated as 0 or 100.
 */
export type Polarity = "HIGHER" | "LOWER" | "ZERO";
export type Division = "CLEANING" | "SECURITY" | "CATERING" | "MANAGEMENT";
export type KpiDefinition = {
  code: string; division: Division; name: string; perspective: string; formula: string; unit: string;
  polarity: Polarity; targetMin: number; targetIdeal: number; weight: number; source: string; modules: string[];
  variance?: boolean; // value is a % variance against a budget (cost level scoring)
  absolute?: boolean; // the size of the variance counts, not its sign (|realisasi − anggaran|)
};
export type TargetProfile = "MASTER" | "DASHBOARD";
export const profileLabel: Record<TargetProfile, string> = {
  MASTER: "Master KPI (target minimum & ideal)",
  DASHBOARD: "Dashboard KPI eksekutif (target tunggal)",
};

export const divisionLabel: Record<Division, string> = {
  CLEANING: "Divisi Cleaning Service",
  SECURITY: "Divisi Security Services",
  CATERING: "Divisi Culinary & Food Catering",
  MANAGEMENT: "Manajemen & Bisnis Terpadu",
};

const k = (code: string, division: Division, name: string, perspective: string, formula: string, unit: string, polarity: Polarity, targetMin: number, targetIdeal: number, weight: number, source: string, modules: string[], variance = false): KpiDefinition =>
  ({ code, division, name, perspective, formula, unit, polarity, targetMin, targetIdeal, weight, source, modules, ...(variance ? { variance } : {}) });

export const kpiCatalog: KpiDefinition[] = [
  k("CLN-01", "CLEANING", "Skor Audit Kebersihan Area", "Kualitas Operasional", "(Total poin lulus checklist inspeksi ÷ total poin maksimal area) × 100%", "%", "HIGHER", 90, 96, 25, "Form inspeksi harian / Supervisor area", ["quality", "monitoring"]),
  k("CLN-02", "CLEANING", "Penyelesaian Jadwal Rutin & Deep Cleaning", "Ketepatan Proses", "(Tugas terjadwal selesai tepat waktu ÷ total jadwal tugas) × 100%", "%", "HIGHER", 95, 100, 15, "Logbook kerja / Team leader", ["project", "timesheets", "site-reports"]),
  k("CLN-03", "CLEANING", "Response Time Penanganan Keluhan", "Kecepatan Layanan", "Total waktu penanganan sejak laporan masuk hingga selesai ÷ jumlah laporan", "menit", "LOWER", 20, 10, 15, "Aplikasi tiket / Helpdesk gedung", ["quality", "discuss", "issues", "monitoring"]),
  k("CLN-04", "CLEANING", "Efisiensi Pemakaian Chemical & Consumables", "Kontrol Biaya", "((Realisasi biaya chemical − anggaran RAB) ÷ anggaran RAB) × 100%", "% varians", "LOWER", 5, 0, 15, "Kartu stok gudang / Admin logistik", ["inventory", "purchase", "expenses", "monitoring"], true),
  k("CLN-05", "CLEANING", "Kesiapan & Kelaikan Mesin/Alat Kerja", "Aset & K3", "(Unit mesin/alat siap pakai ÷ total unit inventaris site) × 100%", "%", "HIGHER", 95, 100, 10, "Checklist maintenance / Teknisi & SPV", ["maintenance", "asset-handover", "monitoring"]),
  k("CLN-06", "CLEANING", "Tingkat Kehadiran & Pemenuhan Man-Power", "Kedisiplinan SDM", "(Shift terisi penuh sesuai kontrak ÷ total kebutuhan shift) × 100%", "%", "HIGHER", 98, 100, 10, "Absensi GPS/biometrik / HR site", ["attendances", "shifts", "employees", "monitoring"]),
  k("CLN-07", "CLEANING", "Indeks Kepuasan Klien (CSAT)", "Kepuasan Pelanggan", "Rata-rata skor penilaian klien pada formulir evaluasi bulanan (skala 1–5)", "skor 1–5", "HIGHER", 4.2, 4.6, 10, "Survei klien bulanan / Account manager", ["sales", "quality"]),

  k("SEC-01", "SECURITY", "Tingkat Insiden Keamanan (Zero Incident)", "Proteksi & Pencegahan", "Jumlah kasus pencurian, sabotase atau pembobolan akibat kelalaian pengamanan", "kasus", "ZERO", 0, 0, 25, "Berita acara kejadian / Chief security", ["quality", "shifts"]),
  k("SEC-02", "SECURITY", "Kepatuhan Jadwal Patroli (Guard Tour)", "Pengawasan Area", "(Titik checkpoint terpindai tepat jadwal ÷ total titik wajib patroli) × 100%", "%", "HIGHER", 96, 100, 20, "Sistem guard tour QR/NFC / Danru", ["shifts", "attendances"]),
  k("SEC-03", "SECURITY", "Emergency Response Time", "Tanggap Darurat", "Rata-rata waktu personel tiba di lokasi sejak alarm/panggilan darurat", "menit", "LOWER", 5, 3, 15, "Log simulasi & CCTV / Danru shift", ["shifts"]),
  k("SEC-04", "SECURITY", "Akurasi Kontrol Akses Tamu & Barang", "Kepatuhan Prosedur", "(Pemeriksaan tamu/kendaraan/surat jalan sesuai SOP ÷ total audit sampel) × 100%", "%", "HIGHER", 98, 100, 10, "Buku mutasi pos & VMS / Chief security", ["shifts", "barcode"]),
  k("SEC-05", "SECURITY", "Kesiapan Pos Jaga & Zero Vacant Post", "Kedisiplinan Shift", "(Jam pos terjaga aktif tanpa kekosongan ÷ total jam operasional pos) × 100%", "%", "HIGHER", 99.5, 100, 10, "Absensi pos & serah terima / Korlap", ["shifts", "attendances"]),
  k("SEC-06", "SECURITY", "Kepatuhan SOP, Atribut & Legalitas KTA", "Standar Personel", "(Personel lulus inspeksi seragam, KTA aktif & tes SOP ÷ total personel) × 100%", "%", "HIGHER", 95, 100, 10, "Form inspeksi apel / Chief security", ["employees", "quality"]),
  k("SEC-07", "SECURITY", "Skor Kepuasan Klien terhadap Keamanan", "Kepuasan Pelanggan", "Rata-rata nilai evaluasi klien atas sikap, ketegasan & pelayanan anggota (skala 1–5)", "skor 1–5", "HIGHER", 4.25, 4.65, 10, "Survei klien bulanan / Account manager", ["sales", "quality"]),

  k("CAT-01", "CATERING", "Zero Food Poisoning & Kontaminasi", "Keamanan Pangan", "Jumlah kasus keracunan, makanan basi atau benda asing pada sajian", "kasus", "ZERO", 0, 0, 25, "Log sampel bank & QC / QA food safety", ["quality", "pos"]),
  k("CAT-02", "CATERING", "Ketepatan Waktu Pengiriman/Penyajian (OTD)", "Keandalan Distribusi", "(Pengiriman/setup tiba sebelum jam kesepakatan ÷ total pengiriman) × 100%", "%", "HIGHER", 96, 99, 20, "Surat jalan & timestamp foto / Logistik", ["pos", "sales"]),
  k("CAT-03", "CATERING", "Rasio Food Cost (COGS Bahan Baku)", "Profitabilitas Dapur", "(Total biaya bahan baku terpakai ÷ total pendapatan penjualan catering) × 100%", "%", "LOWER", 35, 30, 15, "Laporan HPP dapur / Head chef & cost control", ["pos", "manufacturing", "accounting"]),
  k("CAT-04", "CATERING", "Tingkat Limbah Makanan (Food Waste)", "Efisiensi Produksi", "(Berat bahan rusak + sisa produksi tak terdistribusi ÷ total bahan masuk) × 100%", "%", "LOWER", 5, 2.5, 10, "Log timbangan waste dapur / Sous chef", ["manufacturing", "inventory"]),
  k("CAT-05", "CATERING", "Akurasi Jumlah Porsi & Menu Diet Khusus", "Ketepatan Pesanan", "(Paket sesuai jumlah, gramasi & pantangan alergi/diet ÷ total paket) × 100%", "%", "HIGHER", 99, 100, 10, "Checklist packing & QC / Checker dapur", ["pos", "quality"]),
  k("CAT-06", "CATERING", "Skor Audit Sanitasi Dapur (GMP & HACCP)", "Higiene Produksi", "(Skor inspeksi kebersihan dapur, suhu chiller/freezer & APD ÷ skor maksimal) × 100%", "%", "HIGHER", 92, 98, 10, "Form audit HACCP mingguan / QA hygiene", ["quality", "manufacturing"]),
  k("CAT-07", "CATERING", "Skor Kepuasan Rasa, Suhu & Variasi Menu", "Kepuasan Pelanggan", "Rata-rata penilaian konsumen atas cita rasa, tampilan, porsi & variasi (skala 1–5)", "skor 1–5", "HIGHER", 4.2, 4.6, 10, "QR feedback meja/box / Head chef", ["pos", "quality"]),

  k("MGT-01", "MANAGEMENT", "Gross Profit Margin (GPM) per Kontrak", "Kinerja Finansial", "((Pendapatan kontrak − biaya langsung tenaga kerja, material & bahan) ÷ pendapatan) × 100%", "%", "HIGHER", 18, 24, 25, "Finance & GM operasional", ["accounting", "project", "sales", "dashboards"]),
  k("MGT-02", "MANAGEMENT", "Customer Retention Rate (Perpanjangan Kontrak)", "Pertumbuhan Klien", "(Kontrak klien diperpanjang ÷ total kontrak jatuh tempo periode berjalan) × 100%", "%", "HIGHER", 85, 95, 20, "Business development & account manager", ["sales", "project"]),
  k("MGT-03", "MANAGEMENT", "Zero Work Accident (Kecelakaan Kerja K3)", "Keselamatan Kerja", "Jumlah kecelakaan kerja yang menyebabkan hilang hari kerja (LTI) di site/dapur", "kasus", "ZERO", 0, 0, 20, "HSE officer & manajer operasional", ["maintenance", "employees", "quality"]),
  k("MGT-04", "MANAGEMENT", "Employee Turnover Rate (Resign/PHK)", "Stabilitas SDM", "(Karyawan keluar per bulan ÷ rata-rata karyawan aktif) × 100%", "% / bulan", "LOWER", 2, 0.8, 15, "HR manager", ["employees", "monitoring"]),
  k("MGT-05", "MANAGEMENT", "Kepatuhan Legalitas, BPJS & Sertifikasi", "Tata Kelola & Risiko", "(Dokumen izin usaha, BPJS TK/Kes, Gada Pratama, halal & laik sehat aktif ÷ wajib) × 100%", "%", "HIGHER", 100, 100, 10, "Legal, HR & QA compliance", ["employees", "settings"]),
  k("MGT-06", "MANAGEMENT", "Average Collection Period (Umur Piutang)", "Arus Kas", "Rata-rata jumlah hari pembayaran invoice klien sejak tanggal penagihan", "hari", "LOWER", 35, 21, 10, "AR finance & account manager", ["accounting", "sales", "payments", "jobs"]),
];

export const kpiByCode = new Map(kpiCatalog.map((d) => [d.code, d]));
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Targets, weights and formulas of the Executive KPI Dashboard document where they differ from the
 * master: single targets (minimum = ideal), CLN-02 weighs 20% and CLN-04 10%, CLN-04 uses the absolute
 * variance, MGT-04 is annual and MGT-06 is the ledger collection period (DSO). The realizations shown in
 * that document are illustrative and are never used as data.
 */
export const dashboardTargets: Record<string, Partial<Omit<KpiDefinition, "code" | "division">>> = {
  "CLN-01": { targetMin: 95, targetIdeal: 95 },
  "CLN-02": { targetMin: 100, targetIdeal: 100, weight: 20 },
  "CLN-03": { targetMin: 15, targetIdeal: 15 },
  "CLN-04": { targetMin: 5, targetIdeal: 5, weight: 10, variance: false, absolute: true, unit: "% varians absolut", formula: "|(Realisasi biaya chemical − anggaran RAB) ÷ anggaran RAB| × 100%" },
  "CLN-05": { targetMin: 95, targetIdeal: 95 },
  "CLN-06": { targetMin: 100, targetIdeal: 100 },
  "CLN-07": { targetMin: 4.5, targetIdeal: 4.5 },
  "SEC-02": { targetMin: 100, targetIdeal: 100 },
  "SEC-03": { targetMin: 3, targetIdeal: 3 },
  "SEC-04": { targetMin: 98, targetIdeal: 98 },
  "SEC-05": { targetMin: 100, targetIdeal: 100 },
  "SEC-06": { targetMin: 100, targetIdeal: 100 },
  "SEC-07": { targetMin: 4.5, targetIdeal: 4.5 },
  "CAT-02": { targetMin: 98, targetIdeal: 98 },
  "CAT-03": { targetMin: 32, targetIdeal: 32 },
  "CAT-04": { targetMin: 5, targetIdeal: 5 },
  "CAT-05": { targetMin: 99, targetIdeal: 99 },
  "CAT-06": { targetMin: 95, targetIdeal: 95 },
  "CAT-07": { targetMin: 4.3, targetIdeal: 4.3 },
  "MGT-01": { targetMin: 22, targetIdeal: 22 },
  "MGT-02": { targetMin: 88, targetIdeal: 88 },
  "MGT-04": { targetMin: 10, targetIdeal: 10, unit: "% / tahun", formula: "(Karyawan keluar 12 bulan terakhir ÷ rata-rata jumlah karyawan) × 100% (tahunan)" },
  "MGT-06": { targetMin: 30, targetIdeal: 30, formula: "(Rata-rata saldo piutang usaha ÷ pendapatan kredit bulan berjalan) × 30 hari" },
};

/** The catalogue under the chosen target profile. */
export function profileCatalog(profile: TargetProfile): KpiDefinition[] {
  return profile === "DASHBOARD" ? kpiCatalog.map((d) => ({ ...d, ...dashboardTargets[d.code] })) : kpiCatalog;
}

/** Four headline indicators per division (executive cards). */
export const headlineCodes: Record<Division, string[]> = {
  CLEANING: ["CLN-01", "CLN-02", "CLN-03", "CLN-04"],
  SECURITY: ["SEC-01", "SEC-02", "SEC-03", "SEC-05"],
  CATERING: ["CAT-01", "CAT-02", "CAT-03", "CAT-07"],
  MANAGEMENT: ["MGT-01", "MGT-02", "MGT-03", "MGT-06"],
};

export const DIVISION_TARGET = 95;
export type DivisionStatus = "EXCELLENT" | "ON_TRACK" | "WATCHLIST" | "BELOW";
const statusLabel: Record<DivisionStatus, string> = { EXCELLENT: "Excellent", ON_TRACK: "On track", WATCHLIST: "Watchlist", BELOW: "Kritis" };
/**
 * Division status against the minimum division score (95% by default): at least 3 points above is
 * Excellent, at or above the target On track, up to 5 points below Watchlist, lower Kritis.
 */
export function divisionStatus(score: number | null, target = DIVISION_TARGET) {
  if (score === null) return null;
  const gap = round2(score - target);
  const status: DivisionStatus = score >= target + 3 ? "EXCELLENT" : score >= target ? "ON_TRACK" : score >= target - 5 ? "WATCHLIST" : "BELOW";
  const pct = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`;
  return { status, label: statusLabel[status], gap, gapLabel: gap >= 0 ? `Melampaui target (${pct(gap)})` : gap > -1 ? `Mendekati target (${pct(gap)})` : `Di bawah target (${pct(gap)})` };
}

/** Company score = mean of the division scores that have data; the number of divisions covered is reported. */
export function consolidatedScore(divisions: { score: number | null; coverage: number }[]) {
  const scored = divisions.filter((d) => d.score !== null);
  const score = scored.length ? round2(scored.reduce((s, d) => s + d.score!, 0) / scored.length) : null;
  return { score, divisions: scored.length, total: divisions.length, complete: scored.length === divisions.length && divisions.every((d) => d.coverage === 100), predicate: predicate(score) };
}

/** Achievement score (%) of one indicator; null when there is no realization. */
export function kpiScore(def: Pick<KpiDefinition, "polarity" | "targetIdeal" | "variance" | "absolute">, actual: number | null, cap = 100): number | null {
  if (actual === null || !Number.isFinite(actual)) return null;
  if (def.absolute) actual = Math.abs(actual);
  const limit = Math.min(Math.max(cap, 100), 120);
  if (def.polarity === "ZERO") return actual <= 0 ? 100 : 0;
  if (def.polarity === "HIGHER") return def.targetIdeal > 0 ? round2(Math.min(Math.max(actual, 0) / def.targetIdeal * 100, limit)) : null;
  if (def.variance) {
    const level = 100 + actual, ideal = 100 + def.targetIdeal;
    return level <= 0 ? limit : round2(Math.min(ideal / level * 100, limit));
  }
  return actual <= 0 ? limit : round2(Math.min(def.targetIdeal / actual * 100, limit));
}

/** Whether the realization meets the minimum target. */
export function meetsMinimum(def: Pick<KpiDefinition, "polarity" | "targetMin" | "absolute">, actual: number | null) {
  if (actual === null) return null;
  if (def.absolute) actual = Math.abs(actual);
  return def.polarity === "HIGHER" ? actual >= def.targetMin : def.polarity === "LOWER" ? actual <= def.targetMin : actual <= 0;
}

export function predicate(score: number | null) {
  if (score === null) return null;
  return score >= 95 ? "Sangat Baik (Exceeds)" : score >= 85 ? "Baik (Meets)" : score >= 75 ? "Perlu Perbaikan" : "Kurang (Evaluasi Ketat)";
}

/** Weighted division score over indicators that have a score; reports the weight covered. */
export function divisionScore(items: { weight: number; score: number | null }[]) {
  const scored = items.filter((i) => i.score !== null);
  const covered = scored.reduce((s, i) => s + i.weight, 0), total = items.reduce((s, i) => s + i.weight, 0);
  const score = covered ? round2(scored.reduce((s, i) => s + i.score! * i.weight, 0) / covered) : null;
  return { score, coverage: total ? round2((covered / total) * 100) : 0, complete: covered === total, predicate: predicate(score) };
}

export const kpisForModule = (module: string) => (module === "dashboards" ? kpiCatalog : kpiCatalog.filter((d) => d.modules.includes(module)));
