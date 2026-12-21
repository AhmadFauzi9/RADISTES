const messages = {
  'send-locked': 'Nilai tidak terkirim karena Leger kelas ini sudah dikunci. Hubungi Wali Kelas atau Admin untuk membuka kunci.',
  assignment: 'Belum ada penugasan pada periode ini. Periksa tahun dan semester atau hubungi Admin.',
  selection: 'Pilih minimal satu baris terlebih dahulu, lalu coba lagi.',
  busy: 'Proses sebelumnya masih berjalan. Tunggu sampai selesai, lalu coba lagi.',
  pending: 'Status penyimpanan belum dapat dipastikan. Periksa panel pemulihan pada halaman ini sebelum melanjutkan.',
  catalog: 'Data atau status Mata Pelajaran belum siap. Tunggu pemuatan atau penyimpanan selesai, atau periksa pesan galat pada menu Mata Pelajaran.',
  data: 'Data belum tersedia atau gagal dimuat. Tunggu pemuatan selesai atau periksa pesan galat pada halaman ini.',
  teachers: 'Data guru atau status pemulihannya belum siap. Tunggu pemuatan atau periksa pemberitahuan pada halaman ini.',
  empty: 'Tidak ada data sesuai kelas atau filter yang dipilih. Pilih kelas yang berisi data atau sesuaikan filter terlebih dahulu.',
  students: 'Belum ada siswa pada kelas yang dipilih. Pilih kelas yang berisi data siswa terlebih dahulu.',
  class: 'Pilih kelas dan periode yang tersedia terlebih dahulu.',
  wali: 'Data atau pengaturan wali kelas belum tersedia. Lengkapi penugasan dan pengaturan wali kelas terlebih dahulu.',
  'wali-conflict': 'NIPY atau tanda tangan wali berbeda antarperiode. Periksa Pengaturan Raport sebelum melanjutkan.',
  'wali-active': 'Wali kelas sedang aktif. Tunggu sampai Wali selesai atau hubungi Wali sebelum mengubah Leger.',
  'wali-status': 'Status aktif Wali belum dapat dipastikan. Periksa informasi status Wali pada halaman Leger sebelum melanjutkan.',
  locked: 'Leger kelas ini masih dikunci. Minta pihak yang berwenang membuka kunci sebelum mengubah atau mengirim nilai.',
  draft: 'Draft nilai belum siap. Tunggu pemuatan selesai atau periksa pesan galat pada Setor Nilai.',
  unchanged: 'Tidak ada perubahan nilai yang perlu disimpan.',
  image: 'Gambar masih diproses. Tunggu proses selesai sebelum menyimpan.',
  year: 'Data tahun ajaran belum siap atau gagal dimuat. Periksa Master Tahun Ajaran dan pesan galat pada halaman ini.',
};

export function toolbarBlockedReason(conditions) {
  const code = conditions.find(([blocked]) => Boolean(blocked))?.[1];
  return messages[code] || 'Syarat tindakan ini belum terpenuhi. Periksa data dan pemberitahuan pada halaman ini terlebih dahulu.';
}

export function runToolbarAction(event, {blocked, reason, notify, action}) {
  if (blocked) {
    event.preventDefault();
    event.stopPropagation();
    notify(reason);
    return;
  }
  return action?.(event);
}
