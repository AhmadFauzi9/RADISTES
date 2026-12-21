'use client';

import ToolbarAction from "@/components/common/ToolbarAction";
import { toolbarBlockedReason } from "@/lib/toolbarActionGuard.mjs";

import ModuleSearch from '@/components/common/ModuleSearch';
import ModuleHeading from '@/components/common/ModuleHeading';
import ModulePagination from '@/components/common/ModulePagination';
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useApp } from '@/context/AppContext';
import PrintableRaport from '@/components/raport/PrintableRaport';
import ReportArchiveModal from '@/components/raport/ReportArchiveModal';
import ReportCompletenessModal from '@/components/raport/ReportCompletenessModal';
import RaportDownloadLoading from '@/components/raport/RaportDownloadLoading';
import { reportSupportMissing, verifyReportSupportCurrent } from '@/lib/reportCompleteness.mjs';
import { readClassLedger, readReportSettings, recordBrowserActivity } from '@/lib/authApi';
import RaportMetadata from '@/components/raport/RaportMetadata';
import { prepareRaportPrint } from '@/lib/raportPrint';
import { downloadLegerExcel } from '@/lib/legerExcel';
import { hitungStatistikSiswa, subjectGrade } from '@/lib/masterData';
import { studentEditExpectation } from '@/lib/studentEditExpectation.mjs';
import useAppDialog from '@/components/common/useAppDialog';
import { readWaliPresence } from '@/lib/authApi';
import { readReportArchivePresence } from '@/lib/reportArchiveApi';

