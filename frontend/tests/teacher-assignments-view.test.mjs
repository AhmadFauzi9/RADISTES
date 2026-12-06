import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../src/lib/teacherAssignmentsView.js', import.meta.url), 'utf8');
const { filterTeacherRows } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const teacher = { username: 'guru1', nama: 'Guru Satu', assignments: [
  { classId: '7A', subjectKey: 'ipa' }, { classId: '8A', subjectKey: 'ipa' }, { classId: '8B', subjectKey: 'mat' },
] };
const blank = { search: '', level: '', section: '', subject: '' };

test('satu guru tampil satu kali dengan semua penugasan', () => {
  const rows = filterTeacherRows([teacher], blank);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].matching.length, 3);
});

test('filter kelas dan mapel memakai penugasan yang sama', () => {
  assert.equal(filterTeacherRows([teacher], { ...blank, level: '8', section: 'A', subject: 'ipa' })[0].matching.length, 1);
  assert.equal(filterTeacherRows([teacher], { ...blank, level: '7', subject: 'mat' }).length, 0);
});

test('guru tanpa penugasan tampil jika tidak ada filter penugasan', () => {
  const noAssignments = { username: 'guru2', nama: 'Guru Dua', assignments: [] };
  assert.equal(filterTeacherRows([noAssignments], blank).length, 1);
  assert.equal(filterTeacherRows([noAssignments], { ...blank, level: '7' }).length, 0);
});
