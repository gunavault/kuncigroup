"use client";
import { useEffect, useState } from "react";
import type { kpiBoard } from "@/lib/kpi-board";

type Board = Awaited<ReturnType<typeof kpiBoard>>;
type Item = Board["items"][number];
const fmt = (v: number | null, unit: string) => (v === null ? "Belum ada realisasi" : `${v.toLocaleString("id-ID", { maximumFractionDigits: 2 })} ${unit}`);
const target = (i: Pick<Item, "polarity" | "targetMin" | "targetIdeal" | "unit">) =>
  i.polarity === "ZERO" ? "0 kasus" : `${i.polarity === "HIGHER" ? "≥" : "≤"} ${i.targetMin.toLocaleString("id-ID")} · ideal ${i.polarity === "HIGHER" ? "≥" : "≤"} ${i.targetIdeal.toLocaleString("id-ID")} ${i.unit}`;
const tone = (score: number | null) => (score === null ? "neutral" : score >= 95 ? "green" : score >= 85 ? "blue" : score >= 75 ? "amber" : "red");
const polarityLabel = { HIGHER: "Higher is better", LOWER: "Lower is better", ZERO: "Zero tolerance" } as const;

/**
 * KPI terpadu. mode "summary": division scores (home); "full": all indicators with monthly input
 * (Dashboards); "compact": the indicators of one module (module mini dashboard).
 */
