'use client';

export default function ReportCompletenessModal({ rows, onClose, onContinue }) {
  if (!rows?.length) return null;
  const blocked = rows.some(row => row.missing.some(item => item.required));
  return <div className="fixed inset-0 z-[90] grid place-items-center bg-slate-950/80 p-4 no-print" role="dialog" aria-modal="true" aria-labelledby="report-completeness-title">
    <div className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-xl">
      <h2 id="report-completeness-title" className="text-base font-black text-slate-800">Data pendukung belum lengkap</h2>
      <p className="mt-2 text-xs text-slate-600">{blocked ? 'Lengkapi bagian yang wajib pada Leger sebelum melanjutkan.' : 'Bagian berikut belum diisi dan tidak diwajibkan. Periksa sebelum melanjutkan.'}</p>
      <div className="mt-3 max-h-72 space-y-2 overflow-auto">{rows.map((row, index) => <div key={`${row.kelas}:${row.nis}:${index}`} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"><p className="font-bold">{row.nama} · NIS {row.nis || '–'}{row.kelas ? ` · ${row.kelas}` : ''}</p><p className="mt-1 text-slate-700">{row.missing.map(item => `${item.field}${item.required ? ' (wajib)' : ' (tidak wajib)'}`).join(', ')}</p></div>)}</div>
      <div className="mt-4 flex justify-end gap-2"><button type="button" onClick={onClose} className="module-control">Tutup</button>{!blocked && <button type="button" onClick={onContinue} className="module-control bg-brand-600 text-white">Lanjutkan</button>}</div>
    </div>
  </div>;
}
