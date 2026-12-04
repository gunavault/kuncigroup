# Rencana dan bukti rilis v12

2 Desember 2026. Branch `feat/v12-coa-kpi-3way-mobile`, di atas `feat/v11-kpi-dashboards` yang berjalan di production.

## Permintaan dan keputusan

| Permintaan | Keputusan |
|---|---|
| PR untuk setiap versi beserta approval | Enam PR bertumpuk dibuat untuk v5–v11 (#3–#8), lalu satu PR v12. Semua meminta review dan di-assign ke `gunavault`. Agent tidak melakukan merge. |
| Seluruh 3-way matching beserta approval | Dibangun di modul Purchase: PO ↔ penerimaan barang (RECEIPT) ↔ tagihan (BILL). Pengecualian wajib disetujui dengan alasan dan diperiksa ulang saat posting. |
| Master data COA yang belum ada (dokumen COA) | Katalog lengkap 173 akun ditambah 7 header bagian. COA lama tidak diubah: ada pemetaan usulan, konfirmasi Finance, aktivasi akun oleh Administrator dan templat cost center. |
| Fitur KPI yang belum ada (dokumen dashboard) | Skor konsolidasi, status divisi terhadap target, grafik divisi, tren 6 bulan, poin berbobot, catatan eksekutif, rincian, kontribusi pendapatan per lini bisnis, dan acuan target Master/Dashboard. |
| Aplikasi mobile | PWA di `/m`: persetujuan, absensi GPS masuk/pulang, kasbon & klaim biaya, pindai barcode, KPI. |

Ada dua hal yang sengaja tidak dilakukan:

- **Angka contoh pada dokumen dashboard KPI** (misalnya GPM 24,2%) bersifat ilustratif, jadi tidak dipakai sebagai realisasi.
- **Daftar profit center contoh pada dokumen COA** tidak diimpor. Profit center ERP adalah cabang dan proyek yang sudah ada.

## Urutan merge PR

1. #1 (v4)
2. #3 (v5–v6.2)
3. #4 (v7)
4. #5 (v8)
5. #6 (v9 lanjutan)
6. #7 (v10)
7. #8 (v11)
8. PR v12

Seluruh rantai merupakan fast-forward dari `main`. Isi PR #2 (Codex v9) sudah termuat di #8 lewat merge, sehingga PR #2 akan tertutup sebagai ter-merge setelah #8 masuk. Bila #2 di-merge lebih dulu secara terpisah, v9 lanjutan akan konflik di 56 berkas. Penyelesaiannya sudah ada di #8.

## Checklist bukti rilis

- [x] PR #3–#9 dibuat dengan reviewer dan assignee `gunavault`. Uji mergeability GitHub pada saat pembuatan: `clean`.
- [x] 143 pengujian otomatis lulus (sebelumnya 114). Tes baru:
  - `three-way-match`: 12;
  - `coa-standard`: 8;
  - `mobile`: 6;
  - KPI v12: profil, DSO, food cost, rincian, catatan, tren.
- [x] Typecheck dan build produksi lulus. Rute baru `/m/*` dan `/manifest.webmanifest`.
- [x] QA browser lokal lulus 46 kelompok dari 8 skrip:
  - v12: 7;
  - v11: 5;
  - v10: 5;
  - kertas kerja v9: 7;
  - v9: 6;
  - v8: 4;
  - v7: 5;
  - v6: 7.
- [x] Pemeriksaan visual screenshot desktop dan ponsel. Diperbaiki: label target bertabrakan, label tren terpotong, peran region hasil pindai, dan kepala papan KPI di ponsel.
- [x] **Deploy lokal:**
  - Workspace akar `D:\ERPKunciGroup` (bersih) dipindah ke branch rilis v12.
  - Server dev lokal `127.0.0.1:3000` menyajikan `972d090`.
  - QA v12 lulus 7/7 di :3000. Folder kerja Codex tidak disentuh.
- [x] **Rilis cloud pertama `v12-cacce07`** (2 Desember 2026, 08:55–09:41 UTC):
  - Sebelumnya dilakukan pemeriksaan drift: 217 berkas identik dengan rilis v11.
  - Backup privat sebelum dan sesudah; 143/143 tes di VM; build, restart.
  - Build di VM berlangsung lama karena RAM 969 MB memakai swap.
- [x] **Temuan setelah rilis pertama:**
  - PAT v9 sesekali gagal di halaman Accounting. Bukti dari halaman dan `journalctl`: snapshot Accounting membaca seluruh jurnal satu periode dalam transaksi interaktif berbatas bawaan 5 detik. Saat ada beban bersamaan, batas itu terlampaui sehingga muncul "Operasi database gagal" (7 kali setelah v12, 1 kali pada 30 November).
  - Diperbaiki di `972d090`:
    - batas transaksi baca 60 detik, seperti laporan lain;
    - transaksi baca 3-way 30 detik;
    - papan KPI tidak lagi memuat data dua kali.
  - `953afc0` sekaligus membatasi service worker agar hanya menyimpan aset `immutable`, sehingga server dev tidak menyajikan kode basi.
- [x] **Rilis cloud kedua `v12.1-972d090`** (10:27–10:51 UTC):
  - Pemeriksaan drift: 251 berkas identik dengan `cacce07`.
  - Backup privat sebelum dan sesudah; 143/143 tes di VM; build, restart.
  - Layanan dan nginx aktif.
- [x] **PAT cloud read-only pada `v12.1-972d090`** lulus 46 kelompok dari 8 skrip pada percobaan pertama:
  - v12: 7;
  - v11: 5;
  - v10: 5;
  - kertas kerja v9: 7;
  - v9: 6;
  - v8: 4;
  - v7: 5;
  - v6: 7.
- [x] **Log server sejak rilis v12.1:**
  - 0 kejadian `Transaction already closed`.
  - Dua galat Prisma yang tercatat adalah penolakan yang diharapkan dari uji negatif PAT: periode perusahaan lain dan nomor halaman tidak valid.

## Pemetaan COA KBA dan aktivasi akun standar (3 Desember 2026)

Atas permintaan pemilik ("isi pemetaan COA KBA dan aktifkan"), agent mengisi pemetaan dan mengaktifkan akun standar memakai akun Administrator.

- Penulisan lewat API aplikasi yang sama dengan menu *COA standar & cost center*.
- Tidak ada perubahan kode.
- Tidak ada jurnal yang dibentuk dan tidak ada akun lama yang diubah.

Checklist bukti:

- [x] **Dasar keputusan:** isi jurnal KBA Januari–Oktober 2026, peran akun pada pengaturan posting, dan definisi dokumen COA. Usulan otomatis dikoreksi pada 13 akun.
- [x] **Pemetaan:** 118 akun disimpan. Dari 62 akun yang dipakai KBA:
  - 58 terpetakan; 19 di antaranya baru setara akun kelompok dan bertanda *perlu dipecah*;
  - 4 dikonfirmasi tanpa padanan (akun penampung dan pajak tangguhan).
- [x] **Aktivasi:** 49 akun standar rinci lini Cleaning dan akun bersama yang belum punya padanan. Yang tidak diaktifkan:
  - 44 akun yang sudah punya padanan akun lama;
  - 47 akun lini Security/Catering;
  - 4 akun bersama khusus dapur/resto;
  - 3 akun utang per jenis pemasok.
- [x] **Hasil:** kontribusi pendapatan 2026 per lini bisnis adalah Cleaning Service 100%. COA bersama kini berisi 167 akun.
- [x] **Lokal (:3000):** dry-run, penerapan, pemeriksaan ulang tanpa masalah, QA v12 lulus 7/7.
- [x] **Production:**
  - sebelum penerapan, data 118 akun identik dengan lokal;
  - backup privat dibuat sebelum penulisan;
  - penerapan dan pemeriksaan ulang tanpa masalah;
  - audit: 1 pemetaan (118 perubahan), 1 aktivasi, 49 akun dibuat;
  - log layanan tanpa galat.
- [x] **PAT cloud (hanya baca) setelah penerapan:** 46 kelompok dari 8 skrip lulus pada percobaan pertama:
  - v12: 7;
  - v11: 5;
  - v10: 5;
  - kertas kerja v9: 7;
  - v9: 6;
  - v8: 4;
  - v7: 5;
  - v6: 7.

  Halaman COA production menampilkan pemetaan tersimpan dan 167 akun aktif. Jumlah jurnal terposting dan keseimbangan debit/kredit buku besar tidak berubah.
- Rincian per akun, dasar keputusan dan temuan yang perlu keputusan Finance ada di laporan privat `outputs/coa-kba-20261203/` (tidak masuk git).

## Draf jurnal reklasifikasi KBA (3 Desember 2026)

Atas permintaan pemilik, agent menyiapkan draf jurnal penyesuaian untuk salah satu temuan pemetaan COA. Draf **tidak diposting**: posting adalah keputusan Finance (pembuat ≠ pemosting).

- [x] **Draf JP-KBA-202601-2003** (penyesuaian, 31 Oktober 2026, periode kertas kerja) dibuat lewat API aplikasi di lokal dan production.
  - Nilainya diambil dari jurnal sumber di buku besar, tidak ditulis manual.
  - Pembuatan diverifikasi ulang dan idempoten (penanda pada keterangan; dijalankan ulang tidak membuat draf ganda).
- [x] **Simulasi posting** dalam transaksi yang dibatalkan (rollback):
  - laba rugi, total aset dan total kewajiban tidak berubah;
  - tanpa penggabungan pemetaan rasio, aset lancar pada rasio sementara akan turun sebesar nilai reklasifikasi.
- [x] **Production:**
  - backup privat sebelum penulisan;
  - jumlah jurnal terposting dan keseimbangan debit/kredit tidak berubah;
  - audit `JOURNAL_CREATED` berstatus DRAFT;
  - log tanpa galat;
  - draf tampil di menu Penyesuaian dengan tombol posting untuk Finance/Admin.
- [x] **`scripts/apply-ratio-mapping.ts --merge`** hanya menambahkan akun yang belum terpetakan (termasuk 49 akun standar yang baru diaktifkan). Mode ini tidak menghapus entri, termasuk pendapatan penjualan kredit, dan status tetap PENDING.
  - Diuji di lokal: dry-run, penerapan, dan dijalankan ulang tanpa tambahan.
  - Logika di VM identik dengan lokal dan dry-run production identik dengan lokal.
- [x] **Penerapan `--merge` di production** atas izin eksplisit pemilik (3 Desember 2026):
  - Pengaman sebelum penulisan: backup privat, hash logika dan skrip identik dengan commit, dan dry-run identik dengan hasil yang sudah diperiksa. Skrip berhenti sendiri bila ada yang berbeda.
  - Hasil: aset lancar 27 → 37 (memuat akun piutang belum difakturkan; akun lama tetap), liabilitas lancar 13 → 23, aset cepat 14 → 17, persediaan 4 → 6, tenaga kerja 3 → 10, pinjaman berbunga 1 → 2.
  - Pendapatan penjualan kredit tetap 3 akun. Status tetap PENDING (mode merge), menunggu tinjauan Finance.
  - Bukti: audit `RATIO_MAPPING_AUTO` tercatat; dijalankan ulang tidak ada tambahan; berkas sementara di VM dihapus; log tanpa galat.
  - Nilai 24 rasio KBA sebelum dan sesudah penggabungan identik, termasuk tanda "sementara", karena akun baru masih bersaldo nol.

## Tindak lanjut bisnis (bukan pekerjaan agent)

- **Finance** meninjau pemetaan COA KBA yang sudah disimpan dan memutuskan temuan pada laporan privat. KCG dan KCL belum dipetakan karena belum ada jurnal.
- **Finance** meninjau lalu memposting atau menolak draf JP-KBA-202601-2003. Periode kertas kerja tidak dapat ditutup selama masih ada draf.
- **Administrator:** akun standar untuk KBA sudah diaktifkan. Aktivasi untuk lini usaha lain menunggu pemetaan perusahaan terkait.
- **Direksi** memilih acuan target KPI (Master atau Dashboard) dan target minimum skor divisi.
- **HR** mengisi *ID akun pengguna* pada master karyawan agar absensi dan pengajuan mobile dapat dipakai, serta melengkapi tanggal keluar karyawan nonaktif (MGT-04).
- **Finance/Logistik** mulai memakai penerimaan barang (RECEIPT) atas PO. PO hasil impor Odoo harus diverifikasi dulu sebelum dapat ditautkan.
