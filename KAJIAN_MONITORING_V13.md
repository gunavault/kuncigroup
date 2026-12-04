# Kajian dan implementasi monitoring operasional v13

3 Desember 2026. Branch `feat/v13-monitoring-operasional` (di atas `feat/v12-coa-kpi-3way-mobile`).

Permintaan pemilik: analisa, evaluasi, cek, cek ulang dan cek silang tujuh kemampuan monitoring. Yang belum ada ditambahkan, yang kurang disesuaikan atau dikoreksi. Data master, data transaksi dan data rekapitulasinya dilengkapi.

Pemilik kemudian melampirkan lembar kerja *Pemantauan Laporan GC 2026* (register SO, quotation, pekerjaan, dokumen penagihan, invoice dan pembayaran General Cleaning). Lembar ini menjadi acuan nyata untuk *Report monitoring* bagian job order dan penagihan.

1. Material/chemical stock monitoring
2. Equipment monitoring
3. Personel attendance & plotting area monitoring
4. Personel monitoring
5. Area cleanliness monitoring
6. Report monitoring
7. Issue monitoring

## Ringkasan

Sebelum v13, bahan dasarnya sebagian sudah ada: stok per lot, absensi GPS, jadwal sif, register aset, maintenance dan checklist Quality. Namun belum ada rekap terpadu. Monitoring kebersihan area, laporan dan issue juga belum memiliki master maupun transaksi.

v13 menambahkan:

| Jenis | Isi |
|---|---|
| Modul baru | **Monitoring** (8 rekap), **Issue & Keluhan**, **Laporan Operasional**, **Job Order & Penagihan**. Jumlah aplikasi menjadi 23 |
| Alur pendukung baru | Penempatan personel (mutasi antar site) |
| Master baru | Area kerja / zona, Checklist inspeksi kebersihan, Kategori issue / keluhan (SLA), Jenis laporan wajib, Formasi personel kontrak, Batas stok per lokasi |
| Master yang dilengkapi | Barang (kelompok material, klasifikasi bahaya, LDKB/SDS, pengenceran, APD), Gudang (proyek yang dilayani), Aset (proyek penempatan, status kesiapan alat), Karyawan (proyek penempatan) |
| Transaksi yang disesuaikan | Quality (inspeksi area berskor per butir checklist), Jadwal sif (plotting area), Inventory (proyek pemakai), Maintenance (pemeriksaan kelaikan, status alat setelah pekerjaan), Serah terima aset (proyek & status) |
| KPI otomatis baru | CLN-01 (skor kebersihan), CLN-03 (waktu penanganan keluhan), CLN-05 (kesiapan alat) |
| Mobile | Tab *Lapor issue* pada menu Pengajuan |
| Impor | `scripts/import-gc-monitoring.ts`: lembar Pemantauan Laporan GC menjadi job order IMPORTED (dry-run bawaan, idempoten) |

Seluruh perubahan memakai mesin yang sama: draft → diajukan → disetujui → final. Pemisahan tugas, cakupan perusahaan/cabang dan jejak audit tetap berlaku. Tidak ada perubahan skema database.

## Metode pemeriksaan

- **Cek:** kode, registry modul dan master, mesin workflow, model data, KPI dan aplikasi mobile ditelaah per kemampuan.
- **Cek ulang:** data lokal (salinan data perusahaan) diperiksa: jumlah master, transaksi dan register sumber per jenis, serta kelengkapan field.
- **Cek silang:**
  - master karyawan terhadap register absensi sumber;
  - register aset terhadap lingkup site;
  - RAB terhadap proyek;
  - definisi KPI master terhadap sumber data ERP.
- **Cek silang lembar pemantauan GC:** setiap baris dibandingkan dengan invoice Sales ERP (nomor, nilai, tanggal, penerimaan) dan master partner.
- **Pembuktian:** 14 skenario uji otomatis baru, sehingga total 157 pengujian lulus. Build produksi lulus. QA browser (desktop, ukuran ponsel, aplikasi mobile, rekap job order KCG) lulus tanpa error klien.

## Hasil per kemampuan

### 1. Monitoring stok material & chemical

