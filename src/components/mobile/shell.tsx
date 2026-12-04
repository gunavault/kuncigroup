"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ClipboardCheck, Download, FilePlus2, Gauge, Home, LogOut, MapPin, ScanLine } from "lucide-react";
import type { mobileHome } from "@/lib/mobile";

export type MobileHome = Awaited<ReturnType<typeof mobileHome>>;
type SessionActor = { id: string; name: string; superuser: boolean; grants: { companyId: string }[]; mustChangePassword: boolean };
type Ctx = { company: string; home: MobileHome; reload: () => void; notify: (message: string) => void };
const MobileContext = createContext<Ctx | null>(null);
export function useMobile() {
  const c = useContext(MobileContext);
  if (!c) throw new Error("Komponen mobile harus berada di dalam MobileShell.");
  return c;
}

/** JSON API call with the server's Indonesian error message. */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const json = init?.body && !(init.body instanceof FormData);
  const r = await fetch(path, { cache: "no-store", ...init, headers: { ...(json ? { "Content-Type": "application/json" } : {}), ...(init?.headers ?? {}) } });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.error ?? (r.status === 401 ? "Sesi berakhir. Silakan masuk kembali." : "Permintaan gagal. Periksa koneksi."));
  return b as T;
}
/** POST /api/operations with the existing actions (record, transition, kpi, …). */
export const act = <T = unknown,>(action: string, companyId: string, data: unknown) =>
  api<{ result: T }>("/api/operations", { method: "POST", body: JSON.stringify({ action, companyId, data }) }).then((b) => b.result);
export const rupiah = (v: string | number) => `Rp${Number(v).toLocaleString("id-ID", { maximumFractionDigits: 0 })}`;
export const statusLabel: Record<string, string> = { DRAFT: "Draft", SUBMITTED: "Diajukan", APPROVED: "Disetujui", POSTED: "Final", REJECTED: "Ditolak", CANCELLED: "Batal", IMPORTED: "Impor" };
export const statusTone: Record<string, string> = { DRAFT: "neutral", SUBMITTED: "amber", APPROVED: "blue", POSTED: "green", REJECTED: "red", CANCELLED: "neutral", IMPORTED: "neutral" };

function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  return (
    <main className="m-login">
      <img src="/icons/icon-192.png" alt="" width={72} height={72} />
      <h1>Kunci ERP Mobile</h1>
      <p>Masuk dengan akun yang sama seperti versi web.</p>
      <form onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError("");
        try { await api("/api/session", { method: "POST", body: JSON.stringify({ email, password }) }); onDone(); } catch (err) { setError(err instanceof Error ? err.message : "Login gagal."); } finally { setBusy(false); }
      }}>
        <label>Email atau nama pengguna<input autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Kata sandi<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="alert" role="alert">{error}</p>}
        <button className="m-primary" disabled={busy}>{busy ? "Memeriksa…" : "Masuk"}</button>
      </form>
      <a href="/">Buka versi web</a>
    </main>
  );
}

