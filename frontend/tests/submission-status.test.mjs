import test from 'node:test';
import assert from 'node:assert/strict';
import { gradeSubmissionStatus } from '../src/lib/submissionNotices.js';

test('status gagal atau masih dimuat tidak disimpulkan sudah atau belum dikirim', () => {
  const stale = { sent: true, sentAt: true };
  assert.deepEqual(gradeSubmissionStatus({ loading: true, submission: stale }), { sent: false, label: 'Memuat status' });
  assert.deepEqual(gradeSubmissionStatus({ error: 'gagal', submission: stale }), { sent: false, label: 'Status tidak tersedia' });
  assert.deepEqual(gradeSubmissionStatus({ uncertain: true, submission: stale }), { sent: false, label: 'Hasil belum pasti' });
  assert.deepEqual(gradeSubmissionStatus({ submission: stale }), { sent: true, label: 'Sudah dikirim' });
});
