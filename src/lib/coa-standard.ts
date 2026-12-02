/**
 * Chart of Accounts (COA) terpadu — Cleaning Service, Security (BUJP) & Culinary Catering, from the
 * owner's reference document (format X-XXXX, dimensi profit center & cost center). This is a reference
 * catalogue: nothing here is posted or activated automatically. Finance maps existing accounts to it
 * and activates missing accounts explicitly (src/lib/coa-mapping.ts).
 */
export type StdCategory = "ASET" | "KEWAJIBAN" | "EKUITAS" | "PENDAPATAN" | "BEBAN";
export type StdDivision = "CLEANING" | "SECURITY" | "CATERING" | "SHARED";
export type StdGroup = "PENDAPATAN" | "HPP" | "BEBAN" | "LAIN" | "PAJAK" | null;
export type StandardAccount = {
  code: string; name: string; type: string; normal: "DEBIT" | "KREDIT"; description: string;
  header: boolean; section: string; category: StdCategory; division: StdDivision; group: StdGroup;
  contra: boolean; cash: boolean; parent: string | null;
};

const sections: Record<string, [string, StdCategory]> = {
  "1": ["1. Aset", "ASET"], "2": ["2. Liabilitas", "KEWAJIBAN"], "3": ["3. Ekuitas", "EKUITAS"], "4": ["4. Pendapatan usaha", "PENDAPATAN"],
  "5": ["5. Beban pokok pendapatan / HPP", "BEBAN"], "6": ["6. Beban operasional", "BEBAN"], "7": ["7. Pendapatan & beban lain-lain", "BEBAN"],
};

