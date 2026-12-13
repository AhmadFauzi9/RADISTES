import test from 'node:test';
import assert from 'node:assert/strict';
import {ensureSettingsRecovery,readWaliSettingsOperation} from '../src/lib/authApi.js';
test('server lama tidak mengizinkan pemulihan pengaturan',async t=>{const original=globalThis.fetch;t.after(()=>globalThis.fetch=original);globalThis.fetch=async()=>Response.json({});await assert.rejects(ensureSettingsRecovery(),e=>e.status===412)});
test('status pengaturan wali terikat kelas, periode dan proses',async t=>{const original=globalThis.fetch;t.after(()=>globalThis.fetch=original);globalThis.fetch=async(url,options)=>{assert.equal(url,'/api/v1/rombel/3/operasi-pengaturan/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa?periode_id=9');assert.equal(options.method,'GET');return Response.json({status:'selesai',jenis:'pengaturan_wali.simpan',hasil:{revision:2}})};assert.equal((await readWaliSettingsOperation(3,9,'a'.repeat(32))).hasil.revision,2)});