| | Sebelum v13 | v13 |
|---|---|---|
| Master | Barang (stok minimum global, lot/kedaluwarsa), gudang, kategori | **Batas stok per lokasi** (min/maks per gudang-barang). Barang: kelompok material, klasifikasi bahaya, LDKB/SDS, pengenceran, APD. Gudang: proyek yang dilayani |
| Transaksi | Penerimaan, pengeluaran, transfer, permintaan pembelian | Pengeluaran stok mencatat **proyek/site pemakai** (otomatis dari proyek gudang bila kosong) |
| Rekap | Kartu ringkas Inventory | Saldo per lokasi; batas stok yang perlu tindakan; kedaluwarsa & karantina; pemakaian per site; RAB chemical & consumable vs pemakaian; permintaan material terbuka; kelengkapan data keselamatan chemical |

**Kontrol:**
- Bahan kimia berbahaya wajib memiliki referensi LDKB/SDS (Kepmenaker 187/1999).
- Lokasi yang saldonya belum pernah dibuka ditampilkan "Belum dibuka", tidak dianggap stok nol.
- RAB tanpa dokumen pengeluaran terposting tidak diberi realisasi 0. Padanan site RAB ke proyek hanya otomatis bila nama atau kode sama persis.

**Kondisi data (lokal):**
- Saldo lot operasional belum dibuka. Tersedia 448 baris saldo stok sumber yang menunggu verifikasi Finance.
- 24 produk terdeteksi chemical dari kategorinya dan belum memiliki klasifikasi bahaya.
- Master batas stok per lokasi belum ada.

### 2. Monitoring peralatan

| | Sebelum v13 | v13 |
|---|---|---|
| Master | Register aset (kondisi teks bebas, lokasi teks, servis berikutnya) | **Status kesiapan alat** (siap pakai, perlu servis, dalam perbaikan, rusak, hilang, dihapuskan) dan **proyek penempatan** |
| Transaksi | Maintenance preventif/korektif, serah terima aset | Maintenance: jenis *pemeriksaan kelaikan* dan *status alat setelah pekerjaan*. Serah terima: proyek penempatan. Keduanya memperbarui status alat saat final. Issue dapat menunjuk alat yang rusak |
| Rekap | — | Kesiapan per site (unit), alat tidak siap/status belum diketahui, jadwal servis terlambat & 14 hari, maintenance bulan berjalan, issue alat terbuka, kelengkapan data alat site |

**Kontrol:**
- Unit tanpa status yang diketahui tidak dihitung siap. Jumlahnya dilaporkan terpisah.
- KPI CLN-05 hanya dinilai bila minimal 80% unit alat site berstatus diketahui.
- Status adalah kondisi terkini, sehingga tidak dipakai untuk menilai bulan lalu.

**Kondisi data:**
- Register aset didominasi aset kantor pusat. Ada 29 unit berlingkup site, dan hanya 1 unit yang kondisinya tercatat ("Baik").
- Akibatnya CLN-05 belum dinilai. Status kesiapan alat site perlu dilengkapi.

### 3. Monitoring absensi & plotting area

| | Sebelum v13 | v13 |
|---|---|---|
| Master | Cabang dengan titik & radius GPS, karyawan | **Area kerja / zona** per proyek: jenis area, lantai, luas, kebutuhan personel per sif, frekuensi pembersihan, target skor |
| Transaksi | Absensi GPS masuk/pulang, jadwal sif | Jadwal sif mencatat **area plotting**. Area wajib berada pada proyek sif yang sama |
| Rekap | Kartu ringkas Attendances | Kehadiran per site dari register absensi sumber (dasar sama dengan KPI CLN-06); plotting area per tanggal (kebutuhan, terplot, hadir, selisih); personel terjadwal yang belum absen; absensi GPS operasional (terlambat, di luar radius, cabang tanpa titik GPS); personel dengan alpa/sakit/izin |

**Kondisi data:**
- Register absensi sumber Oktober 2026 tersedia untuk 4 site. Tingkat kehadirannya 91,1% dengan aturan yang sama dengan CLN-06.
- Kode X dan status tidak lengkap dari sumber tidak ditafsirkan. Keduanya tetap dihitung sebagai hari terjadwal.
- Belum ada master area dan sif terposting, jadi plotting belum dapat dinilai.
- Seluruh cabang belum memiliki titik GPS. Akibatnya absensi GPS operasional akan berstatus "tanpa titik GPS" sampai koordinat diisi di Settings.

