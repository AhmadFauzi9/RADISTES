import test from 'node:test';
import assert from 'node:assert/strict';
import { ArchiveUncertainError, deleteReportArchiveStudent, publishReportArchive, readReportArchivePdf, prepareReportArchive } from '../src/lib/reportArchiveApi.js';

const hash = 'a'.repeat(64);
const fingerprint = 'b'.repeat(64);
const operationKey = 'c'.repeat(32);
const documents = [{ studentId: 12, pdf: new Blob(['%PDF-1.4\n%%EOF'], { type: 'application/pdf' }) }];

test('penerbitan mengirim berkas siswa dan menerima identitas versi', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (url, request) => {
    assert.equal(url, '/api/v1/rombel/3/arsip-raport?periode_id=4');
    assert.equal(request.method, 'POST');
    assert.equal(request.body.get('sha256'), hash);
    assert.equal(request.body.get('template_versi'), 'raport-sts-v3');
    assert.equal(request.body.get('template_sidik'), fingerprint);
    assert.equal(request.headers['Idempotency-Key'], operationKey);
    assert.equal(request.body.get('dokumen').name, '12.pdf');
    return Response.json({ id: 8, versi: 1 }, { status: 201 });
  };
  assert.deepEqual(await publishReportArchive(3, 4, hash, '', documents, 'raport-sts-v3', fingerprint, operationKey), { id: 8, versi: 1 });
});

test('versi yang disiapkan diteruskan ke permintaan penerbitan', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let calls = 0;
  globalThis.fetch = async (_url, request) => {
    calls++;
    if (calls === 1) return Response.json({ sumber: { format_version: 1 }, sha256: hash, template_versi: 'raport-sts-v3' });
    assert.equal(request.body.get('template_versi'), 'raport-sts-v3');
    assert.equal(request.body.get('sha256'), hash);
    return Response.json({ id: 8, versi: 1 }, { status: 201 });
  };
  const prepared = await prepareReportArchive(3, 4);
  const result = await publishReportArchive(3, 4, prepared.sha256, '', documents, prepared.template_versi, fingerprint, operationKey);
  assert.equal(result.versi, 1);
  assert.equal(calls, 2);
});

test('hasil yang tidak pasti dibedakan dari penolakan server', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  for (const response of [() => { throw new Error('offline'); }, () => new Response('', { status: 500 }), () => new Response('', { status: 408 }), () => Response.json({})]) {
    globalThis.fetch = async () => response();
    await assert.rejects(publishReportArchive(3, 4, hash, '', documents, 'raport-sts-v3', fingerprint, operationKey), ArchiveUncertainError);
  }
  globalThis.fetch = async () => Response.json({ error: 'Sumber berubah' }, { status: 409 });
  await assert.rejects(publishReportArchive(3, 4, hash, '', documents, 'raport-sts-v3', fingerprint, operationKey), error => !(error instanceof ArchiveUncertainError) && error.message === 'Sumber berubah');
});

test('alasan penolakan PDF beserta nama dan NIS diteruskan tanpa pengulangan', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const message = 'PDF raport Siswa Fiktif (NIS UJI001): terdapat 2 halaman; template raport saat ini memerlukan 1 halaman A4 per siswa.';
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ error: message }, { status: 422 }); };
  await assert.rejects(publishReportArchive(3, 4, hash, '', documents, 'raport-sts-v3', fingerprint, operationKey), error => error.status === 422 && error.message === message && !(error instanceof ArchiveUncertainError));
  assert.equal(calls, 1);
});

test('respons terputus diulang dengan identitas dan isi dokumen yang sama', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const requests = [];
  globalThis.fetch = async (_url, request) => {
    requests.push(request);
    if (requests.length === 1) throw new Error('respons terputus');
    return Response.json({ id: 8, versi: 1 }, { status: 201 });
  };
  assert.deepEqual(await publishReportArchive(3, 4, hash, '', documents, 'raport-sts-v3', fingerprint, operationKey), { id: 8, versi: 1 });
  assert.equal(requests.length, 2);
  assert.equal(requests[0].headers['Idempotency-Key'], operationKey);
  assert.equal(requests[1].headers['Idempotency-Key'], operationKey);
  assert.equal(await requests[0].body.get('dokumen').text(), await requests[1].body.get('dokumen').text());
});

