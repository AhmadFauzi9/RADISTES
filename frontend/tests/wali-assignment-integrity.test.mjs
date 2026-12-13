import test from 'node:test';
import assert from 'node:assert/strict';
import { activeWaliClass, duplicateWaliAssignments } from '../src/lib/waliAssignmentIntegrity.mjs';

test('penugasan lama yang ganda ditampilkan berdasarkan identitas guru', () => {
  const rows = [
    {kode:'7A',kode_guru:'a',wali:'Guru Sama'},
    {kode:'7B',kode_guru:'b',wali:'Guru Sama'},
    {kode:'7C',kode_guru:'a',wali:'Guru Sama'},
    {kode:'7D',kode_guru:null,wali:null},
  ];
  assert.deepEqual(duplicateWaliAssignments(rows), [{kode:'a',nama:'Guru Sama',kelas:['7A','7C']}]);
});

test('kelas Wali tidak dipilih jika penugasan periode kosong atau ganda', () => {
  assert.equal(activeWaliClass([]), null);
  assert.equal(activeWaliClass([{kode:'7A'}]), '7A');
  assert.equal(activeWaliClass([{kode:'7A'},{kode:'7B'}]), null);
});
