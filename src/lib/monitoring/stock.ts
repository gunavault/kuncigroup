/**
 * Material & chemical stock monitoring: on-hand per location from posted lots, per-location stock limits,
 * expiry and quarantine, site consumption from posted ISSUE documents, RAB chemical/consumable budgets,
 * open material requests and chemical safety master data (SDS).
 * A location whose stock was never opened (no movements) is reported as "not opened", never as zero stock.
 */
import { db } from "../db";
import { str } from "../operations/shared";
import { materialClassLabels, hazardClassLabels } from "../operations/registry";
import { type Ctx, type Card, type Section, type Row, data, limited, plus, projectLabel, projectVisible } from "./core";

const qty = (v: unknown) => Math.round(Math.abs(Number(v)) * 1000) / 1000;
const money2 = (n: number) => Math.round(n * 100) / 100;
const isChemicalCategory = (name: string) => /CHAMICAL|CHEMICAL|KIMIA/i.test(name);

export async function stockTab(c: Ctx) {
  const { companyId } = c;
  const lotBranch = c.branchIds ? { branchId: { in: c.branchIds } } : {};
  const [products, categories, warehouses, lots, limits, movedWarehouses] = await Promise.all([
    db.masterRecord.findMany({ where: { companyId, kind: "PRODUCT" }, select: { id: true, code: true, name: true, active: true, data: true } }),
    db.masterRecord.findMany({ where: { companyId, kind: "PRODUCT_CATEGORY" }, select: { id: true, name: true } }),
    db.masterRecord.findMany({ where: { AND: [{ companyId, kind: "WAREHOUSE" }, c.masterScope] }, select: { id: true, code: true, name: true, active: true, data: true }, orderBy: { code: "asc" } }),
    db.stockLot.findMany({ where: { companyId, ...lotBranch, quantity: { gt: 0 } }, select: { warehouseId: true, productId: true, lotCode: true, expiresAt: true, quantity: true, value: true, quarantined: true }, take: 20000 }),
    db.masterRecord.findMany({ where: { AND: [{ companyId, kind: "STOCK_LIMIT", active: true }, c.masterScope] }, select: { code: true, data: true } }),
    db.stockMovement.groupBy({ by: ["warehouseId"], where: { companyId }, _count: true }),
  ]);
  const product = new Map(products.map((p) => [p.id, p]));
  const category = new Map(categories.map((x) => [x.id, x.name]));
  const warehouse = new Map(warehouses.map((w) => [w.id, w]));
  const opened = new Set(movedWarehouses.map((m) => m.warehouseId));
  const uom = (id: string) => str(data(product.get(id)?.data).uom);
  const pname = (id: string) => { const p = product.get(id); return p ? `${p.code} · ${p.name}` : id; };
  const wname = (id: string) => { const w = warehouse.get(id); return w ? `${w.code} · ${w.name}` : "Gudang di luar cakupan"; };
  const classOf = (id: string) => {
    const d = data(product.get(id)?.data);
    return str(d.materialClass) || (isChemicalCategory(category.get(str(d.categoryId)) ?? "") ? "CHEMICAL" : "");
  };
  const visibleLots = lots.filter((l) => warehouse.has(l.warehouseId));

  // On hand per location and product.
  const onHand = new Map<string, number>();
  for (const l of visibleLots) onHand.set(`${l.warehouseId}|${l.productId}`, (onHand.get(`${l.warehouseId}|${l.productId}`) ?? 0) + Number(l.quantity));
  const soon = plus(c.today, 30);
  const expiring = visibleLots.filter((l) => l.expiresAt && l.expiresAt.toISOString().slice(0, 10) <= soon);
  const quarantined = visibleLots.filter((l) => l.quarantined);

  // Limits per location: shortage only where the location's stock has been opened.
  const limitRows: Row[] = [];
  let below = 0, notOpened = 0;
  for (const l of limits) {
    const d = data(l.data), w = str(d.warehouseId), p = str(d.productId);
    if (!warehouse.has(w)) continue;
    const have = qty(onHand.get(`${w}|${p}`) ?? 0), min = Number(d.minimum), max = str(d.maximum) ? Number(d.maximum) : null;
    const status = !opened.has(w) ? "Saldo lokasi belum dibuka" : have < min ? "Di bawah minimum" : max !== null && have > max ? "Di atas maksimum" : "Aman";
    if (status === "Di bawah minimum") below++;
    if (status === "Saldo lokasi belum dibuka") notOpened++;
    if (status !== "Aman") limitRows.push({ warehouse: wname(w), product: pname(p), uom: uom(p), onHand: opened.has(w) ? have : null, minimum: min, maximum: max, shortage: opened.has(w) && have < min ? qty(min - have) : null, status });
  }
  limitRows.sort((a, b) => String(a.status).localeCompare(String(b.status)) || Number(b.shortage ?? 0) - Number(a.shortage ?? 0));

  // Location summary.
  // A location that was never opened has no stock data: its figures stay empty, never zero.
  const perWarehouse = warehouses.filter((w) => w.active).map((w) => {
    const own = visibleLots.filter((l) => l.warehouseId === w.id), open = opened.has(w.id);
    return {
      warehouse: `${w.code} · ${w.name}`, project: projectLabel(c, data(w.data).projectId), status: open ? "Saldo operasional" : "Belum dibuka",
      products: open ? new Set(own.map((l) => l.productId)).size : null, lots: open ? own.length : null,
      chemicals: open ? new Set(own.filter((l) => ["CHEMICAL", "CONSUMABLE"].includes(classOf(l.productId))).map((l) => l.productId)).size : null,
      expiring: open ? own.filter((l) => l.expiresAt && l.expiresAt.toISOString().slice(0, 10) <= soon).length : null,
      ...(c.financial ? { value: open ? money2(own.reduce((s, l) => s + Number(l.value), 0)) : null } : {}),
    } as Row;
  });

  // Consumption: posted ISSUE documents of the month, attributed to the document's (or warehouse's) project.
  const issues = await db.businessRecord.findMany({
    where: { companyId, module: "inventory", status: "POSTED", date: { gte: c.from, lte: c.to }, ...c.recordBranch, data: { path: ["operation"], equals: "ISSUE" } },
    select: { id: true, data: true },
  });
  const issueProject = new Map(issues.map((i) => [i.id, str(data(i.data).projectId)]));
  const movements = issues.length ? await db.stockMovement.findMany({ where: { companyId, recordId: { in: issues.map((i) => i.id) } }, select: { recordId: true, productId: true, warehouseId: true, quantity: true, value: true } }) : [];
  const usage = new Map<string, { project: string; product: string; quantity: number; value: number; docs: Set<string> }>();
  for (const m of movements) {
    const project = issueProject.get(m.recordId) || str(data(warehouse.get(m.warehouseId)?.data).projectId);
    if (!projectVisible(c, project) && project) continue;
    const key = `${project}|${m.productId}`;
    const u = usage.get(key) ?? { project, product: m.productId, quantity: 0, value: 0, docs: new Set<string>() };
    u.quantity += Math.abs(Number(m.quantity)); u.value += Math.abs(Number(m.value)); u.docs.add(m.recordId);
    usage.set(key, u);
  }
  const usageRows: Row[] = [...usage.values()].sort((a, b) => b.value - a.value).map((u) => ({
    project: projectLabel(c, u.project), product: pname(u.product), materialClass: materialClassLabels[classOf(u.product)] ?? "Belum diklasifikasi",
    quantity: qty(u.quantity), uom: uom(u.product), documents: u.docs.size, ...(c.financial ? { value: money2(u.value) } : {}),
  }));
  const usageValue = [...usage.values()].filter((u) => ["CHEMICAL", "CONSUMABLE"].includes(classOf(u.product))).reduce((s, u) => s + u.value, 0);

  // RAB chemical & consumable per site (company-level source; financial and company-wide roles only).
  const rabRows: Row[] = [];
  if (c.financial && !c.branchIds) {
    const rab = await db.sourceFact.findMany({ where: { companyId, kind: "BUDGET_RAB" }, select: { data: true } });
    const bySite = new Map<string, number>();
    for (const r of rab) {
      const d = data(r.data);
      if (["CHEMICAL", "CONSUMABLE"].includes(str(d.category))) bySite.set(str(d.site), (bySite.get(str(d.site)) ?? 0) + (Number(d.monthly) || 0));
    }
    for (const [site, budget] of bySite) {
      const project = [...c.projects.values()].find((p) => [p.code, p.name].some((n) => n.trim().toLowerCase() === site.trim().toLowerCase()));
      // No consumption document for the project means no realization (empty), not zero consumption.
      const own = project ? [...usage.values()].filter((u) => u.project === project.id && ["CHEMICAL", "CONSUMABLE"].includes(classOf(u.product))) : [];
      const actual = own.length ? own.reduce((s, u) => s + u.value, 0) : null;
      rabRows.push({ site, project: project ? `${project.code} · ${project.name}` : "Belum dipadankan ke proyek ERP", budget: money2(budget), actual: actual === null ? null : money2(actual), variance: actual === null || !budget ? null : Math.round(((actual - budget) / budget) * 1000) / 10, basis: !project ? "Padankan site RAB ke proyek" : actual === null ? "Belum ada pengeluaran stok terposting" : "Pengeluaran stok terposting" });
    }
  }

  // Open material requests from the field (purchase REQUEST not yet posted).
  const requests = await db.businessRecord.findMany({
    where: { companyId, module: "purchase", status: { in: ["DRAFT", "SUBMITTED", "APPROVED"] }, ...c.recordBranch, data: { path: ["documentType"], equals: "REQUEST" } },
    select: { number: true, title: true, date: true, status: true, data: true, _count: { select: { lines: true } } }, orderBy: { date: "asc" }, take: 500,
  });
  const requestRows: Row[] = requests.filter((r) => projectVisible(c, data(r.data).projectId) || !str(data(r.data).projectId)).map((r) => ({
    number: r.number, date: r.date.toISOString().slice(0, 10), title: r.title, project: projectLabel(c, data(r.data).projectId),
    lines: r._count.lines, status: r.status, age: Math.max(0, Math.round((Date.parse(`${c.today}T00:00:00Z`) - r.date.getTime()) / 86400000)),
  }));

  // Chemical safety master data.
  const safetyRows: Row[] = [];
  for (const p of products.filter((x) => x.active)) {
    const d = data(p.data), cls = classOf(p.id);
    if (cls !== "CHEMICAL" && !str(d.hazardClass)) continue;
    const problems = [
      !str(d.materialClass) ? "Kelompok material belum diisi (terdeteksi dari kategori)" : "",
      !str(d.hazardClass) ? "Klasifikasi bahaya belum diisi" : "",
      str(d.hazardClass) && str(d.hazardClass) !== "NONE" && !str(d.sdsReference) ? "Bahan berbahaya tanpa LDKB/SDS" : "",
      str(d.hazardClass) && str(d.hazardClass) !== "NONE" && !str(d.ppe) ? "APD wajib belum diisi" : "",
    ].filter(Boolean);
    if (problems.length) safetyRows.push({ product: `${p.code} · ${p.name}`, hazard: hazardClassLabels[str(d.hazardClass)] ?? "—", sds: str(d.sdsReference) || "—", problems: problems.join("; ") });
  }
  const chemicals = products.filter((p) => p.active && classOf(p.id) === "CHEMICAL").length;

  // Source stock snapshots while no operational stock has been opened.
  const notes: string[] = [];
  if (!visibleLots.length) {
    const snapshots = await db.sourceFact.groupBy({ by: ["status"], where: { companyId, kind: "STOCK_SNAPSHOT", ...(c.branchIds ? { branchId: { in: c.branchIds } } : {}) }, _count: true });
    const total = snapshots.reduce((s, x) => s + x._count, 0);
    if (total) notes.push(`Belum ada saldo lot operasional dalam cakupan ini. Tersedia ${total.toLocaleString("id-ID")} baris saldo stok sumber (${snapshots.map((s) => `${s.status} ${s._count}`).join(", ")}) di Data unggahan; buka saldo setelah stok fisik, biaya unit dan lot diverifikasi Finance. Kosong tidak dianggap nol.`);
  }
  if (!limits.length) notes.push("Belum ada master Batas stok per lokasi: stok di bawah minimum per site belum dapat dinilai. Tambahkan pada Master data → Batas stok per lokasi.");
  if (rabRows.some((r) => r.actual === null)) notes.push("RAB yang belum dipadankan ke proyek ERP dibandingkan manual; padanan otomatis hanya bila nama/kode site RAB sama persis dengan proyek.");

  const cards: Card[] = [
    { key: "chemicals", label: "Produk chemical aktif", value: chemicals, detail: "Kelompok material CHEMICAL atau kategori chemical" },
    { key: "locations", label: "Lokasi stok dibuka", value: warehouses.filter((w) => w.active && opened.has(w.id)).length, detail: `${warehouses.filter((w) => w.active).length} gudang/site aktif dalam cakupan` },
    { key: "below", label: "Di bawah minimum", value: limits.length ? below : null, detail: limits.length ? `${notOpened} batas pada lokasi yang saldonya belum dibuka` : "Master batas stok belum diisi", tone: below ? "bad" : "good" },
    { key: "expiring", label: "Lot kedaluwarsa / ≤ 30 hari", value: expiring.length, detail: `${quarantined.length} lot dikarantina`, tone: expiring.length ? "warn" : undefined },
    c.financial
      ? { key: "usage", label: "Pemakaian chemical & consumable", value: issues.length ? money2(usageValue) : null, format: "money", detail: issues.length ? `${issues.length} dokumen pengeluaran terposting ${c.month}` : `Belum ada dokumen pengeluaran stok terposting ${c.month}` }
      : { key: "usage", label: "Baris pemakaian bulan ini", value: issues.length ? usageRows.length : null, detail: issues.length ? `${issues.length} dokumen pengeluaran terposting ${c.month}` : `Belum ada dokumen pengeluaran stok terposting ${c.month}` },
    { key: "requests", label: "Permintaan material terbuka", value: requestRows.length, detail: "Purchase REQUEST belum diposting", tone: requestRows.length ? "warn" : undefined },
  ];
  const sections: Section[] = [
    { key: "locations", title: "Saldo per lokasi", description: "Saldo operasional dari lot terposting; lokasi yang belum dibuka tidak dinilai.", columns: [
      { key: "warehouse", label: "Gudang / site" }, { key: "project", label: "Proyek" }, { key: "status", label: "Status saldo" }, { key: "products", label: "Produk", format: "number" },
      { key: "chemicals", label: "Chemical & consumable", format: "number" }, { key: "lots", label: "Lot", format: "number" }, { key: "expiring", label: "Lot ≤ 30 hari", format: "number" },
      ...(c.financial ? [{ key: "value", label: "Nilai persediaan", format: "money" as const }] : []),
    ], ...limited(perWarehouse), empty: "Belum ada gudang/site aktif dalam cakupan." },
    { key: "limits", title: "Batas stok yang perlu tindakan", description: "Dibandingkan dengan master Batas stok per lokasi.", columns: [
      { key: "warehouse", label: "Gudang / site" }, { key: "product", label: "Barang" }, { key: "onHand", label: "Stok", format: "number" }, { key: "uom", label: "Satuan" },
      { key: "minimum", label: "Minimum", format: "number" }, { key: "maximum", label: "Maksimum", format: "number" }, { key: "shortage", label: "Kekurangan", format: "number" }, { key: "status", label: "Status" },
    ], ...limited(limitRows), empty: limits.length ? "Semua batas stok aman." : "Master batas stok belum diisi." },
    { key: "expiry", title: "Kedaluwarsa & karantina", columns: [
      { key: "product", label: "Barang" }, { key: "warehouse", label: "Lokasi" }, { key: "lot", label: "Lot" }, { key: "expiresAt", label: "Kedaluwarsa", format: "date" },
      { key: "quantity", label: "Kuantitas", format: "number" }, { key: "status", label: "Status" },
    ], ...limited([...new Set([...expiring, ...quarantined])].map((l) => {
      const e = l.expiresAt?.toISOString().slice(0, 10) ?? null;
      return { product: pname(l.productId), warehouse: wname(l.warehouseId), lot: l.lotCode, expiresAt: e, quantity: qty(l.quantity), status: l.quarantined ? "Karantina" : e && e < c.today ? "Kedaluwarsa" : "Kedaluwarsa ≤ 30 hari" };
    })), empty: "Tidak ada lot kedaluwarsa, mendekati kedaluwarsa atau dikarantina." },
    { key: "usage", title: `Pemakaian per site (${c.month})`, description: "Pengeluaran stok (ISSUE) terposting; proyek dari dokumen atau dari proyek gudang asal.", columns: [
      { key: "project", label: "Proyek / site" }, { key: "product", label: "Barang" }, { key: "materialClass", label: "Kelompok" }, { key: "quantity", label: "Kuantitas", format: "number" },
      { key: "uom", label: "Satuan" }, { key: "documents", label: "Dokumen", format: "number" }, ...(c.financial ? [{ key: "value", label: "Nilai", format: "money" as const }] : []),
    ], ...limited(usageRows), empty: "Belum ada pengeluaran stok terposting pada bulan ini." },
    ...(c.financial && !c.branchIds ? [{ key: "rab", title: "RAB chemical & consumable vs pemakaian", description: "RAB bulanan dari sumber RAB; realisasi dari pemakaian terposting pada proyek padanan.", columns: [
      { key: "site", label: "Site (RAB)" }, { key: "project", label: "Proyek ERP" }, { key: "budget", label: "RAB / bulan", format: "money" as const },
      { key: "actual", label: "Pemakaian", format: "money" as const }, { key: "variance", label: "Varians", format: "percent" as const }, { key: "basis", label: "Dasar realisasi" },
    ], ...limited(rabRows), empty: "Belum ada RAB chemical/consumable." }] : []),
    { key: "requests", title: "Permintaan material terbuka", columns: [
      { key: "number", label: "Nomor" }, { key: "date", label: "Tanggal", format: "date" }, { key: "title", label: "Uraian" }, { key: "project", label: "Proyek" },
      { key: "lines", label: "Baris", format: "number" }, { key: "status", label: "Status" }, { key: "age", label: "Umur (hari)", format: "number" },
    ], ...limited(requestRows), empty: "Tidak ada permintaan material terbuka." },
    { key: "safety", title: "Kelengkapan data keselamatan chemical", description: "Kepmenaker 187/1999: bahan kimia berbahaya wajib memiliki LDKB/SDS dan label.", columns: [
      { key: "product", label: "Barang" }, { key: "hazard", label: "Klasifikasi bahaya" }, { key: "sds", label: "LDKB / SDS" }, { key: "problems", label: "Perlu dilengkapi" },
    ], ...limited(safetyRows), empty: "Data keselamatan chemical lengkap." },
  ];
  return { cards, sections, notes };
}
