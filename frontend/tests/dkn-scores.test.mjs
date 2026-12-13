import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateDknAverage, dknAverageFormula, dknLegacySubjectKey, dknTemplateColumns, findDknIdentityErrors, isDknExample, isDknSummaryRow, readDknTemplateValues, readDknRows, validateDknStudentIdentities } from '../src/lib/dknScores.js';
import { createRequire } from 'node:module';
const XLSX = createRequire(import.meta.url)('xlsx');

test('penanda file contoh dikenali tanpa menolak file biasa', () => {
  assert.equal(isDknExample([['DAFTAR NILAI'], ['Data Contoh - Jangan Diimpor']]), true);
  assert.equal(isDknExample([['DAFTAR NILAI'], ['NIS', 'NAMA'], ['001', 'SISWA CONTOH']]), false);
});

test('rata-rata DKN menerima nol dan mengabaikan UH kosong', () => {
  assert.equal(calculateDknAverage(0, [50, '', null, '', '']), 25);
  assert.equal(calculateDknAverage('75,5', ['80', '', '', '', '']), 78);
});

test('nama siswa bukan baris rekap meskipun mengandung Rata', () => {
  assert.equal(isDknSummaryRow('RATA PUTRA', '00001'), false);
  assert.equal(isDknSummaryRow('RATA PUTRA', ''), false);
  assert.equal(isDknSummaryRow('PRATAMA', ''), false);
  assert.equal(isDknSummaryRow('RATA-RATA KELAS', ''), true);
});

test('baris tanpa identitas tetapi berisi UH atau STS tidak dilewati diam-diam', () => {
  const rows = [
    ['', '', 0, '', '', '', '', '', ''],
    ['', '', '', '', '', '', '', 80, ''],
    ['', '', '', '', '', '', '', '', ''],
    ['', 'RATA PUTRA', '', '', '', '', '', 70, ''],
    ['', 'RATA-RATA KELAS', '', '', '', '', '', '', 70],
  ];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Uji');
  const reopened = XLSX.read(XLSX.write(book, {type:'buffer', bookType:'xlsx'}), {type:'buffer'});
  const imported = XLSX.utils.sheet_to_json(reopened.Sheets.Uji, {header:1, blankrows:true});
  const result = readDknRows(imported, {nameIndex:1,nisIndex:0,scoreIndex:8,startIndex:0,stsIndex:7,uhIndexes:[2,3,4,5,6],isTemplate:true});
  assert.deepEqual(result.invalid.map(item=>item.row), [1,2]);
  assert.equal(result.parsed.length,1);
  assert.equal(result.parsed[0].nama,'RATA PUTRA');
  assert.equal(result.parsed[0].sourceRow,4);
});

test('rata-rata DKN menolak STS kosong dan nilai tidak valid', () => {
  for (const [sts, uh] of [['', [90]], [101, []], [50, ['abc']], [-1, []]]) {
    assert.equal(calculateDknAverage(sts, uh), '');
  }
  assert.match(dknAverageFormula('D4', 'D4:I4'), /ISNUMBER\(D4\)/);
});

test('template memakai STS dan UH, bukan hasil rumus lama', () => {
  const values = readDknTemplateValues([50, '', '', '', '', 0, 99], 5, [0, 1, 2, 3, 4]);
  assert.equal(values.score, 25);
  assert.equal(values.sts, 0);
  assert.equal(values.uhScores.uh1, 50);
  assert.equal(readDknTemplateValues(['buruk', '', '', '', '', 0], 5, [0, 1, 2, 3, 4]).score, '');
});

test('workbook sintetis melaporkan baris gagal dan menjaga nol serta NIS teks', () => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ['NIS', 'NAMA', 'UH 1', 'UH 2', 'UH 3', 'UH 4', 'UH 5', 'NILAI STS', 'RATA-RATA'],
    ['00001', 'RATA PUTRA', 50, '', '', '', '', 0, 99],
    ['00002', 'SISWA UJI', '', '', '', '', '', 101, ''],
    ['00003', 'SISWA LAIN', '', '', '', '', '', '', ''],
  ]), 'DKN');
  const encoded = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
  const rows = XLSX.utils.sheet_to_json(XLSX.read(encoded, {type:'buffer'}).Sheets.DKN, {header:1});
  const result = readDknRows(rows, {nameIndex:1, nisIndex:0, scoreIndex:8, startIndex:1, stsIndex:7, uhIndexes:[2,3,4,5,6], isTemplate:true});
  assert.equal(result.parsed.length, 1);
  assert.equal(result.parsed[0].nis, '00001');
  assert.equal(result.parsed[0].score, 25);
  assert.deepEqual(result.invalid.map(item => item.row), [3, 4]);
});

