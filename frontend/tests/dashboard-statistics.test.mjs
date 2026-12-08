import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardClassStatistics } from '../src/lib/dashboardStatistics.js';

test('ringkasan kelas memasukkan nilai nol dan mengecualikan siswa yang belum bernilai', () => {
  const subjects = [{ key: 'ipa' }];
  assert.deepEqual(dashboardClassStatistics([
    { grades: { ipa: 0 } }, { grades: { ipa: 80 } }, { grades: {} },
  ], subjects), { average: '40.0', highest: '80.0', lowest: '0.0' });
  assert.deepEqual(dashboardClassStatistics([{ grades: {} }], subjects),
    { average: '—', highest: '—', lowest: '—' });
});
