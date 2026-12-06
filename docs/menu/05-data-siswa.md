# Data Siswa

**Cakupan:** Biodata untuk Admin dan Wali Kelas; impor untuk Admin.

**Batas:** API Go dan halaman frontend merupakan dua jalur yang belum terhubung. Keberadaan API tidak membuktikan edit melalui halaman tersimpan di MariaDB atau dapat dilihat dari sesi lain.

**Status.** Halaman membaca daftar contoh dari frontend. Perubahan biodata di halaman disimpan di browser. Go sudah menyediakan API periode, rombel, daftar siswa, edit biodata, dan impor biodata. Halaman Data Siswa belum memanggil API tersebut.

**Bukti kode:** Halaman memakai AppContext dan penyimpanan biodata browser; rute dan layanan siswa Go tersedia terpisah. Uji integrasi dua sesi pada akhir dokumen merupakan target setelah halaman dihubungkan, bukan hasil yang telah dicapai.

## Lihat dan edit biodata

1. Buka **Data Siswa**. Admin dapat memilih rombel. Wali Kelas langsung melihat rombel asuhnya. Gunakan kolom pencarian untuk menemukan siswa dari nama atau NIS.
2. Klik ikon edit di baris siswa, lalu isi **Tempat Lahir**, **Tanggal Lahir**, dan **Nama Orang Tua**.
3. Klik **Simpan**, lalu periksa kolom **TTL** dan **Nama Orang Tua**. Pada kondisi saat ini, hasil mengikuti browser yang menyimpan biodata.

## Impor biodata untuk Admin

1. Saring rombel atau daftar siswa yang diperlukan, lalu buka **Impor Biodata Excel**.
2. Unduh template dari modal. Isi tempat lahir, tanggal lahir, dan nama orang tua. Pertahankan NIS dan rombel dari template. Kolom nama siswa digunakan untuk membantu Anda mengenali siswa.
3. Unggah kembali dan periksa baris yang terbaca. Terapkan impor setelah NIS dan rombel cocok. Sel biodata yang kosong mempertahankan isian lama.

| NIS | Rombel | Nama Siswa | Tempat Lahir | Tanggal Lahir | Nama Orang Tua |
| --- | --- | --- | --- | --- | --- |
| `00001` | `7A` | Siswa Uji Satu | Banyuwangi | `15/08/2013` | Orang Tua Uji |

Contoh di atas memakai data uji. Excel menerima `DD/MM/YYYY` atau `YYYY-MM-DD`. Pada kontrak API Go, tanggal dikirim sebagai `YYYY-MM-DD` dan NIS sebagai teks agar nol di awal tetap terbaca. Pengiriman ke Go ini adalah alur API terpisah; halaman saat ini belum memanggil API tersebut.

## Alur data dan letak kode

| Bagian | Letak | Tugas |
| --- | --- | --- |
| Halaman dan data di browser | [Data Siswa](../../frontend/src/app/data-siswa/page.jsx), [AppContext](../../frontend/src/context/AppContext.jsx), [penyimpanan biodata](../../frontend/src/lib/studentBiodata.js) | Menampilkan daftar dan mengelola edit biodata di browser. |
| Excel | [Modal impor](../../frontend/src/components/import/ImportStudentBiodataModal.jsx), [template dan pembaca Excel](../../frontend/src/lib/studentBiodataWorkbook.js) | Menyiapkan template, membaca file, dan memeriksa baris. |
| Go | [Controller daftar](../../backend/controllers/siswa/controller.go), [controller biodata](../../backend/controllers/siswa/biodata.go), [layanan biodata](../../backend/services/biodata.go) | Memeriksa izin per rombel serta menyimpan biodata ke MariaDB. Impor Go membatalkan seluruh kiriman jika ada baris yang gagal. |

| API yang tersedia | Pemakaian |
| --- | --- |
| `GET /api/v1/periode` | Baca periode yang tersedia untuk akun aktif. |
| `GET /api/v1/rombel?periode_id=1` | Baca rombel pada periode tersebut. |
| `GET /api/v1/rombel/1/siswa?periode_id=1` | Baca daftar siswa rombel. |
| `PATCH /api/v1/siswa/1/biodata?rombel_id=1&periode_id=1` | Ubah biodata siswa. Admin dapat mengubah lintas rombel. Wali hanya bisa mengubah rombel asuhnya. |
| `POST /api/v1/siswa/biodata/impor?periode_id=1` | Kirim baris biodata dari Excel sebagai JSON. Khusus Admin. |

Angka `1` di tabel hanya contoh ID. Baca ID yang benar dari API daftar sebelum membuat permintaan. Contoh isi permintaan edit satu siswa.

```json
{
  "tempat_lahir": "Banyuwangi",
  "tanggal_lahir": "2013-08-15",
  "nama_orang_tua": "Orang Tua Uji"
}
```

**Cek saat integrasi.** Uji satu rombel. Edit siswa sebagai Wali Kelas, muat ulang, lalu periksa hasil dari sesi Admin. Coba NIS tidak cocok pada impor dan pastikan perubahan dari baris lain tidak ikut tersimpan. [Uji API MariaDB](../../backend/cmd/radistes/foundation_test.go)