type InstallPrompt = Event & { prompt: () => Promise<void> };
export function MobileShell({ children }: { children: React.ReactNode }) {
  const [actor, setActor] = useState<SessionActor | null | undefined>(undefined);
  const [company, setCompany] = useState(""), [home, setHome] = useState<MobileHome | null>(null), [error, setError] = useState("");
  const [session, setSession] = useState(0), [tick, setTick] = useState(0), [toast, setToast] = useState(""), [online, setOnline] = useState(true);
  const [install, setInstall] = useState<InstallPrompt | null>(null);
  const path = usePathname();
  useEffect(() => {
    api<{ actor: SessionActor }>("/api/session").then((b) => setActor(b.actor)).catch(() => setActor(null));
  }, [session]);
  useEffect(() => {
    if (!actor) return;
    let saved = "";
    try { saved = localStorage.getItem("kunci-company") ?? ""; } catch {}
    const allowed = actor.grants.map((g) => g.companyId);
    setCompany((c) => c || (saved && (actor.superuser || allowed.includes(saved)) ? saved : allowed[0] ?? "KBA"));
  }, [actor]);
  useEffect(() => {
    if (!actor || !company) return;
    if (actor.mustChangePassword) { setError("Ganti kata sandi awal di versi web terlebih dahulu."); return; }
    const c = new AbortController();
    api<MobileHome>(`/api/operations?${new URLSearchParams({ company, view: "mobile-home" })}`, { signal: c.signal })
      .then((h) => { setHome(h); setError(""); })
      .catch((e) => { if (!c.signal.aborted) { setError(e instanceof Error ? e.message : "Gagal memuat."); if (/Sesi berakhir/.test(String(e))) setActor(null); } });
    return () => c.abort();
  }, [actor, company, tick]);
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/m" }).catch(() => {});
    const onPrompt = (e: Event) => { e.preventDefault(); setInstall(e as InstallPrompt); };
    const status = () => setOnline(navigator.onLine);
    status();
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("online", status);
    window.addEventListener("offline", status);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("online", status); window.removeEventListener("offline", status); };
  }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 3500); return () => clearTimeout(t); }, [toast]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  const notify = useCallback((m: string) => setToast(m), []);

  if (actor === undefined) return <main className="m-splash" role="status">Memuat Kunci ERP…</main>;
  if (actor === null) return <Login onDone={() => setSession((n) => n + 1)} />;
  const nav = [
    { href: "/m", label: "Beranda", icon: Home, show: true },
    { href: "/m/persetujuan", label: "Persetujuan", icon: ClipboardCheck, show: home?.can.approve, badge: home?.inbox },
    { href: "/m/absen", label: "Absen", icon: MapPin, show: home?.can.attend },
    { href: "/m/pengajuan", label: "Pengajuan", icon: FilePlus2, show: home?.can.request },
    { href: "/m/scan", label: "Pindai", icon: ScanLine, show: true },
    { href: "/m/kpi", label: "KPI", icon: Gauge, show: home?.can.kpi },
  ].filter((n) => n.show);
  return (
    <div className="m-app">
      <header className="m-top">
        <div className="m-brand"><img src="/icons/icon-192.png" alt="" width={32} height={32} /><div><strong>Kunci ERP</strong><small>{home?.actor.name ?? actor.name}</small></div></div>
        {home && home.companies.length > 1 && (
          <select aria-label="Perusahaan" value={company} onChange={(e) => { setCompany(e.target.value); setHome(null); try { localStorage.setItem("kunci-company", e.target.value); } catch {} }}>
            {home.companies.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
          </select>
        )}
        <button className="m-icon" aria-label="Keluar" onClick={async () => { try { await api("/api/session", { method: "DELETE" }); } catch {} setHome(null); setActor(null); }}><LogOut size={20} /></button>
      </header>
      {!online && <p className="m-offline" role="status">Offline — data belum dapat dimuat atau disimpan sampai koneksi pulih.</p>}
      {install && <button className="m-install" onClick={async () => { await install.prompt(); setInstall(null); }}><Download size={16} /> Pasang aplikasi di layar utama</button>}
      {error && <p className="alert m-alert" role="alert">{error}</p>}
      <main className="m-main">
        {home ? <MobileContext.Provider value={{ company, home, reload, notify }}>{children}</MobileContext.Provider> : !error && <p className="empty" role="status">Memuat…</p>}
      </main>
      {toast && <div className="m-toast" role="status">{toast}</div>}
      <nav className="m-nav" aria-label="Navigasi aplikasi mobile">
        {nav.map(({ href, label, icon: Icon, badge }) => {
          const active = href === "/m" ? path === "/m" : path.startsWith(href);
          return (
            <Link key={href} href={href} className={active ? "active" : undefined} aria-current={active ? "page" : undefined}>
              <span className="m-nav-icon"><Icon size={22} />{badge ? <b aria-label={`${badge} menunggu`}>{badge > 99 ? "99+" : badge}</b> : null}</span>
              {label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
