'use client';

import ModuleHeading from '@/components/common/ModuleHeading';
import { useEffect } from 'react';
import RankingStudentCards from '@/components/grades/RankingStudentCards';
import ClassTopTen from '@/components/grades/ClassTopTen';
import RankingCard, { RankingList } from '@/components/grades/RankingCard';
import { useApp } from '@/context/AppContext';
import { activeTeacherAssignments, topClassStudents, topSubjectStudents } from '@/lib/teaching';
import DataLoadAlert from '@/components/common/DataLoadAlert';

export default function NilaiTerbaikPage() {
  const { currentUser, teachersList, teachersLoaded, teachersError, allMapel, allClasses, legerByClass, isSuperAdmin, isWaliKelas, selectedClassId, setSelectedClassId, openRaportModal, rosterError, rosterClassErrors, refreshRankingData, archivePeriodId, academicYearsLoaded, academicYearsError, masterClassesLoaded, masterClassError, subjectCatalogReady, subjectCatalogSaving, subjectCatalogUncertain, subjectCatalogError } = useApp();
  const classRanking = isSuperAdmin || isWaliKelas;
  useEffect(() => {
    if (currentUser?.id) refreshRankingData();
  }, [currentUser?.id, isSuperAdmin, refreshRankingData]);
  const catalogBlocked = Boolean(!subjectCatalogReady || subjectCatalogSaving || subjectCatalogUncertain || subjectCatalogError);
  const teacher = teachersList.find(item => item.kodeGuru === currentUser?.kode_guru);
  const assignments = activeTeacherAssignments(teacher || {}, allMapel).filter(item => allClasses.some(cls => cls.id === item.classId));
  const sourceError = rosterError || (!classRanking && teachersError) || academicYearsError || masterClassError;
  const sourceReady = (classRanking || teachersLoaded) && academicYearsLoaded && masterClassesLoaded && Boolean(archivePeriodId);
  const rankingClassId = isWaliKelas ? currentUser?.kelasWali : selectedClassId;
  const rankingClasses = classRanking
    ? allClasses.filter(item => item.id === rankingClassId).map(item => ({ classId: item.id }))
    : assignments;
  return (
    <section className="space-y-3">
      <div className="module-panel space-y-3"><ModuleHeading label="Hasil STS" title={classRanking ? 'Nilai Terbaik Kelas' : 'Tiga Nilai Terbaik per Mapel'}
        description={classRanking ? 'Tiga peringkat teratas dan daftar 10 besar berdasarkan jumlah seluruh mapel, sama dengan Leger dan Raport.' : 'Peringkat setiap mata pelajaran berdasarkan nilai akhir di Leger. Draft Setor Nilai yang belum dikirim belum termasuk.'} />
        {isSuperAdmin && <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">Kelas<select aria-label="Kelas" className="module-control" value={selectedClassId} onChange={event => setSelectedClassId(event.target.value)}>{allClasses.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}</select></label>}
      </div>
      {sourceError && <DataLoadAlert onRetry={refreshRankingData}>Data penugasan, siswa atau nilai tidak dapat dimuat: {sourceError}.</DataLoadAlert>}
      {!sourceError && !sourceReady && <p role="status" className="module-panel text-xs text-slate-500">Data penugasan dan nilai periode aktif sedang dimuat atau belum tersedia.</p>}
      {!sourceError && sourceReady && !rankingClasses.length && <p className="module-panel text-xs text-slate-500">{isWaliKelas ? 'Belum ada penugasan wali kelas pada periode ini.' : catalogBlocked ? 'Penugasan tidak tersedia dalam katalog terakhir. Periksa katalog sebelum melanjutkan.' : 'Belum ada penugasan mengajar.'}</p>}
      {!sourceError && sourceReady && rankingClasses.length > 0 && (
        <div className={classRanking ? 'space-y-6' : 'grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4'}>
          {rankingClasses.map(({ classId, subjectKey }) => {
            const subject = allMapel.find(item => item.key === subjectKey);
            if (rosterClassErrors[classId]) return <DataLoadAlert key={classId + ':' + subjectKey} onRetry={refreshRankingData}>Kelas {classId} tidak tersedia: {rosterClassErrors[classId]}.</DataLoadAlert>;
            const students = classRanking ? topClassStudents(legerByClass[classId] || []) : topSubjectStudents(legerByClass[classId] || [], subjectKey);
            if (!classRanking) return (
              <RankingCard key={classId + ':' + subjectKey} title={`${classId} · ${subject?.name || subjectKey}`} heading="h2"
                actions={<span className="text-[10px] font-semibold uppercase text-slate-400">Nilai</span>}>
                <RankingList students={students} scoreTitle="Nilai akhir mapel" emptyMessage="Belum ada nilai akhir di Leger. Kirim draft melalui Setor Nilai terlebih dahulu." />
              </RankingCard>
            );
            return (
              <section key={classId + ':' + subjectKey} className="min-w-0 space-y-4">
                <h2 className="text-sm font-bold text-slate-800">{classRanking ? `${classId} · Tiga Peringkat Terbaik` : `${classId} · ${subject?.name || subjectKey}`}</h2>
                <RankingStudentCards students={students} classId={classId} classRanking={classRanking} emptyMessage={classRanking ? 'Belum ada nilai siswa di Leger kelas ini.' : 'Belum ada nilai akhir mapel di Leger. Draft tersimpan belum termasuk; kirim melalui Setor Nilai terlebih dahulu.'} />
                {classRanking && <ClassTopTen students={legerByClass[classId] || []} classId={classId} onPreview={openRaportModal} />}
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}
