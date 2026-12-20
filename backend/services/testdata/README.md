# PDF sintetis untuk pengujian arsip

- `jspdf-a4.pdf`: satu halaman A4, dibuat dengan jsPDF dari dependensi frontend, kompresi aktif dan `putOnlyUsedFonts`. Memakai fon serif, sans, mono dan Arab dari `frontend/public/raport-fonts` untuk memeriksa kompatibilitas fon tertanam.
- `jspdf-encrypted.pdf`: satu halaman A4 sintetis berpassword, untuk memastikan server menolak dokumen terenkripsi. Password uji: `uji-fiktif`, owner: `pemilik-fiktif`; keduanya hanya digunakan pada fixture ini.

Kedua berkas hanya memuat data fiktif. Pengujian membaca berkas ini melalui `TestArchivePDFJsPDF`; PDF struktur lain dibentuk langsung oleh `archiveTestPDF` dengan tabel referensi objek yang benar. Fixture bukan bukti pemeriksaan tampilan raport di browser atau printer.
