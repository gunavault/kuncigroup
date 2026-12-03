# Kunci Group ERP — dashboard dan siklus akuntansi jasa v9

ERP kustom Next.js/PostgreSQL dengan 23 aplikasi, alur persetujuan, pembukuan berpasangan, dan pemisahan data perusahaan/cabang. Kajian Odoo digunakan sebagai referensi kebutuhan. Aplikasi ini bukan instalasi Odoo dan tidak menggunakan lisensi Odoo Enterprise.

Pembaruan 25 November 2026 melanjutkan v7/v8: kartu utama memakai buku besar periode terakhir yang tersedia, dengan saldo kontrol piutang/kasbon dan tautan penelusuran. Register impor, angka buku besar dan rencana ditampilkan terpisah. Inventory menampilkan baris saldo stok sumber ketika lot operasional belum dibuka. *Accounting → Siklus jasa & CaLK* memuat aging AR/AP, rekonsiliasi akun kontrol, profitabilitas dan alokasi analitis site, biaya tenaga kerja, anggaran/aktual, rencana kas talangan, CaLK dan ekspor Excel/PDF. Lihat [LAPORAN_UJI_TUNTAS_V9.md](LAPORAN_UJI_TUNTAS_V9.md) untuk cakupan dan batas bukti.

Alamat publik sementara: **https://kunci-erp-45422633542.us-central1.run.app**. Login administrator: `admin@kuncigroup.cloud`; kata sandi tersimpan di file lokal `data/kunci-cloud-access.txt`, tidak di repositori atau dokumen ini. Semua data bisnis memerlukan login. Buka Settings untuk mengganti kata sandi dan membuat akun individu.

Pembaruan 18 November 2026: enam workbook unggahan telah diperiksa dan diintegrasikan, dengan 20.759 catatan sumber, roster 221 karyawan dan hierarki Administrator/Direktur/Manager/Staf/Karyawan. Lihat [LAPORAN_UJI_TUNTAS_V3.md](LAPORAN_UJI_TUNTAS_V3.md) untuk jumlah, pengecualian sumber, penggunaan layar, matriks akses dan hasil pengujian.

Pembaruan 19 November 2026: setiap 19 modul memiliki 4–6 kartu ringkasan. Hitungan memakai seluruh register yang diizinkan, mengikuti perusahaan/cabang/pengguna serta pencarian yang relevan. Nilai keuangan memakai jurnal POSTED; sumber dan estimasi tetap terpisah. Katalog bersama tetap tersedia saat memilih cabang. Lihat [LAPORAN_UJI_TUNTAS_V4.md](LAPORAN_UJI_TUNTAS_V4.md) dan [WORK_PLAN_V4.md](WORK_PLAN_V4.md). Excel/PPT berisi data nyata dan disimpan privat, tidak di GitHub.

Pembaruan 3 Desember 2026 (v13): modul **Monitoring** merangkum stok material & chemical, peralatan, absensi & plotting area, personel, kebersihan area, laporan operasional, job order & penagihan, serta issue & keluhan. Tiga modul transaksi baru ditambahkan: Issue & Keluhan, Laporan Operasional, Job Order & Penagihan. KPI CLN-01, CLN-03 dan CLN-05 kini dapat dihitung otomatis dari dokumen. Lihat [KAJIAN_MONITORING_V13.md](KAJIAN_MONITORING_V13.md) dan [WORK_PLAN_V13.md](WORK_PLAN_V13.md).

## Kemampuan aplikasi

