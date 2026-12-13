// Comparison is tied to the exact form, list and session that requested it.
export function teacherComparisonCurrent(comparison, scope, form, teachers) {
  return Boolean(comparison && comparison.scope === scope && comparison.form === JSON.stringify(form) && comparison.list === teachers && comparison.teacher && comparison.latestClasses.length);
}

export function teacherAssignmentComparison(teacher, subject, chosenClasses) {
  return {
    teacher,
    latestClasses: [...new Set((teacher?.assignments || []).filter(item => item.subjectKey === subject).map(item => item.classId))].sort(),
    chosenClasses: [...new Set(chosenClasses)].sort(),
  };
}
