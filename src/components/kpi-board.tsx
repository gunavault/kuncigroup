"use client";
import { Fragment, useEffect, useState } from "react";
import type { kpiBoard } from "@/lib/kpi-board";
import { HBarChart, TrendChart, divisionColor, neutralColor } from "./kpi-charts";

type Board = Awaited<ReturnType<typeof kpiBoard>>;
type Item = Board["items"][number];
type Division = Board["divisions"][number];
type Row = { label: string; value: string };
const num = (v: number, d = 2) => v.toLocaleString("id-ID", { maximumFractionDigits: d });
const fmt = (v: number | null, unit: string) => (v === null ? "Belum ada realisasi" : `${num(v)} ${unit}`);
const target = (i: Pick<Item, "polarity" | "targetMin" | "targetIdeal" | "unit">) =>
  i.polarity === "ZERO" ? "0 kasus" : i.targetMin === i.targetIdeal ? `${i.polarity === "HIGHER" ? "≥" : "≤"} ${num(i.targetIdeal)} ${i.unit}` : `${i.polarity === "HIGHER" ? "≥" : "≤"} ${num(i.targetMin)} · ideal ${i.polarity === "HIGHER" ? "≥" : "≤"} ${num(i.targetIdeal)} ${i.unit}`;
const tone = (score: number | null) => (score === null ? "neutral" : score >= 95 ? "green" : score >= 85 ? "blue" : score >= 75 ? "amber" : "red");
const statusTone: Record<string, string> = { EXCELLENT: "green", ON_TRACK: "blue", WATCHLIST: "amber", BELOW: "red" };
const polarityLabel = { HIGHER: "Higher is better", LOWER: "Lower is better", ZERO: "Zero tolerance" } as const;
const pct = (v: number | null) => (v === null ? "Belum ada data" : `${num(v)}%`);
const shortName: Record<string, string> = { CLEANING: "Cleaning", SECURITY: "Security", CATERING: "Catering", MANAGEMENT: "Manajemen" };
const post = async (action: string, company: string, data: unknown) => {
  const r = await fetch("/api/operations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, companyId: company, data }) });
  const b = await r.json();
  if (!r.ok) throw new Error(b.error ?? "Penyimpanan gagal.");
  return b;
};

function DivisionTile({ d }: { d: Division }) {
  return (
    <div className="kpi" key={d.division}>
      <span>{d.label}</span>
      <h2><span className={`badge ${tone(d.score)}`}>{d.score === null ? "Belum ada data" : `${num(d.score)}%`}</span></h2>
      <small>{d.status ? <><strong className={`kpi-status ${statusTone[d.status.status]}`}>{d.status.label}</strong> · {d.status.gapLabel}</> : "Isi realisasi bulanan"}</small>
      <small>{d.predicate ?? "—"} · cakupan bobot {num(d.coverage)}%{d.complete ? "" : " (belum lengkap)"}</small>
    </div>
  );
}
function ConsolidatedTile({ board }: { board: Board }) {
  const c = board.consolidated;
  if (!c) return null;
  return (
    <div className="kpi kpi-consolidated">
      <span>Skor konsolidasi perusahaan</span>
      <h2><span className={`badge ${tone(c.score)}`}>{c.score === null ? "Belum ada data" : `${num(c.score)}%`}</span></h2>
      <small>{c.status ? <><strong className={`kpi-status ${statusTone[c.status.status]}`}>{c.status.label}</strong> · {c.predicate}</> : "Belum ada divisi berdata"}</small>
      <small>{c.divisions} dari {c.total} divisi berdata · {c.kpis} KPI · target minimum {num(c.target)}%</small>
    </div>
  );
}

/**
 * KPI terpadu. mode "summary": company and division scores (home); "full": executive dashboard with charts,
 * division details and monthly input (Dashboards); "compact": the indicators of one module (mini dashboard).
 */
export function KpiBoard({ company, module, mode }: { company: string; module?: string; mode: "summary" | "full" | "compact" }) {
  const [board, setBoard] = useState<Board | null>(null), [error, setError] = useState(""), [month, setMonth] = useState(""), [reload, setReload] = useState(0);
  const [edit, setEdit] = useState<{ code: string; value: string; evidence: string; rows: Row[] } | null>(null), [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
  const [noteEdit, setNoteEdit] = useState<{ division: string; text: string } | null>(null), [showTrendTable, setShowTrendTable] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    setError("");
    const p = new URLSearchParams({ company, view: "kpi", ...(month ? { month } : {}), ...(module ? { module } : {}), ...(mode === "full" ? { trend: "1" } : {}) });
    fetch(`/api/operations?${p}`, { signal: c.signal, cache: "no-store" })
      // The shown month comes from the response; `month` is only set when the user picks one, so the
      // first load is not repeated with the same month (each KPI computation is a costly ledger read).
      .then(async (r) => { const b = await r.json(); if (!r.ok) throw new Error(b.error ?? "KPI gagal dimuat."); if (!c.signal.aborted) setBoard(b); })
      .catch((e) => !c.signal.aborted && setError(e instanceof Error ? e.message : "Koneksi gagal."));
    return () => c.abort();
  }, [company, module, month, reload, mode]);
  // Bring the input form into view once when an indicator is opened (not on every keystroke).
  const editing = edit?.code;
  useEffect(() => { if (editing) document.getElementById("kpi-edit-form")?.scrollIntoView({ block: "nearest" }); }, [editing]);
  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true); setError(""); setNotice("");
    try { await fn(); setNotice(done); setReload((n) => n + 1); return true; } catch (e) { setError(e instanceof Error ? e.message : "Penyimpanan gagal."); return false; } finally { setBusy(false); }
  }
  async function save(code: string, value: string | null, evidence: string, rows: Row[] = []) {
    const breakdown = rows.filter((r) => r.label.trim() || r.value.trim()).map((r) => ({ label: r.label.trim(), value: r.value.trim() }));
    if (await run(() => post("kpi", company, { month: board!.month, code, value, evidence, breakdown }), value === null ? `Realisasi ${code} dihapus.` : `Realisasi ${code} tersimpan beserta buktinya.`)) setEdit(null);
  }
  // Users without company-wide KPI access simply do not see the summary on the home page.
  if (error && !board && mode === "summary") return null;
  if (error && !board) return mode === "compact" ? <p className="note kpi-note">KPI: {error}</p> : <section className="panel" aria-label="KPI terpadu"><p className="alert" role="alert">{error}</p></section>;
  if (!board) return mode === "compact" ? null : <section className="panel" aria-label="KPI terpadu"><p className="empty" role="status">Menghitung KPI…</p></section>;
  const link = `/?${new URLSearchParams({ company, module: "dashboards" })}`;
  const profileName = board.profiles.find((p) => p.id === board.policy.profile)?.label ?? board.policy.profile;

  if (mode === "summary")
    return (
      <section className="panel" aria-label="KPI terpadu">
        <div className="panel-heading"><div><h2>KPI terpadu · {board.month}</h2><p>Skor konsolidasi dan per divisi dari indikator yang sudah memiliki realisasi · acuan {profileName}. <a href={link}>Kelola KPI</a></p></div></div>
        <div className="kpi-grid kpi-divisions">
          <ConsolidatedTile board={board} />
          {board.divisions.map((d) => <DivisionTile key={d.division} d={d} />)}
        </div>
      </section>
    );

  if (mode === "compact")
    return (
      <section className="kpi-compact" aria-label="KPI modul">
        <div className="module-mini-heading"><span>KPI terkait modul · {board.month}</span><small><a href={link}>Kelola KPI</a></small></div>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Kode</th><th>Indikator</th><th className="num">Realisasi</th><th>Target</th><th className="num">Skor (poin)</th></tr></thead>
            <tbody>
              {board.items.map((i) => (
                <tr key={i.code} title={i.basis}>
                  <td>{i.code}</td><td>{i.name}</td><td className="num">{fmt(i.value, i.unit)}{i.origin === "AUTO" ? " · otomatis" : ""}</td><td>{target(i)}</td>
                  <td className="num"><span className={`badge ${tone(i.score)}`}>{i.score === null ? "–" : `${num(i.score)}%`}</span>{i.points !== null && <span className="cell-sub">{num(i.points, 1)} poin</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );

  const editItem = edit ? board.items.find((i) => i.code === edit.code) : null;
  return (
    <section className="panel kpi-board" aria-label="KPI terpadu">
      <div className="panel-heading">
        <div><h2>KPI terpadu · Cleaning, Security, Catering & Manajemen</h2><p>{board.note} Batas skor maksimal {board.cap}%.</p></div>
        <div className="actions kpi-controls">
          <label className="kpi-month">Bulan evaluasi<input type="month" value={month || board.month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></label>
          {board.canSetPolicy && (
            <>
              <label className="kpi-month">Acuan target
                <select value={board.policy.profile} disabled={busy} onChange={(e) => void run(() => post("kpiPolicy", company, { profile: e.target.value }), "Acuan target KPI tersimpan.")}>
                  {board.profiles.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </label>
              <label className="kpi-month">Batas skor maksimal
                <select value={board.cap} disabled={busy} onChange={(e) => void run(() => post("kpiPolicy", company, { cap: Number(e.target.value) }), `Batas skor maksimal ${e.target.value}% tersimpan.`)}>
                  {[100, 105, 110, 115, 120].map((c) => <option key={c} value={c}>{c}%</option>)}
                </select>
              </label>
              <label className="kpi-month">Target skor divisi
                <select value={board.policy.divisionTarget} disabled={busy} onChange={(e) => void run(() => post("kpiPolicy", company, { divisionTarget: Number(e.target.value) }), `Target minimum skor divisi ${e.target.value}% tersimpan.`)}>
                  {[80, 85, 90, 95, 100].map((c) => <option key={c} value={c}>{c}%</option>)}
                </select>
              </label>
            </>
          )}
        </div>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}{notice && <p className="note" role="status">{notice}</p>}

      <div className="kpi-grid kpi-divisions">
        <ConsolidatedTile board={board} />
        {board.divisions.map((d) => <DivisionTile key={d.division} d={d} />)}
      </div>
      <div className="kpi-charts">
        <HBarChart title={`Skor akhir per divisi · ${board.month}`} max={board.cap} reference={board.policy.divisionTarget} referenceLabel={`Target ${board.policy.divisionTarget}%`}
          rows={board.divisions.map((d) => ({ key: d.division, label: d.label.replace(/^Divisi /, ""), value: d.score, color: divisionColor[d.division], detail: `Cakupan bobot ${num(d.coverage)}% · ${d.points} poin` }))} />
        <TrendChart title="Tren skor divisi 6 bulan terakhir" months={board.trend.map((t) => t.month)} min={0} max={board.cap} reference={board.policy.divisionTarget}
          series={board.divisions.map((d) => ({ key: d.division, label: shortName[d.division] ?? d.label, color: divisionColor[d.division], values: board.trend.map((t) => t.divisions[d.division] ?? null) }))} />
      </div>
      <div className="kpi-table-toggle"><button className="trace-link" aria-expanded={showTrendTable} onClick={() => setShowTrendTable(!showTrendTable)}>{showTrendTable ? "Sembunyikan" : "Tampilkan"} tabel tren</button></div>
      {showTrendTable && (
        <div className="table-scroll">
          <table aria-label="Tabel tren skor divisi">
            <thead><tr><th>Bulan</th>{board.divisions.map((d) => <th key={d.division} className="num">{d.label.replace(/^Divisi /, "")}</th>)}<th className="num">Konsolidasi</th></tr></thead>
            <tbody>{board.trend.map((t) => <tr key={t.month}><td>{t.month}</td>{board.divisions.map((d) => <td key={d.division} className="num">{pct(t.divisions[d.division] ?? null)}</td>)}<td className="num">{pct(t.consolidated)}</td></tr>)}</tbody>
          </table>
        </div>
      )}

      <h3 className="wp-site-title">Ringkasan unit bisnis / divisi</h3>
      <div className="table-scroll">
        <table className="kpi-division-table" aria-label="Ringkasan unit bisnis / divisi">
          <thead><tr><th>Unit bisnis / divisi</th><th className="num">Jml KPI</th><th className="num">Bobot</th><th className="num">Target min</th><th className="num">Skor aktual</th><th className="num">Poin</th><th>Status kinerja</th><th>Fokus pengendalian & catatan eksekutif</th></tr></thead>
          <tbody>
            {board.divisions.map((d) => (
              <tr key={d.division}>
                <td><i className="kpi-swatch" style={{ background: divisionColor[d.division] }} aria-hidden="true" /><a href={`#kpi-${d.division}`}>{d.label}</a></td>
                <td className="num">{d.kpis}</td><td className="num">{d.weight}%</td><td className="num">{num(d.target)}%</td>
                <td className="num"><strong>{pct(d.score)}</strong></td><td className="num">{num(d.points, 1)}</td>
                <td>{d.status ? <span className={`badge ${statusTone[d.status.status]}`}>{d.status.label}</span> : "–"}<span className="cell-sub">{d.status?.gapLabel ?? `Cakupan ${num(d.coverage)}%`}</span></td>
                <td>
                  {noteEdit?.division === d.division ? (
                    <form className="kpi-note-form" aria-label={`Catatan eksekutif ${d.label}`} onSubmit={(e) => { e.preventDefault(); void run(() => post("kpiNote", company, { month: board.month, division: d.division, text: noteEdit.text }), "Catatan eksekutif tersimpan.").then((ok) => ok && setNoteEdit(null)); }}>
                      <textarea required minLength={10} maxLength={600} value={noteEdit.text} onChange={(e) => setNoteEdit({ ...noteEdit, text: e.target.value })} />
                      <div><button className="button" disabled={busy}>Simpan</button>{d.note && <button type="button" className="button button-outline" disabled={busy} onClick={() => void run(() => post("kpiNote", company, { month: board.month, division: d.division, text: "" }), "Catatan eksekutif dihapus.").then((ok) => ok && setNoteEdit(null))}>Hapus</button>}<button type="button" className="button button-ghost" onClick={() => setNoteEdit(null)}>Batal</button></div>
                    </form>
                  ) : (
                    <>
                      {d.note ? <>{d.note.text}<span className="cell-sub">{d.note.name} · {d.note.at.slice(0, 10)}</span></> : <span className="cell-sub">Belum ada catatan bulan ini.</span>}
                      {board.canNote && <button className="trace-link" onClick={() => setNoteEdit({ division: d.division, text: d.note?.text ?? "" })}>{d.note ? "Ubah catatan" : "Tulis catatan"}</button>}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {board.revenue && (
        <div className="kpi-revenue">
          {board.revenue.total > 0
            ? <HBarChart title={`Kontribusi pendapatan per lini bisnis · ${board.revenue.from} s.d. ${board.revenue.to}`} max={100}
                rows={board.revenue.lines.map((l) => ({ key: l.division, label: l.label, value: l.share, color: divisionColor[l.division] ?? neutralColor, detail: `Rp${num(l.amount, 0)}` }))} />
            : <p className="note">Belum ada pendapatan terposting pada {board.revenue.from} s.d. {board.revenue.to}.</p>}
          {board.revenue.lines.some((l) => l.division === "BELUM_TERPISAH") && <p className="note">Sebagian pendapatan belum terpisah per divisi: petakan akun pendapatan ke COA standar 4-1xxx/4-2xxx/4-3xxx di Accounting → COA standar (dikonfirmasi Finance).</p>}
        </div>
      )}

      <nav className="kpi-jump" aria-label="Lompat ke divisi">{board.divisions.map((d) => <a key={d.division} href={`#kpi-${d.division}`}>{d.label}</a>)}</nav>
      {board.divisions.map((d) => {
        const own = board.items.filter((i) => i.division === d.division);
        return (
          <div key={d.division} id={`kpi-${d.division}`} className="kpi-division">
            <h3 className="wp-site-title"><i className="kpi-swatch" style={{ background: divisionColor[d.division] }} aria-hidden="true" />{d.label} · skor {pct(d.score)} · {num(d.points, 1)} poin</h3>
            <div className="kpi-grid kpi-headline">
              {own.filter((i) => i.headline).map((i) => (
                <div className="kpi" key={i.code}>
                  <span>{i.code} · {i.name}</span>
                  <h2>{i.value === null ? "–" : `${num(i.value)} ${i.unit}`}</h2>
                  <small>Target {target(i)} · {i.meetsMinimum === null ? "belum ada realisasi" : i.meetsMinimum ? "memenuhi target minimum" : "di bawah target minimum"}</small>
                </div>
              ))}
            </div>
            <HBarChart title={`Skor capaian per indikator · ${d.label}`} max={board.cap} reference={100} referenceLabel="Target tercapai (100%)"
              rows={own.map((i) => ({ key: i.code, label: `${i.code} ${i.name}`, value: i.score, color: divisionColor[d.division], detail: `Realisasi ${fmt(i.value, i.unit)} · target ${target(i)} · bobot ${i.weight}%` }))} />
            <div className="table-scroll">
              <table className="kpi-indicators">
                <thead><tr><th>Kode</th><th>Indikator & perspektif</th><th>Formula</th><th>Polaritas</th><th>Target</th><th className="num">Bobot</th><th className="num">Realisasi</th><th className="num">Skor</th><th className="num">Poin</th><th>Status</th><th>Dasar / bukti</th><th></th></tr></thead>
                <tbody>
                  {own.map((i) => (
                    <tr key={i.code}>
                      <td><strong>{i.code}</strong></td>
                      <td>{i.name}<span className="cell-sub">{i.perspective}{i.origin ? ` · ${i.origin === "AUTO" ? "dihitung otomatis dari data ERP" : "diisi manual"}` : ""}</span></td>
                      <td>{i.formula}<span className="cell-sub">Sumber: {i.source}</span></td>
                      <td>{polarityLabel[i.polarity]}</td>
                      <td>{target(i)}</td>
                      <td className="num">{i.weight}%</td>
                      <td className="num">{fmt(i.value, i.unit)}</td>
                      <td className="num"><span className={`badge ${tone(i.score)}`}>{i.score === null ? "–" : `${num(i.score)}%`}</span></td>
                      <td className="num">{i.points === null ? "–" : num(i.points, 1)}</td>
                      <td>{i.meetsMinimum === null ? "–" : i.meetsMinimum ? "Memenuhi target minimum" : "Di bawah target minimum"}</td>
                      <td>{i.basis}{i.details.map((x) => <span key={x.label} className="cell-sub">{x.label}: {x.value}</span>)}{i.breakdown.map((x) => <span key={x.label} className="cell-sub">{x.label}: {num(x.value)}</span>)}</td>
                      <td>{board.canEdit && i.manualAllowed && <button className="trace-link" onClick={() => setEdit({ code: i.code, value: i.origin === "MANUAL" && i.value !== null ? String(i.value) : "", evidence: "", rows: i.breakdown.map((x) => ({ label: x.label, value: String(x.value) })) })}>{i.origin === "MANUAL" ? "Ubah" : "Isi realisasi"}</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {editItem?.division === d.division && editForm()}
            {own.filter((i) => i.breakdown.length > 0).map((i) => (
              <HBarChart key={i.code} title={`Rincian ${i.code} · ${i.name}`} unit={i.unit === "%" ? "%" : ""} max={Math.max(i.unit === "%" ? 100 : 0, ...i.breakdown.map((x) => x.value)) || 1}
                rows={i.breakdown.map((x, n) => ({ key: `${n}`, label: x.label, value: x.value, color: divisionColor[d.division] }))} />
            ))}
          </div>
        );
      })}
    </section>
  );
  function editForm() {
    if (!edit || !editItem) return null;
    return (
        <form id="kpi-edit-form" className="form-grid kpi-edit" aria-label="Isi realisasi KPI" onSubmit={(e) => { e.preventDefault(); void save(edit.code, edit.value, edit.evidence, edit.rows); }}>
          <label>Realisasi {edit.code} ({editItem.unit})<input inputMode="decimal" required value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} /></label>
          <label className="full-width">Bukti / sumber data (dokumen, form inspeksi, survei, log)<textarea required minLength={10} maxLength={1000} value={edit.evidence} onChange={(e) => setEdit({ ...edit, evidence: e.target.value })} /></label>
          <fieldset className="full-width kpi-breakdown">
            <legend>Rincian (opsional, maks. 12 baris) — mis. skor per zona area, per sif, atau per minggu</legend>
            {edit.rows.map((r, n) => (
              <Fragment key={n}>
                <div className="kpi-breakdown-row">
                  <input aria-label={`Label rincian ${n + 1}`} maxLength={60} placeholder="Label (mis. Lobby & Koridor)" value={r.label} onChange={(e) => setEdit({ ...edit, rows: edit.rows.map((x, k) => (k === n ? { ...x, label: e.target.value } : x)) })} />
                  <input aria-label={`Nilai rincian ${n + 1}`} inputMode="decimal" placeholder="Nilai" value={r.value} onChange={(e) => setEdit({ ...edit, rows: edit.rows.map((x, k) => (k === n ? { ...x, value: e.target.value } : x)) })} />
                  <button type="button" className="button button-ghost" aria-label={`Hapus rincian ${n + 1}`} onClick={() => setEdit({ ...edit, rows: edit.rows.filter((_, k) => k !== n) })}>Hapus</button>
                </div>
              </Fragment>
            ))}
            {edit.rows.length < 12 && <button type="button" className="button button-outline" onClick={() => setEdit({ ...edit, rows: [...edit.rows, { label: "", value: "" }] })}>Tambah rincian</button>}
          </fieldset>
          <div className="panel-footer">
            <button type="button" className="button button-outline" onClick={() => setEdit(null)}>Batal</button>
            {editItem.origin === "MANUAL" && <button type="button" className="button button-outline" disabled={busy} onClick={() => void save(edit.code, null, "Dihapus oleh pengguna berwenang")}>Hapus realisasi</button>}
            <button className="button" disabled={busy}>Simpan</button>
          </div>
        </form>
    );
  }
}
