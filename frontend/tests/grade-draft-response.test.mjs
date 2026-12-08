import test from 'node:test';
import assert from 'node:assert/strict';
import { applySavedDraft, gradeDraftKey } from '../src/lib/gradeDraftStorage.js';

test('respons draft lama tidak menggantikan kelas atau mapel yang baru dimuat', () => {
  const oldKey = gradeDraftKey('guru', '2026/2027', 'GANJIL', '7A', 'IPA');
  const classKey = gradeDraftKey('guru', '2026/2027', 'GANJIL', '7B', 'IPA');
  const subjectKey = gradeDraftKey('guru', '2026/2027', 'GANJIL', '7A', 'MTK');
  for (const key of [classKey, subjectKey]) {
    const displayed = { key, grades: { '001': 80 }, revision: 3 };
    assert.equal(applySavedDraft(displayed, oldKey, { '001': 50 }, 2), displayed);
  }
  assert.equal(applySavedDraft(null, oldKey, {}, 2), null);
});

test('respons draft yang masih ditampilkan memperbarui nilai dan revisi', () => {
  const displayed = { key: '7A', grades: { '001': 50 }, revision: 1 };
  assert.deepEqual(applySavedDraft(displayed, '7A', { '001': 75 }, 2), {
    key: '7A', grades: { '001': 75 }, revision: 2,
  });
});
