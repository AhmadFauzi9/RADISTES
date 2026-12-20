'use client';
import { useEffect, useState } from 'react';
import { studentEditDifferences, resolveStudentDraft, studentDraft } from '@/lib/studentLiveEdit.mjs';

export default function StudentEditChanges({ draft, isAdmin, onResolve, busy }) {
  const [choices,setChoices]=useState({});
  const differences=draft.remoteLatest ? studentEditDifferences(draft,draft.remoteLatest,isAdmin) : [];
  const signature=JSON.stringify(differences);
  useEffect(()=>setChoices({}),[signature]);
  if (draft.remoteMissing) return <p role="alert" className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900">Siswa tidak lagi tersedia pada kelas/periode ini. Isian belum disimpan. Tutup modal dan periksa daftar terbaru.</p>;
  if (!draft.remoteLatest) return null;
  const unresolved=differences.some(row=>row.conflict && !choices[row.key]);
  return <section role="alert" className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
    <p className="font-bold">Data {draft.nis} diperbarui dari sesi lain</p><p>Isian Anda tetap dipertahankan. Bandingkan perubahan sebelum menyimpan. Pilih sumber pada bagian yang sama-sama diubah.</p>
    <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr><th className="p-1">Bagian</th><th className="p-1">Data awal</th><th className="p-1">Isian Anda</th><th className="p-1">Data terbaru</th></tr></thead><tbody>{differences.map(row=><tr key={row.key} className="border-t border-amber-200"><th className="p-1 align-top">{row.label}</th><td className="p-1 break-words">{row.before || 'Kosong'}</td><td className="p-1 break-words">{row.mine || 'Kosong'}</td><td className="p-1 break-words">{row.current || 'Kosong'}{row.conflict && <select disabled={busy} aria-label={`Sumber ${row.label} ${draft.nis}`} className="module-control mt-1 w-full" value={choices[row.key] || ''} onChange={event=>setChoices(previous=>({...previous,[row.key]:event.target.value}))}><option value="">Pilih sumber</option><option value="mine">Isian saya</option><option value="latest">Data terbaru</option></select>}</td></tr>)}</tbody></table></div>
    <p>Bagian yang hanya diubah satu pihak digabungkan otomatis setelah Anda menekan Terapkan Pilihan.</p>
    <div className="flex flex-wrap gap-2"><button type="button" className="module-control" disabled={busy || unresolved} onClick={()=>onResolve(resolveStudentDraft(draft,choices,isAdmin))}>Terapkan Pilihan</button><button type="button" className="module-control" disabled={busy} onClick={()=>onResolve(studentDraft({...draft,...draft.remoteLatest},isAdmin))}>Gunakan Semua Data Terbaru</button></div>
  </section>;
}
