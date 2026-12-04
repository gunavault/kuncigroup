"use client";
import { useEffect, useState } from "react";
import type { mobileInbox } from "@/lib/mobile";
import { act, api, rupiah, useMobile } from "./shell";

type Inbox = Awaited<ReturnType<typeof mobileInbox>>;
type Item = Inbox["items"][number];
const REJECT_ROLES = ["ADMIN", "MANAGER", "FINANCE", "HR"];

/** Documents waiting for the user's verification, approval or posting — same engine rules as the web app. */
export function InboxView() {
  const { company, home, reload, notify } = useMobile();
  const [data, setData] = useState<Inbox | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(""), [open, setOpen] = useState(""), [tick, setTick] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    api<Inbox>(`/api/operations?${new URLSearchParams({ company, view: "mobile-inbox" })}`, { signal: c.signal })
      .then((d) => { setData(d); setError(""); })
      .catch((e) => !c.signal.aborted && setError(e instanceof Error ? e.message : "Gagal memuat."));
    return () => c.abort();
  }, [company, tick]);
  async function run(item: Item, action: string) {
    let reason: string | undefined;
    if (action === "reject") {
      reason = prompt(`Alasan penolakan ${item.number}`)?.trim();
      if (!reason) return;
    }
    if (action === "approve" && item.module === "purchase" && ["RECEIPT", "BILL"].includes(item.documentType ?? "")) {
      const preview = await api<{ exceptions: { message: string }[] }>(`/api/operations?${new URLSearchParams({ company, view: "three-way", record: item.id })}`).catch((e) => { setError(String(e instanceof Error ? e.message : e)); return null; });
      if (!preview) return;
      if (preview.exceptions.length) {
        reason = prompt(`Pencocokan 3 arah menemukan pengecualian:\n- ${preview.exceptions.map((e) => e.message).join("\n- ")}\n\nAlasan persetujuan pengecualian (minimal 10 karakter):`)?.trim();
        if (!reason) return;
      }
    }
    if (action === "post" && !confirm(`Posting ${item.number}? Posting dapat berdampak ke stok dan pembukuan.`)) return;
    setBusy(item.id); setError("");
    try {
      await act("transition", company, { id: item.id, companyId: company, version: item.version, action, reason });
      notify(`${item.number}: ${action === "reject" ? "ditolak" : action === "verify" ? "terverifikasi" : action === "approve" ? "disetujui" : "diposting"}.`);
      setTick((n) => n + 1); reload();
    } catch (e) { setError(e instanceof Error ? e.message : "Tindakan gagal."); } finally { setBusy(""); }
  }
  if (error && !data) return <p className="alert" role="alert">{error}</p>;
  if (!data) return <p className="empty" role="status">Memuat persetujuan…</p>;
  return (
    <div className="m-stack">
      <section className="m-hello"><h1>Persetujuan</h1><p>{data.total ? `${data.total} dokumen menunggu tindakan Anda.` : "Semua beres — tidak ada dokumen yang menunggu."}</p></section>
      {error && <p className="alert" role="alert">{error}</p>}
      {data.items.map((i) => (
        <article key={i.id} className="m-card m-doc" aria-label={`${i.number} ${i.moduleName}`}>
          <header><div><strong>{i.number}</strong><small>{i.moduleName}{i.documentType ? ` · ${i.documentType}` : ""} · {i.date}</small></div>{Number(i.amount) > 0 && <b>{rupiah(i.amount)}</b>}</header>
          <p>{i.title}</p>
          <small>Diajukan {i.maker} · {i.branch}{i.orderNumber ? ` · PO ${i.orderNumber}` : ""}</small>
          {i.note && <small className="m-note">{i.note}</small>}
          {i.lines.length > 0 && <button className="trace-link" aria-expanded={open === i.id} onClick={() => setOpen(open === i.id ? "" : i.id)}>{open === i.id ? "Sembunyikan rincian" : `Rincian (${i.lines.length} baris)`}</button>}
          {open === i.id && <ul className="m-lines">{i.lines.map((l, n) => <li key={n}><span>{l.description}</span><span>{Number(l.quantity).toLocaleString("id-ID")} × {rupiah(l.unitPrice)} = {rupiah(l.total)}</span></li>)}</ul>}
          <div className="m-actions">
            {REJECT_ROLES.includes(home.role) && <button className="m-secondary" disabled={busy === i.id} onClick={() => void run(i, "reject")}>Tolak</button>}
            <button className="m-primary" disabled={busy === i.id} onClick={() => void run(i, i.action!)}>{busy === i.id ? "Memproses…" : i.actionLabel}</button>
          </div>
        </article>
      ))}
    </div>
  );
}
