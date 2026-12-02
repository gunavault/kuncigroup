# Rencana dan bukti rilis v10–v11

2 Desember 2026. Branch `feat/v10-odoo-parity` (paritas Odoo) dan `feat/v11-kpi-dashboards` (KPI terpadu), dibangun di atas source Codex v9 `bc61eb4` yang sebelumnya berjalan di production.

## Ruang lingkup

- **v10:**
  - master termin pembayaran, daftar harga pemasok, tingkat penagihan, kategori barang dan kode Coretax;
  - impor data referensi Odoo secara read-only. Rinciannya ada di [KAJIAN_PARITAS_ODOO_V10.md](KAJIAN_PARITAS_ODOO_V10.md).
- **v11:** 27 KPI dari dokumen *Master KPI Cleaning, Security, Catering & Manajemen*.
  - Beranda menampilkan ringkasan skor per divisi.
  - Modul Dashboards memuat papan lengkap berisi formula, polaritas, target, bobot, realisasi, dasar perhitungan dan input bulanan.
  - Mini dashboard tiap modul, termasuk ruang kerja Akuntansi, menampilkan KPI yang terkait dengan modul tersebut.
  - Cara pakainya ada di [PANDUAN_OPERASIONAL.md](PANDUAN_OPERASIONAL.md).

## Aturan KPI

- **Skor:**
  - *Higher is better* = realisasi ÷ ideal.
  - *Lower is better* = ideal ÷ realisasi.
  - *Zero tolerance*: 0 kasus = 100%, satu kasus atau lebih = 0%.
  - Varians biaya dinilai (100 + ideal) ÷ (100 + realisasi).
  - Batas skor bawaannya 100%. Admin atau Direktur dapat menaikkannya sampai 120%.
- **Skor divisi** hanya dihitung dari indikator yang sudah memiliki realisasi. Cakupan bobot selalu ditampilkan agar skor parsial tidak dibaca sebagai skor penuh.
- **Realisasi otomatis** dihitung dari data ERP:
  - MGT-01: margin kotor periode fiskal.
  - MGT-06: rata-rata hari penagihan, hanya dari penerimaan yang nominalnya terbukti.
  - CLN-04: varians chemical terhadap RAB. Hasilnya indikatif tanpa skor bila pembelian yang terpetakan kurang dari 50% RAB.
  - CLN-06: tingkat kehadiran.
  - MGT-04: turnover, hanya bila tanggal keluar karyawan lengkap.
- **Realisasi manual:**
  - Indikator lain diisi per bulan oleh Admin, Direktur, Manajer, Finance atau HR.
  - Setiap isian wajib disertai bukti sepanjang 10–1.000 karakter.
  - Isian disimpan di `_kpi:YYYY-MM` dan dicatat di audit.
  - Input manual tidak dapat menimpa nilai otomatis.
- **Akses:** KPI perusahaan hanya terbuka bagi pengguna dengan akses seluruh perusahaan. Peran yang dibatasi cabang tidak melihatnya.

## Checklist bukti rilis

- [x] 114 pengujian otomatis dan typecheck lulus, build produksi lokal lulus.
- [x] QA browser lokal lulus:
  - v11: 5 kelompok;
  - v10: 5;
  - v9: 6;
  - kertas kerja v9: 7;
  - v8: 4;
  - v7: 5;
  - v6: 7.
- [x] Pemeriksaan drift sebelum rilis: file production cocok dengan baseline `bc61eb4`.
- [x] 1 Desember 2026: rilis kode `v11-22fe79a` lewat `deploy/upgrade-code.sh`.
  - Tahapannya: backup privat, migrasi, 114/114 tes di VM, build, lalu restart.
  - Hasilnya `CODE_RELEASE_DEPLOYED` dan layanan aktif.
- [x] 2 Desember 2026: backup privat baru dibuat, lalu impor referensi Odoo dijalankan dengan `--apply` dalam satu transaksi. Berkas input dihapus dari VM setelahnya.
- [x] Verifikasi read-only setelah impor:
  - tidak ada jurnal maupun mutasi stok baru, dan jumlah jurnal POSTED tidak berubah;
  - dokumen Odoo hanya berstatus IMPORTED atau CANCELLED;
  - 258 fakta stok berstatus REVIEW.
- [x] PAT publik di cloud pada 2 Desember 2026 lulus 39 kelompok dari 7 skrip:
  - v11: 5;
  - v10: 5;
  - kertas kerja v9: 7;
  - v9: 6;
  - v8: 4;
  - v7: 5;
  - v6: 7.

  PAT di cloud hanya membaca data.
  - Catatan teknis: jaringan lokal mesin uji memutus sebagian jabat-tangan TLS 1.3 dari Node (`ECONNRESET`), sementara server tidak bermasalah.
  - Bila gejala itu muncul, jalankan PAT dengan `NODE_OPTIONS=--tls-max-v1.2`.
- [ ] PR untuk `gunavault`. Agent tidak melakukan merge.

## Tindak lanjut bisnis (bukan pekerjaan agent)

- Operasional, HR dan Finance mengisi realisasi KPI manual setiap bulan beserta buktinya: form inspeksi, survei, logbook, laporan insiden.
- HR melengkapi tanggal keluar karyawan nonaktif agar turnover (MGT-04) dapat dihitung.
- Logistik memetakan pembelian chemical ke RAB site agar CLN-04 tidak lagi indikatif.
- Finance meninjau fakta stok Odoo (REVIEW) sebelum memakainya sebagai saldo pembuka. Sebagian fakta belum memiliki cabang yang unik.
- Dokumen Odoo berstatus IMPORTED diverifikasi oleh manusia sebelum diproses. Jendela buku besar historis tetap berlaku.

Tidak ada nilai KPI yang direka untuk mengisi kekosongan. Tidak ada sign-off bisnis yang dibuat oleh agent.
