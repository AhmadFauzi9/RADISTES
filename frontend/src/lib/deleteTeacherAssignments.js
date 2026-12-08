export function isUncertainTeacherMutation(error) {
  return !error?.status || error.status === 408 || error.status >= 500;
}

// Keep definite failures available for correction, but stop after an uncertain
// response because the server may have completed that deletion.
export async function deleteTeacherAssignments(items, remove) {
  const failed = [];
  let deleted = 0;
  for (let index = 0; index < items.length; index++) {
    try {
      await remove(items[index].id);
      deleted++;
    } catch (error) {
      if (isUncertainTeacherMutation(error)) {
        return { deleted, failed, uncertain: items[index], unprocessed: items.slice(index + 1) };
      }
      failed.push({ ...items[index], message: error.message });
    }
  }
  return { deleted, failed, uncertain: null, unprocessed: [] };
}
