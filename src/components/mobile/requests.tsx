"use client";
import { useEffect, useState } from "react";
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

type IssueOptions = {
  categories: { id: string; code: string; name: string; responseMinutes: number | null; resolutionMinutes: number | null }[];
  projects: { id: string; code: string; name: string; branchId: string | null }[];
  areas: { id: string; code: string; name: string; projectId: string }[];
  defaultProjectId: string | null;
};
/** Local WIB time for a datetime-local input. */
const nowWib = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 16);

/** Self-service requests for the linked employee: cash advance, expense claim with a receipt photo, and issue reports. */
export function RequestsView() {
  const { company, home, reload, notify } = useMobile();
  const employee = home.employee;
  const [tab, setTab] = useState<"advance" | "expense" | "issue">("advance"), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [options, setOptions] = useState<IssueOptions | null>(null);
  const [issue, setIssue] = useState({ categoryId: "", priority: "MEDIUM", source: "", projectId: "", areaId: "", reportedAt: nowWib(), description: "" }), [issueFile, setIssueFile] = useState<File | null>(null);
  useEffect(() => {
    if (tab !== "issue" || options) return;
    fetch(`/api/operations?view=mobile-issue-options&company=${encodeURIComponent(company)}`, { cache: "no-store" })
      .then(async (r) => { const b = await r.json(); if (!r.ok) throw new Error(b.error ?? "Pilihan issue belum tersedia."); return b as IssueOptions; })
      .then((b) => { setOptions(b); setIssue((i) => ({ ...i, projectId: i.projectId || b.defaultProjectId || "" })); })
      .catch((e) => setError(e instanceof Error ? e.message : "Pilihan issue belum tersedia."));
  }, [tab, options, company]);
  const [advance, setAdvance] = useState({ purpose: "", amount: "", dueDate: plusDays(home.today, 7) });
  const [expense, setExpense] = useState({ description: "", amount: "", notes: "", advanceId: "" }), [file, setFile] = useState<File | null>(null);
  if (!employee) return <p className="note">Akun ini belum terhubung ke data karyawan. Minta HR mengisi “ID akun pengguna” pada master karyawan Anda.</p>;
  const branchId = employee.branchId ?? home.branches[0]?.id ?? null;
  async function submitDraft(record: unknown, label: string) {
    const saved = await act<{ id: string; version: number; number: string }>("record", company, record);
    await act("transition", company, { id: saved.id, companyId: company, version: saved.version, action: "submit" });
    notify(`${label} ${saved.number} ${label === "Issue" ? "dilaporkan dan menunggu penanganan" : "diajukan untuk persetujuan"}.`);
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
  async function sendIssue() {
    if (!issue.categoryId || !issue.projectId || !issue.source) return setError("Pilih kategori, sumber laporan dan proyek/site.");
    if (issue.description.trim().length < 10) return setError("Uraian issue minimal 10 karakter.");
    setBusy(true); setError("");
    try {
      let attachmentId: string | undefined;
      if (issueFile) {
        const form = new FormData();
        form.set("companyId", company);
        form.set("file", await shrink(issueFile));
        const r = await fetch("/api/files", { method: "POST", body: form });
        const b = await r.json();
        if (!r.ok) throw new Error(b.error ?? "Unggah foto gagal.");
        attachmentId = b.id;
      }
      const project = options?.projects.find((p) => p.id === issue.projectId);
      const branchId = project?.branchId ?? employee!.branchId ?? home.branches[0]?.id ?? null;
      await submitDraft({ companyId: company, branchId, module: "issues", title: `Issue: ${issue.description.trim().slice(0, 80)}`, date: issue.reportedAt.slice(0, 10), data: { projectId: issue.projectId, ...(issue.areaId ? { areaId: issue.areaId } : {}), categoryId: issue.categoryId, priority: issue.priority, source: issue.source, reportedAt: issue.reportedAt, reporterName: employee!.name, description: issue.description.trim(), ...(attachmentId ? { attachmentId } : {}) }, lines: [] }, "Issue");
      setIssue((i) => ({ ...i, areaId: "", description: "", reportedAt: nowWib() })); setIssueFile(null);
    } catch (e) { setError(e instanceof Error ? e.message : "Laporan issue gagal."); } finally { setBusy(false); }
  }
  const mine = home.mine.filter((m) => ["cash-advance", "expenses", "issues"].includes(m.module));
  const category = options?.categories.find((c) => c.id === issue.categoryId);
  return (
    <div className="m-stack">
      <section className="m-hello"><h1>Pengajuan</h1><p>{employee.name}</p></section>
      <div className="m-tabs" role="tablist" aria-label="Jenis pengajuan">
        <button role="tab" aria-selected={tab === "advance"} className={tab === "advance" ? "active" : ""} onClick={() => { setTab("advance"); setError(""); }}>Kasbon</button>
        <button role="tab" aria-selected={tab === "expense"} className={tab === "expense" ? "active" : ""} onClick={() => { setTab("expense"); setError(""); }}>Klaim biaya</button>
        <button role="tab" aria-selected={tab === "issue"} className={tab === "issue" ? "active" : ""} onClick={() => { setTab("issue"); setError(""); }}>Lapor issue</button>
      </div>
      {tab === "issue" ? (
        <form className="m-card m-form" aria-label="Lapor issue" onSubmit={(e) => { e.preventDefault(); void sendIssue(); }}>
          {!options && !error && <p className="m-note">Memuat pilihan…</p>}
          {options && !options.categories.length && <p className="m-note">Kategori issue belum diatur. Minta administrator mengisi master Kategori issue / keluhan.</p>}
          <label>Kategori<select required value={issue.categoryId} onChange={(e) => setIssue({ ...issue, categoryId: e.target.value })}><option value="">Pilih kategori</option>{options?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          {category && <small className="m-note">Target respons {category.responseMinutes ?? "—"} menit · selesai {category.resolutionMinutes ?? "—"} menit</small>}
          <label>Sumber laporan<select required value={issue.source} onChange={(e) => setIssue({ ...issue, source: e.target.value })}><option value="">Pilih sumber</option><option value="CLIENT">Keluhan klien / pengguna gedung</option><option value="INTERNAL">Temuan internal</option><option value="INSPECTION">Temuan inspeksi area</option></select></label>
          <label>Prioritas<select value={issue.priority} onChange={(e) => setIssue({ ...issue, priority: e.target.value })}><option value="LOW">Rendah</option><option value="MEDIUM">Sedang</option><option value="HIGH">Tinggi</option><option value="CRITICAL">Kritis</option></select></label>
          <label>Proyek / site<select required value={issue.projectId} onChange={(e) => setIssue({ ...issue, projectId: e.target.value, areaId: "" })}><option value="">Pilih proyek</option>{options?.projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></label>
          <label>Area (opsional)<select value={issue.areaId} onChange={(e) => setIssue({ ...issue, areaId: e.target.value })}><option value="">Tanpa area</option>{options?.areas.filter((a) => a.projectId === issue.projectId).map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}</select></label>
          <label>Waktu laporan diterima (WIB)<input type="datetime-local" required max={nowWib()} value={issue.reportedAt} onChange={(e) => setIssue({ ...issue, reportedAt: e.target.value })} /></label>
          <label>Uraian issue<textarea required minLength={10} maxLength={2000} value={issue.description} onChange={(e) => setIssue({ ...issue, description: e.target.value })} placeholder="Mis. toilet lantai 2 kotor dan berbau" /></label>
          <label>Foto (opsional)<input type="file" accept="image/jpeg,image/png" capture="environment" onChange={(e) => setIssueFile(e.target.files?.[0] ?? null)} /></label>
          {issueFile && <small className="m-note">{issueFile.name}{issueFile.size > 1.5 * 1024 * 1024 ? " · akan diperkecil otomatis" : ""}</small>}
          {error && <p className="alert" role="alert">{error}</p>}
          <button className="m-primary" disabled={busy || !options}>{busy ? "Mengirim…" : "Laporkan issue"}</button>
        </form>
      ) : tab === "advance" ? (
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
        {mine.length ? <ul className="m-list">{mine.map((m) => <li key={m.id}><div><strong>{m.number}</strong><small>{m.moduleName} · {m.date}</small></div><div><span className={`badge ${statusTone[m.status] ?? "neutral"}`}>{statusLabel[m.status] ?? m.status}</span><small>{m.module === "issues" ? "Issue" : rupiah(m.amount)}</small></div></li>)}</ul> : <p className="empty">Belum ada pengajuan.</p>}
      </section>
    </div>
  );
}
