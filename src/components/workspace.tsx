"use client";
import { useEffect, useState } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  LayoutDashboard,
  BookOpen,
  ArrowUpRight,
  ArrowDownLeft,
  Plus,
  FileText,
  Wallet,
  Building2,
  ChevronDown,
  Check,
  ArrowRight,
  Download,
  Search,
  SlidersHorizontal,
  LockKeyhole,
  Paperclip,
  Trash2,
  RotateCcw,
  CheckCircle2,
  Loader2,
  LogOut,
  Menu,
  Layers3,
  Scale,
  ChartNoAxesCombined,
  ClipboardList,
  X,
  Landmark,
  ListTree,
} from "lucide-react";
import { Button } from "./ui/button";
import { rupiah, amount, cents } from "@/lib/money";
import { JournalForm } from "./journal-form";
import { ModuleMiniDashboard } from "./module-mini-dashboard";
import { ManagementReportView } from "./management-report-view";
import { FinancialTrace, type TraceSelection } from "./financial-trace";
import { FinancialRatios } from "./financial-ratios";
import { BankReconciliationView } from "./bank-reconciliation-view";
import { ServiceReportView } from "./service-report-view";
import { CoaStandardView } from "./coa-standard-view";
import type { snapshot } from "@/lib/accounting";
type Data = Awaited<ReturnType<typeof snapshot>>;
type Wire<T> = T extends Date
  ? string
  : T extends { toFixed: (...args: never[]) => unknown }
    ? string
    : T extends Array<infer U>
      ? Wire<U>[]
      : T extends object
        ? { [K in keyof T]: Wire<T[K]> }
        : T;