// [kode, nama, tipe, saldo normal (D/K), keterangan]; tipe "Header" = akun kelompok (tidak untuk posting).
const rows: [string, string, string, "D" | "K", string][] = [
  ["1-0000", "ASET (ASSETS)", "Header", "D", "Seluruh aset perusahaan."],
  ["1-1000", "ASET LANCAR (CURRENT ASSETS)", "Header", "D", "Kelompok aset lancar perusahaan."],
  ["1-1100", "Kas & Setara Kas", "Header", "D", "Kelompok kas tunai dan rekening bank."],
  ["1-1101", "Kas Kecil – Kantor Pusat (Head Office)", "Kas & Bank", "D", "Operasional harian kantor pusat (sistem imprest)."],
  ["1-1102", "Kas Kecil – Operasional Dapur & Katering", "Kas & Bank", "D", "Belanja pasar harian (fresh market) & darurat dapur."],
  ["1-1103", "Kas Kecil – Operasional Lapangan (Site)", "Kas & Bank", "D", "Dana taktis supervisor area cleaning & security."],
  ["1-1111", "Bank BCA – Rekening Operasional Utama", "Kas & Bank", "D", "Penerimaan piutang klien & pembayaran vendor utama."],
  ["1-1112", "Bank Mandiri – Rekening Payroll & Pajak", "Kas & Bank", "D", "Khusus pembayaran gaji, BPJS, dan setoran pajak."],
  ["1-1113", "Rekening Escrow / Giro Jaminan Tender", "Kas & Bank", "D", "Dana tertahan untuk jaminan proyek/tender pemerintah/swasta."],
  ["1-1200", "Piutang Usaha & Piutang Lainnya", "Header", "D", "Kelompok tagihan kepada pelanggan dan piutang lain."],
  ["1-1201", "Piutang Usaha – Kontrak Cleaning Service", "Piutang Usaha", "D", "Tagihan termin bulanan jasa kebersihan."],
  ["1-1202", "Piutang Usaha – Kontrak Security", "Piutang Usaha", "D", "Tagihan termin bulanan jasa pengamanan."],
  ["1-1203", "Piutang Usaha – Katering Harian Korporat", "Piutang Usaha", "D", "Tagihan katering pabrik/kantor sistem invoice bulanan."],
  ["1-1204", "Piutang Usaha – Katering Event & Pesta", "Piutang Usaha", "D", "Sisa pelunasan (balance due) acara pernikahan/seminar."],
  ["1-1205", "Piutang Belum Difakturkan (Unbilled AR)", "Aset Lancar Lain", "D", "Jasa/katering sudah berjalan akhir bulan, faktur terbit bulan depan."],
  ["1-1209", "Cadangan Kerugian Penurunan Nilai Piutang", "Piutang Usaha", "K", "Estimasi piutang tak tertagih (bad debt allowance)."],
  ["1-1210", "Piutang Karyawan / Kasbon", "Aset Lancar Lain", "D", "Pinjaman staf kantor, satpam, cleaner, atau kru dapur."],
  ["1-1300", "Persediaan (Inventory)", "Header", "D", "Kelompok persediaan bahan baku, kimia, seragam, dan kemasan."],
  ["1-1301", "Persediaan Bahan Kimia & Kebersihan", "Persediaan", "D", "Stok chemical, disinfektan, floor cleaner di gudang pusat."],
  ["1-1302", "Persediaan Consumables Toilet & Area", "Persediaan", "D", "Stok tisu, sabun cuci tangan, plastik sampah (trash bag)."],
  ["1-1303", "Persediaan Seragam & Atribut Cleaning", "Persediaan", "D", "Seragam baru, safety shoes, harness sebelum dibagikan."],
  ["1-1304", "Persediaan Seragam & Perlengkapan Security", "Persediaan", "D", "Seragam PDH/PDL, kopel, tongkat T, borgol, senter baru."],
  ["1-1305", "Persediaan Bahan Baku Makanan Kering", "Persediaan", "D", "Beras, minyak goreng, tepung, bumbu kering, sembako."],
  ["1-1306", "Persediaan Bahan Baku Makanan Basah/Beku", "Persediaan", "D", "Daging, ayam, ikan, frozen food (stok cold storage)."],
  ["1-1307", "Persediaan Kemasan & Alat Makan Sekali Pakai", "Persediaan", "D", "Kardus nasi kotak, lunch box, sendok plastik, cup, wrapping."],
  ["1-1308", "Persediaan Gas LPG & Bahan Bakar Dapur", "Persediaan", "D", "Stok tabung LPG 12 kg / 50 kg industri."],
  ["1-1400", "Uang Muka & Biaya Dibayar Dimuka", "Header", "D", "Kelompok pembayaran di muka untuk sewa, asuransi, dan izin."],
  ["1-1401", "Uang Muka Pembelian ke Supplier", "Aset Lancar Lain", "D", "DP pembelian bahan pangan, mesin cleaning, atau seragam."],
  ["1-1402", "Sewa Kantor & Dapur Pusat Dibayar Dimuka", "Aset Lancar Lain", "D", "Amortisasi sewa bangunan tahunan."],
  ["1-1403", "Asuransi Aset & Kendaraan Dibayar Dimuka", "Aset Lancar Lain", "D", "Polis asuransi mobil box, motor patroli, dan kebakaran dapur."],
  ["1-1404", "Biaya Sertifikasi & Izin Dibayar Dimuka", "Aset Lancar Lain", "D", "Amortisasi izin operasional BUJP, Sertifikat Halal, Laik Sehat."],
  ["1-1500", "Pajak Dibayar Dimuka (Prepaid Taxes)", "Header", "D", "Kelompok pajak yang dipotong pihak ketiga atau dibayar di muka."],
  ["1-1501", "PPN Masukan (VAT In)", "Aset Lancar Lain", "D", "PPN dari pembelian barang/jasa kena pajak (jika PKP)."],
  ["1-1502", "Uang Muka PPh Pasal 23 – Jasa Cleaning", "Aset Lancar Lain", "D", "Bukti potong PPh 23 (2%) dari klien kebersihan (kredit pajak)."],
  ["1-1503", "Uang Muka PPh Pasal 23 – Jasa Security", "Aset Lancar Lain", "D", "Bukti potong PPh 23 (2%) dari klien keamanan (kredit pajak)."],
  ["1-1504", "Uang Muka PPh Pasal 23 – Jasa Boga/Katering", "Aset Lancar Lain", "D", "Bukti potong PPh 23 (2%) dari klien katering (kredit pajak)."],
  ["1-1505", "Angsuran PPh Pasal 25", "Aset Lancar Lain", "D", "Cicilan pajak penghasilan badan bulanan."],
  ["1-2000", "ASET TETAP (FIXED ASSETS)", "Header", "D", "Kelompok aset berwujud dengan masa manfaat lebih dari 1 tahun."],
  ["1-2101", "Tanah & Bangunan (Kantor & Central Kitchen)", "Aset Tetap", "D", "Nilai perolehan properti milik perusahaan."],
  ["1-2102", "Mesin & Peralatan Berat Cleaning Service", "Aset Tetap", "D", "Floor polisher, scrubber, vacuum wet & dry, gondola."],
  ["1-2103", "Peralatan Keamanan & Komunikasi", "Aset Tetap", "D", "Perangkat HT, handheld metal detector, sistem patroli guard tour."],
  ["1-2104", "Mesin & Peralatan Dapur Industri", "Aset Tetap", "D", "Kompor high-pressure, chiller, freezer, oven, rice steamer."],
  ["1-2105", "Perlengkapan Penyajian & Pesta (Banquet)", "Aset Tetap", "D", "Chafing dish, piring porselen, gelas, meja prasmanan, tenda."],
  ["1-2106", "Kendaraan Operasional & Logistik", "Aset Tetap", "D", "Mobil box katering berpendingin, mobil supervisi, motor patroli."],
  ["1-2107", "Inventaris Kantor & Perangkat IT", "Aset Tetap", "D", "Komputer, server, mesin absensi biometrik/wajah di site."],
  ["1-2900", "Akumulasi Penyusutan Aset Tetap", "Header", "K", "Kelompok akun kontra akumulasi depresiasi aset tetap."],
  ["1-2901", "Akumulasi Penyusutan Bangunan", "Akum. Penyusutan", "K", "Kontra akun 1-2101."],
  ["1-2902", "Akumulasi Penyusutan Mesin Cleaning", "Akum. Penyusutan", "K", "Kontra akun 1-2102."],
  ["1-2903", "Akumulasi Penyusutan Peralatan Security", "Akum. Penyusutan", "K", "Kontra akun 1-2103."],
  ["1-2904", "Akumulasi Penyusutan Peralatan Dapur & Banquet", "Akum. Penyusutan", "K", "Kontra akun 1-2104 dan 1-2105."],
  ["1-2905", "Akumulasi Penyusutan Kendaraan", "Akum. Penyusutan", "K", "Kontra akun 1-2106."],
  ["1-2906", "Akumulasi Penyusutan Inventaris Kantor & IT", "Akum. Penyusutan", "K", "Kontra akun 1-2107."],

  ["2-0000", "LIABILITAS (LIABILITIES)", "Header", "K", "Seluruh kewajiban perusahaan."],
  ["2-1000", "LIABILITAS JANGKA PENDEK", "Header", "K", "Kewajiban yang jatuh tempo dalam 12 bulan."],
  ["2-1100", "Utang Usaha (Accounts Payable)", "Header", "K", "Kelompok utang pembelian kredit kepada pemasok/vendor."],
  ["2-1101", "Utang Usaha – Supplier Bahan Makanan & Pasar", "Utang Usaha", "K", "Tagihan pemasok bahan baku katering."],
  ["2-1102", "Utang Usaha – Supplier Chemical & Alat Cleaning", "Utang Usaha", "K", "Tagihan pemasok peralatan & bahan kebersihan."],
  ["2-1103", "Utang Usaha – Vendor Seragam & Atribut", "Utang Usaha", "K", "Tagihan konveksi seragam satpam, cleaner, dan koki."],
  ["2-1104", "Utang Usaha – Subkontraktor & Vendor Umum", "Utang Usaha", "K", "Jasa pest control pihak ketiga, sewa mobil tambahan, dll."],
  ["2-1200", "Beban Masih Harus Dibayar (Accrued)", "Header", "K", "Akrual biaya gaji, BPJS, THR, dan utilitas akhir periode."],
  ["2-1201", "Utang Gaji & Lembur Tenaga Lapangan", "Liabilitas Lancar", "K", "Akrual gaji satpam, cleaner, dan kru dapur yang belum cair."],
  ["2-1202", "Utang Gaji Staf Kantor & Manajemen", "Liabilitas Lancar", "K", "Akrual gaji staf back-office."],
  ["2-1203", "Utang Iuran BPJS Kesehatan", "Liabilitas Lancar", "K", "Potongan karyawan (1%) + porsi perusahaan (4%)."],
  ["2-1204", "Utang Iuran BPJS Ketenagakerjaan", "Liabilitas Lancar", "K", "JKK, JKM, JHT (3,7% + 2%), dan JP (2% + 1%)."],
  ["2-1205", "Cadangan / Akrual THR Keagamaan", "Liabilitas Lancar", "K", "Penyisihan bulanan (1/12 gaji) untuk kewajiban THR."],
  ["2-1206", "Utang Listrik, Air, Gas & Telekomunikasi", "Liabilitas Lancar", "K", "Tagihan utilitas dapur pusat dan kantor akhir bulan."],
  ["2-1300", "Utang Pajak (Taxes Payable)", "Header", "K", "Kelompok kewajiban pemungutan, pemotongan, dan setoran pajak."],
  ["2-1301", "PPN Keluaran (VAT Out)", "Liabilitas Lancar", "K", "PPN yang dipungut dari klien atas invoice jasa/katering."],
  ["2-1302", "Utang PPh Pasal 21 (Karyawan & Tenaga Lepas)", "Liabilitas Lancar", "K", "Potongan pajak penghasilan gaji staf, satpam, dan daily worker."],
  ["2-1303", "Utang PPh Pasal 23 (Jasa Vendor)", "Liabilitas Lancar", "K", "Potongan PPh 23 atas jasa subkontraktor/perawatan mesin."],
  ["2-1304", "Utang PPh Pasal 4(2) Final", "Liabilitas Lancar", "K", "Potongan pajak sewa gedung/dapur (10%) atau omzet UMKM (0,5%)."],
  ["2-1305", "Utang Pajak Daerah (PB1) – Jika Ada", "Liabilitas Lancar", "K", "Khusus jika ada lini kafe/resto dine-in (10% pajak daerah)."],
  ["2-1306", "Utang PPh Badan (Pasal 29)", "Liabilitas Lancar", "K", "Kurang bayar pajak penghasilan tahunan perusahaan."],
  ["2-1400", "Pendapatan Diterima Dimuka & Titipan", "Header", "K", "Uang muka pelanggan dan dana titipan karyawan."],
  ["2-1401", "Uang Muka Pelanggan – Katering Event", "Liabilitas Lancar", "K", "DP (down payment) klien untuk acara yang belum terlaksana."],
  ["2-1402", "Pendapatan Diterima Dimuka – Kontrak Jasa", "Liabilitas Lancar", "K", "Pembayaran kontrak cleaning/security di muka untuk beberapa bulan."],
  ["2-1403", "Titipan Jaminan Seragam / KTA Karyawan", "Liabilitas Lancar", "K", "Dana titipan satpam/cleaner yang dikembalikan saat resign baik-baik."],
  ["2-2000", "LIABILITAS JANGKA PANJANG", "Header", "K", "Kewajiban dengan jangka waktu pelunasan lebih dari 1 tahun."],
  ["2-2101", "Utang Pembiayaan / Leasing Kendaraan", "Liabilitas Jk. Pjg", "K", "Cicilan mobil box katering dan kendaraan operasional (> 1 tahun)."],
  ["2-2102", "Utang Bank Jangka Panjang", "Liabilitas Jk. Pjg", "K", "Kredit investasi peralatan dapur/gedung."],
  ["2-2103", "Liabilitas Imbalan Kerja (Cadangan Pesangon)", "Liabilitas Jk. Pjg", "K", "Penyisihan imbalan pascakerja sesuai PSAK 219 / UU Cipta Kerja."],

  ["3-0000", "EKUITAS (EQUITY)", "Header", "K", "Seluruh ekuitas pemilik."],
  ["3-1000", "Modal Saham / Disetor", "Ekuitas", "K", "Modal dasar yang ditempatkan dan disetor penuh oleh pemegang saham."],
  ["3-2000", "Tambahan Modal Disetor (Agio)", "Ekuitas", "K", "Selisih lebih setoran modal di atas nilai nominal."],
  ["3-3000", "Saldo Laba Ditahan (Retained Earnings)", "Ekuitas", "K", "Akumulasi laba bersih tahun-tahun sebelumnya yang tidak dibagi."],
  ["3-4000", "Laba / Rugi Tahun Berjalan", "Ekuitas", "K", "Laba/rugi bersih periode akuntansi aktif (otomatis di sistem)."],
  ["3-5000", "Dividen / Prive Pemilik", "Ekuitas", "D", "Pembagian laba kepada pemegang saham (mengurangi ekuitas)."],

  ["4-0000", "PENDAPATAN USAHA (REVENUE)", "Header", "K", "Seluruh pendapatan usaha."],
  ["4-1000", "PENDAPATAN JASA CLEANING SERVICE", "Header", "K", "Gunakan Cost Center DEPT-01 & Profit Center Project/Cabang."],
  ["4-1101", "Pendapatan Kontrak Cleaning Rutin (Manpower)", "Pendapatan", "K", "Tagihan bulanan penyediaan tenaga daily cleaning (gedung/pabrik)."],
  ["4-1102", "Pendapatan Management Fee Cleaning", "Pendapatan", "K", "Khusus kontrak cost-plus yang memisahkan gaji & fee manajemen."],
  ["4-1103", "Pendapatan General Cleaning & Deep Cleaning", "Pendapatan", "K", "Proyek pembersihan pasca-konstruksi, poles marmer, cuci karpet."],
  ["4-1104", "Pendapatan High-Rise Cleaning (Gondola/Rope)", "Pendapatan", "K", "Pembersihan kaca luar gedung bertingkat."],
  ["4-1105", "Pendapatan Pest Control & Hygiene Service", "Pendapatan", "K", "Jasa pembasmian hama, fogging, dan sewa sanitizer dispenser."],
  ["4-1106", "Pendapatan Penggantian Consumables Klien", "Pendapatan", "K", "Penagihan tisu/sabun jika ditagih terpisah dari paket tenaga kerja."],
  ["4-2000", "PENDAPATAN JASA SECURITY (BUJP)", "Header", "K", "Gunakan Cost Center DEPT-02 & Profit Center Project/Cabang."],
  ["4-2101", "Pendapatan Kontrak Pengamanan Rutin (Satpam)", "Pendapatan", "K", "Tagihan bulanan personel pengamanan di kantor, pabrik, perumahan."],
  ["4-2102", "Pendapatan Management Fee Security", "Pendapatan", "K", "Khusus kontrak yang memisahkan komponen gaji & management fee."],
  ["4-2103", "Pendapatan Pengamanan Event & Pengawalan VIP", "Pendapatan", "K", "Jasa pengamanan konser, pameran, RUPS, atau pengawalan khusus."],
  ["4-2104", "Pendapatan Konsultasi Keamanan & Sistem CCTV", "Pendapatan", "K", "Jasa audit keamanan (security assessment) dan instalasi perangkat."],
  ["4-3000", "PENDAPATAN KULINER & KATERING", "Header", "K", "Gunakan Cost Center DEPT-03 & Profit Center Project/Cabang."],
  ["4-3101", "Pendapatan Katering Harian Karyawan / Pabrik", "Pendapatan", "K", "Kontrak makan siang/malam shift karyawan pabrik & perkantoran."],
  ["4-3102", "Pendapatan Katering Prasmanan (Buffet Event)", "Pendapatan", "K", "Katering acara pernikahan, seminar, peresmian, dan jamuan resmi."],
  ["4-3103", "Pendapatan Nasi Kotak (Meal Box) & Snack Box", "Pendapatan", "K", "Pesanan paket kotak harian maupun acara."],
  ["4-3104", "Pendapatan Coffee Break & Corporate Hampers", "Pendapatan", "K", "Paket kudapan rapat dan bingkisan hari raya."],
  ["4-3105", "Pendapatan Sewa Alat Pesta & Jasa Pramusaji", "Pendapatan", "K", "Tambahan sewa peralatan banquet dan jasa waiters tambahan."],
  ["4-3106", "Pendapatan Ongkos Kirim Katering", "Pendapatan", "K", "Biaya pengiriman yang dibebankan ke pelanggan."],
  ["4-9000", "PENGURANG PENDAPATAN", "Header", "D", "Akun kontra pendapatan untuk potongan dan penalti kontrak."],
  ["4-9101", "Potongan / Diskon Penjualan", "Pendapatan", "D", "Diskon komersial yang diberikan pada invoice."],
  ["4-9102", "Klaim / Penalti SLA (Service Level Agreement)", "Pendapatan", "D", "Potongan tagihan akibat denda keterlambatan/absensi/komplain klien."],

  ["5-0000", "BEBAN POKOK PENDAPATAN / HPP (COGS)", "Header", "D", "Seluruh biaya langsung jasa dan produksi."],
  ["5-1000", "BEBAN LANGSUNG – CLEANING SERVICE", "Header", "D", "Gunakan Cost Center DEPT-01 & Profit Center Project/Cabang."],
  ["5-1101", "Gaji Pokok & Tunjangan Tetap Cleaner", "HPP", "D", "Gaji pokok, tunjangan jabatan team leader / supervisor lapangan."],
  ["5-1102", "Upah Lembur & Tenaga Pengganti (Backup)", "HPP", "D", "Biaya lembur serta upah tenaga harian pengganti personel absen."],
  ["5-1103", "Tunjangan Transport & Makan Cleaner", "HPP", "D", "Tunjangan tidak tetap personel kebersihan di lokasi klien."],
  ["5-1104", "Beban BPJS Kesehatan & Ketenagakerjaan Cleaner", "HPP", "D", "Porsi iuran BPJS yang ditanggung perusahaan untuk tenaga cleaner."],
  ["5-1105", "Beban Alokasi THR Cleaner", "HPP", "D", "Pembebanan bulanan cadangan THR tenaga kebersihan."],
  ["5-1106", "Pemakaian Bahan Kimia & Consumables Cleaning", "HPP", "D", "Nilai pemakaian chemical, tisu, sabun di lokasi proyek."],
  ["5-1107", "Beban Seragam & Alat Pelindung Diri (APD) Cleaner", "HPP", "D", "Pembebanan seragam, sepatu safety, masker, sarung tangan."],
  ["5-1108", "Jasa Subkontraktor Pest Control / Gondola", "HPP", "D", "Biaya pihak ketiga jika proyek disubkontrakkan."],
  ["5-2000", "BEBAN LANGSUNG – SECURITY (BUJP)", "Header", "D", "Gunakan Cost Center DEPT-02 & Profit Center Project/Cabang."],
  ["5-2101", "Gaji Pokok & Tunjangan Tetap Anggota Security", "HPP", "D", "Gaji pokok Satpam, Danru (Komandan Regu), dan Chief Security."],
  ["5-2102", "Upah Lembur & Backup Personel Security", "HPP", "D", "Biaya lembur shift dan pengganti personel berhalangan."],
  ["5-2103", "Tunjangan Transport & Makan Security", "HPP", "D", "Tunjangan kehadiran/makan anggota di lokasi klien."],
  ["5-2104", "Beban BPJS Kesehatan & Ketenagakerjaan Security", "HPP", "D", "Porsi iuran BPJS perusahaan untuk personel pengamanan."],
  ["5-2105", "Beban Alokasi THR Security", "HPP", "D", "Pembebanan bulanan cadangan THR personel security."],
  ["5-2106", "Beban Seragam PDH/PDL & Perlengkapan Tugas", "HPP", "D", "Pembebanan seragam, kopel, tongkat, sepatu PDL, jas hujan."],
  ["5-2107", "Biaya Pendidikan Gada Pratama & Pembuatan KTA", "HPP", "D", "Biaya sertifikasi wajib kepolisian & Kartu Tanda Anggota satpam."],
  ["5-2108", "Biaya Koordinasi Lingkungan & Patroli Area", "HPP", "D", "Biaya operasional keamanan lingkungan sekitar site klien."],
  ["5-3000", "HARGA POKOK PRODUKSI – KULINER & KATERING", "Header", "D", "Gunakan Cost Center DEPT-03 & Profit Center Project/Cabang."],
  ["5-3101", "Pemakaian Bahan Baku Protein (Daging, Ayam, Ikan)", "HPP", "D", "Komponen food cost utama berbiaya tinggi."],
  ["5-3102", "Pemakaian Bahan Baku Sayur, Buah & Bahan Segar", "HPP", "D", "Belanja pasar harian bahan segar (perishables)."],
  ["5-3103", "Pemakaian Sembako, Beras, Minyak & Bumbu", "HPP", "D", "Pemakaian bahan kering dari gudang katering."],
  ["5-3104", "Pemakaian Kemasan, Kotak Makan & Alat Sekali Pakai", "HPP", "D", "Box makanan, plastik, tisu basah, sendok garpu plastik."],
  ["5-3105", "Pemakaian Gas LPG, Air & Listrik Produksi Dapur", "HPP", "D", "Energi langsung yang digunakan untuk proses memasak."],
  ["5-3106", "Gaji & Upah Tenaga Produksi Dapur (Chef & Cook)", "HPP", "D", "Gaji kepala koki, juru masak, cook helper, dan steward cuci piring."],
  ["5-3107", "Upah Kru Banquet, Pramusaji & Daily Worker", "HPP", "D", "Upah harian tenaga penyaji acara pernikahan/prasmanan."],
  ["5-3108", "Beban BPJS & Alokasi THR Tenaga Dapur", "HPP", "D", "Tunjangan jaminan sosial dan THR karyawan tetap dapur."],
  ["5-3109", "Biaya Pengiriman & Logistik Katering", "HPP", "D", "BBM mobil box, tol, parkir, dan sewa kendaraan angkut makanan."],
  ["5-3110", "Beban Kerusakan, Basi & Susut Bahan (Spoilage)", "HPP", "D", "Kerugian bahan makanan kadaluwarsa, rusak, atau kelebihan masak."],

  ["6-0000", "BEBAN OPERASIONAL (OPEX)", "Header", "D", "Seluruh beban operasional."],
  ["6-1000", "BEBAN PENJUALAN & PEMASARAN", "Header", "D", "Kelompok biaya pemasaran, komisi sales, dan tender."],
  ["6-1101", "Gaji & Tunjangan Tim Sales / Account Executive", "Beban", "D", "Gaji tetap staf pemasaran dan pengembangan bisnis."],
  ["6-1102", "Komisi & Insentif Penjualan Kontrak / Event", "Beban", "D", "Bonus pencapaian target kontrak baru atau acara katering."],
  ["6-1103", "Biaya Food Tasting & Sampel Produk", "Beban", "D", "Biaya pembuatan makanan uji coba (test food) untuk calon klien."],
  ["6-1104", "Biaya Iklan Digital, Brosur & Website", "Beban", "D", "Pemasangan iklan media sosial, Google Ads, dan cetak katalog."],
  ["6-1105", "Biaya Tender, Dokumen Penawaran & Jamuan Klien", "Beban", "D", "Biaya pembelian dokumen lelang/tender dan entertainment klien."],
  ["6-2000", "BEBAN UMUM & ADMINISTRASI (G&A)", "Header", "D", "Kelompok biaya administrasi kantor pusat dan manajemen."],
  ["6-2101", "Gaji Direksi, Manajemen & Staf Kantor Pusat", "Beban", "D", "Gaji bagian Keuangan, HRD, Purchasing, Admin, dan Direksi."],
  ["6-2102", "Beban BPJS & Alokasi THR Staf Kantor Pusat", "Beban", "D", "Jaminan sosial dan cadangan THR karyawan non-lapangan."],
  ["6-2103", "Beban Sewa Kantor Pusat & Dapur Produksi", "Beban", "D", "Amortisasi sewa bangunan operasional bulanan."],
  ["6-2104", "Beban Listrik, Air, Internet & Telepon Kantor", "Beban", "D", "Utilitas khusus area perkantoran (terpisah dari meteran dapur)."],
  ["6-2105", "Beban Alat Tulis Kantor (ATK) & Cetakan", "Beban", "D", "Kertas, tinta printer, formulir checklist kebersihan & buku mutasi satpam."],
  ["6-2106", "Beban Rekrutmen, Psikotes & Pemeriksaan SKCK", "Beban", "D", "Biaya seleksi calon karyawan baru, cek kesehatan (medical check-up)."],
  ["6-2107", "Beban Pelatihan & Pengembangan Internal", "Beban", "D", "Pelatihan hospitality, K3 (Keselamatan Kerja), dan food safety."],
  ["6-2108", "Beban Perizinan, Legalitas & Sertifikasi", "Beban", "D", "Izin operasional BUJP Mabes Polri, Sertifikat Halal MUI, SLHS Dinkes, ISO."],
  ["6-2109", "Beban Jasa Konsultan, Akuntan & Audit", "Beban", "D", "Jasa konsultan pajak, notaris, dan audit laporan keuangan."],
  ["6-2110", "Beban Perjalanan Dinas & Transportasi Manajemen", "Beban", "D", "Kunjungan supervisi direksi/manajer ke lokasi klien luar kota."],
  ["6-3000", "BEBAN PEMELIHARAAN & PENYUSUTAN", "Header", "D", "Kelompok biaya servis peralatan, kendaraan, dan depresiasi."],
  ["6-3101", "Pemeliharaan & Servis Mesin Cleaning", "Beban", "D", "Penggantian pad, sikat mesin polisher, dan servis motor vakum."],
  ["6-3102", "Pemeliharaan & Servis Peralatan Dapur", "Beban", "D", "Servis chiller, pembersihan exhaust hood, dan kalibrasi alat."],
  ["6-3103", "Pemeliharaan & Servis Kendaraan Operasional", "Beban", "D", "Ganti oli, ban, pajak STNK, dan KIR mobil box katering."],
  ["6-3104", "Pemeliharaan Gedung Kantor & Dapur", "Beban", "D", "Perbaikan ringan bangunan, pengecatan, dan sanitasi kantor."],
  ["6-3105", "Beban Penyusutan Bangunan", "Beban", "D", "Beban penyusutan bulanan aset 1-2101."],
  ["6-3106", "Beban Penyusutan Mesin Cleaning & Security", "Beban", "D", "Beban penyusutan bulanan aset 1-2102 & 1-2103."],
  ["6-3107", "Beban Penyusutan Peralatan Dapur & Banquet", "Beban", "D", "Beban penyusutan bulanan aset 1-2104 & 1-2105."],
  ["6-3108", "Beban Penyusutan Kendaraan & Inventaris Kantor", "Beban", "D", "Beban penyusutan bulanan aset 1-2106 & 1-2107."],
  ["6-3109", "Beban Asuransi Aset, Kendaraan & Tanggung Gugat", "Beban", "D", "Amortisasi asuransi aset dan Public Liability Insurance di lokasi klien."],
  ["6-3110", "Beban Kerugian Piutang Tak Tertagih", "Beban", "D", "Pembentukan penyisihan atau penghapusan piutang macet."],

  ["7-0000", "PENDAPATAN & BEBAN LAIN-LAIN", "Header", "D", "Pos di luar kegiatan operasional utama."],
  ["7-1000", "PENDAPATAN LAIN-LAIN", "Header", "K", "Pendapatan di luar kegiatan operasional utama perusahaan."],
  ["7-1101", "Pendapatan Bunga Bank / Jasa Giro", "Pendapatan Lain", "K", "Bunga rekening bank (neto setelah pajak final 20%)."],
  ["7-1102", "Penjualan Limbah Dapur & Minyak Jelantah", "Pendapatan Lain", "K", "Penjualan minyak goreng bekas (used cooking oil) dan kardus bekas."],
  ["7-1103", "Laba Penjualan Aset Tetap", "Pendapatan Lain", "K", "Keuntungan saat menjual mesin lama atau kendaraan bekas."],
  ["7-2000", "BEBAN LAIN-LAIN & PAJAK PENGHASILAN", "Header", "D", "Beban non-operasional, bunga pinjaman, dan pajak penghasilan badan."],
  ["7-2101", "Beban Administrasi Bank & Biaya Transfer", "Beban Lain", "D", "Biaya bulanan bank, biaya BI-FAST/RTGS payroll."],
  ["7-2102", "Beban Bunga Pinjaman & Leasing", "Beban Lain", "D", "Porsi bunga cicilan kredit bank atau pembiayaan kendaraan."],
  ["7-2103", "Beban Denda & Sanksi Administrasi Pajak", "Beban Lain", "D", "Sanksi keterlambatan lapor/bayar pajak (tidak dapat dibiayakan secara fiskal)."],
  ["7-2104", "Rugi Penjualan / Penghapusan Aset Tetap", "Beban Lain", "D", "Kerugian akibat alat rusak berat/hilang sebelum masa manfaat habis."],
  ["7-2901", "Beban Pajak Penghasilan Badan (PPh Kini)", "Beban Pajak", "D", "Beban pajak penghasilan korporasi pada akhir tahun fiskal."],
];

