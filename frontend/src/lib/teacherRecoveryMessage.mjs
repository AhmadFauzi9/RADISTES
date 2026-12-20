export function teacherRecoveryMessage(error) {
  const held = 'Perubahan ditahan sampai status pemulihan dapat diperiksa.';
  const detail = typeof error?.message === 'string' ? error.message.trim() : '';
  let reason;
  if (error?.teacherRecoverySource === 'local') {
    if (error.name === 'SyntaxError')
      reason = 'Catatan pemulihan guru di browser tidak dapat dibaca karena formatnya tidak valid. Periksa catatan pada browser asal.';
    else if (['SecurityError', 'NotAllowedError'].includes(error.name))
      reason = 'Penyimpanan pemulihan guru di browser tidak dapat diakses. Periksa izin penyimpanan situs, lalu muat ulang.';
    else
      reason = `Catatan pemulihan guru di browser belum dapat dibaca.${detail ? ` ${detail}` : ''}`;
  } else if (error?.status === 401) {
    reason = 'Sesi login tidak berlaku. Masuk kembali dengan akun pemilik proses untuk memeriksa pemulihan guru.';
  } else if (error?.status === 403) {
    reason = `Akses membaca pemulihan guru ditolak (HTTP 403).${detail ? ` ${detail}` : ''} Periksa hak akses akun.`;
  } else if (error?.status === 409) {
    reason = `Status pemulihan guru mengalami konflik (HTTP 409).${detail ? ` ${detail}` : ''} Buka kembali dengan akun pemilik proses.`;
  } else if (error?.status === 408 || error?.name === 'TimeoutError') {
    reason = 'Waktu pembacaan pemulihan guru habis. Periksa koneksi, lalu coba kembali.';
  } else if (error?.status >= 500) {
    reason = `Server gagal membaca pemulihan guru (HTTP ${error.status}).${detail ? ` ${detail}` : ''} Coba kembali setelah layanan backend pulih.`;
  } else if (error?.status >= 400) {
    reason = `Permintaan pemulihan guru ditolak (HTTP ${error.status}).${detail ? ` ${detail}` : ''}`;
  } else if (error?.name === 'AbortError') {
    reason = 'Pembacaan pemulihan guru terhenti sebelum selesai. Periksa kembali status pemulihan.';
  } else if (error?.name === 'TypeError' && error?.teacherRecoverySource === 'server') {
    reason = 'Server RADISTER belum dapat dihubungi untuk membaca pemulihan guru. Periksa koneksi dan pastikan backend berjalan.';
  } else if (error?.name === 'SyntaxError' && error?.teacherRecoverySource === 'server') {
    reason = 'Respons pemulihan guru dari server tidak dapat dibaca sebagai JSON. Periksa layanan backend lalu coba kembali.';
  } else {
    reason = detail || 'Penyebab kegagalan membaca pemulihan guru belum diketahui. Coba kembali untuk memeriksa status.';
  }
  return `${reason} ${held}`;
}