export function KpiBoard({ company, module, mode }: { company: string; module?: string; mode: "summary" | "full" | "compact" }) {
  const [board, setBoard] = useState<Board | null>(null), [error, setError] = useState(""), [month, setMonth] = useState(""), [reload, setReload] = useState(0);
  const [edit, setEdit] = useState<{ code: string; value: string; evidence: string } | null>(null), [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
  useEffect(() => {
    const c = new AbortController();
    setError("");
    const p = new URLSearchParams({ company, view: "kpi", ...(month ? { month } : {}), ...(module ? { module } : {}) });
    fetch(`/api/operations?${p}`, { signal: c.signal, cache: "no-store" })
      .then(async (r) => { const b = await r.json(); if (!r.ok) throw new Error(b.error ?? "KPI gagal dimuat."); if (!c.signal.aborted) { setBoard(b); if (!month) setMonth(b.month); } })
      .catch((e) => !c.signal.aborted && setError(e instanceof Error ? e.message : "Koneksi gagal."));
    return () => c.abort();
  }, [company, module, month, reload]);
  async function save(code: string, value: string | null, evidence: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const r = await fetch("/api/operations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "kpi", companyId: company, data: { month: board!.month, code, value, evidence } }) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error ?? "Penyimpanan gagal.");
      setEdit(null); setNotice(value === null ? `Realisasi ${code} dihapus.` : `Realisasi ${code} tersimpan beserta buktinya.`); setReload((n) => n + 1);
    } catch (e) { setError(e instanceof Error ? e.message : "Penyimpanan gagal."); } finally { setBusy(false); }
  }
  // Users without company-wide KPI access simply do not see the summary on the home page.
  if (error && !board && mode === "summary") return null;
  async function policy(cap: number) {
    setBusy(true); setError(""); setNotice("");
    try {
      const r = await fetch("/api/operations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "kpiPolicy", companyId: company, data: { cap } }) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error ?? "Kebijakan gagal disimpan.");
      setNotice(`Batas skor maksimal ${cap}% tersimpan.`); setReload((n) => n + 1);
    } catch (e) { setError(e instanceof Error ? e.message : "Kebijakan gagal disimpan."); } finally { setBusy(false); }
  }
  if (error && !board) return mode === "compact" ? <p className="note kpi-note">KPI: {error}</p> : <section className="panel" aria-label="KPI terpadu"><p className="alert" role="alert">{error}</p></section>;
  if (!board) return mode === "compact" ? null : <section className="panel" aria-label="KPI terpadu"><p className="empty" role="status">Menghitung KPI…</p></section>;
  const link = `/?${new URLSearchParams({ company, module: "dashboards" })}`;

  if (mode === "summary")
    return (
      <section className="panel" aria-label="KPI terpadu">
        <div className="panel-heading"><div><h2>KPI terpadu · {board.month}</h2><p>Skor per divisi dari indikator yang sudah memiliki realisasi. <a href={link}>Kelola KPI</a></p></div></div>
        <div className="kpi-grid kpi-divisions">
          {board.divisions.map((d) => (
            <div className="kpi" key={d.division}>
              <span>{d.label}</span>
              <h2><span className={`badge ${tone(d.score)}`}>{d.score === null ? "Belum ada data" : `${d.score.toLocaleString("id-ID")}%`}</span></h2>
              <small>{d.predicate ?? "Isi realisasi bulanan"} · cakupan bobot {d.coverage.toLocaleString("id-ID")}%</small>
            </div>
          ))}
        </div>
      </section>
    );

  if (mode === "compact")
    return (
      <section className="kpi-compact" aria-label="KPI modul">
        <div className="module-mini-heading"><span>KPI terkait modul · {board.month}</span><small><a href={link}>Kelola KPI</a></small></div>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Kode</th><th>Indikator</th><th className="num">Realisasi</th><th>Target</th><th className="num">Skor</th></tr></thead>
            <tbody>
              {board.items.map((i) => (
                <tr key={i.code} title={i.basis}>
                  <td>{i.code}</td><td>{i.name}</td><td className="num">{fmt(i.value, i.unit)}{i.origin === "AUTO" ? " · otomatis" : ""}</td><td>{target(i)}</td>
                  <td className="num"><span className={`badge ${tone(i.score)}`}>{i.score === null ? "–" : `${i.score.toLocaleString("id-ID")}%`}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );

  return (
    <section className="panel kpi-board" aria-label="KPI terpadu">
      <div className="panel-heading">
        <div><h2>KPI terpadu · Cleaning, Security, Catering & Manajemen</h2><p>{board.note} Batas skor maksimal {board.cap}%.</p></div>
        <div className="actions">
          <label className="kpi-month">Bulan evaluasi<input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></label>
          {board.canSetPolicy && (
            <label className="kpi-month">Batas skor maksimal
              <select value={board.cap} disabled={busy} onChange={(e) => void policy(Number(e.target.value))}>
                {[100, 105, 110, 115, 120].map((c) => <option key={c} value={c}>{c}%</option>)}
              </select>
            </label>
          )}
        </div>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}{notice && <p className="note" role="status">{notice}</p>}
      <div className="kpi-grid kpi-divisions">
        {board.divisions.map((d) => (
          <div className="kpi" key={d.division}>
            <span>{d.label}</span>
            <h2><span className={`badge ${tone(d.score)}`}>{d.score === null ? "Belum ada data" : `${d.score.toLocaleString("id-ID")}%`}</span></h2>
            <small>{d.predicate ?? "Isi realisasi bulanan"} · cakupan bobot {d.coverage.toLocaleString("id-ID")}%{d.complete ? "" : " (belum lengkap)"}</small>
          </div>
        ))}
      </div>
      {board.divisions.map((d) => (
        <div className="table-scroll" key={d.division}>
          <h3 className="wp-site-title">{d.label}</h3>
          <table>
            <thead><tr><th>Kode</th><th>Indikator & perspektif</th><th>Formula</th><th>Polaritas</th><th>Target</th><th className="num">Bobot</th><th className="num">Realisasi</th><th className="num">Skor</th><th>Status</th><th>Dasar / bukti</th><th></th></tr></thead>
            <tbody>
              {board.items.filter((i) => i.division === d.division).map((i) => (
                <tr key={i.code}>
                  <td><strong>{i.code}</strong></td>
                  <td>{i.name}<span className="cell-sub">{i.perspective}{i.origin ? ` · ${i.origin === "AUTO" ? "dihitung otomatis dari data ERP" : "diisi manual"}` : ""}</span></td>
                  <td>{i.formula}<span className="cell-sub">Sumber: {i.source}</span></td>
                  <td>{polarityLabel[i.polarity]}</td>
                  <td>{target(i)}</td>
                  <td className="num">{i.weight}%</td>
                  <td className="num">{fmt(i.value, i.unit)}</td>
                  <td className="num"><span className={`badge ${tone(i.score)}`}>{i.score === null ? "–" : `${i.score.toLocaleString("id-ID")}%`}</span></td>
                  <td>{i.meetsMinimum === null ? "–" : i.meetsMinimum ? "Memenuhi target minimum" : "Di bawah target minimum"}</td>
                  <td>{i.basis}{i.details.map((x) => <span key={x.label} className="cell-sub">{x.label}: {x.value}</span>)}</td>
                  <td>{board.canEdit && i.manualAllowed && <button className="trace-link" onClick={() => setEdit({ code: i.code, value: i.origin === "MANUAL" && i.value !== null ? String(i.value) : "", evidence: "" })}>{i.origin === "MANUAL" ? "Ubah" : "Isi realisasi"}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {edit && (
        <form className="form-grid" aria-label="Isi realisasi KPI" onSubmit={(e) => { e.preventDefault(); void save(edit.code, edit.value, edit.evidence); }}>
          <label>Realisasi {edit.code} ({board.items.find((i) => i.code === edit.code)?.unit})<input inputMode="decimal" required value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} /></label>
          <label className="full-width">Bukti / sumber data (dokumen, form inspeksi, survei, log)<textarea required minLength={10} maxLength={1000} value={edit.evidence} onChange={(e) => setEdit({ ...edit, evidence: e.target.value })} /></label>
          <div className="panel-footer">
            <button type="button" className="button button-outline" onClick={() => setEdit(null)}>Batal</button>
            {board.items.find((i) => i.code === edit.code)?.origin === "MANUAL" && <button type="button" className="button button-outline" disabled={busy} onClick={() => void save(edit.code, null, "Dihapus oleh pengguna berwenang")}>Hapus realisasi</button>}
            <button className="button" disabled={busy}>Simpan</button>
          </div>
        </form>
      )}
    </section>
  );
}
