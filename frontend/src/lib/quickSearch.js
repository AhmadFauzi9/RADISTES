import { isAdminRole } from './roles.mjs';

export function quickSearch(query, user, classes, rosters, subjects) {
  const term = query.trim().toLocaleLowerCase('id-ID');
  if (!term || !user) return [];
  const matches = values => values.some(value => String(value ?? '').toLocaleLowerCase('id-ID').includes(term));
  const allowedClasses = isAdminRole(user.role) ? classes : classes.filter(item => Object.hasOwn(rosters, item.id));
  const allowedIds = new Set(allowedClasses.map(item => item.id));
  const result = [];
  for (const item of allowedClasses) if (matches([item.id, item.nama])) result.push({ key:`kelas:${item.id}`, label:`Kelas ${item.id}`, detail:'Rombel' });
  for (const [classId, students] of Object.entries(rosters)) {
    if (!allowedIds.has(classId)) continue;
    for (const student of students) if (matches([student.nama, student.nis, student.nisn])) result.push({ key:`siswa:${classId}:${student.id}`, label:student.nama, detail:`NIS ${student.nis} · Kelas ${classId}` });
  }
  const allowedSubjects = user.role === 'gurumapel'
    ? subjects.filter(subject => user.assignments?.some(assignment => assignment.subjectKey === subject.key && allowedIds.has(assignment.classId)))
    : subjects;
  for (const item of allowedSubjects) if (matches([item.name, item.short])) result.push({ key:`mapel:${item.key}`, label:item.name, detail:`Mata pelajaran · ${item.short}` });
  return result;
}
