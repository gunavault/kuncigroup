"use client";
import { useState, useEffect, useRef } from "react";
import { X, Plus, Trash2, Paperclip, Loader2, Save } from "lucide-react";
import { Button } from "./ui/button";
import {
  definitions,
  masterDefinitions,
  type Field,
} from "@/lib/operations/registry";
import { parseChecklistItems, inspectionScore } from "@/lib/operations/field-rules";
export type Master = {
  id: string;
  companyId: string;
  branchId: string | null;
  kind: string;
  code: string;
  name: string;
  active: boolean;
  data: Record<string, unknown>;
  sourceFileId?: string | null;
};
export type RecordData = {
  id: string;
  companyId: string;
  branchId: string | null;
  module: string;
  number: string;
  title: string;
  date: string;
  status: string;
  version: number;
  amount: string;
  settled: string;
  data: Record<string, unknown>;
  actorId: string;
  approvedBy?: string | null;
  sourceFileId?: string | null;
  sourceRow?: string | null;
  lines: {
    id?: string;
    productId: string | null;
    description: string;
    quantity: string;
    unitPrice: string;
    total: string;
    data: Record<string, unknown>;
  }[];
};
export type Branch = {
  id: string;
  code: string;
  name: string;
  address: string;
  latitude: string | null;
  longitude: string | null;
  radius: number;
};
type LinkableOrder = { number: string; title: string; date: string; partnerId: string };
/** PO number for 3-way matching, suggesting approved POs of the selected supplier. */
function OrderNumberInput({ companyId, partnerId, value, onChange }: { companyId: string; partnerId: string; value: string; onChange: (v: string) => void }) {
  const [orders, setOrders] = useState<LinkableOrder[]>([]);
  useEffect(() => {
    const c = new AbortController();
    fetch(`/api/operations?company=${encodeURIComponent(companyId)}&view=three-way&linkable=1`, { signal: c.signal, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { orders: [] }))
      .then((b) => setOrders(b.orders ?? []))
      .catch(() => {});
    return () => c.abort();
  }, [companyId]);
  const list = orders.filter((o) => !partnerId || o.partnerId === partnerId);
  return (
    <>
      <input list="linkable-orders" value={value} placeholder="Ketik atau pilih nomor PO" onChange={(e) => onChange(e.target.value.trim())} />
      <datalist id="linkable-orders">
        {list.map((o) => <option key={o.number} value={o.number}>{`${o.date} · ${o.title}`}</option>)}
      </datalist>
    </>
  );
}
export function Fields({
  fields,
  values,
  onChange,
  masters,
  companyId,
}: {
  fields: Field[];
  values: Record<string, unknown>;
  onChange: (key: string, value: unknown) => void;
  masters: Master[];
  companyId: string;
}) {
  const [uploading, setUploading] = useState(false),
    [error, setError] = useState("");
  return (
    <>
      {fields.map((f) => f.key === "checklistResults" ? (
        // A group, not a <label>: clicks on item text must not activate the first button.
        <div key={f.key} className="full-width field-group" role="group" aria-label={f.label}>
          <span className="field-group-label">{f.label}</span>
          <ChecklistResults
            value={values[f.key]}
            areaId={String(values.areaId ?? "")}
            masters={masters}
            onChange={(v) => onChange(f.key, v)}
          />
          {f.hint && <small>{f.hint}</small>}
        </div>
      ) : (
        <label
          key={f.key}
          className={f.type === "textarea" ? "full-width" : ""}
        >
          {f.label}
          {f.required ? " *" : ""}
          {f.key === "ingredients" ? (
            <IngredientsEditor
              value={String(values[f.key] ?? "")}
              masters={masters}
              onChange={(v) => onChange(f.key, v)}
            />
          ) : f.key === "attachmentId" ? (
            <>
              <input
                type="file"
                accept="application/pdf,image/png,image/jpeg"
                disabled={uploading}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setUploading(true);
                  setError("");
                  try {
                    const form = new FormData();
                    form.set("companyId", companyId);
                    form.set("file", file);
                    const r = await fetch("/api/files", {
                      method: "POST",
                      body: form,
                    });
                    const b = await r.json();
                    if (!r.ok) throw new Error(b.error);
                    onChange(f.key, b.id);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "Unggah gagal");
                  } finally {
                    setUploading(false);
                  }
                }}
              />
              <small>
                {uploading
                  ? "Mengunggah…"
                  : values[f.key]
                    ? "Bukti tersimpan: " + String(values[f.key])
                    : "PDF, JPEG, PNG · maks. 5 MB"}
              </small>
              {error && <span className="text-error">{error}</span>}
            </>
          ) : f.key === "orderNumber" ? (
            <OrderNumberInput
              companyId={companyId}
              partnerId={String(values.partnerId ?? "")}
              value={String(values[f.key] ?? "")}
              onChange={(v) => onChange(f.key, v)}
            />
          ) : f.master ? (
            <select
              required={f.required}
              value={String(values[f.key] ?? "")}
              onChange={(e) => onChange(f.key, e.target.value)}
            >
              <option value="">Pilih {f.label.toLowerCase()}</option>
              {masters
                .filter((m) => m.kind === f.master && m.active)
                // Areas are offered for the selected project only.
                .filter((m) => f.master !== "AREA" || !values.projectId || m.data.projectId === values.projectId)
                .map((m) => (
                  <option value={m.id} key={m.id}>
                    {m.code} · {m.name}
                  </option>
                ))}
            </select>
          ) : f.type === "select" ? (
            <select
              required={f.required}
              value={String(values[f.key] ?? "")}
              onChange={(e) => onChange(f.key, e.target.value)}
            >
              <option value="">Pilih…</option>
              {f.options?.map((v) => (
                <option key={v} value={v}>{f.labels?.[v] ?? v}</option>
              ))}
            </select>
          ) : f.type === "textarea" ? (
            <textarea
              required={f.required}
              rows={3}
              value={String(values[f.key] ?? "")}
              onChange={(e) => onChange(f.key, e.target.value)}
            />
          ) : f.type === "checkbox" ? (
            <input
              type="checkbox"
              checked={Boolean(values[f.key])}
              onChange={(e) => onChange(f.key, e.target.checked)}
            />
          ) : (
            <input
              required={f.required}
              type={f.type ?? "text"}
              step={f.type === "number" ? "any" : undefined}
              value={
                f.type === "datetime-local" &&
                String(values[f.key] ?? "").endsWith("Z")
                  ? new Date(
                      new Date(String(values[f.key])).getTime() + 7 * 3600000,
                    )
                      .toISOString()
                      .slice(0, 16)
                  : String(values[f.key] ?? "")
              }
              onChange={(e) => onChange(f.key, e.target.value)}
            />
          )}{" "}
          {f.hint && <small>{f.hint}</small>}
        </label>
      ))}
    </>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.querySelector<HTMLElement>("input,select,button")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const list = Array.from(
          ref.current?.querySelectorAll<HTMLElement>(
            "input:not(:disabled),select:not(:disabled),textarea:not(:disabled),button:not(:disabled),a[href]",
          ) ?? [],
        );
        if (e.shiftKey && document.activeElement === list[0]) {
          e.preventDefault();
          list.at(-1)?.focus();
        } else if (!e.shiftKey && document.activeElement === list.at(-1)) {
          e.preventDefault();
          list[0]?.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);
  return (
    <div className="modal-backdrop">
      <section
        ref={ref}
        className="modal ops-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="panel-heading">
          <div>
            <span className="eyebrow">KUNCI GROUP · WORKSPACE</span>
            <h2>{title}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Tutup">
            <X size={20} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
const today = () =>
  new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
/**
 * A Quality document is either a scored area inspection or a material/lot check: show only the fields of
 * the chosen kind (manual points only when the area type has no master checklist).
 */
function visibleFields(module: string, fields: Field[], data: Record<string, unknown>, masters: Master[]) {
  if (module !== "quality") return fields;
  const areaId = String(data.areaId ?? "");
  if (!areaId) return fields.filter((f) => !["checklistResults", "totalPoints", "passedPoints", "inspectionBy"].includes(f.key));
  const area = masters.find((m) => m.id === areaId);
  const lists = masters.filter((m) => m.kind === "CHECKLIST" && m.active);
  const template = Boolean(area) && lists.some((m) => m.data.areaType === area!.data.areaType || m.data.areaType === "GENERAL");
  return fields.filter((f) => !["lotId", "temperature", "minimum", "maximum", "result"].includes(f.key) && !(template && ["totalPoints", "passedPoints"].includes(f.key)));
}
export function RecordEditor({
  module,
  record,
  companyId,
  branchId,
  branches,
  masters,
  onClose,
  onSubmit,
  initialData,
}: {
  module: string;
  record?: RecordData | null;
  companyId: string;
  branchId?: string;
  branches: Branch[];
  masters: Master[];
  onClose: () => void;
  onSubmit: (data: unknown) => Promise<void>;
  initialData?: Record<string, unknown>;
}) {
  const def = definitions.find((m) => m.key === module)!;
  const [title, setTitle] = useState(record?.title ?? ""),
    [date, setDate] = useState(record?.date.slice(0, 10) ?? today()),
    [branch, setBranch] = useState(record?.branchId ?? branchId ?? ""),
    [data, setData] = useState<Record<string, unknown>>({
      ...initialData,
      ...record?.data,
    }),
    [lines, setLines] = useState(
      record?.lines.map((l) => ({ ...l, productId: l.productId ?? "" })) ?? [
        {
          productId: "",
          description: "",
          quantity: "1",
          unitPrice: "0",
          total: "0",
          data: {},
        },
      ],
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const field = (k: string, v: unknown) => setData((d) => ({ ...d, [k]: v }));
  const subtotal = lines.reduce(
    (s, l) => s + Number(l.quantity || 0) * Number(l.unitPrice || 0),
    0,
  );
  const updateLine = (i: number, key: string, value: unknown) =>
    setLines((ls) => ls.map((l, j) => (i === j ? { ...l, [key]: value } : l)));
  return (
    <Modal
      title={`${record ? "Edit" : "Buat"} · ${def.name}`}
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            // Values typed in fields that are hidden for this kind of document are not sent.
            const shown = new Set(visibleFields(module, def.fields, data, masters).map((f) => f.key));
            await onSubmit({
              id: record?.id,
              version: record?.version,
              companyId,
              branchId: branch || null,
              module,
              title,
              date,
              data: Object.fromEntries(Object.entries(data).filter(([k]) => shown.has(k) || !def.fields.some((f) => f.key === k))),
              lines: def.lines
                ? lines.map((l) => ({
                    ...l,
                    productId: l.productId || undefined,
                  }))
                : [],
            });
            onClose();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Simpan gagal");
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="form-grid">
          <label>
            Judul / uraian *
            <input
              minLength={3}
              maxLength={250}
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            Tanggal transaksi *
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label>
            Cabang / lokasi
            <select value={branch} onChange={(e) => setBranch(e.target.value)}>
              <option value="">Perusahaan / kantor pusat</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <Fields
            fields={visibleFields(module, def.fields, data, masters)}
            values={data}
            onChange={field}
            masters={masters}
            companyId={companyId}
          />
          {module === "attendances" && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (!navigator.geolocation) {
                  setError("GPS tidak didukung browser.");
                  return;
                }
                navigator.geolocation.getCurrentPosition(
                  (p) => {
                    setData((d) => ({
                      ...d,
                      latitude: String(p.coords.latitude),
                      longitude: String(p.coords.longitude),
                      accuracy: String(Math.ceil(p.coords.accuracy)),
                      checkIn: new Date(Date.now() + 7 * 3600000)
                        .toISOString()
                        .slice(0, 16),
                    }));
                  },
                  (e) => setError(e.message),
                  { enableHighAccuracy: true, timeout: 20000 },
                );
              }}
            >
              Ambil lokasi GPS saat ini
            </Button>
          )}
          {module === "purchase" &&
            ["RECEIPT", "BILL"].includes(String(data.documentType ?? "")) && (
              <Button
                type="button"
                variant="outline"
                disabled={!data.orderNumber}
                onClick={async () => {
                  setError("");
                  try {
                    const r = await fetch(
                      `/api/operations?company=${encodeURIComponent(companyId)}&view=three-way&order=${encodeURIComponent(String(data.orderNumber))}`,
                      { cache: "no-store" },
                    );
                    const b = await r.json();
                    if (!r.ok) throw new Error(b.error);
                    const receipt = data.documentType === "RECEIPT";
                    const rows = (
                      b.lines as {
                        productId: string | null;
                        description: string;
                        unitPrice: string;
                        toReceive: number;
                        toBill: number;
                      }[]
                    ).filter((l) => (receipt ? l.toReceive : l.toBill) > 0);
                    if (!rows.length)
                      throw new Error(
                        receipt
                          ? "Semua barang PO sudah diterima."
                          : "Tidak ada barang diterima yang belum ditagih.",
                      );
                    setLines(
                      rows.map((l) => ({
                        productId: l.productId ?? "",
                        description: l.description,
                        quantity: String(receipt ? l.toReceive : l.toBill),
                        unitPrice: l.unitPrice,
                        total: "0",
                        data: {},
                      })) as typeof lines,
                    );
                    setData((d) => ({
                      ...d,
                      partnerId: d.partnerId || b.order.partnerId,
                      warehouseId: d.warehouseId || b.order.warehouseId,
                    }));
                    if (!branch && b.order.branchId) setBranch(b.order.branchId);
                    if (!title)
                      setTitle(`${receipt ? "Penerimaan barang" : "Tagihan"} ${b.order.number}`);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "PO tidak dapat dibaca");
                  }
                }}
              >
                Salin sisa baris dari PO
              </Button>
            )}
          {record?.status === "IMPORTED" && (
            <label className="full-width">
              Catatan verifikasi sumber *
              <textarea
                required
                minLength={10}
                value={String(data.reviewNote ?? "")}
                onChange={(e) => field("reviewNote", e.target.value)}
                placeholder="Jelaskan hasil pemeriksaan tanggal, jumlah, pihak, dan referensi sumber."
              />
            </label>
          )}
        </div>
        {def.lines && (
          <>
            <div className="table-scroll">
              <table className="ops-line-table">
                <thead>
                  <tr>
                    <th>Barang / jasa</th>
                    <th>Uraian</th>
                    <th>Kuantitas</th>
                    <th>Harga satuan</th>
                    <th>Lot / kedaluwarsa</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={i}>
                      <td>
                        <select
                          aria-label={`Produk ${i + 1}`}
                          value={l.productId ?? ""}
                          onChange={(e) => {
                            const p = masters.find(
                              (m) => m.id === e.target.value,
                            );
                            setLines((ls) =>
                              ls.map((line, j) =>
                                j === i
                                  ? {
                                      ...line,
                                      productId: e.target.value,
                                      description: p?.name ?? line.description,
                                      unitPrice: String(
                                        p?.data[
                                          module === "purchase" ||
                                          module === "inventory"
                                            ? "cost"
                                            : "salePrice"
                                        ] ?? "0",
                                      ),
                                    }
                                  : line,
                              ),
                            );
                          }}
                        >
                          <option value="">Uraian tanpa produk</option>
                          {masters
                            .filter((m) => m.kind === "PRODUCT" && m.active)
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.code} · {m.name}
                              </option>
                            ))}
                        </select>
                      </td>
                      <td>
                        <input
                          required
                          aria-label={`Uraian ${i + 1}`}
                          value={l.description}
                          onChange={(e) =>
                            updateLine(i, "description", e.target.value)
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          required
                          min="0.001"
                          step="0.001"
                          aria-label={`Kuantitas ${i + 1}`}
                          value={l.quantity}
                          onChange={(e) =>
                            updateLine(i, "quantity", e.target.value)
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          required
                          min="0"
                          step="0.01"
                          aria-label={`Harga ${i + 1}`}
                          value={l.unitPrice}
                          onChange={(e) =>
                            updateLine(i, "unitPrice", e.target.value)
                          }
                        />
                      </td>
                      <td>
                        <input
                          placeholder="Nomor lot"
                          aria-label={`Lot ${i + 1}`}
                          value={String(l.data.lotCode ?? "")}
                          onChange={(e) =>
                            updateLine(i, "data", {
                              ...l.data,
                              lotCode: e.target.value,
                            })
                          }
                        />
                        <input
                          type="date"
                          aria-label={`Kedaluwarsa ${i + 1}`}
                          value={String(l.data.expiresAt ?? "")}
                          onChange={(e) =>
                            updateLine(i, "data", {
                              ...l.data,
                              expiresAt: e.target.value,
                            })
                          }
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="icon-button"
                          disabled={lines.length === 1}
                          onClick={() =>
                            setLines((ls) => ls.filter((_, j) => j !== i))
                          }
                          aria-label={`Hapus baris ${i + 1}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="form-add">
              <Button
                type="button"
                variant="outline"
                disabled={lines.length >= 100}
                onClick={() =>
                  setLines((ls) => [
                    ...ls,
                    {
                      productId: "",
                      description: "",
                      quantity: "1",
                      unitPrice: "0",
                      total: "0",
                      data: {},
                    },
                  ])
                }
              >
                <Plus size={15} /> Tambah baris
              </Button>
              <span>
                Subtotal indikatif:{" "}
                <strong>
                  {subtotal.toLocaleString("id-ID", {
                    style: "currency",
                    currency: "IDR",
                  })}
                </strong>
              </span>
            </div>
          </>
        )}
        {error && (
          <div className="alert error" role="alert">
            {error}
          </div>
        )}
        <div className="panel-footer">
          <span className="muted">
            Draft → diajukan → disetujui → diposting
          </span>
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button disabled={busy}>
            {busy ? <Loader2 size={16} className="spin" /> : <Save size={16} />}{" "}
            Simpan draft
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function MasterEditor({
  kind,
  record,
  companyId,
  branches,
  masters,
  onClose,
  onSubmit,
}: {
  kind: string;
  record?: Master | null;
  companyId: string;
  branches: Branch[];
  masters: Master[];
  onClose: () => void;
  onSubmit: (d: unknown) => Promise<void>;
}) {
  const [code, setCode] = useState(record?.code ?? ""),
    [name, setName] = useState(record?.name ?? ""),
    [branch, setBranch] = useState(record?.branchId ?? ""),
    [data, setData] = useState<Record<string, unknown>>(record?.data ?? {}),
    [active, setActive] = useState(record?.active ?? true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <Modal
      title={`${record ? "Edit" : "Tambah"} · ${masterDefinitions[kind].label}`}
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await onSubmit({
              id: record?.id,
              companyId,
              kind,
              code,
              name,
              branchId: branch || null,
              active,
              data,
            });
            onClose();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Simpan gagal");
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="form-grid">
          <label>
            Kode *
            <input
              required
              maxLength={60}
              pattern="[A-Za-z0-9._/\-]+"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
          <label>
            Nama *
            <input
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Cabang
            <select value={branch} onChange={(e) => setBranch(e.target.value)}>
              <option value="">Master bersama perusahaan</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label className="inline-check">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />{" "}
            Aktif
          </label>
          <Fields
            fields={masterDefinitions[kind].fields}
            values={data}
            onChange={(k, v) => setData((d) => ({ ...d, [k]: v }))}
            masters={masters}
            companyId={companyId}
          />
        </div>
        {error && (
          <div className="alert error" role="alert">
            {error}
          </div>
        )}
        <div className="panel-footer">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button disabled={busy}>Simpan master</Button>
        </div>
      </form>
    </Modal>
  );
}

/** Pass/fail per item of the master checklist for the selected area's type (weights from the master). */
function ChecklistResults({
  value,
  areaId,
  masters,
  onChange,
}: {
  value: unknown;
  areaId: string;
  masters: Master[];
  onChange: (v: { item: string; pass: boolean }[]) => void;
}) {
  const area = masters.find((m) => m.id === areaId && m.kind === "AREA");
  if (!area) return <small>Pilih area untuk memuat butir checklist.</small>;
  const lists = masters.filter((m) => m.kind === "CHECKLIST" && m.active);
  const template =
    lists.find((m) => m.data.areaType === area.data.areaType) ??
    lists.find((m) => m.data.areaType === "GENERAL");
  if (!template)
    return <small>Belum ada master checklist untuk jenis area ini; isi total poin dan poin lulus secara manual.</small>;
  let items: { item: string; weight: number }[] = [];
  try {
    items = parseChecklistItems(template.data.items);
  } catch (e) {
    return <span className="text-error">{e instanceof Error ? e.message : "Checklist tidak valid."}</span>;
  }
  const current = Array.isArray(value) ? (value as { item: string; pass: boolean }[]) : [];
  const answer = (item: string) => current.find((r) => r.item.toLowerCase() === item.toLowerCase())?.pass;
  const set = (item: string, pass: boolean) =>
    onChange(
      items
        .map((i) => ({ item: i.item, pass: i.item === item ? pass : answer(i.item) }))
        .filter((r): r is { item: string; pass: boolean } => typeof r.pass === "boolean"),
    );
  const total = items.reduce((s, i) => s + i.weight, 0);
  const passed = items.reduce((s, i) => s + (answer(i.item) ? i.weight : 0), 0);
  const done = items.every((i) => typeof answer(i.item) === "boolean");
  return (
    <span className="checklist-results">
      <small>{template.code} · {template.name}</small>
      {items.map((i) => (
        <span className="checklist-row" key={i.item}>
          <span>
            {i.item}
            {i.weight > 1 ? <em> · bobot {i.weight}</em> : null}
          </span>
          <span className="checklist-choice" role="group" aria-label={i.item}>
            <button type="button" className={answer(i.item) === true ? "selected pass" : ""} aria-pressed={answer(i.item) === true} onClick={() => set(i.item, true)}>Lulus</button>
            <button type="button" className={answer(i.item) === false ? "selected fail" : ""} aria-pressed={answer(i.item) === false} onClick={() => set(i.item, false)}>Gagal</button>
          </span>
        </span>
      ))}
      <small>
        {done
          ? `Skor ${inspectionScore(total, passed).toLocaleString("id-ID")}% (${passed} dari ${total} poin). Hasil akhir dihitung ulang saat disimpan.`
          : `${items.filter((i) => typeof answer(i.item) === "boolean").length} dari ${items.length} butir dinilai.`}
      </small>
    </span>
  );
}
function IngredientsEditor({
  value,
  masters,
  onChange,
}: {
  value: string;
  masters: Master[];
  onChange: (v: string) => void;
}) {
  const rows = value
    ? value.split(/\r?\n/).map((v) => {
        const [id, n = "1"] = v.split("=");
        return { id: id.trim(), n: n.trim() };
      })
    : [{ id: "", n: "1" }];
  const update = (i: number, k: "id" | "n", v: string) =>
    onChange(
      rows
        .map((r, j) => (j === i ? { ...r, [k]: v } : r))
        .map((r) => r.id + "=" + r.n)
        .join("\n"),
    );
  return (
    <span className="ingredients-editor">
      {rows.map((r, i) => (
        <span className="ingredient-row" key={i}>
          <select
            aria-label={"Bahan " + (i + 1)}
            value={r.id}
            onChange={(e) => update(i, "id", e.target.value)}
            required
          >
            <option value="">Pilih bahan baku</option>
            {masters
              .filter((m) => m.kind === "PRODUCT" && m.data.type === "STOCK")
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {String(m.data.uom ?? "")}
                </option>
              ))}
          </select>
          <input
            aria-label={"Kuantitas bahan " + (i + 1)}
            type="number"
            step="0.001"
            min="0.001"
            required
            value={r.n}
            onChange={(e) => update(i, "n", e.target.value)}
          />
          <button
            type="button"
            className="icon-button"
            disabled={rows.length === 1}
            onClick={() =>
              onChange(
                rows
                  .filter((_, j) => j !== i)
                  .map((r) => r.id + "=" + r.n)
                  .join("\n"),
              )
            }
          >
            <Trash2 size={15} />
          </button>
        </span>
      ))}
      <Button
        type="button"
        variant="outline"
        onClick={() => onChange((value ? value + "\n" : "") + "=1")}
      >
        <Plus size={14} /> Tambah bahan
      </Button>
    </span>
  );
}
