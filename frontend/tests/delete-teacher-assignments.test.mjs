import test from 'node:test';
import assert from 'node:assert/strict';
import {deleteTeacherAssignments, isUncertainTeacherMutation} from '../src/lib/deleteTeacherAssignments.js';

test('hasil perubahan guru membedakan penolakan pasti dari respons tidak pasti', () => {
  for (const status of [400,403,409,422]) assert.equal(isUncertainTeacherMutation({status}), false);
  for (const status of [undefined,408,500,503]) assert.equal(isUncertainTeacherMutation({status}), true);
});

test('penolakan yang pasti tidak menghalangi penugasan lain', async () => {
  const called=[];
  const result=await deleteTeacherAssignments([{id:1},{id:2},{id:3}],async id=>{called.push(id);if(id===2)throw Object.assign(new Error('Ditolak'),{status:422});});
  assert.deepEqual(called,[1,2,3]); assert.equal(result.deleted,2); assert.deepEqual(result.failed.map(item=>item.id),[2]); assert.equal(result.uncertain,null);
});

test('hasil yang belum pasti menghentikan kiriman berikutnya', async () => {
  for (const status of [undefined,408,500]) {
    const called=[];
    const result=await deleteTeacherAssignments([{id:1},{id:2},{id:3}],async id=>{called.push(id);if(id===2)throw Object.assign(new Error('Terputus'),{status});});
    assert.deepEqual(called,[1,2]); assert.equal(result.deleted,1); assert.equal(result.uncertain.id,2); assert.deepEqual(result.unprocessed.map(item=>item.id),[3]);
  }
});

test('penolakan sebelum gangguan tetap dicatat bersama hasil lain', async () => {
  const called=[];
  const result=await deleteTeacherAssignments([{id:1},{id:2},{id:3},{id:4}],async id=>{
    called.push(id);
    if(id===2) throw Object.assign(new Error('Ditolak'),{status:422});
    if(id===3) throw Object.assign(new Error('Terputus'),{status:500});
  });
  assert.deepEqual(called,[1,2,3]);
  assert.equal(result.deleted,1); assert.deepEqual(result.failed.map(item=>item.id),[2]);
  assert.equal(result.uncertain.id,3); assert.deepEqual(result.unprocessed.map(item=>item.id),[4]);
});