/** Accounts tied to one business line in the document; the rest are shared. */
const divisionOf = (code: string, name: string): StdDivision => {
  if (/^[45]-1/.test(code) || ["1-1201", "1-1301", "1-1302", "1-1303", "1-1502", "1-2102", "1-2902", "2-1102"].includes(code)) return "CLEANING";
  if (/^[45]-2/.test(code) || ["1-1202", "1-1304", "1-1503", "1-2103", "1-2903"].includes(code)) return "SECURITY";
  if (/^[45]-3/.test(code) || ["1-1102", "1-1203", "1-1204", "1-1305", "1-1306", "1-1307", "1-1308", "1-1504", "1-2104", "1-2105", "1-2904", "2-1101", "2-1401", "7-1102"].includes(code)) return "CATERING";
  void name;
  return "SHARED";
};
/** Statement group used by the management report and KPI (same groups as the working-paper ledger). */
export const standardGroup = (code: string): StdGroup =>
  code.startsWith("4-") ? "PENDAPATAN" : code.startsWith("5-") ? "HPP" : code.startsWith("6-") ? "BEBAN" : code.startsWith("7-29") ? "PAJAK" : code.startsWith("7-") ? "LAIN" : null;
const CONTRA = new Set(["1-1209", "1-2900", "1-2901", "1-2902", "1-2903", "1-2904", "1-2905", "1-2906", "3-5000", "4-9000", "4-9101", "4-9102"]);
// Restricted tender escrow (1-1113) is shown with cash but is not cash & cash equivalents for the cash flow.
const CASH = new Set(["1-1101", "1-1102", "1-1103", "1-1111", "1-1112"]);
const parentOf = (code: string, all: Set<string>) => {
  const [s, rest] = code.split("-");
  for (const candidate of [`${s}-${rest.slice(0, 2)}00`, `${s}-${rest.slice(0, 1)}000`, `${s}-0000`]) if (candidate !== code && all.has(candidate)) return candidate;
  return null;
};
const codes = new Set(rows.map((r) => r[0]));

