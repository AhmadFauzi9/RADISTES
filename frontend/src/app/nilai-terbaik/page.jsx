'use client';

import ModuleHeading from '@/components/common/ModuleHeading';
import RankingCard, { RankingList } from '@/components/grades/RankingCard';
import { useApp } from '@/context/AppContext';
import { teachingAssignments, topSubjectStudents } from '@/lib/teaching';
import DataLoadAlert from '@/components/common/DataLoadAlert';

export default function NilaiTerbaikPage() {
  const { currentUser, allMapel, allClasses, legerByClass, isSuperAdmin, rosterError, rosterClassErrors, refreshStudentRoster, subjectCatalogReady, subjectCatalogSaving, subjectCatalogUncertain, subjectCatalogError } = useApp();
  const catalogBlocked = Boolean(!subjectCatalogReady || subjectCatalogSaving || subjectCatalogUncertain || subjectCatalogError);
  const assignments = teachingAssignments(currentUser, allMapel).filter(item => allClasses.some(cls => cls.id === item.classId));
  if (isSuperAdmin) return <p className="text-sm">Halaman ini tersedia untuk guru.</p>;
  return (
    <section className="space-y-3">
      <div className="module-panel"><ModuleHeading label="Hasil STS" title="Tiga Nilai Terbaik" /></div>
      {rosterError && <DataLoadAlert onRetry={refreshStudentRoster}>Data siswa dan nilai tidak dapat dimuat: {rosterError}.</DataLoadAlert>}
      {!rosterError && !assignments.length && <p className="module-panel text-xs text-slate-500">{catalogBlocked ? 'Penugasan tidak tersedia dalam katalog terakhir. Periksa katalog sebelum melanjutkan.' : 'Belum ada penugasan mengajar.'}</p>}
      {!rosterError && assignments.length > 0 && (
        <div className="grid items-start gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {assignments.map(({ classId, subjectKey }) => {
            const subject = allMapel.find(item => item.key === subjectKey);
            if (rosterClassErrors[classId]) return <DataLoadAlert key={classId + ':' + subjectKey} onRetry={refreshStudentRoster}>Kelas {classId} tidak tersedia: {rosterClassErrors[classId]}.</DataLoadAlert>;
            const students = topSubjectStudents(legerByClass[classId] || [], subjectKey);
            return (
              <RankingCard key={classId + ':' + subjectKey} title={`${classId} · ${subject?.name || subjectKey}`} heading="h2">
                <RankingList students={students} emptyMessage="Belum ada nilai untuk mapel ini." />
              </RankingCard>
            );
          })}
        </div>
      )}
    </section>
  );
}
