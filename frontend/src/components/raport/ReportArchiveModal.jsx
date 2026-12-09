'use client';

import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import PrintableRaport from './PrintableRaport';
import { archiveReportView } from '@/lib/archiveReportView';
import { ArchiveUncertainError, listReportArchives, listReportArchiveStudents, prepareReportArchive, publishReportArchive, readReportArchivePdf } from '@/lib/reportArchiveApi';
import { createLatestRequest } from '@/lib/latestRequest';
import { createExclusiveAction } from '@/lib/exclusiveAction';

export default function ReportArchiveModal({ target, canPublish, onClose }) {
  const [versions, setVersions] = useState(null);
  const [selected, setSelected] = useState(null);
  const [students, setStudents] = useState([]);
  const [source, setSource] = useState(null);
  const [view, setView] = useState(null);
  const [index, setIndex] = useState(0);
  const [renderIndex, setRenderIndex] = useState(null);
  const [reason, setReason] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const renderRef = useRef(null);
  const mounted = useRef(true);
  const versionRequests = useRef(createLatestRequest());
  const publishExclusive = useRef(createExclusiveAction());
  const pendingKey = `radistes:archive-pending:${target.periodId}:${target.classId}`;

  useEffect(() => {
    const controller = new AbortController();
    mounted.current = true;
    try {
      if (sessionStorage.getItem(pendingKey)) {
        setUncertain(true);
        setMessage('Penerbitan sebelumnya belum dipastikan. Periksa daftar versi sebelum mencoba lagi.');
      }
    } catch {
      if (canPublish) {
        setUncertain(true);
        setMessage('Penyimpanan sesi browser tidak tersedia. Penerbitan dinonaktifkan agar hasil terputus dapat diperiksa.');
      }
    }
    const isCurrent = versionRequests.current.start();
    listReportArchives(target.classId, target.periodId, controller.signal)
      .then(result => { if (mounted.current && isCurrent()) setVersions(result); })
      .catch(error => { if (mounted.current && isCurrent() && error.name !== 'AbortError') setMessage(error.message); });
    return () => { mounted.current = false; versionRequests.current.invalidate(); controller.abort(); };
  }, [target.classId, target.periodId, pendingKey, canPublish]);

  async function refresh() {
    const isCurrent = versionRequests.current.start();
    setBusy('Memuat daftar versi'); setMessage('');
    try { const result = await listReportArchives(target.classId, target.periodId); if (mounted.current && isCurrent()) setVersions(result); }
    catch (error) { if (mounted.current && isCurrent()) { setVersions(null); setMessage(error.message); } }
    finally { if (mounted.current && isCurrent()) setBusy(''); }
  }

  async function showStudents(version) {
    setBusy('Memuat siswa'); setMessage(''); setSelected(null); setStudents([]);
    try { const rows = await listReportArchiveStudents(version.id); if (mounted.current) { setStudents(rows); setSelected(version); } }
    catch (error) { if (mounted.current) setMessage(error.message); }
    finally { if (mounted.current) setBusy(''); }
  }

  async function download(student) {
    setBusy('Mengunduh PDF'); setMessage('');
    try {
      const blob = await readReportArchivePdf(selected.id, student.siswa_id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `raport-v${selected.versi}-${student.siswa_id}.pdf`; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (error) { if (mounted.current) setMessage(error.message); }
    finally { if (mounted.current) setBusy(''); }
  }

  async function prepare() {
    setBusy('Menyiapkan pratinjau'); setMessage(''); setReviewed(false);
    try {
      const result = await prepareReportArchive(target.classId, target.periodId);
      const mapped = archiveReportView(result.sumber);
      if (!mapped.students.length) throw new Error('Tidak ada siswa untuk diterbitkan.');
      if (mounted.current) { setSource(result); setView(mapped); setIndex(0); }
    } catch (error) { if (mounted.current) setMessage(error.message); }
    finally { if (mounted.current) setBusy(''); }
  }

  async function publish() {
    if (!source || !view || !reviewed || busy || uncertain || !versions || (versions.length && !reason.trim())) return;
    await publishExclusive.current(async () => {
      setBusy('Membuat PDF'); setMessage('');
      let requestStarted = false;
      try {
        const { renderSingleRaportPdf } = await import('@/lib/downloadRaportPdf');
        const documents = [];
        let total = 0;
        for (let i = 0; i < view.students.length; i++) {
          setBusy(`Membuat PDF ${i + 1} dari ${view.students.length}`);
          flushSync(() => setRenderIndex(i));
          const bytes = await renderSingleRaportPdf(renderRef.current);
          total += bytes.byteLength;
          if (bytes.byteLength > 20 * 1024 * 1024 || total > 128 * 1024 * 1024) throw new Error('Ukuran PDF arsip melebihi batas server.');
          documents.push({ studentId: view.students[i].id, pdf: new Blob([bytes], { type: 'application/pdf' }) });
        }
        setBusy('Menerbitkan arsip');
        try { sessionStorage.setItem(pendingKey, '1'); }
        catch { throw new Error('Penyimpanan sesi browser tidak tersedia. Penerbitan dibatalkan.'); }
        requestStarted = true;
        const result = await publishReportArchive(target.classId, target.periodId, source.sha256, reason.trim(), documents, source.template_versi);
        try { sessionStorage.removeItem(pendingKey); } catch { throw new ArchiveUncertainError(); }
        setSource(null); setView(null); setReviewed(false); setReason('');
        setMessage(`Raport versi ${result.versi} berhasil diterbitkan.`);
        const isCurrent = versionRequests.current.start();
        try { const versions = await listReportArchives(target.classId, target.periodId); if (mounted.current && isCurrent()) setVersions(versions); }
        catch { if (mounted.current && isCurrent()) { setVersions(null); setMessage(`Raport versi ${result.versi} berhasil diterbitkan. Muat ulang daftar versi.`); } }
      } catch (error) {
        if (error instanceof ArchiveUncertainError) { setUncertain(true); setVersions(null); setSource(null); setView(null); }
        else if (requestStarted) { try { sessionStorage.removeItem(pendingKey); } catch {} }
        setMessage(error.message || 'Arsip gagal diproses.');
      } finally { if (mounted.current) { setRenderIndex(null); setBusy(''); } }
    });
  }

  const report = student => <PrintableRaport student={student} subjects={view.subjects} classInfo={view.classInfo} parentName={student.namaOrangTua || ''} schoolSettings={view.schoolSettings} waliReportSettings={view.waliReportSettings} totalStudents={view.students.length} archiveMode />;

  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 no-print" role="dialog" aria-modal="true" aria-labelledby="archive-title">
    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden">
      <header className="module-table-caption flex items-center justify-between gap-3">
        <div><h2 id="archive-title" className="font-bold">Arsip Raport · Kelas {target.className}</h2><p className="text-xs text-slate-300">Periode STS terpilih</p></div>
        <button type="button" disabled={Boolean(busy)} onClick={onClose} aria-label="Tutup arsip" className="module-action bg-white text-slate-700"><i className="fa-solid fa-xmark" aria-hidden="true" /></button>
      </header>
      <div className="p-4 space-y-4 overflow-y-auto text-xs">
        {message && <p role="status" className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-amber-900">{message}</p>}
        {busy && <p role="status" className="text-brand-700 font-semibold">{busy}...</p>}
        {uncertain && <div className="rounded-lg bg-amber-50 border border-amber-300 p-3 space-y-2"><p>Permintaan mungkin masih diproses. Muat ulang daftar dan periksa versi sebelum menerbitkan ulang.</p><button type="button" disabled={Boolean(busy)} onClick={refresh} className="module-control">Muat ulang daftar</button>{versions && <button type="button" disabled={Boolean(busy)} onClick={() => { try { sessionStorage.removeItem(pendingKey); setUncertain(false); } catch { setMessage('Penyimpanan sesi browser tidak tersedia. Penerbitan tetap dinonaktifkan.'); } }} className="module-control ml-2">Saya sudah memeriksa daftar</button>}</div>}
        {!view && <>
          <div className="flex items-center justify-between gap-2"><h3 className="font-bold text-slate-800">Daftar versi</h3><div className="flex gap-2"><button type="button" disabled={Boolean(busy)} onClick={refresh} className="module-control">Muat ulang</button>{canPublish && <button type="button" disabled={Boolean(busy) || !versions || uncertain} onClick={prepare} className="module-control bg-brand-600 text-white">Siapkan penerbitan</button>}</div></div>
          {versions === null ? <p>Daftar versi belum tersedia.</p> : versions.length === 0 ? <p>Belum ada raport yang diterbitkan.</p> : <div className="space-y-2">{versions.map(version => <div key={version.id} className="border border-slate-200 rounded-lg p-3 flex flex-wrap justify-between gap-2"><div><strong>Versi {version.versi}</strong> · {version.jumlah_siswa} siswa · {version.diterbitkan_oleh}<br /><span className="text-slate-500">{version.diterbitkan_pada}{version.alasan ? ` · ${version.alasan}` : ''}</span><br /><span className={version.id === versions[0].id ? 'font-semibold text-emerald-700' : 'text-slate-500'}>{version.id === versions[0].id ? 'Versi rombel terbaru' : `Versi rombel lama · terbaru: ${versions[0].versi}`}</span></div><button type="button" disabled={Boolean(busy)} onClick={() => showStudents(version)} className="module-control">Lihat siswa</button></div>)}</div>}
          {selected && <div className="space-y-2 border-t pt-3"><h3 className="font-bold">Siswa versi {selected.versi}</h3>{students.map(student => <div key={student.siswa_id} className="flex justify-between items-center border-b py-2"><span>{student.nis} · {student.nama}</span><button type="button" disabled={Boolean(busy)} onClick={() => download(student)} className="module-control">Unduh PDF</button></div>)}</div>}
        </>}
        {view && <>
          <p className="rounded-lg bg-amber-50 border border-amber-200 p-3">PDF dibuat oleh browser dari data yang disiapkan. Periksa isi, gambar, dan tanda tangan sebelum menerbitkan; server tidak memverifikasi kesesuaian visual PDF.</p>
          <div className="flex flex-wrap items-center justify-between gap-2"><strong>Pratinjau {index + 1} dari {view.students.length}: {view.students[index].nama}</strong><div className="flex gap-2"><button type="button" disabled={Boolean(busy) || index === 0} onClick={() => setIndex(index - 1)} className="module-control">Sebelumnya</button><button type="button" disabled={Boolean(busy) || index >= view.students.length - 1} onClick={() => setIndex(index + 1)} className="module-control">Berikutnya</button></div></div>
          <div className="overflow-auto bg-slate-100 p-3 max-h-[45vh]">{report(view.students[index])}</div>
          <label className="block font-semibold">Alasan penerbitan {versions?.length ? '(wajib untuk versi berikutnya)' : '(opsional)'}<textarea className="module-control w-full mt-1" value={reason} maxLength={500} disabled={Boolean(busy)} onChange={event => setReason(event.target.value)} /></label>
          <label className="flex gap-2 items-start"><input type="checkbox" checked={reviewed} disabled={Boolean(busy)} onChange={event => setReviewed(event.target.checked)} /> Saya telah memeriksa data dan pratinjau raport.</label>
          <div className="flex justify-end gap-2"><button type="button" disabled={Boolean(busy)} onClick={() => { setView(null); setSource(null); }} className="module-control">Batal</button><button type="button" disabled={Boolean(busy) || !reviewed || (versions?.length > 0 && !reason.trim())} onClick={publish} className="module-control bg-brand-600 text-white">Terbitkan dan arsipkan</button></div>
          {renderIndex !== null && <div ref={renderRef} className="raport-export" aria-hidden="true">{report(view.students[renderIndex])}</div>}
        </>}
      </div>
    </div>
  </div>;
}
