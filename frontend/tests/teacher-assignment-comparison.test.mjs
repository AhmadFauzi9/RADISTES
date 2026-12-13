import test from 'node:test';
import assert from 'node:assert/strict';
import { teacherAssignmentComparison, teacherComparisonCurrent } from '../src/lib/teacherAssignmentComparison.mjs';

test('perbandingan mempertahankan pilihan dan memisahkan mapel yang dipilih', () => {
  const teacher = {assignments:[{subjectKey:'MTK',classId:'7B'},{subjectKey:'IPA',classId:'8A'},{subjectKey:'MTK',classId:'7A'}]};
  assert.deepEqual(teacherAssignmentComparison(teacher,'MTK',['7C','7A']).latestClasses,['7A','7B']);
  assert.deepEqual(teacherAssignmentComparison(teacher,'MTK',['7C','7A']).chosenClasses,['7A','7C']);
});

test('perbandingan ditolak jika sesi, isian, daftar, atau guru berubah', () => {
  const list=[], form={classIds:['7A']}, teacher={id:1};
  const comparison={scope:'akun/periode',form:JSON.stringify(form),list,teacher,latestClasses:['7A']};
  assert.equal(teacherComparisonCurrent(comparison,'akun/periode',form,list),true);
  assert.equal(teacherComparisonCurrent(comparison,'lain',form,list),false);
  assert.equal(teacherComparisonCurrent(comparison,'akun/periode',{classIds:['7B']},list),false);
  assert.equal(teacherComparisonCurrent(comparison,'akun/periode',form,[]),false);
  assert.equal(teacherComparisonCurrent({...comparison,teacher:null},'akun/periode',form,list),false);
  assert.equal(teacherComparisonCurrent({...comparison,latestClasses:[]},'akun/periode',form,list),false);
});
