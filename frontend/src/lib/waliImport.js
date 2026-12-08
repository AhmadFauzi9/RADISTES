// Template rows without a wali name are intentionally left unassigned.
export function readWaliImportRows(rows, columns, validClasses) {
  const classes = new Set(validClasses.map(value => String(value).trim().toUpperCase()));
  const items = [], errors = [];
  for (let i = columns.start; i < rows.length; i++) {
    const row = rows[i] || [];
    const kelas = String(row[columns.kelas] ?? '').trim().toUpperCase();
    const wali = String(row[columns.wali] ?? '').trim();
    const telp = String(row[columns.telp] ?? '').trim();
    if (!wali) continue;
    if (!kelas || !classes.has(kelas)) {
      errors.push({ row: i + 1, message: kelas ? `Kelas ${kelas} tidak ada di master kelas.` : 'Kelas belum diisi.' });
      continue;
    }
    items.push({ kelas, wali, telp: telp || '-' });
  }
  return { items, errors };
}
