'use client';

import ToolbarAction from "@/components/common/ToolbarAction";
import { toolbarBlockedReason } from "@/lib/toolbarActionGuard.mjs";

import ModuleSearch from '@/components/common/ModuleSearch';
import ModuleHeading from '@/components/common/ModuleHeading';
import ScrollableTableCard from '@/components/common/ScrollableTableCard';
import React, { useState } from 'react';
import Link from 'next/link';
import { useApp } from '@/context/AppContext';
import ImportDknModal from '@/components/import/ImportDknModal';
import LedgerWriteRecovery from '@/components/grades/LedgerWriteRecovery';
import { downloadLegerExcel } from '@/lib/legerExcel';
import { recordBrowserActivity } from '@/lib/authApi';
import { hitungStatistikSiswa, predikatPengembanganDiri, subjectGrade } from '@/lib/masterData';


function LegerGradeInput({ score, label, disabled, onCommit, className }) {
  const [draft, setDraft] = useState(null);

  return (
    <input
      type="number"
      min="0"
      max="100"
      step="any"
      disabled={disabled}
      aria-label={label}
      value={draft ?? score}
      onChange={event => setDraft(event.target.value)}
      onBlur={event => {
        const value = event.currentTarget.value;
        if (!disabled && value !== String(score)) onCommit(value);
        setDraft(null);
      }}
      onKeyDown={event => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
      placeholder="-"
      className={className}
    />
  );
}

export default function LegerPage() {
  const { 
    currentUser,
    isSuperAdmin,
    isWaliKelas,
    isGuruMapelOnly,
    schoolSettings, 
    selectedClassId, 
    setSelectedClassId,
    activeClassInfo, 
    allClasses,
    allMapel, 
    subjectCatalogReady,
    subjectCatalogSaving,
    subjectCatalogUncertain,
    subjectCatalogError,
    currentLeger: storedCurrentLeger,
    rosterError: generalRosterError,
    rosterClassErrors,
    updateStudentGrade, 
    updateStudentMeta,
    flushGradeChanges,
    classStatus, 
    waliPresence,
    waliPresenceError,
    waliPresenceLoaded,
    toggleLockClass,
    openRaportModal, 
    showToast 
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [levelFilter, setLevelFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [activeTab, setActiveTab] = useState('nilai');
  const [isDknModalOpen, setIsDknModalOpen] = useState(false);

  // PROTEKSI ROLE: Jika Guru Mapel murni, tolak akses dan tampilkan peringatan
  if (isGuruMapelOnly) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-2xs text-center max-w-xl mx-auto space-y-4 my-8">
        <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto text-2xl shadow-xs">
          <i className="fa-solid fa-lock"></i>
        </div>
        <div>
          <h2 className="text-lg font-black text-slate-800">Akses Khusus Wali Kelas & Admin</h2>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            Akun Anda terdaftar sebagai <strong>{currentUser.nama} ({currentUser.badge})</strong>. Anda tidak memiliki penugasan sebagai Wali Kelas sehingga tidak dapat mengelola Leger Raport kelas ini.
          </p>
        </div>
        <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-800 text-left space-y-1">
          <p className="font-bold flex items-center gap-1.5">
            <i className="fa-solid fa-circle-info text-amber-600"></i> Menu yang Tersedia untuk Guru Mapel:
          </p>
          <p className="text-[11px]">
            Silakan gunakan menu <strong>Setor & Import Nilai DKN</strong> untuk menginput atau mengunggah nilai mata pelajaran yang Anda ampu.
          </p>
        </div>
        <div className="pt-2">
          <Link
            href="/setor-nilai"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand-600 hover:bg-brand-500 text-white rounded-xl text-xs font-bold transition shadow-xs"
          >
            <i className="fa-solid fa-file-arrow-up"></i>
            <span>Buka Menu Setor & Import Nilai Mapel →</span>
          </Link>
        </div>
      </div>
    );
  }

  // Jika Wali Kelas, pastikan kelas yang dikelola adalah kelasnya sendiri
  const effectiveClassId = isWaliKelas ? currentUser.kelasWali : selectedClassId;
  const hasClassScope = Boolean(effectiveClassId && allClasses.some(item => item.id === effectiveClassId));
  const currentLeger = !hasClassScope || (isWaliKelas && selectedClassId !== effectiveClassId) ? [] : storedCurrentLeger;
  const rosterError = generalRosterError || rosterClassErrors[effectiveClassId];
  const catalogBlocked = Boolean(!subjectCatalogReady || subjectCatalogSaving || subjectCatalogUncertain || subjectCatalogError);
  const actuallyLocked = Boolean(rosterError || classStatus[effectiveClassId]?.isLocked);
  const waliIsActive = isSuperAdmin && waliPresence.includes(effectiveClassId);
  const presenceBlocked = isSuperAdmin && (!waliPresenceLoaded || waliIsActive || Boolean(waliPresenceError));
  const isLocked = !hasClassScope || actuallyLocked || catalogBlocked || presenceBlocked;

  // Filter siswa
  const filteredStudents = currentLeger.filter(student => {
    const matchSearch = student.nama.toLowerCase().includes(searchQuery.toLowerCase()) || 
                        student.nis.includes(searchQuery);
    if (!matchSearch) return false;

    const grades = student.grades || {};
    const { isComplete } = hitungStatistikSiswa(grades, allMapel);

    if (filterStatus === 'complete') return isComplete;
    if (filterStatus === 'incomplete') return !isComplete;
    if (filterStatus === 'belowKKM') {
      return allMapel.some(m => {
        const val = subjectGrade(grades, m.key);
        return val !== '' && val !== null && val !== undefined && Number(val) < m.kkm;
      });
    }

    return true;
  });

  const completeCount = currentLeger.filter(student => hitungStatistikSiswa(student.grades, allMapel).isComplete).length;

  const handleSaveLeger = async () => {
    if (!hasClassScope || catalogBlocked || presenceBlocked) return;
    if (await flushGradeChanges(effectiveClassId)) showToast(`Data Leger Kelas ${effectiveClassId} berhasil disimpan ke sistem!`, 'success');
  };

  const handleExportExcel = async () => {
    if (!hasClassScope || catalogBlocked) return;
    const downloaded = await downloadLegerExcel({ groups:[{ classId:effectiveClassId, students:currentLeger }], subjects:allMapel, schoolSettings }, showToast);
    if (downloaded && isSuperAdmin) recordBrowserActivity('unduh_leger').catch(() => showToast('Unduhan diproses, tetapi aktivitas Admin gagal dicatat.', 'warning'));
  };

  return (
    <div className="space-y-4">
      <LedgerWriteRecovery classCode={effectiveClassId} retryBlocked={isLocked} />
      {isSuperAdmin && !waliPresenceLoaded && <p role="status" className="module-panel text-xs text-slate-600">Memeriksa status aktif Wali. Leger sementara hanya dapat dibaca.</p>}
      {isSuperAdmin && waliPresenceError && <p role="alert" className="module-panel border-rose-300 bg-rose-50 text-xs text-rose-800">Status aktif Wali tidak dapat diperiksa. Untuk mencegah perubahan bersamaan, Leger sementara hanya dapat dibaca. Perubahan tersedia kembali setelah status berhasil diperiksa dan Wali tidak aktif.</p>}
      {waliIsActive && <div role="status" className="module-panel border-amber-300 bg-amber-50 text-xs text-amber-900"><p><strong>Wali Kelas {effectiveClassId} sedang aktif.</strong> Untuk mencegah perubahan bersamaan, Admin sementara hanya dapat membaca Leger kelas ini. Edit, impor, simpan, serta buka/tutup kunci tersedia kembali setelah Wali keluar dan status aktif diperbarui.</p></div>}
      
      {/* Header Info Sheet Leger */}
      <div className="module-panel space-y-3">
        <ModuleHeading
          label={isWaliKelas ? `Kelas Anda: ${effectiveClassId || '—'}` : 'Dokumen Resmi'}
          title={`Leger Kumpulan Nilai STS - Kelas ${effectiveClassId || '—'}`}
          description={<>Wali Kelas: <strong>{activeClassInfo?.wali}</strong> · {isWaliKelas ? 'Kelas yang Anda ampu' : 'Akses Administrator'}</>}
        />

        {/* Metadata Header Kelas */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200/80 p-3 rounded-xl text-xs">
          <div>
            <span className="text-slate-400 block text-[10px]">Kelas & Wali Kelas:</span>
            <span className="font-bold text-slate-800">
              {effectiveClassId ? `${effectiveClassId} • ${activeClassInfo?.wali || 'Belum ada wali kelas'}` : 'Belum ada penugasan'}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">Tahun Pelajaran:</span>
            <span className="font-bold text-slate-800">{schoolSettings.tahunAjaran}</span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">Ujian / Semester:</span>
            <span className="font-bold text-brand-700">{schoolSettings.ujian} {schoolSettings.semester}</span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">Tgl Pembagian Raport:</span>
            <span className="font-bold text-slate-800">{schoolSettings.tglRaport}</span>
          </div>
        </div>
      </div>

      {/* Toolbar Filter & Quick Action */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          {(isSuperAdmin || isWaliKelas) && <>
            <select aria-label="Kelas" disabled={isWaliKelas} value={isWaliKelas ? effectiveClassId?.slice(0, 1) || '' : levelFilter} onChange={event => {
              const level = event.target.value;
              setLevelFilter(level);
              setSectionFilter('');
              const firstClass = allClasses.find(item => item.tingkat === level);
              if (firstClass) setSelectedClassId(firstClass.id);
            }} className="module-control">
              <option value="">Kelas</option>
              {['7', '8', '9'].map(level => <option key={level} value={level}>{level}</option>)}
            </select>
            <select aria-label="Bagian" disabled={isWaliKelas} value={isWaliKelas ? effectiveClassId || '' : sectionFilter} onChange={event => {
              const classId = event.target.value;
              setSectionFilter(classId);
              if (classId) {
                setLevelFilter(classId.slice(0, 1));
                setSelectedClassId(classId);
              }
            }} className="module-control">
              <option value="">Bagian</option>
              {allClasses.filter(item => item.tingkat === (levelFilter || selectedClassId.slice(0, 1))).map(item => (
                <option key={item.id} value={item.id}>{item.id.slice(1)}</option>
              ))}
            </select>
          </>}
          <ModuleSearch className="order-4" aria-label="Cari siswa" placeholder="Cari nama atau NIS siswa"
            value={searchQuery} onChange={event => setSearchQuery(event.target.value)} />

          <select
            aria-label="Filter kelengkapan nilai"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="module-control"
          >
            <option value="all">Status Nilai</option>
            <option value="complete">Nilai Lengkap ({completeCount})</option>
            <option value="incomplete">Belum Lengkap ({currentLeger.length - completeCount})</option>
            <option value="belowKKM">Nilai &lt; 70 (Remidi)</option>
          </select>

        </div>

        <div data-toolbar-group aria-label="Aksi leger" className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2 md:shrink-0 md:border-l md:border-t-0 md:pl-3 md:pt-0">
          {(!isWaliKelas) && (<ToolbarAction data-toolbar-action data-module-action data-action-variant="soft" data-action-tone="info" type="button" disabled={!hasClassScope || catalogBlocked || presenceBlocked} blockedReason={toolbarBlockedReason([[!hasClassScope, "assignment"], [catalogBlocked, "catalog"], [presenceBlocked, waliIsActive ? 'wali-active' : 'wali-status']])} onClick={() => setIsDknModalOpen(true)} data-tooltip="Impor DKN Excel" aria-label="Impor DKN Excel">
              <i aria-hidden="true" className="fa-solid fa-file-arrow-up" />
            </ToolbarAction>)}
          <ToolbarAction data-toolbar-action data-module-action data-action-variant="soft" data-action-tone="primary" type="button" disabled={!hasClassScope || catalogBlocked || presenceBlocked} blockedReason={toolbarBlockedReason([[!hasClassScope, "assignment"], [catalogBlocked, "catalog"], [presenceBlocked, waliIsActive ? 'wali-active' : 'wali-status']])} onClick={handleSaveLeger} data-tooltip="Simpan leger" aria-label="Simpan leger">
            <i aria-hidden="true" className="fa-solid fa-floppy-disk" />
          </ToolbarAction>
          <ToolbarAction data-toolbar-action data-module-action data-action-variant="soft" data-action-tone={actuallyLocked ? 'danger' : 'neutral'} type="button" disabled={!hasClassScope || catalogBlocked || presenceBlocked} blockedReason={toolbarBlockedReason([[!hasClassScope, "assignment"], [catalogBlocked, "catalog"], [presenceBlocked, waliIsActive ? 'wali-active' : 'wali-status']])} onClick={() => toggleLockClass(effectiveClassId)}
            data-tooltip={actuallyLocked ? 'Buka kunci leger' : 'Kunci leger'} aria-label={actuallyLocked ? 'Buka kunci leger' : 'Kunci leger'}>
            <i aria-hidden="true" className={`fa-solid ${actuallyLocked ? 'fa-lock' : 'fa-lock-open'}`} />
          </ToolbarAction>
          <ToolbarAction data-toolbar-action data-module-action data-action-variant="soft" data-action-tone="success" type="button" disabled={!hasClassScope || catalogBlocked} blockedReason={toolbarBlockedReason([[!hasClassScope, "assignment"], [catalogBlocked, "catalog"]])} onClick={handleExportExcel} data-tooltip="Ekspor leger Excel" aria-label="Ekspor leger Excel">
            <i aria-hidden="true" className="fa-solid fa-file-arrow-down" />
          </ToolbarAction>
          <Link data-toolbar-action data-module-action data-action-variant="soft" data-action-tone="print" href="/cetak-raport" data-tooltip={`Cetak raport PDF (${completeCount}/${currentLeger.length} lengkap)`} aria-label="Cetak raport PDF">
            <i aria-hidden="true" className="fa-solid fa-print" />
          </Link>
        </div>
      </div>

      {/* Interactive Leger Spreadsheet Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="p-3 bg-slate-900 text-white flex items-center justify-between text-xs font-semibold">
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-table text-brand-400"></i>
            <span>Tabel Leger Interaktif ({filteredStudents.length} siswa ditampilkan)</span>
            {isLocked && (
              <span className="bg-rose-500/30 text-rose-300 border border-rose-500/40 text-[10px] px-2 py-0.5 rounded-full font-bold">
                {!hasClassScope ? 'Belum ada penugasan (Hanya Baca)' : actuallyLocked ? 'Terkunci (Hanya Baca)' : catalogBlocked ? 'Katalog belum pasti (Hanya Baca)' : waliIsActive ? 'Wali aktif (Hanya Baca)' : 'Status Wali belum tersedia (Hanya Baca)'}
              </span>
            )}
          </div>
          <span className="text-slate-400 text-[11px] font-mono">
            *Ketuk kolom nilai untuk mengedit. Total & ranking terhitung otomatis.
          </span>
        </div>

        <div className="border-b border-slate-200 bg-white px-3 py-2">
          <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('nilai')}
              className={`px-3 py-1 rounded-lg font-bold transition cursor-pointer ${
                activeTab === 'nilai' ? 'bg-white text-brand-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            data-tooltip="Nilai Mata Pelajaran"
            aria-label="Nilai Mata Pelajaran"
            >
              <i aria-hidden="true" className="fa-solid fa-graduation-cap mr-1"></i> Nilai {allMapel.length} Mapel
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pendukung')}
              className={`px-3 py-1 rounded-lg font-bold transition cursor-pointer ${
                activeTab === 'pendukung' ? 'bg-white text-brand-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            data-tooltip="Ekskul, Akhlak & Absensi"
            aria-label="Ekskul, Akhlak & Absensi"
            >
              <i aria-hidden="true" className="fa-solid fa-heart mr-1"></i> Ekskul, Akhlak & Absensi
            </button>
          </div>
        </div>
        <div className="p-2 sm:p-3">
          <ScrollableTableCard label="tabel Leger" viewportClassName="max-h-[620px]">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-100 text-slate-700 text-[11px] font-bold sticky top-0 z-20 shadow-xs">
              <tr className="border-b border-slate-300">
                <th rowSpan={2} scope="col" className="py-2 px-2 text-center align-middle border-r border-slate-200 w-10 sticky left-0 bg-slate-100 z-30">No</th>
                <th rowSpan={2} scope="col" className="py-2 px-2 align-middle border-r border-slate-200 w-20 sticky left-10 bg-slate-100 z-30">NIS</th>
                <th rowSpan={2} scope="col" className="py-2 px-3 align-middle border-r border-slate-200 min-w-[200px] sticky left-30 bg-slate-100 z-30">Nama Siswa</th>
                <th rowSpan={2} scope="col" className="py-2 px-1 text-center align-middle border-r border-slate-200 w-8">L/P</th>
                <th rowSpan={2} scope="col" className="py-2 px-2 text-center align-middle border-r border-slate-200 w-16 bg-brand-50/60 text-brand-900">Kelas</th>

                {activeTab === 'nilai' ? (
                  <>
                    {allMapel.length > 0 && <th colSpan={allMapel.length} className="py-1 px-2 text-center border-r border-slate-200 bg-brand-50 text-brand-900">
                      Nilai Setiap Mata Pelajaran (Skala 0 - 100)
                    </th>}
                    <th rowSpan={2} scope="col" className="py-2 px-2 text-center align-middle border-r border-slate-200 bg-indigo-50 text-indigo-900 w-16">Jumlah</th>
                    <th rowSpan={2} scope="col" className="py-2 px-2 text-center align-middle border-r border-slate-200 bg-indigo-50 text-indigo-900 w-16">Rata-rata</th>
                    <th rowSpan={2} scope="col" className="py-2 px-2 text-center align-middle border-r border-slate-200 bg-amber-50 text-amber-900 w-14">Rank</th>
                  </>
                ) : (
                  <>
                    <th colSpan="2" className="py-1 px-2 text-center border-r border-slate-200 bg-purple-50 text-purple-900">Kegiatan Peng. Diri</th>
                    <th colSpan="3" className="py-1 px-2 text-center border-r border-slate-200 bg-sky-50 text-sky-900">Akhlak & Kepribadian</th>
                    <th colSpan="3" className="py-1 px-2 text-center border-r border-slate-200 bg-rose-50 text-rose-900">Absensi (Hari)</th>
                    <th className="py-1 px-2 text-center border-r border-slate-200 bg-slate-200 min-w-[180px]">Catatan Wali Kelas</th>
                  </>
                )}

                <th rowSpan={2} scope="col" className="py-2 px-2 text-center align-middle w-24 sticky right-0 bg-slate-100 z-30">Aksi</th>
              </tr>

              <tr className="border-b border-slate-300 text-[10px] bg-slate-200/80">
                {activeTab === 'nilai' ? (
                  allMapel.map(m => (
                    <th key={m.key} scope="col" className="py-1 px-1 text-center border-r border-slate-300 min-w-[48px] max-w-[60px]" data-tooltip={m.name}>
                      <div className="flex items-center justify-center">
                        <span className="shrink-0 whitespace-nowrap font-extrabold [writing-mode:vertical-rl] rotate-180">
                          {m.short}
                        </span>
                      </div>
                    </th>
                  ))
                ) : (
                  <>
                    <th className="min-w-[120px] py-1 px-2 text-center border-r border-slate-300">Jenis</th>
                    <th className="py-1 px-2 text-center border-r border-slate-300">Nilai</th>
                    <th className="py-1 px-2 text-center border-r border-slate-300">Kelakuan</th>
                    <th className="py-1 px-2 text-center border-r border-slate-300">Kerajinan</th>
                    <th className="py-1 px-2 text-center border-r border-slate-300">Kerapian</th>
                    <th className="py-1 px-1 text-center border-r border-slate-300 w-10">Sakit</th>
                    <th className="py-1 px-1 text-center border-r border-slate-300 w-10">Izin</th>
                    <th className="py-1 px-1 text-center border-r border-slate-300 w-10">Alpa</th>
                    <th className="py-1 px-2 border-r border-slate-300">Memo untuk Orang Tua</th>
                  </>
                )}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200 font-sans">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={activeTab === 'nilai' ? allMapel.length + 9 : 15}
                    className="py-8 px-4 align-middle text-slate-400"
                  >
                    <div className="flex items-center justify-center gap-2.5 text-center">
                      <i aria-hidden="true" className="fa-solid fa-inbox text-xl leading-none" />
                      <span role={rosterError ? 'alert' : undefined}>{rosterError ? `Data siswa dan nilai tidak dapat dimuat: ${rosterError}` : !hasClassScope ? 'Data belum tersedia. Belum ada penugasan wali kelas pada periode ini.' : !currentLeger.length ? 'Data siswa belum tersedia.' : 'Tidak ada siswa yang cocok dengan filter atau pencarian.'}</span>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student) => {
                  const grades = student.grades || {};
                  const isTop3 = student.ranking != null && student.ranking <= 3;

                  return (
                    <tr
                      key={student.nis}
                      className="bg-white even:bg-slate-100 hover:bg-brand-50 transition-colors text-slate-700"
                    >
                      <td className="py-1.5 px-2 text-center border-r border-slate-200 font-mono font-semibold sticky left-0 bg-inherit z-10">
                        {student.no}
                      </td>
                      <td className="py-1.5 px-2 border-r border-slate-200 font-mono text-slate-500 sticky left-10 bg-inherit z-10 text-[11px]">
                        {student.nis}
                      </td>
                      <td className="py-1.5 px-3 border-r border-slate-200 font-bold text-slate-800 sticky left-30 bg-inherit z-10 truncate max-w-[220px]">
                        <div className="flex items-center gap-1.5">
                          {isTop3 && (
                            <i className={`fa-solid fa-trophy text-xs ${
                              student.ranking === 1 ? 'text-amber-500' : student.ranking === 2 ? 'text-slate-400' : 'text-amber-700'
                            }`}></i>
                          )}
                          <span>{student.nama}</span>
                        </div>
                      </td>
                      <td className="py-1.5 px-1 text-center border-r border-slate-200 text-slate-500 font-mono text-[11px]">
                        {student.lp}
                      </td>
                      <td className="py-1.5 px-2 text-center border-r border-slate-200 font-bold text-brand-700 bg-brand-50/40 text-[11px]">
                        {student.kelas || effectiveClassId}
                      </td>

                      {activeTab === 'nilai' ? (
                        <>
                          {allMapel.map((m) => {
                            const val = subjectGrade(grades, m.key);
                            const isEmpty = val === '';
                            const isBelowKKM = !isEmpty && val < m.kkm;

                            return (
                              <td
                                key={m.key}
                                className={`p-0 border-r border-slate-200 text-center ${
                                  isBelowKKM ? 'bg-rose-50' : isEmpty ? 'bg-amber-50/30' : ''
                                }`}
                              >
                                <LegerGradeInput
                                  disabled={isLocked}
                                  score={val}
                                  label={`${m.name} - ${student.nama}`}
                                  onCommit={value => updateStudentGrade(student.nis, m.key, value)}
                                  className={`w-full py-1.5 text-center font-mono text-xs bg-transparent focus:bg-white focus:ring-2 focus:ring-brand-500 outline-none transition ${
                                    isBelowKKM 
                                      ? 'text-rose-700 font-extrabold' 
                                      : isEmpty 
                                      ? 'text-slate-300 font-medium' 
                                      : 'text-slate-800 font-semibold'
                                  } ${isLocked ? 'cursor-not-allowed' : 'cursor-text'}`}
                                />
                              </td>
                            );
                          })}

                          <td className="py-1.5 px-2 text-center border-r border-slate-200 font-mono font-bold text-slate-900 bg-indigo-50/30">
                            {student.countFilled > 0 ? student.totalNilai : '–'}
                          </td>
                          <td className="py-1.5 px-2 text-center border-r border-slate-200 font-mono font-bold text-brand-700 bg-indigo-50/30">
                            {student.countFilled > 0 ? student.rataRata : '–'}
                          </td>
                          <td className="py-1.5 px-2 text-center border-r border-slate-200 font-mono font-black text-amber-900 bg-amber-50/40">
                            <span className={`inline-block px-1.5 py-0.5 rounded-md text-xs ${
                              student.ranking === 1 ? 'bg-amber-500 text-white shadow-2xs' :
                              student.ranking === 2 ? 'bg-slate-400 text-white' :
                              student.ranking === 3 ? 'bg-amber-700 text-white' : ''
                            }`}>
                              {student.ranking ?? '–'}
                            </span>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="py-1.5 px-2 border-r border-slate-200">
                            <input
                              type="text"
                              disabled={isLocked}
                              value={student.pengembanganDiri?.jenis || ''}
                              data-tooltip={student.pengembanganDiri?.jenis || undefined}
                              onChange={(e) => updateStudentMeta(student.nis, 'pengembanganDiri', 'jenis', e.target.value)}
                              className="w-full text-xs outline-none bg-transparent"
                              placeholder="Pramuka/Banjari..."
                            />
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-200">
                            <input
                              type="text"
                              disabled={isLocked}
                              aria-label={`Predikat pengembangan diri ${student.nama}`}
                              value={predikatPengembanganDiri(student.pengembanganDiri?.nilai)}
                              onChange={e => updateStudentMeta(student.nis, 'pengembanganDiri', 'nilai', predikatPengembanganDiri(e.target.value))}
                              className="w-full text-xs outline-none bg-transparent text-center font-bold"
                              placeholder="A"
                            />
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-200 text-center">
                            <select
                              disabled={isLocked}
                              value={student.akhlak?.kelakuan?.ket || ''}
                              onChange={(e) => updateStudentMeta(student.nis, 'akhlak', 'kelakuan', { nilai: e.target.value ? 85 : '', ket: e.target.value })}
                              className="text-xs bg-transparent outline-none cursor-pointer"
                            >
                              <option value="">Belum diisi</option>
                              <option>Sangat Baik</option>
                              <option>Baik</option>
                              <option>Cukup</option>
                              <option>Kurang</option>
                            </select>
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-200 text-center">
                            <select
                              disabled={isLocked}
                              value={student.akhlak?.kerajinan?.ket || ''}
                              onChange={(e) => updateStudentMeta(student.nis, 'akhlak', 'kerajinan', { nilai: e.target.value ? 85 : '', ket: e.target.value })}
                              className="text-xs bg-transparent outline-none cursor-pointer"
                            >
                              <option value="">Belum diisi</option>
                              <option>Sangat Baik</option>
                              <option>Baik</option>
                              <option>Cukup</option>
                              <option>Kurang</option>
                            </select>
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-200 text-center">
                            <select
                              disabled={isLocked}
                              value={student.akhlak?.kerapian?.ket || ''}
                              onChange={(e) => updateStudentMeta(student.nis, 'akhlak', 'kerapian', { nilai: e.target.value ? 85 : '', ket: e.target.value })}
                              className="text-xs bg-transparent outline-none cursor-pointer"
                            >
                              <option value="">Belum diisi</option>
                              <option>Sangat Baik</option>
                              <option>Baik</option>
                              <option>Cukup</option>
                              <option>Kurang</option>
                            </select>
                          </td>
                          <td className="py-1.5 px-1 border-r border-slate-200 text-center">
                            <input
                              type="number"
                              min="0"
                              disabled={isLocked}
                              value={student.absensi?.sakit ?? ''}
                              onChange={(e) => updateStudentMeta(student.nis, 'absensi', 'sakit', e.target.value === '' ? null : Number(e.target.value))}
                              className="w-10 text-center font-mono text-xs outline-none bg-transparent"
                            />
                          </td>
                          <td className="py-1.5 px-1 border-r border-slate-200 text-center">
                            <input
                              type="number"
                              min="0"
                              disabled={isLocked}
                              value={student.absensi?.izin ?? ''}
                              onChange={(e) => updateStudentMeta(student.nis, 'absensi', 'izin', e.target.value === '' ? null : Number(e.target.value))}
                              className="w-10 text-center font-mono text-xs outline-none bg-transparent"
                            />
                          </td>
                          <td className="py-1.5 px-1 border-r border-slate-200 text-center">
                            <input
                              type="number"
                              min="0"
                              disabled={isLocked}
                              value={student.absensi?.alpa ?? ''}
                              onChange={(e) => updateStudentMeta(student.nis, 'absensi', 'alpa', e.target.value === '' ? null : Number(e.target.value))}
                              className="w-10 text-center font-mono text-xs outline-none bg-transparent"
                            />
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-200">
                            <input
                              type="text"
                              disabled={isLocked}
                              value={student.catatanWali || ''}
                              onChange={(e) => updateStudentMeta(student.nis, 'catatanWali', null, e.target.value)}
                              className="w-full text-xs outline-none bg-transparent"
                              placeholder="Tulis catatan wali kelas..."
                            />
                          </td>
                        </>
                      )}

                      <td className="py-1.5 px-2 text-center sticky right-0 bg-inherit z-10">
                        <button
                          type="button"
                          onClick={() => openRaportModal(student)}
                          className="p-1.5 px-2.5 rounded-lg bg-brand-50 hover:bg-brand-600 text-brand-700 hover:text-white text-xs font-semibold transition cursor-pointer shadow-2xs flex items-center justify-center gap-1 mx-auto"
                          data-tooltip="Pratinjau dan Cetak Raport"
                          aria-label="Pratinjau dan Cetak Raport"
                        >
                          <i aria-hidden="true" className="fa-solid fa-print"></i>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          </ScrollableTableCard>
        </div>
      </div>

      {/* Petunjuk Wali Kelas */}
      <div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800 flex items-center gap-2">
              <i className="fa-solid fa-circle-question text-brand-600"></i>
              Petunjuk Wali Kelas ({effectiveClassId})
            </h3>
            <span className="text-[10px] bg-brand-50 text-brand-700 font-bold px-2 py-0.5 rounded-full">
              Wali: {activeClassInfo?.wali}
            </span>
          </div>

          <div className="space-y-2 text-xs text-slate-600 leading-relaxed">
            <div className="p-3 bg-indigo-50/60 rounded-xl border border-indigo-100 space-y-1">
              <p className="font-bold text-indigo-900 text-xs flex items-center gap-1.5">
                <i className="fa-solid fa-check-double text-indigo-600"></i>
                Status Pengisian Nilai Kelas {effectiveClassId}:
              </p>
              <p className="text-[11px] text-indigo-800">
                Saat ini terdapat <strong>{completeCount}</strong> dari <strong>{currentLeger.length}</strong> siswa yang nilainya sudah terisi penuh {allMapel.length} mapel.
              </p>
            </div>

            <ul className="space-y-1.5 text-[11px] list-disc list-inside text-slate-600">
              <li>Nilai yang disetorkan guru mapel via form atau file DKN otomatis masuk ke Leger kelas Anda.</li>
              <li>Wali kelas dapat memperbaiki nilai langsung pada cell tabel di atas.</li>
              <li>Jika semua nilai sudah terverifikasi dan lengkap, klik tombol <strong>"Kunci Nilai Fix"</strong>.</li>
              <li>Klik <strong>"Cetak Raport PDF"</strong> untuk mengunduh raport kelas Anda.</li>
            </ul>

            <div className="pt-2">
              <Link
                href="/cetak-raport"
                className="w-full py-2.5 px-4 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-xs"
              >
                <i className="fa-solid fa-file-pdf"></i>
                <span>Cetak Raport Kelas {effectiveClassId} →</span>
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Modal Import DKN Excel */}
      <ImportDknModal
        key={`${effectiveClassId || ''}:${isDknModalOpen}`}
        isOpen={isDknModalOpen && !presenceBlocked}
        onClose={() => setIsDknModalOpen(false)}
        targetClass={effectiveClassId}
        targetMapel="tik"
      />

    </div>
  );
}
