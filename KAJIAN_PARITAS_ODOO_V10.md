# Kajian paritas Odoo v10 — data, menu dan kapabilitas

Sumber: Odoo 19.0 Enterprise milik perusahaan (dua perusahaan: Kunci Berkah Abadi, Kunci Cipta Gemilang), dibaca **read-only** pada 1 Desember 2026 dengan `scripts/odoo-inventory.mjs` dan `scripts/odoo-export.mjs`. Klien Odoo hanya mengizinkan metode baca (`search_read`, `read_group`, `fields_get`, …); tidak ada data Odoo yang diubah. Hasil ekspor disimpan di `data/odoo/` (privat, tidak masuk Git).

Data pribadi tidak diekspor sama sekali. Field yang ditolak berdasarkan nama:
- NIK/nomor identitas dan dokumen pembeli;
- alamat, telepon dan email pribadi, telepon seluler karyawan;
- tanggal/tempat lahir, status keluarga, data kesehatan;
- rekening bank pribadi, barcode badge karyawan, token.

## Ringkasan

ERP sudah mencakup semua aplikasi Odoo yang terpasang (Discuss, Cash Advance, Sales, Dashboards, Accounting, Purchase, Inventory, Barcode, Employees, Expenses, Apps, Settings) dan beberapa yang tidak ada di Odoo (POS, Manufacturing, Project, Timesheets, Attendances, Quality, Maintenance). Selisihnya ada pada **data** dan **fitur rinci**. v10 menutup selisih berikut:

| Kapabilitas Odoo | Sebelum v10 | v10 |
|---|---|---|
| Termin pembayaran (Akuntansi → Konfigurasi) | Tidak ada | Master *Termin pembayaran*; jatuh tempo dokumen penjualan/pembelian terisi otomatis dari termin pelanggan/pemasok bila kosong |
| Daftar harga pemasok (Pembelian → Konfigurasi) | Tidak ada | Master *Daftar harga pemasok*; baris PO berharga 0 terisi otomatis (pemasok, barang, tanggal berlaku, kuantitas minimum/harga volume) |
| Follow-up piutang (Akuntansi → Pelanggan) | Tidak ada | Master *Tingkat penagihan*; aging piutang menampilkan jatuh tempo, hari keterlambatan dan tingkat penagihan per invoice |
| Kategori produk | Tidak ada | Master *Kategori barang* + field kategori pada barang |
| Kode barang/jasa Coretax (e-Faktur) | Tidak ada | Field kode Coretax pada barang (diisi dari Odoo) |
| Purchase order & tagihan pemasok | Tidak ada data | PO, RFQ dan tagihan/kwitansi pemasok Odoo diimpor (IMPORTED) |
| Invoice pelanggan | Sudah dari register Drive | Invoice Odoo dipadankan ke invoice Drive (rujukan silang), tidak diduplikasi |
| Kasbon & pertanggungjawaban (modul kustom `abj_cash_advance`) | Data 2025 dari Drive | Kasbon dan pertanggungjawaban 2026 dari Odoo (IMPORTED) |
| Expense karyawan | Tidak ada data | Diimpor (IMPORTED) |
| Saldo stok per gudang (*quant*) dan valuasi AVCO | Lot = 0 | Menjadi data sumber stok (status REVIEW) dengan biaya unit AVCO terakhir, siap untuk alur pembukaan saldo Finance |
| Gudang Odoo | 5 terpetakan | Gudang lain ditambahkan dengan kode Odoo; cabang hanya diisi bila cocok unik |

## Aturan impor (`scripts/import-odoo.ts`)

- **Dry-run bawaan.** `--apply` menulis dalam satu transaksi; bila gagal, semua dibatalkan.
- **Idempoten.** `sourceKey` berformat `odoo:<model>:<id>`. Menjalankan ulang hanya memperbarui baris milik importer yang masih IMPORTED.
- **Master yang sudah ada dipadankan, bukan ditimpa.** Pencocokan memakai kode, nama ternormalisasi yang unik, atau kode gudang Odoo. Yang ditambahkan hanya rujukan Odoo dan nilai yang masih kosong.
- **Dokumen tidak pernah diposting.** Dokumen masuk sebagai IMPORTED, atau CANCELLED bila batal di Odoo. Baris negatif Odoo (potongan) disimpan sebagai `sourceAdjustments` karena baris dokumen ERP tidak boleh negatif.
- **NPWP** hanya disalin bila 15/16/22 digit. Status PKP hanya bila NPWP valid.
- **Partner perorangan** hanya diambil namanya, tanpa kontak.
- **Production:**
  - Impor diterapkan pada 2 Desember 2026 setelah backup privat.
  - Berkas input dihapus dari VM setelah impor.
  - Tidak ada jurnal maupun mutasi stok yang terbentuk. Bukti verifikasinya ada di [WORK_PLAN_V11.md](WORK_PLAN_V11.md).

## Yang sengaja tidak diimpor

| Data Odoo | Alasan |
|---|---|
| Jurnal umum (`entry`) | Buku besar 2026 sudah dibukukan dari kertas kerja akuntan; mengimpor jurnal Odoo menggandakan transaksi |
| "Karyawan" Odoo | Berisi akun peran/pengguna sistem (administrator, manajer, admin per fungsi), bukan data karyawan; karyawan ERP berasal dari sumber HR |
| Rekening bank partner/karyawan | Data pribadi |
| Riwayat transfer & mutasi stok (`stock.picking`, `stock.move`) | Saldo per gudang sudah diambil; riwayat mutasi tidak diposting ulang agar stok tidak terhitung ganda |
| Modul teknis/integrasi dan konfigurasi keamanan Odoo | Bukan data bisnis |

## Selisih yang tersisa (belum dibangun)

- **Akuntansi analitik:** Odoo hanya memiliki 2 akun analitik.
- **Mesin laporan pajak/SPT (`account.return`)** dan **ekspor e-Faktur Coretax**. ERP baru menyimpan kode Coretax per barang.
- **Penjualan:** daftar harga jual (2 daftar, 3 aturan) dan tim penjualan. Sales order Odoo belum pernah dipakai (0 data).
- **Persediaan:** rute/aturan pengadaan otomatis, kemasan, serta laporan kinerja pemasok (keterlambatan kirim). Aturan *reorder* Odoo kosong.
- **Karyawan:** matriks keterampilan. Odoo hanya berisi definisi keterampilan, tanpa data karyawan.
- **Pengiriman pengingat** (email/SMS) memerlukan integrasi email yang belum ada.
