import test from 'node:test';
import assert from 'node:assert/strict';
import { waitForPendingClassWrites } from '../src/lib/pendingClassWrites.js';

const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

test('menunggu perubahan yang ditambahkan selama antrean sedang ditunggu', async () => {
  const first = deferred(), second = deferred(), unrelated = deferred();
  const grades = new Map([['1:7:first', first.promise], ['1:8:other', unrelated.promise]]);
  const support = new Map();
  let finished = false;
  const waiting = waitForPendingClassWrites([grades, support], '1:7:').then(() => { finished = true; });
  support.set('1:7:second', second.promise);
  first.resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(finished, false);
  second.resolve();
  await waiting;
  assert.equal(finished, true);
});

test('menunggu penggantian promise pada kunci yang sama', async () => {
  const first = deferred(), second = deferred();
  const queue = new Map([['1:7:student', first.promise]]);
  let finished = false;
  const waiting = waitForPendingClassWrites([queue], '1:7:').then(() => { finished = true; });
  queue.set('1:7:student', second.promise);
  first.resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(finished, false);
  second.resolve();
  await waiting;
  assert.equal(finished, true);
});
