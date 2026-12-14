import test from 'node:test';
import assert from 'node:assert/strict';
import { importDKNOnce, closeDKNOperation } from '../src/lib/authApi.js';

const key = 'a'.repeat(32), rows = [{siswa_id:1,mapel_kode:'ipa',nilai:80,revisi:0}];

test('backend lama tidak menerima impor yang akan diulang', async t => {
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  let count = 0; globalThis.fetch = async () => { count++; return Response.json({idempotensi_siswa:1}); };
  await assert.rejects(importDKNOnce(3,4,rows,key), error => error.status === 412);
  assert.equal(count,1);
});

test('penutupan proses memeriksa server dengan identitas yang sama', async t => {
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async (url,options) => { assert.equal(url,`/api/v1/admin/operasi-dkn/${key}/tutup`); assert.equal(options.method,'POST'); return Response.json({status:'dibatalkan'}); };
  assert.equal((await closeDKNOperation(key)).status,'dibatalkan');
});

test('impor DKN mengirim identitas dan nilai yang sama', async t => {
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  let request;
  globalThis.fetch = async (url,options) => {
    if (url.endsWith('kapabilitas-operasi-siswa')) return Response.json({idempotensi_dkn:1,impor_baris_parsial:1});
    request = {url,...options}; return Response.json({ok:true});
  };
  assert.equal((await importDKNOnce(3,4,rows,key)).ok,true);
  assert.equal(request.url,'/api/v1/rombel/3/impor-dkn?periode_id=4');
  assert.equal(request.headers['Idempotency-Key'],key);
  assert.deepEqual(JSON.parse(request.body),{nilai:rows});
});

test('respons tanpa bukti hasil tidak dianggap berhasil', async t => {
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async url => url.endsWith('kapabilitas-operasi-siswa') ? Response.json({idempotensi_dkn:1,impor_baris_parsial:1}) : Response.json({});
  await assert.rejects(importDKNOnce(3,4,rows,key), /belum pasti/);
});
