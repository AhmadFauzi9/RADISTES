import test from 'node:test';
import assert from 'node:assert/strict';
import { readWaliImportRows } from '../src/lib/waliImport.js';

test('impor menandai kelas asing dan kosong tanpa membuang penugasan secara diam-diam', () => {
  const rows = [['KELAS','WALI','TELP'], ['7A','Wali Uji','0812'], ['7Z','Guru Uji',''], ['', 'Guru Lain',''], ['7B','','']];
  const result = readWaliImportRows(rows, {start:1,kelas:0,wali:1,telp:2}, ['7A','7B']);
  assert.deepEqual(result.items, [{kelas:'7A',wali:'Wali Uji',telp:'0812'}]);
  assert.deepEqual(result.errors.map(item => item.row), [3,4]);
  assert.match(result.errors[0].message, /7Z/);
});

test('baris template tanpa wali dilewati, kelas dinormalisasi, nomor tetap teks', () => {
  const result = readWaliImportRows([['7B','',''],[' 7a ',' Guru Uji ', ' 0812 ']], {start:0,kelas:0,wali:1,telp:2}, ['7A','7B']);
  assert.deepEqual(result, {items:[{kelas:'7A',wali:'Guru Uji',telp:'0812'}],errors:[]});
});

test('nomor kosong tetap kosong untuk menghapus nomor yang tersimpan', () => {
  const result = readWaliImportRows([['7A', 'Wali Uji', '']], {start:0,kelas:0,wali:1,telp:2}, ['7A']);
  assert.deepEqual(result.items, [{kelas:'7A', wali:'Wali Uji', telp:''}]);
});
