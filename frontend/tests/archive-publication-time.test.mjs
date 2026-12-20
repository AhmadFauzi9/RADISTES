import test from 'node:test';
import assert from 'node:assert/strict';
import { formatArchivePublicationTime } from '../src/lib/archivePublicationTime.mjs';

test('waktu UTC arsip ditampilkan sebagai WIB dengan format Indonesia',()=>{
  assert.equal(formatArchivePublicationTime('2026-12-19T07:05:00.123456Z'),'19 Des 2026, 14.05 WIB');
  assert.equal(formatArchivePublicationTime('2026-12-19T14:05:00+07:00'),'19 Des 2026, 14.05 WIB');
});
test('konversi WIB mengikuti pergantian tanggal dan tahun',()=>{
  assert.equal(formatArchivePublicationTime('2026-12-31T18:05:00Z'),'01 Jan 2027, 01.05 WIB');
  assert.equal(formatArchivePublicationTime('2026-12-19T17:00:00Z'),'20 Des 2026, 00.00 WIB');
});
test('hasil tidak mengikuti zona waktu perangkat',()=>{
  const before=process.env.TZ;
  try {for(const zone of ['UTC','America/Los_Angeles','Asia/Tokyo']){process.env.TZ=zone;assert.equal(formatArchivePublicationTime('2026-12-19T07:05:00Z'),'19 Des 2026, 14.05 WIB')}}
  finally {if(before===undefined)delete process.env.TZ;else process.env.TZ=before}
});
test('waktu kosong, rusak, atau tanpa zona tidak ditebak sebagai waktu lokal',()=>{
  for(const value of [null,undefined,'','bukan tanggal','2026-12-19T07:05:00','2026-12-19','rusakZ'])assert.equal(formatArchivePublicationTime(value),'Waktu tidak tersedia');
});
