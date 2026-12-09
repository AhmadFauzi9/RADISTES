import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardClassStatistics, dashboardTaughtTotals } from '../src/lib/dashboardStatistics.js';

test('ringkasan kelas memasukkan nilai nol dan mengecualikan siswa yang belum bernilai', () => {
  const subjects = [{ key: 'ipa' }];
  assert.deepEqual(dashboardClassStatistics([
    { grades: { ipa: 0 } }, { grades: { ipa: 80 } }, { grades: {} },
  ], subjects), { average: '40.0', highest: '80.0', lowest: '0.0' });
  assert.deepEqual(dashboardClassStatistics([{ grades: {} }], subjects),
    { average: '—', highest: '—', lowest: '—' });
});

test('beberapa mapel dalam satu rombel tidak menggandakan kelas dan siswa', () => {
  const assignments = [{classId:'7A',subjectKey:'ipa'}, {classId:'7A',subjectKey:'mat'}, {classId:'7B',subjectKey:'ipa'}];
  assert.deepEqual(dashboardTaughtTotals(assignments, {'7A':[{id:1},{id:2}], '7B':[{id:3}]}), {classes:2, students:3});
  assert.deepEqual(dashboardTaughtTotals([], {}), {classes:0, students:0});
});
