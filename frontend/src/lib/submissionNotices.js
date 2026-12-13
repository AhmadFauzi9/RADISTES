export function submittedAssignments(rows, subjects) {
  const names = new Map(subjects.map(subject => [subject.key, subject.name]));
  return rows.filter(item => item.setoran_id && item.dikirim_pada)
    .map(item => ({ id: item.setoran_id, mapelName: names.get(item.mapel_kode) || item.mapel_kode, kelasId: item.rombel, guru: item.nama_guru, waktu: item.dikirim_pada, count: item.jumlah_siswa }))
    .sort((a, b) => b.waktu.localeCompare(a.waktu));
}

export function gradeSubmissionStatus({ uncertain, loading, error, submission, hasUnsavedGrades }) {
  const sent = Boolean(!uncertain && !loading && !error && submission?.sent && !hasUnsavedGrades);
  const label = uncertain ? 'Hasil belum pasti' : loading ? 'Memuat status' : error ? 'Status tidak tersedia' : sent ? 'Sudah dikirim' : submission?.sentAt ? 'Perubahan belum dikirim' : 'Belum dikirim';
  return { sent, label };
}
