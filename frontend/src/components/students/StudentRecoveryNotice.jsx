'use client';

import { useEffect, useState } from 'react';
import useAppDialog from '@/components/common/useAppDialog';
import { readPendingStudentOperation, subscribeStudentOperations, closePendingStudentOperation } from '@/lib/studentPendingOperation.mjs';

// Does not display the saved request: the account may no longer have access
// to the student or the former class.
export default function StudentRecoveryNotice({ accountId, showToast }) {
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const dialog = useAppDialog();

  useEffect(() => {
    let active = true, version = 0;
    const refresh = () => {
      const request = ++version;
      readPendingStudentOperation(accountId).then(value => { if (active && request === version) setPending(Boolean(value)); }).catch(() => { if (active && request === version) setPending(false); });
    };
    refresh();
    const unsubscribe = subscribeStudentOperations(accountId, refresh);
    window.addEventListener('focus', refresh);
    const timer=setInterval(()=>{if(document.visibilityState==='visible')refresh()},10000);
    return () => { active = false; clearInterval(timer); unsubscribe(); window.removeEventListener('focus', refresh); };
  }, [accountId]);

  async function closeProcess() {
    if (busy) return;
    const confirmed = await dialog.open({ title:'Tutup Proses Siswa', message:'Akses Data Siswa tidak tersedia. Server akan menutup proses tanpa menampilkan data siswa. Perubahan mungkin sudah tersimpan; hubungi Admin untuk memeriksa hasilnya.', confirmLabel:'Tutup Proses' });
    if (!confirmed) return;
    setBusy(true);
    try {
      await closePendingStudentOperation(accountId);
      setPending(Boolean(await readPendingStudentOperation(accountId)));
      showToast('Proses ditutup. Hubungi Admin untuk memeriksa apakah perubahan sudah tersimpan.', 'warning');
    } catch (error) { showToast(error.message || 'Penutupan belum pasti. Coba lagi.', 'warning'); }
    finally { setBusy(false); }
  }

  if (!pending) return null;
  return <><div role="alert" className="module-panel border-amber-300 bg-amber-50 text-xs text-amber-900 space-y-2"><p>Masih ada proses Data Siswa dari penugasan sebelumnya yang perlu ditutup.</p><button type="button" className="module-control" disabled={busy} onClick={closeProcess}>{busy ? 'Memeriksa...' : 'Tutup proses siswa'}</button></div>{dialog.modal}</>;
}
