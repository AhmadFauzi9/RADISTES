'use client';
import EmptyDataState from '@/components/common/EmptyDataState';


import ToolbarAction from "@/components/common/ToolbarAction";
import { toolbarBlockedReason } from "@/lib/toolbarActionGuard.mjs";

import ModuleHeading from '@/components/common/ModuleHeading';
import ModulePagination from '@/components/common/ModulePagination';
import React, { useEffect, useRef, useState } from 'react';
import { downloadExcelTemplate } from '@/lib/excelTemplate';
import { calculateDknAverage, dknAverageFormula, dknStatusFormula, validateDknStudentIdentities, UH_COLUMNS } from '@/lib/dknScores';
import { applySavedDraft, gradeDraftKey, removeLegacyGradeDrafts } from '@/lib/gradeDraftStorage';
import { readGradeDraft } from '@/lib/authApi';
import { startGradeOperation, readPendingGrade, retryPendingGrade, checkPendingGrade, closePendingGrade, subscribeGradeOperations } from '@/lib/gradePendingOperation.mjs';
import { trackMutation } from '@/lib/pendingMutations.mjs';
import { teachingAssignments } from '@/lib/teaching';
import SubmissionTable from '@/components/grades/SubmissionTable';
import RaportMetadata from '@/components/raport/RaportMetadata';
import { useApp } from '@/context/AppContext';
import ImportDknModal from '@/components/import/ImportDknModal';
import { gradeSubmissionStatus } from '@/lib/submissionNotices';

const QUICK_FILL_COLUMNS = [
  ...UH_COLUMNS,
  { key: 'sts', label: 'Nilai STS' },
];

