// Merge the server's authorised roster with transient per-student grade edits.
export function mergeStudentRosters(lists, previous, ledgers = null) {
  return Object.fromEntries(lists.map((list, listIndex) => [list.kode_rombel, list.siswa.map((student, index) => {
    const existing = previous[list.kode_rombel]?.find(item => item.id === student.id);
    const ledger = ledgers?.[listIndex];
    const grades = ledger ? Object.fromEntries(ledger.nilai.filter(item => item.siswa_id === student.id).map(item => [item.mapel_kode, item.nilai ?? ''])) : existing?.grades || {};
    const gradeRevisions = ledger ? Object.fromEntries(ledger.nilai.filter(item => item.siswa_id === student.id).map(item => [item.mapel_kode, item.revisi])) : existing?.gradeRevisions || {};
    const support = ledger?.pendukung.find(item => item.siswa_id === student.id)?.data;
    const defaults = { pengembanganDiri: { jenis: '', nilai: '', keterangan: '' }, akhlak: { kelakuan: { nilai: '', ket: '' }, kerajinan: { nilai: '', ket: '' }, kerapian: { nilai: '', ket: '' } }, absensi: { sakit: null, izin: null, alpa: null }, catatanWali: '' };
    return {
      ...defaults, ...existing, ...(ledger ? defaults : {}), ...support, grades, gradeRevisions,
      id: student.id, no: index + 1, nis: student.nis, nisn: student.nisn,
      nama: student.nama, lp: student.lp, keterangan: student.keterangan,
      namaOrangTua: student.nama_orang_tua || '',
    };
  })]));
}
