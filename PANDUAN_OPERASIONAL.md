# Panduan operasional Kunci Group ERP

Alamat masuk: https://kunci-erp-45422633542.us-central1.run.app. Semua langkah berikut dilakukan setelah login. Pilih perusahaan, kemudian cabang yang sesuai. Data DEMO hanya untuk latihan; jangan memakai jurnal DEMO untuk pembukuan KBA/KCG/KCL.

## Ringkasan pada setiap modul

Di atas setiap modul terdapat 4–6 kartu. Kartu menghitung seluruh register dalam hak akses, termasuk baris di halaman tabel berikutnya. Pilih perusahaan dan cabang sebelum membaca angka. Katalog barang/jasa, partner dan referensi organisasi yang ditetapkan bersama tetap tersedia saat memilih cabang; karyawan, gudang, aset dan saldo stok tetap mengikuti lokasi.

Kartu dokumen mengikuti pencarian nomor/judul. Kartu master mengikuti nama/kode. Apps dan Settings merangkum konfigurasi, bukan hasil pencarian dokumen. Kartu absensi sumber berlabel seluruh tanggal dan terpisah dari filter register sumber di bawahnya. Accounting mengikuti periode fiskal terpilih; kartu laba buku besar pada Dashboards mencakup seluruh periode dan mengecualikan jurnal penutup. Panel analitik bulanan di bawahnya tetap berlabel bulan berjalan.

Nilai piutang/kasbon/utang hanya menghitung dokumen POSTED yang mempunyai jurnal. Quotation/order yang dikonfirmasi tidak menambah nilai tersebut. Tanda — berarti hak akses belum mengizinkan nilai itu. Angka 0 berarti tidak ada data dalam cakupan yang dipilih. Saat memuat atau gagal, kartu menunjukkan status dan tombol Coba lagi.

Rekap kekosongan Excel memuat kode dokumen/master, kolom yang belum lengkap, dasar pemeriksaan, prioritas, pemilik tindakan dan lokasi sumber. Gunakan filter untuk membedakan kolom wajib, persiapan operasional dan status impor. Isi PIC, target dan hasil tindak lanjut pada kolom kuning. Kosong dan selisih sumber harus dibuktikan, bukan diganti dengan nilai perkiraan.

## 1. Persiapan administrator dan Finance

1. Settings: ubah kata sandi administrator; buat akun individu minimal 16 karakter. Pengguna baru diminta mengganti kata sandi saat login pertama.
2. Atur peran dan cabang melalui Hak Akses Perusahaan. Kosong berarti seluruh perusahaan; pembatasan cabang harus dipilih secara sadar. Perubahan akses mencabut sesi pengguna.
3. Periksa nama legal, cabang dan alamat. Isi latitude/longitude serta radius sesuai lokasi proyek/outlet sebenarnya; koordinat sumber tidak diasumsikan.
4. Finance meninjau pemetaan akun: kas/bank, AR/AP, pendapatan, persediaan, kasbon, beban/HPP, pajak masukan/keluaran, PPh dibayar di muka/utang pajak dan akun penyeimbang stok.
5. Periksa COA bersama dan saldo awal melalui Accounting. Jangan memasukkan jurnal saldo awal jika belum ada neraca saldo yang disahkan dan cut-off yang jelas.
6. Verifikasi master pelanggan/pemasok, personel, barang/jasa, gudang, proyek, aset dan resep. Barang persediaan harus memiliki satuan; bahan kedaluwarsa wajib mengaktifkan pelacakan lot/expiry sebelum mutasi pertama.

## 2. Memeriksa hasil impor Drive

Register Sumber menampilkan metadata dan tautan Drive dengan izin Drive masing-masing pengguna. `INDEXED` berarti metadata, bukan isi terolah. `PARSED` berarti workbook telah dipetakan, bukan transaksi telah disahkan. `PARTIAL_INDEX` menunjukkan folder yang daftar anaknya terbatas 100 item. `RESTRICTED` tidak membuka dokumen kredensial.

Verifikasi Impor menampilkan sheet/baris, jenis target dan masalah. Buka master atau dokumen target, bandingkan dengan sumber dan simpan koreksi. Master disimpan menjadi VERIFIED; transaksi menjadi DRAFT setelah catatan verifikasi minimal 10 karakter dan kolom wajib lengkap. Setelah itu ajukan, minta pemeriksa berbeda menyetujui, lalu Finance melakukan posting. Baris tanpa pemetaan dapat ditolak dengan alasan atau ditranskripsikan sebagai master/transaksi baru setelah sumber diperiksa; sertakan referensi sumber pada uraian.

Angka `0` di laporan perusahaan baru berarti belum ada jurnal yang diposting. Ini tidak menyatakan perusahaan tidak mempunyai aset, piutang, laba atau kewajiban. Stok historis/RAB menjadi katalog, bukan saldo tersedia. Tanggal/nominal ambigu dan rekening pembayaran harus diperiksa terhadap dokumen asli.

## 3. Kasbon dan klaim lapangan

Cash Advance: pilih personel dan cabang, proyek jika ada, tujuan, batas pertanggungjawaban dan rincian nilai. Simpan draft -> ajukan -> persetujuan pemeriksa -> posting Finance. Jurnal pencairan: debit kasbon, kredit kas.

Expenses: pilih karyawan yang sama dan cabang yang sama, isi nomor kasbon, proyek serta rincian biaya. Unggah struk PDF/PNG/JPEG hingga 5 MB. Posting mengurangi sisa kasbon; kelebihan klaim menjadi utang penggantian. ID bukti yang sudah dipakai klaim posted tidak dapat dipakai kembali. Perbedaan gambar/unggahan ganda tetap memerlukan pemeriksaan manusia.

Pembayaran: arah `PAY` untuk melunasi kelebihan klaim, `ADVANCE_RETURN` untuk pengembalian sisa kasbon. Masukkan nomor dokumen dan nilai kas aktual. Saldo tidak boleh terlampaui; penyelesaian memperbarui dokumen referensi secara atomik.

## 4. Penjualan, pembelian dan pajak

Sales mendukung quotation/order/invoice. Konfirmasi quotation/order tidak membentuk piutang atau jurnal. Untuk invoice, lengkapi pelanggan, tanggal/jatuh tempo, proyek, barang/jasa, gudang dan tarif PPN efektif yang telah ditinjau Finance. Barang stok mengurangi lot FEFO dan membentuk HPP.

Purchase mendukung RFQ/order/bill. RFQ/order tidak menambah stok atau utang. Bill barang stok menerima lot dan membentuk persediaan/utang; bill jasa membentuk beban/utang. Harga pada baris adalah sebelum pajak.

Menu Pembayaran tersedia di sidebar dan alur Sales/Purchase/Expenses/Cash Advance/Maintenance. `RECEIVE` melunasi invoice pelanggan; `PAY` melunasi tagihan pemasok/klaim/servis. Pembayaran boleh parsial. Jika ada potongan PPh, isi nilai kas neto, nilai PPh dan unggah bukti potong. Kas + PPh mengurangi saldo dokumen. Sistem tidak menghitung tarif PPh otomatis atau menerbitkan faktur pajak.

## 5. Gudang, barcode dan FEFO