export const standardAccounts: StandardAccount[] = rows.map(([code, name, type, normal, description]) => {
  const section = code[0];
  const category: StdCategory = section === "7" ? (code.startsWith("7-1") ? "PENDAPATAN" : "BEBAN") : sections[section][1];
  return {
    code, name, type, normal: normal === "D" ? "DEBIT" : "KREDIT", description, header: type === "Header", section: sections[section][0],
    category, division: divisionOf(code, name), group: standardGroup(code), contra: CONTRA.has(code), cash: CASH.has(code), parent: parentOf(code, codes),
  };
});
export const standardByCode = new Map(standardAccounts.map((a) => [a.code, a]));
export const isStandardCode = (code: string) => /^\d-\d{4}$/.test(code);

/** Profit centers in the document are examples (branches and projects); ERP branches and projects are the real ones. */
export const referenceProfitCenters = [
  { code: "PC-JKT-01", name: "Cabang Jakarta Pusat & Selatan", unit: "Unit Bisnis Terpadu", scope: "Area Sudirman, Thamrin, Kuningan, TB Simatupang" },
  { code: "PC-JKT-02", name: "Cabang Jakarta Utara & Timur", unit: "Unit Bisnis Terpadu", scope: "Kawasan Industri Pulogadung, Sunter, Kelapa Gading" },
  { code: "PC-BKS-01", name: "Cabang Bekasi & Cikarang", unit: "Unit Bisnis Terpadu", scope: "Kawasan Industri MM2100, Jababeka, EJIP, Lippo Cikarang" },
  { code: "PC-TGR-01", name: "Cabang Tangerang & Banten", unit: "Unit Bisnis Terpadu", scope: "BSD, Alam Sutera, Kawasan Industri Cikupa & Jatake" },
  { code: "PC-BDG-01", name: "Cabang Bandung & Jawa Barat", unit: "Unit Bisnis Terpadu", scope: "Kota Bandung, Cimahi, Rancaekek, Karawang" },
  { code: "PC-SBY-01", name: "Cabang Surabaya & Jawa Timur", unit: "Unit Bisnis Terpadu", scope: "SIER Rungkut, Gresik, Sidoarjo" },
  { code: "PRJ-CLN-001", name: "Project Cleaning – Gedung Perkantoran A", unit: "Cleaning Service", scope: "Kontrak jangka panjang 24 bulan (45 personel)" },
  { code: "PRJ-SEC-001", name: "Project Security – Kawasan Pabrik B", unit: "Security (BUJP)", scope: "Kontrak pengamanan 24 jam / 3 shift (60 personel)" },
  { code: "PRJ-CAT-001", name: "Project Catering – Pabrik Manufaktur C", unit: "Culinary & Catering", scope: "Kontrak katering harian 1.200 porsi/hari (2 shift)" },
  { code: "PRJ-EVT-001", name: "Project Catering – Event & Banquet", unit: "Culinary & Catering", scope: "Proyek insidental pernikahan, seminar, dan pameran" },
];