### 4. Monitoring personel

| | Sebelum v13 | v13 |
|---|---|---|
| Master | Karyawan (jabatan, kontrak, sertifikat, tanggal masuk/resign) | **Formasi personel kontrak** per proyek & jabatan dengan masa berlaku (dikelola HR/Manager/Admin). Karyawan: field **proyek penempatan** |
| Transaksi | — | **Penempatan personel**: mutasi antar site dengan persetujuan. Saat final, proyek, lokasi dan cabang karyawan diperbarui dan riwayat penempatan disimpan. Finalisasi hanya pada atau setelah tanggal berlaku |
| Rekap | Kartu kontrak/sertifikat habis 30 hari | Formasi vs penempatan per site & jabatan, personel per site (masuk/keluar), turnover, kontrak & sertifikat berakhir (termasuk yang lewat tanggal), penempatan bulan berjalan, kelengkapan data personel aktif |

**Kontrol:**
- Rincian kontrak, sertifikat dan kelengkapan data hanya terlihat oleh HR, Manager, Administrator dan Auditor.
- Turnover tidak dihitung bila ada karyawan nonaktif tanpa tanggal resign.

**Cek silang master karyawan vs register absensi:**
- 147 personel aktif belum memiliki proyek penempatan, dan tidak satu pun muncul di register absensi.
- Teks lokasinya merujuk ke master proyek yang ganda karena dua batch impor (mis. "GOR Chandrabaga" dan "GOR Candrabhaga"). Pengisian otomatis tidak dilakukan; master proyek ganda perlu dikonsolidasi lebih dahulu.
- Dari personel yang punya proyek dan tercatat di satu site register, 111 sesuai dan 52 berbeda.
  - 46 dari 52 perbedaan bersifat hierarki, bukan kesalahan: register KLH mencakup sub-site KLH Bonas dan KLH Plaza Kuningan.
  - 6 berbeda site sungguhan dan perlu ditinjau HR.

### 5. Monitoring kebersihan area

| | Sebelum v13 | v13 |
|---|---|---|
| Master | — | **Area kerja / zona** dengan target skor. **Checklist inspeksi** per jenis area, butir dengan bobot 1–10 (satu checklist aktif per jenis area, checklist umum sebagai cadangan) |
| Transaksi | Quality: checklist teks bebas, hasil PASS/FAIL manual | Quality: **inspeksi area berskor**. Setiap butir master dinilai Lulus/Gagal; skor = Σ bobot lulus ÷ Σ bobot × 100. Hasil LULUS bila skor ≥ target area (bawaan 90%). Inspeksi gagal wajib memiliki tindakan koreksi sebelum final. Pihak pemeriksa dan foto bukti dicatat |
| Rekap | — | Skor per site & per area, area di bawah target, area belum diinspeksi bulan berjalan, inspeksi gagal & tindakan koreksi, tren 6 bulan |

**Kontrol:**
- Skor dan hasil selalu dihitung ulang server dari master checklist. Nilai skor dari klien diabaikan, dan butir di luar master ditolak.
- KPI CLN-01 dihitung otomatis dari inspeksi terverifikasi (disetujui/final) proyek klaster cleaning.

### 6. Monitoring laporan

| | Sebelum v13 | v13 |
|---|---|---|
| Master | — | **Jenis laporan wajib**: frekuensi harian/mingguan/bulanan, batas kirim (hari setelah periode), penerima internal/klien, khusus proyek atau klaster, tanggal mulai wajib |
| Transaksi | — | **Laporan Operasional**: periode dinormalisasi (mingguan Senin–Minggu, bulanan tanggal 1 s.d. akhir bulan). Satu laporan aktif per jenis-proyek-periode. Waktu kirim dicap server saat diajukan. Diterima oleh Supervisor/Manager/Admin, bukan Finance |
| Rekap | — | Kepatuhan per site & jenis (wajib, terkirim, tepat waktu, terlambat, belum masuk, belum jatuh tempo), daftar laporan belum masuk, laporan terlambat, register laporan |

