const batchSize = 250;

// Each successful request is recorded before the next request starts. If a
// request is interrupted, its outcome is uncertain and it is not retried.
export async function processStudentImport(checked, send, onProgress = () => {}) {
  const failures = {};
  const pending = [];
  for (const row of checked) {
    if (row.error) failures[row.row_number] = row.error;
    else pending.push(row);
  }
  let imported = 0;
  for (let offset = 0; offset < pending.length; offset += batchSize) {
    const batch = pending.slice(offset, offset + batchSize);
    onProgress({ processed: offset, total: pending.length, imported });
    const payload = batch.map(({ error: _error, parseError: _parseError, source_sheet: _sheet, source_row: _sourceRow, source_year: _sourceYear, ...row }) => row);
    try {
      const result = await send(payload);
      const batchRows = new Set(batch.map(row => row.row_number));
      const failedRows = new Set();
      if (!result || !Number.isInteger(result.imported) || result.imported < 0 || result.imported > batch.length || !Array.isArray(result.failed) || result.imported + result.failed.length !== batch.length || batchRows.size !== batch.length) throw new Error('Hasil server tidak lengkap.');
      for (const failure of result.failed) {
        if (!failure || !batchRows.has(failure.row_number) || failedRows.has(failure.row_number) || typeof failure.error !== 'string' || !failure.error.trim()) throw new Error('Hasil server tidak lengkap.');
        failedRows.add(failure.row_number);
      }
      imported += result.imported;
      for (const failure of result.failed) failures[failure.row_number] = failure.error;
    } catch (error) {
      for (const row of batch) failures[row.row_number] = error?.notSent ? 'Belum dikirim karena peringatan Wali dibatalkan.' : 'Hasil tidak dapat dipastikan. Periksa daftar siswa sebelum mencoba lagi.';
      for (const row of pending.slice(offset + batch.length)) failures[row.row_number] = error?.notSent ? 'Belum diproses karena impor dihentikan.' : 'Belum diproses karena pengiriman sebelumnya terputus.';
      break;
    }
  }
  return { imported, failures, remaining: checked.filter(row => Object.hasOwn(failures, row.row_number)).map(row => row.row_number) };
}