export default function SetorNilaiPage() {
  const {
    currentUser, isSuperAdmin, teachersList, allClasses, allMapel, legerByClass, schoolSettings,
    subjectCatalogReady, subjectCatalogSaving, subjectCatalogUncertain, subjectCatalogError,
    classStatus, rosterError: generalRosterError, rosterClassErrors, showToast, recordSubmission, submissionRecords, submissionStatusError: submissionNoticeError, submissionStatusLoading: submissionNoticeLoading, gradeDraftEdits, setGradeDraftEdits, refreshStudentRoster,
  } = useApp();
  const [classChoice, setTargetClassId] = useState('');
  const [subjectChoice, setSelectedMapelKey] = useState('');
  const [quickScoreInput, setQuickScoreInput] = useState('');
  const [quickFillColumn, setQuickFillColumn] = useState('');
  const [isDknModalOpen, setIsDknModalOpen] = useState(false);
  const [savedDraft, setSavedDraft] = useState(null);
  const [draftVersion, setDraftVersion] = useState(0);
  const [draftSaving, setDraftSaving] = useState(false);
  const [uncertainDrafts, setUncertainDrafts] = useState({});
  const [pendingGrade, setPendingGrade] = useState(null);
  const [pendingGradeError, setPendingGradeError] = useState('');
  const [pendingGradeLoaded, setPendingGradeLoaded] = useState(false);
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const tableViewportRef = useRef(null);
  const teacherUsername = currentUser?.teacherUsername;
  const latestTeacher = teachersList.find(t => t.username === teacherUsername || t.id === currentUser?.id);
  const activeTeacher = { ...currentUser, ...latestTeacher, kelasWali: currentUser?.kelasWali };
  const assignments = teachingAssignments(activeTeacher, allMapel);
  const eligibleClasses = isSuperAdmin ? allClasses : allClasses.filter(item => assignments.some(assignment => assignment.classId === item.id));
  const targetClassId = eligibleClasses.some(item => item.id === classChoice) ? classChoice : eligibleClasses[0]?.id;
  const rosterError = generalRosterError || rosterClassErrors[targetClassId];
  const targetClass = eligibleClasses.find(item => item.id === targetClassId);
  const eligibleSubjects = isSuperAdmin ? allMapel : allMapel.filter(item => assignments.some(assignment => assignment.classId === targetClassId && assignment.subjectKey === item.key));
  const selectedMapelKey = eligibleSubjects.some(item => item.key === subjectChoice) ? subjectChoice : eligibleSubjects[0]?.key;
  const activeMapel = allMapel.find(m => m.key === selectedMapelKey);
  const submission = submissionRecords[[teacherUsername, targetClassId, selectedMapelKey].join(':')];
  const assignmentId = assignments.find(item => item.classId === targetClassId && item.subjectKey === selectedMapelKey)?.id;
  const hasAssignment = Boolean(assignmentId && targetClassId && activeMapel);
  const currentLeger = hasAssignment ? (legerByClass[targetClassId] || []) : [];
  const rosterKey = currentLeger.map(student => `${student.id}:${student.nis}`).join('|');
  const safePage = Math.min(currentPage, Math.max(1, Math.ceil(currentLeger.length / pageSize)));
  const startIndex = (safePage - 1) * pageSize;
  const pageStudents = currentLeger.slice(startIndex, startIndex + pageSize);
  const draftKey = gradeDraftKey(teacherUsername, schoolSettings.tahunAjaran, schoolSettings.semester, targetClassId, selectedMapelKey);
  const uncertain = Boolean(uncertainDrafts[draftKey] || pendingGrade || pendingGradeError || (!isSuperAdmin && !pendingGradeLoaded));
  const draftReady = savedDraft?.key === draftKey;
  const savedGrades = draftReady ? savedDraft.grades : {};
  const pendingGrades = gradeDraftEdits[draftKey] || {};
  const gradesDraft = { ...savedGrades, ...pendingGrades };
  const hasUnsavedGrades = Object.keys(pendingGrades).length > 0;
  const { sent, label: submissionStatus } = gradeSubmissionStatus({ uncertain, loading: submissionNoticeLoading, error: submissionNoticeError, submission, hasUnsavedGrades });
  const catalogBlocked = Boolean(!subjectCatalogReady || subjectCatalogSaving || subjectCatalogUncertain || subjectCatalogError);
  const catalogBlockedRef = useRef(catalogBlocked);
  catalogBlockedRef.current = catalogBlocked;
  const locked = Boolean(!hasAssignment || catalogBlocked || rosterError || classStatus[targetClassId]?.isLocked);

  useEffect(() => {
    try { removeLegacyGradeDrafts(window.localStorage); }
    catch { showToast('Draft contoh lama di browser tidak dapat dibersihkan. Periksa pengaturan penyimpanan browser.', 'warning'); }
  }, [showToast]);

  useEffect(() => {
    if (!currentUser?.id || isSuperAdmin) return;
    let alive = true;
    let sequence = 0;
    setPendingGradeLoaded(false);
    const load = () => { const request = ++sequence; readPendingGrade(currentUser.id).then(record => { if (alive && request === sequence) { setPendingGrade(record); setPendingGradeError(''); setPendingGradeLoaded(true); } }).catch(() => { if (alive && request === sequence) { setPendingGradeError('Penyimpanan pemulihan nilai tidak tersedia.'); setPendingGradeLoaded(true); } }); };
    load();
    const unsubscribe = subscribeGradeOperations(currentUser.id, load);
    window.addEventListener('focus', load);
    return () => { alive = false; unsubscribe(); window.removeEventListener('focus', load); };
  }, [currentUser?.id, isSuperAdmin]);

  const recoverGrade = async action => {
    if (!pendingGrade || draftSaving) return;
    setDraftSaving(true);
    try {
      const status = action === 'close' ? await closePendingGrade(currentUser.id) : (action === 'retry' ? await retryPendingGrade(currentUser.id) : await checkPendingGrade(currentUser.id), 'selesai');
      if (pendingGrade.assignmentId === assignmentId) {
        setGradeDraftEdits(previous => { const next = { ...previous }; delete next[draftKey]; return next; });
      }
      setPendingGrade(null); setUncertainDrafts({});
      setSavedDraft(null); setDraftVersion(value => value + 1); refreshStudentRoster();
      showToast(status === 'dibatalkan' ? 'Proses nilai dibatalkan sebelum tersimpan. Muat ulang halaman.' : status === 'ditutup' ? 'Proses ditutup. Hubungi Admin untuk memastikan hasil sebelumnya.' : 'Proses nilai selesai. Muat ulang halaman untuk memeriksa draft dan status setoran.', 'info');
    } catch (error) { showToast(error.message || 'Hasil proses nilai belum tersedia.', 'warning'); }
    finally { setDraftSaving(false); }
  };

  useEffect(() => {
    if (!draftKey || !assignmentId || isSuperAdmin || rosterError) return;
    const controller = new AbortController();
    setSavedDraft(null);
    readGradeDraft(assignmentId, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      const students = new Map(currentLeger.map(student => [student.id, student.nis]));
      const grades = {};
      result.nilai.forEach(row => { const nis = students.get(row.siswa_id); if (!nis) return; grades[nis] = row.sts ?? ''; UH_COLUMNS.forEach(column => { grades[`${nis}:${column.key}`] = row[column.key] ?? ''; }); });
      setSavedDraft({ key: draftKey, grades, revision: result.revisi });
    }).catch(error => { if (error.name !== 'AbortError') showToast(`Draft gagal dimuat: ${error.message}`, 'warning'); });
    return () => controller.abort();
  }, [draftKey, assignmentId, isSuperAdmin, rosterKey, rosterError, draftVersion]);
  const changePage = page => {
    setCurrentPage(page);
    if (tableViewportRef.current) tableViewportRef.current.scrollTop = 0;
  };
  // Nilai Leger adalah hasil akhir dan tidak dapat dipakai sebagai STS asli.
  const scoreFor = student => gradesDraft[student.nis] ?? '';
  const averageFor = student => calculateDknAverage(
    scoreFor(student),
    UH_COLUMNS.map(column => gradesDraft[student.nis + ':' + column.key]),
  );
  const editDraftGrades = (changes) => {
    if (locked || uncertain || !draftKey || !Object.keys(changes).length) return;
    recordSubmission(targetClassId, selectedMapelKey);
    setGradeDraftEdits(prev => ({ ...prev, [draftKey]: { ...prev[draftKey], ...changes } }));
  };
  const persistDraft = async (grades, submitting = false) => {
    if (locked || catalogBlockedRef.current || uncertain || !draftKey || !draftReady || !assignmentId) return false;
    let requestStarted = false;
    try {
      const saved = { ...savedGrades, ...grades };
      const value = input => { if (input == null || String(input).trim() === '') return null; const number = Number(String(input).replace(',', '.')); if (!Number.isFinite(number) || number < 0 || number > 100) throw new Error('Nilai harus berada pada rentang 0–100.'); return number; };
      const rows = currentLeger.map(student => ({ siswa_id: student.id, sts: value(saved[student.nis] ?? scoreFor(student)), ...Object.fromEntries(UH_COLUMNS.map(column => [column.key, value(saved[`${student.nis}:${column.key}`])])) }));
      requestStarted = true;
      const result = await startGradeOperation(currentUser.id, 'draft', assignmentId, savedDraft.revision, rows);
      if (!Number.isSafeInteger(result?.revisi) || result.revisi < 0) throw new Error('Respons revisi draft tidak lengkap.');
      // Respons penugasan sebelumnya tidak boleh menggantikan draft yang
      // sudah dimuat setelah guru berpindah kelas atau mata pelajaran.
      setSavedDraft(previous => applySavedDraft(previous, draftKey, saved, result.revisi));
      setGradeDraftEdits(previous => {
        const next = { ...previous };
        const outstanding = { ...next[draftKey] };
        for (const [key, value] of Object.entries(grades)) if (outstanding[key] === value) delete outstanding[key];
        if (Object.keys(outstanding).length) next[draftKey] = outstanding;
        else delete next[draftKey];
        return next;
      });
      return result;
    } catch (error) {
      if (requestStarted && (error.pendingGrade || !error.status || error.status === 408 || error.status >= 500)) {
        try { setPendingGrade(await readPendingGrade(currentUser.id)); } catch { setPendingGradeError('Penyimpanan pemulihan nilai tidak tersedia.'); }
        setUncertainDrafts(previous => ({ ...previous, [draftKey]: true }));
        showToast('Hasil penyimpanan draft belum pasti. Periksa nilai server setelah memuat ulang.', 'warning');
        return false;
      }
      showToast(submitting && /Leger kelas terkunci/i.test(error.message || '') ? toolbarBlockedReason([[true, 'send-locked']]) : error.message || 'Draft gagal disimpan.', 'warning');
      return false;
    }
  };
  const handleSaveDraft = async () => {
    if (draftSaving || uncertain) return; setDraftSaving(true);
    try { await trackMutation(async () => { if (hasUnsavedGrades && await persistDraft(pendingGrades)) { refreshStudentRoster(); showToast(`Draft ${activeMapel?.name} kelas ${targetClassId} tersimpan.`, 'success'); } }); }
    finally { setDraftSaving(false); }
  };
  const handleSubmitGrades = async () => {
    if (classStatus[targetClassId]?.isLocked) { showToast(toolbarBlockedReason([[true, 'send-locked']]), 'warning'); return; }
    if (!draftReady || draftSaving || uncertain) return;
    const scores = currentLeger.filter(student => averageFor(student) !== '')
      .map(student => ({ nis: student.nis, score: averageFor(student) }))
      .filter(item => Number.isFinite(item.score) && item.score >= 0 && item.score <= 100);
    if (locked || !scores.length || currentLeger.some(student => scoreFor(student) === '') || scores.length !== currentLeger.length) {
      showToast('Lengkapi nilai 0–100. Leger yang terkunci tidak dapat diubah.', 'warning');
      return;
    }
    // Simpan STS asli sebelum leger menampung nilai rata-rata yang dikirim.
    const stsScores = Object.fromEntries(currentLeger.map(student => [student.nis, scoreFor(student)]));
    setDraftSaving(true);
    try { await trackMutation(async () => { const saved = await persistDraft({ ...pendingGrades, ...stsScores }, true); if (saved && !catalogBlockedRef.current) { await startGradeOperation(currentUser.id, 'kirim', assignmentId, saved.revisi); refreshStudentRoster(); showToast('Nilai telah dikirim ke leger wali kelas.', 'success'); } else if (saved) showToast('Draft tersimpan, tetapi pengiriman ditahan karena katalog belum pasti.', 'warning'); }); }
    catch (error) {
      if (error.pendingGrade || !error.status || error.status === 408 || error.status >= 500) {
        try { setPendingGrade(await readPendingGrade(currentUser.id)); } catch { setPendingGradeError('Penyimpanan pemulihan nilai tidak tersedia.'); }
        setUncertainDrafts(previous => ({ ...previous, [draftKey]: true }));
        showToast('Hasil pengiriman nilai belum pasti. Periksa status dan Leger setelah memuat ulang.', 'warning');
      } else showToast(error.message || 'Nilai gagal dikirim.', 'warning');
    }
    finally { setDraftSaving(false); }
  };
  const handleQuickFill = () => {
    const value = Number(quickScoreInput);
    if (quickScoreInput.trim() === '' || !Number.isFinite(value) || value < 0 || value > 100) {
      showToast('Masukkan nilai valid antara 0–100.', 'warning');
      return;
    }
    const selectedColumn = QUICK_FILL_COLUMNS.find(column => column.key === quickFillColumn);
    if (!selectedColumn) {
      showToast('Pilih kolom nilai tujuan terlebih dahulu.', 'warning');
      return;
    }

    const filledScores = Object.fromEntries(currentLeger.map(student => [
      quickFillColumn === 'sts' ? student.nis : student.nis + ':' + quickFillColumn,
      value,
    ]));
    editDraftGrades(filledScores);
    showToast(`Nilai ${selectedColumn.label} berhasil diterapkan ke semua siswa.`, 'success');
  };
  const downloadTemplate = () => {
    if (!hasAssignment) { showToast('Belum ada penugasan mengajar pada periode ini.', 'warning'); return; }
    const stsColumn = String.fromCharCode(68 + UH_COLUMNS.length);
    const averageColumn = String.fromCharCode(stsColumn.charCodeAt(0) + 1);
    const rows = [
      [`DAFTAR NILAI STS ${String(schoolSettings.semester || 'GANJIL').toUpperCase()} ${schoolSettings.namaMadrasah || ''} TAHUN PELAJARAN ${schoolSettings.tahunAjaran || ''}`],
      [`KELAS : ${targetClassId} | MAPEL : ${activeMapel?.name} | KKM : ${activeMapel?.kkm}`],
      ['NO', 'NO INDUK', 'NAMA LENGKAP', ...UH_COLUMNS.map(column => column.label), 'NILAI STS', 'RATA-RATA', 'KETERCAPAIAN'],
      ...currentLeger.map((student, index) => {
        const row = index + 4;
        const sts = `${stsColumn}${row}`;
        return [
          index + 1, student.nis, student.nama,
          ...Array(UH_COLUMNS.length + 1).fill(null),
          { formula: dknAverageFormula(sts, `D${row}:${sts}`), result: '' },
          { formula: dknStatusFormula(`${averageColumn}${row}`, activeMapel?.kkm), result: '' },
        ];
      }),
    ];
    return downloadExcelTemplate({
      rows,
      sheetName: 'DKN',
      fileName: `DKN-${targetClassId}-${selectedMapelKey}.xlsx`,
      widths: [8, 17, 40, ...UH_COLUMNS.map(() => 10), 15, 16, 20],
      headerRow: 2,
      titleRows: [0],
      fullWidthRows: [0, 1],
      textColumns: [1],
      inputColumns: UH_COLUMNS.map((_, index) => index + 3).concat(3 + UH_COLUMNS.length),
    }, showToast);
  };

  const gradeRecoveryNotice = uncertain && <div role="alert" className="module-panel border-amber-300 bg-amber-50 text-xs text-amber-900"><p>{pendingGradeError || (!pendingGradeLoaded ? 'Memeriksa proses nilai sebelumnya...' : 'Hasil penyimpanan atau pengiriman belum pasti. Proses sebelumnya mungkin masih berjalan.')}</p>{pendingGrade && <div className="mt-2 flex flex-wrap gap-2"><button type="button" className="module-control" disabled={draftSaving} onClick={() => recoverGrade('check')}>Periksa Status</button><button type="button" className="module-control" disabled={draftSaving} onClick={() => recoverGrade('retry')}>Ulangi Proses</button><button type="button" className="module-control" disabled={draftSaving} onClick={() => recoverGrade('close')}>Tutup Proses</button></div>}</div>;

  if (isSuperAdmin) return <SubmissionTable catalogReadOnly={catalogBlocked} />;

  return (
    <div className="space-y-4">
      
      {/* Header Info */}
      <div className="module-panel space-y-3">
        <ModuleHeading label="Portal Guru Mapel" title="Setor Nilai STS" description="Isi nilai siswa secara manual atau impor dari Excel DKN." />
        <RaportMetadata
          schoolSettings={schoolSettings}
          classValue={hasAssignment ? `${targetClass?.nama || targetClassId} • ${targetClass?.wali || 'Belum ada wali kelas'}` : 'Belum ada penugasan'}
        />
      </div>
      <div className="module-toolbar" aria-label="Kontrol Setor Nilai">
        <select
          aria-label="Jumlah baris per halaman"
          value={pageSize}
          onChange={event => { setPageSize(Number(event.target.value)); changePage(1); }}
          className="module-control"
        >
          {[10, 20, 50, 100].map(size => (
            <option key={size} value={size}>{size}</option>
          ))}
        </select>
        <select aria-label="Kelas" value={targetClassId?.slice(0, 1) || ''} onChange={event => {
          const level = event.target.value;
          const firstClass = eligibleClasses.find(c => c.tingkat === level);
          if (firstClass) {
            setTargetClassId(firstClass.id);
            changePage(1);
          }
        }} className="module-control">
          <option value="" disabled>Pilih kelas</option>
          {['7', '8', '9']
            .filter(level => eligibleClasses.some(c => c.tingkat === level))
            .map(level => (
              <option key={level} value={level}>{level}</option>
            ))}
        </select>
        <select aria-label="Bagian" value={targetClassId || ''} onChange={event => {
          setTargetClassId(event.target.value);
          changePage(1);
        }} className="module-control">
          <option value="" disabled>Pilih bagian</option>
          {eligibleClasses
            .filter(c => c.tingkat === targetClassId?.slice(0, 1))
            .map(c => (
              <option key={c.id} value={c.id}>{c.id.slice(1)}</option>
            ))}
        </select>
        <select aria-label="Mata Pelajaran yang Diampu" value={selectedMapelKey || ''} onChange={event => {
          setSelectedMapelKey(event.target.value);
          changePage(1);
        }}
          className="module-control min-w-0 max-w-full">
        <option value="" disabled>Pilih mata pelajaran</option>
        {eligibleSubjects.map(m => (
          <option key={m.key} value={m.key}>
            {m.code}. {m.name} (KKM: {m.kkm})
          </option>
        ))}
        </select>
        <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
          <select
            aria-label="Kolom tujuan isi nilai cepat"
            value={quickFillColumn}
            onChange={event => setQuickFillColumn(event.target.value)}
            className="module-control"
            disabled={locked || uncertain || !currentLeger.length}
          >
            <option value="">Pilih Kolom Nilai</option>
            {QUICK_FILL_COLUMNS.map(column => (
              <option key={column.key} value={column.key}>{column.label}</option>
            ))}
          </select>
          <input type="number" min="0" max="100" aria-label="Isi Nilai Cepat" value={quickScoreInput} onChange={event => setQuickScoreInput(event.target.value)}
            placeholder="Isi nilai" className="module-control w-24 text-center font-mono" disabled={locked || uncertain || !currentLeger.length} />
          <div data-toolbar-group role="group" aria-label="Aksi setor nilai">
          <ToolbarAction data-toolbar-action data-module-action data-action-variant="soft" data-action-tone="info" type="button" disabled={locked || uncertain || !currentLeger.length} blockedReason={toolbarBlockedReason([[!hasAssignment, "assignment"], [locked, catalogBlocked ? 'catalog' : rosterError ? 'data' : 'locked'], [uncertain, "pending"], [!currentLeger.length, "students"]])} onClick={() => setIsDknModalOpen(true)}
            data-tooltip="Impor Nilai DKN" aria-label="Impor Nilai DKN">
            <i aria-hidden="true" className="fa-solid fa-file-arrow-up" />
          </ToolbarAction>
          <ToolbarAction data-toolbar-action data-module-action data-action-variant="soft" data-action-tone="warning" type="button" disabled={locked || uncertain || !currentLeger.length} blockedReason={toolbarBlockedReason([[!hasAssignment, "assignment"], [locked, catalogBlocked ? 'catalog' : rosterError ? 'data' : 'locked'], [uncertain, "pending"], [!currentLeger.length, "students"]])} onClick={handleQuickFill}
            data-tooltip={`Terapkan ${QUICK_FILL_COLUMNS.find(column => column.key === quickFillColumn)?.label || 'nilai'} ke Semua Siswa`}
            aria-label={`Terapkan ${QUICK_FILL_COLUMNS.find(column => column.key === quickFillColumn)?.label || 'nilai'} ke Semua Siswa`}>
            <i aria-hidden="true" className="fa-solid fa-wand-magic-sparkles" />
          </ToolbarAction>
          <ToolbarAction data-toolbar-action data-module-action data-action-variant="soft" data-action-tone="primary" type="button"
            disabled={locked || uncertain || draftSaving || !currentLeger.length || !draftReady || !hasUnsavedGrades} blockedReason={toolbarBlockedReason([[!hasAssignment, "assignment"], [locked, catalogBlocked ? 'catalog' : rosterError ? 'data' : 'locked'], [uncertain, "pending"], [draftSaving, "busy"], [!currentLeger.length, "students"], [!draftReady, "draft"], [!hasUnsavedGrades, "unchanged"]])} onClick={handleSaveDraft}
            data-tooltip="Simpan Draft Nilai" aria-label="Simpan Draft Nilai">
            <i aria-hidden="true" className="fa-solid fa-floppy-disk" />
          </ToolbarAction>
          <ToolbarAction data-toolbar-action data-module-action data-action-variant="soft" data-action-tone="send" type="button" disabled={locked || uncertain || draftSaving || !currentLeger.length || !draftReady} blockedReason={toolbarBlockedReason([[!hasAssignment, "assignment"], [classStatus[targetClassId]?.isLocked, 'send-locked'], [locked, catalogBlocked ? 'catalog' : rosterError ? 'data' : 'locked'], [uncertain, "pending"], [draftSaving, "busy"], [!currentLeger.length, "students"], [!draftReady, "draft"]])} onClick={handleSubmitGrades}
            data-tooltip="Kirim Nilai ke Wali Kelas" aria-label="Kirim Nilai ke Wali Kelas">
            <i aria-hidden="true" className="fa-solid fa-paper-plane" />
          </ToolbarAction>
          <ToolbarAction data-toolbar-action data-module-action data-action-variant="soft" data-action-tone="success" type="button" disabled={catalogBlocked || !hasAssignment} blockedReason={toolbarBlockedReason([[!hasAssignment, "assignment"], [catalogBlocked, "catalog"]])} onClick={downloadTemplate} data-tooltip="Unduh Template DKN" aria-label="Unduh Template DKN">
            <i aria-hidden="true" className="fa-solid fa-file-arrow-down" />
          </ToolbarAction>
        </div>
        </div>
      </div>
      {gradeRecoveryNotice}
      {rosterError && <p role={rosterError ? 'alert' : undefined} className="module-panel text-xs text-slate-600">{rosterError ? `Data siswa dan nilai tidak dapat dimuat: ${rosterError}` : 'Belum ada data siswa untuk kelas ini.'}</p>}

      {/* Tabel Input Nilai Siswa */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="module-table-caption flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-pen-to-square text-brand-400"></i>
            <span>Daftar Nilai Siswa {targetClassId} - Mapel: {activeMapel?.name || '—'}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span role="status" className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-bold ${sent ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`}>
              <i aria-hidden="true" className={`fa-solid ${sent ? 'fa-circle-check' : 'fa-clock'}`} />
              {hasAssignment ? submissionStatus : 'Belum ada penugasan'}
            </span>
            <span aria-live="polite" className={hasUnsavedGrades ? 'text-amber-300' : 'text-emerald-300'}>
              {hasUnsavedGrades ? 'Perubahan belum disimpan' : Object.keys(savedGrades).length > 0 ? 'Draft tersimpan' : ''}
            </span>
            <span className="text-slate-400 font-mono">KKM Mapel: {activeMapel?.kkm ?? '—'}</span>
          </div>
        </div>

        <div ref={tableViewportRef} className="module-table max-h-[550px] custom-scrollbar">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 text-slate-700 text-[11px] font-bold sticky top-0 z-10 border-b border-slate-300">
              <tr>
                <th className="py-2 px-3 text-center w-12">No</th>
                <th className="py-2 px-3 w-28">NO INDUK</th>
                <th className="py-2 px-4 whitespace-nowrap">NAMA LENGKAP</th>
                <th className="py-2 px-2 text-center w-12">L/P</th>
                {UH_COLUMNS.map(column => (
                  <th key={column.key} className="py-2 px-1 text-center whitespace-nowrap">{column.label}</th>
                ))}
                <th className="py-2 px-1 text-center whitespace-nowrap">NILAI STS</th>
                <th className="w-px whitespace-nowrap px-1 py-2 text-center">RATA-RATA</th>
                <th className="w-px whitespace-nowrap px-2 py-2 text-center">Ketercapaian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {!pageStudents.length && <tr><td colSpan={UH_COLUMNS.length + 7} className="px-4 py-2"><EmptyDataState role={rosterError ? "alert" : "status"} message={rosterError ? `Data siswa dan nilai tidak dapat dimuat: ${rosterError}` : !hasAssignment ? "Data belum tersedia. Belum ada penugasan mengajar pada periode ini." : "Data siswa belum tersedia."} /></td></tr>}
              {pageStudents.map((student) => {
                const val = scoreFor(student);
                const average = averageFor(student);
                const isTuntas = average !== '' && average >= activeMapel?.kkm;

                return (
                  <tr key={student.nis} className="hover:bg-slate-50 transition">
                    <td className="py-2 px-3 text-center font-mono font-semibold">{student.no}</td>
                    <td className="py-2 px-3 font-mono text-slate-500">{student.nis}</td>
                    <td className="py-2 px-4 font-bold text-slate-800 whitespace-nowrap">{student.nama}</td>
                    <td className="py-2 px-2 text-center text-slate-500 font-mono">{student.lp}</td>
                    {UH_COLUMNS.map(column => (
                      <td key={column.key} className="py-2 px-1 text-center">
                        <input type="number" min="0" max="100" aria-label={column.label + ' ' + student.nama}
                          value={gradesDraft[student.nis + ':' + column.key] ?? ''}
                          disabled={locked || uncertain}
                          onChange={event => editDraftGrades({ [student.nis + ':' + column.key]: event.target.value })}
                          className="w-14 rounded-lg border border-slate-300 px-1 py-1 text-center" />
                      </td>
                    ))}
                    <td className="py-2 px-1 text-center">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        disabled={locked || uncertain}
                        value={val}
                        onChange={e => editDraftGrades({ [student.nis]: e.target.value })}
                        className={`w-16 py-1 px-1 rounded-lg border text-center font-mono font-bold text-xs focus:ring-2 focus:ring-brand-500 outline-none transition ${
                          average !== '' && !isTuntas ? 'border-rose-400 bg-rose-50 text-rose-700' : 'border-slate-300 bg-white text-slate-800'
                        }`}
                      />
                    </td>
                    <td className="px-1 py-2 text-center font-mono">{average === '' ? '–' : average}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-center font-semibold">
                      {average !== '' ? (
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isTuntas ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                        }`}>
                          {isTuntas ? 'Tercapai' : 'Perlu Bimbingan'}
                        </span>
                      ) : '-'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <ModulePagination
          totalItems={currentLeger.length}
          pageSize={pageSize}
          onPageSizeChange={size => {
            setPageSize(size);
            changePage(1);
          }}
          currentPage={safePage}
          onPageChange={changePage}
          itemLabel="siswa"
        />

      </div>

      {/* Modal Import DKN Excel */}
      <ImportDknModal
        key={draftKey}
        fixedTarget
        onImport={items => {
          if (locked || uncertain || !draftReady) { showToast('Draft belum siap, hasil belum pasti, atau Leger terkunci.', 'warning'); return false; }
          const invalidRow = validateDknStudentIdentities(items, currentLeger);
          if (invalidRow !== null) { showToast(`Periksa NIS pada baris ${invalidRow}: siswa tidak ditemukan atau tercatat lebih dari sekali.`, 'warning'); return false; }
          const imported = Object.fromEntries(items.flatMap(item => [
            [item.nis, item.sts ?? item.score],
            ...Object.entries(item.uhScores || {}).map(([key, value]) => [`${item.nis}:${key}`, value]),
          ]));
          editDraftGrades(imported);
          return true;
        }}
        isOpen={isDknModalOpen && hasAssignment}
        onClose={() => setIsDknModalOpen(false)}
        targetClass={targetClassId}
        targetMapel={selectedMapelKey}
      />

    </div>
  );
}
