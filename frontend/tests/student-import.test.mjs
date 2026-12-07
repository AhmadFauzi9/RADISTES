import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const XLSX = require('xlsx');
const source = (await readFile(new URL('../src/lib/studentImportWorkbook.js', import.meta.url), 'utf8')).replace("import { createExcelTemplate, downloadExcelWorkbook } from './excelTemplate';", '');
const { readStudentImportRows, validateStudentImportRows } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('membaca NIS sebagai teks dan mempertahankan nomor baris', () => {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([['NIS','NISN','Nama Siswa','Jenis Kelamin','Kelas','Keterangan'], ['00001','00123','Siswa Uji','l','7a','']]);
  XLSX.utils.book_append_sheet(workbook, sheet, 'Data Siswa');
  const rows = readStudentImportRows(XLSX, XLSX.write(workbook, {type:'buffer',bookType:'xlsx'}));
  assert.deepEqual(rows, [{row_number:2,nis:'00001',nisn:'00123',nama:'Siswa Uji',lp:'L',rombel:'7A',keterangan:''}]);
  assert.equal(validateStudentImportRows(rows, ['7A'])[0].error, '');
});

test('pratinjau menandai duplikasi dan kelas yang tidak tersedia', () => {
  const base = {nis:'00001',nisn:'123',nama:'Siswa',lp:'L',rombel:'7A',keterangan:''};
  const rows = validateStudentImportRows([base, {...base}, {...base, nis:'00002',nisn:'456',rombel:'9Z'}], ['7A']);
  assert.match(rows[1].error, /NIS ganda/);
  assert.match(rows[2].error, /kelas/);
});

test('angka NIS yang terlalu panjang tidak dipakai sebagai identitas', () => {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([['NIS','NISN','Nama Siswa','Jenis Kelamin','Kelas','Keterangan'], [1234567890123456,'','Siswa Uji','L','7A','']]);
  XLSX.utils.book_append_sheet(workbook, sheet, 'Data Siswa');
  const rows = readStudentImportRows(XLSX, XLSX.write(workbook, {type:'buffer',bookType:'xlsx'}));
  assert.equal(rows[0].nis, '');
  assert.match(validateStudentImportRows(rows, ['7A'])[0].error, /Masukkan ulang/);
});

test('file presensi membaca beberapa kelas dan tidak menebak jenis kelamin', () => {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ['PRESENSI SISWA'], ['Kelas / Bag : VII A', '', '', 'Tahun Pelajaran 2026 - 2027'],
    ['Nomor', '', 'NAMA'], ['URT', 'INDUK'], [1, '00001', 'Siswa Satu'], [2, '', 'Siswa Tanpa NIS'],
    ['Jumlah Absen'], ['PRESENSI SISWA'], ['Kelas / Bag : VIII B', '', '', 'Tahun Pelajaran 2026 - 2027'],
    ['Nomor', '', 'NAMA'], ['URT', 'INDUK'], [1, '00002', 'Siswa Dua'],
  ]);
  XLSX.utils.book_append_sheet(workbook, sheet, 'Presensi');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['NO','KELAS','WALI KELAS'],[1,'7A','Guru']]), 'WALI KELAS');
  const rows = readStudentImportRows(XLSX, XLSX.write(workbook, {type:'buffer',bookType:'xlsx'}));
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map(row => row.rombel), ['7A','7A','8B']);
  assert.deepEqual(rows.map(row => row.source_row), [5,6,12]);
  assert.equal(rows[0].nis, '00001');
  assert.equal(rows[0].source_year, '2026/2027');
  assert.equal(rows[0].lp, '');
  assert.equal(validateStudentImportRows(rows, ['7A','8B'], '2026/2027')[0].error, '');
  assert.match(validateStudentImportRows(rows, ['7A','8B'], '2026/2027')[1].error, /NIS/);
  assert.match(validateStudentImportRows(rows, ['7A','8B'], '2027/2028')[0].error, /Tahun file/);
});

test('file dengan lebih dari 1000 siswa dapat dibaca', () => {
  const workbook = XLSX.utils.book_new();
  const rows = [['NIS','NISN','Nama Siswa','Jenis Kelamin','Kelas','Keterangan'], ...Array.from({length: 1002}, (_, i) => [String(i + 1),'',`Siswa ${i + 1}`,'','7A',''])];
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), 'Data Siswa');
  assert.equal(readStudentImportRows(XLSX, XLSX.write(workbook, {type:'buffer',bookType:'xlsx'})).length, 1002);
});
