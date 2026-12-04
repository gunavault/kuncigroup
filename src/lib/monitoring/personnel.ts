/**
 * Personnel monitoring: contract formation (manpower plan) against assigned active personnel per site and
 * position, joiners and leavers, turnover, contract and certificate deadlines, deployments of the month and
 * roster completeness. Contract and certificate details are shown to HR, managers, administrators and
 * auditors only; supervisors and finance see the counts.
 */
import { db } from "../db";
import { str } from "../operations/shared";
import { type Ctx, type Card, type Section, type Row, data, limited, plus, dayDiff, pct, idn, round2, projectLabel, masterNames } from "./core";

export async function personnelTab(c: Ctx) {
  const { companyId } = c;
  const [employees, plans, deployments] = await Promise.all([
    db.masterRecord.findMany({ where: { AND: [{ companyId, kind: "EMPLOYEE" }, c.masterScope] }, select: { id: true, code: true, name: true, active: true, data: true } }),
    db.masterRecord.findMany({ where: { AND: [{ companyId, kind: "MANPOWER_PLAN", active: true }, c.masterScope] }, select: { code: true, data: true } }),
    db.businessRecord.findMany({ where: { companyId, module: "deployments", status: { not: "CANCELLED" }, date: { gte: c.from, lte: c.to }, ...c.recordBranch }, select: { number: true, status: true, data: true }, take: 2000 }),
  ]);
  const roster = employees.filter((e) => data(e.data).historicalOnly !== true);
  const activeOn = (day: string) => roster.filter((e) => {
    const d = data(e.data), joined = str(d.joinedAt), left = str(d.resignedAt);
    return (e.active || (left && left > day)) && (!joined || joined <= day) && (!left || left > day);
  });
  const active = activeOn(c.asOf);
  const positions = await masterNames(companyId, [...plans.map((p) => str(data(p.data).positionId)), ...active.map((e) => str(data(e.data).positionId))]);

  // Formation vs assigned personnel.
  const validPlans = plans.filter((p) => { const d = data(p.data); return (!str(d.validFrom) || str(d.validFrom) <= c.monthEnd) && (!str(d.validTo) || str(d.validTo) >= c.monthStart) && (!c.branchIds || c.projects.has(str(d.projectId))); });
  let required = 0, covered = 0, shortage = 0;
  const planRows: Row[] = validPlans.map((p) => {
    const d = data(p.data), need = Number(d.requiredCount) || 0;
    const assigned = active.filter((e) => { const x = data(e.data); return str(x.projectId) === str(d.projectId) && (!str(d.positionId) || str(x.positionId) === str(d.positionId)); }).length;
    required += need; covered += Math.min(assigned, need); shortage += Math.max(0, need - assigned);
    return { project: projectLabel(c, d.projectId), position: str(d.positionId) ? positions.get(str(d.positionId)) ?? "Jabatan di luar cakupan" : "Total personel", required: need, assigned, gap: assigned - need, fill: pct(Math.min(assigned, need), need), plan: p.code };
  }).sort((a, b) => Number(a.gap) - Number(b.gap));

  // Personnel per site with joiners and leavers of the month.
  const perSite = new Map<string, { active: number; joiners: number; leavers: number }>();
  for (const e of roster) {
    const d = data(e.data), key = str(d.projectId), g = perSite.get(key) ?? { active: 0, joiners: 0, leavers: 0 };
    if (active.includes(e)) g.active++;
    if (str(d.joinedAt) >= c.monthStart && str(d.joinedAt) <= c.monthEnd) g.joiners++;
    if (str(d.resignedAt) >= c.monthStart && str(d.resignedAt) <= c.monthEnd) g.leavers++;
    if (g.active || g.joiners || g.leavers) perSite.set(key, g);
  }
  const siteRows: Row[] = [...perSite.entries()].map(([p, g]) => ({ project: projectLabel(c, p), active: g.active, joiners: g.joiners, leavers: g.leavers })).sort((a, b) => Number(b.active) - Number(a.active));
  const leavers = [...perSite.values()].reduce((s, g) => s + g.leavers, 0), joiners = [...perSite.values()].reduce((s, g) => s + g.joiners, 0);
  const missingExit = roster.filter((e) => !e.active && !str(data(e.data).resignedAt)).length;
  const averageActive = (activeOn(c.monthStart).length + active.length) / 2;
  const turnover = missingExit ? null : averageActive > 0 ? round2((leavers / averageActive) * 100) : null;

  // Contract and certificate deadlines (active personnel).
  const horizon = plus(c.today, 30);
  const deadlineRows: Row[] = [];
  for (const e of active) {
    const d = data(e.data);
    for (const [key, label] of [["contractEnd", "Akhir kontrak"], ["certificateExpiry", "Masa berlaku sertifikat"]] as const) {
      const v = str(d[key]);
      if (/^\d{4}-\d{2}-\d{2}$/.test(v) && v <= horizon)
        deadlineRows.push({ employee: e.name, project: projectLabel(c, d.projectId), type: label, date: v, days: dayDiff(c.today, v), status: v < c.today ? "Lewat tanggal" : "≤ 30 hari", ...(key === "certificateExpiry" ? { detail: str(d.certification) || "—" } : { detail: str(d.employmentStatus) || "—" }) });
    }
  }
  deadlineRows.sort((a, b) => Number(a.days) - Number(b.days));
  const expiredContracts = deadlineRows.filter((r) => r.type === "Akhir kontrak" && r.status === "Lewat tanggal").length;

  const deploymentRows: Row[] = await (async () => {
    const names = await masterNames(companyId, deployments.map((x) => str(data(x.data).employeeId)));
    return deployments.map((x) => { const d = data(x.data); return { number: x.number, employee: names.get(str(d.employeeId)) ?? "—", project: projectLabel(c, d.projectId), effectiveDate: str(d.effectiveDate) || null, status: x.status }; });
  })();

  const gapRows: Row[] = active.map((e) => {
    const d = data(e.data);
    const problems = [!str(d.projectId) ? "Proyek/site penempatan kosong" : "", !str(d.positionId) ? "Master jabatan kosong" : "", !str(d.joinedAt) ? "Tanggal bergabung kosong" : "", str(d.employmentStatus) === "PKWT" && !str(d.contractEnd) ? "PKWT tanpa akhir kontrak" : ""].filter(Boolean);
    return { employee: `${e.code} · ${e.name}`, project: projectLabel(c, d.projectId), problems: problems.join("; ") };
  }).filter((r) => r.problems);

  const fill = pct(covered, required);
  const cards: Card[] = [
    { key: "active", label: "Personel aktif", value: active.length, detail: `Per ${c.asOf}; referensi historis tidak dihitung` },
    { key: "fill", label: "Pemenuhan formasi", value: fill, format: "percent", detail: required ? `${covered} dari ${required} kebutuhan formasi terisi` : "Master formasi personel belum diisi", tone: fill === null ? undefined : fill >= 100 ? "good" : "bad" },
    { key: "shortage", label: "Kekurangan personel", value: required ? shortage : null, detail: "Total kekurangan pada formasi yang belum terpenuhi", tone: shortage ? "bad" : undefined },
    { key: "movement", label: "Masuk / keluar bulan ini", value: joiners + leavers, detail: `${joiners} masuk, ${leavers} keluar · turnover ${turnover === null ? "tidak dihitung" : `${idn(turnover)}%`}` },
    { key: "contracts", label: "Kontrak berakhir ≤ 30 hari", value: deadlineRows.filter((r) => r.type === "Akhir kontrak").length, detail: `${expiredContracts} kontrak lewat tanggal namun personel masih aktif`, tone: expiredContracts ? "bad" : undefined },
    { key: "certificates", label: "Sertifikat habis ≤ 30 hari", value: deadlineRows.filter((r) => r.type !== "Akhir kontrak").length, detail: "Termasuk yang sudah lewat masa berlaku" },
  ];
  const sections: Section[] = [
    { key: "formation", title: "Formasi kontrak vs penempatan", description: "Personel aktif dengan proyek (dan jabatan bila formasi merinci jabatan) yang sama.", columns: [
      { key: "project", label: "Site" }, { key: "position", label: "Jabatan" }, { key: "required", label: "Kebutuhan", format: "number" }, { key: "assigned", label: "Ditempatkan", format: "number" },
      { key: "gap", label: "Selisih", format: "number" }, { key: "fill", label: "Pemenuhan", format: "percent" }, { key: "plan", label: "Kode formasi" },
    ], ...limited(planRows), empty: "Belum ada master Formasi personel kontrak yang berlaku pada bulan ini." },
    { key: "sites", title: "Personel per site", columns: [
      { key: "project", label: "Site" }, { key: "active", label: "Aktif", format: "number" }, { key: "joiners", label: "Masuk bulan ini", format: "number" }, { key: "leavers", label: "Keluar bulan ini", format: "number" },
    ], ...limited(siteRows), empty: "Belum ada personel dalam cakupan." },
    ...(c.hrDetail ? [
      { key: "deadlines", title: "Kontrak & sertifikat berakhir (≤ 30 hari dan lewat tanggal)", columns: [
        { key: "employee", label: "Personel" }, { key: "project", label: "Site" }, { key: "type", label: "Jenis" }, { key: "detail", label: "Status / sertifikasi" },
        { key: "date", label: "Tanggal", format: "date" as const }, { key: "days", label: "Sisa hari", format: "number" as const }, { key: "status", label: "Status" },
      ], ...limited(deadlineRows), empty: "Tidak ada kontrak atau sertifikat yang berakhir dalam 30 hari." },
      { key: "gaps", title: "Kelengkapan data personel aktif", columns: [{ key: "employee", label: "Personel" }, { key: "project", label: "Site" }, { key: "problems", label: "Perlu dilengkapi" }], ...limited(gapRows), empty: "Data personel aktif lengkap." },
    ] : []),
    { key: "deployments", title: `Penempatan / mutasi personel (${c.month})`, columns: [
      { key: "number", label: "Nomor" }, { key: "employee", label: "Personel" }, { key: "project", label: "Site tujuan" }, { key: "effectiveDate", label: "Berlaku", format: "date" }, { key: "status", label: "Status" },
    ], ...limited(deploymentRows), empty: "Belum ada penempatan personel pada bulan ini." },
  ];
  const notes = [
    ...(missingExit ? [`${missingExit} karyawan nonaktif belum memiliki tanggal resign; turnover tidak dihitung agar tidak menyesatkan.`] : []),
    ...(c.hrDetail ? [] : ["Rincian kontrak, sertifikat dan kelengkapan data personel hanya untuk HR, Manager, Administrator dan Auditor."]),
  ];
  return { cards, sections, notes };
}