/** Cost centers (departments); Finance/HR may create them as Department masters. */
export const referenceCostCenters: { code: string; name: string; division: "HEAD_OFFICE" | "CLEANING" | "SECURITY" | "CATERING"; responsibility: string }[] = [
  { code: "CC-00-DIR", name: "Direksi & Manajemen Eksekutif", division: "HEAD_OFFICE", responsibility: "Pengawasan strategis & tata kelola perusahaan" },
  { code: "CC-00-FIN", name: "Keuangan, Akuntansi & Perpajakan", division: "HEAD_OFFICE", responsibility: "Pembukuan, penagihan, pembayaran, dan pelaporan pajak" },
  { code: "CC-00-HRD", name: "Human Resources & GA (HRGA)", division: "HEAD_OFFICE", responsibility: "Rekrutmen, payroll, BPJS, pelatihan, dan legalitas" },
  { code: "CC-00-PRC", name: "Purchasing, Gudang & Logistik Pusat", division: "HEAD_OFFICE", responsibility: "Pengadaan bahan baku, chemical, seragam, dan armada" },
  { code: "CC-00-SLS", name: "Sales, Marketing & Tender", division: "HEAD_OFFICE", responsibility: "Akuisisi klien baru, penyusunan proposal & tender" },
  { code: "CC-01-OPS", name: "Operasional Cleaning Service", division: "CLEANING", responsibility: "Supervisi lapangan, manajemen chemical & mesin cleaning" },
  { code: "CC-01-SPC", name: "Specialized Cleaning & Pest Control", division: "CLEANING", responsibility: "Tim proyek general cleaning, gondola, dan pest control" },
  { code: "CC-02-OPS", name: "Operasional Security (BUJP)", division: "SECURITY", responsibility: "Komando regu, patroli area, dan manajemen shift satpam" },
  { code: "CC-02-TRN", name: "Pendidikan & Sertifikasi Gada Pratama", division: "SECURITY", responsibility: "Pelatihan wajib kepolisian, KTA, dan penyegaran anggota" },
  { code: "CC-03-KIT", name: "Central Kitchen & Produksi Makanan", division: "CATERING", responsibility: "Tim chef, cook, helper, dan pengendalian mutu pangan" },
  { code: "CC-03-BNQ", name: "Banquet, Pramusaji & Logistik Katering", division: "CATERING", responsibility: "Penyajian event, distribusi meal box, dan peralatan pesta" },
];

