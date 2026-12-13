import test from 'node:test';
import assert from 'node:assert/strict';
import { importStudentsOnce } from '../src/lib/authApi.js';

test('impor tidak dikirim ke server lama yang belum mendukung pemulihan', async t => {
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ idempotensi_siswa:1 }); };
  await assert.rejects(importStudentsOnce('2090/2091', 'GANJIL', [{row_number:1}], 'a'.repeat(32)), error => error.status === 412);
  assert.equal(calls, 1);
});

test('impor mengirim ID yang sama beserta periode dan baris', async t => {
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  const rows = [{row_number:1, nis:'uji-1', nama:'Siswa Uji', rombel:'7A'}], key = 'a'.repeat(32);
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('kapabilitas-operasi-siswa')) return Response.json({ idempotensi_impor_siswa:1 });
    assert.equal(url, '/api/v1/siswa/impor');
    assert.equal(options.headers['Idempotency-Key'], key);
    assert.deepEqual(JSON.parse(options.body), { tahun_ajaran:'2090/2091', semester:'GANJIL', rows });
    return Response.json({imported:1, failed:[]});
  };
  assert.equal((await importStudentsOnce('2090/2091', 'GANJIL', rows, key)).imported, 1);
});