test('lembar yang berganti nama tetap membaca lima UH dan STS, bukan rata-rata tersimpan', () => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ['NO', 'NO INDUK', 'NAMA LENGKAP', 'UH 1', 'UH 2', 'UH 3', 'UH 4', 'UH 5', 'NILAI STS', 'RATA-RATA'],
    [1, '00001', 'Siswa Uji', 70, 72, '', '', 0, 80, 99],
  ]), 'Sheet1');
  const read = XLSX.read(XLSX.write(book, {type:'buffer',bookType:'xlsx'}), {type:'buffer'});
  const rows = XLSX.utils.sheet_to_json(read.Sheets.Sheet1, {header:1});
  const columns = dknTemplateColumns(rows[0]);
  const result = readDknRows(rows, {nameIndex:2,nisIndex:1,scoreIndex:9,startIndex:1,...columns,isTemplate:Boolean(columns)});
  assert.equal(result.parsed[0].sts, 80);
  assert.deepEqual(Object.values(result.parsed[0].uhScores), [70, 72, '', '', 0]);
  assert.equal(result.parsed[0].score, 56);
  assert.throws(() => dknTemplateColumns([...rows[0], 'UH 1']), /lebih dari sekali/);
  assert.equal(dknTemplateColumns(['NIS', 'NAMA', 'NILAI']), null);
});

test('metadata mapel memakai identitas katalog dan tidak menebak jika nama ambigu', () => {
  const catalog = [{ key:'matE', name:'Matematika', short:'MTK' }, { key:'infoX', name:'Informatika', short:'INFO' }];
  assert.equal(dknLegacySubjectKey('KELAS : 8A | MAPEL : Matematika | KKM : 70', catalog), 'matE');
  assert.equal(dknLegacySubjectKey('MAPEL: INFORMATIKA', catalog), 'infoX');
  assert.equal(dknLegacySubjectKey('MAPEL: Matematika', [...catalog, {key:'matB', name:'Matematika', short:'MAT'}]), null);
  assert.equal(dknLegacySubjectKey('MAPEL: IPA', catalog), null);
});

test('identitas DKN menolak NIS tidak dikenal, ganda dan nama ambigu', () => {
  const roster = [{id:1,nis:'00001',nama:'Siswa Uji'}, {id:2,nis:'00002',nama:'Siswa Uji'}];
  assert.equal(validateDknStudentIdentities([{nis:'00001',sourceRow:4}], roster), null);
  assert.equal(validateDknStudentIdentities([{nis:'999',sourceRow:8}], roster), 8);
  assert.equal(validateDknStudentIdentities([{nis:'00001',sourceRow:4},{nis:'00001',sourceRow:9}], roster), 9);
  assert.equal(validateDknStudentIdentities([{nama:'Siswa Uji',sourceRow:7}], roster, true), 7);
});

test('laporan identitas DKN memuat semua baris, NIS dan penyebab', () => {
  const roster = [{ id: 1, nis: '00001', nama: 'Siswa Satu' }, { id: 2, nis: '00002', nama: 'Nama Sama' }, { id: 3, nis: '00003', nama: 'Nama Sama' }];
  const rows = [{ nis: '00001', nama: 'Siswa Satu', sourceRow: 7 }, { nis: '99999', nama: 'Tidak Ada', sourceRow: 8 }, { nis: '00001', nama: 'Siswa Satu', sourceRow: 12 }, { nis: '', nama: 'Nama Sama', sourceRow: 15 }, { nis: '88888', nama: 'Lain', row: 18 }];
  const errors = findDknIdentityErrors(rows, roster);
  assert.deepEqual(errors.map(item => [item.row, item.nis]), [[8, '99999'], [12, '00001'], [15, ''], [18, '88888']]);
  assert.match(errors[0].reason, /tidak ditemukan/);
  assert.match(errors[1].reason, /baris 7/);
  assert.match(errors[2].reason, /NIS kosong/);
  assert.match(findDknIdentityErrors([{ nis: '', nama: 'Nama Sama', sourceRow: 15 }], roster, true)[0].reason, /lebih dari satu/);
  assert.deepEqual(findDknIdentityErrors([{ nis: '', nama: 'Siswa Satu', sourceRow: 7 }], roster, true), []);
  const unknownDuplicate = findDknIdentityErrors([{ nis: '99999', sourceRow: 8 }, { nis: '99999', sourceRow: 10 }], roster);
  assert.match(unknownDuplicate[1].reason, /tidak ditemukan/);
  assert.match(unknownDuplicate[1].reason, /baris 8/);
});
