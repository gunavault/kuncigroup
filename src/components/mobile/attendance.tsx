"use client";
import { useState } from "react";
import { act, api, statusLabel, statusTone, useMobile } from "./shell";

/** Great-circle distance in metres (same formula family as the server-side geofence). */
const meters = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const r = 6371000, rad = Math.PI / 180, dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
};
/** Local WIB time as "YYYY-MM-DDTHH:mm"; the server stores it as +07:00. */
const nowWib = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 16);
const time = (v: string | null) => (v ? new Date(v).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }) : "–");
const FIELDS = ["employeeId", "checkIn", "latitude", "longitude", "accuracy", "shift", "overrideReason"];

export function AttendanceView() {
  const { company, home, reload, notify } = useMobile();
  const a = home.attendance, employee = home.employee;
  const [branchId, setBranchId] = useState(a?.branchId ?? employee?.branchId ?? home.branches[0]?.id ?? "");
  const [pos, setPos] = useState<{ lat: number; lon: number; acc: number } | null>(null);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [locating, setLocating] = useState(false), [reason, setReason] = useState("");
  if (!employee) return <p className="note">Akun ini belum terhubung ke data karyawan. Minta HR mengisi “ID akun pengguna” pada master karyawan Anda.</p>;
  const branch = home.branches.find((b) => b.id === branchId);
  const distance = pos && branch && branch.latitude !== null && branch.longitude !== null ? Math.round(meters(pos.lat, pos.lon, branch.latitude, branch.longitude)) : null;
  const inside = distance === null || !pos || !branch ? null : distance + pos.acc <= branch.radius;
  function locate() {
    setError("");
    if (!navigator.geolocation) { setError("GPS tidak didukung perangkat/browser ini."); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setPos({ lat: p.coords.latitude, lon: p.coords.longitude, acc: Math.ceil(p.coords.accuracy) }); setLocating(false); },
      (e) => { setError(e.code === e.PERMISSION_DENIED ? "Izin lokasi ditolak. Aktifkan izin lokasi untuk Kunci ERP." : `Lokasi tidak didapat: ${e.message}`); setLocating(false); },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  }
  async function save(kind: "in" | "out") {
    if (!pos) { setError("Ambil lokasi GPS terlebih dahulu."); return; }
    if (inside === false && reason.trim().length < 10) { setError("Di luar radius cabang: isi alasan minimal 10 karakter untuk peninjauan supervisor."); return; }
    setBusy(true); setError("");
    try {
      if (kind === "in") {
        await act("record", company, {
          companyId: company, branchId, module: "attendances", title: `Absensi ${employee!.name} ${home.today}`, date: home.today, lines: [],
          data: { employeeId: employee!.id, checkIn: nowWib(), latitude: String(pos.lat), longitude: String(pos.lon), accuracy: String(pos.acc), ...(reason.trim() ? { overrideReason: reason.trim() } : {}) },
        });
        notify("Absen masuk tersimpan. Lakukan absen pulang di akhir sif.");
      } else {
        const { record } = await api<{ record: { id: string; version: number; branchId: string | null; title: string; date: string; data: Record<string, unknown> } }>(`/api/operations?${new URLSearchParams({ company, view: "record", id: a!.id })}`);
        const data = Object.fromEntries(FIELDS.filter((k) => record.data[k] !== undefined && record.data[k] !== null && record.data[k] !== "").map((k) => [k, record.data[k]]));
        const saved = await act<{ id: string; version: number }>("record", company, {
          id: record.id, version: record.version, companyId: company, branchId: record.branchId, module: "attendances", title: record.title, date: record.date.slice(0, 10), lines: [],
          data: { ...data, checkOut: nowWib(), checkOutLatitude: String(pos.lat), checkOutLongitude: String(pos.lon), checkOutAccuracy: String(pos.acc), ...(reason.trim() ? { overrideReason: reason.trim() } : {}) },
        });
        await act("transition", company, { id: saved.id, companyId: company, version: saved.version, action: "submit" });
        notify("Absen pulang tersimpan dan diajukan untuk verifikasi.");
      }
      setPos(null); setReason(""); reload();
    } catch (e) { setError(e instanceof Error ? e.message : "Absensi gagal disimpan."); } finally { setBusy(false); }
  }
  const done = a && a.status !== "DRAFT";
  return (
    <div className="m-stack">
      <section className="m-hello"><h1>Absensi</h1><p>{employee.name} · {home.today}</p></section>
      {a && (
        <section className="m-card" aria-label="Status absensi hari ini">
          <h2>Hari ini</h2>
          <p>Masuk {time(a.checkIn)} · pulang {time(a.checkOut)} · <span className={`badge ${statusTone[a.status]}`}>{statusLabel[a.status]}</span></p>
          {a.geofence && <small>GPS saat masuk: {a.geofence === "INSIDE" ? "di dalam radius cabang" : a.geofence === "OUTSIDE" ? "di luar radius cabang (ditinjau supervisor)" : "radius cabang belum diatur"}</small>}
        </section>
      )}
      {done ? <p className="note">Absensi hari ini sudah diajukan. Perubahan dilakukan supervisor/HR di versi web.</p> : (
        <section className="m-card" aria-label="Absen">
          <label>Cabang / lokasi kerja
            <select value={branchId} disabled={Boolean(a)} onChange={(e) => setBranchId(e.target.value)}>
              {home.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <button className="m-secondary" disabled={locating} onClick={locate}>{locating ? "Mencari lokasi…" : pos ? "Perbarui lokasi GPS" : "Ambil lokasi GPS"}</button>
          {pos && (
            <div className={`m-geo ${inside === false ? "outside" : inside ? "inside" : ""}`} role="status">
              <strong>{inside === null ? "Radius cabang belum diatur" : inside ? "Di dalam radius cabang" : "Di luar radius cabang"}</strong>
              <small>Akurasi ±{pos.acc} m{distance !== null && branch ? ` · ${distance} m dari titik cabang (radius ${branch.radius} m)` : ""}</small>
            </div>
          )}
          {pos && inside === false && <label>Alasan di luar radius (min. 10 karakter)<textarea value={reason} minLength={10} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Mis. ditugaskan ke site klien X oleh supervisor" /></label>}
          {error && <p className="alert" role="alert">{error}</p>}
          <button className="m-primary" disabled={busy || !pos || !branchId} onClick={() => void save(a ? "out" : "in")}>{busy ? "Menyimpan…" : a ? "Absen pulang & ajukan" : "Absen masuk"}</button>
          <small className="m-note">Lokasi hanya diambil saat tombol ditekan; posisi masuk dan pulang disimpan bersama absensi untuk verifikasi radius.</small>
        </section>
      )}
    </div>
  );
}
