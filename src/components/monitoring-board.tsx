"use client";
import { useEffect, useState } from "react";
import { Download, Loader2, RefreshCw, Plus, Database, ArrowRight } from "lucide-react";
import { Button } from "./ui/button";
import type { MonitoringView, Section, Card, Column } from "@/lib/monitoring";

type Action = { label: string; module?: string; view?: string; master?: string };
/** Shortcuts from each recap to the documents and masters that feed it. */
const actions: Record<string, Action[]> = {
  stock: [{ label: "Pengeluaran / mutasi stok", module: "inventory" }, { label: "Permintaan material", module: "purchase" }, { label: "Batas stok per lokasi", master: "STOCK_LIMIT" }, { label: "Data barang & chemical", master: "PRODUCT" }],
  equipment: [{ label: "Catat maintenance", module: "maintenance" }, { label: "Laporkan kerusakan alat", module: "issues" }, { label: "Register aset", master: "ASSET" }],
  attendance: [{ label: "Jadwal sif & plotting area", view: "shifts" }, { label: "Absensi GPS", view: "attendances" }, { label: "Area kerja / zona", master: "AREA" }],
  personnel: [{ label: "Penempatan personel", view: "deployments" }, { label: "Formasi personel kontrak", master: "MANPOWER_PLAN" }, { label: "Data karyawan", view: "employees" }],
  cleanliness: [{ label: "Buat inspeksi area", module: "quality" }, { label: "Area kerja / zona", master: "AREA" }, { label: "Checklist inspeksi", master: "CHECKLIST" }],
  reports: [{ label: "Kirim laporan operasional", module: "site-reports" }, { label: "Register laporan", view: "site-reports" }, { label: "Jenis laporan wajib", master: "REPORT_TYPE" }],
  jobs: [{ label: "Buat job order", module: "jobs" }, { label: "Register job order", view: "jobs" }, { label: "Invoice penjualan", view: "sales" }, { label: "Data klien", master: "PARTNER" }],
  issues: [{ label: "Laporkan issue / keluhan", module: "issues" }, { label: "Register issue", view: "issues" }, { label: "Kategori issue & SLA", master: "ISSUE_CATEGORY" }],
};
const nf = (n: number, digits = 3) => n.toLocaleString("id-ID", { maximumFractionDigits: digits });
function minutes(n: number) {
  if (n < 60) return `${nf(n, 1)} menit`;
  const days = Math.floor(n / 1440), hours = Math.floor((n % 1440) / 60), mins = Math.round(n % 60);
  return [days ? `${days} hari` : "", hours ? `${hours} jam` : "", !days && mins ? `${mins} menit` : ""].filter(Boolean).join(" ");
}
function format(value: string | number | null, kind: Column["format"]) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") {
    if (kind === "money") return value.toLocaleString("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 2 });
    if (kind === "percent") return `${nf(value, 2)}%`;
    if (kind === "minutes") return minutes(value);
    return nf(value);
  }
  if (kind === "date" && /^\d{4}-\d{2}-\d{2}/.test(value)) return new Date(`${value.slice(0, 10)}T00:00:00Z`).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
  if (kind === "datetime" && !Number.isNaN(Date.parse(value))) return `${new Date(value).toLocaleString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })} WIB`;
  return value;
}
const csvCell = (v: string | number | null) => (v === null || v === undefined ? "" : typeof v === "number" ? String(v) : `"${v.replaceAll('"', '""')}"`);
function downloadCsv(section: Section, view: MonitoringView) {
  const lines = [section.columns.map((c) => csvCell(c.label)).join(","), ...section.rows.map((r) => section.columns.map((c) => csvCell(r[c.key] ?? null)).join(","))];
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `monitoring-${view.tab}-${section.key}-${view.month}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function CardTile({ card }: { card: Card }) {
  return (
    <article className={`module-mini-card monitoring-card ${card.format === "money" ? "money-card" : ""} ${card.tone ?? ""}`} title={card.detail}>
      <span>{card.label}</span>
      <strong>{card.value === null ? "—" : format(card.value, card.format ?? "number")}</strong>
      <small>{card.detail}</small>
    </article>
  );
}

/** Operational monitoring: seven recaps with drill-down shortcuts to the feeding documents and masters. */
export function MonitoringBoard({ company, branch, canTemplate, onCreate, onNavigate, onMasters }: {
  company: string; branch: string; canTemplate: boolean;
  onCreate: (module: string) => void; onNavigate: (view: string) => void; onMasters: (kind: string) => void;
}) {
  const [tab, setTab] = useState(() => { try { return localStorage.getItem("kunci-monitoring-tab") ?? "stock"; } catch { return "stock"; } });
  const [month, setMonth] = useState(""), [date, setDate] = useState(""), [reload, setReload] = useState(0);
  const [view, setView] = useState<MonitoringView | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    setError("");
    const p = new URLSearchParams({ view: "monitoring", company, tab, ...(month ? { month } : {}), ...(date ? { date } : {}), ...(branch ? { branch } : {}) });
    fetch(`/api/operations?${p}`, { cache: "no-store", signal: c.signal })
      .then(async (r) => { const b = await r.json(); if (!r.ok) throw new Error(b.error ?? "Rekap monitoring belum tersedia."); return b as MonitoringView; })
      .then((b) => { setView(b); if (b.tab !== tab) setTab(b.tab); })
      .catch((e) => { if (!c.signal.aborted) setError(e instanceof Error ? e.message : "Rekap monitoring belum tersedia."); });
    return () => c.abort();
  }, [company, branch, tab, month, date, reload]);
  const choose = (key: string) => { setTab(key); try { localStorage.setItem("kunci-monitoring-tab", key); } catch {} };
  async function applyTemplate() {
    if (!confirm("Pasang template master monitoring (checklist inspeksi, kategori issue & SLA, jenis laporan)? Master yang sudah ada tidak diubah; jenis laporan dibuat nonaktif.")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const r = await fetch("/api/operations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "monitoringTemplate", companyId: company, data: {} }) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error ?? "Template gagal dipasang.");
      setNotice(`Template dipasang: ${b.result.created.length} master baru${b.result.skipped.length ? `, ${b.result.skipped.length} sudah ada (tidak diubah)` : ""}. Tinjau dan sesuaikan sebelum dipakai.`);
      setReload((n) => n + 1);
    } catch (e) { setError(e instanceof Error ? e.message : "Template gagal dipasang."); } finally { setBusy(false); }
  }
  const go = (a: Action) => (a.module ? onCreate(a.module) : a.master ? onMasters(a.master) : onNavigate(a.view!));
  return (
    <section className="panel monitoring-board" aria-labelledby="monitoring-title">
      <div className="panel-heading">
        <div>
          <h2 id="monitoring-title">Monitoring operasional</h2>
          <p>{view ? `${view.scope} · diperbarui ${new Date(view.generatedAt).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" })} WIB` : "Rekap master, transaksi dan data sumber per area pemantauan."}</p>
        </div>
        <div className="monitoring-controls">
          <label>Bulan<input type="month" value={month || view?.month || ""} onChange={(e) => { setMonth(e.target.value); setDate(""); }} /></label>
          {tab === "attendance" && <label>Tanggal plotting<input type="date" value={date || view?.date || ""} min={view ? `${view.month}-01` : undefined} onChange={(e) => setDate(e.target.value)} /></label>}
          <Button variant="outline" onClick={() => setReload((n) => n + 1)} aria-label="Muat ulang rekap"><RefreshCw size={15} /></Button>
        </div>
      </div>
      <div className="monitoring-tabs" role="tablist" aria-label="Area monitoring">
        {(view?.tabs ?? []).map((t) => (
          <button key={t.key} role="tab" aria-selected={t.key === tab} className={`chip ${t.key === tab ? "active" : ""}`} onClick={() => choose(t.key)}>{t.label}</button>
        ))}
      </div>
      <div className="report-toolbar monitoring-actions">
        {(actions[tab] ?? []).map((a) => (
          <Button key={a.label} variant="outline" onClick={() => go(a)}>{a.module ? <Plus size={14} /> : a.master ? <Database size={14} /> : <ArrowRight size={14} />} {a.label}</Button>
        ))}
        {canTemplate && <Button variant="outline" disabled={busy} onClick={() => void applyTemplate()}>{busy ? <Loader2 size={14} className="spin" /> : <Database size={14} />} Template master monitoring</Button>}
      </div>
      {error && <div className="alert error" role="alert">{error}</div>}
      {notice && <div className="alert success" role="status">{notice}</div>}
      {!view && !error ? (
        <div className="empty"><Loader2 className="spin" size={16} /> Memuat rekap…</div>
      ) : view && (
        <div role="tabpanel" aria-label={view.tabs.find((t) => t.key === view.tab)?.label}>
          <div className="module-mini-grid monitoring-cards">{view.cards.map((c) => <CardTile key={c.key} card={c} />)}</div>
          {view.notes.length > 0 && <div className="note monitoring-notes">{view.notes.map((n) => <p key={n}>{n}</p>)}</div>}
          {view.sections.map((s) => (
            <section className="monitoring-section" key={s.key} aria-labelledby={`mon-${s.key}`}>
              <div className="monitoring-section-head">
                <div>
                  <h3 id={`mon-${s.key}`}>{s.title}</h3>
                  {s.description && <p>{s.description}</p>}
                </div>
                {s.rows.length > 0 && <button type="button" className="text-link" onClick={() => downloadCsv(s, view)}><Download size={13} /> CSV</button>}
              </div>
              {s.rows.length ? (
                <div className="table-scroll">
                  <table>
                    <thead><tr>{s.columns.map((c) => <th key={c.key} className={["number", "money", "percent", "minutes"].includes(c.format ?? "") ? "num" : undefined}>{c.label}</th>)}</tr></thead>
                    <tbody>{s.rows.map((r, i) => (
                      <tr key={i}>{s.columns.map((c) => <td key={c.key} className={["number", "money", "percent", "minutes"].includes(c.format ?? "") ? "num" : undefined}>{format(r[c.key] ?? null, c.format)}</td>)}</tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : <div className="empty">{s.empty}</div>}
              {s.total && <small className="muted">Menampilkan {s.rows.length} dari {s.total.toLocaleString("id-ID")} baris; unduh CSV untuk baris yang ditampilkan atau persempit dengan filter cabang/bulan.</small>}
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
