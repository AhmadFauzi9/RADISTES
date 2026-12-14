export function gradeDraftKey(
  username,
  schoolYear,
  semester,
  classId,
  subjectKey,
) {
  if (!username || !classId || !subjectKey) return "";
  return (
    "radister_grade_draft:" +
    JSON.stringify([username, schoolYear, semester, classId, subjectKey])
  );
}

// A completed save belongs only to the draft that is still displayed.
export function applySavedDraft(previous, key, grades, revision) {
  return previous?.key === key ? { key, grades, revision } : previous;
}

// Only legacy browser drafts use this prefix. Server drafts are not stored here.
export function removeLegacyGradeDrafts(storage) {
  const keys = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith("radister_grade_draft:")) keys.push(key);
  }
  keys.forEach((key) => storage.removeItem(key));
  return keys.length;
}
