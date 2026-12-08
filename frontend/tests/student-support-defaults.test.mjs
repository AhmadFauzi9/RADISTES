import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeStudentRosters } from '../src/lib/studentRoster.js';

test('absensi yang belum tersedia tetap kosong, sedangkan nol tersimpan tetap nol', () => {
  const lists = [{ kode_rombel:'7A', siswa:[{id:1,nis:'001',nama:'Siswa Uji'},{id:2,nis:'002',nama:'Siswa Dua'}] }];
  const ledgers = [{ nilai:[], pendukung:[{siswa_id:2,data:{absensi:{sakit:0,izin:null,alpa:2}}}] }];
  const result = mergeStudentRosters(lists, {}, ledgers)['7A'];
  assert.deepEqual(result[0].absensi, {sakit:null,izin:null,alpa:null});
  assert.deepEqual(result[1].absensi, {sakit:0,izin:null,alpa:2});
});
