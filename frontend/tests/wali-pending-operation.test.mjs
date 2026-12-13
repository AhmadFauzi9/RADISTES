import test from 'node:test';
import assert from 'node:assert/strict';
import { readWaliPending, writeWaliPending, clearWaliPending } from '../src/lib/waliPendingOperation.mjs';
import { saveWaliAssignments, importWaliAssignments } from '../src/lib/authApi.js';

test('catatan proses dan data permintaan terpisah untuk akun dan periode tanpa sandi', () => {
  const data = new Map();
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
  const process = '0123456789abcdef0123456789abcdef';
  const request = { periodId: 1, year: '2026/2027', semester: 'GANJIL', rows: [{ rombel:'7A', nama:'Guru Uji', telepon:'0812', kode_wali_asal:'', nama_wali_asal:'', telepon_asal:'' }] };
  writeWaliPending(storage, '1\0' + '2026/2027\0GANJIL', process, request);
  assert.deepEqual(readWaliPending(storage, '1\0' + '2026/2027\0GANJIL'), { key: process, request });
  assert.equal(readWaliPending(storage, '2\0' + '2026/2027\0GANJIL'), null);
  assert.equal(readWaliPending(storage, '1\0' + '2026/2027\0GENAP'), null);
  assert.doesNotMatch([...data.values()][0], /password|sandi/i);
  clearWaliPending(storage, '1\0' + '2026/2027\0GANJIL');
  assert.equal(data.size, 0);
});

test('fungsi pencatatan meneruskan penolakan penyimpanan browser', () => {
  const unavailable = { setItem() { throw new Error('penyimpanan ditolak'); } };
  const request = { periodId:1, year:'2026/2027', semester:'GANJIL', rows:[{rombel:'7A',nama:'Guru',telepon:'',kode_wali_asal:'',nama_wali_asal:'',telepon_asal:''}] };
  assert.throws(() => writeWaliPending(unavailable, '1\0periode', '0123456789abcdef0123456789abcdef', request), /penyimpanan ditolak/);
});

test('pengulangan penugasan memakai identitas dan isi yang sama', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  const key = '0123456789abcdef0123456789abcdef';
  globalThis.fetch = async (url, options) => {
    requests.push({ url, key: options.headers['Idempotency-Key'], body: options.body });
    if (requests.length === 1) throw new TypeError('respons terputus');
    return { ok: true, status: 200, json: async () => ({ baru: [], updated: 1 }) };
  };
  try {
    await saveWaliAssignments(1, '2026/2027', 'GANJIL', [{ rombel: '7A', nama: 'Guru Uji' }], key);
    assert.equal(requests.length, 2);
    assert.deepEqual(requests[0], requests[1]);
    assert.equal(requests[0].key, key);
  } finally { globalThis.fetch = originalFetch; }
});

test('respons penugasan tidak lengkap diulang dan tetap dianggap belum pasti jika berulang', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return { ok: true, status: 200, json: async () => ({ baru: [], updated: 0 }) };
  };
  try {
    await assert.rejects(saveWaliAssignments(1, '2026/2027', 'GANJIL', [{ rombel: '7A', nama: 'Guru Uji' }], '0123456789abcdef0123456789abcdef'), /tidak lengkap/);
    assert.equal(calls, 2);
  } finally { globalThis.fetch = originalFetch; }
});

test('impor disimpan untuk pengulangan dengan nomor baris dan identitas yang sama', async () => {
  const data = new Map();
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const key = '0123456789abcdef0123456789abcdef';
  const rows = [{ row: 8, assignment: { rombel:'7A', nama:'Guru Uji', telepon:'', kode_wali_asal:'', nama_wali_asal:'', telepon_asal:'' } }];
  const request = { kind:'impor', periodId:1, year:'2026/2027', semester:'GANJIL', rows };
  writeWaliPending(storage, '1\0periode', key, request);
  assert.deepEqual(readWaliPending(storage, '1\0periode'), { key, request });
  const originalFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, options) => {
    sent.push({url, key:options.headers['Idempotency-Key'], body:options.body});
    if (sent.length === 1) throw new TypeError('respons terputus');
    return {ok:true, status:200, json:async () => ({baru:[], hasil:[{row:8, kelas:'7A', error:{error:'Konflik'}}]})};
  };
  try {
    const result = await importWaliAssignments(1, '2026/2027', 'GANJIL', rows, key);
    assert.equal(result.hasil[0].error.error, 'Konflik');
    assert.deepEqual(sent[0], sent[1]);
    assert.match(sent[0].url, /penugasan\/impor/);
  } finally { globalThis.fetch = originalFetch; }
});

test('hasil impor yang kehilangan baris tidak dianggap selesai', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ok:true,status:200,json:async () => ({baru:[],hasil:[]})});
  try {
    await assert.rejects(importWaliAssignments(1, '2026/2027', 'GANJIL', [{row:3,assignment:{}}], '0123456789abcdef0123456789abcdef'), /tidak lengkap/);
  } finally { globalThis.fetch = originalFetch; }
});