Buat master WAREHOUSE per cabang (CENTRAL, SITE, OUTLET atau KITCHEN). Gunakan Inventory untuk penerimaan, pemakaian atau transfer. Penerimaan non-pembelian menggunakan akun penyeimbang persediaan yang harus direkonsiliasi Finance.

Barcode dapat membaca kamera ponsel pada HTTPS atau input scanner USB/manual. Pindai kode barang/aset atau nomor/ID lot. Periksa lokasi karena kode lot yang sama dapat ada di beberapa gudang. Label Code128 barang/aset dapat dicetak dari hasil pemindaian. Pada baris pengeluaran, isi lot yang dipindai; mesin posting memeriksa FEFO, tanggal kedaluwarsa, karantina dan kuantitas. Stok negatif dan backdate sebelum mutasi terakhir barang ditolak.

Transfer memerlukan akses ke gudang asal dan tujuan; nilai dipindahkan persis, tanpa laba/rugi. Aset dipindahkan melalui Serah Terima Aset: penerima, cabang, lokasi dan kondisi akan memperbarui master aset saat finalisasi.

## 6. Kuliner: POS, resep dan QC

POS: pilih cabang/outlet/gudang, nama sif, metode CASH/BANK dan barang/jasa. Selesaikan persetujuan/posting untuk membentuk penjualan, pajak dan HPP. Alur ini berbasis dokumen dan memerlukan koneksi; operasi kasir offline, meja restoran, printer fiskal dan food delivery belum tersambung.

Tutup Sif POS: selesaikan/batalkan semua draft sif, masukkan kas fisik hasil penjualan tanpa saldo awal. Sistem menghitung kas penjualan CASH, menyimpan selisih dan mewajibkan penjelasan jika berbeda. Sif yang ditutup tidak dapat menerima posting penjualan tambahan.

Manufacturing: buat master resep/BOM, pilih hasil dan satuan yang sesuai, isi bahan per hasil standar. Produksi mengonsumsi bahan FEFO dan menciptakan lot hasil dengan expiry; nilai bahan menjadi nilai produk hasil tanpa kehilangan sen pembulatan. BOM yang sudah dipakai disetujui/posted harus direvisi dengan kode baru.

Quality: isi checklist dan hasil PASS/FAIL; untuk lot bahan wajib memasukkan suhu terukur dan kedua batas. Suhu di luar rentang harus FAIL. Finalisasi FAIL mengarantina lot dan mengirim notifikasi. Pelepasan karantina memakai pemeriksaan PASS baru dengan tindakan koreksi minimal 10 karakter. Form ini tidak menggantikan penetapan batas HACCP oleh penanggung jawab kompeten.

## 7. Kebersihan/keamanan: proyek, sif, absensi, waktu kerja

Project: buat kontrak/lokasi dan target SLA, lalu WO dengan penanggung jawab, checklist dan target selesai. Finalisasi WO memerlukan progres 100% dan referensi BAST; waktu finalisasi menjadi waktu selesai aktual untuk dashboard.

Attendances -> Jadwal Sif: buat jadwal per personel/proyek/cabang; waktu disimpan sebagai UTC dan ditampilkan WIB. Jadwal tumpang tindih ditolak. Tautkan master karyawan ke ID akun staf melalui administrator/HR agar staf hanya mengajukan absensinya sendiri.

Absensi: pilih tanggal check-in WIB, ambil GPS atau masukkan data yang diperiksa, nomor sif dan check-out jika ada. Sistem menghitung radius beserta akurasi. GPS di luar radius/tidak terkonfigurasi memerlukan alasan pengecualian sebelum persetujuan. Keterlambatan dihitung terhadap sif dan dikirim ke Discuss. GPS browser dapat dipalsukan; supervisor tetap meninjau bukti lapangan. Integrasi mesin sidik jari belum aktif.

Timesheets: catat karyawan, proyek, jam dan uraian. Jam tumpang tindih dan durasi lebih 24 jam per catatan ditolak. Tarif per jam menghasilkan biaya indikatif; tidak otomatis menjadi payroll atau jurnal gaji.

Employees: isi sertifikasi, nomor dan masa berlaku; dashboard menandai sertifikat kedaluwarsa. Maintenance memperbarui jadwal servis aset dan membukukan biaya/utang jika ada nilai servis.

## 8. Pelaporan dan tutup buku

Dashboards menghormati filter cabang. Tabel laba rugi cabang memakai jurnal posted bulan berjalan WIB, sebelum PPN dan tanpa jurnal penutup. WO tepat waktu dibandingkan dengan seluruh WO bulan tersebut; bukan sertifikasi pemenuhan kontrak eksternal.

Accounting: tinjau jurnal, buku besar, neraca saldo, penyesuaian dan laporan. PDF/XLSX tersedia; setiap dokumen operasional juga memiliki PDF. Jurnal posted tidak dapat diubah; koreksi harus dicatat dengan referensi dan ditinjau Finance. Pembalik langsung jurnal yang berasal dari dokumen operasional ditolak untuk mencegah saldo subledger terputus.

Tutup buku hanya setelah semua dokumen periode selesai atau dibatalkan, rekonsiliasi AR/AP/kasbon/stok/pajak dan bukti telah diperiksa. Preview tidak mengubah data. Penutupan membentuk jurnal penutup, meneruskan akun permanen, dan mengunci periode. Angka laporan masa lalu tetap tersedia.

## 9. Penerimaan sebelum pemakaian penuh

Lakukan UAT Finance untuk saldo awal, cut-off, tarif pajak, sumber historis, nama legal dan pemetaan akun. Lakukan uji perangkat nyata untuk kamera, GPS, pencetakan label dan operasi outlet. Uji beban belum dilakukan untuk ribuan pengguna; VM e2-micro adalah kapasitas pilot. Integrasi eksternal memerlukan spesifikasi/API dan konfigurasi tersendiri.


## Pembaruan master data dan pengguna v3

Gunakan menu **Data unggahan** untuk menelusuri enam workbook, memfilter tanggal/cabang/status, meninjau rincian dan memadankan identitas absensi. Panel yang sama tersedia pada Employees, Attendances, Inventory dan Dashboards. Roster default berisi 221 karyawan per 17 November; referensi historis tersedia melalui pilihan cakupan.

Di Settings, gunakan **Hierarki & manajemen pengguna** untuk membuat username/email individual, menetapkan peran, atasan, cabang dan karyawan. Kata sandi awal wajib diganti. Hak baru dan penonaktifan mencabut sesi lama. Baca matriks akses dan langkah pemeriksaan saldo awal stok dalam [laporan uji tuntas v3](LAPORAN_UJI_TUNTAS_V3.md).

Jangan menjadikan angka sumber yang belum ditinjau sebagai ledger resmi. Ringkasan absensi, akun penampung, tanggal dan biaya unit yang belum terkonfirmasi tetap memerlukan keputusan HR/Finance.

## Matriks persetujuan, verifikasi OPS dan kuota proyek

Pemilik (akun superuser) mengatur **Settings → Perusahaan → Matriks persetujuan** per modul Purchase, Pembayaran, Cash Advance dan Expenses:

- **Wajib verifikasi OPS**: setelah diajukan, dokumen menunggu tombol **Verifikasi OPS** dari Supervisor/Manager/Direktur/Administrator yang bukan pembuat. Tombol **Setujui** baru aktif setelah verifikasi.
- **Batas Manager / Batas Direktur (IDR, termasuk pajak)**: nilai ≤ batas Manager disetujui Manager; ≤ batas Direktur disetujui Direktur; di atasnya hanya Administrator/BOD. Kosongkan kedua batas untuk persetujuan satu tingkat seperti sebelumnya. Finance tidak menyetujui dokumen bertingkat; Finance memposting.
- Pembuat, verifikator OPS, pemberi persetujuan dan pemosting jurnal harus orang berbeda (pengecualian hanya akun pemilik untuk bootstrap).

Alur pembelian yang disarankan: **REQUEST** (Permintaan Pembelian dari lapangan; pemasok boleh kosong; tidak membentuk jurnal) → **RFQ** → **ORDER** (PO; diverifikasi OPS dan disetujui sesuai batas) → penerimaan barang → **BILL** (tagihan, diposting Finance) → **Pembayaran** (dapat diberi batas persetujuan terpisah sebagai otorisasi pencairan BOD).

**Kuota pembelian proyek**: buat master *Kuota pembelian proyek* (proyek, barang, kuantitas maksimum, periode). Saat PO (ORDER) dengan proyek tersebut disetujui, kuantitas PO yang sudah disetujui/diposting dijumlahkan. Bila melebihi sisa kuota, persetujuan ditolak dengan pesan "Melebihi batasan permintaan". Administrator dapat melakukan override dengan alasan minimal 10 karakter; alasan dan rincian kuota tercatat di dokumen dan jejak audit. Tagihan (BILL) tidak dihitung agar PO dan tagihannya tidak terhitung ganda.

**Kasbon (FR-CA-003)**: pemegang kasbon tidak dapat mengajukan kasbon baru selama masih ada kasbon yang diajukan, disetujui, atau sudah dicairkan tetapi belum habis dipertanggungjawabkan/dikembalikan.

**Management fee**: centang *Management fee* pada master barang/jasa. PDF dokumen memisahkan baris tersebut ke seksi Management Fee dengan subtotal masing-masing.

**NPWP**: master pelanggan/pemasok hanya menerima NPWP 15/16 digit atau NITKU 22 digit (titik/strip diabaikan). Nilai seperti "not applicable" harus dikosongkan.

## Master data v5: kontrak, aset dan kode lokasi Odoo

- **Karyawan:** isi *Status hubungan kerja*, *Mulai kontrak* dan *Akhir kontrak*. PKWT wajib memiliki tanggal akhir dan jangka waktunya tidak boleh lebih dari 5 tahun (PP 35/2021). Dashboard Employees menampilkan kontrak dan sertifikat yang habis dalam 30 hari.
- **Aset:** *Ruang lingkup* (Head Office/Proyek) sudah diisi dari jejak workbook sumber. *Kelompok harta fiskal* ditetapkan Finance.
- **Gudang:** *Kode lokasi Odoo* membantu rekonsiliasi migrasi. Gudang KBAHO dibuat dengan status menunggu verifikasi. Duplikat dan lokasi GOR yang belum dipetakan tercantum di LAPORAN_DATA_V5.md.
- **Partner:** tandai *PKP* hanya bila NPWP/NITKU tersedia.

## Buku besar 2026 dan laporan manajemen (v6)

- Jurnal Januari–Oktober 2026 KBA telah dibukukan dari *Kertas Kerja Akuntansi KBA 2026* ke periode **Januari s.d. Oktober 2026 (kertas kerja)**. Periode ini dibiarkan terbuka. Koreksi atas temuan dicatat sebagai jurnal penyesuaian di periode tersebut. Saat Finance menutup periode, saldo dibawa ke November.
- Dokumen operasional bertanggal dalam rentang itu tidak dapat diposting lagi agar buku besar tidak terhitung ganda.
- **Accounting → Laporan manajemen** menyajikan laba rugi bertingkat, tren bulanan, posisi, arus kas, biaya terbesar, narasi otomatis dan temuan kertas kerja. Laporan dapat diunduh dalam PDF dan Excel.
- Dashboard laba rugi per cabang menampilkan bulan terakhir yang sudah dibukukan bila bulan berjalan belum memiliki jurnal.
- Rincian rekonsiliasi dan batasan ada di LAPORAN_KEUANGAN_V6.md.

## Penelusuran laporan, rasio dan pasangan tombol workflow (v7)

**Penelusuran (drill-down / drill-up).** Di *Accounting → Laporan keuangan*, klik pos Neraca, Laba rugi, Perubahan modal atau Arus kas. Jendela *Telusur laporan → bukti sumber* membuka:

1. akun buku besar pembentuk pos beserta nilainya;
2. jurnal pembentuk akun (25 per halaman, terbaru lebih dulu);
3. detail jurnal: baris jurnal, baris kertas kerja (file, sheet, baris), register invoice sumber dengan nomor yang sama, dokumen operasional (invoice/PO/WO/kasbon) yang diposting ke jurnal itu, lampiran, dan tautan bukti https di uraian.

Jejak navigasi di bagian atas dipakai untuk naik kembali. Dari detail jurnal, tombol *pos laporan terkait* membawa ke pos Neraca/Laba rugi/Arus kas yang dipengaruhi jurnal itu (drill-up). Nomor jurnal di *Jurnal umum* dan *Buku besar* juga dapat diklik. Relasi hanya ditampilkan bila ada tautan eksplisit; kecocokan nomor yang tidak unik diberi label *perlu verifikasi* dan tidak pernah ditebak dari nama atau nominal.

**Rasio keuangan dan operasional.** Panel *Rasio keuangan & operasional* menampilkan rumus, pembilang, penyebut, dasar periode dan tautan telusur untuk setiap rasio (margin, beban usaha, liabilitas terhadap aset/ekuitas, kas, arus kas operasi, ROA/ROE, perputaran aset, rasio lancar/cepat/kas, DER berbunga, DIO, DSO, interest coverage, penyelesaian dokumen, pertanggungjawaban kasbon, kelulusan QC). Rasio tidak disetahunkan. Bila klasifikasi akun belum ditetapkan atau penyebut nol/negatif, rasio tampil *Belum tersedia* beserta alasannya — bukan nol. Klasifikasi aset/liabilitas lancar, aset cepat, pinjaman berbunga, persediaan, piutang usaha, penjualan kredit dan beban bunga ditetapkan Finance di *Pengaturan → Pemetaan rasio*. Rasio ikut diekspor bersama laporan keuangan dan laporan manajemen.

**Pasangan tombol workflow.**

