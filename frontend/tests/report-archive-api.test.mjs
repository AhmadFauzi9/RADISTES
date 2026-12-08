import test from 'node:test';
import assert from 'node:assert/strict';
import { ArchiveUncertainError, publishReportArchive, readReportArchivePdf, prepareReportArchive } from '../src/lib/reportArchiveApi.js';

const hash = 'a'.repeat(64);
const documents = [{ studentId: 12, pdf: new Blob(['%PDF-1.4\n%%EOF'], { type: 'application/pdf' }) }];

test('penerbitan mengirim berkas siswa dan menerima identitas versi', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (url, request) => {
    assert.equal(url, '/api/v1/rombel/3/arsip-raport?periode_id=4');
    assert.equal(request.method, 'POST');
    assert.equal(request.body.get('sha256'), hash);
    assert.equal(request.body.get('dokumen').name, '12.pdf');
    return Response.json({ id: 8, versi: 1 }, { status: 201 });
  };
  assert.deepEqual(await publishReportArchive(3, 4, hash, '', documents), { id: 8, versi: 1 });
});

test('hasil yang tidak pasti dibedakan dari penolakan server', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  for (const response of [() => { throw new Error('offline'); }, () => new Response('', { status: 500 }), () => new Response('', { status: 408 }), () => Response.json({})]) {
    globalThis.fetch = async () => response();
    await assert.rejects(publishReportArchive(3, 4, hash, '', documents), ArchiveUncertainError);
  }
  globalThis.fetch = async () => Response.json({ error: 'Sumber berubah' }, { status: 409 });
  await assert.rejects(publishReportArchive(3, 4, hash, '', documents), error => !(error instanceof ArchiveUncertainError) && error.message === 'Sumber berubah');
});

test('menolak dokumen ganda sebelum menghubungi server', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = () => { throw new Error('Tidak boleh menghubungi server'); };
  await assert.rejects(publishReportArchive(3, 4, hash, '', [...documents, ...documents]), /ganda/);
});

test('menolak sumber template yang tidak dikenal dan respons bukan PDF', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => Response.json({ sumber: {}, sha256: hash, template_versi: 'versi-lain' });
  await assert.rejects(prepareReportArchive(3, 4), /template/);
  globalThis.fetch = async () => new Response('html', { headers: { 'content-type': 'text/html' } });
  await assert.rejects(readReportArchivePdf(1, 12), /bukan PDF/);
});
