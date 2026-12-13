import test from 'node:test';
import assert from 'node:assert/strict';
import {ensureProfileRecovery,updateProfile,updateProfilePhoto,updateProfilePassword,readProfileOperation,closeProfileOperation} from '../src/lib/authApi.js';

test('backend lama tidak menerima perubahan profil yang akan dipulihkan',async t=>{
 const original=globalThis.fetch;t.after(()=>globalThis.fetch=original);globalThis.fetch=async()=>Response.json({});
 await assert.rejects(ensureProfileRecovery(),e=>e.status===412);
});
test('identitas akun dan ID proses ikut pada perubahan profil/foto/password',async t=>{
 const original=globalThis.fetch;t.after(()=>globalThis.fetch=original);
 const key='a'.repeat(32);const calls=[];
 globalThis.fetch=async(url,options)=>{calls.push([url,options]);assert.equal(options.headers['Idempotency-Key'],key);assert.equal(options.headers['X-Radistes-Account'],'7');return new Response(null,{status:204});};
 await updateProfile({nama:'Guru Uji'},key,7);await updateProfilePhoto(new Blob(['uji'],{type:'image/png'}),key,7);await updateProfilePassword('AwalUji123!','BaruUji123!',key,7);
 assert.deepEqual(calls.map(([url])=>url),['/api/v1/me','/api/v1/me/foto','/api/v1/me/password']);
});
test('pemeriksaan dan penutupan profil tidak mengirim password',async t=>{
 const original=globalThis.fetch;t.after(()=>globalThis.fetch=original);const calls=[];
 globalThis.fetch=async(url,options)=>{calls.push([url,options]);assert.equal(options.body,undefined);return Response.json({status:'selesai',jenis:'profil.password'});};
 const key='b'.repeat(32);await readProfileOperation(key);await closeProfileOperation(key);
 assert.equal(calls[0][1].method,'GET');assert.equal(calls[1][1].method,'POST');assert.equal(calls[1][0],`/api/v1/me/operasi/${key}/tutup`);
});
