"use client";
import { useEffect, useMemo, useState } from "react";
import type { coaStandardView } from "@/lib/coa-mapping";

type View = Awaited<ReturnType<typeof coaStandardView>>;
type Tab = "mapping" | "catalog" | "centers" | "guidance";
const statusTone: Record<string, string> = { AKTIF: "green", TERPETAKAN: "blue", BELUM_ADA: "amber", KELOMPOK: "neutral", TERKONFIRMASI: "green", USULAN: "blue", TANPA_PADANAN: "amber", AKUN_STANDAR: "green" };
const statusLabel: Record<string, string> = {
  AKTIF: "Aktif di COA", TERPETAKAN: "Terpetakan", BELUM_ADA: "Belum ada", KELOMPOK: "Kelompok (header)",
  TERKONFIRMASI: "Dikonfirmasi Finance", USULAN: "Usulan", TANPA_PADANAN: "Tanpa padanan", AKUN_STANDAR: "Akun standar",
};
const divisionName: Record<string, string> = { CLEANING: "Cleaning", SECURITY: "Security", CATERING: "Catering", SHARED: "Bersama", HEAD_OFFICE: "Kantor pusat" };
const rp = (n: number) => `Rp${n.toLocaleString("id-ID", { maximumFractionDigits: 0 })}`;
const post = async (action: string, company: string, data: unknown) => {
  const r = await fetch("/api/operations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, companyId: company, data }) });
  const b = await r.json();
  if (!r.ok) throw new Error(b.error ?? "Penyimpanan gagal.");
  return b.result;
};

/** Accounting → COA standar: map the company chart to the standard COA, activate missing accounts, cost centers. */
export function CoaStandardView({ company }: { company: string }) {
  const [view, setView] = useState<View | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false), [reload, setReload] = useState(0);
  const [tab, setTab] = useState<Tab>("mapping"), [usedOnly, setUsedOnly] = useState(true), [q, setQ] = useState(""), [edits, setEdits] = useState<Record<string, string>>({});
  const [catalogFilter, setCatalogFilter] = useState(""), [picked, setPicked] = useState<string[]>([]), [centers, setCenters] = useState<string[]>([]);
  useEffect(() => {
    const c = new AbortController();
    fetch(`/api/operations?${new URLSearchParams({ company, view: "coa-standard" })}`, { signal: c.signal, cache: "no-store" })
      .then(async (r) => { const b = await r.json(); if (!r.ok) throw new Error(b.error ?? "COA standar gagal dimuat."); setView(b); setError(""); })
      .catch((e) => !c.signal.aborted && setError(e instanceof Error ? e.message : "Koneksi gagal."));
    return () => c.abort();
  }, [company, reload]);
  const options = useMemo(() => {
    const by: Record<string, View["standard"]> = {};
    for (const s of view?.standard ?? []) (by[s.category] ??= []).push(s);
    return by;
  }, [view]);
  async function run(fn: () => Promise<unknown>, done: (r: never) => string) {
    setBusy(true); setError(""); setNotice("");
    try { const r = await fn(); setNotice(done(r as never)); setReload((n) => n + 1); return true; } catch (e) { setError(e instanceof Error ? e.message : "Penyimpanan gagal."); return false; } finally { setBusy(false); }
  }
  if (error && !view) return <section className="panel" aria-label="COA standar"><p className="alert" role="alert">{error}</p></section>;
  if (!view) return <section className="panel" aria-label="COA standar"><p className="empty" role="status">Memuat COA standar…</p></section>;
  const s = view.summary;
  const accounts = view.accounts.filter((a) => (!usedOnly || a.used > 0) && (!q.trim() || `${a.code} ${a.name} ${a.std ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())));
  const proposals = accounts.filter((a) => a.status === "USULAN" && a.std);
  const catalog = view.standard.filter((x) => !catalogFilter || x.status === catalogFilter);
  const activatable = view.standard.filter((x) => x.status === "BELUM_ADA" || x.status === "TERPETAKAN").map((x) => x.code);

  return (
    <section className="panel coa-standard" aria-label="COA standar">
      <div className="panel-heading">
        <div>
          <h2>COA standar terpadu · Cleaning, Security (BUJP) & Catering</h2>
          <p>{view.note} Klaster proyek perusahaan: {view.cluster.cluster ? `${view.cluster.cluster} (${view.cluster.projects} proyek)` : view.cluster.projects ? `campuran (${view.cluster.clusters.map((c) => `${c.cluster} ${c.projects}`).join(", ")})` : "belum ada proyek"}.{view.reviewed ? ` Pemetaan terakhir disimpan ${view.reviewed.name} (${view.reviewed.at.slice(0, 10)}).` : " Pemetaan belum pernah dikonfirmasi Finance."}</p>
        </div>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}{notice && <p className="note" role="status">{notice}</p>}
      <div className="kpi-grid coa-summary">
        <div className="kpi"><span>Akun standar (rinci)</span><h2>{s.standardDetail}</h2><small>{s.active} aktif · {s.mapped} terpetakan · {s.missing} belum ada</small></div>
        <div className="kpi"><span>Akun perusahaan dipakai</span><h2>{s.accountsUsed}</h2><small>{s.usedConfirmed} dikonfirmasi · {s.usedProposed} usulan · {s.usedWithout} tanpa padanan</small></div>
        <div className="kpi"><span>Perlu dipecah per divisi/jenis</span><h2>{s.usedGroupOnly}</h2><small>Akun dipakai yang hanya setara akun kelompok (header)</small></div>
        <div className="kpi"><span>Pendapatan {view.revenue.from.slice(0, 4)} per lini bisnis</span><h2>{view.revenue.lines.filter((l) => l.division !== "BELUM_TERPISAH").length ? `${view.revenue.lines.filter((l) => l.division !== "BELUM_TERPISAH").map((l) => `${l.label} ${l.share}%`).join(" · ")}` : "Belum terpisah"}</h2><small>Dari pemetaan yang dikonfirmasi Finance{view.revenue.lines.some((l) => l.division === "BELUM_TERPISAH") ? ` · belum terpisah ${rp(view.revenue.lines.find((l) => l.division === "BELUM_TERPISAH")!.amount)}` : ""}</small></div>
      </div>
      <div className="service-tabs" role="tablist" aria-label="Bagian COA standar">
        {([["mapping", "Pemetaan akun perusahaan"], ["catalog", "Katalog COA standar"], ["centers", "Profit & cost center"], ["guidance", "Panduan kritis"]] as [Tab, string][]).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`button ${tab === k ? "" : "button-outline"}`} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>

      {tab === "mapping" && (
        <div role="tabpanel" aria-label="Pemetaan akun perusahaan">
          <div className="three-way-filters">
            <label className="three-way-check"><input type="checkbox" checked={usedOnly} onChange={(e) => setUsedOnly(e.target.checked)} />Hanya akun yang dipakai perusahaan</label>
            <label className="three-way-search">Cari akun<input type="search" value={q} placeholder="Kode atau nama akun" onChange={(e) => setQ(e.target.value)} /></label>
          </div>
          <div className="table-scroll">
            <table aria-label="Pemetaan akun perusahaan ke COA standar">
              <thead><tr><th>Kode</th><th>Akun perusahaan</th><th>Kategori</th><th className="num">Baris jurnal</th><th>Padanan COA standar</th><th>Tingkat</th><th>Status</th><th>Alasan</th></tr></thead>
              <tbody>
                {accounts.map((a) => {
                  const value = edits[a.code] ?? a.std ?? "";
                  return (
                    <tr key={a.code}>
                      <td><strong>{a.code}</strong></td><td>{a.name}{!a.active && <span className="cell-sub">nonaktif</span>}</td><td>{a.category}</td><td className="num">{a.used.toLocaleString("id-ID")}</td>
                      <td>
                        {view.canMap && a.status !== "AKUN_STANDAR" ? (
                          <select aria-label={`Padanan standar ${a.code}`} value={value} onChange={(e) => setEdits({ ...edits, [a.code]: e.target.value })}>
                            <option value="">— tanpa padanan —</option>
                            {(options[a.category] ?? []).map((o) => <option key={o.code} value={o.code}>{o.code} {o.header ? "▸ " : ""}{o.name}</option>)}
                          </select>
                        ) : <>{a.std ?? "—"}<span className="cell-sub">{a.stdName}</span></>}
                      </td>
                      <td>{a.level === "KELOMPOK" ? "Kelompok — perlu dipecah" : a.level === "RINCI" ? "Rinci" : "–"}</td>
                      <td><span className={`badge ${statusTone[a.status]}`}>{statusLabel[a.status]}</span>{edits[a.code] !== undefined && edits[a.code] !== (a.std ?? "") && <span className="cell-sub">diubah, belum disimpan</span>}</td>
                      <td>{a.reason}</td>
                    </tr>
                  );
                })}
                {!accounts.length && <tr><td colSpan={8} className="empty">Tidak ada akun pada filter ini.</td></tr>}
              </tbody>
            </table>
          </div>
          {view.canMap && (
            <div className="panel-footer">
              <span>{Object.keys(edits).length} perubahan · {proposals.length} usulan tampil</span>
              <button className="button button-outline" disabled={busy || !proposals.length} onClick={() => void run(() => post("coaMapping", company, { mapping: { ...Object.fromEntries(proposals.map((a) => [a.code, a.std!])), ...edits } }), (r: { saved: number }) => `${r.saved} pemetaan dikonfirmasi.`).then((ok) => ok && setEdits({}))}>Konfirmasi usulan yang tampil</button>
              <button className="button" disabled={busy || !Object.keys(edits).length} onClick={() => void run(() => post("coaMapping", company, { mapping: edits }), (r: { saved: number }) => `${r.saved} pemetaan tersimpan.`).then((ok) => ok && setEdits({}))}>Simpan perubahan</button>
            </div>
          )}
        </div>
      )}

      {tab === "catalog" && (
        <div role="tabpanel" aria-label="Katalog COA standar">
          <div className="three-way-filters">
            <div className="three-way-chips" role="group" aria-label="Filter status akun standar">
              {[["", "Semua"], ["BELUM_ADA", "Belum ada"], ["TERPETAKAN", "Terpetakan"], ["AKTIF", "Aktif di COA"], ["KELOMPOK", "Kelompok"]].map(([k, label]) => (
                <button key={k} className={`chip ${catalogFilter === k ? "active" : ""}`} aria-pressed={catalogFilter === k} onClick={() => setCatalogFilter(k)}>{label} ({k ? view.standard.filter((x) => x.status === k).length : view.standard.length})</button>
              ))}
            </div>
          </div>
          <div className="coa-sections">{s.sections.map((x) => <span key={x.section} className="chip">{x.section}: {x.active} aktif · {x.mapped} terpetakan · {x.missing} belum ada dari {x.total}</span>)}</div>
          <div className="table-scroll">
            <table aria-label="Katalog COA standar">
              <thead><tr>{view.canActivate && <th><span className="sr-only">Pilih</span></th>}<th>Kode</th><th>Nama akun</th><th>Tipe</th><th>Saldo normal</th><th>Divisi</th><th>Status</th><th>Dipetakan dari</th><th>Keterangan & fungsi</th></tr></thead>
              <tbody>
                {catalog.map((x) => (
                  <tr key={x.code} className={x.header ? "coa-header-row" : undefined}>
                    {view.canActivate && <td>{activatable.includes(x.code) && <input type="checkbox" aria-label={`Pilih ${x.code}`} checked={picked.includes(x.code)} onChange={(e) => setPicked(e.target.checked ? [...picked, x.code] : picked.filter((c) => c !== x.code))} />}</td>}
                    <td><strong>{x.code}</strong></td><td>{x.name}</td><td>{x.type}</td><td>{x.normal === "DEBIT" ? "Debit" : "Kredit"}{x.contra ? " (kontra)" : ""}</td><td>{divisionName[x.division]}</td>
                    <td><span className={`badge ${statusTone[x.status]}`}>{statusLabel[x.status]}</span></td>
                    <td>{x.mappedFrom.length ? x.mappedFrom.map((m) => <span key={m.code} className="cell-sub">{m.code} {m.name}{m.level === "KELOMPOK" ? " (kelompok)" : ""}</span>) : "–"}</td>
                    <td>{x.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {view.canActivate ? (
            <div className="panel-footer">
              <span>{picked.length} akun dipilih. COA dipakai bersama seluruh perusahaan; akun lama tidak diubah dan tidak ada jurnal yang dibentuk.</span>
              <button className="button" disabled={busy || !picked.length} onClick={() => { if (confirm(`Aktifkan ${picked.length} akun standar ke COA global?`)) void run(() => post("coaActivate", company, { codes: picked }), (r: { created: string[] }) => `${r.created.length} akun standar diaktifkan.`).then((ok) => ok && setPicked([])); }}>Aktifkan akun terpilih</button>
            </div>
          ) : <p className="note">Aktivasi akun standar ke COA global dilakukan Administrator. Finance memetakan akun perusahaan di tab pemetaan.</p>}
        </div>
      )}

      {tab === "centers" && (
        <div role="tabpanel" aria-label="Profit & cost center" className="coa-centers">
          <div>
            <h3 className="wp-site-title">Profit center perusahaan (cabang & proyek)</h3>
            <p className="note">Profit center ERP adalah cabang dan proyek/kontrak yang sudah ada. Daftar PC/PRJ pada dokumen adalah contoh dan tidak diimpor.</p>
            <div className="table-scroll"><table aria-label="Cabang"><thead><tr><th>Kode cabang</th><th>Nama</th></tr></thead><tbody>{view.profitCenters.branches.map((b) => <tr key={b.code}><td>{b.code}</td><td>{b.name}</td></tr>)}{!view.profitCenters.branches.length && <tr><td colSpan={2} className="empty">Belum ada cabang.</td></tr>}</tbody></table></div>
            <div className="table-scroll"><table aria-label="Proyek per klaster"><thead><tr><th>Kode proyek</th><th>Nama</th><th>Klaster (divisi)</th></tr></thead><tbody>{view.profitCenters.projects.map((p) => <tr key={p.code}><td>{p.code}</td><td>{p.name}{!p.active && <span className="cell-sub">nonaktif</span>}</td><td>{p.cluster}</td></tr>)}{!view.profitCenters.projects.length && <tr><td colSpan={3} className="empty">Belum ada proyek.</td></tr>}</tbody></table></div>
            <details><summary>Contoh profit center pada dokumen</summary><ul>{view.profitCenters.reference.map((p) => <li key={p.code}><strong>{p.code}</strong> {p.name} — {p.unit}; {p.scope}</li>)}</ul></details>
          </div>
          <div>
            <h3 className="wp-site-title">Cost center (departemen)</h3>
            <div className="table-scroll"><table aria-label="Cost center perusahaan"><thead><tr><th>Kode</th><th>Departemen</th><th>Divisi induk</th></tr></thead><tbody>{view.costCenters.existing.map((c) => <tr key={c.code}><td>{c.code}</td><td>{c.name}{!c.active && <span className="cell-sub">nonaktif</span>}</td><td>{divisionName[c.division] ?? c.division}</td></tr>)}{!view.costCenters.existing.length && <tr><td colSpan={3} className="empty">Belum ada departemen.</td></tr>}</tbody></table></div>
            <h4>Templat cost center dari dokumen</h4>
            <div className="table-scroll">
              <table aria-label="Templat cost center">
                <thead><tr>{view.canCostCenter && <th><span className="sr-only">Pilih</span></th>}<th>Kode</th><th>Nama</th><th>Divisi</th><th>Tanggung jawab biaya</th><th>Status</th></tr></thead>
                <tbody>{view.costCenters.template.map((c) => (
                  <tr key={c.code}>
                    {view.canCostCenter && <td>{!c.exists && <input type="checkbox" aria-label={`Pilih ${c.code}`} checked={centers.includes(c.code)} onChange={(e) => setCenters(e.target.checked ? [...centers, c.code] : centers.filter((x) => x !== c.code))} />}</td>}
                    <td><strong>{c.code}</strong></td><td>{c.name}</td><td>{divisionName[c.division]}</td><td>{c.responsibility}</td><td><span className={`badge ${c.exists ? "green" : "neutral"}`}>{c.exists ? "Sudah ada" : "Belum dibuat"}</span></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {view.canCostCenter && (
              <div className="panel-footer">
                <span>{centers.length} dipilih</span>
                <button className="button" disabled={busy || !centers.length} onClick={() => void run(() => post("costCenterTemplate", company, { codes: centers }), (r: { created: string[] }) => `${r.created.length} cost center dibuat sebagai master departemen.`).then((ok) => ok && setCenters([]))}>Buat cost center terpilih</button>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "guidance" && (
        <div role="tabpanel" aria-label="Panduan kritis" className="coa-guidance">
          {view.guidance.map((g) => <article key={g.title}><h3>{g.title}</h3><p>{g.text}</p></article>)}
          <h3 className="wp-site-title">Pendapatan per lini bisnis ({view.revenue.from} s.d. {view.revenue.to})</h3>
          <div className="table-scroll">
            <table aria-label="Pendapatan per lini bisnis">
              <thead><tr><th>Lini bisnis</th><th className="num">Pendapatan</th><th className="num">Porsi</th></tr></thead>
              <tbody>{view.revenue.lines.map((l) => <tr key={l.division}><td>{l.label}</td><td className="num">{rp(l.amount)}</td><td className="num">{l.share === null ? "–" : `${l.share}%`}</td></tr>)}{!view.revenue.lines.length && <tr><td colSpan={3} className="empty">Belum ada pendapatan terposting.</td></tr>}</tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
