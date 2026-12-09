import test from 'node:test';
import assert from 'node:assert/strict';
import { isUncertainOutcome } from '../src/lib/uncertainOutcome.js';

test('membedakan respons belum pasti dari penolakan yang jelas', () => {
  for (const error of [new Error('terputus'), {status:408}, {status:500}, {status:503}]) assert.equal(isUncertainOutcome(error), true);
  for (const status of [400,401,403,409,422,429]) assert.equal(isUncertainOutcome({status}), false);
});
