import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = (await readFile(new URL('../src/lib/teacherAssignmentWorkbook.js', import.meta.url), 'utf8')).replace(/^import .*;\r?\n/, '');
const { findAssignmentSubject } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('kode SBP pada template lama menunjuk SBK yang sama dengan Leger', () => {
  const arts = {key:'seni',name:'Seni Budaya Keterampilan',short:'SBK'};
  const subjects = [arts, {key:'prakarya',name:'Prakarya',short:'PKY'}];
  assert.equal(findAssignmentSubject(subjects,'SBP',true),arts);
  assert.equal(findAssignmentSubject(subjects,'SBK',true),arts);
  assert.equal(findAssignmentSubject(subjects,'BINDO',true),undefined);
  assert.equal(findAssignmentSubject(subjects,'BM',true),undefined);
  assert.equal(findAssignmentSubject([{key:'seni',short:'SBP',name:'Lama'}],'SBK',true)?.key,'seni');
});

test('kode eksplisit master didahulukan dan kode lain tidak ditebak', () => {
  const explicit = {key:'custom',short:'SBP',name:'Pilihan sekolah'};
  const arts = {key:'seni',short:'SBK',name:'Seni Budaya Keterampilan'};
  assert.equal(findAssignmentSubject([explicit,arts],'SBP',true),explicit);
  assert.equal(findAssignmentSubject([{key:'prakarya',short:'PKY',name:'Prakarya'}],'SBP',true),undefined);
});
