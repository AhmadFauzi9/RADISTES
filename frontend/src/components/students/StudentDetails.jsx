'use client';
import { formatStudentBirth } from '@/lib/studentBiodata';
import { recordBrowserActivity } from '@/lib/authApi';
import { readStudentTransferNote } from '@/lib/authApi';
import { useEffect, useState } from 'react';

const fields = student => [
  ['Nama Lengkap', student.nama], ['NIS', student.nis], ['NISN', student.nisn],
  ['Jenis Kelamin', student.lp === 'L' ? 'Laki-laki' : student.lp === 'P' ? 'Perempuan' : 'Belum diisi'],
  ['Kelas', student.studentClassId], ['Tempat, Tanggal Lahir', formatStudentBirth(student.biodata)],
  ['Nama Orang Tua', student.biodata.namaOrangTua], ['Keterangan', student.keterangan],
];

export function printStudentBiodata(student, settings, showToast, isAdmin = false) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) { showToast('Jendela cetak diblokir browser. Izinkan pop-up dan coba lagi.', 'warning'); return; }
  const doc = printWindow.document;
  doc.title = 'Biodata Siswa';
  const style = doc.createElement('style');
  style.textContent = '@page{size:A4 portrait;margin:20mm}body{font:12pt Georgia,serif;color:#111}h1{text-align:center;font-size:16pt;margin:0 0 4mm}h2{text-align:center;font-size:12pt;border-bottom:2px solid;padding-bottom:5mm;margin:0 0 12mm}table{border-collapse:collapse;width:100%}td{padding:3mm 1mm;vertical-align:top;border-bottom:1px solid #ddd}td:first-child{width:38%}td:nth-child(2){width:5%}';
  doc.head.appendChild(style);
  const title = doc.createElement('h1'); title.textContent = settings.namaMadrasah || 'Biodata Siswa';
  const subtitle = doc.createElement('h2'); subtitle.textContent = 'BIODATA SISWA';
  const table = doc.createElement('table');
  for (const [label, value] of fields(student)) {
    const row = table.insertRow();
    for (const text of [label, ':', value || '–']) row.insertCell().textContent = text;
  }
  doc.body.append(title, subtitle, table);
  printWindow.focus();
  if (isAdmin) recordBrowserActivity('cetak_biodata').catch(() => showToast('Perintah cetak diproses, tetapi aktivitas Admin gagal dicatat.', 'warning'));
  printWindow.print();
}

export default function StudentDetails({ student, periodId, settings, onClose, showToast, isAdmin = false }) {
  const [transfer,setTransfer]=useState(null),[transferError,setTransferError]=useState('');
  const transferKey=`${student.id}:${student.classDbId}:${periodId}`;
  useEffect(()=>{
    const controller=new AbortController();setTransfer(null);setTransferError('');
    if(!periodId||!student.classDbId)return()=>controller.abort();
    readStudentTransferNote(student.id,student.classDbId,periodId,controller.signal).then(result=>{if(typeof result?.keterangan!=='string')throw Error('Status pindahan tidak lengkap.');if(!controller.signal.aborted)setTransfer({key:transferKey,note:result.keterangan});}).catch(error=>{if(!controller.signal.aborted)setTransferError(error.message);});
    return()=>controller.abort();
  },[transferKey]);
  return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-4"><section role="dialog" aria-modal="true" aria-labelledby="student-detail-title" className="module-panel w-full max-w-lg space-y-4 text-xs">
    <h2 id="student-detail-title" className="text-base font-black text-slate-800">Detail Biodata Siswa</h2>
    {student.tahun_lulus&&<p className="rounded-xl border border-brand-200 bg-brand-50 p-3 font-semibold text-brand-700">Alumni {student.tahun_lulus}</p>}
    {periodId&&student.classDbId&&<div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-600">{transferError?<p role="alert" className="text-rose-700">Status pindahan tidak dapat dimuat: {transferError}</p>:transfer?.key!==transferKey?'Memuat status rombel...':transfer.note||'Tidak ada catatan pindahan pada periode ini.'}</div>}
    <dl className="divide-y divide-slate-100">{fields(student).map(([label,value])=><div key={label} className="grid grid-cols-[40%_1fr] gap-2 py-2"><dt className="font-semibold text-slate-600">{label}</dt><dd className="break-words text-slate-900">{value || '–'}</dd></div>)}</dl>
    <div className="flex justify-end gap-2 border-t pt-3"><button type="button" className="module-control" onClick={onClose}>Tutup</button><button type="button" onClick={()=>printStudentBiodata(student,settings,showToast,isAdmin)} className="rounded-xl bg-brand-600 px-3 py-2 font-bold text-white">Cetak Biodata</button></div>
  </section></div>;
}
