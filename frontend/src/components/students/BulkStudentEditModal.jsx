'use client';
import { Fragment, useEffect, useState } from 'react';
import { studentDraft, syncStudentDraft } from '@/lib/studentLiveEdit.mjs';
import StudentEditChanges from './StudentEditChanges';

export default function BulkStudentEditModal({ students, isAdmin, classStatus, onSave, onClose, busy, uncertain, stale }) {
  const [rows,setRows] = useState(() => students.map(student => studentDraft(student,isAdmin)));
  useEffect(() => {
    if (busy || uncertain || stale) return;
    setRows(previous => {
      const next=previous.map(row=>syncStudentDraft(row,students.find(student=>student.id===row.id),isAdmin));
      return next.some((row,index)=>row!==previous[index]) ? next : previous;
    });
  },[students,isAdmin,busy,uncertain,stale]);
  const blocked=rows.some(row=>row.remoteLatest || row.remoteMissing);
  function update(index,key,value) { setRows(previous=>previous.map((row,i)=>i===index ? {...row,[key]:value} : row)); }
  function updateBio(index,key,value) { setRows(previous=>previous.map((row,i)=>i===index ? {...row,biodata:{...row.biodata,[key]:value}} : row)); }
  return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-4">
    <form role="dialog" aria-modal="true" aria-labelledby="bulk-student-title" onSubmit={async event=>{
      event.preventDefault(); if (busy || uncertain || stale || blocked) return;
      const remaining=await onSave(rows);
      if (remaining) setRows(previous=>previous.filter(row=>remaining.includes(row.id)));
    }} className="module-panel flex max-h-[90vh] w-full max-w-6xl flex-col gap-3 text-xs">
      <h2 id="bulk-student-title" className="text-base font-black">Edit Siswa Terpilih ({rows.length})</h2>
      <p className="text-slate-600">Ubah setiap baris yang diperlukan. Biodata dan identitas dapat diperbaiki meskipun Leger terkunci; penyimpanan dilakukan per siswa.</p>
      {uncertain && <p role="alert" className="text-amber-800">Hasil belum pasti. Periksa proses sebelumnya sebelum mencoba lagi.</p>}
      {stale && <p role="alert" className="text-rose-800">Pembaruan data belum berhasil diperiksa. Isian Anda tetap tersedia; penyimpanan menunggu pemeriksaan berhasil.</p>}
      {blocked && <p role="alert" className="text-amber-800">Ada perubahan data dari sesi lain. Selesaikan perbandingan pada baris terkait sebelum menyimpan.</p>}
      <div className="min-h-0 overflow-auto"><table className="w-full min-w-[1050px] text-left">
        <thead><tr><th>NIS / Kelas</th>{isAdmin && <><th>Nama</th><th>L/P</th><th>Keterangan</th></>}<th>Tempat Lahir</th><th>Tanggal Lahir</th><th>Nama Orang Tua</th></tr></thead>
        <tbody>{rows.map((row,index)=><Fragment key={row.id}>
          <tr className="border-t"><td className="p-1">{row.nis} / {row.studentClassId}{classStatus[row.studentClassId]?.isLocked && <span className="block text-rose-700">Terkunci</span>}</td>
            {isAdmin && <><td><input required maxLength={160} aria-label={`Nama ${row.nis}`} disabled={busy} className="module-control w-full" value={row.nama} onChange={e=>update(index,'nama',e.target.value)} /></td>
            <td><select aria-label={`Jenis kelamin ${row.nis}`} disabled={busy} className="module-control" value={row.lp || ''} onChange={e=>update(index,'lp',e.target.value)}><option value="">–</option><option value="L">L</option><option value="P">P</option></select></td>
            <td><input aria-label={`Keterangan ${row.nis}`} disabled={busy} className="module-control w-full" value={row.keterangan || ''} onChange={e=>update(index,'keterangan',e.target.value)} /></td></>}
            <td><input aria-label={`Tempat lahir ${row.nis}`} disabled={busy} className="module-control w-full" value={row.biodata.tempatLahir} onChange={e=>updateBio(index,'tempatLahir',e.target.value)} /></td>
            <td><input type="date" aria-label={`Tanggal lahir ${row.nis}`} disabled={busy} className="module-control" value={row.biodata.tanggalLahir} onChange={e=>updateBio(index,'tanggalLahir',e.target.value)} /></td>
            <td><input aria-label={`Nama orang tua ${row.nis}`} disabled={busy} className="module-control w-full" value={row.biodata.namaOrangTua} onChange={e=>updateBio(index,'namaOrangTua',e.target.value)} /></td>
          </tr>
          {(row.remoteLatest || row.remoteMissing) && <tr><td colSpan={isAdmin ? 7 : 4} className="p-2"><StudentEditChanges draft={row} isAdmin={isAdmin} busy={busy || uncertain || stale} onResolve={resolved=>setRows(previous=>previous.map(item=>item.id===row.id ? resolved : item))} /></td></tr>}
        </Fragment>)}</tbody>
      </table></div>
      <div className="flex justify-end gap-2 border-t pt-3"><button type="button" disabled={busy} onClick={onClose} className="module-control">Batal</button><button type="submit" disabled={busy || uncertain || stale || blocked} className="rounded-xl bg-brand-600 px-3 py-2 font-bold text-white disabled:opacity-50">{busy ? 'Menyimpan...' : 'Simpan Perubahan'}</button></div>
    </form>
  </div>;
}
