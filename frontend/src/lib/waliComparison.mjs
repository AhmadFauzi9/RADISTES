// Keep the operator's proposed rows separate from the latest server data.
export function compareWaliAssignments(proposed, latest) {
  return proposed.map(row => {
    const current = latest.find(item => item.kode === row.rombel);
    return {
      rombel: row.rombel,
      currentName: current?.wali || '',
      currentPhone: current?.telepon || '',
      proposedName: row.nama || '',
      proposedPhone: row.telepon || '',
      missing: !current,
    };
  });
}

export function comparisonIsCurrent(comparison, scope, contents, classes) {
  return Boolean(comparison && comparison.scope === scope && comparison.contents === contents && comparison.listAtFetch === classes && !comparison.rows.some(row => row.missing));
}
