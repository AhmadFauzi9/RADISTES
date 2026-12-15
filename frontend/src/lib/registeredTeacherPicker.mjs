export function filterRegisteredTeachers(teachers, query) {
  const words = String(query || '').trim().toLocaleLowerCase('id').split(/\s+/).filter(Boolean);
  return teachers.filter(teacher => words.every(word => `${teacher.nama} ${teacher.kodeKurikulum || ''}`.toLocaleLowerCase('id').includes(word)));
}

export function selectedRegisteredTeacher(teachers, id, name) {
  if (!id) return null;
  return teachers.find(teacher => String(teacher.id) === String(id) && teacher.nama === name) || null;
}
