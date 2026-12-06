export function filterTeacherRows(teachers, { search, level, section, subject }) {
  const term = search.trim().toLowerCase();
  return teachers.filter(teacher => !teacher.isAdmin && [teacher.nama, teacher.kodeKurikulum].some(value => String(value || '').toLowerCase().includes(term)))
    .flatMap(teacher => {
      const matching = (teacher.assignments || []).filter(item =>
        (!level || item.classId.startsWith(level)) &&
        (!section || item.classId.slice(1) === section) &&
        (!subject || item.subjectKey === subject)
      );
      return matching.length || !(level || section || subject) ? [{ teacher, matching }] : [];
    });
}
