# Rencana penyelesaian dashboard dan siklus akuntansi jasa

25 November 2026. Melanjutkan perubahan v7/v8 dari agent lain dan perbaikan kontrol v8.1 dalam branch `codex/v9-dashboard-service-cycle`.

## Temuan yang sudah dibuktikan

- Cloud cocok dengan 84 file source baseline `eb1cf35`; layanan aktif. Ada 2.002 jurnal KBA yang seimbang, tetapi 238 invoice dan 392 kasbon KBA masih berstatus IMPORTED. Kartu operasional membaca register dokumen tersebut, sehingga nol posting bukan berarti buku besar kosong.
- Seluruh jurnal historis KBA belum memiliki alokasi cabang. Angka perusahaan tidak boleh dibagikan ke site dengan tebakan.
- Ada 190 baris saldo stok sumber. Belum ada lot stok operasional yang diposting. Biaya perolehan, bukti fisik dan lot/kedaluwarsa tidak boleh dibuat untuk menghilangkan nol.
- Rekap invoice Drive revisi 23 November mengubah 13 baris bisnis. Dua belas sesuai penerbit eksplisit, satu konflik penerbit. Versi ini sudah ditahan untuk tinjauan lokal dan belum ada di cloud.
- Kajian baru dibaca sebagai referensi kebutuhan. Pernyataan regulasi/standar di dalamnya perlu diverifikasi; isinya tidak memberi persetujuan posting atau sign-off.

## Pekerjaan yang harus dituntaskan

1. Perbaiki sumber kartu: pisahkan saldo buku besar, dokumen workflow, sumber impor dan data yang belum tersedia. Sediakan periode, lokasi bukti dan jalur penelusuran. Nol yang benar tetap nol.
2. Cari dan cocokkan bukti Drive terbaru. Impor inkremental sebagai sumber tinjauan; pertahankan jurnal historis dan cegah duplikasi.
3. Lengkapi kebutuhan kajian: AR/AP aging dan rekonsiliasi ke akun kontrol, biaya langsung jasa dan rasio tenaga kerja, profit per site dengan pos belum teralokasi, budget/actual chemical, rencana kas talangan, CaLK dan kerangka pelaporan, serta bantuan penyusunan jurnal penyesuaian berbukti. Data yang belum ada harus memiliki alasan dan kolom tindak lanjut.
4. Tuntaskan kontrol rekonsiliasi bank dan tinjauan pemetaan rasio yang sudah dibuat. Penandatangan bisnis tetap pengguna Finance/Direksi yang berwenang.
5. Uji unit/integrasi dan SIT, UI desktop/ponsel, filter/form/button, ekspor, RBAC dan regresi 19 modul. Bedakan simulasi UAT dari persetujuan bisnis nyata.
6. Perbarui rekap kekosongan Excel/PPT berdasarkan snapshot cloud terbaru. Jaga data privat di luar Git publik.
7. Push kode dan PR untuk `gunavault`, deploy pada VM existing dengan backup, PAT dan uji restore terpisah. Sinkronkan workspace lokal tanpa menimpa perubahan lain.

## Checklist bukti rilis

- [x] Periksa main dan baseline cloud awal; pemeriksaan ulang mendeteksi tambahan cloud yang belum di Git. Source tambahan disalin sebagai snapshot privat dan digabung tanpa mereset baseline.
- [x] Pertahankan analisis site/register/proyeksi kertas kerja, RAB tender dan neraca saldo penutup agent lain. Koreksi perlakuan sisa piutang kecil, penerimaan kosong, presisi uang dan cakupan sumber.
- [x] Sinkronkan delapan baris ringkasan RAB cloud ke lokal sebagai sumber saja. Tidak ada jurnal yang dibentuk.
- [x] 104 pengujian otomatis, typecheck dan build gabungan lulus. QA v9 enam kelompok lokal dan QA kertas kerja tujuh kelompok lulus, termasuk penutup proyeksi. Tidak ada sign-off Finance/Direksi yang dibuat.
- [x] Verifikasi 30 November: 105 pengujian otomatis dan typecheck lulus; empat skrip PAT cloud lulus 22 kelompok. Revisi invoice 30 November dibandingkan dengan 23 November, lalu distage tanpa posting.
- [x] Periksa ulang enam workbook asli dengan audit independen dan 12 dokumen sumber/pendukung yang tersedia.
- [x] Push source, buka PR #2 dan verifikasi reviewer/assignee `gunavault`.
- [x] Backup, deploy source gabungan pada VM existing, lalu stage revisi/temuan sumber tanpa posting. Layanan aplikasi/nginx aktif.
- [x] PAT publik, verifikasi keseimbangan/cakupan dan restore ke database sementara. Hash jurnal POSTED tidak berubah akibat refresh sumber.
- [x] Rekap Excel 7 lembar dan PPT 14 slide dibuat dari audit cloud 30 November, di luar Git publik. Struktur, filter, rumus ringkasan dan tabel editable diverifikasi; seluruh tampilan dirender.
- [x] Root workspace lokal tersinkron pada branch rilis; source data terbaru tersedia lokal. Handoff ada di AGENTS, laporan dan runbook.

Klarifikasi sumber: jurnal tidak memiliki alokasi cabang/proyek ERP, tetapi kolom site kertas kerja tersedia dan kini digunakan pada panel analisis sumber. Panel tersebut tidak dijumlahkan dengan alokasi proyek ERP. Rasio berbasis usulan ditandai SEMENTARA sampai Finance meninjau, dan data yang tidak tersedia tetap memiliki alasan.

Status penutupan pekerjaan teknis tidak menyatakan kelengkapan bukti bisnis. Finance/HR/Logistik masih perlu menyelesaikan daftar temuan privat, konfirmasi saldo, stok fisik, kerangka/CaLK dan persetujuan bisnis. Tidak ada nilai yang direka untuk menghilangkan nol dan tidak ada sign-off bisnis oleh agent.
