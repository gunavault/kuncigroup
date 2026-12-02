"use client";
import Link from "next/link";
import { KpiBoard } from "@/components/kpi-board";
import { rupiah, statusLabel, statusTone, useMobile } from "./shell";

const time = (v: string | null) => (v ? new Date(v).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }) : "–");

export function HomeView() {
  const { home, company } = useMobile();
  const a = home.attendance;
  const day = new Date(`${home.today}T00:00:00+07:00`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });
  return (
    <div className="m-stack">
      <section className="m-hello"><h1>Halo, {home.actor.name.split(" ")[0]}</h1><p>{day} · {home.companies.find((c) => c.id === company)?.name ?? company}</p></section>
      {home.can.attend && (
        <section className="m-card" aria-label="Absensi hari ini">
          <h2>Absensi hari ini</h2>
          {!a ? <p>Belum absen masuk.</p>
            : a.status === "DRAFT" ? <p>Masuk {time(a.checkIn)} · {a.checkOut ? `pulang ${time(a.checkOut)}` : "belum absen pulang"} · GPS {a.geofence === "INSIDE" ? "di dalam radius" : a.geofence === "OUTSIDE" ? "di luar radius" : "—"}</p>
              : <p>Absensi {a.number} <span className={`badge ${statusTone[a.status]}`}>{statusLabel[a.status]}</span> · masuk {time(a.checkIn)} · pulang {time(a.checkOut)}</p>}
          {(!a || a.status === "DRAFT") && <Link className="m-primary" href="/m/absen">{!a ? "Absen masuk" : "Absen pulang"}</Link>}
        </section>
      )}
      {home.can.approve && (
        <section className="m-card" aria-label="Persetujuan">
          <h2>Persetujuan</h2>
          <p>{home.inbox ? `${home.inbox} dokumen menunggu tindakan Anda.` : "Tidak ada dokumen yang menunggu tindakan Anda."}</p>
          {home.inbox > 0 && <Link className="m-primary" href="/m/persetujuan">Buka daftar persetujuan</Link>}
        </section>
      )}
      {!home.employee && !home.can.approve && <p className="note">Akun ini belum terhubung ke data karyawan. Hubungi HR agar absensi dan pengajuan dapat dipakai.</p>}
      {home.can.kpi && <KpiBoard company={company} mode="summary" />}
      <section className="m-card" aria-label="Dokumen saya">
        <h2>Dokumen saya terbaru</h2>
        {home.mine.length ? (
          <ul className="m-list">
            {home.mine.map((m) => (
              <li key={m.id}><div><strong>{m.number}</strong><small>{m.moduleName} · {m.date}</small><small>{m.title}</small></div><div><span className={`badge ${statusTone[m.status] ?? "neutral"}`}>{statusLabel[m.status] ?? m.status}</span>{Number(m.amount) > 0 && <small>{rupiah(m.amount)}</small>}</div></li>
            ))}
          </ul>
        ) : <p className="empty">Belum ada dokumen yang Anda buat.</p>}
      </section>
      <a className="m-link" href="/">Buka versi web lengkap</a>
    </div>
  );
}
