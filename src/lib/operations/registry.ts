export type Field = {
  key: string;
  label: string;
  type?:
    | "text"
    | "date"
    | "datetime-local"
    | "number"
    | "select"
    | "checkbox"
    | "textarea";
  required?: boolean;
  options?: string[];
  /** Indonesian display labels for stored option codes. */
  labels?: Record<string, string>;
  master?: string;
  hint?: string;
};
export type ModuleDefinition = {
  key: string;
  name: string;
  subtitle: string;
  group: string;
  icon: string;
  color: string;
  fields: Field[];
  lines?: boolean;
  dependencies?: string[];
  integration?: string;
};
const f = (
  key: string,
  label: string,
  type: Field["type"] = "text",
  required = false,
  extra: Partial<Field> = {},
): Field => ({ key, label, type, required, ...extra });
/** Option codes with Indonesian labels shared by the monitoring masters and documents. */
const choice = (labels: Record<string, string>) => ({ options: Object.keys(labels), labels });
export const equipmentStatusLabels: Record<string, string> = {
  READY: "Siap pakai",
  NEEDS_SERVICE: "Perlu servis",
  UNDER_REPAIR: "Dalam perbaikan",
  DAMAGED: "Rusak",
  LOST: "Hilang",
  DISPOSED: "Dihapuskan",
};
export const areaTypeLabels: Record<string, string> = {
  LOBBY: "Lobi & resepsionis",
  TOILET: "Toilet & sanitasi",
  OFFICE: "Ruang kerja / kantor",
  PANTRY: "Pantry & dapur",
  CORRIDOR: "Koridor & tangga",
  PARKING: "Area parkir",
  OUTDOOR: "Luar ruang & taman",
  SPORTS: "Fasilitas olahraga / tribun",
  STORAGE: "Gudang & ruang servis",
  OTHER: "Lainnya",
};
export const issuePriorityLabels: Record<string, string> = { LOW: "Rendah", MEDIUM: "Sedang", HIGH: "Tinggi", CRITICAL: "Kritis" };
export const issueSourceLabels: Record<string, string> = {
  CLIENT: "Keluhan klien / pengguna gedung",
  INTERNAL: "Temuan internal",
  INSPECTION: "Temuan inspeksi area",
};
export const reportFrequencyLabels: Record<string, string> = { DAILY: "Harian", WEEKLY: "Mingguan (Senin–Minggu)", MONTHLY: "Bulanan" };
export const materialClassLabels: Record<string, string> = {
  CHEMICAL: "Chemical / bahan kimia",
  CONSUMABLE: "Consumable / bahan habis pakai",
  TOOL: "Alat kerja habis pakai",
  SPAREPART: "Suku cadang mesin",
  OTHER: "Lainnya",
};
export const clientCategoryLabels: Record<string, string> = {
  KUNCI_PROPERTY: "Kunci Properti",
  AGENT_PROPERTY: "Agen properti",
  NEW_RECOMMENDATION: "Baru / rekomendasi",
  MEMBER: "Member",
  EXISTING: "Klien existing",
  LANUD: "Lanud / instansi",
  COMPLIMENT: "Komplimen (tanpa tagihan)",
};
export const serviceTypeLabels: Record<string, string> = {
  GENERAL_CLEANING: "General cleaning",
  GC_ADD_ON: "General cleaning + add on",
  ADD_ON_DETAILING: "Add on / detailing",
  CARPET: "Cuci karpet",
  SOFA_MATTRESS: "Sofa & kasur",
  MAN_POWER: "Man power",
  AIRCRAFT: "Aircraft cleaning",
  CAR_POLISH: "Cuci poles mobil",
  SURVEY: "Survey",
  OTHER: "Lainnya",
};
export const jobStatusLabels: Record<string, string> = {
  NOT_STARTED: "Belum mulai",
  IN_PROGRESS: "Berjalan",
  WAITING: "Selesai, menunggu dokumen/proses",
  COMPLETED: "Selesai",
  CANCELED: "Dibatalkan",
};
/** Documents OPS hands over with a billing instruction (checked boxes of the GC monitoring sheet). */
export const jobDocumentLabels: Record<string, string> = {
  docChecklist: "GC ceklis",
  docJobReport: "Job report",
  docFuelForm: "Fuel form",
  docFuelRecap: "Fuel recap",
  docSo: "SO",
  docPhotos: "Dokumentasi",
};
export const hazardClassLabels: Record<string, string> = {
  NONE: "Tidak berbahaya",
  IRRITANT: "Iritan",
  CORROSIVE: "Korosif",
  FLAMMABLE: "Mudah terbakar",
  TOXIC: "Beracun",
  OXIDIZER: "Oksidator",
  OTHER: "Bahaya lain",
};
export const modules: ModuleDefinition[] = [
  {
    key: "discuss",
    name: "Discuss",
    subtitle: "Percakapan, notifikasi & tindak lanjut",
    group: "Kolaborasi",
    icon: "MessagesSquare",
    color: "purple",
    fields: [],
  },
  {
    key: "cash-advance",
    name: "Cash Advance",
    subtitle: "Pengajuan, pencairan & pertanggungjawaban",
    group: "Keuangan",
    icon: "Wallet",
    color: "orange",
    fields: [
      f("employeeId", "Pemegang kasbon", "select", true, {
        master: "EMPLOYEE",
      }),
      f("dueDate", "Batas pertanggungjawaban", "date", true),
      f("projectId", "Proyek", "select", false, { master: "PROJECT" }),
      f("purpose", "Tujuan penggunaan", "textarea", true),
    ],
    lines: true,
  },
  {
    key: "sales",
    name: "Sales",
    subtitle: "Kontrak, invoice & piutang pelanggan",
    group: "Komersial",
    icon: "TrendingUp",
    color: "blue",
    fields: [
      f("documentType", "Jenis dokumen", "select", false, {
        options: ["INVOICE", "ORDER", "QUOTATION"],
      }),
      f("partnerId", "Pelanggan", "select", true, { master: "PARTNER" }),
      f("projectId", "Proyek / kontrak", "select", false, {
        master: "PROJECT",
      }),
      f("dueDate", "Jatuh tempo", "date", true),
      f("warehouseId", "Gudang pengeluaran", "select", false, {
        master: "WAREHOUSE",
      }),
      f("taxPercent", "PPN efektif (%)", "number", false, {
        hint: "Diisi sesuai ketentuan transaksi; tidak diasumsikan otomatis.",
      }),
    ],
    lines: true,
    dependencies: ["accounting"],
  },
  {
    key: "dashboards",
    name: "Dashboards",
    subtitle: "Kinerja perusahaan, cabang & proyek",
    group: "Analitik",
    icon: "ChartNoAxesCombined",
    color: "teal",
    fields: [],
  },
  {
    key: "accounting",
    name: "Accounting",
    subtitle: "Jurnal, buku besar & tutup buku",
    group: "Keuangan",
    icon: "Landmark",
    color: "teal",
    fields: [],
  },
  {
    key: "purchase",
    name: "Purchase",
    subtitle: "Tagihan pemasok & penerimaan barang",
    group: "Komersial",
    icon: "ShoppingCart",
    color: "blue",
    fields: [
      f("documentType", "Jenis dokumen", "select", false, {
        options: ["BILL", "ORDER", "RFQ", "REQUEST", "RECEIPT"],
        hint: "REQUEST = Permintaan Pembelian dari lapangan sebelum RFQ/PO; RECEIPT = Penerimaan barang atas PO (bukti kuantitas diterima untuk pencocokan 3 arah). Keduanya tidak membentuk jurnal.",
      }),
      f("partnerId", "Pemasok", "select", false, {
        master: "PARTNER",
        hint: "Wajib kecuali untuk Permintaan Pembelian (REQUEST).",
      }),
      f("orderNumber", "Nomor PO (pencocokan 3 arah)", "text", false, {
        hint: "Wajib untuk penerimaan barang (RECEIPT), dianjurkan untuk tagihan (BILL). PO harus sudah disetujui dan pemasoknya sama.",
      }),
      f("dueDate", "Jatuh tempo / tanggal dibutuhkan", "date", true),
      f("projectId", "Proyek (kuota pembelian)", "select", false, {
        master: "PROJECT",
      }),
      f("requestorId", "Peminta barang", "select", false, {
        master: "EMPLOYEE",
      }),
      f("warehouseId", "Gudang penerimaan", "select", false, {
        master: "WAREHOUSE",
      }),
      f("taxPercent", "PPN masukan efektif (%)", "number"),
    ],
    lines: true,
    dependencies: ["accounting", "inventory"],
  },
  {
    key: "inventory",
    name: "Inventory",
    subtitle: "Mutasi, lokasi, lot & kedaluwarsa",
    group: "Operasional",
    icon: "Boxes",
    color: "teal",
    fields: [
      f("operation", "Jenis mutasi", "select", true, {
        options: ["RECEIVE", "ISSUE", "TRANSFER"],
      }),
      f("warehouseId", "Gudang asal / penerimaan", "select", true, {
        master: "WAREHOUSE",
      }),
      f("destinationId", "Gudang tujuan (transfer)", "select", false, {
        master: "WAREHOUSE",
      }),
      f("projectId", "Proyek / site pemakai", "select", false, {
        master: "PROJECT",
        hint: "Untuk pengeluaran (ISSUE): atribusi pemakaian material/chemical ke site. Bila kosong, diisi dari proyek gudang asal.",
      }),
      f("reason", "Alasan mutasi", "textarea", true),
    ],
    lines: true,
  },
  {
    key: "barcode",
    name: "Barcode",
    subtitle: "Pindai barang, lot & aset",
    group: "Operasional",
    icon: "ScanLine",
    color: "purple",
    fields: [],
    dependencies: ["inventory"],
  },
  {
    key: "employees",
    name: "Employees",
    subtitle: "Personel, jabatan & sertifikasi",
    group: "SDM",
    icon: "Users",
    color: "pink",
    fields: [],
  },
  {
    key: "expenses",
    name: "Expenses",
    subtitle: "Klaim biaya & penyelesaian kasbon",
    group: "Keuangan",
    icon: "Receipt",
    color: "orange",
    fields: [
      f("employeeId", "Karyawan", "select", true, { master: "EMPLOYEE" }),
      f("advanceId", "Nomor kasbon (opsional)"),
      f("projectId", "Proyek", "select", false, { master: "PROJECT" }),
      f("attachmentId", "ID bukti unggahan", "text", true),
      f("notes", "Keterangan", "textarea"),
    ],
    lines: true,
    dependencies: ["accounting", "cash-advance"],
  },
  {
    key: "apps",
    name: "Apps",
    subtitle: "Aktivasi modul & status integrasi",
    group: "Administrasi",
    icon: "Grid2X2",
    color: "purple",
    fields: [],
  },
  {
    key: "settings",
    name: "Settings",
    subtitle: "Perusahaan, cabang & hak akses",
    group: "Administrasi",
    icon: "Settings2",
    color: "slate",
    fields: [],
  },
  {
    key: "pos",
    name: "Point of Sale",
    subtitle: "Kasir, penjualan tunai & penutupan sif",
    group: "Kuliner",
    icon: "Monitor",
    color: "orange",
    fields: [
      f("partnerId", "Pelanggan (opsional)", "select", false, {
        master: "PARTNER",
      }),
      f("warehouseId", "Gudang / outlet", "select", true, {
        master: "WAREHOUSE",
      }),
      f("shift", "Nama sif", "text", true),
      f("paymentMethod", "Metode pembayaran", "select", true, {
        options: ["CASH", "BANK"],
      }),
      f("taxPercent", "PPN efektif (%)", "number"),
    ],
    lines: true,
    dependencies: ["sales", "inventory", "accounting"],
    integration:
      "Online food delivery memerlukan API dan kontrak penyedia; konektor belum dikonfigurasi.",
  },
  {
    key: "manufacturing",
    name: "Manufacturing",
    subtitle: "Resep, konsumsi bahan & hasil produksi",
    group: "Kuliner",
    icon: "CookingPot",
    color: "orange",
    fields: [
      f("bomId", "Resep / BOM", "select", true, { master: "BOM" }),
      f("warehouseId", "Gudang / central kitchen", "select", true, {
        master: "WAREHOUSE",
      }),
      f("quantity", "Jumlah hasil produksi", "number", true),
      f("lotCode", "Lot hasil produksi", "text", true),
      f("expiresAt", "Kedaluwarsa hasil", "date", true),
    ],
    dependencies: ["inventory"],
  },
  {
    key: "project",
    name: "Project",
    subtitle: "WO, pekerjaan, lokasi & SLA",
    group: "Lapangan",
    icon: "BriefcaseBusiness",
    color: "blue",
    fields: [
      f("projectId", "Proyek / lokasi", "select", true, { master: "PROJECT" }),
      f("assigneeId", "Penanggung jawab", "select", false, {
        master: "EMPLOYEE",
      }),
      f("startAt", "Mulai", "date", true),
      f("dueDate", "Target selesai", "date", true),
      f("checklist", "Daftar pekerjaan", "textarea", true),
      f("completion", "Penyelesaian (%)", "number"),
      f("acceptance", "Referensi BAST / bukti penyelesaian"),
    ],
  },
  {
    key: "timesheets",
    name: "Timesheets",
    subtitle: "Jam kerja & alokasi biaya proyek",
    group: "Lapangan",
    icon: "Clock3",
    color: "blue",
    fields: [
      f("employeeId", "Karyawan", "select", true, { master: "EMPLOYEE" }),
      f("projectId", "Proyek", "select", true, { master: "PROJECT" }),
      f("startAt", "Mulai kerja", "datetime-local", true),
      f("endAt", "Selesai kerja", "datetime-local", true),
      f("hourlyRate", "Tarif biaya per jam", "number"),
      f("work", "Uraian pekerjaan", "textarea", true),
    ],
    dependencies: ["project"],
  },
  {
    key: "attendances",
    name: "Attendances",
    subtitle: "Sif, check-in GPS & pemeriksaan radius",
    group: "SDM",
    icon: "MapPin",
    color: "pink",
    fields: [
      f("employeeId", "Karyawan", "select", true, { master: "EMPLOYEE" }),
      f("checkIn", "Check-in", "datetime-local", true),
      f("checkOut", "Check-out", "datetime-local"),
      f("latitude", "Latitude", "number", true),
      f("longitude", "Longitude", "number", true),
      f("accuracy", "Akurasi GPS (meter)", "number", true),
      f("checkOutLatitude", "Latitude check-out", "number"),
      f("checkOutLongitude", "Longitude check-out", "number"),
      f("checkOutAccuracy", "Akurasi GPS check-out (meter)", "number"),
      f("shift", "Nomor jadwal sif (opsional)"),
      f("overrideReason", "Alasan pengecualian GPS", "textarea"),
    ],
    integration:
      "Kamera dan GPS memakai izin browser. Mesin sidik jari memerlukan API/perangkat vendor.",
  },
  {
    key: "quality",
    name: "Quality",
    subtitle: "Checklist kebersihan & pemeriksaan bahan",
    group: "Lapangan",
    icon: "ShieldCheck",
    color: "teal",
    fields: [
      f("projectId", "Proyek", "select", false, { master: "PROJECT" }),
      f("areaId", "Area diinspeksi", "select", false, {
        master: "AREA",
        hint: "Isi untuk inspeksi kebersihan area: skor = poin lulus ÷ total poin; hasil LULUS bila skor ≥ target area.",
      }),
      f("inspectionBy", "Pihak pemeriksa", "select", false, choice({
        SUPERVISOR: "Supervisor / leader site",
        QA: "QA internal",
        CLIENT_JOINT: "Inspeksi bersama klien",
      })),
      f("checklistResults", "Checklist per butir", "textarea", false, {
        hint: "Butir diambil dari master checklist sesuai jenis area; bobot mengikuti master.",
      }),
      f("totalPoints", "Total poin maksimal", "number", false, {
        hint: "Diisi manual hanya bila jenis area belum memiliki master checklist.",
      }),
      f("passedPoints", "Poin lulus", "number"),
      f("lotId", "ID lot (receiving)"),
      f("temperature", "Suhu terukur (°C)", "number"),
      f("minimum", "Batas suhu minimum (°C)", "number"),
      f("maximum", "Batas suhu maksimum (°C)", "number"),
      f("result", "Hasil pemeriksaan", "select", false, {
        options: ["PASS", "FAIL"],
        labels: { PASS: "Lulus", FAIL: "Gagal" },
        hint: "Wajib untuk pemeriksaan bahan/lot. Inspeksi area: dihitung otomatis dari skor.",
      }),
      f("checklist", "Hasil checklist / temuan", "textarea", true),
      f("correctiveAction", "Tindakan koreksi", "textarea", false, {
        hint: "Wajib (min. 10 karakter) sebelum finalisasi inspeksi area yang gagal.",
      }),
      f("attachmentId", "Foto bukti (opsional)"),
    ],
  },
  {
    key: "maintenance",
    name: "Maintenance",
    subtitle: "Aset, jadwal servis & tindak lanjut",
    group: "Operasional",
    icon: "Wrench",
    color: "slate",
    fields: [
      f("assetId", "Aset", "select", true, { master: "ASSET" }),
      f("maintenanceType", "Jenis", "select", true, {
        options: ["PREVENTIVE", "CORRECTIVE", "INSPECTION"],
        labels: { PREVENTIVE: "Preventif (terjadwal)", CORRECTIVE: "Korektif (perbaikan)", INSPECTION: "Pemeriksaan kelaikan" },
      }),
      f("dueDate", "Jadwal servis", "date", true),
      f("nextDueDate", "Servis berikutnya", "date"),
      f("cost", "Biaya servis", "number"),
      f("conditionAfter", "Status alat setelah pekerjaan", "select", false, {
        ...choice(equipmentStatusLabels),
        hint: "Memperbarui status kesiapan alat saat dokumen difinalisasi.",
      }),
      f("result", "Hasil pekerjaan", "textarea", true),
    ],
  },
  {
    key: "monitoring",
    name: "Monitoring",
    subtitle: "Stok, alat, absensi, personel, kebersihan, laporan & issue",
    group: "Lapangan",
    icon: "Radar",
    color: "blue",
    fields: [],
  },
  {
    key: "issues",
    name: "Issue & Keluhan",
    subtitle: "Tiket keluhan, respons, penyelesaian & SLA",
    group: "Lapangan",
    icon: "Siren",
    color: "orange",
    fields: [
      f("projectId", "Proyek / site", "select", true, { master: "PROJECT" }),
      f("areaId", "Area / zona", "select", false, { master: "AREA" }),
      f("categoryId", "Kategori issue", "select", true, {
        master: "ISSUE_CATEGORY",
        hint: "Target respons dan penyelesaian (SLA) diambil dari kategori saat issue dicatat.",
      }),
      f("priority", "Prioritas", "select", true, choice(issuePriorityLabels)),
      f("source", "Sumber laporan", "select", true, {
        ...choice(issueSourceLabels),
        hint: "Keluhan klien menjadi dasar KPI CLN-03 (waktu penanganan keluhan).",
      }),
      f("reportedAt", "Waktu laporan diterima", "datetime-local", true, {
        hint: "WIB. Tanggal transaksi harus sama dengan tanggal laporan diterima.",
      }),
      f("reporterName", "Pelapor (nama / jabatan)"),
      f("assetId", "Alat terkait (kerusakan alat)", "select", false, { master: "ASSET" }),
      f("assigneeId", "Penanggung jawab", "select", false, { master: "EMPLOYEE" }),
      f("description", "Uraian issue", "textarea", true),
      f("attachmentId", "Foto bukti (opsional)"),
    ],
  },
  {
    key: "site-reports",
    name: "Laporan Operasional",
    subtitle: "Laporan harian, mingguan & bulanan per site",
    group: "Lapangan",
    icon: "ClipboardList",
    color: "teal",
    fields: [
      f("reportTypeId", "Jenis laporan", "select", true, { master: "REPORT_TYPE" }),
      f("projectId", "Proyek / site", "select", true, { master: "PROJECT" }),
      f("periodStart", "Awal periode laporan", "date", true, {
        hint: "Harian: tanggal kegiatan; mingguan: hari Senin; bulanan: tanggal 1. Akhir periode dihitung otomatis.",
      }),
      f("summary", "Ringkasan kegiatan", "textarea", true),
      f("manpower", "Personel bertugas", "number"),
      f("constraints", "Kendala & tindak lanjut", "textarea"),
      f("attachmentId", "Lampiran laporan (opsional)"),
    ],
  },
  {
    key: "jobs",
    name: "Job Order & Penagihan",
    subtitle: "SO, pekerjaan, dokumen penagihan & pembayaran",
    group: "Komersial",
    icon: "ClipboardCheck",
    color: "blue",
    fields: [
      f("partnerId", "Klien", "select", true, { master: "PARTNER" }),
      f("contactPhone", "No. WhatsApp kontak", "text", false, { hint: "Format 62…; nomor kurang dari 12 digit ditandai untuk dicek." }),
      f("clientCategory", "Kategori klien", "select", true, choice(clientCategoryLabels)),
      f("serviceType", "Jenis layanan", "select", true, choice(serviceTypeLabels)),
      f("quotationRef", "No. quotation"),
      f("quotationDate", "Tanggal quotation", "date"),
      f("quotationValue", "Nilai quotation", "number"),
      f("soNumber", "No. SO", "text", false, { hint: "Wajib sebelum instruksi penagihan." }),
      f("woDate", "Tanggal WO (naik grup)", "date"),
      f("bookingDate", "Tanggal pengerjaan", "date", true),
      f("finishDate", "Tanggal selesai", "date"),
      f("projectId", "Proyek / kontrak (opsional)", "select", false, { master: "PROJECT" }),
      f("description", "Deskripsi pekerjaan", "textarea", true),
      f("address", "Alamat pekerjaan", "textarea", true),
      f("crew", "Petugas", "textarea", false, { hint: "Nama dipisah koma/titik koma; jumlah dihitung otomatis bila Jumlah petugas kosong." }),
      f("crewCount", "Jumlah petugas", "number"),
      f("jobStatus", "Status pekerjaan", "select", true, choice(jobStatusLabels)),
      f("statusNote", "Keterangan", "textarea"),
      ...Object.entries(jobDocumentLabels).map(([key, label]) => f(key, `Dokumen: ${label}`, "checkbox")),
      f("docContract", "Dokumen: copy kontrak", "checkbox"),
      f("docQuotation", "Dokumen: copy quotation", "checkbox"),
      f("docOther", "Dokumen lain (mis. timesheet)"),
      f("attachmentId", "Lampiran dokumen (opsional)"),
      f("invoiceNumber", "No. invoice penjualan", "text", false, { hint: "Ditautkan ke invoice Sales saat Finance memfinalisasi job order." }),
      f("paymentTermDays", "Termin bayar (hari)", "number", false, { hint: "Dipakai bila invoice dan klien belum memiliki jatuh tempo/termin." }),
    ],
  },
];
// Financial settlement is accessed from the finance workspace, not an installable module.
export const paymentModule: ModuleDefinition = {
  key: "payments",
  name: "Pembayaran",
  subtitle: "Penerimaan piutang / pembayaran utang / pengembalian kasbon",
  group: "Keuangan",
  icon: "Wallet",
  color: "teal",
  fields: [
    f("referenceId", "Nomor invoice / kasbon", "text", true),
    f("direction", "Jenis pembayaran", "select", true, {
      options: ["RECEIVE", "PAY", "ADVANCE_RETURN"],
    }),
    f("amount", "Nilai kas yang dibayarkan", "number", true),
    f("withheldAmount", "Pajak dipotong (PPh) yang dibuktikan", "number"),
    f("attachmentId", "Bukti potong (jika ada PPh)"),
  ],
  dependencies: ["accounting"],
};
export const handoverModule: ModuleDefinition = {
  key: "asset-handover",
  name: "Serah terima aset",
  subtitle: "Pemegang dan lokasi aset",
  group: "Operasional",
  icon: "ScanLine",
  color: "teal",
  fields: [
    f("assetId", "Aset", "select", true, { master: "ASSET" }),
    f("employeeId", "Penerima aset", "select", true, { master: "EMPLOYEE" }),
    f("projectId", "Proyek / site penempatan", "select", false, {
      master: "PROJECT",
      hint: "Memperbarui site penempatan alat saat serah terima difinalisasi.",
    }),
    f("location", "Lokasi penempatan", "text", true),
    f("condition", "Kondisi", "select", true, {
      options: ["GOOD", "DAMAGED", "NEEDS_SERVICE"],
      labels: { GOOD: "Baik / siap pakai", DAMAGED: "Rusak", NEEDS_SERVICE: "Perlu servis" },
    }),
    f("notes", "Catatan serah terima", "textarea"),
  ],
};
export const shiftModule: ModuleDefinition = {
  key: "shifts",
  name: "Jadwal sif",
  subtitle: "Penugasan personel per lokasi",
  group: "SDM",
  icon: "Clock3",
  color: "pink",
  fields: [
    f("employeeId", "Karyawan", "select", true, { master: "EMPLOYEE" }),
    f("projectId", "Proyek", "select", true, { master: "PROJECT" }),
    f("areaId", "Area plotting", "select", false, {
      master: "AREA",
      hint: "Area/zona tugas dalam proyek yang sama (plotting area personel).",
    }),
    f("startAt", "Mulai sif", "datetime-local", true),
    f("endAt", "Selesai sif", "datetime-local", true),
  ],
};
export const deploymentModule: ModuleDefinition = {
  key: "deployments",
  name: "Penempatan personel",
  subtitle: "Mutasi / rotasi personel antar site",
  group: "SDM",
  icon: "Users",
  color: "pink",
  fields: [
    f("employeeId", "Karyawan", "select", true, { master: "EMPLOYEE" }),
    f("projectId", "Site / proyek tujuan", "select", true, { master: "PROJECT" }),
    f("areaId", "Area utama di site tujuan (opsional)", "select", false, { master: "AREA" }),
    f("effectiveDate", "Berlaku mulai", "date", true, {
      hint: "Finalisasi dilakukan pada atau setelah tanggal berlaku; master karyawan diperbarui saat itu.",
    }),
    f("reason", "Alasan penempatan", "textarea", true),
  ],
};
export const posCloseModule: ModuleDefinition = {
  key: "pos-close",
  name: "Tutup sif POS",
  subtitle: "Rekonsiliasi kasir",
  group: "Kuliner",
  icon: "Monitor",
  color: "orange",
  fields: [
    f("shift", "Nama sif", "text", true),
    f("countedCash", "Kas fisik penjualan (tanpa saldo awal)", "number", true),
    f("notes", "Catatan selisih", "textarea"),
  ],
};
export const definitions = [
  ...modules,
  paymentModule,
  handoverModule,
  shiftModule,
  deploymentModule,
  posCloseModule,
];
export const masterDefinitions: Record<
  string,
  { label: string; fields: Field[] }
