import test from 'node:test';
import assert from 'node:assert/strict';
import { quickSearch } from '../src/lib/quickSearch.js';

const classes = [{id:'7A',nama:'7A'},{id:'7B',nama:'7B'}];
const rosters = {'7A':[{id:1,nis:'0001',nisn:'001',nama:'Siswa Uji A'}]};
const subjects = [{key:'ipa',name:'Sains Uji',short:'IPA'},{key:'ips',name:'Sosial Uji',short:'IPS'}];

test('Admin menemukan siswa dengan NISN, kelas dan mapel dari data yang dimuat', () => {
  const user={role:'admin'};
  assert.equal(quickSearch('001',user,classes,rosters,subjects)[0].label,'Siswa Uji A');
  assert.equal(quickSearch('7b',user,classes,rosters,subjects)[0].label,'Kelas 7B');
  assert.equal(quickSearch('sains',user,classes,rosters,subjects)[0].label,'Sains Uji');
});

test('Superadmin memiliki cakupan pencarian administratif yang sama', () => {
  const user = { role: 'superadmin' };
  assert.equal(quickSearch('7b', user, classes, rosters, subjects)[0].label, 'Kelas 7B');
  assert.equal(quickSearch('001', user, classes, rosters, subjects)[0].label, 'Siswa Uji A');
});

test('Guru hanya melihat rombel yang dimuat dan mapel yang diampu', () => {
  const user={role:'gurumapel',assignments:[{classId:'7A',subjectKey:'ipa'}]};
  assert.equal(quickSearch('7b',user,classes,rosters,subjects).length,0);
  assert.equal(quickSearch('sosial',user,classes,rosters,subjects).length,0);
  assert.equal(quickSearch('sains',user,classes,rosters,subjects)[0].label,'Sains Uji');
  assert.equal(quickSearch('',user,classes,rosters,subjects).length,0);
});

test('Wali hanya menemukan siswa dari daftar rombel yang tersedia pada sesi', () => {
  const user={role:'walikelas',kelasWali:'7A'};
  assert.equal(quickSearch('7b',user,classes,rosters,subjects).length,0);
  assert.equal(quickSearch('siswa uji',user,classes,rosters,subjects)[0].label,'Siswa Uji A');
  assert.deepEqual(quickSearch('siswa',null,classes,rosters,subjects),[]);
});