**Kontrol:** periode sebelum tanggal mulai wajib dan sebelum kontrak proyek dimulai tidak dihitung sebagai "belum masuk".

### 6b. Monitoring laporan pekerjaan & penagihan (job order)

Acuan: lembar *Pemantauan Laporan GC 2026* milik tim, termasuk kolom bantu dan dashboard-nya (status pembayaran, outstanding, hari terlambat, perlu tagih, lama bayar, cek kelengkapan data, termin bayar).

| | Sebelum v13 | v13 |
|---|---|---|
| Master | Partner (klien), termin pembayaran | Dipakai sebagai klien job order; termin klien menentukan jatuh tempo bila invoice tidak memuatnya |
| Transaksi | Invoice Sales (sebagian hanya impor), pembayaran | **Job Order & Penagihan**: kategori klien, jenis layanan, quotation, SO, tanggal WO/pengerjaan/selesai, alamat, petugas & jumlah petugas, status pekerjaan, kelengkapan dokumen (GC ceklis, job report, fuel form, fuel recap, SO, dokumentasi, kontrak, quotation, lainnya), nomor invoice, termin bayar. Alur: draft → **instruksi penagihan** (wajib Selesai, tanggal selesai, No. SO dan 6 dokumen) → **diterima Finance** → **invoice ditautkan & ditutup** oleh Finance/Admin (nomor harus ada di Sales dengan klien yang sama; komplimen tanpa invoice) |
| Rekap | Lembar kerja manual | Ringkasan bulanan (SO, selesai, batal, nilai invoice, terbayar, outstanding, % tertagih), perlu ditagih + aging (hari sejak selesai), penagihan & pembayaran (jatuh tempo beserta dasarnya, hari terlambat, sumber pembayaran), cek silang lembar vs ERP, cek kelengkapan data, distribusi status/kategori/layanan, register job order |

**Kontrol:**
- Status penagihan mengikuti rumus lembar pemantauan. Invoice yang tertulis di job tetapi tidak ada di Sales diberi status tersendiri, "Invoice belum tercatat di Sales ERP", bukan "perlu ditagih".
- Tanpa jatuh tempo yang diketahui, invoice tidak pernah dinyatakan terlambat. Pembayaran yang tidak diketahui tidak pernah dianggap lunas.
- Sumber pembayaran ditampilkan: pembayaran ERP, register invoice sumber, atau lembar pemantauan.
- Nilai rupiah hanya untuk peran keuangan.

**Hasil cek silang lembar Pemantauan Laporan GC (Oktober–November 2026, data lokal):**

| Pemeriksaan | Hasil |
|---|---|
| Baris job | 44; 43 diimpor sebagai job order IMPORTED (42 KCG, 1 KBA menurut prefiks invoice); 1 baris quotation tanpa tanggal tunggal dilewati dan dilaporkan |
| Invoice | 13 cocok dengan Sales ERP; **20 nomor invoice di lembar belum tercatat di Sales ERP**; 1 invoice nilainya berbeda dengan ERP |
| Tanggal | 1 tanggal invoice salah ketik tahun; 1 tanggal selesai mendahului tanggal pengerjaan (kemungkinan tertukar format hari/bulan); 24 job Selesai tanpa tanggal selesai |
| Klien | 13 dipadankan dari invoice ERP; 30 belum ada di master partner; No. WA kosong 9, kurang digit 5 |
| Status | 2 baris tanpa status pekerjaan; 6 job berstatus berjalan/belum mulai padahal tanggal pengerjaan sudah lewat |
| Penagihan | 1 job selesai belum ditagih (menunggu timesheet); 2 invoice lewat jatuh tempo menurut termin 7 hari lembar |

Impor dijalankan di database lokal. Impor ke production menunggu izin pemilik.

### 7. Monitoring issue & keluhan

