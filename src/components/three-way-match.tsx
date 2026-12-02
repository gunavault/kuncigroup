"use client";
import { Fragment, useEffect, useState } from "react";
import type { threeWayView } from "@/lib/three-way-match";

type View = Awaited<ReturnType<typeof threeWayView>>;
type Order = View["orders"][number];
const tone: Record<string, string> = {
  COCOK: "green", MENUNGGU_PENERIMAAN: "neutral", MENUNGGU_TAGIHAN: "blue", PENGECUALIAN: "red", PENGECUALIAN_DISETUJUI: "amber", PO_BELUM_DISETUJUI: "neutral",
};
const lineTone: Record<string, string> = { COCOK: "green", MENUNGGU_PENERIMAAN: "neutral", MENUNGGU_TAGIHAN: "blue", PENGECUALIAN: "red" };
const lineLabel: Record<string, string> = { COCOK: "Cocok", MENUNGGU_PENERIMAAN: "Menunggu penerimaan", MENUNGGU_TAGIHAN: "Menunggu tagihan", PENGECUALIAN: "Pengecualian" };
const typeLabel: Record<string, string> = { RECEIPT: "Penerimaan", BILL: "Tagihan" };
const qty = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 3 });
const rp = (v: number | string | null) => (v === null ? "–" : `Rp${Number(v).toLocaleString("id-ID", { maximumFractionDigits: 2 })}`);

