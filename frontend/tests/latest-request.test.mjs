import test from 'node:test';
import assert from 'node:assert/strict';
import { createLatestRequest } from '../src/lib/latestRequest.js';

test('respons daftar yang lebih lama tidak menggantikan hasil terbaru', async () => {
  const requests = createLatestRequest();
  let resolveOld;
  const oldResponse = new Promise(resolve => { resolveOld = resolve; });
  let visible;
  const load = async response => {
    const isCurrent = requests.start();
    const result = await response;
    if (isCurrent()) visible = result;
  };
  const oldLoad = load(oldResponse);
  await load(Promise.resolve(['versi terbaru']));
  resolveOld(['versi lama']);
  await oldLoad;
  assert.deepEqual(visible, ['versi terbaru']);
});

test('respons yang tiba setelah modal ditutup tidak lagi berlaku', () => {
  const requests = createLatestRequest();
  const isCurrent = requests.start();
  requests.invalidate();
  assert.equal(isCurrent(), false);
});
