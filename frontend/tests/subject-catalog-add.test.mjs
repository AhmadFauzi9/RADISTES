import test from 'node:test';
import assert from 'node:assert/strict';
import { newSubjectId, setSubjectActive, readSubjectCatalog, isSubjectActive, activeLegerSubjects } from '../src/lib/subjectCatalog.js';

test('katalog bawaan memakai empat submapel agama dan tidak menggandakan induk PAI di Leger', () => {
  const catalog=readSubjectCatalog();
  const subjects=activeLegerSubjects(catalog);
  for(const id of ['aqidah','qurdist','fiqih','ski']) assert.ok(subjects.some(item=>item.key===id),id);
  assert.equal(subjects.some(item=>item.key==='pai'),false);
  for(const subject of catalog.filter(isSubjectActive)) assert.equal(catalog.some(parent=>parent.id===subject.parentId && isSubjectActive(parent)),false,'induk dan submapel tidak boleh sama-sama aktif');
  const saved=setSubjectActive(catalog,'pai',true);
  assert.deepEqual(activeLegerSubjects(readSubjectCatalog(saved)).filter(item=>['pai','aqidah','qurdist','fiqih','ski'].includes(item.key)).map(item=>item.key),['pai'],'pilihan Admin yang telah disimpan tetap diikuti');
});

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
