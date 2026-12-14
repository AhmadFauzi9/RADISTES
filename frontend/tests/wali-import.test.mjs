import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWaliImportClass, readWaliImportRows, waliTemplateRows } from '../src/lib/waliImport.js';

test('template wali mengambil data penugasan yang diberikan dan melewati kelas kosong', () => {
  const classes = [{ id: '7A', nama: '7A', wali: 'Wali Uji', telp: '0812' }, { id: '7B', nama: '7B', wali: '', telp: '' }];
  const rows = waliTemplateRows(classes);
  assert.deepEqual(rows, [['KELAS', 'WALI KELAS', 'NO TELPON'], ['7A', 'Wali Uji', '0812'], ['7B', '', '']]);
  assert.deepEqual(readWaliImportRows(rows, {start:1,kelas:0,wali:1,telp:2}, classes.map(item => item.id)), {items:[{row:2,kelas:'7A',wali:'Wali Uji',telp:'0812'}],errors:[]});
});

test('impor menandai kelas asing dan kosong tanpa membuang penugasan secara diam-diam', () => {
  const rows = [['KELAS','WALI','TELP'], ['7A','Wali Uji','0812'], ['7Z','Guru Uji',''], ['', 'Guru Lain',''], ['7B','','']];
  const result = readWaliImportRows(rows, {start:1,kelas:0,wali:1,telp:2}, ['7A','7B']);
  assert.deepEqual(result.items, [{row:2,kelas:'7A',wali:'Wali Uji',telp:'0812'}]);
  assert.deepEqual(result.errors.map(item => item.row), [3,4]);
  assert.match(result.errors[0].message, /7Z/);
});

test('baris template tanpa wali dilewati, kelas dinormalisasi, nomor tetap teks', () => {
  const result = readWaliImportRows([['7B','',''],[' 7a ',' Guru Uji ', ' 0812 ']], {start:0,kelas:0,wali:1,telp:2}, ['7A','7B']);
  assert.deepEqual(result, {items:[{row:2,kelas:'7A',wali:'Guru Uji',telp:'0812'}],errors:[]});
});

test('nomor kosong tetap kosong untuk menghapus nomor yang tersimpan', () => {
  const result = readWaliImportRows([['7A', 'Wali Uji', '']], {start:0,kelas:0,wali:1,telp:2}, ['7A']);
  assert.deepEqual(result.items, [{row:1,kelas:'7A', wali:'Wali Uji', telp:''}]);
});

test('kelas ganda dilaporkan agar baris lain tetap dapat diperiksa', () => {
  const result = readWaliImportRows([['7A','Guru Pertama',''],['7A','Guru Kedua',''],['7B','Guru Lain','']], {start:0,kelas:0,wali:1,telp:2}, ['7A','7B']);
  assert.deepEqual(result.items.map(item => item.kelas), ['7B']);
  assert.deepEqual(result.errors.map(item => item.row), [1, 2]);
  assert.match(result.errors[0].message, /7A.*baris 1, 2/);
});

test('angka Arab dan Romawi serta pemisah kelas dinormalisasi', () => {
  for (const value of ['7A', '7-A', 'VII A', 'VII-A', 'VIIA', ' vii - a ', '7.A', '7_A', '7/A', 'VII–A', 'ＫＥＬＡＳ ７Ａ']) {
    assert.equal(normalizeWaliImportClass(value), '7A', value);
    const result = readWaliImportRows([[value, 'Guru Uji', '0812']], { start: 0, kelas: 0, wali: 1, telp: 2 }, ['7A']);
    assert.deepEqual(result.items, [{ row: 1, kelas: '7A', wali: 'Guru Uji', telp: '0812' }]);
    assert.equal(result.errors.length, 0);
  }
  assert.equal(normalizeWaliImportClass('VIII-B'), '8B');
  assert.equal(normalizeWaliImportClass('IX Z'), '9Z');
});

test('variasi penulisan kelas sama tetap dianggap duplikat, kelas lain dapat lanjut', () => {
  const result = readWaliImportRows([['VII-A', 'Guru A', ''], ['7 A', 'Guru B', ''], ['VIII B', 'Guru C', '']], { start: 0, kelas: 0, wali: 1, telp: 2 }, ['7A', '8B']);
  assert.deepEqual(result.items.map(row => row.kelas), ['8B']);
  assert.deepEqual(result.errors.map(row => row.row), [1, 2]);
  assert.match(result.errors[0].message, /7A.*baris 1, 2/);
});

test('format ambigu tidak ditebak dan kelas tetap harus terdaftar', () => {
  for (const value of ['7AA', 'VII', '7A/7B', '10A', 'IV-A', '7A Unggulan']) {
    const result = readWaliImportRows([[value, 'Guru Uji', '']], { start: 0, kelas: 0, wali: 1, telp: 2 }, ['7A']);
    assert.equal(result.items.length, 0);
    assert.match(result.errors[0].message, /Format kelas/);
    assert.ok(result.errors[0].message.includes(value));
  }
  const result = readWaliImportRows([['IX-A', 'Guru Uji', '']], { start: 0, kelas: 0, wali: 1, telp: 2 }, ['7A']);
  assert.match(result.errors[0].message, /Kelas 9A tidak ada di master kelas/);
});