> = {
  DEPARTMENT: {
    label: "Departemen / cost center",
    fields: [
      f("division", "Divisi induk", "select", false, {
        options: ["HEAD_OFFICE", "CLEANING", "SECURITY", "CATERING"],
        hint: "Pengelompokan cost center sesuai COA standar (CC-00 kantor pusat, CC-01 cleaning, CC-02 security, CC-03 katering).",
      }),
      f("responsibility", "Tanggung jawab biaya", "textarea"),
    ],
  },
  POSITION: {label:'Jabatan',fields:[]},
  ASSET_CLASS: {label:'Kelas aset',fields:[f('usefulLife','Masa manfaat (tahun)','number'),f('assetAccount','Kode akun aset'),f('depreciationAccount','Kode akun akumulasi penyusutan'),f('expenseAccount','Kode akun beban penyusutan')]},
  PAYMENT_TERM: {
    label: "Termin pembayaran",
    fields: [
      f("days", "Jumlah hari", "number", true),
      f("basis", "Dasar perhitungan", "select", true, {
        options: ["INVOICE_DATE", "END_OF_MONTH", "END_OF_NEXT_MONTH", "ON_DAY_OF_MONTH"],
        hint: "INVOICE_DATE = tanggal dokumen + hari; END_OF_MONTH / END_OF_NEXT_MONTH = akhir bulan ini / bulan berikutnya + hari; ON_DAY_OF_MONTH = hari, lalu tanggal tertentu bulan berikutnya.",
      }),
      f("dayOfMonth", "Tanggal pada bulan berikutnya", "number"),
      f("installments", "Rincian cicilan (informasi)"),
      f("earlyDiscount", "Diskon pembayaran awal (informasi)"),
    ],
  },
  FOLLOWUP_LEVEL: {
    label: "Tingkat penagihan (follow-up)",
    fields: [
      f("days", "Hari setelah jatuh tempo", "number", true),
      f("action", "Tindakan penagihan", "textarea"),
    ],
  },
  PRODUCT_CATEGORY: {
    label: "Kategori barang",
    fields: [f("parent", "Kategori induk")],
  },
  PARTNER: {
    label: "Pelanggan & pemasok",
    fields: [
      f("type", "Jenis", "select", true, {
        options: ["CUSTOMER", "VENDOR", "BOTH"],
      }),
      f("email", "Email"),
      f("phone", "Telepon"),
      f("address", "Alamat", "textarea"),
      f("taxId", "NPWP / NITKU", "text", false, {
        hint: "NPWP 15 atau 16 digit, atau NITKU 22 digit. Titik/strip diabaikan.",
      }),
      f("pkp", "Pengusaha Kena Pajak (PKP)", "checkbox"),
      f("paymentTermId", "Termin pembayaran pelanggan", "select", false, { master: "PAYMENT_TERM", hint: "Mengisi jatuh tempo invoice penjualan bila kosong." }),
      f("supplierPaymentTermId", "Termin pembayaran pemasok", "select", false, { master: "PAYMENT_TERM", hint: "Mengisi jatuh tempo tagihan/PO pembelian bila kosong." }),
    ],
  },
  SUPPLIER_PRICE: {
    label: "Daftar harga pemasok",
    fields: [
      f("partnerId", "Pemasok", "select", true, { master: "PARTNER" }),
      f("productId", "Barang", "select", true, { master: "PRODUCT" }),
      f("price", "Harga per satuan", "number", true),
      f("minQty", "Kuantitas minimum", "number"),
      f("leadDays", "Waktu kirim (hari)", "number"),
      f("validFrom", "Berlaku mulai", "date"),
      f("validTo", "Berlaku sampai", "date"),
      f("vendorCode", "Kode barang pemasok"),
    ],
  },
  PURCHASE_QUOTA: {
    label: "Kuota pembelian proyek",
    fields: [
      f("projectId", "Proyek", "select", true, { master: "PROJECT" }),
      f("productId", "Barang", "select", true, { master: "PRODUCT" }),
      f("maxQuantity", "Kuantitas maksimum", "number", true),
      f("startDate", "Berlaku mulai", "date"),
      f("endDate", "Berlaku sampai", "date"),
    ],
  },
  PRODUCT: {
    label: "Barang & jasa",
    fields: [
      f("type", "Jenis", "select", true, { options: ["STOCK", "SERVICE"] }),
      f("uom", "Satuan", "text", true),
      f("barcode", "Barcode unik"),
      f("salePrice", "Harga jual", "number"),
      f("cost", "Harga pokok referensi", "number"),
      f("reorder", "Stok minimum", "number"),
      f("categoryId", "Kategori", "select", false, { master: "PRODUCT_CATEGORY" }),
      f("coretaxCode", "Kode barang/jasa Coretax (e-Faktur)"),
      f("trackExpiry", "Wajib lot / kedaluwarsa", "checkbox"),
      f("managementFee", "Management fee", "checkbox", false, {
        hint: "Baris invoice dengan barang ini dikelompokkan pada seksi Management Fee di PDF.",
      }),
      f("materialClass", "Kelompok material", "select", false, {
        ...choice(materialClassLabels),
        hint: "Dasar monitoring stok chemical & consumable per site.",
      }),
      f("hazardClass", "Klasifikasi bahaya (chemical)", "select", false, {
        ...choice(hazardClassLabels),
        hint: "Bahan berbahaya wajib memiliki referensi Lembar Data Keselamatan Bahan (LDKB/SDS) sesuai Kepmenaker 187/1999.",
      }),
      f("sdsReference", "Referensi LDKB / SDS"),
      f("dilution", "Rasio pengenceran"),
      f("ppe", "APD wajib saat penggunaan"),
    ],
  },
  EMPLOYEE: {
    label: "Karyawan",
    fields: [
      f("position", "Jabatan", "text", true),
      f("workId", "ID karyawan"),
      f("department", "Nama departemen"),
      f("departmentId", "Master departemen", "select", false, {master:"DEPARTMENT"}),
      f("positionId", "Master jabatan", "select", false, {master:"POSITION"}),
      f("deploymentCode", "Kode penempatan"),
      f("projectId", "Proyek / site penempatan", "select", false, {
        master: "PROJECT",
        hint: "Dasar rekap formasi dan absensi per site. Mutasi antar site dicatat melalui Penempatan personel.",
      }),
      f("resignedAt", "Tanggal resign", "date"),
      f("location", "Lokasi kerja"),
      f("joinedAt", "Tanggal bergabung", "date"),
      f("email", "Email kerja"),
      f("phone", "Telepon kerja"),
      f("certification", "Nama sertifikasi"),
      f("certificateNo", "Nomor sertifikat"),
      f("certificateExpiry", "Masa berlaku sertifikat", "date"),
      f("employmentStatus", "Status hubungan kerja", "select", false, {
        options: ["PKWTT", "PKWT", "HARIAN_LEPAS", "MAGANG", "ALIH_DAYA"],
        hint: "PP 35/2021: PKWT wajib memiliki tanggal berakhir; total jangka waktu maksimal 5 tahun.",
      }),
      f("contractStart", "Mulai kontrak", "date"),
      f("contractEnd", "Akhir kontrak", "date"),
      f("userId", "ID akun pengguna"),
    ],
  },
  WAREHOUSE: {
    label: "Gudang & lokasi",
    fields: [
      f("address", "Alamat", "textarea"),
      f("type", "Jenis lokasi", "select", true, {
        options: ["CENTRAL", "SITE", "OUTLET", "KITCHEN"],
      }),
      f("odooCode", "Kode lokasi Odoo", "text", false, {
        hint: "Rujukan silang ke kode gudang Odoo (mis. KBAHO, KLHP) untuk rekonsiliasi migrasi.",
      }),
      f("projectId", "Proyek / site yang dilayani", "select", false, {
        master: "PROJECT",
        hint: "Pengeluaran stok dari gudang ini diatribusikan ke proyek tersebut bila dokumen tidak menyebut proyek.",
      }),
    ],
  },
  PROJECT: {
    label: "Proyek & kontrak",
    fields: [
      f("partnerId", "Pelanggan", "select", false, { master: "PARTNER" }),
      f("cluster", "Klaster", "select", true, {
        options: ["CLEANING", "SECURITY", "CULINARY", "OTHER"],
      }),
      f("startAt", "Tanggal kontrak", "date"),
      f("dueDate", "Akhir kontrak", "date"),
      f("contractValue", "Nilai kontrak", "number"),
      f("slaTarget", "Target SLA (%)", "number"),
      f("address", "Alamat lokasi", "textarea"),
    ],
  },
  ASSET: {
    label: "Aset & perlengkapan",
    fields: [
      f("serial", "Nomor seri"),
      f("quantity", "Jumlah unit / kelompok", "number"),
      f("category", "Kategori"),
      f("brand", "Merk"),
      f("model", "Model"),
      f("condition", "Kondisi"),
      f("barcode", "Barcode aset"),
      f("custodian", "Pemegang aset"),
      f("location", "Lokasi"),
      f("acquiredAt", "Tanggal perolehan", "date"),
      f("cost", "Harga perolehan", "number"),
      f("nextMaintenance", "Servis berikutnya", "date"),
      f("assetScope", "Ruang lingkup aset", "select", false, {
        options: ["HEAD_OFFICE", "PROJECT"],
        labels: { HEAD_OFFICE: "Kantor pusat", PROJECT: "Site / proyek" },
      }),
      f("projectId", "Proyek / site penempatan", "select", false, { master: "PROJECT" }),
      f("equipmentStatus", "Status kesiapan alat", "select", false, {
        ...choice(equipmentStatusLabels),
        hint: "Siap pakai menjadi dasar KPI CLN-05. Diperbarui otomatis oleh maintenance dan serah terima.",
      }),
      f("fiscalGroup", "Kelompok harta fiskal", "select", false, {
        options: [
          "KELOMPOK_1",
          "KELOMPOK_2",
          "KELOMPOK_3",
          "KELOMPOK_4",
          "BANGUNAN_PERMANEN",
          "BANGUNAN_TIDAK_PERMANEN",
        ],
        hint: "Penyusutan fiskal (UU PPh Pasal 11, PMK 72/2023). Ditetapkan Finance; tidak diisi otomatis.",
      }),
    ],
  },
  BOM: {
    label: "Resep / bill of materials",
    fields: [
      f("productId", "Produk hasil", "select", true, { master: "PRODUCT" }),
      f("outputQuantity", "Jumlah hasil standar", "number", true),
      f("ingredients", "Bahan baku per hasil standar", "textarea", true),
    ],
  },
  AREA: {
    label: "Area kerja / zona",
    fields: [
      f("projectId", "Proyek / site", "select", true, { master: "PROJECT" }),
      f("areaType", "Jenis area", "select", true, choice(areaTypeLabels)),
      f("floor", "Lantai / blok"),
      f("sizeM2", "Luas (m²)", "number"),
      f("requiredPersonnel", "Kebutuhan personel per sif", "number", false, {
        hint: "Dasar pemenuhan plotting area per sif.",
      }),
      f("cleaningFrequency", "Frekuensi pembersihan per hari", "number"),
      f("targetScore", "Target skor inspeksi (%)", "number", false, {
        hint: "Kosong = 90% (target minimum KPI CLN-01).",
      }),
      f("notes", "Catatan area", "textarea"),
    ],
  },
  CHECKLIST: {
    label: "Checklist inspeksi kebersihan",
    fields: [
      f("areaType", "Jenis area", "select", true, {
        options: ["GENERAL", ...Object.keys(areaTypeLabels)],
        labels: { GENERAL: "Umum (semua area tanpa checklist khusus)", ...areaTypeLabels },
      }),
      f("items", "Butir pemeriksaan", "textarea", true, {
        hint: "Satu butir per baris. Bobot opsional 1–10: 'Lantai bersih dan kering = 2' (bawaan 1).",
      }),
    ],
  },
  ISSUE_CATEGORY: {
    label: "Kategori issue / keluhan",
    fields: [
      f("responseMinutes", "Target respons (menit)", "number", true),
      f("resolutionMinutes", "Target penyelesaian (menit)", "number", true, {
        hint: "KPI CLN-03 (master): ideal ≤ 10 menit, minimum ≤ 20 menit sejak laporan masuk hingga selesai.",
      }),
      f("division", "Divisi", "select", false, {
        options: ["CLEANING", "SECURITY", "CATERING", "MANAGEMENT"],
        labels: { CLEANING: "Cleaning service", SECURITY: "Security", CATERING: "Catering", MANAGEMENT: "Manajemen" },
      }),
      f("description", "Keterangan", "textarea"),
    ],
  },
  REPORT_TYPE: {
    label: "Jenis laporan wajib",
    fields: [
      f("frequency", "Frekuensi", "select", true, choice(reportFrequencyLabels)),
      f("dueDays", "Batas kirim (hari setelah periode berakhir)", "number", true),
      f("audience", "Penerima laporan", "select", true, choice({ INTERNAL: "Internal / manajemen", CLIENT: "Klien" })),
      f("projectId", "Khusus proyek (opsional)", "select", false, {
        master: "PROJECT",
        hint: "Kosong = wajib untuk semua proyek aktif (sesuai klaster bila diisi).",
      }),
      f("cluster", "Klaster proyek (opsional)", "select", false, {
        options: ["CLEANING", "SECURITY", "CULINARY", "OTHER"],
      }),
      f("activeFrom", "Wajib mulai tanggal", "date", true, {
        hint: "Periode sebelum tanggal ini tidak dihitung sebagai laporan belum masuk.",
      }),
      f("description", "Isi minimal laporan", "textarea"),
    ],
  },
  MANPOWER_PLAN: {
    label: "Formasi personel kontrak",
    fields: [
      f("projectId", "Proyek / site", "select", true, { master: "PROJECT" }),
      f("positionId", "Jabatan", "select", false, {
        master: "POSITION",
        hint: "Kosong = kebutuhan total personel proyek tanpa rincian jabatan.",
      }),
      f("requiredCount", "Jumlah personel dibutuhkan", "number", true),
      f("shiftPattern", "Pola sif / keterangan"),
      f("validFrom", "Berlaku mulai", "date"),
      f("validTo", "Berlaku sampai", "date"),
      f("contractReference", "Referensi kontrak / adendum"),
    ],
  },
  STOCK_LIMIT: {
    label: "Batas stok per lokasi",
    fields: [
      f("warehouseId", "Gudang / site", "select", true, { master: "WAREHOUSE" }),
      f("productId", "Barang / chemical", "select", true, { master: "PRODUCT" }),
      f("minimum", "Stok minimum", "number", true),
      f("maximum", "Stok maksimum", "number"),
    ],
  },
};
export const financialModules = new Set([
  "cash-advance",
  "expenses",
  "sales",
  "purchase",
  "pos",
  "payments",
]);
export const operationalModules = new Set(
  definitions.filter((m) => m.fields.length || m.lines).map((m) => m.key),
);
