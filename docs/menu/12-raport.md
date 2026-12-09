# Raport

## Fungsi tombol dan alur kerja

| Tombol | Perilaku |
| --- | --- |
| **Pratinjau Raport** | Membuka raport siswa. **Siswa Sebelumnya / Berikutnya** berpindah siswa, ikon cetak membuka dialog cetak/PDF, dan **Tutup Modal** menutup pratinjau. |
| **Unduh Raport PDF / Simpan PDF** | Menghasilkan keluaran satu siswa sesuai peran dan alur browser. |
| **Unduh Semua Raport PDF / Cetak Semua Raport** | Memproses seluruh siswa yang sesuai filter, termasuk halaman tabel lain. |
| **Unduh Leger Excel / Cetak Leger (PDF)** | Membuat rekap leger untuk data yang dipilih halaman. |
| **Edit Siswa / Hapus Siswa** | Khusus Admin: edit identitas atau konfirmasi pengakhiran keanggotaan periode. Wali mengelola biodata melalui Data Siswa. |
| **Arsip Raport** | Membuka daftar versi. **Muat ulang** membaca ulang, **Lihat siswa** membuka daftar siswa versi, dan **Unduh PDF** mengunduh arsip siswa. |
| **Siapkan penerbitan** | Admin membuka pemeriksaan pratinjau; **Sebelumnya / Berikutnya** berpindah siswa, **Batal** membatalkan, dan **Terbitkan dan arsipkan** mengirim setelah syarat dan pemeriksaan terpenuhi. |
| **Saya sudah memeriksa daftar** | Pada status penerbitan yang belum pasti, menghapus penanda sesi setelah Admin memuat ulang dan memeriksa daftar versi. |

Pada pratinjau dan cetakan baru, jumlah dan rata-rata memakai tanda `-` jika belum ada nilai mapel aktif. Nilai nol yang tersimpan ditampilkan sebagai `0` dengan terbilang “Nol”. Peringkat tidak diisi dengan angka tebakan jika belum ada nilai atau peringkat. Arsip PDF yang sudah diterbitkan tetap mempertahankan isi saat penerbitannya.

Daftar siswa pada halaman Raport juga memakai `–` untuk jumlah, rata-rata dan peringkat jika siswa belum memiliki nilai mapel aktif; nilai nol yang tersimpan ditampilkan sebagai `0`.

Jika data siswa, tahun ajaran, kelas, atau periode belum tersedia, halaman menampilkan pesan dan menahan keluaran cetak serta unduh. Jumlah siswa nol ditampilkan ketika data berhasil dimuat dan hasilnya memang kosong; periksa koneksi dan tahun aktif jika sumber tidak tersedia.

Peringkat dihitung dari siswa yang sudah memiliki setidaknya satu nilai pada mapel aktif. Nilai sebagian tetap disertakan, sehingga peringkat dapat berubah ketika nilai dilengkapi. Jumlah siswa pada raport tetap menunjukkan seluruh siswa pada rombel.

**Cakupan:** Pratinjau dan keluaran raport oleh Admin dan Wali Kelas.

**Batas:** Identitas, nilai, data pendukung, pengaturan dan tanda tangan dibaca dari server. KKM pada template adalah angka tetap 70; total dan peringkat dihitung frontend. Pratinjau atau tombol cetak belum membuktikan hasil A4 dan cetak massal sesuai pada printer tertentu.

**Status.** Kode frontend menyediakan pratinjau, cetak, dan unduhan menggunakan data dan pengaturan dari server.

Jika data siswa dan nilai gagal dimuat, halaman menampilkan pesan kegagalan, bukan menyimpulkan bahwa tidak ada siswa. Periksa koneksi dan muat ulang sebelum membuat keluaran.

**Bukti kode:** Halaman menyiapkan data siswa dan memakai komponen pratinjau, template cetak, serta fungsi unduh PDF. Keberadaan komponen tidak membuktikan tampilan cetak dan hasil massal sesuai pada browser atau printer tertentu.

