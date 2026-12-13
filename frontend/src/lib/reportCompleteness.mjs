import { subjectGrade } from './masterData.js';

export const reportSupportGroups = [
  { key: 'wajibPengembanganDiri', label: 'Pengembangan diri' },
  { key: 'wajibAkhlak', label: 'Akhlak dan kepribadian' },
  { key: 'wajibAbsensi', label: 'Ketidakhadiran' },
  { key: 'wajibCatatanWali', label: 'Catatan wali' },
];

const filled = value => value !== null && value !== undefined && String(value).trim() !== '';
const predikat = value => /^[A-Z][+-]?(?=$|\s|\()/u.test(String(value ?? '').trim().toUpperCase());

export function reportSupportMissing(students, settings, subjects = []) {
  return students.flatMap(student => {
    const missing = [];
    for (const subject of subjects) {
      const score = subjectGrade(student.grades, subject.key);
      if (score === '' || !Number.isFinite(score) || score <= 0 || score > 100) {
        missing.push({ key: 'nilaiMapel', field: `Nilai ${subject.name || subject.key}`, required: true });
      }
    }
    const add = (key, field, absent) => { if (absent) missing.push({ key, field, required: settings?.[key] === 'true' }); };
    add('wajibPengembanganDiri', 'Jenis pengembangan diri', !filled(student.pengembanganDiri?.jenis));
    add('wajibPengembanganDiri', 'Predikat pengembangan diri', !predikat(student.pengembanganDiri?.nilai));
    add('wajibAkhlak', 'Kelakuan', !filled(student.akhlak?.kelakuan?.ket));
    add('wajibAkhlak', 'Kerajinan', !filled(student.akhlak?.kerajinan?.ket));
    add('wajibAkhlak', 'Kerapian', !filled(student.akhlak?.kerapian?.ket));
    add('wajibAbsensi', 'Sakit', !filled(student.absensi?.sakit));
    add('wajibAbsensi', 'Izin', !filled(student.absensi?.izin));
    add('wajibAbsensi', 'Tanpa keterangan', !filled(student.absensi?.alpa));
    add('wajibCatatanWali', 'Catatan wali', !filled(student.catatanWali));
    return missing.length ? [{ nis: student.nis, nama: student.nama, kelas: student.studentClassId || '', missing }] : [];
  });
}

function supportFingerprint(student) {
  const text = value => value == null ? '' : String(value);
  return JSON.stringify([
    text(student.pengembanganDiri?.jenis), text(student.pengembanganDiri?.nilai), text(student.pengembanganDiri?.keterangan),
    text(student.akhlak?.kelakuan?.ket), text(student.akhlak?.kerajinan?.ket), text(student.akhlak?.kerapian?.ket),
    text(student.absensi?.sakit), text(student.absensi?.izin), text(student.absensi?.alpa), text(student.catatanWali),
  ]);
}

// Fail closed if another session changed the policy or report support while
// the current page was open. Read only classes the current account can access.
export async function verifyReportSupportCurrent({ students, settings, subjects = [], periodId, classIds, readSettings, readLedger }) {
  if (!periodId || !students.length) throw new Error('Konteks raport belum tersedia. Muat ulang data.');
  const classes = [...new Set(students.map(item => item.studentClassId || item.kelas))];
  if (classes.some(key => !key || !classIds?.[key])) throw new Error('Kelas raport belum tersedia. Muat ulang data.');
  const [serverSettings, ...ledgers] = await Promise.all([readSettings(), ...classes.map(key => readLedger(classIds[key], periodId))]);
  if (!serverSettings?.data || reportSupportGroups.some(group => (settings?.[group.key] === 'true') !== (serverSettings.data[group.key] === 'true'))) {
    throw new Error('Pengaturan kewajiban berubah. Muat ulang data raport sebelum melanjutkan.');
  }
  for (const student of students) {
    const key = student.studentClassId || student.kelas;
    const ledger = ledgers[classes.indexOf(key)];
    if (!Array.isArray(ledger?.pendukung)) throw new Error('Data pendukung belum dapat diperiksa. Coba lagi.');
    const server = ledger.pendukung.find(item => item.siswa_id === student.id)?.data || {};
    if (supportFingerprint(student) !== supportFingerprint(server)) throw new Error(`Data pendukung NIS ${student.nis} berubah. Muat ulang data raport sebelum melanjutkan.`);
    if (subjects.length) {
      if (!Array.isArray(ledger.nilai)) throw new Error('Nilai raport belum dapat diperiksa. Coba lagi.');
      const grades = Object.fromEntries(ledger.nilai.filter(item => item.siswa_id === student.id).map(item => [item.mapel_kode, item.nilai]));
      for (const subject of subjects) {
        if (subjectGrade(student.grades, subject.key) !== subjectGrade(grades, subject.key)) {
          throw new Error(`Nilai ${subject.name || subject.key} untuk NIS ${student.nis} berubah. Muat ulang data raport sebelum melanjutkan.`);
        }
      }
    }
  }
}
