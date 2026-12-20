import test from 'node:test';
import assert from 'node:assert/strict';
import { startDKNOperation, readPendingDKN, checkPendingDKN, retryPendingDKN, cancelPendingDKN } from '../src/lib/dknPendingOperation.mjs';

// Model the asynchronous storage boundary; database durability itself is
// covered by the MariaDB test. This test checks recovery API decisions.
function recoveryStorage() {
  const records = new Map();
  return { open() {
    const opening = {};
    queueMicrotask(() => {
      opening.result = { close() {}, transaction() {
        const tx = {};
        const request = action => {
          const req = {};
          queueMicrotask(() => {
            req.result = action();
            req.onsuccess?.();
            queueMicrotask(() => tx.oncomplete?.());
          });
          return req;
        };
        tx.objectStore = () => ({
          get: key => request(() => records.get(key)),
          add: (value, key) => request(() => { records.set(key, structuredClone(value)); return key; }),
          delete: key => request(() => records.delete(key)),
        });
        return tx;
      } };
      opening.onsuccess();
    });
    return opening;
  } };
}

test('DKN terputus: periksa mempertahankan pemulihan, lanjut memakai kiriman sama, hentikan menyimpan hasil sebagian', async t => {
  const original = { indexedDB: globalThis.indexedDB, fetch: globalThis.fetch, BroadcastChannel: globalThis.BroadcastChannel };
  t.after(() => Object.assign(globalThis, original));
  globalThis.indexedDB = recoveryStorage();
  globalThis.BroadcastChannel = undefined;
  const rows = [{ row_number: 7, siswa_id: 1, mapel_kode: 'ipa', nilai: 80, revisi: 0 }, { row_number: 8, siswa_id: 2, mapel_kode: 'ipa', nilai: 85, revisi: 0 }];
  const partial = { ok: true, updated: 1, skipped: 0, failed: [], pending: [{ row_number: 8, nis: 'UJI002', nama: 'Siswa Fiktif B', mapel_kode: 'ipa' }] };
  let fail = true, deny = false, changedAccount = false, requests = [], stopped = false, cancelledBeforeStart = false;
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('kapabilitas-operasi-siswa')) return Response.json({ idempotensi_dkn: 1, impor_baris_parsial: 1 });
    assert.equal(options.headers['X-Radister-Account'], '42');
    if (changedAccount) return Response.json({ error: 'Akun sudah berubah' }, { status: 409 });
    if (url.includes('/admin/operasi-dkn/')) {
      stopped = true;
      return Response.json({ status: 'dihentikan', jenis: 'leger.impor_dkn', hasil: { ...partial, stopped: true } });
    }
    if (url.includes('/admin/operasi/')) return Response.json(cancelledBeforeStart ? { status: 'dibatalkan', jenis: 'dkn.dibatalkan', hasil: { dibatalkan: true } } : { status: stopped ? 'dihentikan' : 'belum_selesai', jenis: 'leger.impor_dkn', hasil: { ...partial, ...(stopped && { stopped: true }) } });
    requests.push({ key: options.headers['Idempotency-Key'], body: JSON.parse(options.body) });
    if (deny) return Response.json({ error: 'Hak akses telah berubah' }, { status: 403 });
    if (fail) throw new TypeError('Koneksi terputus setelah baris pertama tersimpan');
    return Response.json({ ok: true, updated: 2, skipped: 0, failed: [] });
  };
  await assert.rejects(startDKNOperation(42, 3, 4, rows), error => error.pendingDKN === true);
  const record = await readPendingDKN(42);
  assert.ok(record);
  changedAccount = true;
  for (const action of [retryPendingDKN, checkPendingDKN, cancelPendingDKN]) {
    await assert.rejects(action(42), error => error.status === 409);
    assert.equal((await readPendingDKN(42)).key, record.key);
  }
  changedAccount = false;
  const inspected = await checkPendingDKN(42);
  assert.equal(inspected.hasil.updated, 1);
  assert.deepEqual(inspected.hasil.pending, partial.pending);
  assert.equal((await readPendingDKN(42)).key, record.key);
  fail = false;
  assert.equal((await retryPendingDKN(42)).updated, 2);
  assert.deepEqual(requests[0], requests[1]);
  assert.deepEqual(requests[1].body, { nilai: rows });
  assert.equal(await readPendingDKN(42), null);

  // A definitive HTTP error can occur after earlier rows committed. It must
  // not erase the recovery request either.
  deny = true;
  await assert.rejects(startDKNOperation(42, 3, 4, rows), error => error.status === 403 && error.pendingDKN);
  assert.ok(await readPendingDKN(42));
  deny = false;
  const closed = await cancelPendingDKN(42);
  assert.equal(closed.hasil.updated, 1);
  assert.equal(closed.hasil.pending.length, 1);
  assert.equal(closed.hasil.stopped, true);
  assert.equal(await readPendingDKN(42), null);

  // Lost response after stopping: inspection can recover the terminal result.
  fail = true;
  await assert.rejects(startDKNOperation(42, 3, 4, rows));
  assert.equal((await checkPendingDKN(42)).hasil.stopped, true);
  assert.equal(await readPendingDKN(42), null);
  await assert.rejects(startDKNOperation(42, 3, 4, rows));
  cancelledBeforeStart = true;
  assert.equal((await checkPendingDKN(42)).status, 'dibatalkan');
  assert.equal(await readPendingDKN(42), null);
});
