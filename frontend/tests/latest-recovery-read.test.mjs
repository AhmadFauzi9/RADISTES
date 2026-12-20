import test from 'node:test';
import assert from 'node:assert/strict';
import {createLatestRequest} from '../src/lib/latestRequest.js';
import {readLatestRecovery} from '../src/lib/latestRecoveryRead.mjs';

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return {promise, resolve, reject};
}

function panel() {
  const requests = createLatestRequest();
  const state = {pending: null, ready: false, error: ''};
  return {
    requests, state,
    load: read => readLatestRecovery(requests, read,
      record => {state.pending = record; state.ready = true; state.error = '';},
      error => {state.ready = false; state.error = error.message;}),
  };
}

test('hasil kosong lama tidak menghilangkan proses terbaru', async () => {
  const p = panel(), old = deferred();
  const first = p.load(() => old.promise);
  assert.equal(await p.load(async () => ({key: 'baru'})), true);
  old.resolve(null);
  assert.equal(await first, false);
  assert.deepEqual(p.state, {pending: {key: 'baru'}, ready: true, error: ''});
});

test('hasil proses lama tidak memunculkan kembali pemulihan yang sudah selesai', async () => {
  const p = panel(), old = deferred();
  const first = p.load(() => old.promise);
  await p.load(async () => null);
  old.resolve({key: 'sudah selesai'});
  assert.equal(await first, false);
  assert.deepEqual(p.state, {pending: null, ready: true, error: ''});
});

test('galat lama tidak mengganti hasil dan kesiapan panel terbaru', async () => {
  const p = panel(), old = deferred();
  const first = p.load(() => old.promise);
  await p.load(async () => ({key: 'baru'}));
  old.reject(new Error('Galat permintaan lama'));
  assert.equal(await first, false);
  assert.deepEqual(p.state, {pending: {key: 'baru'}, ready: true, error: ''});
});

test('hasil lama tidak menghapus galat dari permintaan terbaru', async () => {
  const p = panel(), old = deferred();
  const first = p.load(() => old.promise);
  assert.equal(await p.load(async () => {throw new Error('Server terbaru belum tersedia');}), false);
  old.resolve({key: 'lama'});
  assert.equal(await first, false);
  assert.deepEqual(p.state, {pending: null, ready: false, error: 'Server terbaru belum tersedia'});
});

test('hasil terbaru memperbarui data dan membersihkan galat sebelumnya', async () => {
  const p = panel();
  await p.load(async () => {throw new Error('Terputus');});
  assert.equal(await p.load(async () => ({key: 'pulih'})), true);
  assert.deepEqual(p.state, {pending: {key: 'pulih'}, ready: true, error: ''});
});

test('pembacaan setelah tindakan pemulihan mengalahkan pembacaan fokus sebelumnya', async () => {
  const p = panel(), focus = deferred();
  const background = p.load(() => focus.promise);
  await p.load(async () => null); // The process was checked/closed successfully.
  focus.resolve({key: 'proses sebelum ditutup'});
  await background;
  assert.equal(p.state.pending, null);
});

for (const reject of [false, true]) {
  test(`halaman ditutup atau akun berganti: ${reject ? 'galat' : 'hasil'} tertunda diabaikan`, async () => {
    const p = panel(), old = deferred();
    const first = p.load(() => old.promise);
    p.requests.invalidate();
    if (reject) old.reject(new Error('Akun lama')); else old.resolve({key: 'akun lama'});
    assert.equal(await first, false);
    assert.deepEqual(p.state, {pending: null, ready: false, error: ''});
  });
}

test('effect dipasang ulang tetap menolak respons dari pemasangan sebelumnya', async () => {
  const p = panel(), old = deferred();
  const first = p.load(() => old.promise);
  p.requests.invalidate(); // Effect cleanup, including React Strict Mode.
  await p.load(async () => ({key: 'effect baru'}));
  old.resolve({key: 'effect lama'});
  await first;
  assert.deepEqual(p.state, {pending: {key: 'effect baru'}, ready: true, error: ''});
});
