'use client';

import EmptyDataState from '@/components/common/EmptyDataState';
import React from 'react';
import Link from 'next/link';
import { useApp } from '@/context/AppContext';
import SummaryCard from '@/components/common/SummaryCard';
import RankingCard, { RankingList } from '@/components/grades/RankingCard';
import SubjectRankingCard from '@/components/grades/SubjectRankingCard';
import { activeTeacherAssignments, gradeSummary, teachingAssignments, topClassStudents } from '@/lib/teaching';
import { hitungStatistikSiswa } from '@/lib/masterData';
import { dashboardClassStatistics, dashboardTaughtTotals } from '@/lib/dashboardStatistics';
import DataLoadAlert from '@/components/common/DataLoadAlert';

export default function DashboardPage() {
  const { 
    currentUser,
    isSuperAdmin,
    isWaliKelas,
    isGuruMapelOnly,
    schoolSettings, 
    selectedClassId, 
    activeClassInfo, 
    allClasses, 
    currentLeger: storedCurrentLeger,
    allMapel,
    legerByClass,
    rosterError,
    rosterClassErrors,
    refreshStudentRoster,
    academicYearsLoaded,
    academicYearsError,
    masterClassesLoaded,
    masterClassError,
    subjectCatalogReady,
    subjectCatalogError,
    subjectCatalogSaving,
    subjectCatalogUncertain,
    archivePeriodId,
    teachersList,
    teachersLoaded,
    teachersError,
    submissionRecords,
    submissionStatusError: submissionNoticeError,
    submissionStatusLoading: submissionNoticeLoading,
    classStatus,
    openRaportModal
  } = useApp();

  const currentLeger = isWaliKelas && (!currentUser?.kelasWali || selectedClassId !== currentUser.kelasWali) ? [] : storedCurrentLeger;
  // Hitung metrik ringkasan kelas aktif
  const totalSiswa = currentLeger.length;
  const siswaLengkap = currentLeger.filter(student => hitungStatistikSiswa(student.grades, allMapel).isComplete).length;

  const persenLengkap = totalSiswa > 0 ? Math.round((siswaLengkap / totalSiswa) * 100) : 0;

  // Rata-rata keseluruhan kelas
  const { average: classAvg, highest: maxScore, lowest: minScore } = dashboardClassStatistics(currentLeger, allMapel);

  const topStudents = topClassStudents(currentLeger);

  const isClassLocked = classStatus[selectedClassId]?.isLocked;
  const deadline = new Date(schoolSettings.deadlineSetor);
  const deadlineLabel = schoolSettings.deadlineSetor && !Number.isNaN(deadline.getTime())
    ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(deadline)
    : 'Belum ditetapkan';
  const assignments = teachingAssignments(currentUser, allMapel).filter(item => allClasses.some(cls => cls.id === item.classId));
  const availableAssignments = assignments.filter(item => !rosterClassErrors[item.classId]);
  const taughtSubjectNames = allMapel
    .filter(subject => assignments.some(item => item.subjectKey === subject.key))
    .map(subject => subject.name)
    .join(', ');
  const roster = allClasses.flatMap(item => legerByClass[item.id] || []);
  const assignedTeachers = teachersList.filter(teacher => !teacher.isAdmin)
    .map(teacher => ({ ...teacher, assignments: activeTeacherAssignments(teacher, allMapel).filter(item => allClasses.some(cls => cls.id === item.classId)) }))
    .filter(teacher => teacher.assignments.length);
  const sentTeachers = assignedTeachers.filter(teacher => teacher.assignments.every(item =>
    submissionRecords[[teacher.username, item.classId, item.subjectKey].join(':')]?.sent
  )).length;
  const classGenderCount = gender => allClasses.filter(item => {
    const students = legerByClass[item.id] || [];
    return students.length > 0 && students.every(student => student.lp === gender);
  }).length;
  const masterUnavailable = Boolean(academicYearsError || masterClassError || teachersError || subjectCatalogSaving || subjectCatalogUncertain) || !academicYearsLoaded || !masterClassesLoaded || !teachersLoaded || !subjectCatalogReady;
  const periodUnavailable = !archivePeriodId;
  const noWaliClass = isWaliKelas && !currentUser?.kelasWali;
  const dashboardBaseUnavailable = Boolean(rosterError) || masterUnavailable || periodUnavailable;
  const dashboardUnavailable = dashboardBaseUnavailable || noWaliClass || Object.keys(rosterClassErrors).length > 0;

  return (
    <div className="space-y-4">
      
      {/* Welcome & Info Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-slate-800 text-white rounded-2xl p-5 shadow-sm relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-brand-500/20 text-brand-300 border border-brand-500/30 text-[11px] font-bold">
              <i className="fa-solid fa-school text-xs"></i> {schoolSettings.yayasan}
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight">
              Portal Raport STS {schoolSettings.semester} {schoolSettings.tahunAjaran}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300">
              {schoolSettings.namaMadrasah}
              {isGuruMapelOnly && (
                <> • Guru Mapel: <strong>{currentUser?.nama}</strong>{taughtSubjectNames && ` (${taughtSubjectNames})`}</>
              )}
              {isWaliKelas && (
                <> • Wali Kelas Aktif: <strong>{activeClassInfo?.wali}</strong> (Kelas {selectedClassId})</>
              )}
            </p>
          </div>

          <div className="flex flex-col items-start md:items-end gap-2.5 shrink-0">
            {!isSuperAdmin && (
              <div className="flex items-center gap-3 rounded-xl border border-amber-300 border-l-4 border-l-amber-500 bg-gradient-to-r from-amber-50 to-amber-100 px-4 py-2.5 shadow-md">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-white shadow-2xs">
                  <i aria-hidden="true" className="fa-solid fa-triangle-exclamation text-sm" />
                </span>
                <div className="leading-snug">
                  <span className="block text-[11px] font-bold text-amber-800">Batas Akhir Pengiriman Nilai</span>
                  <span className="text-sm font-black tracking-tight text-amber-950">{deadlineLabel}</span>
                </div>
              </div>
            )}
            {!isGuruMapelOnly ? (
              <Link
                href="/cetak-raport"
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer"
              >
                <i className="fa-solid fa-print"></i>
                <span>Cetak Raport PDF</span>
              </Link>
            ) : (
              <Link
                href="/setor-nilai"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold shadow-xs flex items-center gap-2 transition cursor-pointer"
              >
                <i className="fa-solid fa-file-arrow-up"></i>
                <span>Setor & Import Nilai DKN Mapel</span>
              </Link>
            )}
          </div>
        </div>

        {/* Subtle decorative background icon */}
        <div className="absolute right-4 -bottom-6 text-slate-800/40 text-9xl pointer-events-none select-none">
          <i className="fa-solid fa-graduation-cap"></i>
        </div>
      </div>

      {rosterError && <DataLoadAlert onRetry={refreshStudentRoster}>Data siswa dan nilai tidak dapat dimuat: {rosterError}.</DataLoadAlert>}
      {Object.entries(rosterClassErrors).map(([classId, error]) => <DataLoadAlert key={classId} onRetry={refreshStudentRoster}>Kelas {classId} tidak tersedia: {error}.</DataLoadAlert>)}
      {(academicYearsError || masterClassError || teachersError || subjectCatalogError) ? <DataLoadAlert>Data tahun ajaran, kelas, guru, atau mata pelajaran gagal dimuat. Periksa koneksi lalu muat ulang halaman.</DataLoadAlert> : masterUnavailable && <p role="status" className="module-panel text-xs text-slate-600">Data tahun ajaran, kelas, guru, atau mata pelajaran belum tersedia.</p>}
      {submissionNoticeError && <DataLoadAlert>Status setoran nilai tidak dapat dimuat: {submissionNoticeError}</DataLoadAlert>}
      {!masterUnavailable && !rosterError && periodUnavailable && <p role="status" className="module-panel text-xs text-slate-600">Data periode STS belum tersedia atau masih dimuat.</p>}
      {!masterUnavailable && !rosterError && !periodUnavailable && noWaliClass && <p role="status" className="module-panel text-xs text-slate-600">Tidak ada penugasan wali kelas pada periode aktif. Periksa tahun dan semester atau hubungi Admin.</p>}
      {isSuperAdmin && <section aria-label="Ringkasan Madrasah" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard title="Total Siswa" value={dashboardUnavailable ? '—' : roster.length} icon="fa-users"
          subtitle={dashboardUnavailable ? 'Data siswa tidak tersedia' : `${roster.filter(student => student.lp === 'L').length} putra · ${roster.filter(student => student.lp === 'P').length} putri`} />
        <SummaryCard title="Total Rombel" value={!masterClassesLoaded || masterClassError || academicYearsError ? '—' : allClasses.length} icon="fa-layer-group" iconColor="text-indigo-600"
          subtitle={dashboardUnavailable ? 'Data siswa tidak tersedia' : `${classGenderCount('L')} putra · ${classGenderCount('P')} putri teridentifikasi`} />
        <Link href="/setor-nilai" className="rounded-2xl focus-visible:outline focus-visible:outline-brand-600">
          <SummaryCard title="Setoran Nilai" value={masterUnavailable || periodUnavailable || submissionNoticeError || submissionNoticeLoading ? '—' : `${sentTeachers} / ${assignedTeachers.length}`} icon="fa-paper-plane" iconColor="text-emerald-600"
            subtitle={submissionNoticeLoading ? 'Memuat status setoran' : masterUnavailable || periodUnavailable || submissionNoticeError ? 'Status tidak tersedia' : `${assignedTeachers.length - sentTeachers} guru belum selesai`} />
        </Link>
        <Link href="/pengaturan" className="rounded-2xl focus-visible:outline focus-visible:outline-brand-600">
          <SummaryCard title="Tahun Aktif" value={academicYearsError || !academicYearsLoaded ? '—' : schoolSettings.tahunAjaran || 'Belum dipilih'} icon="fa-calendar-days" iconColor="text-amber-600"
            subtitle="Buka pengaturan raport" />
        </Link>
      </section>}

      {isWaliKelas && <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {/* 1. Total Siswa */}
        <SummaryCard
          title="Total Siswa"
          value={dashboardUnavailable ? '—' : totalSiswa}
          subtitle={`Terdaftar di Kelas ${selectedClassId}`}
          icon="fa-users"
          iconColor="text-brand-600"
          badge={noWaliClass ? "Belum ada penugasan" : "Kelas Aktif"}
        />

        {/* 2. Status Nilai Leger */}
        <SummaryCard
          title="Kelengkapan Leger"
          value={dashboardUnavailable ? '—' : `${persenLengkap}%`}
          subtitle={`${siswaLengkap} dari ${totalSiswa} siswa terisi`}
          icon="fa-clipboard-check"
          iconColor={persenLengkap >= 100 ? "text-emerald-600" : "text-amber-500"}
          badge={persenLengkap >= 100 ? "Lengkap" : "Proses"}
        />

        {/* 3. Rata-rata Kelas */}
        <SummaryCard
          title="Rata-rata Nilai"
          value={dashboardUnavailable ? '—' : classAvg}
          subtitle="Skala nilai 0 - 100"
          icon="fa-chart-simple"
          iconColor="text-indigo-600"
        />

        {/* 4. Tertinggi / Terendah */}
        <SummaryCard
          title="Tertinggi / Rendah"
          value={dashboardUnavailable ? '—' : `${maxScore} / ${minScore}`}
          subtitle="Rentang nilai siswa"
          icon="fa-award"
          iconColor="text-amber-500"
        />

        {/* 5. Status Raport */}
        <SummaryCard
          title="Kesiapan Raport"
          value={dashboardUnavailable ? "—" : isClassLocked ? "Terkunci" : totalSiswa > 0 && siswaLengkap === totalSiswa ? "Siap Cetak" : "Belum Lengkap"}
          subtitle={isClassLocked ? "Leger sudah dikunci" : "Berdasarkan kelengkapan nilai"}
          icon="fa-file-pdf"
          iconColor={isClassLocked ? "text-indigo-600" : "text-emerald-600"}
          badge={dashboardUnavailable ? "Belum tersedia" : isClassLocked ? "Locked" : "Editable"}
        />
      </div>}

      {!isSuperAdmin && !dashboardBaseUnavailable && (() => {
        const assignmentStats = availableAssignments.map(({ classId, subjectKey }) => {
          const students = legerByClass[classId] || [];
          const summary = gradeSummary(students, [subjectKey]);
          const subjectName = allMapel.find(item => item.key === subjectKey)?.name || subjectKey;
          return { classId, subjectKey, subjectName, studentCount: students.length, ...summary };
        });
        const readyCount = assignmentStats.filter(item => item.ready).length;
        const taughtTotals = dashboardTaughtTotals(assignmentStats, legerByClass);
        const overallCompletion = assignmentStats.length
          ? Math.round(assignmentStats.reduce((sum, item) => sum + item.completion, 0) / assignmentStats.length)
          : 0;
        const ringRadius = 46;
        const ringCircumference = 2 * Math.PI * ringRadius;
        const ringOffset = ringCircumference - (overallCompletion / 100) * ringCircumference;

        return (
          <section aria-labelledby="kelas-diampu-heading" className="module-panel space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <h2 id="kelas-diampu-heading" className="flex items-center gap-2 text-sm font-black text-slate-800">
                  <i aria-hidden="true" className="fa-solid fa-chart-column text-brand-600" />
                  <span>Statistik Kelas yang Diampu</span>
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">Kelengkapan nilai di Leger per penugasan, bukan status draft atau pengiriman.</p>
                {availableAssignments.length < assignments.length && <p className="mt-1 text-xs font-semibold text-rose-700">Ringkasan hanya mencakup kelas yang berhasil dimuat.</p>}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                {taughtSubjectNames && (
                  <span className="rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-brand-700">
                    Mapel: {taughtSubjectNames}
                  </span>
                )}
                <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-700">
                  {taughtTotals.classes} Kelas
                </span>
                <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-700">
                  {readyCount} Penugasan Nilai Lengkap
                </span>
                <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-amber-700">
                  {assignmentStats.length - readyCount} Penugasan Nilai Belum Lengkap
                </span>
              </div>
            </div>

            {!assignmentStats.length && assignments.length ? (
              <p className="rounded-xl bg-rose-50 p-3 text-xs text-rose-800">Data kelas yang diampu belum tersedia. Gunakan Coba lagi pada pesan kegagalan.</p>
            ) : !assignmentStats.length ? (
              <EmptyDataState message="Data belum tersedia. Belum ada penugasan mengajar." />
            ) : (
              <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
                {/* Donut Chart Ringkasan */}
                <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-center">
                  <div className="relative h-28 w-28">
                    <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
                      <circle cx="60" cy="60" r={ringRadius} fill="none" stroke="currentColor" strokeWidth="10" className="text-slate-200" />
                      <circle
                        cx="60"
                        cy="60"
                        r={ringRadius}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="10"
                        strokeLinecap="round"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={ringOffset}
                        className={overallCompletion >= 100 ? 'text-emerald-500 transition-all duration-500' : 'text-brand-600 transition-all duration-500'}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-xl font-black text-slate-800">{overallCompletion}%</span>
                      <span className="text-[10px] font-semibold text-slate-500">Kelengkapan Leger</span>
                    </div>
                  </div>
                  <div className="mt-3 w-full space-y-1.5 border-t border-slate-200 pt-3 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-slate-600"><span className="h-2 w-2 rounded-full bg-emerald-500" />Nilai lengkap</span>
                      <span className="font-bold text-slate-800">{readyCount} penugasan</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-slate-600"><span className="h-2 w-2 rounded-full bg-amber-400" />Nilai belum lengkap</span>
                      <span className="font-bold text-slate-800">{assignmentStats.length - readyCount} penugasan</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-slate-600"><span className="h-2 w-2 rounded-full bg-brand-500" />Total siswa</span>
                      <span className="font-bold text-slate-800">{taughtTotals.students} siswa</span>
                    </div>
                  </div>
                </div>

                {/* Multi-Series Area Chart per Kelas */}
                {(() => {
                  const chartWidth = Math.max(480, assignmentStats.length * 56);
                  const chartHeight = 200;
                  const padLeft = 34;
                  const padRight = 18;
                  const padTop = 16;
                  const padBottom = 28;
                  const plotW = chartWidth - padLeft - padRight;
                  const plotH = chartHeight - padTop - padBottom;
                  const xFor = (idx) =>
                    assignmentStats.length <= 1
                      ? padLeft + plotW / 2
                      : padLeft + (idx / (assignmentStats.length - 1)) * plotW;
                  const yFor = (val) => padTop + plotH - (Math.max(0, Math.min(100, val)) / 100) * plotH;

                  const completionPoints = assignmentStats.map((item, idx) => ({
                    x: xFor(idx),
                    y: yFor(item.completion),
                    val: item.completion,
                    item,
                  }));
                  const averagePoints = assignmentStats.map((item, idx) => {
                    const numAvg = Number(item.average);
                    const val = Number.isFinite(numAvg) ? numAvg : 0;
                    return { x: xFor(idx), y: yFor(val), val, hasAvg: Number.isFinite(numAvg), item };
                  });

                  const toSmoothPath = (pts) => {
                    if (!pts.length) return '';
                    if (pts.length === 1) return `M ${pts[0].x},${pts[0].y}`;
                    return pts.reduce((acc, pt, i) => {
                      if (i === 0) return `M ${pt.x},${pt.y}`;
                      const prev = pts[i - 1];
                      const cx = (prev.x + pt.x) / 2;
                      return `${acc} C ${cx},${prev.y} ${cx},${pt.y} ${pt.x},${pt.y}`;
                    }, '');
                  };
                  const toSmoothArea = (pts) => {
                    if (!pts.length) return '';
                    const base = yFor(0);
                    return `${toSmoothPath(pts)} L ${pts[pts.length - 1].x},${base} L ${pts[0].x},${base} Z`;
                  };

                  return (
                    <div className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-2xs">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-slate-700">Grafik Kelengkapan &amp; Rata-rata Nilai per Kelas</span>
                        <div className="flex flex-wrap items-center gap-3 font-semibold text-slate-600">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 rounded-full bg-brand-600" />
                            <span>Kelengkapan (%)</span>
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                            <span>Rata-rata Nilai</span>
                          </span>
                        </div>
                      </div>
                      <div className="overflow-x-auto custom-scrollbar">
                        <svg
                          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                          className="h-52 w-full min-w-[440px]"
                          role="img"
                          aria-label="Multi-series area chart statistik kelas yang diampu"
                        >
                          <defs>
                            <linearGradient id="area-completion" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#6366f1" stopOpacity="0.22" />
                              <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
                            </linearGradient>
                            <linearGradient id="area-average" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#10b981" stopOpacity="0.22" />
                              <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                            </linearGradient>
                          </defs>
                          {[0, 25, 50, 75, 100].map(tick => {
                            const y = yFor(tick);
                            return (
                              <g key={tick}>
                                <line x1={padLeft} y1={y} x2={chartWidth - padRight} y2={y} stroke="#f1f5f9" strokeDasharray="3 3" />
                                <text x={padLeft - 6} y={y + 3} textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
                                  {tick}
                                </text>
                              </g>
                            );
                          })}

                          <path fill="url(#area-completion)" d={toSmoothArea(completionPoints)} />
                          <path fill="url(#area-average)" d={toSmoothArea(averagePoints)} />

                          <path
                            fill="none"
                            stroke="#6366f1"
                            strokeWidth="2.5"
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            d={toSmoothPath(completionPoints)}
                          />
                          <path
                            fill="none"
                            stroke="#10b981"
                            strokeWidth="2.5"
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            d={toSmoothPath(averagePoints)}
                          />

                          {completionPoints.map((pt, idx) => (
                            <g key={`c-${pt.item.classId}-${idx}`}>
                              <circle cx={pt.x} cy={pt.y} r="4" fill="#4f46e5" stroke="#ffffff" strokeWidth="1.5">
                                <title>{`${pt.item.classId} (${pt.item.subjectName}) · Kelengkapan: ${pt.val}% · ${pt.item.studentCount} siswa`}</title>
                              </circle>
                              <text x={pt.x} y={chartHeight - 8} textAnchor="middle" className="fill-slate-600 text-[10px] font-bold font-mono">
                                {pt.item.classId}
                              </text>
                            </g>
                          ))}

                          {averagePoints.map((pt, idx) => (
                            <circle key={`a-${pt.item.classId}-${idx}`} cx={pt.x} cy={pt.y} r="4" fill="#10b981" stroke="#ffffff" strokeWidth="1.5">
                              <title>{`${pt.item.classId} (${pt.item.subjectName}) · Rata-rata: ${pt.hasAvg ? pt.val : '–'}`}</title>
                            </circle>
                          ))}
                        </svg>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </section>
        );
      })()}

      <div className={isWaliKelas || isGuruMapelOnly ? 'grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]' : undefined}>
          {/* Card Penjelasan Alur Kerja */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
                <i className="fa-solid fa-diagram-project text-brand-600"></i>
                Alur Kerja Aplikasi Raport Tengah Semester (RADISTER)
              </h3>
              <span className="text-[11px] font-semibold text-slate-400">Flow Interaktif</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              {/* Step 1 */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-brand-300 transition space-y-1.5">
                <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-xs">
                  1
                </div>
                <h4 className="font-bold text-xs text-slate-900">Setor Nilai Mapel</h4>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Guru mata pelajaran menyetor nilai per kelas melalui portal input nilai atau import excel.
                </p>
                <Link href="/setor-nilai" className="text-[11px] font-bold text-brand-600 hover:underline block pt-1">
                  Coba Setor Nilai →
                </Link>
              </div>

              {/* Step 2 */}
              <div className="p-3.5 rounded-xl bg-brand-50/50 border border-brand-200 hover:border-brand-400 transition space-y-1.5">
                <div className="w-7 h-7 rounded-lg bg-brand-600 text-white flex items-center justify-center font-bold text-xs shadow-2xs">
                  2
                </div>
                <h4 className="font-bold text-xs text-brand-900">Validasi di Leger</h4>
                <p className="text-[11px] text-brand-800/80 leading-relaxed">
                  Wali kelas memeriksa data, mengedit jika ada koreksi, menambah ekskul & absensi, lalu hitung ranking otomatis.
                </p>
                <Link href="/leger" className="text-[11px] font-bold text-brand-700 hover:underline block pt-1">
                  Buka Halaman Leger →
                </Link>
              </div>

              {/* Step 3 */}
              <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200 hover:border-emerald-400 transition space-y-1.5">
                <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shadow-2xs">
                  3
                </div>
                <h4 className="font-bold text-xs text-emerald-900">Kunci & Download PDF</h4>
                <p className="text-[11px] text-emerald-800/80 leading-relaxed">
                  Jika leger sudah penuh & fix, wali kelas dapat mengunci nilai dan mendownload file raport PDF siap cetak 1:1.
                </p>
                <Link href="/cetak-raport" className="text-[11px] font-bold text-emerald-700 hover:underline block pt-1">
                  Lihat Template Cetak →
                </Link>
              </div>
            </div>
          </div>
          {isWaliKelas && <ClassRankingCard classId={currentUser.kelasWali || '—'} students={dashboardUnavailable ? [] : topStudents} onPreview={openRaportModal} />}
          {isGuruMapelOnly && !dashboardBaseUnavailable && <SubjectRankingCard assignments={availableAssignments} subjects={allMapel} legerByClass={legerByClass} />}
      </div>
    </div>
  );
}

function ClassRankingCard({ classId, students, onPreview }) {
  return (
    <RankingCard title={`3 Peringkat Terbaik · ${classId}`} actions={
      <div className="flex items-center gap-2">
        <Link href="/leger" className="text-[11px] font-bold text-brand-700 hover:underline">Lihat Leger</Link>
        {students.length > 0 && (
          <button data-module-action data-action-variant="soft" data-action-tone="primary" type="button" onClick={() => onPreview(students[0])}
            data-tooltip="Pratinjau Raport Juara 1" aria-label="Pratinjau Raport Juara 1">
            <i aria-hidden="true" className="fa-solid fa-file-pdf" />
          </button>
        )}
      </div>
    }>
      <RankingList students={students.map(student => ({ ...student, score: student.rataRata }))}
        scoreTitle="Rata-rata" showTotal emptyMessage="Belum ada nilai siswa di Leger kelas ini." />
    </RankingCard>
  );
}
