import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../src/lib/studentImportBatch.js', import.meta.url), 'utf8');
const { processStudentImport } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('lebih dari 1000 baris dikirim bertahap dan hanya kegagalan tersisa', async () => {
  const rows = Array.from({length: 1003}, (_, i) => ({row_number: i + 1, nis: String(i), error: i === 3 ? 'NIS tidak valid' : ''}));
  const sizes = [];
  const result = await processStudentImport(rows, async batch => {
    sizes.push(batch.length);
    const failed = batch.some(row => row.row_number === 501) ? [{row_number: 501, error: 'Kelas tidak tersedia'}] : [];
    return {imported: batch.length - failed.length, failed};
  });
  assert.deepEqual(sizes, [250,250,250,250,2]);
  assert.equal(result.imported, 1001);
  assert.deepEqual(result.remaining, [4, 501]);
  assert.equal(result.failures[4], 'NIS tidak valid');
  assert.equal(result.failures[501], 'Kelas tidak tersedia');
});

test('pengiriman terputus menghentikan batch berikutnya tanpa mengulang yang berhasil', async () => {
  const rows = Array.from({length: 600}, (_, i) => ({row_number: i + 1, error: ''}));
  let calls = 0;
  const result = await processStudentImport(rows, async batch => {
    calls++;
    if (calls === 2) throw new Error('koneksi putus');
    return {imported:batch.length,failed:[]};
  });
  assert.equal(calls, 2);
  assert.equal(result.imported, 250);
  assert.equal(result.remaining.length, 350);
  assert.match(result.failures[251], /tidak dapat dipastikan/);
  assert.match(result.failures[501], /Belum diproses/);
});

test('baris yang seluruhnya tidak valid tetap ditampilkan tanpa memanggil server', async () => {
  let calls = 0;
  const result = await processStudentImport([{row_number: 7, error: 'NIS wajib'}], async () => { calls++; });
  assert.equal(calls, 0);
  assert.deepEqual(result.remaining, [7]);
});
