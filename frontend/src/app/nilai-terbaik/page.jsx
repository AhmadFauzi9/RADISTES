'use client';

import EmptyDataState from '@/components/common/EmptyDataState';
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
  const selectedLevel = allClasses.find(item => item.id === rankingClassId)?.tingkat || '';
  const levels = [...new Set(allClasses.map(item => item.tingkat))].sort();
  const sections = allClasses.filter(item => item.tingkat === selectedLevel);
  function changeLevel(level) {
    const previousSection = selectedClassId.slice(selectedLevel.length);
    const classes = allClasses.filter(item => item.tingkat === level);
    const next = classes.find(item => item.id.slice(level.length) === previousSection) || classes[0];
    setSelectedClassId(next?.id || '');
  }
  const rankingClasses = classRanking
    ? allClasses.filter(item => item.id === rankingClassId).map(item => ({ classId: item.id }))
    : assignments;
  return (
    <section className="space-y-3">
      <div className="module-panel space-y-3"><ModuleHeading label="Hasil STS" title={classRanking ? 'Nilai Terbaik Kelas' : 'Tiga Nilai Terbaik per Mapel'}
        description={classRanking ? 'Tiga peringkat teratas dan daftar 10 besar berdasarkan jumlah seluruh mapel, sama dengan Leger dan Raport.' : 'Peringkat setiap mata pelajaran berdasarkan nilai akhir di Leger. Draft Setor Nilai yang belum dikirim belum termasuk.'} />
        {(isSuperAdmin || isWaliKelas) && <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-600">
          <label className="flex items-center gap-2">Kelas
            <select aria-label="Kelas" className="module-control" value={selectedLevel} disabled={isWaliKelas || !masterClassesLoaded || Boolean(masterClassError) || !levels.length} onChange={event => changeLevel(event.target.value)}>
              <option value="" disabled>Pilih kelas</option>
              {levels.map(level => <option key={level} value={level}>{level}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2">Bagian
            <select aria-label="Bagian" className="module-control" value={sections.some(item => item.id === rankingClassId) ? rankingClassId : ''} disabled={isWaliKelas || !masterClassesLoaded || Boolean(masterClassError) || !sections.length} onChange={event => setSelectedClassId(event.target.value)}>
              <option value="" disabled>Pilih bagian</option>
              {sections.map(item => <option key={item.id} value={item.id}>{item.id.slice(selectedLevel.length)}</option>)}
            </select>
          </label>
        </div>}
      </div>
      {sourceError && <DataLoadAlert onRetry={refreshRankingData}>Data penugasan, siswa atau nilai tidak dapat dimuat: {sourceError}.</DataLoadAlert>}
      {!sourceError && !sourceReady && <p role="status" className="module-panel text-xs text-slate-500">Data penugasan dan nilai periode aktif sedang dimuat atau belum tersedia.</p>}
      {!rankingClasses.length && (classRanking ? <section className="space-y-4"><h2 className="text-sm font-bold text-slate-800">Tiga Peringkat Terbaik</h2><div className="module-panel"><EmptyDataState message="Data belum tersedia." /></div><ClassTopTen students={[]} classId="—" onPreview={openRaportModal} /></section> : <RankingCard title="Tiga Nilai Terbaik per Mapel" heading="h2"><EmptyDataState message="Data belum tersedia. Belum ada penugasan mengajar pada periode ini." /></RankingCard>)}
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