test('penolakan sesudah respons pertama terputus tidak dianggap hasil pasti', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let calls = 0;
  globalThis.fetch = async () => { if (++calls === 1) throw new Error('terputus'); return Response.json({error:'Akses berubah'}, {status:403}); };
  await assert.rejects(publishReportArchive(3, 4, hash, '', documents, 'raport-sts-v3', fingerprint, operationKey), ArchiveUncertainError);
  assert.equal(calls, 2);
});

test('menolak dokumen ganda sebelum menghubungi server', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = () => { throw new Error('Tidak boleh menghubungi server'); };
  await assert.rejects(publishReportArchive(3, 4, hash, '', [...documents, ...documents], 'raport-sts-v3', fingerprint, operationKey), /ganda/);
  await assert.rejects(publishReportArchive(3, 4, hash, '', documents, 'versi-lain', fingerprint, operationKey), /template/);
  await assert.rejects(publishReportArchive(3, 4, hash, '', documents, 'raport-sts-v3', '', operationKey), /template/);
});

test('menerima 100 dokumen dan menolak 101 atau total di atas 100 MB', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let requests = 0;
  globalThis.fetch = async () => { requests++; return Response.json({ id: 8, versi: 1 }, { status: 201 }); };
  const many = Array.from({ length: 100 }, (_, i) => ({ studentId: i + 1, pdf: documents[0].pdf }));
  await publishReportArchive(3, 4, hash, '', many, 'raport-sts-v3', fingerprint, operationKey);
  await assert.rejects(publishReportArchive(3, 4, hash, '', [...many, { studentId: 101, pdf: documents[0].pdf }], 'raport-sts-v3', fingerprint, operationKey), /terlalu besar/);
  const large = new Blob([new Uint8Array(20_000_001)]);
  const oversizeTotal = Array.from({ length: 5 }, (_, i) => ({ studentId: i + 1, pdf: large }));
  await assert.rejects(publishReportArchive(3, 4, hash, '', oversizeTotal, 'raport-sts-v3', fingerprint, operationKey), /terlalu besar/);
  assert.equal(requests, 1);
});

test('menolak sumber template yang tidak dikenal dan respons bukan PDF', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => Response.json({ sumber: {}, sha256: hash, template_versi: 'versi-lain' });
  await assert.rejects(prepareReportArchive(3, 4), /template/);
  globalThis.fetch = async () => new Response('html', { headers: { 'content-type': 'text/html' } });
  await assert.rejects(readReportArchivePdf(1, 12), /bukan PDF/);
});

test('penghapusan arsip mengirim siswa, versi dan cakupan yang eksplisit', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (url, request) => {
    assert.equal(url, '/api/v1/arsip-raport/3/siswa/12?cakupan=semua');
    assert.equal(request.method, 'DELETE');
    return Response.json({ dihapus: 2 });
  };
  assert.equal(await deleteReportArchiveStudent(3, 12, 'semua'), 2);
  await assert.rejects(deleteReportArchiveStudent(3, 12, 'tidak-dikenal'), /Cakupan/);
});

test('unduhan arsip rusak meneruskan nama NIS versi dan alasan tanpa pengganti otomatis',async t=>{
  const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original});let calls=0;
  const message='Arsip raport Siswa Fiktif (NIS UJI001), versi 2, ID penerbitan 17: isi berkas tidak lengkap: terbaca 10 dari 20 byte yang tercatat. Unduhan dihentikan. Hubungi Admin untuk memeriksa atau memulihkan PDF asli dari cadangan; arsip tidak diganti otomatis.';
  globalThis.fetch=async()=>{calls++;return Response.json({error:message},{status:409})};
  await assert.rejects(readReportArchivePdf(17,12),error=>error.status===409&&error.message===message);
  assert.equal(calls,1);
});
