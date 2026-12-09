import test from 'node:test';
import assert from 'node:assert/strict';
import { newSubjectId, setSubjectActive } from '../src/lib/subjectCatalog.js';

test('identitas mapel baru terpisah dari kode dan sesuai format server', () => {
  const id = newSubjectId({ getRandomValues(bytes) { bytes.fill(15); return bytes; } });
  assert.match(id, /^mapel-[0-9a-f]{32}$/);
  assert.throws(() => newSubjectId({}), /identitas mata pelajaran/);
});

test('mengaktifkan submapel baru menonaktifkan induk tanpa mengubah mapel lain', () => {
  const rows = [
    { id:'induk', parentId:'', active:true },
    { id:'lain', parentId:'', active:true },
    { id:'baru', parentId:'induk', active:true },
  ];
  const result = setSubjectActive(rows, 'baru', true);
  assert.equal(result.find(item => item.id === 'induk').active, false);
  assert.equal(result.find(item => item.id === 'baru').active, true);
  assert.equal(result.find(item => item.id === 'lain').active, true);
});