1. Buka **Raport**. Admin dapat menyaring **Kelas** dan **Bagian**. Wali Kelas melihat rombel asuhnya. Gunakan pencarian untuk menemukan siswa.
2. Klik **Pratinjau Raport** di baris siswa. Periksa kop, biodata, nilai, tanggal, dan tanda tangan. Gunakan panah untuk pindah ke siswa lain dalam rombel yang sama.
3. Admin dapat memilih **Unduh Raport PDF**. Wali dapat memilih **Simpan PDF**, lalu pilih printer atau **Save as PDF** pada dialog cetak.
4. Sebelum cetak atau unduh massal, periksa filter. Aksi massal menyertakan seluruh hasil filter, termasuk halaman tabel lain. Gunakan **Unduh Leger Excel** atau **Cetak Leger (PDF)** untuk rekap.

Admin dapat mengubah nama dan jenis kelamin siswa melalui **Edit Siswa** ketika Leger tidak terkunci. Tombol **Hapus Siswa** mengakhiri keanggotaan siswa pada rombel dan periode tersebut; nilai dan riwayatnya tetap disimpan. Wali Kelas tidak dapat mengubah identitas atau mengakhiri keanggotaan dari halaman ini; biodata yang menjadi kewenangannya dikelola di Data Siswa.

**Contoh.** Untuk satu siswa, cari NIS-nya, cek nama pada pratinjau, lalu unduh atau cetak. Untuk seluruh `7A`, kosongkan pencarian nama dan pastikan filter menunjukkan `7A` sebelum memilih aksi massal.

Halaman menyiapkan pilihan siswa, lalu komponen raport membentuk dokumen A4. [Halaman Raport](../../frontend/src/app/cetak-raport/page.jsx) · [Pratinjau](../../frontend/src/components/raport/RaportPreviewModal.jsx) · [Template cetak](../../frontend/src/components/raport/PrintableRaport.jsx) · [Unduhan PDF](../../frontend/src/lib/downloadRaportPdf.js)

**Periksa data pendukung sebelum cetak.** Pengembangan diri, akhlak, atau absensi yang belum diisi ditampilkan dengan tanda kosong pada raport biasa maupun arsip. Angka nol yang tersimpan tetap ditampilkan sebagai nol. Data yang tersimpan oleh versi lama mungkin sudah mengandung nol bawaan; sistem tidak dapat memastikan apakah nol tersebut pernah dikonfirmasi, sehingga wali perlu memeriksanya kembali.

Jika logo atau tanda tangan yang terpasang gagal dimuat, cetak atau unduhan dihentikan dan aplikasi menampilkan pesan. Periksa gambar pada Pengaturan, simpan ulang jika diperlukan, lalu coba lagi. Gambar yang memang belum dipasang tidak dianggap gagal dimuat; periksa kelengkapan dokumen sebelum dibagikan.

Jika unduhan atau pembuatan PDF arsip gagal karena gambar raport tidak berhasil dibentuk, periksa pratinjau dan coba kembali. Sistem menolak hasil render dengan dimensi nol atau tidak valid; ukuran gambar yang valid saja belum menjamin isi PDF sesuai, sehingga hasilnya tetap perlu diperiksa.

**Arsip Raport.** Pilih satu kelas dan bagian, lalu klik ikon **Arsip Raport** pada toolbar. Admin dapat memilih **Siapkan penerbitan**, memeriksa setiap pratinjau, mencentang pemeriksaan, lalu memilih **Terbitkan dan arsipkan**. Leger harus terkunci dan data wajib harus lengkap. Penerbitan versi berikutnya memerlukan alasan. Daftar menandai versi rombel terbaru dan versi lama; periksa daftar siswa masing-masing versi karena siswa dapat berpindah. Wali bertugas dapat memilih **Lihat siswa** dan mengunduh PDF siswa; hanya Admin dapat menerbitkan.

Jika muncul pesan hasil penerbitan belum dapat dipastikan, muat ulang dan periksa daftar versi sebelum mencoba lagi; permintaan sebelumnya mungkin masih diproses. Peringatan disimpan pada sesi tab yang sama, bukan pada tab atau perangkat lain. Jika versi template berubah setelah pratinjau disiapkan, penerbitan ditolak; batalkan pratinjau dan siapkan kembali. PDF dibuat browser; server memeriksa integritas berkas tetapi tidak memverifikasi kesesuaian isi visual dengan snapshot. Periksa data dan dokumen sebelum dibagikan. [Aturan dan batas arsip](../aturan-penerbitan-dan-arsip-raport.md)

**Cek hasil.** Periksa satu halaman A4 per siswa. Uji satu raport dan keluaran massal, termasuk catatan panjang serta tanda tangan. [Rincian kontrol](../perilaku-frontend-radistes.md#raport-dan-pratinjau)