| | Sebelum v13 | v13 |
|---|---|---|
| Master | — | **Kategori issue / keluhan** dengan target respons dan target penyelesaian (menit) |
| Transaksi | Hanya pesan di Discuss | **Issue & Keluhan**: proyek, area, kategori, prioritas, sumber (klien/internal/inspeksi), waktu laporan diterima, pelapor, alat terkait, penanggung jawab, foto. Alur: laporkan → catat respons awal → catat penyelesaian → verifikasi penyelesaian → tutup. Dapat dibuka kembali dengan alasan |
| Rekap | — | Issue terbuka (umur vs SLA), rekap per kategori dan per site, issue selesai bulan berjalan (waktu respons & penyelesaian vs target) |

**Kontrol:**
- Target SLA disalin dari kategori saat issue dicatat.
- Cap respons/penyelesaian hanya ditulis oleh alur kerja, tidak dari draft.
- Penyelesai tidak dapat memverifikasi penyelesaiannya sendiri.
- Waktu tidak boleh di masa depan, dan tanggal dokumen harus sama dengan tanggal laporan (WIB).
- KPI CLN-03 dihitung dari keluhan klien terverifikasi.

## Template master standar

Tombol *Template master monitoring* (Administrator/Manager, akses seluruh perusahaan) membuat master yang belum ada:

- 7 checklist inspeksi per jenis area;
- 8 kategori issue dengan target SLA mengacu KPI CLN-03 (ideal ≤ 10 menit, minimum ≤ 20 menit untuk kebersihan);
- 3 jenis laporan wajib.

Master yang sudah ada tidak diubah. Jenis laporan dibuat **nonaktif**, agar tidak ada laporan yang dianggap "belum masuk" sebelum manajemen mengaktifkan kewajiban dan tanggal mulainya. Semua isi template ditandai sebagai template dan perlu disesuaikan dengan kontrak klien.

## Yang sengaja tidak dilakukan

- Area, formasi, batas stok, status kesiapan alat dan proyek penempatan karyawan **tidak diisi otomatis**, karena tidak ada sumber bukti yang dapat dipertanggungjawabkan. Data ini diisi pengguna berwenang.
- Proyek penempatan karyawan tidak ditebak dari teks lokasi, karena master proyek masih ganda.
- Kode absensi sumber yang tidak dikenal (X) tidak ditafsirkan.
- Nilai stok sumber tidak dijadikan saldo operasional tanpa verifikasi Finance.
- Klien job order hasil impor tidak dibuatkan master partner otomatis. Nomor invoice yang tidak ada di Sales tidak dibuatkan invoice.
- Tanggal yang salah ketik atau tertukar format tidak dikoreksi otomatis; ditandai untuk diperbaiki pengguna.
- Job order hasil impor tidak diverifikasi otomatis. Setiap job tetap IMPORTED sampai diperiksa dan disimpan dengan catatan verifikasi.

## Tindak lanjut bisnis

| No | Tindak lanjut | Pelaksana |
|---|---|---|
| 1 | Konsolidasi master proyek yang ganda, lalu isi proyek penempatan untuk 147 personel aktif | Admin & HR |
| 2 | Tinjau 6 personel yang proyek masternya berbeda dengan site di register absensi | HR |
| 3 | Isi status kesiapan alat untuk unit alat site, lalu tandai alat kerja site yang masih tercatat sebagai aset kantor | Supervisor/Teknisi |
| 4 | Pasang template master monitoring, sesuaikan checklist dan SLA, lalu aktifkan jenis laporan beserta tanggal mulai wajib | Manager/Admin |
| 5 | Isi area per proyek (kebutuhan personel, target skor), formasi kontrak dan batas stok per lokasi | Operasional/HR |
| 6 | Klasifikasikan 24 produk chemical (bahaya, LDKB/SDS, APD) | Logistik/HSE |
| 7 | Isi titik GPS dan radius setiap cabang site | Admin |
| 8 | Buka saldo stok operasional dari saldo sumber yang terverifikasi | Finance |
| 9 | Catat atau impor 20 invoice GC yang ada di lembar pemantauan tetapi belum ada di Sales ERP; tinjau 1 selisih nilai invoice | Finance |
| 10 | Lengkapi tanggal selesai, status, No. WA dan klien job order hasil impor; verifikasi tiap job order | Admin GC / OPS |
| 11 | Setujui impor lembar pemantauan ke production | Pemilik |
