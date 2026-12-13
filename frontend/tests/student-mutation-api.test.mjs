import test from 'node:test';
import assert from 'node:assert/strict';
import { studentMutationOnce, readStudentEditOperation, cancelStudentOperation, closeStudentOperation } from '../src/lib/authApi.js';

const key = 'a'.repeat(32);

test('backend lama atau tidak dapat diperiksa tidak menerima perubahan', async t => {
  const old = globalThis.fetch; t.after(() => { globalThis.fetch = old; });
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({}); };
  await assert.rejects(studentMutationOnce('tambah', [{nis:'1'}], key), error => error.status === 412);
  assert.equal(calls, 1);
});

test('respons terputus diulang dengan ID dan isi yang sama', async t => {
  const old = globalThis.fetch; t.after(() => { globalThis.fetch = old; });
  const writes = [];
  globalThis.fetch = async (url, options) => {
    if (url === '/api/v1/kapabilitas-operasi-siswa') return Response.json({idempotensi_siswa:1});
    writes.push({ url, options });
    if (writes.length === 1) throw new Error('terputus');
    return new Response(null,{status:204});
  };
  await studentMutationOnce('edit',[3,4,5,{biodata:{tempat_lahir:'Kota Uji'}}],key);
  assert.equal(writes.length,2);
  assert.equal(writes[0].options.headers['Idempotency-Key'],key);
  assert.equal(writes[1].options.headers['Idempotency-Key'],key);
  assert.equal(writes[0].options.body,writes[1].options.body);
});

test('penolakan setelah respons pertama hilang tetap dianggap belum pasti', async t => {
  const old = globalThis.fetch; t.after(() => { globalThis.fetch = old; });
  let writes = 0;
  globalThis.fetch = async url => {
    if (url === '/api/v1/kapabilitas-operasi-siswa') return Response.json({idempotensi_siswa:1});
    if (++writes === 1) throw new Error('terputus');
    return Response.json({error:'Akses berubah'},{status:403});
  };
  await assert.rejects(studentMutationOnce('akhiri',[3,4,5],key), error => !error.status && error.operationKey === key);
});

test('pemeriksaan status edit menggunakan ID yang valid', async t => {
  const old = globalThis.fetch; t.after(() => { globalThis.fetch = old; });
  globalThis.fetch = async url => { assert.equal(url,`/api/v1/operasi-edit-siswa/${key}`); return Response.json({status:'selesai',hasil:{ok:true}}); };
  assert.equal((await readStudentEditOperation(key)).hasil.ok,true);
  assert.throws(() => readStudentEditOperation('salah'),/tidak valid/);
});

test('pembatalan memakai ID asli dan meneruskan hasil server', async t => {
  const old = globalThis.fetch; t.after(() => { globalThis.fetch = old; });
  globalThis.fetch = async (url, options) => {
    assert.equal(url, `/api/v1/operasi-siswa/${key}/batalkan`);
    assert.equal(options.method, 'POST');
    return Response.json({status:'dibatalkan'});
  };
  assert.equal((await cancelStudentOperation(key)).status, 'dibatalkan');
  assert.throws(() => cancelStudentOperation('salah'), /tidak valid/);
});

test('penutupan tanpa akses memakai ID asli dan hanya meminta status ringkas', async t => {
  const old = globalThis.fetch; t.after(() => { globalThis.fetch = old; });
  globalThis.fetch = async (url, options) => {
    assert.equal(url, `/api/v1/operasi-siswa/${key}/tutup`);
    assert.equal(options.method, 'POST');
    return Response.json({status:'ditutup'});
  };
  assert.deepEqual(await closeStudentOperation(key), {status:'ditutup'});
  assert.throws(() => closeStudentOperation('salah'), /tidak valid/);
});