export default function CetakRaportPage() {
  const dialog = useAppDialog();
  const {
    currentUser,
    isSuperAdmin,
    isWaliKelas,
    isGuruMapelOnly,
    schoolSettings,
    waliReportSettings,
    waliReportSettingsLoaded,
    waliReportSettingsError,
    allClasses,
    archivePeriodId,
    archiveClassIds,
    allMapel,
    subjectCatalogReady,
    subjectCatalogSaving,
    subjectCatalogUncertain,
    subjectCatalogError,
    legerByClass,
    rosterError,
    rosterClassErrors,
    academicYearsLoaded,
    academicYearsError,
    masterClassesLoaded,
    masterClassError,
    classStatus,
    waliPresence,
    waliPresenceError,
    changeReportStudent,
    openRaportModal,
    showToast
  } = useApp();

  const [levelFilter, setLevelFilter] = useState(isWaliKelas ? currentUser?.kelasWali?.slice(0, 1) || '' : '');
  const [sectionFilter, setSectionFilter] = useState(isWaliKelas ? currentUser?.kelasWali?.slice(1) || '' : '');
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [printJob, setPrintJob] = useState(null);
  const [outputChecking, setOutputChecking] = useState(false);
  const [downloadLoading, setDownloadLoading] = useState(false);
  const outputCheckingRef = useRef(false);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [completeness, setCompleteness] = useState(null);
  const printRaportRef = useRef(null);
  const outputSourceRef = useRef(null);
  const presenceScopeRef = useRef('');
  presenceScopeRef.current = `${currentUser?.id || ''}:${archivePeriodId || ''}`;
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [savingStudent, setSavingStudent] = useState(false);
  const catalogBlocked = Boolean(!subjectCatalogReady || subjectCatalogSaving || subjectCatalogUncertain || subjectCatalogError);
  const catalogBlockedRef = useRef(catalogBlocked);
  catalogBlockedRef.current = catalogBlocked;
  const waliSettingsRef = useRef(waliReportSettings);
  waliSettingsRef.current = waliReportSettings;
  const waliAvailable = waliReportSettingsLoaded && !waliReportSettingsError;
  const waliAvailableRef = useRef(waliAvailable);
  waliAvailableRef.current = waliAvailable;
  const isDownloading = printJob?.kind === 'download';

  if (isGuruMapelOnly) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-2xs text-center max-w-xl mx-auto space-y-4 my-8">
        <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto text-2xl shadow-xs">
          <i className="fa-solid fa-lock"></i>
        </div>
        <div>
          <h2 className="text-lg font-black text-slate-800">Akses Khusus Wali Kelas & Admin</h2>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            Cetak raport hanya tersedia untuk Wali Kelas dan Administrator.
          </p>
        </div>
      </div>
    );
  }

  const effectiveLevel = isWaliKelas ? currentUser.kelasWali?.slice(0, 1) || '' : levelFilter;
  const effectiveSection = isWaliKelas ? currentUser.kelasWali?.slice(1) || '' : sectionFilter;

  const availableSections = [...new Set(
    allClasses.filter(item => !effectiveLevel || item.tingkat === effectiveLevel).map(item => item.id.slice(1))
  )];
  const targetClasses = allClasses.filter(cls => {
    if (isWaliKelas) return Boolean(currentUser.kelasWali) && cls.id === currentUser.kelasWali;
    if (effectiveLevel && cls.tingkat !== effectiveLevel) return false;
    if (effectiveSection && cls.id.slice(1) !== effectiveSection) return false;
    return true;
  });

  const students = targetClasses.flatMap(cls =>
    (legerByClass[cls.id] || []).map(student => ({
      ...student,
      studentClassId: student.kelas || cls.id,
      classInfo: cls,
    }))
  );

  const filtered = students.filter(student =>
    [student.nama, student.nis, student.studentClassId].join(' ').toLowerCase().includes(search.trim().toLowerCase())
  );
  outputSourceRef.current = { students: filtered, settings: schoolSettings, accountId: currentUser?.id, periodId: archivePeriodId };
  const hasWaliConflict = filtered.some(student => waliReportSettings?.[student.studentClassId]?.needsReview);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedStudents = filtered.slice(startIndex, startIndex + pageSize);

  const activeClassId = effectiveLevel && effectiveSection ? `${effectiveLevel}${effectiveSection}` : '';
  const activeClassInfo = activeClassId ? allClasses.find(item => item.id === activeClassId) : null;
  const locked = activeClassId ? classStatus[activeClassId]?.isLocked : false;
  const titleSuffix = activeClassId ? `Kelas ${activeClassId}` : effectiveLevel ? `Kelas ${effectiveLevel}` : effectiveSection ? `Bagian ${effectiveSection}` : 'Semua Kelas';
  const unavailableClasses = targetClasses.filter(cls => rosterClassErrors[cls.id]);
  const sourceUnavailable = Boolean(rosterError || unavailableClasses.length || academicYearsError || masterClassError) || !academicYearsLoaded || !masterClassesLoaded || !archivePeriodId;
  const sourceMessage = rosterError ? `Data siswa dan nilai tidak dapat dimuat: ${rosterError}` : unavailableClasses.length ? `Data kelas ${unavailableClasses.map(cls => cls.id).join(', ')} tidak tersedia. Pilih kelas lain atau muat ulang.` : academicYearsError || masterClassError ? 'Tahun ajaran atau master kelas tidak dapat dimuat.' : 'Data tahun ajaran, kelas, atau periode STS belum tersedia.';

  const confirmWaliPresence = async classId => {
    if (!isSuperAdmin) return true;
    const scope = presenceScopeRef.current; let active = false, unavailable = false;
    try { const result = await readWaliPresence(archivePeriodId); if (!Array.isArray(result.rombel)) throw new Error('Status tidak lengkap'); active = result.rombel.includes(classId); }
    catch { unavailable = true; }
    if (scope !== presenceScopeRef.current) { showToast('Akun atau periode berubah. Periksa kembali data.', 'warning'); return false; }
    if (!active && !unavailable) return true;
    const confirmed = await dialog.open({title:'Periksa Aktivitas Wali Kelas', message:unavailable ? 'Status aktif Wali tidak dapat diperiksa. Periksa kembali dengan Wali sebelum melanjutkan.' : `Wali Kelas ${classId} sedang aktif dan mungkin sedang mengerjakan kelas ini. Status ini tidak memastikan Wali sedang mengedit.`, confirmLabel:'Tetap Lanjutkan'});
    return Boolean(confirmed && scope === presenceScopeRef.current);
  };

  const confirmArchiveDeletionPresence = async (publicationId, studentId, deletionScope) => {
    const scope = presenceScopeRef.current;
    let active = [], unavailable = false;
    try { active = await readReportArchivePresence(publicationId, studentId, deletionScope); }
    catch { unavailable = true; }
    if (scope !== presenceScopeRef.current) { showToast('Akun atau periode berubah. Periksa kembali data.', 'warning'); return false; }
    if (!active.length && !unavailable) return true;
    const message = unavailable ? 'Status aktif Wali pada arsip yang akan dihapus tidak dapat diperiksa. Periksa kembali sebelum melanjutkan.' : `Wali pada kelas dan periode arsip berikut terdeteksi aktif: ${active.map(item => `${item.kelas} (${item.tahun_ajaran}, ${item.semester} ${item.jenis})`).join(', ')}. Status ini tidak memastikan Wali sedang mengedit.`;
    const confirmed = await dialog.open({ title:'Periksa Aktivitas Wali Kelas', message, confirmLabel:'Tetap Lanjutkan' });
    return Boolean(confirmed && scope === presenceScopeRef.current);
  };

  const gradeRows = filtered.map(student => [
    student.nis, student.nama, student.studentClassId,
    ...allMapel.map(item => subjectGrade(student.grades, item.key) ?? ''),
    student.totalNilai ?? '',
    student.ranking ?? ''
  ]);

  async function outputReport(kind, student, confirmedRows = null) {
    if (kind === 'download' && !student && !activeClassInfo) {
      await dialog.open({ title: 'Pilih Kelas Terlebih Dahulu', message: 'Pilih tingkat kelas dan bagian pada filter, misalnya Kelas 7 dan Bagian A, sebelum mengunduh semua raport. Unduhan hanya mencakup siswa yang tampil sesuai filter pada kelas tersebut.', confirmLabel: 'Mengerti' });
      return;
    }
    const selection = student ? [student] : filtered;
    const accountId = currentUser?.id, periodId = archivePeriodId;
    const classes = [...new Set(selection.map(item => item.studentClassId))];
    const keys = selection.map(item => `${item.studentClassId}:${item.id}`).join('|');
    const expectedMissing = kind === 'leger' ? '' : JSON.stringify(reportSupportMissing(selection, schoolSettings, allMapel));
    const allowed = () => {
      if (catalogBlockedRef.current) return false;
      if (kind === 'leger') return true;
      if (!waliAvailableRef.current || classes.some(id => waliSettingsRef.current?.[id]?.needsReview)) return false;
      const latest = outputSourceRef.current;
      if (latest.accountId !== accountId || latest.periodId !== periodId) return false;
      const selected = student ? latest.students.filter(item => item.id === student.id && item.studentClassId === student.studentClassId) : latest.students;
      return selected.map(item => `${item.studentClassId}:${item.id}`).join('|') === keys && JSON.stringify(reportSupportMissing(selected, latest.settings, allMapel)) === expectedMissing;
    };
    if (!allowed() || printJob || outputCheckingRef.current || (kind === 'download' && !isSuperAdmin)) return;
    const verify = async () => {
      if (kind !== 'leger') await verifyReportSupportCurrent({ students: selection, settings: schoolSettings, subjects: allMapel, periodId, classIds: archiveClassIds, readSettings: readReportSettings, readLedger: readClassLedger });
      if (!allowed()) throw new Error('Data atau pilihan raport berubah. Periksa kembali sebelum melanjutkan.');
      return true;
    };
    if (kind === 'download') setDownloadLoading(true);
    outputCheckingRef.current = true; setOutputChecking(true);
    try { await verify(); }
    catch (error) { setDownloadLoading(false); showToast(error.message || 'Data pendukung belum dapat diperiksa.', 'warning'); return; }
    finally { outputCheckingRef.current = false; setOutputChecking(false); }
    if (kind !== 'leger') {
      const missing = reportSupportMissing(student ? [student] : filtered, schoolSettings, allMapel);
      if (missing.length && (JSON.stringify(missing) !== JSON.stringify(confirmedRows) || missing.some(row => row.missing.some(item => item.required)))) { setDownloadLoading(false); setCompleteness({ rows: missing, kind, studentId: student?.id, studentClassId: student?.studentClassId }); return; }
      setCompleteness(null);
    }
    flushSync(() => setPrintJob({ kind, students: student ? [student] : filtered }));
    try {
      if (kind === 'download') {
        const printArea = printRaportRef.current;
        const { downloadRaportPdf } = await import('@/lib/downloadRaportPdf');
        if (!printArea || printRaportRef.current !== printArea || !allowed()) { showToast('Data atau pilihan raport berubah. Periksa kembali sebelum mengunduh.', 'warning'); return; }
        const reportTitle = student ? `${student.studentClassId} - ${student.nis} - ${student.nama}` : titleSuffix;
        await downloadRaportPdf(printArea, `Raport STS - ${reportTitle}`, verify);
        if (isSuperAdmin) recordBrowserActivity('unduh_raport').catch(() => showToast('Unduhan diproses, tetapi aktivitas Admin gagal dicatat.', 'warning'));
        return;
      }
      if (kind === 'raport') {
        const printArea = printRaportRef.current;
        await prepareRaportPrint(printArea);
        await verify();
        if (!printArea || printRaportRef.current !== printArea || !allowed()) { showToast('Data atau pilihan raport berubah. Periksa kembali sebelum mencetak.', 'warning'); return; }
      }
      if (isSuperAdmin) recordBrowserActivity(kind === 'leger' ? 'cetak_leger' : 'cetak_raport').catch(() => showToast('Perintah cetak diproses, tetapi aktivitas Admin gagal dicatat.', 'warning'));
      window.print();
    } catch (error) {
      console.error(error);
      showToast(error.message || 'Raport gagal diproses. Coba lagi.', 'warning');
    } finally {
      setDownloadLoading(false);
      setPrintJob(null);
    }
  }

  async function downloadLeger() {
    if (catalogBlockedRef.current) return;
    const groups = targetClasses.map(cls => ({
      classId: cls.id,
      students: filtered.filter(student => student.studentClassId === cls.id),
    })).filter(group => group.students.length);
    const downloaded = await downloadLegerExcel({ groups, subjects: allMapel, schoolSettings }, showToast);
    if (downloaded && isSuperAdmin) recordBrowserActivity('unduh_leger').catch(() => showToast('Unduhan diproses, tetapi aktivitas Admin gagal dicatat.', 'warning'));
    return downloaded;
  }

  return (
    <div className="raport-print-page space-y-4">
      {dialog.modal}
      {isSuperAdmin && waliPresenceError && <p role="alert" className="module-panel border-rose-300 bg-rose-50 text-xs text-rose-800">Status aktif Wali tidak dapat dimuat; status diperiksa kembali sebelum perubahan.</p>}
      {downloadLoading && <RaportDownloadLoading checking={outputChecking} />}
      {outputChecking && !downloadLoading && <p role="status" className="module-panel text-xs">Memeriksa data pendukung raport...</p>}
      {completeness && <ReportCompletenessModal rows={completeness.rows} onClose={() => setCompleteness(null)} onContinue={() => { const selected = completeness.studentId ? filtered.find(item => item.id === completeness.studentId && item.studentClassId === completeness.studentClassId) : undefined; if (completeness.studentId && !selected) { setCompleteness(null); showToast('Data siswa berubah. Periksa dan coba kembali.', 'warning'); return; } outputReport(completeness.kind, selected, completeness.rows); }} />}

      {/* Header */}
      <div className="module-panel space-y-3">
        <ModuleHeading
          label="Dokumen Resmi"
          title={`Raport STS – ${titleSuffix}`}
          description={
            activeClassInfo
              ? `Wali kelas ${activeClassInfo.wali} · Tahun Pelajaran ${schoolSettings.tahunAjaran}`
              : `Menampilkan seluruh raport siswa (${!masterClassesLoaded || masterClassError || academicYearsError ? 'rombel tidak tersedia' : `${targetClasses.length} rombel`}) · Tahun Pelajaran ${schoolSettings.tahunAjaran}`
          }
        />

        <RaportMetadata
          schoolSettings={schoolSettings}
          classLabel={activeClassInfo ? 'Kelas & Wali Kelas' : 'Cakupan Kelas'}
          classValue={!masterClassesLoaded || masterClassError || academicYearsError ? 'Tidak tersedia' : activeClassInfo ? `${activeClassId} • ${activeClassInfo.wali || 'Belum ada wali kelas'}` : `${targetClasses.length} Rombel`}
        />
      </div>
      {hasWaliConflict && <p role="alert" className="module-panel border-amber-300 bg-amber-50 text-xs text-amber-900">NIPY atau tanda tangan wali berbeda antarperiode. Periksa Pengaturan Raport sebelum mencetak atau menerbitkan raport kelas tersebut.</p>}
      {!waliAvailable && <p role={waliReportSettingsError ? 'alert' : 'status'} className="module-panel border-amber-300 bg-amber-50 text-xs text-amber-900">Pengaturan wali belum tersedia. Cetak, unduh, dan penerbitan raport ditahan sampai data dimuat.</p>}

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3 no-print">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <select
            aria-label="Jumlah baris per halaman"
            value={pageSize}
            onChange={event => { setPageSize(Number(event.target.value)); setCurrentPage(1); }}
            className="module-control"
          >
            {[10, 20, 50, 100].map(size => (
              <option key={size} value={size}>{size}</option>
            ))}
          </select>
          <select
            disabled={isWaliKelas}
            aria-label="Kelas"
            className="module-control"
            value={effectiveLevel}
            onChange={event => {
              setLevelFilter(event.target.value);
              setSectionFilter('');
              setCurrentPage(1);
              setEditing(null);
              setDeleting(null);
            }}
          >
            <option value="">Kelas</option>
            {['7', '8', '9'].map(level => <option key={level} value={level}>{level}</option>)}
          </select>
          <select
            disabled={isWaliKelas}
            aria-label="Bagian"
            className="module-control"
            value={effectiveSection}
            onChange={event => {
              setSectionFilter(event.target.value);
              setCurrentPage(1);
              setEditing(null);
              setDeleting(null);
            }}
          >
            <option value="">Bagian</option>
            {availableSections.map(sec => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>
          <ModuleSearch
            aria-label="Cari siswa"
            placeholder="Cari nama, nomor induk, atau kelas..."
            value={search}
            onChange={event => { setSearch(event.target.value); setCurrentPage(1); }}
          />
        </div>

        <div data-toolbar-group className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2 md:shrink-0 md:border-l md:border-t-0 md:pl-3 md:pt-0">
          <ToolbarAction data-toolbar-action data-module-action data-action-variant="soft" data-action-tone="primary"
            type="button"
            disabled={catalogBlocked || !waliAvailable || hasWaliConflict || sourceUnavailable || !filtered.length || Boolean(printJob)} blockedReason={toolbarBlockedReason([[catalogBlocked, "catalog"], [!waliAvailable, "wali"], [hasWaliConflict, "wali-conflict"], [sourceUnavailable, "data"], [!filtered.length, "empty"], [Boolean(printJob), "busy"]])}
            onClick={() => outputReport(isSuperAdmin ? 'download' : 'raport')}
            data-tooltip={isSuperAdmin ? 'Unduh Semua Raport PDF' : 'Cetak Semua Raport (PDF)'}
            aria-label={isSuperAdmin ? 'Unduh Semua Raport PDF' : 'Cetak Semua Raport (PDF)'}
          >
            <i aria-hidden="true" className={`fa-solid ${isDownloading ? 'fa-spinner fa-spin' : isSuperAdmin ? 'fa-download' : 'fa-print'}`} />
          </ToolbarAction>
          <ToolbarAction data-toolbar-action data-module-action data-action-variant="soft" data-action-tone="success"
            type="button"
            disabled={catalogBlocked || sourceUnavailable || !filtered.length} blockedReason={toolbarBlockedReason([[catalogBlocked, "catalog"], [sourceUnavailable, "data"], [!filtered.length, "empty"]])}
            onClick={downloadLeger}
            data-tooltip="Unduh Leger Excel"
            aria-label="Unduh Leger Excel"
          >
            <i aria-hidden="true" className="fa-solid fa-file-arrow-down" />
          </ToolbarAction>
          <ToolbarAction data-toolbar-action data-module-action data-action-variant="soft" data-action-tone="print"
            type="button"
            disabled={catalogBlocked || sourceUnavailable || !filtered.length} blockedReason={toolbarBlockedReason([[catalogBlocked, "catalog"], [sourceUnavailable, "data"], [!filtered.length, "empty"]])}
            onClick={() => outputReport('leger')}
            data-tooltip="Cetak Leger (PDF)"
            aria-label="Cetak Leger (PDF)"
          >
            <i aria-hidden="true" className="fa-solid fa-print" />
          </ToolbarAction>
          <ToolbarAction data-toolbar-action data-module-action data-action-variant="soft" data-action-tone="primary"
            type="button" disabled={!activeClassId || !archiveClassIds?.[activeClassId] || !archivePeriodId} blockedReason={toolbarBlockedReason([[!activeClassId, "class"], [!archiveClassIds?.[activeClassId], "class"], [!archivePeriodId, "class"]])}
            onClick={() => setArchiveTarget({ classId: archiveClassIds[activeClassId], className: activeClassId, periodId: archivePeriodId })}
            data-tooltip="Arsip Raport" aria-label="Arsip Raport">
            <i aria-hidden="true" className="fa-solid fa-box-archive" />
          </ToolbarAction>
        </div>
      </div>

      {/* Tabel Daftar Siswa */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden no-print">
        <div className="p-3 bg-slate-900 text-white flex items-center justify-between text-xs font-semibold">
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-print text-brand-400"></i>
            <span>Daftar Siswa – {titleSuffix} ({sourceUnavailable ? 'data tidak tersedia' : `${filtered.length} siswa ditampilkan`})</span>
            {locked && (
              <span className="bg-rose-500/30 text-rose-300 border border-rose-500/40 text-[10px] px-2 py-0.5 rounded-full font-bold">
                Terkunci
              </span>
            )}
          </div>
          <span className="text-slate-400 text-[11px] font-mono">*Klik ikon mata untuk pratinjau raport siswa</span>
        </div>

        <div className="overflow-x-auto custom-scrollbar max-h-[560px]">
          <table className="module-table-compact w-full text-left text-xs border-collapse">
            <thead className="bg-slate-100 text-slate-700 text-[11px] font-bold sticky top-0 z-10 border-b border-slate-300">
              <tr>
                <th className="text-center w-10">No</th>
                <th className="w-28">NO INDUK</th>
                <th>NAMA LENGKAP</th>
                <th className="text-center w-10">L/P</th>
                <th className="text-center w-16 bg-brand-50 text-brand-900">KELAS</th>
                <th className="text-center w-24 bg-indigo-50 text-indigo-900">JUMLAH</th>
                <th className="text-center w-20 bg-amber-50 text-amber-900">RANKING</th>
                <th className="text-center w-20 bg-indigo-50 text-indigo-900">RERATA</th>
                <th className="text-center w-32">AKSI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {sourceUnavailable || paginatedStudents.length === 0 ? (
               <tr>
                <td colSpan="9" className="py-8 px-4 align-middle text-slate-400">
                  <div className="flex items-center justify-center gap-2.5 text-center">
                    <i aria-hidden="true" className="fa-solid fa-inbox text-xl leading-none" />
                    <span role={rosterError || academicYearsError || masterClassError ? 'alert' : undefined}>{sourceUnavailable ? sourceMessage : isWaliKelas && !currentUser.kelasWali ? 'Data belum tersedia. Belum ada penugasan wali kelas pada periode ini.' : !students.length ? 'Data siswa belum tersedia.' : 'Tidak ada siswa yang sesuai.'}</span>
                  </div>
                </td>
              </tr>
              ) : paginatedStudents.map((student, index) => {
                const isRowLocked = classStatus[student.studentClassId]?.isLocked;
                const hasGrades = hitungStatistikSiswa(student.grades, allMapel).countFilled > 0;
                return (
                  <tr key={`${student.studentClassId}-${student.nis}`} className="hover:bg-brand-50/40 transition group text-slate-700">
                    <td className="text-center font-mono font-semibold">{startIndex + index + 1}</td>
                    <td className="font-mono text-slate-500 text-[11px]">{student.nis}</td>
                    <td className="font-bold text-slate-800">
                      <div className="flex items-center gap-1.5">
                        {hasGrades && student.ranking <= 3 && (
                          <i className={`fa-solid fa-trophy text-xs ${
                            student.ranking === 1 ? 'text-amber-500' :
                            student.ranking === 2 ? 'text-slate-400' : 'text-amber-700'
                          }`}></i>
                        )}
                        <span>{student.nama}</span>
                      </div>
                    </td>
                    <td className="text-center font-mono text-slate-500 text-[11px]">{student.lp}</td>
                    <td className="whitespace-nowrap text-center font-black text-brand-700 bg-brand-50/50 text-[11px]">{student.studentClassId}{isSuperAdmin && waliPresence.includes(student.studentClassId) && <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-semibold leading-none text-emerald-800"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />online</span>}</td>
                    <td className="text-center font-mono font-bold text-slate-900 bg-indigo-50/30">
                      {hasGrades ? student.totalNilai : '–'}
                    </td>
                    <td className="text-center font-mono font-black text-amber-900 bg-amber-50/40">
                      <span className={`inline-block px-1.5 py-0.5 rounded-md text-xs ${
                        hasGrades && student.ranking === 1 ? 'bg-amber-500 text-white shadow-2xs' :
                        hasGrades && student.ranking === 2 ? 'bg-slate-400 text-white' :
                        hasGrades && student.ranking === 3 ? 'bg-amber-700 text-white' : ''
                      }`}>
                        {hasGrades ? student.ranking ?? '–' : '–'}
                      </span>
                    </td>
                    <td className="text-center font-mono font-bold text-brand-700 bg-indigo-50/30">
                      {hasGrades ? student.rataRata : '–'}
                    </td>
                    <td className="text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openRaportModal(student, student.studentClassId)}
                          data-tooltip="Pratinjau Raport"
                          aria-label="Pratinjau Raport"
                          className="module-action border-transparent bg-brand-50 hover:bg-brand-600 text-brand-700 hover:text-white text-xs font-semibold transition cursor-pointer shadow-2xs"
                        >
                          <i aria-hidden="true" className="fa-solid fa-eye"></i>
                        </button>
                        <button
                          type="button"
                          disabled={!isSuperAdmin || savingStudent}
                          onClick={() => setEditing({ classId: student.studentClassId, nis: student.nis, nama: student.nama, lp: student.lp, dataAwal: studentEditExpectation(student, true, false) })}
                          data-tooltip={isSuperAdmin ? 'Edit Siswa' : 'Identitas siswa hanya dapat diubah Admin'}
                          title={!isSuperAdmin ? 'Identitas siswa hanya dapat diubah Admin' : undefined}
                          aria-label="Edit Siswa"
                          data-module-action data-action-tone="info"
                        >
                          <i aria-hidden="true" className="fa-solid fa-pen"></i>
                        </button>
                        <button
                          type="button"
                          disabled={catalogBlocked || !waliAvailable || Boolean(waliReportSettings?.[student.studentClassId]?.needsReview) || Boolean(printJob)}
                          onClick={() => outputReport(isSuperAdmin ? 'download' : 'raport', student)}
                          data-tooltip={isSuperAdmin ? 'Unduh Raport PDF' : 'Simpan PDF'}
                          aria-label={isSuperAdmin ? 'Unduh Raport PDF' : 'Simpan PDF'}
                          className="module-action border-transparent bg-brand-50 text-brand-700 hover:bg-brand-100 disabled:opacity-50"
                        >
                          <i aria-hidden="true" className="fa-solid fa-download"></i>
                        </button>
                        <button
                          type="button"
                          disabled={isRowLocked || !isSuperAdmin || savingStudent}
                          onClick={() => setDeleting({ ...student, classId: student.studentClassId })}
                          data-tooltip={isSuperAdmin ? 'Hapus Siswa' : 'Keanggotaan siswa hanya dapat diakhiri Admin'}
                          title={!isSuperAdmin ? 'Keanggotaan siswa hanya dapat diakhiri Admin' : undefined}
                          aria-label="Hapus Siswa"
                          className="module-action border-transparent bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold transition cursor-pointer disabled:opacity-40"
                        >
                          <i aria-hidden="true" className="fa-solid fa-trash"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Konfirmasi Hapus */}
        {deleting && (
          <div role="alert" className="flex flex-wrap items-center gap-3 border-t border-rose-200 p-3 bg-rose-50 text-xs">
            <i className="fa-solid fa-triangle-exclamation text-rose-500"></i>
            <span className="font-semibold text-rose-800">Akhiri keanggotaan <strong>{deleting.nama}</strong> di kelas {deleting.classId} pada periode ini? Nilai dan riwayat tetap disimpan.</span>
            <button
              type="button"
              disabled={savingStudent}
              onClick={async () => { if (savingStudent || !await confirmWaliPresence(deleting.classId)) return; setSavingStudent(true); try { if (await changeReportStudent(deleting.classId, deleting.nis, null)) setDeleting(null); } finally { setSavingStudent(false); } }}
              data-tooltip="Konfirmasi Hapus" aria-label="Konfirmasi Hapus"
              className="module-action border-rose-200 bg-rose-100 text-rose-700 hover:bg-rose-200"
            >
              <i aria-hidden="true" className="fa-solid fa-trash" />
            </button>
            <button type="button" disabled={savingStudent} onClick={() => setDeleting(null)} data-tooltip="Batal" aria-label="Batal"
              className="module-action border-slate-200 bg-white text-slate-600 hover:bg-slate-100">
              <i aria-hidden="true" className="fa-solid fa-xmark" />
            </button>
          </div>
        )}

        {!sourceUnavailable && <ModulePagination
          totalItems={filtered.length}
          pageSize={pageSize}
          onPageSizeChange={size => { setPageSize(size); setCurrentPage(1); }}
          currentPage={safePage}
          onPageChange={setCurrentPage}
          itemLabel="siswa"
        />}
      </div>

      {/* Modal Edit Siswa */}
      {archiveTarget && <ReportArchiveModal target={archiveTarget} accountId={currentUser?.id} canPublish={isSuperAdmin || isWaliKelas} canDelete={isSuperAdmin} catalogBlocked={catalogBlocked} waliConflict={Boolean(waliReportSettings?.[archiveTarget.className]?.needsReview)} waliUnavailable={!waliAvailable} supportStudents={legerByClass[archiveTarget.className] || []} supportSettings={schoolSettings} supportSubjects={allMapel} confirmWaliPresence={isSuperAdmin ? () => confirmWaliPresence(archiveTarget.className) : undefined} confirmArchiveDeletionPresence={isSuperAdmin ? confirmArchiveDeletionPresence : undefined} onClose={() => setArchiveTarget(null)} />}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-150 no-print">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <ModuleHeading
                compact
                label="Edit Data"
                title={`Edit Siswa (${editing.nis})`}
                description={`Kelas ${editing.classId}`}
              />
              <button data-module-action data-action-variant="soft" data-action-tone="neutral"
                type="button"
                disabled={savingStudent}
                onClick={() => setEditing(null)}
                data-tooltip="Tutup Modal"
                aria-label="Tutup Modal"
              >
                <i aria-hidden="true" className="fa-solid fa-xmark" />
              </button>
            </div>

            <form
              className="space-y-3 text-xs"
              onSubmit={async event => {
                event.preventDefault();
                if (!editing.nama.trim() || savingStudent) return;
                if (!await confirmWaliPresence(editing.classId)) return;
                setSavingStudent(true);
                try { if (await changeReportStudent(editing.classId, editing.nis, { nama: editing.nama.trim(), lp: editing.lp }, editing.dataAwal)) setEditing(null); }
                finally { setSavingStudent(false); }
              }}
            >
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-600">Nama Lengkap Siswa:</label>
                <input
                  required
                  aria-label="Nama lengkap"
                  className="module-control w-full"
                  placeholder="Nama lengkap siswa"
                  value={editing.nama}
                  onChange={event => setEditing({ ...editing, nama: event.target.value })}
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-600">Jenis Kelamin (L/P):</label>
                <select
                  aria-label="Jenis kelamin"
                  className="module-control w-full"
                  value={editing.lp}
                  onChange={event => setEditing({ ...editing, lp: event.target.value })}
                >
                  <option value="">Belum diisi</option>
                  <option value="L">L (Laki-laki)</option>
                  <option value="P">P (Perempuan)</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingStudent}
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingStudent}
                  className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <i aria-hidden="true" className="fa-solid fa-floppy-disk" />
                  <span>Simpan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Print Output: Raport */}
      {(printJob?.kind === 'raport' || isDownloading) && (
        <div ref={printRaportRef} className={isDownloading ? 'raport-export' : 'raport-print-job hidden print-only'} aria-hidden={isDownloading || undefined}>
          {printJob.students.map((student, index) => (
            <div key={`${student.studentClassId}-${student.nis}`} className={index < printJob.students.length - 1 ? 'print-page-break' : undefined}>
              <PrintableRaport
                student={student}
                subjects={allMapel}
                classInfo={student.classInfo || activeClassInfo}
                parentName={student.namaOrangTua || ''}
                schoolSettings={schoolSettings}
                waliReportSettings={waliReportSettings}
                totalStudents={(legerByClass[student.studentClassId] || []).length}
              />
            </div>
          ))}
        </div>
      )}

      {/* Print Output: Leger */}
      {printJob?.kind === 'leger' && (
        <div className="hidden print-only">
          <h2 className="font-bold">Leger STS {titleSuffix} · {schoolSettings.tahunAjaran}</h2>
          <table className="w-full border-collapse text-[7px]">
            <thead><tr>{['No Induk', 'Nama Lengkap', 'Kelas', ...allMapel.map(item => item.short), 'Jumlah', 'Peringkat'].map((title, index) =>
              <th className="border p-0.5" key={index}>{title}</th>
            )}</tr></thead>
            <tbody>{gradeRows.map((row, index) =>
              <tr key={index}>{row.map((value, column) => <td className="border p-0.5" key={column}>{value}</td>)}</tr>
            )}</tbody>
          </table>
        </div>
      )}

    </div>
  );
}
