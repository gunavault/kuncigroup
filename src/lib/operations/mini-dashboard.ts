import { Prisma } from "@prisma/client";
import { db } from "../db";
import { authorizeCompany, allowedBranches, AccessError, type Actor } from "../auth";
import { amount, signedCents, rupiah } from "../money";
import { modules } from "./registry";
import { masterBranchScope } from "./master-scope";
import { sourceScope } from "./source-data";
import { userDirectory } from "./users";
import { ledgerOverview } from "./ledger-overview";
import { equipmentStatus } from "./field-ops";

export type MetricCard = { key: string; label: string; value: string | null; format: "count" | "money"; detail: string };
export type MiniDashboard = { module: string; scope: string; cards: MetricCard[]; updatedAt: string; sourceNote?: string };
const count = (key: string, label: string, value: number | null, detail = "Seluruh data dalam cakupan akses"): MetricCard => ({ key, label, value: value === null ? null : String(value), format: "count", detail });
const money = (key: string, label: string, value: bigint | null, detail: string): MetricCard => ({ key, label, value: value === null ? null : amount(value), format: "money", detail });

/** Aggregates the complete authorized set, independently of the register's page size. */
export async function moduleMiniDashboard(actor: Actor, companyId: string, module: string,
  options: { branchId?: string; query?: string; periodId?: string; asOf?: Date } = {}): Promise<MiniDashboard> {
  const role = authorizeCompany(actor, companyId, undefined, options.branchId);
  if (!modules.some(m => m.key === module)) throw new Error("Modul tidak tersedia.");
  const period = options.periodId ? await db.fiscalPeriod.findFirstOrThrow({ where: { id: options.periodId, companyId } }) : null;
  const branches = allowedBranches(actor, companyId), own = role === "STAFF";
  const branch = options.branchId ? { branchId: options.branchId } : branches.length ? { branchId: { in: branches } } : {};
  const q = options.query?.trim().slice(0, 150);
  const financial = ["ADMIN", "FINANCE", "MANAGER", "AUDITOR"].includes(role);
  const masterScope = masterBranchScope(branches, options.branchId);
  const ownEmployee = own ? { data: { path: ["userId"], equals: actor.id } } : {};
  const masterCount = (kind: string, extra: Prisma.MasterRecordWhereInput = {}) => db.masterRecord.count({ where: {
    AND: [{ companyId, kind }, masterScope, kind === "EMPLOYEE" ? ownEmployee : {}, extra,
      ...(q ? [{ OR: [{ name: { contains: q, mode: "insensitive" as const } }, { code: { contains: q, mode: "insensitive" as const } }] }] : [])],
  } });
  const now = options.asOf ?? new Date();
  let cards: MetricCard[];
  let sourceNote: string | undefined;
  const hrModules = ["employees", "attendances", "timesheets", "project", "quality", "monitoring", "discuss", "apps", "settings"];
  // A hidden module must not become a side channel for aggregate financial data.
  if (role === "HR" && !hrModules.includes(module)) throw new AccessError("Modul di luar akses HR.");
  if (module === "discuss") {
    const where: Prisma.DiscussionWhereInput = { companyId, ...branch, ...(q ? { body: { contains: q, mode: "insensitive" } } : {}) };
    const today = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
    const start = new Date(today + "T00:00:00+07:00"), end = new Date(start.getTime() + 86400000);
    const [total, channels, notifications, todayCount, mine] = await Promise.all([
      db.discussion.count({ where }), db.discussion.groupBy({ by: ["channel"], where, _count: true }),
      db.discussion.count({ where: { ...where, system: true } }),
      db.discussion.count({ where: { ...where, createdAt: { gte: start, lt: end } } }),
      db.discussion.count({ where: { ...where, authorId: actor.id } }),
    ]);
    cards = [count("total", "Pesan", total), count("channels", "Kanal", channels.length), count("system", "Notifikasi sistem", notifications), count("today", "Pesan hari ini", todayCount, "Tanggal WIB"), count("mine", "Pesan saya", mine)];
  } else if (module === "employees") {
    const roster = { data: { path: ["currentRoster"], equals: true } };
    const [total, current, active, inactive, historical] = await Promise.all([
      masterCount("EMPLOYEE"), masterCount("EMPLOYEE", roster), masterCount("EMPLOYEE", { AND: [roster, { active: true }] }),
      masterCount("EMPLOYEE", { AND: [roster, { active: false }] }),
      masterCount("EMPLOYEE", { NOT: roster }),
    ]);
    cards = [count("total", "Referensi karyawan", total), count("roster", "Roster terkini", current), count("active", "Roster aktif", active, `${inactive} roster nonaktif`), count("historical", "Referensi historis", historical, "Bukan tambahan personel pada roster terkini")];
    // Employment and certificate deadlines within the next 30 days (WIB calendar dates).
    const rows = await db.masterRecord.findMany({ where: { AND: [{ companyId, kind: "EMPLOYEE", active: true }, masterScope, ownEmployee] }, select: { data: true } });
    const today = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10),
      horizon = new Date(now.getTime() + 7 * 3600000 + 30 * 86400000).toISOString().slice(0, 10);
    const due = (key: string) => rows.filter(r => { const v = String((r.data as Record<string, unknown>)[key] ?? ""); return /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= today && v <= horizon; }).length;
    cards.push(count("contracts", "Kontrak habis dalam 30 hari", due("contractEnd"), "Tinjau perpanjangan/kompensasi PKWT (PP 35/2021)"),
      count("certificates", "Sertifikat habis dalam 30 hari", due("certificateExpiry"), "Jadwalkan perpanjangan sertifikasi"));
  } else if (module === "inventory" || module === "barcode") {
    const lotWhere: Prisma.StockLotWhereInput = { companyId, ...branch,
      ...(q ? { productId: { in: (await db.masterRecord.findMany({ where: { companyId, kind: "PRODUCT", OR: [{ name: { contains: q, mode: "insensitive" } }, { code: { contains: q, mode: "insensitive" } }] }, select: { id: true } })).map(m => m.id) } } : {}) };
    const [products, locations, lots, quarantine, expired, assets] = await Promise.all([
      masterCount("PRODUCT", { active: true }), masterCount("WAREHOUSE", { active: true }),
      db.stockLot.count({ where: { ...lotWhere, quantity: { gt: 0 } } }),
      db.stockLot.count({ where: { ...lotWhere, quantity: { gt: 0 }, quarantined: true } }),
      db.stockLot.count({ where: { ...lotWhere, quantity: { gt: 0 }, expiresAt: { lt: new Date(new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10)) } } }),
      masterCount("ASSET", { active: true }),
    ]);
    cards = [count("products", "Produk aktif", products), count("locations", "Gudang aktif", locations), count("lots", "Lot bersaldo", lots, "Jumlah lot; kuantitas dengan satuan berbeda tidak dijumlahkan"), count("quarantine", "Lot karantina", quarantine), count("expired", "Lot kedaluwarsa", expired), count("assets", "Register aset aktif", assets, "Baris register dapat mewakili lebih dari satu unit")];
    const stockSource = { AND: [sourceScope(actor, companyId, options.branchId).where, { kind: "STOCK_SNAPSHOT" }, ...(q ? [{ productId: lotWhere.productId }] : [])] } as Prisma.SourceFactWhereInput;
    const sourceRows = await db.sourceFact.count({ where: stockSource });
    if (!lots && sourceRows) {
      const pending = await db.sourceFact.count({ where: { AND: [stockSource, { status: { not: "REVIEWED" } }] } });
      cards[2] = count("sourceStock", "Baris saldo stok sumber", sourceRows, "Buka Data unggahan untuk kuantitas per produk/gudang. Satuan berbeda tidak dijumlahkan.");
      cards[3] = count("lots", "Lot operasional bersaldo", 0, "Belum ada saldo lot yang dibuka dan diposting; bukan pernyataan bahwa stok fisik nihil.");
      cards[4] = count("sourceReview", "Sumber stok perlu tinjauan", pending, "Pastikan stok fisik, biaya unit dan tanggal/lot sebelum membuka saldo. Kondisi karantina/kedaluwarsa belum dapat dinilai.");
      sourceNote = "Register stok sumber sudah tersedia. Saldo lot dan valuasi operasional menunggu bukti fisik serta persetujuan Finance; kosong tidak dianggap nol.";
    }
  } else if (module === "monitoring") {
    // Current WIB month across the seven monitoring areas; details live in the monitoring recaps.
    const month = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 7);
    const from = new Date(`${month}-01T00:00:00Z`), to = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0));
    const records = (m: string, extra: Prisma.BusinessRecordWhereInput = {}) => db.businessRecord.count({ where: { companyId, module: m, ...branch, ...(own ? { actorId: actor.id } : {}), ...extra } });
    const [areas, inspections, openIssues, reports, assets, plans] = await Promise.all([
      masterCount("AREA", { active: true }),
      db.businessRecord.findMany({ where: { companyId, module: "quality", ...branch, ...(own ? { actorId: actor.id } : {}), status: { in: ["SUBMITTED", "APPROVED", "POSTED"] }, date: { gte: from, lte: to } }, select: { data: true } }),
      records("issues", { status: "SUBMITTED" }),
      records("site-reports", { status: { in: ["SUBMITTED", "APPROVED", "POSTED"] }, date: { gte: from, lte: to } }),
      db.masterRecord.findMany({ where: { AND: [{ companyId, kind: "ASSET", active: true }, masterScope] }, select: { data: true } }),
      masterCount("MANPOWER_PLAN", { active: true }),
    ]);
    const notReady = assets.filter(a => ["NEEDS_SERVICE", "UNDER_REPAIR", "DAMAGED", "LOST"].includes(equipmentStatus(a.data as Record<string, unknown>) ?? "")).length;
    cards = [count("areas", "Area kerja aktif", areas, "Master area / zona untuk plotting dan inspeksi"),
      count("inspections", "Inspeksi area bulan ini", inspections.filter(i => (i.data as Record<string, unknown>).areaId).length, `${month}; dokumen Quality berarea`),
      count("openIssues", "Issue terbuka", openIssues, "Issue diajukan yang belum diverifikasi selesai"),
      count("reports", "Laporan terkirim bulan ini", reports, `${month}; dokumen Laporan Operasional`),
      count("notReady", "Alat tidak siap", notReady, "Perlu servis, dalam perbaikan, rusak atau hilang"),
      count("plans", "Formasi personel aktif", plans, "Master formasi personel kontrak")];
  } else if (module === "apps") {
    const settings = await db.moduleSetting.findMany({ where: { companyId } });
    const enabled = new Set(modules.filter(m => settings.find(s => s.key === m.key)?.enabled !== false).map(m => m.key));
    cards = [count("registered", "Aplikasi terdaftar", modules.length), count("enabled", "Aplikasi aktif", enabled.size), count("disabled", "Aplikasi nonaktif", modules.length - enabled.size), count("dependencies", "Dependensi belum aktif", modules.filter(m => enabled.has(m.key) && m.dependencies?.some(d => !enabled.has(d))).length), count("groups", "Kelompok aplikasi", new Set(modules.map(m => m.group)).size)];
  } else if (module === "settings") {
    const permitted = ["ADMIN", "MANAGER", "HR"].includes(role);
    const selectedBranches = options.branchId ? [options.branchId] : branches;
    const users = permitted ? (await userDirectory(actor, companyId)).users.filter(u => u.isSuperuser && !selectedBranches.length || u.grants.some(g => g.companyId === companyId && (!selectedBranches.length || g.branchIds.some(id => selectedBranches.includes(id))))) : [];
    const hasAccess = (u: typeof users[number]) => u.isSuperuser || u.grants.some(g => g.companyId === companyId && g.active);
    cards = [count("users", "Pengguna perusahaan", permitted ? users.length : null), count("active", "Akun aktif", permitted ? users.filter(u => u.active && hasAccess(u)).length : null), count("inactive", "Akses nonaktif", permitted ? users.filter(u => !u.active || !hasAccess(u)).length : null), count("reset", "Wajib ganti sandi", permitted ? users.filter(u => u.mustChangePassword).length : null), count("branches", "Cabang aktif", await db.branch.count({ where: { companyId, active: true, ...(options.branchId ? { id: options.branchId } : branches.length ? { id: { in: branches } } : {}) } }))];
  } else if (module === "accounting" || module === "dashboards") {
    const where: Prisma.JournalEntryWhereInput = { companyId, ...branch, ...(period ? { fiscalPeriodId: period.id } : {}), ...(q ? { OR: [{ journalNumber: { contains: q, mode: "insensitive" } }, { description: { contains: q, mode: "insensitive" } }] } : {}) };
    if (!financial) cards = [count("posted", "Jurnal terposting", null), count("draft", "Draft jurnal", null), money("debit", "Total debit", null, "Memerlukan akses keuangan"), money("credit", "Total kredit", null, "Memerlukan akses keuangan"), money("balance", "Selisih jurnal", null, "Memerlukan akses keuangan")];
    else {
      const [posted, draft, sums, profit] = await Promise.all([
        db.journalEntry.count({ where: { ...where, status: "POSTED" } }), db.journalEntry.count({ where: { ...where, status: "DRAFT" } }),
        db.journalLine.aggregate({ where: { entry: { ...where, status: "POSTED" } }, _sum: { debit: true, credit: true } }),
        db.journalLine.groupBy({ by: ["accountId"], where: { entry: { ...where, status: "POSTED", type: { not: "CLOSING" } }, account: { category: { in: ["PENDAPATAN", "BEBAN"] } } }, _sum: { debit: true, credit: true } }),
      ]);
      const d = signedCents(sums._sum.debit ?? "0"), c = signedCents(sums._sum.credit ?? "0");
      const note = "Jurnal POSTED dalam cakupan dan periode terpilih";
      if (module === "accounting") cards = [count("posted", "Jurnal terposting", posted), count("draft", "Draft jurnal", draft), money("debit", "Total debit", d, note), money("credit", "Total kredit", c, note), money("balance", "Selisih debit/kredit", d - c, note), count("coa", "Akun aktif", await db.account.count({ where: { active: true } }), "Daftar akun bersama")];
      else {
        const accounts = await db.account.findMany({ where: { id: { in: profit.map(p => p.accountId) } }, select: { id: true, category: true } });
        let revenue = 0n, expense = 0n;
        for (const p of profit) { const delta = signedCents(p._sum.credit ?? "0") - signedCents(p._sum.debit ?? "0"); if (accounts.find(a => a.id === p.accountId)?.category === "PENDAPATAN") revenue += delta; else expense -= delta; }
        const basis = "Jurnal POSTED; jurnal penutup dikecualikan; seluruh periode kecuali dipilih";
        cards = [count("posted", "Jurnal terposting", posted), count("draft", "Draft jurnal", draft), money("revenue", "Pendapatan buku besar", revenue, basis), money("expense", "Beban buku besar", expense, basis), money("profit", "Laba/rugi buku besar", revenue - expense, basis), money("balance", "Selisih jurnal", d - c, note)];
      }
    }
  } else {
    const where: Prisma.BusinessRecordWhereInput = { companyId, ...branch, module,
      ...(period ? { date: { gte: period.startDate, lte: period.endDate } } : {}),
      ...(own ? { actorId: actor.id } : {}), ...(q ? { OR: [{ number: { contains: q, mode: "insensitive" } }, { title: { contains: q, mode: "insensitive" } }] } : {}) };
    const grouped = await db.businessRecord.groupBy({ by: ["status"], where, _count: true });
    const n = (status: string) => grouped.find(g => g.status === status)?._count ?? 0;
    cards = [count("total", "Seluruh dokumen", grouped.reduce((a, g) => a + g._count, 0)), count("draft", "Draft", n("DRAFT")), count("submitted", "Menunggu persetujuan", n("SUBMITTED")), count("approved", "Siap diposting", n("APPROVED")), count("posted", "Dokumen terposting", n("POSTED")), count("imported", "Impor belum diverifikasi", n("IMPORTED"), "Belum menjadi transaksi buku besar")];
    if (["sales", "purchase", "cash-advance", "expenses", "pos"].includes(module)) {
      const aggregate = financial ? await db.businessRecord.aggregate({ where: { ...where, status: "POSTED", journalId: { not: null } }, _sum: { amount: true, settled: true } }) : null;
      const sum = aggregate ? signedCents(aggregate._sum.amount ?? "0") : null;
      const outstanding = aggregate ? sum! - signedCents(aggregate._sum.settled ?? "0") : null;
      cards[3] = module === "pos" ? money("postedValue", "Penjualan bruto terposting", sum, "Hanya dokumen POSTED yang memiliki jurnal") : money("outstanding", "Saldo belum diselesaikan", outstanding, "Hanya dokumen POSTED yang memiliki jurnal; quotation/order dikecualikan");
      if (n("IMPORTED") && financial) {
        const imported = await db.businessRecord.aggregate({ where: { ...where, status: "IMPORTED" }, _sum: { amount: true } });
        const recorded = signedCents(imported._sum.amount ?? "0");
        sourceNote = `${n("IMPORTED")} dokumen impor; nilai tercatat ${rupiah(amount(recorded))}. Angka sumber ini belum merupakan saldo invoice/kasbon terverifikasi dan tidak ditambahkan ke buku besar.`;
      }
      if (["sales", "cash-advance"].includes(module) && !q) {
        const ledger = await ledgerOverview(actor, companyId, options.branchId, options.periodId);
        if (ledger.available && ledger.historical) {
          cards[3] = money("outstanding", module === "sales" ? "Piutang akun kontrol" : "Saldo akun kasbon", module === "sales" ? ledger.receivable === null ? null : signedCents(ledger.receivable) : ledger.advance === null ? null : signedCents(ledger.advance), ledger.basis);
          cards[4] = count("ledgerPosted", "Jurnal perusahaan terposting", ledger.journals, `${ledger.period?.name} · seluruh jenis transaksi perusahaan. Dokumen ${module} operasional terposting: ${n("POSTED")}.`);
        } else if (ledger.eligible && !ledger.available && n("IMPORTED")) {
          cards[3] = money("outstanding", "Saldo terverifikasi belum tersedia", null, "Sumber impor tersedia, tetapi belum ada buku besar yang dapat membuktikan saldo. Tinjau sumber dan akun kontrol.");
        }
      }
    }
    if (module === "attendances") {
      const source = sourceScope(actor, companyId, options.branchId).where;
      const sourceWhere: Prisma.SourceFactWhereInput = { AND: [source, { kind: "ATTENDANCE" }, ...(period ? [{ effectiveDate: { gte: period.startDate, lte: period.endDate } }] : [])] };
      // Source cards describe a separate register, not a second count of operational documents.
      cards[4] = count("sourceDays", "Hari absensi sumber", await db.sourceFact.count({ where: sourceWhere }), `Register sumber; ${period ? period.name : "seluruh tanggal"}; filter teks dokumen tidak berlaku`);
      cards[5] = count("sourceReview", "Hari sumber perlu tinjauan", await db.sourceFact.count({ where: { AND: [sourceWhere, { status: { in: ["REVIEW", "IMPORTED", "UNKNOWN", "UNMATCHED"] } }] } }), "Tidak dijumlahkan dengan dokumen operasional");
    }
    if (module === "manufacturing") cards[5] = count("bom", "Resep / BOM aktif", await masterCount("BOM", { active: true }));
    if (module === "issues") {
      const live = await db.businessRecord.findMany({ where: { ...where, status: { in: ["SUBMITTED", "APPROVED"] } }, select: { status: true, data: true } });
      const open = live.filter(r => r.status === "SUBMITTED" && !(r.data as Record<string, unknown>).resolved);
      const late = open.filter(r => { const d = r.data as Record<string, unknown>; return Date.now() - Date.parse(String(d.reportedAt)) > Number(d.slaResolutionMinutes) * 60000; }).length;
      cards[2] = count("open", "Issue terbuka", open.length, "Diajukan, belum selesai ditangani");
      cards[3] = count("resolved", "Selesai, menunggu verifikasi", live.length - open.length);
      cards[4] = count("posted", "Issue ditutup", n("POSTED"));
      cards[5] = count("late", "Terbuka lewat SLA", late, "Umur issue melebihi target penyelesaian kategori");
    }
    if (module === "jobs") {
      cards[2] = count("submitted", "Instruksi penagihan diajukan", n("SUBMITTED"), "Menunggu diterima Finance");
      cards[3] = count("approved", "Diterima Finance", n("APPROVED"), "Menunggu invoice ditautkan");
      cards[4] = count("posted", "Ditutup (invoice ditautkan)", n("POSTED"));
      cards[5] = count("imported", "Impor lembar pemantauan", n("IMPORTED"), "Belum diverifikasi");
    }
    if (module === "site-reports") {
      const sent = await db.businessRecord.findMany({ where: { ...where, status: { in: ["SUBMITTED", "APPROVED", "POSTED"] } }, select: { data: true } });
      cards[3] = count("late", "Dikirim terlambat", sent.filter(r => (r.data as Record<string, unknown>).onTime === false).length, "Dikirim setelah batas kirim jenis laporan");
      cards[5] = count("rejected", "Ditolak / perlu perbaikan", n("REJECTED"));
    }
    if (module === "quality") {
      const area = await db.businessRecord.findMany({ where: { ...where, status: { in: ["SUBMITTED", "APPROVED", "POSTED"] } }, select: { data: true } });
      const scored = area.map(r => r.data as Record<string, unknown>).filter(d => d.areaId && Number(d.totalPoints) > 0);
      cards[5] = count("areaFailed", "Inspeksi area gagal", scored.filter(d => d.result === "FAIL").length, `${scored.length} inspeksi area tercatat`);
    }
    if (module === "maintenance") {
      const today = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
      const assets = await db.masterRecord.findMany({ where: { AND: [{ companyId, kind: "ASSET", active: true }, masterScope] }, select: { data: true } });
      cards[5] = count("overdue", "Servis aset terlambat", assets.filter(a => { const v = String((a.data as Record<string, unknown>).nextMaintenance ?? ""); return /^\d{4}-\d{2}-\d{2}$/.test(v) && v < today; }).length, "Jadwal servis berikutnya sudah lewat");
    }
    if (module === "project") cards[5] = count("projects", "Master proyek aktif", await masterCount("PROJECT", { active: true }));
  }
  const register = ["inventory", "barcode", "employees", "apps", "settings", "discuss"].includes(module);
  return { module, scope: `${options.branchId ? "Cabang terpilih" : branches.length ? "Cabang dalam hak akses" : "Seluruh perusahaan"}${own ? " · dokumen saya" : ""} · ${module === "monitoring" ? "bulan berjalan" : register ? "register terkini" : period ? period.name : "seluruh periode"}${q && !["apps", "settings"].includes(module) ? " · sesuai pencarian" : ""}`, cards, updatedAt: now.toISOString(), ...(sourceNote ? { sourceNote } : {}) };
}
