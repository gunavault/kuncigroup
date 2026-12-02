"use client";
import { useEffect, useRef, useState } from "react";
import type { mobileLookup } from "@/lib/mobile";
import { api, useMobile } from "./shell";

type Lookup = Awaited<ReturnType<typeof mobileLookup>>;

/** Scan or type a barcode, product/asset code or lot code; shows on-hand lots (FEFO) or the asset. */
export function ScanView() {
  const { company } = useMobile();
  const video = useRef<HTMLVideoElement>(null), stop = useRef<(() => void) | null>(null);
  const [code, setCode] = useState(""), [result, setResult] = useState<Lookup | null>(null), [error, setError] = useState(""), [camera, setCamera] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => () => stop.current?.(), []);
  async function lookup(value: string) {
    if (!value.trim()) return;
    setBusy(true); setError("");
    try { setResult(await api<Lookup>(`/api/operations?${new URLSearchParams({ company, view: "mobile-lookup", code: value.trim() })}`)); } catch (e) { setError(e instanceof Error ? e.message : "Pencarian gagal."); } finally { setBusy(false); }
  }
  async function start() {
    setError(""); setCamera(true);
    try {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const reader = new BrowserMultiFormatReader();
      if (!video.current) throw new Error("Kamera belum siap. Coba kembali.");
      const controls = await reader.decodeFromVideoDevice(undefined, video.current, (r) => {
        if (!r) return;
        const text = r.getText();
        stop.current?.(); setCamera(false); setCode(text); void lookup(text);
      });
      stop.current = () => controls.stop();
    } catch (e) {
      setError(e instanceof Error ? `${e.message} Gunakan input manual.` : "Kamera tidak tersedia. Gunakan input manual.");
      setCamera(false);
    }
  }
  return (
    <div className="m-stack">
      <section className="m-hello"><h1>Pindai</h1><p>Barcode barang, kode aset, atau kode lot.</p></section>
      <section className="m-card">
        <div className={`m-camera ${camera ? "on" : ""}`}><video ref={video} muted playsInline aria-label="Pratinjau kamera" /></div>
        {camera ? <button className="m-secondary" onClick={() => { stop.current?.(); setCamera(false); }}>Hentikan kamera</button> : <button className="m-primary" onClick={() => void start()}>Pindai dengan kamera</button>}
        <form className="m-inline" onSubmit={(e) => { e.preventDefault(); void lookup(code); }}>
          <input aria-label="Kode atau barcode" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Ketik kode / barcode" />
          <button className="m-secondary" disabled={busy || !code.trim()}>{busy ? "Mencari…" : "Cari"}</button>
        </form>
        {error && <p className="alert" role="alert">{error}</p>}
      </section>
      {result && (
        <section className="m-card" aria-label="Hasil pindai" aria-live="polite">
          {!result.found ? <p>Kode <strong>{result.code}</strong> tidak ditemukan pada perusahaan/cabang Anda.</p> : result.asset ? (
            <>
              <h2>{result.asset.code} · {result.asset.name}</h2>
              <dl className="m-dl">
                <div><dt>Nomor seri</dt><dd>{result.asset.serial ?? "—"}</dd></div>
                <div><dt>Pemegang</dt><dd>{result.asset.custodian ?? "—"}</dd></div>
                <div><dt>Lokasi</dt><dd>{result.asset.location ?? "—"}</dd></div>
                <div><dt>Kondisi</dt><dd>{result.asset.condition ?? "—"}</dd></div>
                <div><dt>Servis berikutnya</dt><dd>{result.asset.nextMaintenance ?? "—"}</dd></div>
              </dl>
            </>
          ) : result.product && (
            <>
              <h2>{result.product.code} · {result.product.name}</h2>
              <p>{result.product.type === "STOCK" ? `Stok tersedia ${result.onHand.toLocaleString("id-ID", { maximumFractionDigits: 3 })} ${result.product.uom}` : "Barang jasa (tanpa stok)"}</p>
              {result.lots.length > 0 ? (
                <ul className="m-list">{result.lots.map((l) => <li key={`${l.lotCode}${l.warehouse}`}><div><strong>Lot {l.lotCode}</strong><small>{l.warehouse}</small></div><div><b>{Number(l.quantity).toLocaleString("id-ID", { maximumFractionDigits: 3 })}</b><small>{l.expiresAt ? `Kedaluwarsa ${l.expiresAt}` : "Tanpa kedaluwarsa"}{l.quarantined ? " · karantina" : ""}</small></div></li>)}</ul>
              ) : result.product.type === "STOCK" && <p className="empty">Belum ada lot stok terposting.</p>}
              <small className="m-note">Urutan lot mengikuti FEFO (kedaluwarsa terdekat lebih dulu).</small>
            </>
          )}
        </section>
      )}
    </div>
  );
}
