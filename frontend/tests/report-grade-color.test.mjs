import test from 'node:test';
import assert from 'node:assert/strict';
import { belowReportKKM } from '../src/lib/reportGradeColor.mjs';

test('nilai kosong tidak merah, nol dan nilai di bawah KKM merah', () => {
  for (const value of ['', null, undefined, 'abc', 70, 100]) assert.equal(belowReportKKM(value), false);
  for (const value of [0, '0', 69, '69.5']) assert.equal(belowReportKKM(value), true);
});
