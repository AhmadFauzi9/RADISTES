import test from 'node:test';
import assert from 'node:assert/strict';
import { saveSubjectTeacherAssignments } from '../src/lib/authApi.js';

test('edit penugasan mengirim identitas penugasan asal untuk pemeriksaan konflik', async () => {
  const previous = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => { captured = { url, ...options }; return new Response('{}', { status: 200 }); };
  try {
    await saveSubjectTeacherAssignments('2026/2027', 'GANJIL', [{ rombel: '7A' }], 'guru-uji', 'ipa', [4, 8]);
    const body = JSON.parse(captured.body);
    assert.equal(captured.url, '/api/v1/guru-mapel');
    assert.equal(body.ganti_guru, 'guru-uji');
    assert.equal(body.ganti_mapel, 'ipa');
    assert.deepEqual(body.penugasan_asal_ids, [4, 8]);
  } finally { globalThis.fetch = previous; }
});
