import test from 'node:test';
import assert from 'node:assert/strict';
import { reportTemplateStatus } from '../src/lib/reportTemplateStatus.mjs';

test('status hanya sinkron jika sidik lokal dan server valid dan sama', () => {
  const a = 'a'.repeat(64), b = 'b'.repeat(64);
  assert.equal(reportTemplateStatus(a, { template_versi: 'raport-sts-v3', template_sidik: a }), 'synchronized');
  assert.equal(reportTemplateStatus(a, { template_versi: 'raport-sts-v3', template_sidik: b }), 'mismatch');
  assert.equal(reportTemplateStatus(a, { template_versi: 'raport-sts-v4', template_sidik: a }), 'mismatch');
  assert.equal(reportTemplateStatus(a, null), 'unavailable');
  assert.equal(reportTemplateStatus('', { template_versi: 'raport-sts-v3', template_sidik: a }), 'unavailable');
  assert.equal(reportTemplateStatus(a, { template_sidik: a }), 'unavailable');
});
