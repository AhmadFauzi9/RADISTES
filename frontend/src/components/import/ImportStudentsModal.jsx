'use client';

import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import ModuleHeading from '@/components/common/ModuleHeading';
import { downloadStudentImportTemplate, readStudentImportRows, validateStudentImportRows } from '@/lib/studentImportWorkbook';
import { processStudentImport } from '@/lib/studentImportBatch';

export default function ImportStudentsModal({ classes, year, semester, onImport, onClose, showToast }) {
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [showFailures, setShowFailures] = useState(false);
  const [progress, setProgress] = useState(null);
  const checked = useMemo(() => validateStudentImportRows(rows, classes.map(item => item.id), year), [rows, classes, year]);
  const flagged = checked.filter(item => item.error || serverErrors[item.row_number]).length;

  async function readFile(event) {
    const file = event.target.files[0]; if (!file) return; event.target.value = '';
    setFileName(file.name); setRows([]); setServerErrors({}); setShowFailures(false); setProgress(null); setError(''); setReading(true);
    try { const parsed = readStudentImportRows(XLSX, await file.arrayBuffer()); setRows(parsed); if (!parsed.length) setError('File belum berisi data siswa.'); }
    catch (failure) { setError(failure.message || 'File tidak dapat dibaca.'); }
    finally { setReading(false); }
  }

  async function save(event) {
    event.preventDefault(); if (reading || saving || !checked.length || !year) return;
    setSaving(true); setError('');
    try {
      const result = await processStudentImport(checked, onImport, setProgress);
      const ids = new Set(result.remaining);
      const remaining = rows.filter(row => ids.has(row.row_number));
      setRows(remaining); setServerErrors(result.failures); setShowFailures(true);
      if (remaining.length) { setError(`${result.imported} siswa berhasil diimpor. ${remaining.length} baris perlu diperiksa; lihat keterangan di bawah.`); }
      else { showToast(`${result.imported} siswa berhasil diimpor.`, 'success'); onClose(); }
    }
    catch (failure) { setError(failure.message || 'Impor gagal disimpan.'); }
    finally { setSaving(false); }
  }

  return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-4">
    <form role="dialog" aria-modal="true" aria-label="Impor Data Siswa" onSubmit={save} className="module-panel flex max-h-[90vh] w-full max-w-4xl flex-col gap-4 overflow-hidden text-xs shadow-xl">
      <ModuleHeading title="Impor Data Siswa" label="Excel" description={`Periode: ${year || 'belum dipilih'} · ${semester || 'belum dipilih'} STS`} />
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"><p className="text-slate-600">Terima template Data Siswa atau file presensi kelas. Baris yang gagal tetap ditampilkan untuk diperbaiki.</p><button type="button" className="module-control font-bold" onClick={() => downloadStudentImportTemplate(showToast)}>Unduh Template</button></div>
      <div className="module-upload"><input id="student-import-file" type="file" className="sr-only" accept=".xlsx,.xls" disabled={reading || saving} onChange={readFile} /><label htmlFor="student-import-file" className="block cursor-pointer space-y-2"><span className="module-upload-icon mx-auto"><i aria-hidden="true" className="fa-solid fa-file-arrow-up" /></span><span className="block break-all font-bold text-slate-800">{fileName || 'Pilih file Excel data siswa'}</span></label></div>
      {error && <p role="alert" className="text-rose-700">{error}</p>}
      {!showFailures && checked.length > 0 && <p className="font-bold text-slate-700">{checked.length} siswa siap diproses.</p>}
      {saving && progress && <p role="status" className="text-slate-600">Memproses {progress.processed} dari {progress.total} baris yang siap dikirim…</p>}
      {showFailures && checked.length > 0 && <><p className="font-bold text-slate-700">{checked.length} baris perlu diperiksa · {flagged} baris ditandai</p><p className="text-slate-500">Periksa status setiap baris; jika hasil tidak pasti, cocokkan dengan daftar siswa sebelum mengimpor kembali.</p><div className="min-h-0 overflow-auto rounded-xl border border-slate-200"><table className="module-table-compact w-full text-left"><thead className="sticky top-0 bg-slate-100"><tr><th>Baris</th><th>NIS</th><th>NISN</th><th>Nama</th><th>L/P</th><th>Kelas</th><th>Keterangan</th><th>Pemeriksaan</th></tr></thead><tbody>{checked.map(row => <tr key={row.row_number}><td>{row.source_sheet ? `${row.source_sheet}:${row.source_row}` : row.row_number}</td>{['nis','nisn','nama','lp','rombel','keterangan'].map(field => <td key={field}><input aria-label={`${field} baris ${row.source_row || row.row_number}`} className="module-control min-w-24 w-full" value={row[field]} onChange={event => { const value = ['lp','rombel'].includes(field) ? event.target.value.toUpperCase() : event.target.value; setRows(previous => previous.map(item => item.row_number === row.row_number ? { ...item, [field]: value, ...(field === 'nis' || field === 'nisn' ? { parseError: '' } : {}) } : item)); setServerErrors(previous => { const next = { ...previous }; delete next[row.row_number]; return next; }); }} /></td>)}<td className={(row.error || serverErrors[row.row_number]) ? 'text-rose-700' : 'text-emerald-700'}>{row.error || serverErrors[row.row_number] || 'Siap diimpor kembali'}</td></tr>)}</tbody></table></div></>}
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3"><button type="button" disabled={saving} onClick={onClose} className="module-control">Tutup</button><button type="submit" disabled={reading || saving || !checked.length || !year} className="rounded-lg bg-brand-600 px-3 font-bold text-white hover:bg-brand-700 disabled:opacity-50">{saving ? 'Menyimpan...' : 'Impor Siswa'}</button></div>
    </form>
  </div>;
}
