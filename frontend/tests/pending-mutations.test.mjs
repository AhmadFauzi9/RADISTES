import test from 'node:test';
import assert from 'node:assert/strict';
import { trackMutation, waitForPendingMutations, foregroundMutationCount } from '../src/lib/pendingMutations.mjs';

test('menunggu seluruh permintaan termasuk permintaan yang muncul saat menunggu', async () => {
  let finishFirst, finishSecond;
  const first = trackMutation(() => new Promise(resolve => { finishFirst = resolve; }));
  let finished = false;
  const waiting = waitForPendingMutations().then(() => { finished = true; });
  const second = trackMutation(() => new Promise(resolve => { finishSecond = resolve; }));
  finishFirst();
  await first;
  await Promise.resolve();
  assert.equal(finished, false);
  finishSecond();
  await second;
  await waiting;
  assert.equal(finished, true);
});

test('permintaan yang gagal tetap melepaskan antrean logout', async () => {
  await assert.rejects(trackMutation(async () => { throw new Error('gagal'); }), /gagal/);
  await waitForPendingMutations();
});

test('rangkaian simpan dan kirim tetap dianggap berjalan di antara dua permintaan', async () => {
  let between, continueSending;
  const atGap = new Promise(resolve => { between = resolve; });
  const gate = new Promise(resolve => { continueSending = resolve; });
  const entire = trackMutation(async () => {
    await trackMutation(async () => {});
    between();
    await gate;
    await trackMutation(async () => {});
  });
  await atGap;
  assert.equal(foregroundMutationCount(), 1);
  continueSending();
  await entire;
  assert.equal(foregroundMutationCount(), 0);
});

test('modal menunggu semua simpan foreground tanpa menahan layar untuk heartbeat latar', async () => {
  let releaseA, releaseB, releaseBackground;
  const background = trackMutation(() => new Promise(r => { releaseBackground = r; }), {background:true});
  assert.equal(foregroundMutationCount(), 0);
  const first = trackMutation(() => new Promise(r => { releaseA = r; }));
  const second = trackMutation(() => new Promise(r => { releaseB = r; }));
  assert.equal(foregroundMutationCount(), 2);
  releaseA(); await first;
  assert.equal(foregroundMutationCount(), 1);
  releaseB(); await second;
  assert.equal(foregroundMutationCount(), 0);
  let logoutReady = false;
  const waiting = waitForPendingMutations().then(() => { logoutReady = true; });
  await Promise.resolve(); assert.equal(logoutReady, false);
  releaseBackground(); await background; await waiting;
  assert.equal(logoutReady, true);
});
