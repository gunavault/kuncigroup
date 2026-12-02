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
- [ ] Deploy lokal (workspace akar) dan deploy cloud. Bukti dicatat setelah dijalankan.

## Tindak lanjut bisnis (bukan pekerjaan agent)

- **Finance** meninjau usulan pemetaan COA dan menyimpannya. Dari pemetaan itulah pendapatan per lini bisnis dan CAT-03 terisi.
- **Administrator** memutuskan akun standar mana yang diaktifkan ke COA bersama.
- **Direksi** memilih acuan target KPI (Master atau Dashboard) dan target minimum skor divisi.
- **HR** mengisi *ID akun pengguna* pada master karyawan agar absensi dan pengajuan mobile dapat dipakai, serta melengkapi tanggal keluar karyawan nonaktif (MGT-04).
- **Finance/Logistik** mulai memakai penerimaan barang (RECEIPT) atas PO. PO hasil impor Odoo harus diverifikasi dulu sebelum dapat ditautkan.
