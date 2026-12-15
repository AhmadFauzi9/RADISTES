import test from 'node:test';
import assert from 'node:assert/strict';
import { filterRegisteredTeachers, selectedRegisteredTeacher } from '../src/lib/registeredTeacherPicker.mjs';
import { saveWaliAssignments } from '../src/lib/authApi.js';

const teachers = [
  { id: 11, nama: 'Ahmad Fauzi, S.Pd', kodeKurikulum: '35' },
  { id: 12, nama: 'Ahmad Fauzi, S.Pd', kodeKurikulum: null },
  { id: 13, nama: 'Eko Dewi Nugro Heti', kodeKurikulum: '12' },
];

test('pencarian nama/kode menampilkan guru terdaftar termasuk guru tanpa kode', () => {
  assert.deepEqual(filterRegisteredTeachers(teachers, 'FAUZI').map(item => item.id), [11,12]);
  assert.deepEqual(filterRegisteredTeachers(teachers, '35').map(item => item.id), [11]);
  assert.deepEqual(filterRegisteredTeachers(teachers, 'eko heti').map(item => item.id), [13]);
  assert.equal(filterRegisteredTeachers(teachers, 'Guru Belum Terdaftar').length, 0);
});

test('nama saja tidak dianggap pilihan; nama ganda dibedakan oleh ID guru', () => {
  assert.equal(selectedRegisteredTeacher(teachers, null, 'Ahmad Fauzi, S.Pd'), null);
  assert.equal(selectedRegisteredTeacher(teachers, 999, 'Ahmad Fauzi, S.Pd'), null);
  assert.equal(selectedRegisteredTeacher(teachers, 11, 'Nama diubah setelah dipilih'), null);
  assert.equal(selectedRegisteredTeacher(teachers, '12', 'Ahmad Fauzi, S.Pd')?.id, 12);
});

test('simpan wali mengirim identitas guru terpilih kepada backend', async t => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  let saved;
  globalThis.fetch = async (url, options) => {
    saved = JSON.parse(options.body);
    return Response.json({ ok: true, baru: [], updated: 1 });
  };
  await saveWaliAssignments(1, '2026/2027', 'GANJIL', [{ rombel: '7A', nama: teachers[1].nama, guru_id: 12, telepon: '' }], 'a'.repeat(32));
  assert.equal(saved.rows[0].guru_id, 12);
  assert.equal(saved.rows[0].nama, teachers[1].nama);
});
