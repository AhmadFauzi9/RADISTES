import test from 'node:test';
import assert from 'node:assert/strict';
import { studentEditExpectation } from '../src/lib/studentEditExpectation.mjs';

test('data awal terpisah dari isian baru dan sesuai hak edit', () => {
  const student = {nama:'Siswa Uji', lp:'L', keterangan:'Aktif', biodata:{tempatLahir:'Kota Uji', tanggalLahir:'', namaOrangTua:'Orang Tua'}};
  const admin = studentEditExpectation(student, true);
  const wali = studentEditExpectation(student, false);
  student.biodata.tempatLahir = 'Berubah'; student.nama = 'Nama Baru';
  assert.equal(admin.biodata.tempat_lahir, 'Kota Uji');
  assert.equal(admin.identitas.nama, 'Siswa Uji');
  assert.equal(wali.identitas, undefined);
  assert.equal(studentEditExpectation(student, true, false).biodata, undefined);
});
