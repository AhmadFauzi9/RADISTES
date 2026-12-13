import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { createExcelTemplate } from '../src/lib/excelTemplate.js';
import { createLegerWorkbook } from '../src/lib/legerExcel.js';
import { createStudentImportWorkbook, readStudentImportRows } from '../src/lib/studentImportWorkbook.js';
import { createStudentBiodataWorkbook, readStudentBiodataRows } from '../src/lib/studentBiodataWorkbook.js';
import { waliTemplateRows, readWaliImportRows } from '../src/lib/waliImport.js';
import { createRequire } from 'node:module';
const XLSX = createRequire(import.meta.url)('xlsx');

async function reopen(workbook) {
  const copy = new ExcelJS.Workbook();
  await copy.xlsx.load(await workbook.xlsx.writeBuffer());
  return copy;
}

test('template impor siswa kosong tidak menghasilkan data siswa', async () => {
  const workbook = await createStudentImportWorkbook(ExcelJS);
  assert.deepEqual(readStudentImportRows(XLSX, await workbook.xlsx.writeBuffer()), []);
});

test('template biodata hanya berisi identitas server dan tanpa perubahan menghasilkan impor kosong', async () => {
  const students = [{ nis: '001', nama: 'Siswa Uji', studentClassId: '7A' }];
  const workbook = await createStudentBiodataWorkbook(ExcelJS, students);
  const buffer = await workbook.xlsx.writeBuffer();
  assert.deepEqual(readStudentBiodataRows(XLSX, buffer), []);
  const sheet = (await reopen(workbook)).getWorksheet('Biodata Siswa');
  assert.equal(sheet.getCell('A5').value, '001');
  assert.equal(sheet.getCell('C5').value, 'Siswa Uji');
  assert.equal(sheet.getCell('D5').value, null);
});

test('template wali setelah dibuka kembali tidak menciptakan wali pada kelas kosong', async () => {
  const classes = [{ id: '7A', nama: '7A', wali: 'Wali Uji', telp: '0812' }, { id: '7B', nama: '7B', wali: '', telp: '' }];
  const workbook = await createExcelTemplate(ExcelJS, { sheetName: 'PENUGASAN WALI KELAS', rows: waliTemplateRows(classes), widths: [14,42,23], textColumns: [0,2], inputColumns: [1,2] });
  const read = XLSX.read(await workbook.xlsx.writeBuffer());
  const rows = XLSX.utils.sheet_to_json(read.Sheets[read.SheetNames[0]], { header:1, defval:'' });
  assert.deepEqual(readWaliImportRows(rows, {start:1,kelas:0,wali:1,telp:2}, classes.map(item => item.id)), {items:[{row:2,kelas:'7A',wali:'Wali Uji',telp:'0812'}],errors:[]});
});

test('template DKN mempertahankan input nilai terbuka dan rumus terkunci dengan izin format', async () => {
  const workbook = await createExcelTemplate(ExcelJS, {
    sheetName: 'DKN', widths: [8, 18, 24, 10, 10, 15], headerRow: 0,
    rows: [['NO', 'NIS', 'NAMA', 'UH', 'STS', 'RATA'], ...Array.from({ length: 40 }, (_, i) => [i + 1, `00${i}`, `Siswa ${i}`, null, null, { formula: `D${i + 2}+E${i + 2}` }])],
    textColumns: [1], inputColumns: [3, 4],
  });
  const sheet = (await reopen(workbook)).getWorksheet('DKN');
  assert.equal(sheet.sheetProtection.sheet, true);
  assert.equal(sheet.sheetProtection.formatCells, true);
  for (let row = 2; row <= 41; row++) {
    assert.equal(sheet.getCell(`D${row}`).protection.locked, false);
    assert.equal(sheet.getCell(`E${row}`).protection.locked, false);
    assert.notEqual(sheet.getCell(`B${row}`).protection?.locked, false);
    assert.notEqual(sheet.getCell(`F${row}`).protection?.locked, false);
    assert.ok(sheet.getCell(`F${row}`).formula);
  }
});

test('ekspor Leger untuk beberapa kelas membuka nilai dan menjaga identitas serta jumlah', async () => {
  const students = Array.from({ length: 40 }, (_, i) => ({ nis: `0${i}`, nama: `Siswa ${i}`, lp: 'L', grades: { ipa: 80 } }));
  const workbook = await createLegerWorkbook(ExcelJS, {
    groups: [{ classId: '7A', students }, { classId: '7B', students }],
    subjects: [{ key: 'ipa', short: 'IPA', group: 'Umum' }],
    schoolSettings: { semester: 'GANJIL', namaMadrasah: 'Sekolah Uji', tahunAjaran: '2026/2027' },
  });
  const copy = await reopen(workbook);
  for (const sheet of copy.worksheets) {
    assert.equal(sheet.sheetProtection.sheet, true);
    assert.equal(sheet.sheetProtection.formatCells, true);
    for (let row = 8; row < 48; row++) {
      assert.equal(sheet.getCell(`F${row}`).protection.locked, false);
      assert.notEqual(sheet.getCell(`B${row}`).protection?.locked, false);
      assert.notEqual(sheet.getCell(`G${row}`).protection?.locked, false);
      assert.ok(sheet.getCell(`G${row}`).formula);
    }
  }
});

test('template tanpa rumus tidak mengaktifkan proteksi lembar', async () => {
  const book = await createExcelTemplate(ExcelJS, { sheetName: 'Input', rows: [['NIS', 'Nama'], ['', ''], ['', '']], widths: [20, 30], inputColumns: [0, 1] });
  const sheet = (await reopen(book)).getWorksheet('Input');
  assert.ok(!sheet.sheetProtection?.sheet);
});

test('ekspor Leger membedakan nilai nol dan kosong setelah workbook dibuka ulang', async () => {
  const workbook = await createLegerWorkbook(ExcelJS, {
    groups: [{ classId: '7A', students: [
      { nis: '001', nama: 'Siswa Nol', lp: 'L', grades: { ipa: 0 } },
      { nis: '002', nama: 'Siswa Kosong', lp: 'P', grades: {} },
    ] }],
    subjects: [{ key: 'ipa', short: 'IPA', group: 'Umum' }],
    schoolSettings: { semester: 'GANJIL', namaMadrasah: 'Sekolah Uji', tahunAjaran: '2026/2027' },
  });
  const sheet = (await reopen(workbook)).getWorksheet('VII.A');
  assert.equal(sheet.getCell('F8').value, 0);
  assert.equal(sheet.getCell('G8').result, 0);
  assert.equal(sheet.getCell('F9').value, null);
  assert.ok(sheet.getCell('G9').result == null || sheet.getCell('G9').result === '');
  assert.match(sheet.getCell('G9').formula, /COUNT\(F9:F9\)=0/);
});
