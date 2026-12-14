import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { readStudentBiodataRows } from '../src/lib/studentBiodataWorkbook.js';
import { studentMutationOnce, importDKNOnce } from '../src/lib/authApi.js';

test('biodata tetap membaca baris valid dan melaporkan lokasi baris yang gagal', () => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['NIS', 'Rombel', 'Tempat Lahir', 'Tanggal Lahir', 'Nama Orang Tua'],
    ['001', '7A', 'Kota Fiktif', '2020-01-02', 'Orang Tua Fiktif'],
    ['002', '7A', '', '31/02/2020', ''],
    ['', '7A', 'Kota Fiktif', '', ''],
  ]), 'Biodata');
  const failures = [];
  const rows = readStudentBiodataRows(XLSX, XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }), item => failures.push(item));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].nis, '001');
  assert.deepEqual(failures.map(item => item.row_number), [3,4]);
  assert.match(failures[0].error, /Tanggal lahir/);
});

test('API mempertahankan rincian hasil impor sebagian dan menolak backend lama', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const summary = { ok: true, updated: 1, skipped: 1, failed: [{ row_number: 5, nis: '002', error: 'NIS tidak ditemukan' }] };
  let supported = true, writes = 0;
  globalThis.fetch = async url => {
    if (url.endsWith('kapabilitas-operasi-siswa')) return Response.json({ idempotensi_dkn: 1, idempotensi_siswa: 1, ...(supported && { impor_baris_parsial: 1 }) });
    writes++;
    return Response.json(summary);
  };
  const key = 'c'.repeat(32);
  assert.deepEqual(await studentMutationOnce('impor-biodata', [1, []], key), summary);
  assert.deepEqual(await importDKNOnce(1,1,[],key), summary);
  supported = false;
  await assert.rejects(studentMutationOnce('impor-biodata', [1, []], key), error => error.status === 412);
  await assert.rejects(importDKNOnce(1,1,[],key), error => error.status === 412);
  assert.equal(writes, 2);
});
