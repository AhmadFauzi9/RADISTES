// Refresh an already-published class after relocking. First publication remains
// explicit. Dependencies are supplied by the provider and isolated in tests.
export async function refreshRelockedReportArchive(target, deps) {
  const { accountId, periodId, classId, className } = target;
  const check = () => { if (!deps.isCurrent()) throw new Error('Akun atau periode berubah. Periksa arsip dengan akun pemilik proses.'); };
  const scope = `radister:archive-pending:${accountId}:${periodId}:${classId}`;
  check();
  deps.progress('Memeriksa arsip raport yang sudah diterbitkan...');
  const versions = await deps.list(classId, periodId);
  check();
  if (!versions.versi.length) return null;
  if (deps.templateStatus(deps.fingerprint, versions) !== 'synchronized') throw new Error('Template belum sinkron. Muat ulang aplikasi sebelum memperbarui PDF.');
  let record = await deps.readPending(scope);
  check();
  if (record && (!record.relock || record.accountId !== accountId || record.periodId !== periodId || record.classId !== classId)) throw new Error('Masih ada penerbitan arsip yang perlu diperiksa. Buka Raport → Arsip pada kelas ini.');
  if (!record) {
    const source = await deps.prepare(classId, periodId);
    check();
    const view = deps.mapSource(source.sumber);
    if (!view.students.length || view.students.length > 100) throw new Error('Pembaruan PDF memerlukan 1–100 siswa per kelas.');
    const documents = [];
    let total = 0;
    for (const [index, student] of view.students.entries()) {
      check();
      deps.progress(`Memperbarui PDF ${index + 1} dari ${view.students.length} · ${student.nama}`);
      let bytes;
      try { bytes = await deps.render(view, index); }
      catch (error) { throw new Error(`PDF ${student.nama} (NIS ${student.nis}) gagal dibuat: ${error.message}`); }
      check();
      total += bytes.byteLength;
      if (!bytes.byteLength || bytes.byteLength > 20 * 1024 * 1024 || total > 100_000_000) throw new Error(`Ukuran PDF ${student.nama} (NIS ${student.nis}) atau total kiriman melebihi batas arsip.`);
      documents.push({ studentId: student.id, pdf: new Blob([bytes], { type: 'application/pdf' }) });
    }
    record = { relock: true, key: deps.newKey(), accountId, periodId, classId, hash: source.sha256, reason: `Pembaruan otomatis setelah Leger ${className} dikunci ulang.`, documents, templateVersion: source.template_versi, templateFingerprint: deps.fingerprint };
    await deps.writePending(scope, record);
  }
  check();
  deps.progress('Menyimpan PDF raport terbaru ke arsip...');
  // A failed/lost response leaves the same key and PDFs for retry, also through
  // the existing archive modal. Never regenerate a different request on retry.
  const result = await deps.publish(classId, periodId, record.hash, record.reason, record.documents, record.templateVersion, record.templateFingerprint, record.key);
  check();
  await deps.clearPending(scope);
  return result;
}
