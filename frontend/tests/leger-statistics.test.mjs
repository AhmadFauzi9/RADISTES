import test from 'node:test';
import assert from 'node:assert/strict';
import { hitungStatistikSiswa, hitungRankingLeger } from '../src/lib/masterData.js';
import { gradeSummary, topClassStudents, topSubjectStudents } from '../src/lib/teaching.js';

test('statistik memperhitungkan nol, nilai kosong, pembulatan, dan mapel aktif', () => {
  const subjects = [{ key: 'ipa' }, { key: 'mat' }];
  assert.deepEqual(hitungStatistikSiswa({ ipa: 0, mat: '75,5', ips: 100 }, subjects), {
    total: 76, avg: 38, countFilled: 2, totalMapel: 2, isComplete: true,
  });
  assert.deepEqual(hitungStatistikSiswa({ ipa: 0, mat: '' }, subjects), {
    total: 0, avg: 0, countFilled: 1, totalMapel: 2, isComplete: false,
  });
});

test('peringkat seri mengikuti urutan masukan sesuai perilaku saat ini', () => {
  const rows = [{ id: 1, totalNilai: 80, rataRata: 80 }, { id: 2, totalNilai: 80, rataRata: 80 }, { id: 3, totalNilai: 90, rataRata: 90 }];
  assert.deepEqual(hitungRankingLeger(rows).map(row => row.ranking), [2, 3, 1]);
});

test('siswa tanpa nilai tidak mendahului siswa yang memperoleh nilai nol', () => {
  const rows = [
    { id: 1, totalNilai: 0, rataRata: 0, countFilled: 0 },
    { id: 2, totalNilai: 0, rataRata: 0, countFilled: 1 },
    { id: 3, totalNilai: 75, rataRata: 75, countFilled: 1 },
  ];
  assert.deepEqual(hitungRankingLeger(rows).map(row => row.ranking), [null, 2, 1]);
});

test('nilai terbaik dan ringkasan mapel memasukkan nol dan mengabaikan nilai kosong', () => {
  const students = [{ nis: '001', grades: {} }, { nis: '002', grades: { ipa: 0 } }, { nis: '003', grades: { ipa: 80 } }];
  assert.deepEqual(topSubjectStudents(students, 'ipa').map(student => [student.nis, student.score]), [['003', 80], ['002', 0]]);
  assert.deepEqual(gradeSummary(students, ['ipa']), { completion: 67, average: '40.0', range: '0–80', ready: false });
});

test('peringkat wali mengikuti jumlah Leger, berbeda dari juara satu mapel', () => {
  const subjects = [{ key: 'mat' }, { key: 'ipa' }, { key: 'bahasa' }];
  const data = [
    { nis: 'UJI-01', grades: { mat: 65, ipa: 80, bahasa: 80 } },
    { nis: 'UJI-02', grades: { mat: 77, ipa: 85, bahasa: 85 } },
    { nis: 'UJI-03', grades: { mat: 80 } },
    { nis: 'UJI-04', grades: {} },
  ];
  const ranked = hitungRankingLeger(data.map(student => {
    const stats = hitungStatistikSiswa(student.grades, subjects);
    return { ...student, totalNilai: stats.total, rataRata: stats.avg, countFilled: stats.countFilled };
  }));
  assert.deepEqual(topClassStudents(ranked).map(student => [student.nis, student.ranking]), [['UJI-02', 1], ['UJI-01', 2], ['UJI-03', 3]]);
  assert.equal(topSubjectStudents(ranked, 'mat')[0].nis, 'UJI-03');
  assert.deepEqual(ranked.map(student => student.nis), data.map(student => student.nis));
});

test('peringkat kelas memakai urutan Leger yang sama untuk nilai seri dan siswa tanpa nilai', () => {
  const ranked = hitungRankingLeger([
    { nis: 'UJI-01', totalNilai: 150, rataRata: 75, countFilled: 2 },
    { nis: 'UJI-02', totalNilai: 150, rataRata: 75, countFilled: 2 },
    { nis: 'UJI-03', totalNilai: 0, rataRata: 0, countFilled: 0 },
    { nis: 'UJI-04', totalNilai: 0, rataRata: 0, countFilled: 1 },
  ]);
  assert.deepEqual(topClassStudents([...ranked].reverse()).map(student => [student.nis, student.ranking]), [['UJI-01', 1], ['UJI-02', 2], ['UJI-04', 3]]);
  assert.deepEqual(topClassStudents([]), []);
});
