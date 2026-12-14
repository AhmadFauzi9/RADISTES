# Pola Dokumentasi RADISTER

Dokumen ini menjadi pedoman penulisan dokumentasi RADISTER, mengikuti pola dokumentasi teknis SI-MATSAMA. Gunakan bahasa Indonesia yang jelas, langkah yang dapat diikuti, dan bukti yang dapat diperiksa. Panduan untuk pengguna tetap disusun per menu dan disertai contoh.

## Jenis dokumen

| Jenis                    | Tujuan dan isi utama                                                                                                                      |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| README                   | Mengenalkan aplikasi, prasyarat, cara menjalankan, dan tautan ke dokumen terkait.                                                         |
| Master Plan              | Menetapkan ruang lingkup, tahapan, batas persetujuan, dan kriteria selesai.                                                               |
| Panduan menu             | Menjelaskan peran, langkah penggunaan, contoh, hasil yang terlihat, tempat penyimpanan data, dan cara pengujian.                          |
| Dokumentasi implementasi | Mencatat masalah dan bukti, perubahan, bagian yang terdampak, pengujian, serta batas dan risiko yang tersisa.                             |
| Handover atau checkpoint | Mencatat kondisi pekerjaan, hasil verifikasi, pekerjaan tersisa, dan langkah berikutnya agar dapat dilanjutkan tanpa mengulang pekerjaan. |

## Cara menulis dan memperbarui

1. Sebutkan tujuan, cakupan, dan status pada awal dokumen. Bedakan rencana, implementasi yang tersedia, dan hasil yang sudah diuji.
2. Jelaskan siapa yang melakukan tindakan, langkahnya, dan hasil yang diharapkan. Gunakan contoh yang relevan untuk satu rombel dan satu periode STS.
3. Jelaskan apakah data tersimpan di server, browser, atau hanya di memori. Sebutkan dampaknya saat halaman dimuat ulang atau digunakan dari perangkat lain jika diketahui.
4. Untuk perubahan teknis, cantumkan bukti masalah, perubahan yang dilakukan, lokasi kode terkait, dan perintah atau skenario pengujian beserta hasilnya. Jangan menuliskan hasil uji yang belum dijalankan sebagai berhasil.
5. Catat batas pengujian, risiko yang masih ada, dan pekerjaan yang belum selesai. Bedakan pengujian dengan data contoh dari pengujian pada lingkungan nyata.
6. Perbarui panduan menu dan indeksnya saat perilaku atau penyimpanan menu berubah. Jika usulan mengubah tampilan atau perilaku frontend, ikuti prosedur persetujuan dalam Master Plan terlebih dahulu.

## Acuan dan batas

- [Master Plan Backend Go](../master%20plan.md) menetapkan ruang lingkup dan tahapan pekerjaan.
- [Panduan perilaku frontend](perilaku-frontend-radister.md) dan commit frontend yang disebut dalam Master Plan menjadi acuan perilaku.
- [Panduan menu](menu/README.md) menyediakan langkah penggunaan per menu dan status penyimpanan yang telah didokumentasikan.
- Status pada dokumen merupakan catatan pada saat dokumen diperbarui. Periksa kode dan hasil pengujian aktual sebelum menjadikannya dasar keputusan baru.

## Catatan perubahan dan verifikasi

Untuk setiap pekerjaan pengembangan, gunakan susunan berikut sesuai kebutuhan. Catatan harus menjelaskan satu pekerjaan yang benar-benar dilakukan; jangan mengisi hasil atau bukti dengan perkiraan.

1. **Tujuan dan scope:** masalah, peran atau menu terdampak, dan batas pekerjaan yang disetujui.
2. **Kondisi awal dan bukti:** perilaku yang ditemukan, lokasi kode atau hasil uji yang mendukung, serta perbedaan terhadap acuan jika ada.
3. **Perubahan:** file atau bagian yang diubah dan alasan perubahan. Sebutkan perubahan lokal yang perlu dipertahankan jika relevan.
4. **Verifikasi:** perintah atau langkah, lingkungan dan data uji, hasil aktual, serta lokasi log atau bukti bila tersedia. Pisahkan lulus, gagal, dan belum dijalankan.
5. **Batas dan risiko:** bagian yang belum diuji, ketergantungan pada browser, database atau layanan eksternal, serta dampaknya pada kesimpulan.
6. **Keputusan dan tindak lanjut:** nyatakan selesai hanya terhadap scope yang kriteria selesainya terpenuhi; tulis pekerjaan tersisa dan persetujuan yang diperlukan secara spesifik.

Contoh penulisan: “Skenario login pada database uji belum dijalankan; keberadaan file tes tidak membuktikan hasil lulus.” Hindari menyalin contoh ini sebagai hasil pengujian.
