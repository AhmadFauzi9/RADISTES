import { activeLegerSubjects, readSubjectCatalog } from './subjectCatalog.js';
import { hitungRankingLeger, hitungStatistikSiswa } from './masterData.js';

// Construct a report solely from the server snapshot; do not merge live settings.
export function archiveReportView(source) {
  if (!source || source.format_version !== 1 || !source.pengaturan?.data || !source.katalog?.initialized || !Array.isArray(source.katalog.items) || !Array.isArray(source.siswa) || !Array.isArray(source.nilai) || !Array.isArray(source.pendukung) || !source.wali) throw new Error('Sumber Raport untuk arsip tidak lengkap.');
  const validId = value => Number.isSafeInteger(value) && value > 0;
  if (!validId(source.periode_id) || !validId(source.rombel_id)) throw new Error('Identitas periode atau rombel tidak aman untuk arsip.');
  const studentIds = new Set();
  for (const student of source.siswa) {
    if (!validId(student.id) || studentIds.has(student.id) || !String(student.nis || '').trim() || !String(student.nama || '').trim()) throw new Error('Identitas siswa untuk arsip tidak valid.');
    studentIds.add(student.id);
  }
  const gradeKeys = new Set();
  for (const grade of source.nilai) {
    const key = `${grade.siswa_id}:${grade.mapel_kode}`;
    if (!studentIds.has(grade.siswa_id) || !grade.mapel_kode || gradeKeys.has(key) || (grade.nilai != null && (typeof grade.nilai !== 'number' || !Number.isFinite(grade.nilai)))) throw new Error('Nilai siswa untuk arsip tidak valid.');
    gradeKeys.add(key);
  }
  const supportIds = new Set();
  for (const row of source.pendukung) {
    if (!studentIds.has(row.siswa_id) || supportIds.has(row.siswa_id) || !row.data || typeof row.data !== 'object' || Array.isArray(row.data)) throw new Error('Data pendukung untuk arsip tidak valid.');
    supportIds.add(row.siswa_id);
  }
  const subjects = activeLegerSubjects(readSubjectCatalog(source.katalog.items));
  const classInfo = { id:source.rombel, nama:source.rombel, wali:source.wali.nama };
  const schoolSettings = { ...source.pengaturan.data, tahunAjaran:source.tahun_ajaran, semester:source.semester };
  const waliReportSettings = { [source.rombel]: { owner:source.wali.nama.trim().toLowerCase(), nipy:source.wali.nipy, signature:source.wali.tanda_tangan } };
  const students = source.siswa.map(item => {
    const grades = Object.fromEntries(source.nilai.filter(grade => grade.siswa_id === item.id).map(grade => [grade.mapel_kode, grade.nilai ?? '']));
    const support = structuredClone(source.pendukung.find(row => row.siswa_id === item.id)?.data || {});
    const { total, avg, countFilled } = hitungStatistikSiswa(grades, subjects);
    return { id:item.id, nis:item.nis, nisn:item.nisn, nama:item.nama, lp:item.lp, kelas:source.rombel, namaOrangTua:item.nama_orang_tua || '', pengembanganDiri:support.pengembanganDiri, akhlak:support.akhlak, absensi:support.absensi, catatanWali:support.catatanWali, grades, totalNilai:total, rataRata:avg, countFilled };
  });
  return { subjects, classInfo, schoolSettings, waliReportSettings, students:hitungRankingLeger(students) };
}