| Aplikasi | Alur yang tersedia |
|---|---|
| Discuss | Kanal percakapan per perusahaan/cabang, notifikasi persetujuan, GPS, QC, keterlambatan, dan selisih kas |
| Cash Advance | Pengajuan, persetujuan terpisah dari pembuat, pencairan, pertanggungjawaban dan pengembalian sisa |
| Sales | Quotation/order/invoice, pelanggan/proyek, PPN efektif yang diisi Finance, piutang dan pembayaran parsial |
| Dashboards | Ringkasan dokumen, piutang/kasbon, laba rugi cabang dari jurnal bulan berjalan, ketepatan penyelesaian WO; KPI eksekutif 27 indikator (skor konsolidasi, status divisi, tren 6 bulan, catatan eksekutif) |
| Accounting | COA bersama, saldo awal, jurnal, buku besar, neraca saldo, penyesuaian, laporan, pembalik dan tutup buku; COA standar terpadu (pemetaan, aktivasi akun, cost center) |
| Purchase | RFQ/order/penerimaan/bill, pencocokan 3 arah PO–penerimaan–tagihan dengan persetujuan pengecualian, pemasok, PPN masukan, utang dan pembayaran |
| Inventory | Gudang virtual/cabang, penerimaan, pengeluaran, transfer, lot, kedaluwarsa, FEFO dan valuasi dalam sen |
| Barcode | Kamera browser/USB/input manual, label Code128, pencarian lot/aset dan serah terima aset |
| Employees | Identitas kerja minimal, cabang, jabatan, tanggal masuk, sertifikasi dan masa berlaku |
| Expenses | Bukti PDF/JPEG/PNG, offset kasbon, utang penggantian biaya dan perlindungan pemakaian ulang ID bukti |
| Apps | Aktivasi/nonaktivasi modul per perusahaan dengan pemeriksaan dependensi |
| Settings | Akun individu, peran/cabang, perubahan kata sandi, perusahaan, geofence dan pemetaan akun |
| Point of Sale | Penjualan tunai/bank, stok/COGS, nama sif dan rekonsiliasi kas penjualan |
| Manufacturing | Resep/BOM, konsumsi bahan, lot hasil, biaya produksi dan konservasi nilai persediaan |
| Project | Master kontrak/proyek, WO, penanggung jawab, target, progres dan referensi BAST |
| Timesheets | Jam mulai/selesai, alokasi proyek, biaya indikatif dan penolakan jam bertumpang tindih |
| Attendances | Sif, GPS/akurasi, radius lokasi, pengecualian yang ditinjau, keterlambatan dan notifikasi |
| Quality | Inspeksi kebersihan area berskor per butir checklist (target per area), QC lot dengan suhu minimum/maksimum, karantina lot dan tindakan koreksi sebelum final |
| Maintenance | Jadwal preventif/korektif/pemeriksaan kelaikan, status alat setelah pekerjaan, utang biaya dan tanggal servis berikutnya |
| Monitoring | Delapan rekap bulanan: stok & chemical, peralatan, absensi & plotting area, personel, kebersihan area, laporan, job order & penagihan, issue; ekspor CSV; template master monitoring |
| Issue & Keluhan | Tiket keluhan klien/temuan internal dengan SLA kategori, respons, penyelesaian, buka kembali dan verifikasi oleh orang lain |
| Laporan Operasional | Laporan harian/mingguan/bulanan per site dengan batas kirim, cap waktu kirim dan kepatuhan per proyek |
| Job Order & Penagihan | SO → pekerjaan → instruksi penagihan dengan dokumen → diterima Finance → tautan invoice Sales; aging, status bayar, cek silang dan cek kelengkapan data |
| Aplikasi mobile (`/m`) | PWA yang dapat dipasang: persetujuan, absensi GPS masuk/pulang, kasbon & klaim biaya dengan foto bukti, lapor issue, pindai barcode, KPI |

Pembayaran, serah terima aset, jadwal sif (dengan plotting area), penempatan personel dan tutup sif POS tersedia sebagai alur pendukung. Dokumen transaksi dapat diunduh sebagai PDF; laporan keuangan tersedia dalam PDF/XLSX.

## Baseline sumber Drive v2 dan kehati-hatian pembukuan

Sumber: https://drive.google.com/drive/folders/1-bFBlxQLh41BbWvT7be4evYZt7xTkj4X

- 15.129 entri metadata (termasuk folder), seluruh folder terdeteksi telah ditelusuri. Tiga folder dibatasi konektor pada 100 anak; indeks ditandai parsial.
- 12 workbook dipilih dan dinormalisasi dengan jejak file, sheet, baris, hash sumber dan fingerprint impor.
- 86 akun bernama, 931 master, 937 dokumen historis dan 3.137 baris pemeriksaan. Empat kode akun tanpa nama tetap dalam antrean pemeriksaan.
- KBA, KCG, KCL dibuat sebagai perusahaan operasional; KBL disimpan nonaktif karena nama legal belum diverifikasi. DEMO terpisah untuk latihan siklus akuntansi.
- **Isi seluruh 15.129 entri belum diekstrak.** Berkas lain baru diindeks. Foto identitas, data keluarga, rekening pribadi, kredensial, dan dokumen medis tidak disalin sebagai master karyawan.
- Master impor harus ditinjau/disimpan. Dokumen berstatus `IMPORTED` harus dilengkapi dan diberi catatan verifikasi sebelum menjadi draft. Tidak ada posting otomatis.
- Daftar stok tahun 2024 dan RAB menjadi katalog referensi, bukan stok tersedia saat ini. Saldo awal kosong tidak direka. Invoice sumber tidak otomatis dianggap piutang terutang atau pembayaran terkonfirmasi.
- Pemetaan akun, nama legal, tanggal ambigu, nomor invoice ganda, PPN/PPh, sisa kasbon, saldo awal dan cut-off harus diverifikasi Finance sebelum pembukuan resmi.

Lihat [PANDUAN_OPERASIONAL.md](PANDUAN_OPERASIONAL.md) untuk urutan penggunaan dan batas integrasi.

**Untuk agen AI / developer baru:** mulai dari [AGENTS.md](AGENTS.md). Isinya peta kode, perintah, invariant yang tidak boleh dilanggar, skrip yang tidak boleh dijalankan ulang, aturan rahasia, dan cara memakai Context7 (dikonfigurasi di [.mcp.json](.mcp.json)) untuk dokumentasi Next.js 16, Prisma 6 dan library lain.

## Kontrol data

