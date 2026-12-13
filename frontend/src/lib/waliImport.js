export function waliTemplateRows(classes) {
  return [
    ['KELAS', 'WALI KELAS', 'NO TELPON'],
    ...classes.map(item => [item.nama, item.wali, item.telp]),
  ];
}

// Template rows without a wali name are intentionally left unassigned.
export function readWaliImportRows(rows, columns, validClasses) {
  const classes = new Set(validClasses.map(value => String(value).trim().toUpperCase()));
  const items = [], errors = [], occurrences = new Map();
  for (let i = columns.start; i < rows.length; i++) {
    const row = rows[i] || [];
    const kelas = String(row[columns.kelas] ?? '').trim().toUpperCase();
    if (String(row[columns.wali] ?? '').trim() && classes.has(kelas)) occurrences.set(kelas, [...(occurrences.get(kelas) || []), i + 1]);
  }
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
    if (occurrences.get(kelas).length > 1) {
      errors.push({ row: i + 1, message: `Kelas ${kelas} tercantum lebih dari sekali (baris ${occurrences.get(kelas).join(', ')}).` });
      continue;
    }
    items.push({ row: i + 1, kelas, wali, telp });
  }
  return { items, errors };
}
