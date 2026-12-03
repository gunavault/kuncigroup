import { z } from "zod";
import { definitions, masterDefinitions, type Field } from "./registry";
import { object, str, quantity } from "./shared";
import { validTaxId } from "./approval";
import { parseChecklistItems } from "./field-ops";
const wholeNumber = (value: unknown, label: string, min: number, max: number, required = false) => {
  const s = str(value).trim();
  if (!s) {
    if (required) throw new Error(`${label} wajib diisi.`);
    return null;
  }
  const n = Number(s);
  if (!Number.isInteger(n) || n < min || n > max)
    throw new Error(`${label} harus bilangan bulat ${min}–${max.toLocaleString("id-ID")}.`);
  return n;
};
export function validateFields(fields: Field[], input: unknown) {
  const data = object(input);
  for (const f of fields) {
    const value = data[f.key];
    if (
      f.required &&
      (value === undefined || value === null || str(value).trim() === "")
    )
      throw new Error(`${f.label} wajib diisi.`);
    if (value === undefined || value === null || value === "") continue;
    if (f.type === "number" && !Number.isFinite(Number(value)))
      throw new Error(`${f.label} harus angka.`);
    if (f.type === "date" && !z.iso.date().safeParse(value).success)
      throw new Error(`${f.label} harus tanggal valid.`);
    if (
      f.type === "datetime-local" &&
      Number.isNaN(new Date(str(value)).getTime())
    )
      throw new Error(`${f.label} harus waktu valid.`);
    if (f.options && !f.options.includes(str(value)))
      throw new Error(`${f.label} tidak valid.`);
    if (str(value).length > 12000)
      throw new Error(`${f.label} terlalu panjang.`);
  }
  return data;
}
export function validateModule(key: string, data: unknown) {
  const m = definitions.find((m) => m.key === key);
  if (!m || (!m.fields.length && !m.lines))
    throw new Error("Modul ini tidak menerima dokumen transaksi.");
  return validateFields(m.fields, data);
}
export function validateMaster(kind: string, data: unknown) {
  const m = masterDefinitions[kind];
  if (!m) throw new Error("Jenis master tidak valid.");
  const value = validateFields(m.fields, data);
  if (kind === "BOM") quantity(value.outputQuantity);
  if (kind === "PARTNER" && str(value.taxId).trim() && !validTaxId(value.taxId))
    throw new Error(
      "NPWP harus 15 atau 16 digit, atau NITKU 22 digit. Kosongkan bila belum ada.",
    );
  if (kind === "PARTNER" && value.pkp === true && !str(value.taxId).trim())
    throw new Error("Partner PKP wajib memiliki NPWP/NITKU.");
  if (kind === "EMPLOYEE") {
    const start = str(value.contractStart),
      end = str(value.contractEnd);
    if (start && end && end < start)
      throw new Error("Akhir kontrak mendahului mulai kontrak.");
    if (value.employmentStatus === "PKWT") {
      if (!end)
        throw new Error("PKWT wajib memiliki tanggal akhir kontrak (PP 35/2021).");
      if (start && Date.parse(end) - Date.parse(start) > 5 * 366 * 86400000)
        throw new Error(
          "Jangka waktu PKWT melebihi 5 tahun (PP 35/2021 Pasal 8). Tinjau status hubungan kerja.",
        );
    }
  }
  if (kind === "PRODUCT" && value.hazardClass && value.hazardClass !== "NONE" && str(value.sdsReference).trim().length < 3)
    throw new Error(
      "Bahan kimia berbahaya wajib memiliki referensi Lembar Data Keselamatan Bahan (LDKB/SDS) sesuai Kepmenaker 187/1999.",
    );
  if (kind === "AREA") {
    for (const [key, label, max] of [["requiredPersonnel", "Kebutuhan personel per sif", 1000], ["cleaningFrequency", "Frekuensi pembersihan per hari", 100]] as const)
      wholeNumber(value[key], label, 0, max);
    if (str(value.sizeM2).trim() && !(Number(value.sizeM2) >= 0 && Number(value.sizeM2) <= 10000000))
      throw new Error("Luas area harus angka 0–10.000.000 m².");
    if (str(value.targetScore).trim() && !(Number(value.targetScore) > 0 && Number(value.targetScore) <= 100))
      throw new Error("Target skor inspeksi harus lebih dari 0 dan paling tinggi 100%.");
  }
  if (kind === "CHECKLIST") parseChecklistItems(value.items);
  if (kind === "ISSUE_CATEGORY") {
    const response = wholeNumber(value.responseMinutes, "Target respons (menit)", 1, 43200, true)!,
      resolution = wholeNumber(value.resolutionMinutes, "Target penyelesaian (menit)", 1, 525600, true)!;
    if (resolution < response)
      throw new Error("Target penyelesaian tidak boleh lebih cepat dari target respons.");
  }
  if (kind === "REPORT_TYPE") wholeNumber(value.dueDays, "Batas kirim (hari)", 0, 60, true);
  if (kind === "MANPOWER_PLAN") {
    wholeNumber(value.requiredCount, "Jumlah personel dibutuhkan", 1, 10000, true);
    if (str(value.validFrom) && str(value.validTo) && str(value.validTo) < str(value.validFrom))
      throw new Error("Akhir masa formasi mendahului tanggal mulai.");
  }
  if (kind === "STOCK_LIMIT") {
    const min = quantityOrZero(value.minimum, "Stok minimum"),
      max = str(value.maximum).trim() ? quantityOrZero(value.maximum, "Stok maksimum") : null;
    if (max !== null && max < min) throw new Error("Stok maksimum tidak boleh lebih kecil dari stok minimum.");
  }
  if (kind === "PURCHASE_QUOTA") {
    if (quantity(str(value.maxQuantity)) <= 0n)
      throw new Error("Kuantitas maksimum kuota harus lebih dari nol.");
    if (
      str(value.startDate) &&
      str(value.endDate) &&
      str(value.endDate) < str(value.startDate)
    )
      throw new Error("Akhir masa kuota mendahului tanggal mulai.");
  }
  for (const key of ["cost", "salePrice", "contractValue", "reorder"])
    if (
      value[key] !== undefined &&
      value[key] !== null &&
      value[key] !== "" &&
      !/^\d{1,13}(\.\d{1,3})?$/.test(str(value[key]))
    )
      throw new Error(
        "Nilai master harus angka positif dengan maksimal 3 desimal.",
      );
  if (
    value.slaTarget !== undefined &&
    value.slaTarget !== "" &&
    (Number(value.slaTarget) < 0 || Number(value.slaTarget) > 100)
  )
    throw new Error("Target SLA harus 0-100.");
  if (value.startAt && value.dueDate && str(value.dueDate) < str(value.startAt))
    throw new Error("Akhir kontrak mendahului tanggal mulai.");
  return value;
}
/** Non-negative quantity with at most 3 decimals, in thousandths. */
function quantityOrZero(value: unknown, label: string) {
  const s = str(value).trim();
  if (!/^\d{1,12}(\.\d{1,3})?$/.test(s)) throw new Error(`${label} harus angka ≥ 0 dengan maksimal 3 desimal.`);
  const [a, b = ""] = s.split(".");
  return BigInt(a) * 1000n + BigInt(b.padEnd(3, "0"));
}
export function distanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
) {
  const r = 6371000,
    toRad = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(toRad(lat2 - lat1) / 2) ** 2 +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(toRad(lon2 - lon1) / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
