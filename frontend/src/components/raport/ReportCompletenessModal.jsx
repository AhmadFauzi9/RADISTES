'use client';

export default function ReportCompletenessModal({ rows, onClose, onContinue }) {
  if (!rows?.length) return null;
  const blocked = rows.some(row => row.missing.some(item => item.required));
  const hasMissingGrades = rows.some(row => row.missing.some(item => item.key === 'nilaiMapel'));
  return <div className="fixed inset-0 z-[90] grid place-items-center bg-slate-950/80 p-4 no-print" role="dialog" aria-modal="true" aria-labelledby="report-completeness-title">
    <div className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-xl">
      <h2 id="report-completeness-title" className="text-base font-black text-slate-800">{hasMissingGrades ? 'Nilai raport belum lengkap' : 'Data pendukung belum lengkap'}</h2>
      <p className="mt-2 text-xs text-slate-600">{hasMissingGrades ? 'Nilai mapel wajib lebih dari 0 sampai 100. Buka menu Leger untuk melengkapi nilai yang kosong, 0, atau strip dan data wajib yang tercantum di bawah. Tanda * pada daftar di modal ini berarti wajib diisi.' : blocked ? 'Buka menu Leger untuk melengkapi data wajib yang tercantum di bawah. Tanda * pada daftar di modal ini berarti wajib diisi.' : 'Bagian berikut belum diisi dan tidak diwajibkan. Periksa sebelum melanjutkan.'}</p>
      <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300/70 hover:[&::-webkit-scrollbar-thumb]:bg-slate-400/80">
        {rows.map((row, index) => (
          <div key={`${row.kelas}:${row.nis}:${index}`} className="rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="font-bold text-slate-800">{row.nama} <span className="font-normal text-slate-500">· NIS {row.nis || '–'}{row.kelas ? ` · ${row.kelas}` : ''}</span></p>
              <span className="text-[10px] font-semibold text-slate-400">{row.missing.length} bagian</span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {row.missing.map((item, itemIdx) => (
                <span
                  key={`${item.field}:${itemIdx}`}
                  className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium ${
                    item.required
                      ? 'border-rose-200 bg-rose-50 font-semibold text-rose-700'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {item.field}{item.required ? ' *' : ''}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm border border-rose-300 bg-rose-100" />
            <span>Wajib diisi</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm border border-amber-300 bg-amber-100" />
            <span>Tidak wajib diisi</span>
          </span>
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <button type="button" onClick={onClose} className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-700 cursor-pointer">Tutup</button>
          {!blocked && <button type="button" onClick={onContinue} className="module-control">Lanjutkan</button>}
        </div>
      </div>
    </div>
  </div>;
}
