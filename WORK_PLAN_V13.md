# Rencana dan bukti rilis v13 — monitoring operasional

3 Desember 2026. Branch `feat/v13-monitoring-operasional`, di atas `feat/v12-coa-kpi-3way-mobile` (PR #9).

## Permintaan dan keputusan

| Permintaan | Keputusan |
|---|---|
| Analisa, evaluasi, cek, cek ulang dan cek silang 7 kemampuan monitoring; tambah/sesuaikan/koreksi yang belum ada | Hasil per kemampuan ada di [KAJIAN_MONITORING_V13.md](KAJIAN_MONITORING_V13.md). Kekurangan ditutup di registry, mesin workflow, rekap dan UI tanpa perubahan skema database |
| Lengkapi data master, transaksi dan rekapitulasi | 6 master baru, 4 master dilengkapi, 3 modul transaksi baru (Issue & Keluhan, Laporan Operasional, Job Order & Penagihan), alur Penempatan personel, 5 transaksi disesuaikan, 8 rekap pada modul Monitoring |
| Lampiran *Pemantauan Laporan GC 2026* | Dijadikan acuan *Report monitoring* bagian job order. Importer dry-run idempoten dibuat; diterapkan di database lokal. Production menunggu izin pemilik |

Yang sengaja tidak dilakukan:

- **Master dari bukti yang tidak ada.** Area, formasi, batas stok, status alat dan proyek penempatan karyawan tidak diisi otomatis, karena tidak ada sumber bukti.
- **Template.** Template master (checklist, kategori issue, jenis laporan) hanya dipasang melalui tombol Administrator/Manager. Jenis laporan dibuat nonaktif.

## Checklist bukti rilis

- [x] Typecheck lulus.
- [x] 157 pengujian otomatis lulus (sebelumnya 143). `tests/monitoring.test.ts` memuat 14 skenario:
  - aturan checklist/periode/status alat;
  - validasi master;
  - cabang & keunikan master;
  - inspeksi area berskor;
  - plotting area;
  - issue & SLA & CLN-03;
  - laporan wajib;
  - kesiapan alat & CLN-05;
  - personel & penempatan;
  - stok & keselamatan chemical;
  - aturan job order;
  - alur job order & penautan invoice;
  - template;
  - plus jumlah modul pada tes mini dashboard dan KPI.
- [x] Build produksi lulus (`next build --webpack` lokal).
- [x] QA browser `scripts/qa-ui-v13.mjs` lulus tanpa error klien:
  - 8 rekap KBA;
  - rekap job order KCG;
  - ukuran ponsel tanpa scroll horizontal;
  - alur DEMO (template, area, inspeksi checklist, issue sampai ditutup);
  - lapor issue dari aplikasi mobile.
- [x] Cek data lokal: rekap berjalan pada data nyata (tanpa dokumen operasional baru di KBA).
  - Absensi Oktober 2026 dari register sumber: 91,1%.
  - Lokasi stok yang belum dibuka tidak dianggap nol.
  - KPI CLN-05 ditahan sampai cakupan status alat ≥ 80%.
- [x] Impor lembar Pemantauan Laporan GC ke database lokal: 43 job order IMPORTED. Pengulangan dry-run: 0 dibuat, 43 sudah ada.
- [x] Perbaikan yang ditemukan saat uji:
  - respons usang tidak lagi menimpa perusahaan yang baru dipilih di workspace;
  - Staf kini menerima master area, checklist, kategori issue dan jenis laporan untuk formulirnya;
  - invoice yang tertulis tetapi belum tercatat di Sales tidak lagi dihitung "perlu ditagih".
- [ ] PR v13 direview dan di-merge oleh `gunavault` (agent tidak melakukan merge).
- [x] Rilis ke production atas izin pemilik (3 Desember 2026, label `v13-359219d`):
  - prosedur `deploy/upgrade-code.sh` dari arsip `git archive` tanpa berkas privat;
  - backup privat sebelum dan sesudah rilis (`daily/kunci-20261203T094807Z`, `daily/kunci-20261203T101454Z`);
  - 157/157 tes lulus di VM; build 5,5 menit; jeda layanan ±27 menit (16.48–17.15 WIB);
  - log aplikasi sejak restart: 0 galat.
- [x] PAT cloud (`NODE_OPTIONS=--tls-max-v1.2`): `qa-ui-v13.mjs` (mode baca) dan `qa-ui-v12.mjs` (regresi) lulus tanpa error klien.
- [x] Impor lembar Pemantauan Laporan GC ke production atas izin pemilik (4 Desember 2026):
  - berkas diunggah ke folder privat VM (izin 600);
  - dry-run identik dengan lokal;
  - backup `daily/kunci-20261204T021206Z` diambil sebelum `--apply`;
  - 43 job order IMPORTED (42 KCG, 1 KBA); dry-run ulang: 0 dibuat, 43 sudah ada;
  - audit `GC_MONITORING_IMPORTED` per perusahaan; jurnal terposting tidak berubah;
  - rekap job order production sama dengan lokal;
  - berkas sumber dan berkas kerja dihapus dari VM setelah verifikasi.
- [x] Pemasangan template master monitoring di production atas permintaan pemilik (4 Desember 2026, 11.28 WIB):
  - dipasang melalui API aplikasi sebagai Administrator, dengan permintaan yang sama seperti tombol *Template master monitoring*;
  - cek awal: belum ada master checklist, kategori issue maupun jenis laporan di perusahaan mana pun;
  - backup `daily/kunci-20261204T042741Z` diambil sebelum pemasangan;
  - KBA, KCG, KCL dan DEMO masing-masing mendapat 18 master baru, tanpa yang dilewati: 7 checklist aktif, 8 kategori issue aktif dan 3 jenis laporan nonaktif. KBL (perusahaan nonaktif) tidak dipasang;
  - definisi identik di keempat perusahaan; tanpa kode ganda; semuanya katalog tingkat perusahaan (tanpa cabang);
  - audit `MONITORING_TEMPLATE_APPLIED` satu per perusahaan; jurnal terposting tetap 2.008;
  - log aplikasi sejak pemasangan: 0 galat, tanpa restart;
  - PAT cloud `qa-ui-v13.mjs` (mode baca) lulus tanpa error klien;
  - formulir web dan aplikasi mobile kini menawarkan 8 kategori issue beserta target respons/penyelesaiannya.
- [x] Perbaikan catatan rekap yang ditemukan setelah pemasangan: catatan *Kebersihan area* dan *Laporan operasional* masih menyarankan memasang template, padahal checklist sudah ada dan jenis laporan hanya menunggu diaktifkan. Kini catatan membedakan:
  - master yang belum ada;
  - area per proyek yang belum diisi;
  - area tanpa checklist untuk jenisnya (bila tidak ada checklist Umum);
  - jumlah jenis laporan nonaktif yang menunggu ditinjau dan diaktifkan.
  Typecheck lulus; 158/158 tes lulus (skenario baru di `tests/monitoring.test.ts`).
- [x] Rilis perbaikan catatan rekap ke production atas izin pemilik (4 Desember 2026, label `v13-d0d1c58`):
  - prosedur `deploy/upgrade-code.sh` dari arsip `git archive` commit `d0d1c58`. Isinya hanya berbeda 5 berkas dari rilis `359219d` (dua rekap, satu tes, dua dokumen), tanpa migrasi;
  - cek awal: tidak ada aktivitas pengguna dalam 60 menit sebelum rilis, sehingga rilis dijalankan pada jam kerja atas permintaan pemilik;
  - backup privat sebelum dan sesudah rilis (`daily/kunci-20261204T061942Z`, `daily/kunci-20261204T064117Z`);
  - 158/158 tes lulus di VM; tidak ada migrasi tertunda; jeda layanan ±21 menit (13.19–13.41 WIB);
  - jumlah jurnal, master, dokumen dan audit sama dengan sebelum rilis; tidak ada schema tes yang tertinggal;
  - log aplikasi sejak restart: 0 galat, juga setelah PAT;
  - rekap *Kebersihan area* dan *Laporan operasional* KBA, KCG, KCL dan DEMO kini menampilkan catatan baru: checklist tersedia tetapi area belum diisi, dan 3 jenis laporan nonaktif menunggu ditinjau lalu diaktifkan;
  - PAT cloud `qa-ui-v13.mjs` (mode baca) dan `qa-ui-v12.mjs` (regresi) lulus tanpa error klien;
  - berkas kerja rilis dihapus dari VM.

## Tindak lanjut bisnis

| Tindak lanjut | Pelaksana |
|---|---|
| Tinjau template yang sudah terpasang: sesuaikan butir checklist dan target SLA dengan kontrak klien. Isi tanggal *Wajib mulai*, lalu aktifkan jenis laporan | Manager/Admin |
| Isi area per proyek, formasi kontrak, batas stok per lokasi, status kesiapan alat site, titik GPS cabang | Operasional/HR/Admin |
| Konsolidasi master proyek ganda, lalu isi proyek penempatan personel aktif yang masih kosong | Admin & HR |
| Klasifikasikan produk chemical (bahaya, LDKB/SDS, APD) | Logistik/HSE |
| Catat/impor invoice GC yang belum ada di Sales ERP; tinjau selisih nilai invoice | Finance |
| Verifikasi job order hasil impor (tanggal selesai, status, No. WA, klien) | Admin GC / OPS |
