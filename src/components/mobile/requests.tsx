"use client";
import { useState } from "react";
import { act, rupiah, statusLabel, statusTone, useMobile } from "./shell";

/** Phone photos above 1.5 MB are resized to 1600 px JPEG so the receipt fits the 5 MB upload limit. */
async function shrink(file: File): Promise<File> {
  if (!/^image\/(jpeg|png)$/.test(file.type) || file.size < 1.5 * 1024 * 1024) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Foto gagal diproses."))), "image/jpeg", 0.82));
  return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" });
}
const plusDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const money = (v: string) => /^\d{1,13}(\.\d{1,2})?$/.test(v.trim()) && Number(v) > 0;

/** Self-service requests for the linked employee: cash advance and expense claim with a receipt photo. */
export function RequestsView() {
  const { company, home, reload, notify } = useMobile();
  const employee = home.employee;
  const [tab, setTab] = useState<"advance" | "expense">("advance"), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [advance, setAdvance] = useState({ purpose: "", amount: "", dueDate: plusDays(home.today, 7) });
  const [expense, setExpense] = useState({ description: "", amount: "", notes: "", advanceId: "" }), [file, setFile] = useState<File | null>(null);
  if (!employee) return <p className="note">Akun ini belum terhubung ke data karyawan. Minta HR mengisi “ID akun pengguna” pada master karyawan Anda.</p>;
  const branchId = employee.branchId ?? home.branches[0]?.id ?? null;
  async function submitDraft(record: unknown, label: string) {
    const saved = await act<{ id: string; version: number; number: string }>("record", company, record);
    await act("transition", company, { id: saved.id, companyId: company, version: saved.version, action: "submit" });
    notify(`${label} ${saved.number} diajukan untuk persetujuan.`);
    reload();
  }
  async function sendAdvance() {
    if (advance.purpose.trim().length < 5) return setError("Tujuan penggunaan minimal 5 karakter.");
    if (!money(advance.amount)) return setError("Nilai kasbon harus angka positif (maksimal 2 desimal).");
    setBusy(true); setError("");
    try {
      await submitDraft({ companyId: company, branchId, module: "cash-advance", title: `Kasbon ${employee!.name}: ${advance.purpose.trim().slice(0, 80)}`, date: home.today, data: { employeeId: employee!.id, dueDate: advance.dueDate, purpose: advance.purpose.trim() }, lines: [{ description: advance.purpose.trim().slice(0, 500), quantity: "1", unitPrice: advance.amount.trim(), data: {} }] }, "Kasbon");
      setAdvance({ purpose: "", amount: "", dueDate: plusDays(home.today, 7) });
    } catch (e) { setError(e instanceof Error ? e.message : "Pengajuan gagal."); } finally { setBusy(false); }
  }
  async function sendExpense() {
    if (expense.description.trim().length < 3) return setError("Uraian biaya minimal 3 karakter.");
    if (!money(expense.amount)) return setError("Nilai biaya harus angka positif (maksimal 2 desimal).");
    if (!file) return setError("Lampirkan foto/PDF bukti biaya.");
    setBusy(true); setError("");
    try {
      const form = new FormData();
      form.set("companyId", company);
      form.set("file", await shrink(file));
      const r = await fetch("/api/files", { method: "POST", body: form });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error ?? "Unggah bukti gagal.");
      await submitDraft({ companyId: company, branchId, module: "expenses", title: `Klaim biaya ${employee!.name}: ${expense.description.trim().slice(0, 80)}`, date: home.today, data: { employeeId: employee!.id, attachmentId: b.id, notes: expense.notes.trim(), ...(expense.advanceId.trim() ? { advanceId: expense.advanceId.trim() } : {}) }, lines: [{ description: expense.description.trim().slice(0, 500), quantity: "1", unitPrice: expense.amount.trim(), data: {} }] }, "Klaim biaya");
      setExpense({ description: "", amount: "", notes: "", advanceId: "" }); setFile(null);
    } catch (e) { setError(e instanceof Error ? e.message : "Pengajuan gagal."); } finally { setBusy(false); }
  }
  const mine = home.mine.filter((m) => ["cash-advance", "expenses"].includes(m.module));
  return (
    <div className="m-stack">
      <section className="m-hello"><h1>Pengajuan</h1><p>{employee.name}</p></section>
      <div className="m-tabs" role="tablist" aria-label="Jenis pengajuan">
        <button role="tab" aria-selected={tab === "advance"} className={tab === "advance" ? "active" : ""} onClick={() => { setTab("advance"); setError(""); }}>Kasbon</button>
        <button role="tab" aria-selected={tab === "expense"} className={tab === "expense" ? "active" : ""} onClick={() => { setTab("expense"); setError(""); }}>Klaim biaya</button>
      </div>
      {tab === "advance" ? (
        <form className="m-card m-form" aria-label="Pengajuan kasbon" onSubmit={(e) => { e.preventDefault(); void sendAdvance(); }}>
          <label>Tujuan penggunaan<textarea required minLength={5} maxLength={500} value={advance.purpose} onChange={(e) => setAdvance({ ...advance, purpose: e.target.value })} placeholder="Mis. pembelian chemical darurat site A" /></label>
          <label>Nilai kasbon (Rp)<input inputMode="decimal" required value={advance.amount} onChange={(e) => setAdvance({ ...advance, amount: e.target.value.replace(",", ".") })} placeholder="500000" /></label>
          <label>Batas pertanggungjawaban<input type="date" required min={home.today} value={advance.dueDate} onChange={(e) => setAdvance({ ...advance, dueDate: e.target.value })} /></label>
          <small className="m-note">Satu pemegang hanya boleh memiliki satu kasbon terbuka sampai dipertanggungjawabkan.</small>
          {error && <p className="alert" role="alert">{error}</p>}
          <button className="m-primary" disabled={busy}>{busy ? "Mengajukan…" : "Ajukan kasbon"}</button>
        </form>
      ) : (
        <form className="m-card m-form" aria-label="Klaim biaya" onSubmit={(e) => { e.preventDefault(); void sendExpense(); }}>
          <label>Uraian biaya<input required minLength={3} maxLength={500} value={expense.description} onChange={(e) => setExpense({ ...expense, description: e.target.value })} placeholder="Mis. ongkos kirim sampel" /></label>
          <label>Nilai (Rp)<input inputMode="decimal" required value={expense.amount} onChange={(e) => setExpense({ ...expense, amount: e.target.value.replace(",", ".") })} placeholder="150000" /></label>
          <label>Foto / PDF bukti<input type="file" accept="image/jpeg,image/png,application/pdf" capture="environment" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          {file && <small className="m-note">{file.name} · {(file.size / 1024 / 1024).toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB{file.size > 1.5 * 1024 * 1024 ? " · akan diperkecil otomatis" : ""}</small>}
          <label>Nomor kasbon (opsional)<input value={expense.advanceId} onChange={(e) => setExpense({ ...expense, advanceId: e.target.value })} placeholder="Bila klaim menyelesaikan kasbon" /></label>
          <label>Keterangan<textarea maxLength={1000} value={expense.notes} onChange={(e) => setExpense({ ...expense, notes: e.target.value })} /></label>
          {error && <p className="alert" role="alert">{error}</p>}
          <button className="m-primary" disabled={busy}>{busy ? "Mengunggah & mengajukan…" : "Ajukan klaim biaya"}</button>
        </form>
      )}
      <section className="m-card" aria-label="Pengajuan saya">
        <h2>Pengajuan saya</h2>
        {mine.length ? <ul className="m-list">{mine.map((m) => <li key={m.id}><div><strong>{m.number}</strong><small>{m.moduleName} · {m.date}</small></div><div><span className={`badge ${statusTone[m.status] ?? "neutral"}`}>{statusLabel[m.status] ?? m.status}</span><small>{rupiah(m.amount)}</small></div></li>)}</ul> : <p className="empty">Belum ada pengajuan.</p>}
      </section>
    </div>
  );
}