/** Purchase module: PO ↔ goods receipt ↔ vendor bill register with exceptions and Finance tolerances. */
export function ThreeWayMatchPanel({ company, onOpenRecord }: { company: string; onOpenRecord?: (id: string) => void }) {
  const [view, setView] = useState<View | null>(null), [error, setError] = useState(""), [status, setStatus] = useState(""), [q, setQ] = useState(""), [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null), [reload, setReload] = useState(0), [policy, setPolicy] = useState<{ qty: string; price: string; require: boolean } | null>(null), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    const t = setTimeout(() => {
      const p = new URLSearchParams({ company, view: "three-way", page: String(page), ...(status ? { status } : {}), ...(q.trim() ? { q: q.trim() } : {}) });
      fetch(`/api/operations?${p}`, { signal: c.signal, cache: "no-store" })
        .then(async (r) => { const b = await r.json(); if (!r.ok) throw new Error(b.error ?? "Pencocokan 3 arah gagal dimuat."); setView(b); setError(""); })
        .catch((e) => !c.signal.aborted && setError(e instanceof Error ? e.message : "Koneksi gagal."));
    }, q ? 250 : 0);
    return () => { c.abort(); clearTimeout(t); };
  }, [company, status, q, page, reload]);
  async function savePolicy() {
    if (!policy) return;
    setBusy(true); setNotice(""); setError("");
    try {
      const r = await fetch("/api/operations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "threeWayPolicy", companyId: company, data: { qtyTolerancePercent: policy.qty, priceTolerancePercent: policy.price, requireOrderForStock: policy.require } }) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error ?? "Kebijakan gagal disimpan.");
      setNotice("Kebijakan pencocokan 3 arah tersimpan."); setPolicy(null); setReload((n) => n + 1);
    } catch (e) { setError(e instanceof Error ? e.message : "Kebijakan gagal disimpan."); } finally { setBusy(false); }
  }
  if (error && !view) return <section className="panel" aria-label="Pencocokan 3 arah"><p className="alert" role="alert">{error}</p></section>;
  if (!view) return <section className="panel" aria-label="Pencocokan 3 arah"><p className="empty" role="status">Memuat pencocokan 3 arah…</p></section>;
  const pages = Math.max(1, Math.ceil(view.total / 25));
  return (
    <section className="panel three-way" aria-label="Pencocokan 3 arah">
      <div className="panel-heading">
        <div>
          <h2>Pencocokan 3 arah · PO ↔ penerimaan ↔ tagihan</h2>
          <p>{view.note} Toleransi kuantitas {view.policy.qtyTolerancePercent}% · harga {view.policy.priceTolerancePercent}%{view.policy.requireOrderForStock ? " · tagihan persediaan wajib ber-PO" : ""}.</p>
        </div>
        {view.canPolicy && !policy && <div className="actions"><button className="button button-outline" onClick={() => setPolicy({ qty: String(view.policy.qtyTolerancePercent), price: String(view.policy.priceTolerancePercent), require: view.policy.requireOrderForStock })}>Atur toleransi</button></div>}
      </div>
      {error && <p className="alert" role="alert">{error}</p>}{notice && <p className="note" role="status">{notice}</p>}
      {policy && (
        <form className="form-grid" aria-label="Kebijakan pencocokan 3 arah" onSubmit={(e) => { e.preventDefault(); void savePolicy(); }}>
          <label>Toleransi kuantitas (%)<input type="number" min={0} max={20} step="0.01" required value={policy.qty} onChange={(e) => setPolicy({ ...policy, qty: e.target.value })} /></label>
          <label>Toleransi harga (%)<input type="number" min={0} max={20} step="0.01" required value={policy.price} onChange={(e) => setPolicy({ ...policy, price: e.target.value })} /></label>
          <label className="three-way-check"><input type="checkbox" checked={policy.require} onChange={(e) => setPolicy({ ...policy, require: e.target.checked })} />Tagihan barang persediaan wajib menautkan PO</label>
          <div className="panel-footer"><button type="button" className="button button-outline" onClick={() => setPolicy(null)}>Batal</button><button className="button" disabled={busy}>Simpan kebijakan</button></div>
        </form>
      )}
      <div className="three-way-filters">
        <div className="three-way-chips" role="group" aria-label="Filter status pencocokan">
          <button className={`chip ${!status ? "active" : ""}`} aria-pressed={!status} onClick={() => { setStatus(""); setPage(0); }}>Semua ({Object.values(view.summary).reduce((s, n) => s + Number(n), 0)})</button>
          {Object.entries(view.statusLabel).map(([k, label]) => (
            <button key={k} className={`chip ${status === k ? "active" : ""}`} aria-pressed={status === k} onClick={() => { setStatus(status === k ? "" : k); setPage(0); }}>{label} ({view.summary[k] ?? 0})</button>
          ))}
        </div>
        <label className="three-way-search">Cari PO / pemasok<input type="search" value={q} placeholder="Nomor PO, judul atau pemasok" onChange={(e) => { setQ(e.target.value); setPage(0); }} /></label>
      </div>
      <div className="table-scroll">
        <table>
          <thead><tr><th>No. PO</th><th>Tanggal</th><th>Pemasok</th><th>Sumber</th><th className="num">Nilai PO</th><th>Status</th><th>Dokumen terkait</th><th /></tr></thead>
          <tbody>
            {view.orders.length === 0 && <tr><td colSpan={8} className="empty">Tidak ada PO pada filter ini.</td></tr>}
            {view.orders.map((o: Order) => (
              <Fragment key={o.id}>
                <tr>
                  <td><strong>{o.number}</strong><span className="cell-sub">{o.title}</span></td>
                  <td>{o.date}</td><td>{o.supplier}</td><td>{o.source === "ODOO" ? "Odoo (impor)" : "ERP"}</td><td className="num">{rp(o.amount)}</td>
                  <td><span className={`badge ${tone[o.status] ?? "neutral"}`}>{o.statusLabel}</span></td>
                  <td>{o.documents.length ? o.documents.map((d) => <span key={d.id} className="cell-sub">{typeLabel[d.type] ?? d.type} {onOpenRecord ? <button className="trace-link" onClick={() => onOpenRecord(d.id)}>{d.number}</button> : d.number} · {d.status}</span>) : "–"}</td>
                  <td><button className="trace-link" aria-expanded={open === o.id} onClick={() => setOpen(open === o.id ? null : o.id)}>{open === o.id ? "Tutup" : "Rincian"}</button></td>
                </tr>
                {open === o.id && (
                  <tr className="three-way-detail">
                    <td colSpan={8}>
                      <table aria-label={`Rincian pencocokan ${o.number}`}>
                        <thead><tr><th>Barang / jasa</th><th className="num">Dipesan</th><th className="num">Diterima</th><th className="num">Ditagih</th><th className="num">Harga PO</th><th className="num">Harga tagihan</th><th>Status</th></tr></thead>
                        <tbody>
                          {o.lines.map((l) => (
                            <tr key={l.key}>
                              <td>{l.description}</td><td className="num">{qty(l.ordered)}</td>
                              <td className="num">{qty(l.received)}{l.receivedFromOdoo ? <span className="cell-sub">Odoo {qty(l.receivedFromOdoo)}</span> : null}</td>
                              <td className="num">{qty(l.billed)}{l.billedFromOdoo ? <span className="cell-sub">Odoo {qty(l.billedFromOdoo)}</span> : null}</td>
                              <td className="num">{rp(l.orderPrice)}</td><td className="num">{rp(l.billPrice)}</td>
                              <td><span className={`badge ${lineTone[l.status]}`}>{lineLabel[l.status]}</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {o.exceptions.length > 0 && <ul className="three-way-exceptions">{o.exceptions.map((e) => <li key={`${e.code}${e.key}`}>{e.message}</li>)}</ul>}
                      {o.overrides.map((x, i) => <p key={i} className="note">Pengecualian disetujui {x.name} ({x.at.slice(0, 10)}): {x.reason}</p>)}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="panel-footer">
          <button className="button button-outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Sebelumnya</button>
          <span>Halaman {page + 1} dari {pages} · {view.total} PO</span>
          <button className="button button-outline" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Berikutnya</button>
        </div>
      )}
    </section>
  );
}
