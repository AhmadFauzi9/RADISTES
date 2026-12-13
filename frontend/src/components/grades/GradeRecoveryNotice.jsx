'use client';

import { useEffect, useState } from 'react';
import { readPendingGrade, closePendingGrade, subscribeGradeOperations } from '@/lib/gradePendingOperation.mjs';

// The request contents stay hidden when access to the former assignment is unavailable.
export default function GradeRecoveryNotice({ accountId, showToast }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true, version = 0;
    const refresh = () => {
      const request = ++version;
      readPendingGrade(accountId).then(value => { if (active && request === version) { setPending(Boolean(value)); setError(''); } }).catch(() => { if (active && request === version) setError('Penyimpanan pemulihan nilai tidak tersedia.'); });
    };
    refresh();
    const unsubscribe = subscribeGradeOperations(accountId, refresh);
    window.addEventListener('focus', refresh);
    return () => { active = false; unsubscribe(); window.removeEventListener('focus', refresh); };
  }, [accountId]);

  async function closeProcess() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await closePendingGrade(accountId);
      setPending(Boolean(await readPendingGrade(accountId)));
      showToast(result === 'dibatalkan' ? 'Proses nilai dibatalkan sebelum tersimpan.' : result === 'ditutup' ? 'Proses ditutup. Hubungi Admin untuk memastikan hasilnya.' : 'Proses nilai sudah tersimpan. Periksa setelah katalog tersedia.', 'info');
    } catch (failure) { showToast(failure.message || 'Penutupan belum pasti. Coba lagi.', 'warning'); }
    finally { setBusy(false); }
  }

  if (!pending && !error) return null;
  return <div role="alert" className="module-panel space-y-2 border-amber-300 bg-amber-50 text-xs text-amber-900"><p>{error || 'Masih ada proses nilai yang belum pasti. Proses dapat ditutup meskipun katalog belum tersedia.'}</p>{pending && <button type="button" className="module-control" disabled={busy} onClick={closeProcess}>{busy ? 'Memeriksa...' : 'Tutup proses nilai'}</button>}</div>;
}
