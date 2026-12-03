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
- [ ] Rilis ke production (butuh izin pemilik; ikuti [deploy/README.md](deploy/README.md): backup → migrate (tidak ada migrasi baru) → build → restart → PAT).
- [ ] Impor lembar Pemantauan Laporan GC ke production (butuh izin pemilik; berkas diunggah privat ke VM, dry-run dulu).

## Tindak lanjut bisnis

| Tindak lanjut | Pelaksana |
|---|---|
| Pasang template master monitoring, sesuaikan checklist & SLA, aktifkan jenis laporan beserta tanggal mulai wajib | Manager/Admin |
| Isi area per proyek, formasi kontrak, batas stok per lokasi, status kesiapan alat site, titik GPS cabang | Operasional/HR/Admin |
| Konsolidasi master proyek ganda, lalu isi proyek penempatan personel aktif yang masih kosong | Admin & HR |
| Klasifikasikan produk chemical (bahaya, LDKB/SDS, APD) | Logistik/HSE |
| Catat/impor invoice GC yang belum ada di Sales ERP; tinjau selisih nilai invoice | Finance |
| Verifikasi job order hasil impor (tanggal selesai, status, No. WA, klien) | Admin GC / OPS |
