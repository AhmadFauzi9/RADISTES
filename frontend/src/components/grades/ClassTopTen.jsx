import EmptyDataState from '@/components/common/EmptyDataState';
import ScrollableTableCard from '@/components/common/ScrollableTableCard';

export default function ClassTopTen({ students, classId, onPreview }) {
  const ranked = students.filter(student => student.ranking != null).sort((a, b) => a.ranking - b.ranking).slice(0, 10);
  return <section className="module-panel min-w-0 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
      <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-800"><i aria-hidden="true" className="fa-solid fa-ranking-star text-sm text-amber-500" />Peringkat 10 Besar Kelas {classId}</h2>
      <span className="font-mono text-[10px] text-slate-400">Berdasarkan Total Nilai STS</span>
    </div>
    <ScrollableTableCard label="tabel Peringkat 10 Besar">
      <table className="w-full text-xs">
        <thead><tr className="border-b border-slate-200 bg-slate-50 text-[10.5px] font-bold text-slate-600">
          <th className="w-8 px-2 py-1.5 text-center">NO</th><th className="px-3 py-1.5 text-left">NAMA SISWA</th><th className="w-14 px-2 py-1.5 text-center">KELAS</th><th className="w-16 px-2 py-1.5 text-center">TOTAL</th><th className="w-16 px-2 py-1.5 text-center">RERATA</th><th className="w-16 px-2 py-1.5 text-center">AKSI</th>
        </tr></thead>
        <tbody className="divide-y divide-slate-100">
          {!ranked.length && <tr><td colSpan={6} className="px-3 py-2"><EmptyDataState message="Data belum tersedia." /></td></tr>}
          {ranked.map((student, index) => <tr key={student.nis} className="bg-white transition-colors even:bg-slate-100 hover:bg-brand-50">
            <td className="px-2 py-2 text-center"><span className={`inline-flex size-5 items-center justify-center rounded-md text-[10px] font-bold ${index === 0 ? 'bg-amber-500 text-white' : index === 1 ? 'bg-slate-400 text-white' : index === 2 ? 'bg-amber-700 text-white' : 'bg-slate-100 text-slate-600'}`}>{student.ranking}</span></td>
            <td className="px-3 py-2 font-semibold text-slate-800">{student.nama}</td><td className="px-2 py-2 text-center font-bold text-brand-700">{classId}</td><td className="px-2 py-2 text-center font-mono font-bold text-slate-900">{student.totalNilai}</td><td className="px-2 py-2 text-center font-mono font-bold text-brand-600">{student.rataRata}</td>
            <td className="px-2 py-2 text-center"><button type="button" onClick={() => onPreview(student, classId)} className="cursor-pointer text-brand-600 hover:text-brand-800" data-tooltip="Cetak Raport" aria-label={`Cetak Raport ${student.nama}`}><i aria-hidden="true" className="fa-solid fa-print" /></button></td>
          </tr>)}
        </tbody>
      </table>
    </ScrollableTableCard>
  </section>;
}
