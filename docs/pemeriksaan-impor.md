# Pemeriksaan impor RADISTER

**Cakupan:** impor Data Siswa, Biodata Siswa, Wali Kelas, Guru Mapel, Master Kelas, serta DKN Admin. Permintaan penyamaan pemeriksaan impor pada 14 Desember 2026 menjadi acuan perilaku berikut. Simpan manual dan edit terpilih tetap memakai aturan transaksi masing-masing.

| Hasil pemeriksaan | Tindakan |
| --- | --- |
| Identitas dan isi yang relevan sama | Lewati; jangan membuat akun, penugasan, keanggotaan, atau revisi nilai baru. |
| Data baru memenuhi syarat | Simpan sesuai kelas, mapel, dan periode yang dipilih. |
| Biodata/nilai berbeda dan perubahan diizinkan | Perbarui biodata yang diisi atau nilai dengan revisi yang sesuai. Sel biodata kosong mempertahankan data lama. |
| Identitas bertentangan, referensi tidak tersedia, atau baris tidak valid | Tolak baris terkait; proses baris valid lainnya. Laporkan baris sumber dan alasan, beserta NIS/kelas/mapel jika tersedia. |
| Respons hilang atau database bermasalah | Jangan menyatakan berhasil. Periksa atau ulangi menggunakan identitas proses yang sama; jangan membuat permintaan baru sebelum hasilnya jelas. |

Kode kurikulum menjadi identitas utama guru. Pencocokan nama menggunakan normalisasi bersama, termasuk gelar, awalan Haji, singkatan Muhammad, spasi, serta apostrof. Nama ambigu atau kode milik guru berbeda tetap dilaporkan; kemiripan nama tidak membenarkan penggabungan akun lama secara otomatis.

Guru Mapel membaca penugasan periode dan hasil baris terdahulu secara kelompok sebelum memproses file. Data identik dilewati lebih awal; penulisan tetap memeriksa kepemilikan dalam transaksi. Wali Kelas tidak menulis ulang relasi yang identik. Data Siswa memeriksa NIS dan keanggotaan periode sebelum menambah; NIS yang sama dengan identitas atau kelas berbeda dilaporkan, bukan ditimpa.

Impor Biodata dan DKN memakai savepoint per baris dan menyimpan hasil akhir bersama perubahan valid dalam satu transaksi. Kegagalan validasi baris tidak membatalkan baris valid. Kegagalan database membatalkan transaksi tersebut. Impor siswa dan penugasan guru mempertahankan pencatatan per baris agar dapat dilanjutkan setelah terputus. Master Kelas mengirim kelompok kecil dengan kunci per kelas; kelas yang tersedia dilewati dan pengulangan dalam file tidak membuat kelas baru.

DKN Admin menyimpan nilai hasil perhitungan pada Leger; impor DKN Guru Mapel tetap mengisi draft UH/STS dan mengikuti pemeriksaan draft. Penguncian Leger, hak akses, serta konflik revisi tetap berlaku. Nilai identik tidak menaikkan revisi. Duplikasi siswa/mapel dengan nilai berbeda dalam satu kiriman ditolak untuk semua baris yang bertentangan.

Modal menampilkan jumlah ditambahkan/diperbarui, dilewati, dan gagal. Unggah ulang file setelah memperbaiki baris gagal; data yang identik akan dilewati. API siswa mempertahankan `imported` sebagai jumlah baris berhasil ditangani; `skipped` adalah bagian dari jumlah tersebut, sehingga jumlah siswa baru adalah `imported - skipped`.

**Bukti:** `backend/config/guru_identity_schema_test.go` menguji campuran baris valid/gagal, data identik, serta replay pada database fiktif terpisah. Uji Go dan uji frontend terkait dijalankan; pemeriksaan sintaks JSX menggunakan SWC tanpa `pnpm build`. Pemeriksaan ini belum membuktikan seluruh interaksi modal pada browser operasional.
