// Teacher identity, rather than display name, determines duplicate assignment.
export function duplicateWaliAssignments(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!row.kode_guru) continue;
    const group = groups.get(row.kode_guru) || { kode: row.kode_guru, nama: row.wali || '', kelas: [] };
    group.kelas.push(row.kode);
    groups.set(row.kode_guru, group);
  }
  return [...groups.values()].filter(group => group.kelas.length > 1);
}

export function activeWaliClass(rows) {
  return rows.length === 1 ? rows[0].kode : null;
}