/** Critical guidance from the document (accounting, cost centers and Indonesian tax). */
export const coaGuidance = [
  { title: "Pemotongan PPh Pasal 23 (PMK No. 141/PMK.03/2015)", text: "Untuk jasa outsourcing Cleaning & Security, klien memotong PPh 23 sebesar 2% dari Management Fee apabila tagihan memisahkan secara jelas rincian gaji tenaga kerja (dilampiri daftar gaji/bukti bayar) dan management fee. Jika tidak dipisahkan, PPh 23 (2%) dipotong dari total tagihan bruto. Untuk jasa katering, PPh 23 (2%) dipotong dari total nilai tagihan bruto." },
  { title: "Pemisahan utilitas dapur vs kantor", text: "Gunakan sub-meteran listrik dan air terpisah untuk dapur produksi. Pemakaian gas LPG, listrik, dan air produksi dicatat ke HPP (5-3105) untuk akurasi Gross Profit Margin katering, sedangkan utilitas kantor dicatat ke OPEX (6-2104)." },
  { title: "Kontrol food cost & spoilage", text: "Selisih antara pemakaian resep standar dan hasil stock opname gudang bahan makanan wajib dibukukan ke akun 5-3110 (Beban Kerusakan, Basi & Susut Bahan) untuk mendeteksi kebocoran produksi." },
  { title: "Alokasi biaya bersama (shared services)", text: "Biaya kantor pusat (CC-00-*) dapat dialokasikan ke masing-masing Profit Center pada akhir bulan berdasarkan proporsi pendapatan atau jumlah personel (headcount) per proyek." },
];
