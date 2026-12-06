import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../src/lib/teacherAccounts.js', import.meta.url), 'utf8');
const { teacherAccountForAssignment } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('wali dan guru mapel memakai akun yang sama meskipun kode lokal berbeda', () => {
  const accounts = [{ kode: 'wali-123', nama_guru: 'Achmad Hadi, S.Pd.', username: 'achmad', password: 'contoh' }];
  const teacher = { username: 'ah', nama: '  ACHMAD   HADI, S.Pd. ' };
  assert.equal(teacherAccountForAssignment(teacher, accounts, [teacher]), accounts[0]);
  assert.equal(teacherAccountForAssignment({ ...teacher, kodeGuru: 'wali-123' }, accounts, [teacher]), accounts[0]);
});

test('nama ganda tidak dipasangkan otomatis', () => {
  const teacher = { username: 'a', nama: 'Guru Sama' };
  const accounts = [{ kode: 'wali-1', nama_guru: 'Guru Sama' }, { kode: 'wali-2', nama_guru: 'Guru Sama' }];
  assert.equal(teacherAccountForAssignment(teacher, accounts, [teacher]), undefined);
  assert.equal(teacherAccountForAssignment({ ...teacher, kodeGuru: 'wali-2' }, accounts, [teacher]), accounts[1]);
  assert.equal(teacherAccountForAssignment(teacher, [accounts[0]], [teacher, { username: 'b', nama: 'Guru Sama' }]), undefined);
});

test('perbedaan gelar tidak menghalangi kecocokan nama yang unik', () => {
  const teacher = { username: 'kumalasari', nama: 'Kumalasari, S.Pd' };
  const account = { kode: 'wali-123', nama_guru: 'Kumalasari, S.Pd., Gr.', username: 'kumalasari' };
  assert.equal(teacherAccountForAssignment(teacher, [account], [teacher]), account);
  assert.equal(teacherAccountForAssignment(teacher, [account, { ...account, kode: 'wali-456' }], [teacher]), undefined);
});

test('koma pada nama yang bukan gelar tidak diabaikan', () => {
  const teacher = { username: 'lokal', nama: 'Ahmad, Fauzi' };
  assert.equal(teacherAccountForAssignment(teacher, [{ kode: 'wali-1', nama_guru: 'Ahmad, Budi' }], [teacher]), undefined);
});

test('kode yang cocok tetapi nama berbeda tidak menghubungkan akun', () => {
  const teacher = { username: 'g1', nama: 'Nama Berbeda' };
  assert.equal(teacherAccountForAssignment(teacher, [{ kode: 'g1', nama_guru: 'Guru Lain' }], [teacher]), undefined);
});