export type State = Wire<Data> & { actor?: { id: string; role: string } };
const nav = [
  ["Dashboard", LayoutDashboard],
  ["Master data & saldo awal", Layers3],
  ["Jurnal umum", BookOpen],
  ["Buku besar", FileText],
  ["Neraca saldo", Scale],
  ["Penyesuaian", SlidersHorizontal],
  ["Laporan keuangan", ChartNoAxesCombined],
  ["Tutup buku", LockKeyhole],
  ["Laporan manajemen", ClipboardList],
  ["Rekonsiliasi bank", Landmark],
  ["Siklus jasa & CaLK", ClipboardList],
  ["COA standar & cost center", ListTree],
] as const;
const date = (v: string) =>
  new Date(v).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const typeNames: Record<string, string> = {
  GENERAL: "Jurnal umum",
  OPENING: "Saldo awal",
  ADJUSTING: "Penyesuaian",
  CLOSING: "Penutup",
  REVERSING: "Pembalik",
};
export default function Workspace() {
  const [trace, setTrace] = useState<TraceSelection | null>(null);
  const [email, setEmail] = useState("admin@kuncigroup.cloud");
  const [data, setData] = useState<State | null>(null),
    [page, setPage] = useState(0),
    [periodId, setPeriodId] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [needLogin, setNeedLogin] = useState(false),
    [password, setPassword] = useState(""),
    [query, setQuery] = useState(""),
    [journalType, setJournalType] = useState<
      "GENERAL" | "OPENING" | "ADJUSTING" | null
    >(null),
    [accountId, setAccountId] = useState("111"),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [plan, setPlan] = useState<
      | {
          description: string;
          lines: { accountId: string; debit: string; credit: string }[];
        }[]
      | null
    >(null),
    [mobile, setMobile] = useState(false),
    [editing, setEditing] = useState<string | null>(null);
  async function load(pid = periodId) {
    setError("");
    try {
      const res = await fetch(
        `/api/erp?company=${new URL(window.location.href).searchParams.get("company") ?? "DEMO"}${pid ? `&period=${pid}` : ""}`,
      );
      const body = await res.json();
      if (res.status === 428) {
        location.assign("/");
        return;
      }
      if (res.status === 401) {
        setNeedLogin(true);
        return;
      }
      if (!res.ok) throw new Error(body.error);
      setData(body);
      setPeriodId(body.period.id);
      setNeedLogin(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Koneksi gagal");
    }
  }
  useEffect(() => {
    const p = new URL(window.location.href).searchParams;
    void load(p.get("period") ?? "");
    if (p.get("view") === "statements") setPage(6);
    if (p.get("view") === "service") setPage(10);
    if (p.get("view") === "coa") setPage(11);
    if (p.get("view") === "ledger") { setPage(3); if (p.get("account")) setAccountId(p.get("account")!); }
    if (p.get("journal")) setTrace({ statement: "JOURNAL", journal: p.get("journal")!, label: "Jurnal dari sumber" });
  }, []);
  async function act(body: unknown) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/erp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const b = await res.json();
      if (!res.ok) throw new Error(b.error);
      return b.result;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Operasi gagal");
      throw e;
    } finally {
      setBusy(false);
    }
  }
  async function mutate(body: unknown, message: string) {
    try {
      await act(body);
      setNotice(message);
      setPlan(null);
      await load();
      return true;
    } catch {
      return false;
    }
  }
  const r = data?.report;
  const rows = r?.rows ?? [];
  const journals = data?.journals ?? [];
  const filtered = journals.filter((e) =>
    `${e.journalNumber} ${e.description}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const open = data?.period.status === "OPEN";
  async function login(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const b = await res.json();
    if (!res.ok) setError(b.error);
    else {
      setPassword("");
      await load();
    }
  }
  if (needLogin)
    return (
      <main className="login">
        <form onSubmit={login} className="panel login-panel">
          <div className="brand-mark">K</div>
          <h1>Kunci Group</h1>
          <p>Masuk ke workspace keuangan.</p>
          <label>
            Email
            <input
              required
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Kata sandi
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && (
            <div role="alert" className="alert error">
              {error}
            </div>
          )}
          <Button>
            Masuk <ArrowRight size={16} />
          </Button>
        </form>
      </main>
    );
  const exportLink = (format: string) =>
    `/api/export?period=${periodId}&format=${format}`;
  const journalTable = (list = filtered) => (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Nomor & transaksi</th>
            <th>Tanggal</th>
            <th>Jenis jurnal</th>
            <th className="num">Nilai debit</th>
            <th>Status</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          {list.map((e) => (
            <tr key={e.id}>
              <td>
                <button className="trace-link" onClick={() => setTrace({ statement: "JOURNAL", journal: e.id, label: e.journalNumber })}>{e.journalNumber}</button>
                <span className="cell-sub">{e.description}</span>
              </td>
              <td>{date(String(e.transactionDate))}</td>
              <td>{typeNames[e.type]}</td>
              <td className="num strong">
                {rupiah(
                  amount(
                    e.lines.reduce((s, l) => s + cents(String(l.debit)), 0n),
                  ),
                )}
              </td>
              <td>
                <span
                  className={`badge ${e.status === "POSTED" ? "green" : "amber"}`}
                >
                  <span className="dot" />
                  {{ POSTED: "Diposting", DRAFT: "Draft", REJECTED: "Ditolak", CANCELLED: "Dibatalkan" }[e.status]}
                </span>
              </td>
              <td>
                <div className="actions">
                  {e.attachmentId && (
                    <a
                      className="icon-button"
                      aria-label="Unduh bukti"
                      href={`/api/files?id=${e.attachmentId}`}
                    >
                      <Paperclip size={15} />
                    </a>
                  )}
                  {e.status === "DRAFT" && open && (
                    <>
                    <button
                      title="Post jurnal"
                      className="icon-button"
                      disabled={busy || !["ADMIN", "FINANCE"].includes(data?.actor?.role ?? "")}
                      onClick={() =>
                        void mutate(
                          { action: "post", id: e.id },
                          "Draft berhasil diposting.",
                        )
                      }
                    >
                      <Check size={16} />
                    </button>
                    {(["reject", "cancel"] as const).map(action => <button key={action} className="icon-button" title={action === "reject" ? "Tolak draft" : "Batalkan draft"} disabled={busy || !["ADMIN", "FINANCE"].includes(data?.actor?.role ?? "") || (action === "reject" ? e.actorId === data?.actor?.id : e.actorId !== data?.actor?.id && data?.actor?.role !== "ADMIN")} onClick={() => {
                      const reason = prompt(`${action === "reject" ? "Alasan penolakan" : "Alasan pembatalan"} (minimal 10 karakter)`);
                      if (reason) void mutate({ action, id: e.id, reason }, action === "reject" ? "Draft ditolak; jejak audit disimpan." : "Draft dibatalkan; jejak audit disimpan.");
                    }}>{action === "reject" ? <X size={16} /> : <Trash2 size={16} />}</button>)}
                    </>
                  )}
                  {e.status === "POSTED" &&
                    ["GENERAL", "ADJUSTING"].includes(e.type) &&
                    !journals.some((j) => j.reversalOfId === e.id) && (
                      <button
                        title="Buat jurnal pembalik"
                        className="icon-button"
                        onClick={() => {
                          if (
                            confirm(
                              `Buat jurnal pembalik ${e.journalNumber} pada periode terbuka?`,
                            )
                          ) {
                            const target = data?.periods.find(
                              (p) => p.status === "OPEN",
                            );
                            if (target)
                              void mutate(
                                {
                                  action: "reverse",
                                  id: e.id,
                                  periodId: target.id,
                                  date: target.startDate.slice(0, 10),
                                },
                                "Jurnal pembalik berhasil dibuat.",
                              );
                            else setError("Tidak ada periode terbuka.");
                          }
                        }}
                      >
                        <RotateCcw size={15} />
                      </button>
                    )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!list.length && (
        <div className="empty">Belum ada jurnal yang sesuai.</div>
      )}
    </div>
  );
  let running = 0n;
  const ledger =
    journals
      .filter((e) => e.status === "POSTED")
      .toSorted(
        (a, b) =>
          a.transactionDate.localeCompare(b.transactionDate) ||
          a.journalNumber.localeCompare(b.journalNumber),
      )
      .flatMap((e) =>
        e.lines
          .filter((l) => l.accountId === accountId)
          .map((l) => ({ entry: e, line: l })),
      ) ?? [];
  const normal = rows.find((a) => a.id === accountId)?.normalBalance;
  const ledgerRows = ledger
    .map((v) => {
      running +=
        (cents(String(v.line.debit)) - cents(String(v.line.credit))) *
        (normal === "KREDIT" ? -1n : 1n);
      return { ...v, balance: amount(running) };
    })
    .filter(
      (v) =>
        (!from || v.entry.transactionDate.slice(0, 10) >= from) &&
        (!to || v.entry.transactionDate.slice(0, 10) <= to),
    );
  // Cumulative revenue/expense: per day for a one-month period, per month for longer periods.
  const periodStart = String(data?.period.startDate ?? "").slice(0, 10),
    periodEnd = String(data?.period.endDate ?? "").slice(0, 10),
    multiMonth = periodStart.slice(0, 7) !== periodEnd.slice(0, 7);
  const buckets: { key: string; label: string }[] = multiMonth
    ? (() => {
        const out: { key: string; label: string }[] = [];
        const d = new Date(periodStart.slice(0, 7) + "-01T00:00:00Z");
        while (d.toISOString().slice(0, 7) <= periodEnd.slice(0, 7) && out.length < 36) {
          out.push({
            key: d.toISOString().slice(0, 7),
            label: d.toLocaleDateString("id-ID", { month: "short", timeZone: "UTC" }),
          });
          d.setUTCMonth(d.getUTCMonth() + 1);
        }
        return out;
      })()
    : ["01", "03", "05", "08", "12", "16", "20", "24", "28", "31"].map((d) => ({ key: d, label: d }));
  const chart = buckets.map(({ key, label }) => {
    const d = key;
    let revenue = 0n,
      expense = 0n;
    for (const e of r?.entries ?? [])
      if ((multiMonth ? e.transactionDate.slice(0, 7) : e.transactionDate.slice(8, 10)) <= d)
        for (const l of e.lines) {
          if (l.account.category === "PENDAPATAN")
            revenue += cents(String(l.credit)) - cents(String(l.debit));
          if (l.account.category === "BEBAN")
            expense += cents(String(l.debit)) - cents(String(l.credit));
        }
    return {
      day: label,
      pendapatan: Number(amount(revenue)),
      beban: Number(amount(expense)),
    };
  });
  return (
    <div className="workspace">
      <aside className={mobile ? "sidebar show" : "sidebar"}>
        <a href="#" className="brand" onClick={() => setPage(0)}>
          <div className="brand-mark">
            K<span />
          </div>
          <div>
            KUNCI GROUP<small>FINANCE WORKSPACE</small>
          </div>
        </a>
        <div className="company">
          <div className="company-icon">
            <Building2 size={19} />
          </div>
          <div>
            <strong>{data?.company.name ?? "Kunci Group"}</strong>
            <small>
              {data?.company.isDemo
                ? "Workspace simulasi"
                : "Pembukuan perusahaan"}
            </small>
          </div>
          <ChevronDown size={14} />
        </div>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {nav.map(([label, Icon], i) => (
            <button
              key={label}
              className={page === i ? "nav-item active" : "nav-item"}
              onClick={() => {
                setPage(i);
                setQuery("");
                setMobile(false);
              }}
            >
              <Icon size={19} />
              <span>{label}</span>
              {i > 0 && <small>{String(i).padStart(2, "0")}</small>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon">
              <CheckCircle2 size={17} />
            </div>
            <strong>Pembukuan yang terjaga</strong>
            <p>Jurnal seimbang. Jejak audit tersimpan. Periode terlindungi.</p>
            <span>
              <span className="dot" /> Double-entry accounting
            </span>
          </div>
          <button
            className="profile"
            onClick={async () => {
              await fetch("/api/session", { method: "DELETE" });
              await load();
            }}
          >
            <div className="avatar">KG</div>
            <div>
              <strong>Finance Kunci Group</strong>
              <small>Sesi terautentikasi</small>
            </div>
            <LogOut size={16} />
          </button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="mobile-toggle icon-button"
              onClick={() => setMobile(!mobile)}
              aria-label="Menu"
            >
              <Menu size={20} />
            </button>
            <a href="/">Semua aplikasi</a>
            <span>/</span>
            <strong>{nav[page][0]}</strong>
          </div>
          <div className="top-actions">
            <span className="demo-tag">
              <span className="dot" />{" "}
              {data?.company.isDemo ? "DATA SIMULASI" : "BUKU BESAR PERUSAHAAN"}
            </span>
            <div className="avatar small-avatar">KG</div>
          </div>
        </header>
        <main className="content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">KUNCI GROUP · AKUNTANSI & KEUANGAN</div>
              <h1>{page === 0 ? "Ringkasan keuangan" : nav[page][0]}</h1>
              <p>
                {page === 0
                  ? "Seluruh angka penting, dalam satu pandangan."
                  : "Kelola siklus akuntansi dengan pencatatan yang dapat ditelusuri."}
              </p>
            </div>
            <div className="heading-actions">
              <select
                aria-label="Periode fiskal"
                value={periodId}
                onChange={(e) => {
                  setPeriodId(e.target.value);
                  setPlan(null);
                  void load(e.target.value);
                }}
              >
                {data?.periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.status}
                  </option>
                ))}
              </select>
              <Button
                disabled={!data || !open}
                onClick={() =>
                  setJournalType(
                    page === 5
                      ? "ADJUSTING"
                      : page === 1
                        ? "OPENING"
                        : "GENERAL",
                  )
                }
              >
                <Plus size={16} /> Buat jurnal
              </Button>
            </div>
          </div>
          {error && (
            <div className="alert error" role="alert">
              {error}
              <button onClick={() => setError("")} aria-label="Tutup pesan">
                <X size={16} />
              </button>
            </div>
          )}
          {notice && (
            <div className="alert success" role="status">
              {notice}
              <button onClick={() => setNotice("")} aria-label="Tutup pesan">
                <X size={16} />
              </button>
            </div>
          )}
          {!data ? (
            <div className="panel empty">
              <Loader2 className="spin" /> Memuat database…{" "}
              <Button variant="outline" onClick={() => void load()}>
                Coba lagi
              </Button>
            </div>
          ) : (
            <>
              <ModuleMiniDashboard key={`${data.company.id}:${periodId}`} company={data.company.id} module="accounting" period={periodId} revision={data} />
              {page === 0 && (
                <>
                  <div className="period-strip">
                    <div>
                      <span className="live-dot" />
                      <strong>Periode {data.period.name}</strong>
                      <span className="muted">·</span>
                      <span>
                        {open
                          ? "Aktif menerima transaksi"
                          : "Sudah ditutup dan dikunci"}
                      </span>
                    </div>
                    <span className="badge green">
                      <CheckCircle2 size={13} />{" "}
                      {r?.balanceDifference === "0.00"
                        ? "Neraca seimbang"
                        : "Periksa selisih"}
                    </span>
                  </div>
                  <section className="kpi-grid">
                    {[
                      {
                        label: "Total kas",
                        value: r?.cash.ending ?? "0",
                        icon: Wallet,
                        note: "Saldo kas & setara kas",
                        color: "teal",
                      },
                      {
                        label: "Piutang usaha",
                        value: r?.receivables ?? "0",
                        icon: ArrowUpRight,
                        note: "Tagihan kepada pelanggan",
                        color: "blue",
                      },
                      {
                        label: "Utang usaha",
                        value: r?.payables ?? "0",
                        icon: ArrowDownLeft,
                        note: "Kewajiban kepada pemasok",
                        color: "orange",
                      },
                      {
                        label: "Laba bersih",
                        value: r?.profit ?? "0",
                        icon: ChartNoAxesCombined,
                        note: "Pendapatan dikurangi beban",
                        color: "teal",
                      },
                    ].map((k) => (
                      <article className="kpi panel" key={k.label}>
                        <div className="kpi-top">
                          <span>{k.label}</span>
                          <div className={`kpi-icon ${k.color}`}>
                            <k.icon size={19} />
                          </div>
                        </div>
                        <h2>{rupiah(k.value)}</h2>
                        <p>
                          <span className="tiny-dot" />
                          {k.note}
                        </p>
                      </article>
                    ))}
                  </section>
                  <section className="chart-grid">
                    <div className="panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Kinerja keuangan</h2>
                          <p>Pendapatan dan beban kumulatif periode</p>
                        </div>
                        <span className="badge neutral">IDR</span>
                      </div>
                      <div className="legend">
                        <span>
                          <i className="teal-bg" />
                          Pendapatan
                        </span>
                        <span>
                          <i className="orange-bg" />
                          Beban
                        </span>
                      </div>
                      <div className="chart">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart
                            data={chart}
                            margin={{ left: 0, right: 24, top: 15, bottom: 0 }}
                          >
                            <defs>
                              <linearGradient
                                id="revenue"
                                x1="0"
                                y1="0"
                                x2="0"
                                y2="1"
                              >
                                <stop
                                  offset="0%"
                                  stopColor="#1b8e78"
                                  stopOpacity={0.16}
                                />
                                <stop
                                  offset="100%"
                                  stopColor="#1b8e78"
                                  stopOpacity={0}
                                />
                              </linearGradient>
                            </defs>
                            <CartesianGrid
                              strokeDasharray="3 5"
                              vertical={false}
                              stroke="#e8eceb"
                            />
                            <XAxis
                              dataKey="day"
                              tickLine={false}
                              axisLine={false}
                              tick={{ fontSize: 11, fill: "#84918e" }}
                              dy={8}
                            />
                            <YAxis
                              tickLine={false}
                              axisLine={false}
                              tick={{ fontSize: 11, fill: "#84918e" }}
                              width={64}
                              tickFormatter={(v: number) =>
                                Math.abs(v) >= 1e9
                                  ? `${(v / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 1 })} M`
                                  : Math.abs(v) >= 1e6
                                    ? `${(v / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt`
                                    : v.toLocaleString("id-ID")
                              }
                            />
                            <Tooltip
                              formatter={(value) => rupiah(String(value))}
                            />
                            <Area
                              type="stepAfter"
                              dataKey="pendapatan"
                              name="Pendapatan"
                              stroke="#178a73"
                              strokeWidth={2.5}
                              fill="url(#revenue)"
                            />
                            <Area
                              type="stepAfter"
                              dataKey="beban"
                              name="Beban"
                              stroke="#d7a267"
                              strokeWidth={2}
                              fill="transparent"
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="chart-footer">
                        <span>{data.period.name}</span>
                        <span>Hanya jurnal posted · sebelum penutupan</span>
                      </div>
                    </div>
                    <div className="panel health">
                      <div className="panel-heading">
                        <div>
                          <h2>Kesehatan pembukuan</h2>
                          <p>Kontrol akuntansi periode ini</p>
                        </div>
                        <Scale size={19} />
                      </div>
                      <div className="balance-visual">
                        <div className="balance-ring">
                          <Check size={34} />
                        </div>
                        <h3>
                          {r?.balanceDifference === "0.00"
                            ? "Semua seimbang"
                            : "Perlu diperiksa"}
                        </h3>
                        <p>Debit dan kredit tercatat sesuai.</p>
                      </div>
                      <div className="health-line">
                        <span>Total debit NSSP</span>
                        <strong>{rupiah(r!.trialDebit)}</strong>
                      </div>
                      <div className="health-line">
                        <span>Total kredit NSSP</span>
                        <strong>{rupiah(r!.trialCredit)}</strong>
                      </div>
                      <div className="health-line">
                        <span>Selisih neraca</span>
                        <strong className="text-teal">
                          {rupiah(r!.balanceDifference)}
                        </strong>
                      </div>
                      <button className="text-link" onClick={() => setPage(4)}>
                        Lihat neraca saldo <ArrowRight size={15} />
                      </button>
                    </div>
                  </section>
                  <section className="panel">
                    <div className="panel-heading">
                      <div>
                        <h2>
                          Transaksi terbaru{" "}
                          <span className="count">{journals.length}</span>
                        </h2>
                        <p>Aktivitas pencatatan pada periode terpilih</p>
                      </div>
                      <button className="text-link" onClick={() => setPage(2)}>
                        Lihat semua jurnal <ArrowRight size={15} />
                      </button>
                    </div>
                    {journalTable(journals.slice(0, 5))}
                  </section>
                  <div className="note">
                    <LockKeyhole size={14} />{" "}
                    {data.company.isDemo
                      ? "Angka berasal dari data simulasi superprompt, bukan transaksi resmi KBA."
                      : "Laporan hanya memuat jurnal yang diposting. Saldo awal dan dokumen historis yang belum diverifikasi belum tercakup."}
                  </div>
                </>
              )}
              {page === 1 && (
                <>
                  <section className="panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Daftar akun</h2>
                        <p>Saldo normal otomatis mengikuti kategori akun.</p>
                      </div>
                    </div>
                    <form
                      className="account-form"
                      key={editing ?? "new"}
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        const ok = await mutate(
                          {
                            action: "account",
                            data: {
                              id: editing ?? undefined,
                              code: f.get("code"),
                              name: f.get("name"),
                              category: f.get("category"),
                              isCash: f.get("cash") === "on",
                              isContra: f.get("contra") === "on",
                            },
                          },
                          "Akun berhasil disimpan.",
                        );
                        if (ok) setEditing(null);
                      }}
                    >
                      <input
                        name="code"
                        aria-label="Kode akun"
                        placeholder="Kode akun"
                        required
                        pattern="[0-9]{3,10}"
                        defaultValue={rows.find((a) => a.id === editing)?.code}
                      />
                      <input
                        name="name"
                        aria-label="Nama akun"
                        placeholder="Nama akun"
                        required
                        defaultValue={rows.find((a) => a.id === editing)?.name}
                      />
                      <select
                        name="category"
                        aria-label="Kategori"
                        defaultValue={
                          rows.find((a) => a.id === editing)?.category
                        }
                      >
                        {[
                          "ASET",
                          "KEWAJIBAN",
                          "EKUITAS",
                          "PENDAPATAN",
                          "BEBAN",
                        ].map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                      <label className="inline-check">
                        <input
                          type="checkbox"
                          name="cash"
                          defaultChecked={
                            rows.find((a) => a.id === editing)?.isCash
                          }
                        />
                        Akun kas
                      </label>
                      <label className="inline-check">
                        <input
                          type="checkbox"
                          name="contra"
                          defaultChecked={
                            rows.find((a) => a.id === editing)?.isContra
                          }
                        />
                        Akun kontra
                      </label>
                      <Button disabled={busy}>
                        {editing ? "Simpan perubahan" : "Tambah akun"}
                      </Button>
                      {editing && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setEditing(null)}
                        >
                          Batal
                        </Button>
                      )}
                    </form>
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Kode</th>
                            <th>Nama akun</th>
                            <th>Kategori</th>
                            <th>Saldo normal</th>
                            <th>Aksi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((a) => (
                            <tr key={a.id}>
                              <td>
                                <strong>{a.code}</strong>
                              </td>
                              <td>
                                {a.name}{" "}
                                {a.isSystemAccount && (
                                  <span className="badge neutral">Sistem</span>
                                )}
                              </td>
                              <td>{a.category}</td>
                              <td>{a.normalBalance}</td>
                              <td>
                                {!a.isSystemAccount && (
                                  <div className="actions">
                                    <button
                                      className="text-link"
                                      onClick={() => setEditing(a.id)}
                                    >
                                      Edit
                                    </button>
                                    <button
                                      className="icon-button"
                                      title="Hapus akun"
                                      onClick={() => {
                                        if (confirm(`Hapus akun ${a.code}?`))
                                          void mutate(
                                            {
                                              action: "deleteAccount",
                                              id: a.id,
                                            },
                                            "Akun dihapus.",
                                          );
                                      }}
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                  <div className="note">
                    Saldo awal dimasukkan sebagai jurnal OPENING. Akun sistem
                    dan akun yang sudah dipakai dilindungi dari perubahan.
                  </div>
                </>
              )}
              {(page === 2 || page === 5) && (
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>
                        {page === 5 ? "Jurnal penyesuaian" : "Register jurnal"}
                      </h2>
                      <p>Jurnal posted dikoreksi dengan jurnal pembalik.</p>
                    </div>
                    <div className="search">
                      <Search size={16} />
                      <input
                        aria-label="Cari jurnal"
                        placeholder="Cari nomor atau transaksi…"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                    </div>
                  </div>
                  {journalTable(
                    page === 5
                      ? filtered.filter((e) => e.type === "ADJUSTING")
                      : filtered,
                  )}
                </section>
              )}
              {page === 3 && (
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Mutasi & saldo berjalan</h2>
                      <p>
                        Saldo berjalan memasukkan mutasi sebelum tanggal awal
                        filter. Termasuk jurnal penutup pada periode yang sudah
                        dikunci.
                      </p>
                    </div>
                  </div>
                  <div className="filters">
                    <select
                      aria-label="Akun buku besar"
                      value={accountId}
                      onChange={(e) => setAccountId(e.target.value)}
                    >
                      {rows.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.code} · {a.name}
                        </option>
                      ))}
                    </select>
                    <label>
                      Dari
                      <input
                        type="date"
                        value={from}
                        onChange={(e) => setFrom(e.target.value)}
                      />
                    </label>
                    <label>
                      Sampai
                      <input
                        type="date"
                        value={to}
                        onChange={(e) => setTo(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Tanggal</th>
                          <th>Nomor jurnal</th>
                          <th>Deskripsi</th>
                          <th className="num">Debit</th>
                          <th className="num">Kredit</th>
                          <th className="num">Saldo ({normal})</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ledgerRows.map((v, i) => (
                          <tr key={i}>
                            <td>{date(v.entry.transactionDate)}</td>
                            <td><button className="trace-link" onClick={() => setTrace({ statement: "JOURNAL", account: accountId, journal: v.entry.id, label: v.entry.journalNumber })}>{v.entry.journalNumber}</button></td>
                            <td>{v.entry.description}</td>
                            <td className="num">
                              {rupiah(String(v.line.debit))}
                            </td>
                            <td className="num">
                              {rupiah(String(v.line.credit))}
                            </td>
                            <td className="num strong">{rupiah(v.balance)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!ledgerRows.length && (
                      <div className="empty">
                        Tidak ada mutasi pada filter ini.
                      </div>
                    )}
                  </div>
                </section>
              )}
              {page === 4 && (
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Neraca saldo sebelum penyesuaian, penyesuaian dan neraca saldo setelah penyesuaian (NSSP)</h2>
                      <p>
                        Kolom Sebelum = neraca saldo belum disesuaikan; Penyesuaian = jurnal penyesuaian; Debit/Kredit NSSP = dasar laporan keuangan.
                        Nilai sebelum dan penyesuaian bertanda positif untuk debit, negatif untuk kredit.
                      </p>
                    </div>
                    <a
                      href={exportLink("xlsx")}
                      className="button button-outline"
                    >
                      <Download size={15} /> Excel
                    </a>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Akun</th>
                          <th className="num">Sebelum (D−K)</th>
                          <th className="num">Penyesuaian (D−K)</th>
                          <th className="num">Debit NSSP</th>
                          <th className="num">Kredit NSSP</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((a) => (
                          <tr key={a.id}>
                            <td>
                              <strong>{a.code}</strong> {a.name}
                            </td>
                            <td className="num">{rupiah(a.before)}</td>
                            <td className="num">{rupiah(a.adjustment)}</td>
                            <td className="num">{rupiah(a.debit)}</td>
                            <td className="num">{rupiah(a.credit)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td>TOTAL</td>
                          <td />
                          <td />
                          <td className="num">{rupiah(r!.trialDebit)}</td>
                          <td className="num">{rupiah(r!.trialCredit)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </section>
              )}
              {page === 6 && (
                <>
                  <div className="report-toolbar">
                    <span className="badge green">
                      <Check size={14} /> Dari neraca saldo setelah penyesuaian
                    </span>
                    <div className="actions">
                      <a
                        className="button button-outline"
                        href={exportLink("xlsx")}
                      >
                        <Download size={15} /> Excel
                      </a>
                      <a
                        className="button button-outline"
                        href={exportLink("pdf")}
                      >
                        <Download size={15} /> PDF
                      </a>
                    </div>
                  </div>
                  <div className="report-grid">
                    <Statement
                      title="Laporan laba rugi"
                      kind="PROFIT_LOSS" onTrace={setTrace}
                      items={[
                        ["Pendapatan", r!.revenue, "revenue"],
                        ["Beban", r!.expense, "expense"],
                      ]}
                      total={["Laba / rugi bersih", r!.profit, "profit"]}
                    />
                    <Statement
                      title="Perubahan modal"
                      kind="EQUITY" onTrace={setTrace}
                      items={[
                        ["Modal sebelum laba & prive", r!.capitalBefore, "capitalBefore"],
                        ["Laba bersih", r!.profit, "profit"],
                        ["Prive (dikurangkan)", r!.drawings, "drawings"],
                      ]}
                      total={["Modal akhir", r!.equity, "equity"]}
                    />
                    <Statement
                      title="Posisi keuangan"
                      kind="BALANCE" onTrace={setTrace}
                      items={[
                        ["Total aset", r!.assets, "assets"],
                        ["Kewajiban", r!.liabilities, "liabilities"],
                        ["Ekuitas akhir", r!.equity, "equity"],
                      ]}
                      total={[
                        "Selisih Aset − Kewajiban − Ekuitas",
                        r!.balanceDifference,
                      ]}
                    />
                    <Statement
                      title="Arus kas"
                      kind="CASH_FLOW" onTrace={setTrace}
                      items={[
                        ["Saldo kas awal", r!.cash.opening, "opening"],
                        ["Operasional", r!.cash.operating, "operating"],
                        ["Investasi", r!.cash.investing, "investing"],
                        ["Pendanaan", r!.cash.financing, "financing"],
                        ["Kas belum terklasifikasi", r!.cash.difference, "difference"],
                      ]}
                      total={["Saldo kas akhir", r!.cash.ending, "ending"]}
                    />
                  </div>
                  <div className="note">
                    Klik pos laporan untuk membuka akun, jurnal, dokumen dan bukti sumber; gunakan jejak navigasi untuk naik kembali. Laporan historis memakai jurnal sebelum penutupan. Angka
                    akuntansi dihitung dalam satuan sen; tampilan dan grafik
                    memformat hasilnya.
                  </div>
                  <FinancialRatios company={data.company.id} period={data.period.id} onTrace={setTrace} />
                </>
              )}
              {page === 9 && data && (
                <BankReconciliationView company={data.company.id} periodId={data.period.id} onTrace={setTrace} />
              )}
              {page === 10 && data && <ServiceReportView company={data.company.id} periodId={data.period.id} onTrace={setTrace} />}
              {page === 11 && data && <CoaStandardView key={data.company.id} company={data.company.id} />}
              {page === 8 && data && (
                <ManagementReportView
                  company={data.company.id}
                  periodId={periodId}
                  onTrace={setTrace}
                />
              )}
              {page === 7 && (
                <>
                  <section className="panel closing">
                    <div className="closing-icon">
                      <LockKeyhole size={28} />
                    </div>
                    <h2>Tutup periode {data.period.name}</h2>
                    <p>
                      Tinjau jurnal penutup sebelum mengunci periode. Pendapatan
                      dan beban dipindahkan ke modal; saldo neraca diteruskan ke
                      periode berikutnya.
                    </p>
                    <span className={`badge ${open ? "green" : "neutral"}`}>
                      {open ? "PERIODE TERBUKA" : "PERIODE TERKUNCI"}
                    </span>
                    <div>
                      <Button
                        disabled={!open || busy}
                        onClick={async () => {
                          try {
                            const b = await act({
                              action: "preview",
                              periodId,
                            });
                            setPlan(b.groups);
                          } catch {}
                        }}
                      >
                        Pratinjau jurnal penutup <ArrowRight size={15} />
                      </Button>
                    </div>
                  </section>
                  <PostClosingTrialBalance
                    rows={rows}
                    closingLines={
                      plan
                        ? plan.flatMap((g) => g.lines)
                        : journals.filter((e) => e.type === "CLOSING" && e.status === "POSTED").flatMap((e) => e.lines.map((l) => ({ accountId: l.accountId, debit: String(l.debit), credit: String(l.credit) })))
                    }
                    projected={Boolean(plan)}
                  />
                  {plan && (
                    <section className="panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Pratinjau penutupan</h2>
                          <p>
                            {plan.length} jurnal akan dibuat. Saldo dihitung
                            ulang saat konfirmasi.
                          </p>
                        </div>
                      </div>
                      {plan.map((g, i) => (
                        <div className="closing-group" key={i}>
                          <h3>
                            {i + 1}. {g.description}
                          </h3>
                          <table>
                            <thead>
                              <tr>
                                <th>Akun</th>
                                <th className="num">Debit</th>
                                <th className="num">Kredit</th>
                              </tr>
                            </thead>
                            <tbody>
                              {g.lines.map((l, j) => (
                                <tr key={j}>
                                  <td>
                                    {
                                      rows.find((a) => a.id === l.accountId)
                                        ?.name
                                    }
                                  </td>
                                  <td className="num">{rupiah(l.debit)}</td>
                                  <td className="num">{rupiah(l.credit)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ))}
                      <div className="panel-footer">
                        <Button
                          disabled={busy}
                          onClick={() => {
                            if (
                              confirm(
                                `Kunci permanen periode ${data.period.name} dan buat saldo awal periode berikutnya?`,
                              )
                            )
                              void mutate(
                                { action: "close", periodId },
                                "Periode berhasil ditutup. Saldo awal periode berikutnya sudah dibuat.",
                              );
                          }}
                        >
                          <LockKeyhole size={16} /> Konfirmasi tutup buku
                        </Button>
                      </div>
                    </section>
                  )}
                  <section className="panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Jejak audit</h2>
                        <p>50 aktivitas terakhir, termasuk periode lain.</p>
                      </div>
                    </div>
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Waktu</th>
                            <th>Aktivitas</th>
                            <th>Referensi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.audit.map((a) => (
                            <tr key={a.id}>
                              <td>
                                {new Date(a.createdAt).toLocaleString("id-ID", {
                                  timeZone: "Asia/Jakarta",
                                })}{" "}
                                WIB
                              </td>
                              <td>{a.action}</td>
                              <td>{a.entityId}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </>
              )}
            </>
          )}
          <footer className="footer">
            <span>© 2026 Kunci Group</span>
            <span>
              Finance workspace <span className="dot" /> IDR · Indonesia
            </span>
          </footer>
        </main>
      </div>
      {trace && data && <FinancialTrace key={`${data.company.id}-${data.period.id}-${JSON.stringify(trace)}`} company={data.company.id} period={data.period.id} selection={trace} onClose={() => setTrace(null)} />}
      {journalType && data && (
        <JournalForm
          type={journalType}
          data={data}
          onClose={() => setJournalType(null)}
          onSave={async (values) => {
            await act({ action: "journal", data: values });
            setJournalType(null);
            setNotice("Jurnal berhasil disimpan.");
            await load();
          }}
        />
      )}
    </div>
  );
}
function Statement({
  title,
  items,
  total,
  kind,
  onTrace,
}: {
  title: string;
  items: string[][];
  total: string[];
  kind: string;
  onTrace: (selection: TraceSelection) => void;
}) {
  return (
    <section className="panel statement">
      <h2>{title}</h2>
      {items.map(([label, value, metric]) => (
        <div className="statement-line" key={label}>
          <button className="trace-link" onClick={() => onTrace({ statement: kind, metric, label })}>{label}</button>
          <strong>{rupiah(value)}</strong>
        </div>
      ))}
      <div className="statement-total">
        {total[2] ? <button className="trace-link" onClick={() => onTrace({ statement: kind, metric: total[2], label: total[0] })}>{total[0]}</button> : <span>{total[0]}</span>}
        <strong>{rupiah(total[1])}</strong>
      </div>
    </section>
  );
}

/** Post-closing trial balance: adjusted balances plus closing entries; only real accounts may keep a balance. */
function PostClosingTrialBalance({ rows, closingLines, projected }: { rows: { id: string; code: string; name: string; category: string; net: string }[]; closingLines: { accountId: string; debit: string; credit: string }[]; projected: boolean }) {
  if (!closingLines.length) return null;
  const signed = (v: string) => (v.startsWith("-") ? -cents(v.slice(1)) : cents(v));
  const result = rows
    .map((a) => {
      const closing = closingLines.filter((l) => l.accountId === a.id).reduce((s, l) => s + cents(l.debit) - cents(l.credit), 0n);
      return { ...a, after: signed(a.net) + closing };
    })
    .filter((a) => a.after !== 0n);
  const nominal = result.filter((a) => a.category === "PENDAPATAN" || a.category === "BEBAN");
  const debit = result.reduce((s, a) => s + (a.after > 0n ? a.after : 0n), 0n), credit = result.reduce((s, a) => s + (a.after < 0n ? -a.after : 0n), 0n);
  return (
    <section className="panel" aria-label="Neraca saldo penutup">
      <div className="panel-heading">
        <div>
          <h2>Neraca saldo penutup {projected ? "(proyeksi setelah jurnal penutup)" : "(setelah jurnal penutup)"}</h2>
          <p>
            Hanya akun riil (aset, liabilitas, ekuitas) yang boleh bersaldo setelah penutupan.{" "}
            {nominal.length ? `Perhatian: ${nominal.length} akun nominal masih bersaldo.` : "Seluruh akun nominal bersaldo nol."} Debit {rupiah(amount(debit))} · kredit {rupiah(amount(credit))}
            {debit === credit ? " · seimbang." : " · TIDAK seimbang."}
          </p>
        </div>
      </div>
      <div className="table-scroll">
        <table>
          <thead><tr><th>Akun</th><th className="num">Debit</th><th className="num">Kredit</th></tr></thead>
          <tbody>
            {result.map((a) => (
              <tr key={a.id}><td><strong>{a.code}</strong> {a.name}</td><td className="num">{a.after > 0n ? rupiah(amount(a.after)) : ""}</td><td className="num">{a.after < 0n ? rupiah(amount(-a.after)) : ""}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