Uang dihitung sebagai bigint sen dan disimpan Decimal(15,2); kuantitas maksimum tiga desimal. Posting berjalan atomik dengan penguncian perusahaan dan retry konflik serialisasi. Jurnal posted seimbang, tidak dapat diedit/dihapus, dan audit/stock movement append-only. Periode perusahaan independen; tutup buku menolak transaksi operasional yang belum selesai.

Sembilan peran: ADMIN, DIRECTOR, MANAGER, FINANCE, HR, SUPERVISOR, STAFF, EMPLOYEE, AUDITOR. Atasan, kaitan karyawan dan status akses diatur per perusahaan. Data dan referensi disaring per perusahaan/cabang; staf hanya melihat dokumennya sendiri dan data personel yang ditautkan ke akunnya. Register sumber/impor memerlukan cakupan perusahaan dan sumber HR dibatasi. Akun baru wajib mengganti kata sandi awal. Sesi opaque disimpan sebagai hash, kedaluwarsa 8 jam, cookie HttpOnly/Secure/SameSite Strict, dicabut saat logout/perubahan akses/kata sandi.

Administrator pemilik dapat menyetujui dokumennya sendiri sebagai pengecualian bootstrap. Gunakan akun individu untuk pemisahan pembuat/pemeriksa. Superuser dan administrator database tetap memiliki akses luas; pemisahan diterapkan di lapisan aplikasi, bukan PostgreSQL RLS.

## Pengembangan lokal

Node.js 24+, npm, PostgreSQL. Pada PowerShell gunakan `npm.cmd`.

```powershell
npm.cmd ci
npm.cmd run db:local
# Terminal kedua, setelah database siap:
npm.cmd run db:migrate
npm.cmd run db:seed
# Impor hanya jika berkas privat data/drive-normalized.json dan indeks tersedia:
npx.cmd tsx scripts/import-drive.ts
npm.cmd run dev
```

`db:local` aman dijalankan ulang: bila PostgreSQL sudah aktif di 127.0.0.1:55432, skrip hanya memberi tahu lalu keluar. Biarkan terminal `db:local` tetap terbuka selama aplikasi dipakai; tutup dengan Ctrl+C agar database berhenti bersih.

Dev tanpa APP_PASSWORD memberi administrator lokal dan hanya bind ke loopback. Produksi harus memiliki APP_PASSWORD acak minimal 16 karakter untuk bootstrap akun pertama. Kata sandi akun disimpan dengan scrypt; APP_PASSWORD tidak mereset akun yang telah ada. Jangan membagikan `.env`, database, unggahan atau folder data.

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
```

Pengujian database membuat/menghapus schema UUID sementara, bukan schema `public`. Memerlukan akun migrasi yang dapat membuat schema; jangan memakai akun runtime. Per 30 November 2026, 105 pemeriksaan otomatis lulus. PAT publik desktop/390px mencakup 19 modul, penelusuran laporan sampai bukti, ekspor, bank, rasio, siklus jasa dan pratinjau penutup. Detail hasil aktual tersedia pada laporan rilis. Uji kamera/GPS perangkat nyata dan uji beban belum dilakukan.

## Operasi cloud

Project `kunci-group-erp-20261116`; VM `kunci-erp-pilot`, `us-central1-a`, `e2-micro`. HTTPS Google Cloud Run -> Nginx privat8081 -> Next.js loopback3000; SSH melalui IAP. Domain utama tidak diubah. IP publik statis dan penyimpanan cadangan memiliki biaya penggunaan; e2-micro ditujukan untuk pilot dengan pengguna terbatas.

Paket kode mengecualikan `.env`, kredensial, database, unggahan dan data sumber. Impor minimal dikirim sebagai paket privat terpisah. Script upgrade membuat cadangan awal, menerapkan migrasi, mengimpor secara idempoten, menjalankan tes, build dan restart service.

Cadangan harian pukul 01.17 WIB meliputi database dan unggahan; lokal 7 hari, bucket privat `kunci-group-erp-backups-20261116` 14 hari. Akun layanan VM hanya memiliki `storage.objectCreator` pada bucket itu dan tidak memakai kunci JSON. Lihat [deploy/README.md](deploy/README.md) untuk pemulihan dan pemeriksaan.

## Batas rilis

Belum tersambung: Odoo, bank, faktur pajak, payroll, mesin sidik jari, IoT suhu, layanan email, maupun agregator food delivery. POS saat ini kasir berbasis dokumen dengan approval, bukan terminal restoran offline berkecepatan tinggi. GPS browser dan input suhu memerlukan pemeriksaan operasional; tidak menyediakan bukti anti-spoofing. Laporan konsolidasi/eliminasi antarperusahaan dan multi-currency belum tersedia.

Sistem menyediakan alur yang dapat diuji; belum merupakan sertifikasi kepatuhan, hasil UAT Finance, atau jaminan seluruh dokumen Drive benar. Data yang belum diverifikasi tetap terlihat jelas sebagai pekerjaan tersisa.
