import test from 'node:test';
import assert from 'node:assert/strict';
import { compareWaliAssignments, comparisonIsCurrent } from '../src/lib/waliComparison.mjs';

test('membandingkan tiap kelas tanpa mengubah isian dan menandai kelas hilang', () => {
  const proposed = [{ rombel: '7A', nama: 'Budi', telepon: '01' }, { rombel: '7B', nama: 'Rina', telepon: '' }];
  const latest = [{ kode: '7A', wali: 'Siti', telepon: '02' }];
  const result = compareWaliAssignments(proposed, latest);
  assert.deepEqual(result[0], { rombel: '7A', currentName: 'Siti', currentPhone: '02', proposedName: 'Budi', proposedPhone: '01', missing: false });
  assert.equal(result[1].missing, true);
  assert.equal(proposed[0].nama, 'Budi');
});

test('perbandingan lama ditolak jika konteks, isian, atau daftar berubah', () => {
  const classes = [{ kode: '7A' }];
  const comparison = { scope: 'admin-a:ganjil', contents: 'pilihan-a', listAtFetch: classes, rows: [{ missing: false }] };
  assert.equal(comparisonIsCurrent(comparison, 'admin-a:ganjil', 'pilihan-a', classes), true);
  assert.equal(comparisonIsCurrent(comparison, 'admin-b:ganjil', 'pilihan-a', classes), false);
  assert.equal(comparisonIsCurrent(comparison, 'admin-a:ganjil', 'pilihan-b', classes), false);
  assert.equal(comparisonIsCurrent(comparison, 'admin-a:ganjil', 'pilihan-a', [...classes]), false);
  assert.equal(comparisonIsCurrent({ ...comparison, rows: [{ missing: true }] }, 'admin-a:ganjil', 'pilihan-a', classes), false);
});
