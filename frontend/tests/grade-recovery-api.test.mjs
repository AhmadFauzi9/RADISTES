import test from 'node:test';
import assert from 'node:assert/strict';
import { gradeMutationOnce, readGradeOperation, closeGradeOperation } from '../src/lib/authApi.js';

const key = 'a'.repeat(32);
const rows = [{ siswa_id: 7, sts: 80, uh1: null, uh2: null, uh3: null, uh4: null, uh5: null }];

test('server lama tidak menerima pengiriman nilai yang akan diulang', async t => {
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  let requests = 0;
  globalThis.fetch = async () => { requests++; return Response.json({ idempotensi_siswa: 1 }); };
  await assert.rejects(gradeMutationOnce('draft', 4, 2, rows, key), error => error.status === 412);
  assert.equal(requests, 1);
});

test('draft dan setoran memakai identitas proses dan revisi yang diberikan', async t => {
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  const requests = [];
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('kapabilitas-operasi-siswa')) return Response.json({ idempotensi_nilai: 1 });
    requests.push({ url, options }); return Response.json({ revisi: 3, id: 8 });
  };
  await gradeMutationOnce('draft', 4, 2, rows, key);
  await gradeMutationOnce('kirim', 4, 3, null, key);
  assert.equal(requests[0].url, '/api/v1/penugasan/4/draft');
  assert.equal(requests[0].options.headers['Idempotency-Key'], key);
  assert.deepEqual(JSON.parse(requests[0].options.body), { revisi: 2, nilai: rows });
  assert.equal(requests[1].url, '/api/v1/penugasan/4/setoran');
  assert.equal(requests[1].options.headers['Idempotency-Key'], key);
  assert.deepEqual(JSON.parse(requests[1].options.body), { revisi: 3 });
});

test('status memakai penugasan dan identitas proses yang tepat', async t => {
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async url => { assert.equal(url, `/api/v1/penugasan/4/operasi-nilai/${key}`); return Response.json({ status:'selesai' }); };
  assert.equal((await readGradeOperation(4, key)).status, 'selesai');
});

test('penutupan dikirim ke proses dan penugasan yang benar', async t => {
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async (url, options) => {
    assert.equal(url, `/api/v1/penugasan/4/operasi-nilai/${key}/tutup`);
    assert.equal(options.method, 'POST');
    return Response.json({ status:'dibatalkan' });
  };
  assert.equal((await closeGradeOperation(4, key)).status, 'dibatalkan');
});
