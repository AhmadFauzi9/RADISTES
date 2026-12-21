import EmptyDataState from '@/components/common/EmptyDataState';
const rankStyles = [
  'bg-amber-500 text-white',
  'bg-slate-500 text-white',
  'bg-amber-800 text-white',
];

export default function RankingStudentCards({ students, classId, classRanking = false, emptyMessage }) {
  if (!students.length) return <div className="module-panel"><EmptyDataState message={emptyMessage || "Data belum tersedia."} /></div>;

  return (
    <ol aria-label="Tiga peringkat terbaik" className="grid items-stretch gap-4 md:grid-cols-3">
      {students.map((student, index) => {
        const initials = String(student.nama || '').trim().split(/\s+/).slice(0, 2).map(word => word.charAt(0)).join('').toUpperCase();
        return (
          <li key={student.id || student.nis} className="flex min-w-0 flex-col overflow-hidden rounded-[24px] border border-slate-200/80 bg-white shadow-[0_8px_24px_-18px_rgba(15,23,42,0.3)]">
            <div aria-hidden="true" className="relative m-2.5 h-20 overflow-hidden rounded-[18px] bg-gradient-to-br from-indigo-100 via-violet-100 to-slate-50">
              <div className="absolute -right-5 -top-12 size-40 rounded-full border-[12px] border-white/30" />
            </div>
            <div className="relative -mt-11 flex flex-1 flex-col items-center px-5 pb-5 text-center">
              <div aria-hidden="true" className="grid size-20 place-items-center rounded-full border-[5px] border-white bg-indigo-50 text-2xl font-black text-indigo-600 shadow-sm">{initials}</div>
              <span className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ${rankStyles[index]}`}>
                <i aria-hidden="true" className="fa-solid fa-trophy" /> Peringkat {index + 1}
              </span>
              <h3 className="mt-3 break-words text-sm font-bold leading-relaxed text-slate-800">{student.nama}</h3>
              <p className="mt-1 font-mono text-[11px] text-slate-500">NIS {student.nis}</p>
              <span className="mb-4 mt-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600">Kelas {classId}</span>
              <dl className={`mt-auto grid w-full gap-2 border-t border-slate-100 pt-4 ${classRanking ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {classRanking && <div><dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Jumlah nilai</dt><dd className="mt-1 font-mono text-lg font-bold text-indigo-600">{student.totalNilai}</dd></div>}
                <div><dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{classRanking ? 'Rerata' : 'Nilai mapel'}</dt><dd className="mt-1 font-mono text-lg font-bold text-indigo-600">{classRanking ? student.rataRata : student.score}</dd></div>
              </dl>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
