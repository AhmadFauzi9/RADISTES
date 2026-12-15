import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { waliExportRows, mapelExportRows } from '../src/lib/teacherExport.js';
import { createExcelTemplate } from '../src/lib/excelTemplate.js';

const account = { kode: '90', nama_guru: 'Guru Fiktif', username: 'guru35', password: 'Baru23' };
const teacher = { id: 90, kodeGuru: '90', kodeKurikulum: '35', nama: 'Guru Fiktif', assignments: [{ classId: '7A', subjectKey: 'ipa' }] };

test('ekspor wali dan mapel menggunakan akun server yang sama melalui ID guru', () => {
  const wali = waliExportRows([{ nama: '7A', wali: 'Nama Pada Penugasan', waliKode: '90', telp: '081234567890' }], [account]);
  const mapel = mapelExportRows([teacher], [account], [teacher], [{ key: 'ipa', name: 'IPA' }]);
  assert.deepEqual(wali[0].slice(-2), ['USERNAME', 'PASSWORD']);
  assert.deepEqual(wali[1].slice(-2), ['guru35', 'Baru23']);
  assert.deepEqual(mapel[1].slice(-2), wali[1].slice(-2));
  assert.equal(mapel[1][2], '7A - IPA');
});

test('akun hilang tidak dicocokkan ke ID lain dan sandi tidak tersedia diberi keterangan', () => {
  const rows = waliExportRows([
    { nama: '7A', wali: 'Guru Fiktif', waliKode: '999' },
    { nama: '7B', wali: 'Guru Fiktif', waliKode: '90' },
    { nama: '7C', wali: '' },
  ], [{ ...account, password: '' }]);
  assert.deepEqual(rows[1].slice(-2), ['', 'Belum ada akun aktif']);
  assert.deepEqual(rows[2].slice(-2), ['guru35', 'Tidak tersedia (reset sandi)']);
  assert.deepEqual(rows[3].slice(-2), ['', '']);
});

test('pilihan ekspor mapel tanpa kredensial tetap tersedia', () => {
  const rows = mapelExportRows([teacher], [account], [teacher], [], false);
  assert.equal(rows[0].length, 3);
  assert.equal(rows[1].length, 3);
  assert.equal(rows.flat().includes('Baru23'), false);
});

test('file Excel menyimpan nomor telepon, username dan sandi sebagai teks utuh', async () => {
  const rows = waliExportRows([{ nama: '7A', wali: 'Guru Fiktif', waliKode: '90', telp: '081234567890' }], [{ ...account, username: '00123', password: '001234' }]);
  const workbook = await createExcelTemplate(ExcelJS, { rows, sheetName: 'Wali', widths: [14, 38, 22, 22, 32], textColumns: [0, 1, 2, 3, 4] });
  const reopened = new ExcelJS.Workbook();
  await reopened.xlsx.load(await workbook.xlsx.writeBuffer());
  const sheet = reopened.getWorksheet('Wali');
  assert.equal(sheet.getCell('C2').value, '081234567890');
  assert.equal(sheet.getCell('D2').value, '00123');
  assert.equal(sheet.getCell('E2').value, '001234');
  assert.equal(sheet.getCell('E2').numFmt, '@');
});
