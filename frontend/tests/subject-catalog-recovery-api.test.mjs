import test from 'node:test';
import assert from 'node:assert/strict';
import { saveSubjectCatalogToServer, closeSubjectCatalogOperation } from '../src/lib/authApi.js';

const key = 'a'.repeat(32), items = [{id:'ipa',name:'IPA Uji',code:'IPA',parentId:'',active:true}];

test('backend lama tidak menerima perubahan katalog', async t => {
  const old = globalThis.fetch; t.after(() => { globalThis.fetch = old; });
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({idempotensi_siswa:1}); };
  await assert.rejects(saveSubjectCatalogToServer(items,3,undefined,key), error => error.status === 412);
  assert.equal(calls,1);
});

test('pengulangan katalog memakai identitas dan isi yang sama', async t => {
  const old = globalThis.fetch; t.after(() => { globalThis.fetch = old; });
  const requests = [];
  globalThis.fetch = async (url,options) => {
    if (url.endsWith('kapabilitas-operasi-siswa')) return Response.json({idempotensi_mapel:1});
    requests.push(options);
    if (requests.length === 1) throw new Error('respons hilang');
    return Response.json({revision:4});
  };
  assert.equal((await saveSubjectCatalogToServer(items,3,undefined,key)).revision,4);
  assert.equal(requests.length,2);
  assert.equal(requests[0].headers['Idempotency-Key'],key);
  assert.equal(requests[1].headers['Idempotency-Key'],key);
  assert.equal(requests[0].body,requests[1].body);
});

test('penolakan setelah respons hilang tetap dianggap belum pasti', async t => {
  const old = globalThis.fetch; t.after(() => { globalThis.fetch = old; });
  let attempts = 0;
  globalThis.fetch = async url => {
    if (url.endsWith('kapabilitas-operasi-siswa')) return Response.json({idempotensi_mapel:1});
    if (++attempts === 1) throw new Error('respons hilang');
    return Response.json({error:'Akses berubah'},{status:403});
  };
  await assert.rejects(saveSubjectCatalogToServer(items,3,undefined,key),error => !error.status && error.operationKey === key);
});

test('penutupan katalog memakai identitas yang sama', async t => {
  const old = globalThis.fetch; t.after(() => { globalThis.fetch = old; });
  globalThis.fetch = async (url,options) => { assert.equal(url,`/api/v1/mata-pelajaran/operasi/${key}/tutup`); assert.equal(options.method,'POST'); return Response.json({status:'dibatalkan'}); };
  assert.equal((await closeSubjectCatalogOperation(key)).status,'dibatalkan');
});