| Tindakan | Pasangannya | Siapa | Catatan |
|---|---|---|---|
| Ajukan persetujuan | Tarik pengajuan | Pembuat atau pengelola | Alasan minimal 10 karakter; stempel OPS/persetujuan dihapus, dokumen kembali draft |
| Setujui | Tolak (sebelum disetujui) dan Tolak persetujuan (setelah disetujui, sebelum posting) | Pengelola | Alasan wajib |
| Post jurnal draft | Tolak draft / Batalkan draft | Finance/Admin; penolak ≠ pembuat; pembatalan oleh pembuat atau Admin | Draft tidak dihapus: status *Ditolak*/*Dibatalkan* dan jejak audit tersimpan |
| Jurnal diposting | Jurnal pembalik | Finance/Admin | Jurnal posted tetap tidak dapat diedit atau dihapus |
| Sign-off Finance / Persetujuan Direksi | Tarik sign-off; Tolak / kembalikan laporan | Penandatangan atau Admin; penolakan oleh Direksi yang berbeda dari Finance | Sign-off otomatis kedaluwarsa bila buku besar berubah setelah ditandatangani |
| Catat pengecualian Direksi | Cabut pengecualian | Direksi/Admin | Alasan minimal 10 karakter |
| Setujui baris impor | Tolak baris impor | Pengelola | Alasan wajib |

Sign-off dan UAT bisnis tetap harus dilakukan pengguna Finance dan Direksi yang berwenang.

## Rekonsiliasi bank, pemetaan rasio otomatis dan register bukti (v8)

**Rekonsiliasi bank.** *Accounting → Rekonsiliasi bank* menampilkan:

1. cakupan: setiap akun kas/bank bersaldo dan jumlah baris rekening koran yang sudah diimpor;
2. per bulan: mutasi masuk/keluar dan saldo menurut koran dan buku, selisih buku − koran, serta jumlah baris cocok / hanya di koran / hanya di buku;
3. daftar item belum cocok. *Hanya di koran* berarti transaksi bank belum dibukukan (atau dibukukan ke akun bank lain). *Hanya di buku* berarti jurnal tidak terlihat di rekening tersebut; nomor jurnalnya dapat diklik untuk penelusuran sampai bukti.

Baris dianggap cocok bila arah dan nominal sama persis dan tanggal berselisih paling lama 3 hari. Sistem tidak membuat jurnal otomatis; Finance membukukan koreksi sebagai jurnal penyesuaian. Bila saldo awal suatu bulan pada workbook koran berbeda dengan saldo akhir bulan sebelumnya, atau judul sheet tidak sesuai isinya, peringatan ditampilkan dan saldo koran dihitung dari mutasi — cocokkan dengan PDF dari bank.

Rekening koran diimpor dari workbook Finance *Jurnal rekening koran* di Google Drive dengan `scripts/import-bank-statement.ts` (dry-run bawaan; `--apply` untuk menyimpan). Setiap baris diperiksa terhadap saldo berjalan yang tercetak.

**Syarat finalisasi baru:** *Rekening bank direkonsiliasi ke rekening koran s.d. akhir periode*. Setiap rekening bank bersaldo harus memiliki koran sampai bulan terakhir periode dan saldo buku harus sama dengan saldo koran.

**Pemetaan rasio otomatis.** Di *Pengaturan → Klasifikasi akun untuk rasio*, tombol *Usulkan pemetaan otomatis dari bagan akun* mengisi pilihan dari kode dan nama akun:
- aset lancar 111–113 (tanpa pajak tangguhan);
- liabilitas lancar 21x;
- aset cepat: kas dan piutang;
- pinjaman berbunga: akun pinjaman/pembiayaan;
- persediaan, piutang usaha;
- penjualan kredit memerlukan sumber kontrak/invoice dan tidak diisi otomatis;
- beban bunga.

Tinjau, ubah bila perlu, lalu simpan. Script `scripts/apply-ratio-mapping.ts` menerapkan usulan yang sama dan tidak menimpa pemetaan Finance tanpa `--replace`.

**Register bukti transaksi.** Detail jurnal pada penelusuran kini menampilkan baris register bukti (sheet BUKTI kertas kerja) yang tertaut melalui baris treasury (TRS) atau register invoice (INV), beserta status pemeriksaan dan kelengkapannya.

## Dashboard dan siklus akuntansi jasa (v9)

**Membaca angka dashboard.** Kartu utama bagi pengguna keuangan seluruh perusahaan mengambil buku besar pada periode terakhir yang memiliki jurnal POSTED. Kartu menyebutkan periode dan menyediakan tautan penelusuran. Piutang/kasbon adalah saldo akun kontrol yang dipetakan, sehingga belum merupakan aging per invoice atau pertanggungjawaban per pemegang kasbon. Pengguna bercakupan cabang/staf tetap menerima angka dokumen dalam hak aksesnya. Angka sumber IMPORTED tidak ditambahkan ke buku besar. Nol persetujuan berarti belum ada pengajuan, sedangkan saldo yang belum dapat dibuktikan ditulis *Belum tersedia*.

Inventory menampilkan baris saldo stok sumber bila belum ada lot operasional. Buka **Data unggahan** untuk kuantitas per produk/gudang. Selesaikan stock opname, bukti harga, lokasi dan lot/kedaluwarsa sebelum menyiapkan draft saldo awal. Kuantitas satuan berbeda tidak dijumlahkan. RAB merupakan rencana kebutuhan, bukan bukti penerimaan atau stok fisik.

**Accounting → Siklus jasa & CaLK.** Pilih periode, lalu gunakan enam tab berikut.

| Tab | Cara menggunakan dan dasar angka |
|---|---|
| Piutang & utang | Bandingkan akun kontrol, rincian dokumen POSTED dan saldo belum dipadankan. Cari nomor/pihak atau filter kelompok jatuh tempo. Penyelesaian dihitung dari jurnal pembayaran sampai akhir periode; pembayaran setelahnya tidak mengubah aging historis. Tanggal jatuh tempo kosong tetap *Belum diketahui*. Klik nomor dokumen untuk jurnal dan bukti. |
| Profitabilitas site | Pendapatan, beban langsung jasa dan beban lain menjumlah kembali ke laba/rugi perusahaan. Jurnal tanpa proyek eksplisit berada pada *Belum dialokasikan*. Finance/Admin dapat menambahkan alokasi analitis: baris jurnal, proyek, nominal dan rujukan bukti minimal 20 karakter. Total alokasi tidak boleh melebihi nilai baris. Alokasi tidak mengubah jurnal terposting. |
| Biaya jasa & stok | Rasio biaya tenaga kerja terhadap pendapatan memakai periode yang sama dan pemetaan akun yang ditinjau Finance. Mutasi stok ditampilkan per halaman. Payroll neto tidak ditaksir menjadi gaji bruto/lembur/BPJS. |
| Anggaran | Masukkan RAB/RAP per proyek dan kategori Chemical/Tenaga kerja dengan bukti. Anggaran berstatus rencana. Aktual mengikuti akun yang ditinjau dan alokasi proyek. Sisa anggaran belum dapat dipastikan selama biaya perusahaan masih belum dialokasikan. |
| Rencana kas | Kas dasar adalah saldo akhir buku besar. Tambahkan penerimaan/pengeluaran setelah tanggal dasar beserta sumber jadwalnya. Saldo skenario dan kebutuhan talangan dihitung dalam sen. Rencana bukan transaksi aktual dan tidak memposting jurnal. Rencana kosong belum merupakan proyeksi lengkap. |
| CaLK & kebijakan | Pilih kerangka pelaporan berdasarkan keputusan entitas dan bukti. Lengkapi delapan bagian, termasuk kontrak, imbalan kerja, penurunan nilai, komitmen dan kejadian setelah periode. Bila tidak berlaku, jelaskan kajian dan alasannya. Catatan tetap draft sampai tinjauan bisnis selesai. |

Finance/Admin seluruh perusahaan dapat menyimpan draft; Manager/Direktur/Auditor membaca. Periode ditutup terkunci. Simpan memakai nomor versi; jika pengguna lain mengubah data, muat ulang untuk mencegah penimpaan. Excel memuat rincian aging/alokasi, PDF merangkum laporan dan CaLK. Nominal Excel berupa teks desimal presisi dua angka. Perubahan catatan/rencana, pemetaan akun, buku besar atau sumber rekonsiliasi membuat sign-off lama kedaluwarsa.

**Penyesuaian berbukti.** Pada formulir jurnal penyesuaian tersedia panduan gaji/lembur, THR, BPJS/pajak, unbilled, chemical, penyusutan, penurunan nilai dan alokasi prepaid. Pemilihan panduan mewajibkan rujukan bukti dan menyimpan jurnal sebagai DRAFT. Finance tetap menentukan akun, tanggal, nominal dan perlakuan berdasarkan substansi; panduan tidak menghitung kewajiban pajak/gaji otomatis.

**Tinjauan pemetaan rasio.** Buka Settings, tinjau klasifikasi akun, isi rujukan bukti dan centang konfirmasi sebelum menyimpan. Usulan kode/nama akun masih menunggu tinjauan dan nilai terkait ditandai SEMENTARA. Penjualan kredit tidak diisi otomatis. Usulan biaya tenaga kerja/chemical mengikuti nama akun dan perlu diperiksa substansinya. Formulir perusahaan umum mempertahankan pemetaan/tinjauan terkini; hanya panel tinjauan yang menulis stempel pemeriksa.

**Panel kertas kerja sumber.** Tab jasa juga memuat analisis site dari kolom sumber jurnal yang dibukukan, umur sejak invoice pada register INV, rincian terbesar OPS_UTANG, UJI_PAYROLL, PROYEKSI_KAS dan perbandingan RAB tender. Tautan file dan nomor sheet/baris tersedia. Umur sejak invoice berbeda dari umur jatuh tempo kontrak. Selisih kecil tetap masuk saldo terbuka, dan penerimaan yang jumlah/tanggalnya ambigu dihitung sebagai baris belum lengkap. Panel RAB memakai indikasi nilai bulanan × bulan tanggal invoice yang teramati; tinjau kontrak sebelum memakai angka itu sebagai anggaran periode yang disetujui. Analisis sumber dan proyek ERP menjelaskan dua cakupan yang berbeda, sehingga totalnya tidak dijumlahkan.

**Konfirmasi rekening koran.** Kecocokan tanggal/nominal merupakan kandidat pencocokan yang perlu diperiksa Finance. Setiap bulan perlu saldo awal/akhir, mutasi lengkap, kontinuitas dan konfirmasi cakupan. Gunakan Data unggahan untuk meninjau **BANK_STATEMENT_PERIOD** dan mencentang kelengkapan bulan berdasarkan koran asli. Akun bank yang bermutasi tetapi bersaldo akhir nol tetap harus direkonsiliasi. Bulan kosong tidak dianggap nol dan tidak diganti dengan bulan pertama yang tersedia.

Finalisasi setiap perusahaan nyata memerlukan buku besar, daftar periksa, dasar kerangka, CaLK, rekonsiliasi dan dua penandatangan berbeda. Sistem tidak memberikan persetujuan Finance/Direksi atas nama pengguna. Catatan pengecualian hanya melalui tindakan berwenang yang tercatat pada audit.

**Revisi sumber.** Data unggahan mempertahankan versi sumber dan status tinjauan. Revisi terbaru tidak otomatis mengubah invoice operasional, saldo atau jurnal historis. Cocokkan hash, waktu perubahan, baris sumber, bukti bank/pajak dan penerbit sebelum menyetujui. Baris yang dihapus/dikosongkan pada file baru ditahan sebagai CONTROL; penghapusan file bukan pembatalan transaksi.

**Tutup buku.** Pratinjau jurnal penutup kini disertai *neraca saldo penutup*: saldo setelah penyesuaian ditambah jurnal penutup. Hanya akun riil yang boleh bersaldo, dan sistem menandai bila masih ada akun nominal bersaldo atau debit ≠ kredit. Pada periode yang sudah ditutup, neraca saldo penutup dihitung dari jurnal penutup yang diposting.

## Paritas Odoo: termin, harga pemasok, follow-up dan data Odoo (v10)

**Master baru** (Master data):

| Master | Isi | Dipakai untuk |
|---|---|---|
| Termin pembayaran | Jumlah hari dan dasar hitung (tanggal dokumen, akhir bulan, akhir bulan berikutnya, atau N hari lalu tanggal tertentu bulan berikutnya) | Jatuh tempo otomatis |
| Tingkat penagihan (follow-up) | Hari setelah jatuh tempo dan tindakan | Kolom tingkat penagihan di aging piutang |
| Kategori barang | Nama dan induk kategori | Pengelompokan barang |
| Daftar harga pemasok | Pemasok, barang, harga, kuantitas minimum, waktu kirim, masa berlaku | Harga beli otomatis |

Pada master **Pelanggan & pemasok** kini ada *Termin pembayaran pelanggan* dan *Termin pembayaran pemasok*. Pada **Barang & jasa** ada *Kategori* dan *Kode barang/jasa Coretax*.

**Otomatisasi saat menyimpan dokumen** (nilai yang Anda ketik tidak pernah ditimpa):
- Bila *jatuh tempo* kosong, sistem mengisinya dari termin partner: termin pelanggan untuk Sales, termin pemasok untuk Purchase. Dasar perhitungannya dicatat pada dokumen.
- Pada Purchase, baris barang dengan harga 0 diisi dari daftar harga pemasok. Syaratnya: pemasok dan barang sama, berlaku pada tanggal dokumen, dan kuantitas memenuhi minimum. Bila ada harga volume, yang dipakai adalah minimum tertinggi yang terpenuhi.

**Aging piutang** (Accounting → Siklus jasa & CaLK) menampilkan jatuh tempo, hari keterlambatan, dan tingkat penagihan yang sudah tercapai, bila termin pelanggan tercatat.

**Data dari Odoo.** Data diambil read-only dari Odoo perusahaan dengan `scripts/odoo-export.mjs`, lalu diimpor dengan `scripts/import-odoo.ts` (dry-run bawaan):
- PO, RFQ dan tagihan pemasok, invoice yang belum ada, pembayaran, kasbon dan expense masuk berstatus **IMPORTED**. Verifikasi seperti dokumen impor lain sebelum diproses.
- Saldo stok per gudang masuk sebagai data sumber stok berstatus **REVIEW** dengan biaya unit AVCO Odoo. Finance meninjaunya, lalu membuat draft pembukaan saldo.
- Gudang Odoo yang belum memiliki cabang unik perlu diberi cabang di master gudang, lalu importer dijalankan ulang agar saldo stoknya terhubung ke cabang.

Rincian pemetaan dan selisih yang tersisa ada di KAJIAN_PARITAS_ODOO_V10.md.

## KPI terpadu Cleaning, Security, Catering & Manajemen (v11)

Ke-27 KPI dari *Master KPI Terpadu* tampil di tiga tempat:

| Tempat | Isi |
|---|---|
| Beranda (Semua aplikasi) | Skor empat divisi, predikat, dan cakupan bobot |
| Dashboards | Papan lengkap: semua indikator dengan formula, polaritas, target minimum/ideal, bobot, realisasi, skor, status dan dasar/bukti; pilihan bulan evaluasi; input realisasi |
| Mini dashboard setiap modul | KPI yang relevan dengan modul tersebut (misalnya Attendances: CLN-06, SEC-02, SEC-05; Sales: MGT-02, MGT-06; Accounting: MGT-01, MGT-06, CAT-03) |

**Skor.**
- *Higher is better* = realisasi ÷ target ideal.
- *Lower is better* = target ideal ÷ realisasi. Varians biaya (CLN-04) dihitung terhadap tingkat biaya: +5% di atas RAB memberi skor 95,2%.
- *Zero tolerance*: 0 kasus = 100%, satu kasus atau lebih = 0%.
- Batas skor maksimal 100% secara bawaan. Direksi atau Administrator dapat menetapkannya 100–120% di papan KPI.
- Skor divisi dihitung hanya dari indikator yang sudah memiliki realisasi, dan cakupan bobotnya ditampilkan. Indikator tanpa data tidak dianggap 0 maupun 100.
- Predikat: ≥ 95% Sangat Baik, 85–94% Baik, 75–84% Perlu Perbaikan, < 75% Kurang.

**Realisasi otomatis** (tidak dapat ditimpa manual):

| KPI | Dasar perhitungan |
|---|---|
| MGT-01 GPM | Buku besar atas periode fiskal yang memuat bulan tersebut, karena estimasi tenaga kerja dibukukan per periode; rincian per site dari atribusi kertas kerja |
| MGT-06 umur piutang | Rata-rata hari dari tanggal invoice ke tanggal terima. Hanya pelunasan yang tanggal dan nominalnya terbukti |
| CLN-04 chemical | RAB chemical & consumable site yang ditagihkan vs pembelian pada akun chemical. Bila realisasi < 50% RAB, angka hanya indikatif dan dapat diisi dari kartu stok |
| CLN-06 man-power | Absensi harian: hari hadir ÷ hari kerja terjadwal. Proksi, karena personel pengganti belum tercatat |
| MGT-04 turnover | Dihitung bila tanggal keluar karyawan nonaktif lengkap; bila belum, sistem menjelaskan kekurangannya |

**Realisasi manual.** KPI lain diisi bulanan oleh Admin, Direksi, Manager, Finance atau HR melalui tombol *Isi realisasi*. Bukti/sumber data wajib diisi (10–1.000 karakter), dan rentang nilai diperiksa: persen 0–100, skor 1–5, kasus berupa bilangan bulat. Setiap perubahan tercatat di jejak audit. Papan KPI memerlukan akses seluruh perusahaan.

## Pencocokan 3 arah pembelian: PO ↔ penerimaan ↔ tagihan (v12)

Alur: **ORDER** (PO disetujui) → **RECEIPT** (penerimaan barang) → **BILL** (tagihan pemasok) → pembayaran.

1. Setelah barang datang, gudang membuat dokumen Purchase berjenis *RECEIPT*:
   - Isi *Nomor PO (pencocokan 3 arah)*. Daftar pilihan menampilkan PO yang sudah disetujui milik pemasok terpilih.
   - Tekan *Salin sisa baris dari PO* untuk mengisi kuantitas yang belum diterima.
   - Harga penerimaan selalu memakai harga PO.
   - Penerimaan diajukan, disetujui, lalu difinalkan oleh Supervisor/Manager. Penerimaan tidak membentuk jurnal maupun mutasi stok; stok dan hutang tetap terbentuk saat tagihan diposting.
2. Saat tagihan datang, Finance membuat *BILL* dengan nomor PO yang sama. *Salin sisa baris dari PO* mengisi kuantitas yang sudah diterima tetapi belum ditagih.
3. Saat persetujuan, sistem mencocokkan:
   - dipesan (PO);
   - diterima (penerimaan berstatus final; untuk PO hasil impor Odoo memakai kuantitas diterima Odoo);
   - ditagih, termasuk harga per barang.
4. **Pengecualian yang wajib disetujui dengan alasan (minimal 10 karakter):**
   - tagihan melebihi penerimaan;
   - tagihan melebihi PO;
   - harga tagihan di atas harga PO;
   - penerimaan melebihi PO;
   - barang di luar PO;
   - tagihan barang persediaan tanpa PO (bila diwajibkan).

   Nama penyetuju, alasan dan daftar pengecualian disimpan di dokumen dan di jejak audit.
5. Saat posting, pencocokan diperiksa ulang. Bila muncul pengecualian baru yang belum disetujui (misalnya ada tagihan lain untuk PO yang sama), posting ditolak dan dokumen harus ditolak lalu diajukan ulang.

Panel *Pencocokan 3 arah* di modul Purchase menampilkan setiap PO beserta statusnya (*Cocok*, *Menunggu penerimaan*, *Menunggu tagihan*, *Pengecualian perlu persetujuan*, *Pengecualian disetujui*, *PO belum disetujui*), rincian per barang, dan dokumen terkait. Finance/Admin dengan akses seluruh perusahaan dapat mengatur toleransi kuantitas dan harga (0–20%) serta mewajibkan PO untuk tagihan barang persediaan.

## COA standar terpadu dan cost center (v12)

Menu Accounting → *COA standar & cost center* memuat seluruh 173 akun dokumen *COA Terpadu Cleaning, Security & Catering* (147 akun rinci, format X-XXXX), lengkap dengan kategori, saldo normal, akun kontra, divisi dan keterangan fungsinya.

- **Pemetaan akun perusahaan:**
  - Setiap akun yang dipakai mendapat usulan padanan standar, dengan alasannya.
  - Bila seluruh proyek perusahaan berada di satu klaster (KBA: 23 proyek CLEANING), akun pendapatan dan biaya langsung diusulkan ke akun rinci divisi itu. Tanpa bukti klaster, usulan berhenti di akun kelompok dengan tanda *perlu dipecah*.
  - Finance meninjau dan menyimpan pemetaan. KPI (CAT-03 food cost) dan kontribusi pendapatan per lini bisnis hanya memakai pemetaan yang sudah disimpan.
- **Katalog standar:**
  - Status setiap akun: *Aktif di COA*, *Terpetakan*, *Belum ada* atau *Kelompok*.
  - Administrator dapat mengaktifkan akun standar yang belum ada ke COA. COA dipakai bersama seluruh perusahaan. Akun lama tidak diubah kodenya, tidak ada jurnal yang dibentuk, dan akun kelompok (header) tidak dapat dipakai posting.
  - Status *Belum ada* dihitung dari akun yang sudah dipakai. Akun standar yang padanannya belum pernah dipakai tetap berstatus *Belum ada*.
- **Aturan aktivasi** (dipakai untuk KBA pada 3 Desember 2026; dapat dipakai untuk perusahaan lain):
  - Aktifkan hanya akun rinci yang sesuai lini usaha perusahaan atau akun bersama/kantor pusat, dan yang belum punya padanan rinci di COA.
  - Jangan aktifkan akun standar yang sudah punya padanan akun lama, termasuk yang belum dipakai, supaya tidak ada dua akun untuk hal yang sama.
  - Utang pemasok tetap di satu akun kontrol, yaitu akun utang pada pengaturan posting, dengan buku pembantu per pemasok.
  - Selama belum dipakai jurnal, akun yang sudah diaktifkan masih dapat diubah atau dihapus Administrator di menu Accounting → *Master data & saldo awal* → *Daftar akun*.
  - Akun yang sudah dipakai dan akun sistem tidak dapat diubah atau dihapus. Tidak ada fitur menonaktifkan akun.
- **Pemetaan rasio setelah aktivasi:** akun baru belum masuk pemetaan rasio otomatis. `scripts/apply-ratio-mapping.ts --company <ID> --merge` hanya menambahkan akun yang belum terpetakan, tidak menghapus apa pun, dan menolak pemetaan yang sudah diverifikasi Finance. Skrip ini dry-run kecuali diberi `--apply`.
- **Dasar pemetaan:** tetapkan padanan dari isi jurnal dan peran akun pada pengaturan posting, bukan dari namanya saja. Akun yang menggabungkan beberapa akun rinci dipetakan ke akun kelompok (*perlu dipecah*).
- **Profit & cost center:**
  - Profit center ERP adalah cabang dan proyek/kontrak yang sudah ada. Daftar PC/PRJ di dokumen hanya contoh dan tidak diimpor.
  - Templat 11 cost center (CC-00 kantor pusat, CC-01 cleaning, CC-02 security, CC-03 katering) dapat dibuat sebagai master Departemen oleh Admin/Manager/HR.
- **Panduan kritis:** pemotongan PPh 23 (PMK 141/2015), pemisahan utilitas dapur vs kantor, kontrol food cost & spoilage, dan alokasi biaya bersama.

## Dashboard KPI eksekutif (v12)

Papan KPI di Dashboards kini mengikuti dokumen *Executive KPI Dashboard*:

- **Ringkasan:**
  - *Skor konsolidasi perusahaan*, yaitu rata-rata skor divisi yang sudah berdata (jumlah divisi berdata ditampilkan).
  - Status tiap divisi terhadap target minimum skor divisi (bawaan 95%): *Excellent* (≥ target + 3), *On track*, *Watchlist* (sampai 5 poin di bawah target) dan *Kritis*.
- **Grafik:**
  - skor akhir per divisi dengan garis target;
  - tren skor 6 bulan terakhir (tersedia juga dalam tabel);
  - kontribusi pendapatan per lini bisnis dari pemetaan COA yang dikonfirmasi.
- **Tabel unit bisnis/divisi:** jumlah KPI, bobot, target, skor, poin (skor × bobot), status, dan *catatan eksekutif* bulanan. Catatan diisi Direksi, Manajer atau Administrator (10–600 karakter, diaudit).
- **Bagian per divisi:** empat indikator utama, grafik skor capaian per indikator, tabel indikator dengan poin, dan grafik *rincian* (misalnya skor audit per zona, per sif, atau per minggu) bila realisasi manual diisi dengan baris rincian (maksimal 12).
- **Acuan target (ditetapkan Direksi/Administrator):**
  - *Master KPI* (bawaan; target minimum & ideal).
  - *Dashboard KPI eksekutif* (target tunggal). Pada acuan ini:
    - CLN-02 berbobot 20% dan CLN-04 10%;
    - CLN-04 memakai varians absolut;
    - MGT-04 dihitung tahunan;
    - MGT-06 memakai periode penagihan buku besar, yaitu rata-rata saldo piutang ÷ pendapatan kredit bulan berjalan × 30. Pendapatan kredit diambil dari pendapatan yang dijurnal bersama debit piutang, atau dari akun penjualan kredit pemetaan Finance.
  - Realisasi manual menyimpan satuannya. Nilai bulanan tidak dipakai sebagai nilai tahunan bila acuan diganti, dan sebaliknya.
- Angka contoh pada dokumen dashboard tidak dipakai sebagai data.

## Aplikasi mobile Kunci ERP (v12)

Alamat: `/m` (misalnya `https://<alamat-aplikasi>/m`). Login memakai akun yang sama dengan versi web.

**Memasang aplikasi:**
- Android/Chrome: menu ⋮ → *Install app/Tambahkan ke layar utama*, atau tombol *Pasang aplikasi di layar utama* di aplikasi.
- iPhone/Safari: tombol *Bagikan* → *Tambahkan ke Layar Utama*.

| Menu | Fungsi | Pengguna |
|---|---|---|
| Beranda | Absensi hari ini, jumlah dokumen yang menunggu tindakan, ringkasan KPI, dokumen saya | Semua |
| Persetujuan | Verifikasi OPS, setujui, posting atau tolak dokumen sesuai kewenangan. Pengecualian pencocokan 3 arah meminta alasan | Supervisor, Manager, Finance, HR, Admin |
| Absen | Ambil lokasi GPS. Absen masuk membuat draft; absen pulang melengkapi dan mengajukan. Posisi masuk dan pulang diperiksa terhadap radius cabang (jarak + akurasi ≤ radius). Di luar radius wajib diberi alasan untuk peninjauan | Karyawan yang terhubung ke akun |
| Pengajuan | Kasbon dan klaim biaya dengan foto/PDF bukti (foto besar diperkecil otomatis ke batas 5 MB) | Karyawan yang terhubung ke akun |
| Pindai | Kamera atau ketik kode: barang (stok per lot, urutan FEFO), aset (pemegang, lokasi, servis) atau lot | Semua |
| KPI | Papan KPI lengkap termasuk input realisasi dan catatan eksekutif | Akses seluruh perusahaan |

**Ketentuan:**
- Semua tindakan di aplikasi mobile memakai aturan yang sama dengan versi web: pembuat tidak dapat menyetujui dokumennya sendiri, verifikator OPS tidak dapat sekaligus menyetujui, Finance memposting, dan cakupan perusahaan/cabang berlaku. Semua tindakan tercatat di jejak audit.
- Data tidak disimpan di perangkat. Saat offline, aplikasi menampilkan halaman offline dan tidak ada transaksi yang tertunda.
- Absensi dan pengajuan memerlukan master karyawan yang terhubung ke akun (field *ID akun pengguna* di master karyawan diisi HR).

## Monitoring operasional (v13)

Modul **Monitoring** merangkum delapan area per bulan:

1. stok material & chemical;
2. peralatan & mesin;
3. absensi & plotting area;
4. personel;
5. kebersihan area;
6. laporan operasional;
7. job order & penagihan;
8. issue & keluhan.

Ketentuan akses dan tampilan:
- Rekap mengikuti cakupan perusahaan/cabang pengguna.
- Nilai rupiah hanya untuk Administrator, Direksi/Manager, Finance dan Auditor.
- HR melihat tab absensi, personel dan kebersihan.
- Staf dan karyawan mengisi data lewat modul masing-masing.
- Setiap tab punya tombol pintas ke dokumen dan master yang mengisinya. Setiap tabel dapat diunduh sebagai CSV.

**Persiapan master (sekali, lalu dipelihara):**

| Master | Isi | Pengelola |
|---|---|---|
| Area kerja / zona | Proyek, jenis area, lantai, luas, kebutuhan personel per sif, frekuensi pembersihan, target skor (bawaan 90%) | Supervisor/Manager |
| Checklist inspeksi kebersihan | Satu checklist aktif per jenis area (plus checklist Umum). Satu butir per baris; bobot opsional `= 2` | Manager |
| Kategori issue / keluhan | Target respons dan penyelesaian (menit) | Manager |
| Jenis laporan wajib | Frekuensi, batas kirim (hari setelah periode), penerima, proyek/klaster, tanggal mulai wajib | Manager |
| Formasi personel kontrak | Proyek, jabatan, jumlah dibutuhkan, masa berlaku | HR/Manager |
| Batas stok per lokasi | Gudang, barang, stok minimum/maksimum | Logistik/Manager |

Tombol *Template master monitoring* (Administrator/Manager) memasang 7 checklist, 8 kategori issue dan 3 jenis laporan yang belum ada. Master yang sudah ada tidak diubah. Jenis laporan dibuat nonaktif: tinjau frekuensi, batas kirim dan penerima, isi tanggal *Wajib mulai* yang disepakati, lalu aktifkan. Periode sejak tanggal itu langsung dihitung, termasuk periode yang sudah lewat. Selama masih nonaktif, rekap *Laporan operasional* menyebut jumlah jenis laporan yang menunggu diaktifkan. Rekap *Kebersihan area* menyebut master yang masih kurang, misalnya area per proyek yang belum diisi.

**Stok material & chemical:**
- Isi *Kelompok material* dan *Klasifikasi bahaya* pada barang. Bahan berbahaya wajib memiliki referensi LDKB/SDS (Kepmenaker 187/1999) dan sebaiknya APD.
- Gudang site diisi *Proyek yang dilayani*. Pengeluaran stok (ISSUE) tanpa proyek otomatis memakai proyek gudang.
- Lokasi yang saldonya belum pernah dibuka ditandai "Belum dibuka", tidak dianggap stok nol.

**Peralatan:**
- Isi *Ruang lingkup aset = Site/proyek*, *Proyek penempatan* dan *Status kesiapan alat* pada aset.
- Status diperbarui otomatis oleh maintenance (*Status alat setelah pekerjaan*) dan serah terima aset (kondisi).
- KPI CLN-05 baru dinilai bila minimal 80% unit alat site berstatus diketahui, dan hanya untuk bulan berjalan.

**Absensi & plotting area:**
- Jadwal sif kini memuat *Area plotting* (harus pada proyek sif yang sama).
- Tab plotting menampilkan kebutuhan, terplot dan hadir per area untuk tanggal yang dipilih, serta personel terjadwal yang belum absen.
- Rekap kehadiran bulanan memakai register absensi sumber dengan aturan yang sama dengan KPI CLN-06.

**Personel:**
- *Penempatan personel* (dari halaman Employees): karyawan, site tujuan, area, tanggal berlaku, alasan. Dokumen diajukan, disetujui, lalu difinalisasi pada atau setelah tanggal berlaku.
- Saat final, proyek, lokasi dan cabang karyawan diperbarui dan riwayat penempatan disimpan.
- Rincian kontrak/sertifikat hanya tampil untuk HR, Manager, Administrator dan Auditor.

**Inspeksi kebersihan area (Quality):**
1. Pilih *Area diinspeksi*; butir checklist sesuai jenis area muncul.
2. Nilai setiap butir *Lulus/Gagal*. Skor = Σ bobot lulus ÷ Σ bobot. LULUS bila skor ≥ target area.
3. Isi temuan, foto bukti bila ada, ajukan, lalu disetujui Manager.
4. Inspeksi gagal wajib memiliki *Tindakan koreksi* (minimal 10 karakter) sebelum final.

KPI CLN-01 dihitung otomatis dari inspeksi terverifikasi.

**Laporan operasional:**
1. Pilih jenis laporan, proyek dan awal periode (harian: tanggal; mingguan: Senin; bulanan: tanggal 1).
2. *Kirim laporan*: waktu kirim dicap sistem dan ketepatan waktu dinilai terhadap batas kirim.
3. Supervisor/Manager/Administrator menerima laporan.

Satu laporan per jenis, proyek dan periode.

**Job order & penagihan (lembar Pemantauan Laporan GC):**
1. Admin membuat job order: klien, kategori, layanan, quotation/SO, tanggal WO dan pengerjaan, alamat, petugas.
2. OPS memperbarui status, tanggal selesai dan centang dokumen: GC ceklis, job report, fuel form, fuel recap, SO, dokumentasi.
3. *Ajukan instruksi penagihan*. Syaratnya: status Selesai, tanggal selesai, No. SO dan keenam dokumen lengkap.
4. Finance *Terima instruksi penagihan*, menerbitkan invoice di Sales, lalu *Tautkan invoice & tutup* dengan nomor invoice. Nomor harus ada di Sales dengan klien yang sama; job komplimen ditutup tanpa invoice.

Tab *Job order & penagihan* menampilkan:
- perlu ditagih + aging;
- status pembayaran dengan jatuh tempo dan sumber pembayarannya;
- cek silang lembar vs ERP;
- cek kelengkapan data (SO, klien, No. WA, petugas, status, tanggal, dokumen);
- distribusi;
- ringkasan bulanan.

Jatuh tempo diambil dari invoice, lalu termin klien, lalu *Termin bayar* job. Tanpa jatuh tempo, invoice tidak dinyatakan terlambat.

**Impor lembar Pemantauan Laporan GC:**
- Jalankan dry-run dulu: `scripts/import-gc-monitoring.ts --file <xlsx>`. Simpan laporan rinci hanya ke `outputs/`.
- `--apply` membuat job order IMPORTED yang idempoten (per No. SO, atau No. quotation bila SO kosong).
- Perusahaan diambil dari prefiks invoice/quotation.
- Klien diambil dari invoice ERP, atau dari nama yang sama persis.
- Nilai invoice/pembayaran di lembar disimpan sebagai bukti sumber untuk cek silang.
- Setiap job impor wajib diperiksa dan disimpan dengan catatan verifikasi sebelum masuk alur.

**Issue & keluhan:**
1. Pelapor (web atau aplikasi mobile *Pengajuan → Lapor issue*) mengisi proyek, area, kategori, prioritas, sumber, waktu laporan diterima dan uraian (foto opsional), lalu *Laporkan issue*.
2. Supervisor/Manager/Administrator atau penanggung jawab *Catat respons awal*, lalu *Catat penyelesaian*. Waktu dicap sistem; target SLA diambil dari kategori saat issue dicatat.
3. Pelapor dapat *Buka kembali* dengan alasan.
4. Verifikasi penyelesaian dilakukan oleh orang lain selain penyelesai, lalu issue ditutup.

KPI CLN-03 memakai keluhan klien yang terverifikasi.
