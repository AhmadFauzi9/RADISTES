import { readWaliPresence } from './authApi.js';

// Presence is advisory; a failed lookup must be distinguished from offline.
export async function confirmWaliPresence({ classes, periodId, scope, currentScope, dialog, showToast }) {
  const targets = [...new Set(classes.filter(Boolean))];
  if (!targets.length) return true;
  let active = [], unavailable = false;
  try {
    if (!periodId) throw new Error('Periode tidak tersedia');
    const result = await readWaliPresence(periodId);
    if (!Array.isArray(result.rombel)) throw new Error('Status tidak lengkap');
    active = targets.filter(code => result.rombel.includes(code));
  } catch { unavailable = true; }
  if (scope !== currentScope()) { showToast('Akun atau periode berubah. Periksa kembali sebelum menyimpan.', 'warning'); return false; }
  if (!active.length && !unavailable) return true;
  const message = unavailable ? 'Status aktif Wali tidak dapat diperiksa. Periksa kembali dengan Wali sebelum melanjutkan.' : `Wali kelas ${active.join(', ')} sedang aktif dan mungkin sedang mengerjakan kelas tersebut. Status ini tidak memastikan Wali sedang mengedit.`;
  const confirmed = await dialog.open({title:'Periksa Aktivitas Wali Kelas',message,confirmLabel:'Tetap Lanjutkan'});
  return Boolean(confirmed && scope === currentScope());
}
