import { correctClassLedger, saveReportSupport, readLedgerWriteOperation, ensureLedgerWriteRecovery } from './authApi.js';
import { newOperationKey } from './retryOperation.mjs';
import { trackMutation } from './pendingMutations.mjs';
import { isUncertainOutcome } from './uncertainOutcome.js';

const database = 'radister-ledger-writes-v1';
export const ledgerWriteEvent = 'radister:ledger-write';
function notify() {
  if(typeof window!=='undefined') window.dispatchEvent(new Event(ledgerWriteEvent));
  try { const channel=new BroadcastChannel(database);channel.postMessage('changed');channel.close(); } catch {}
}
export function subscribeLedgerWrites(refresh) {
  if(typeof window==='undefined') return ()=>{};
  window.addEventListener(ledgerWriteEvent,refresh);window.addEventListener('focus',refresh);
  let channel;try{channel=new BroadcastChannel(database);channel.onmessage=refresh;}catch{}
  return ()=>{window.removeEventListener(ledgerWriteEvent,refresh);window.removeEventListener('focus',refresh);channel?.close();};
}
async function access(mode,action) {
  if(!globalThis.indexedDB) throw new Error('Penyimpanan pemulihan Leger tidak tersedia.');
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(database,1);r.onupgradeneeded=()=>r.result.createObjectStore('operations');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error('Penyimpanan pemulihan Leger sedang digunakan.'));});
  try{return await new Promise((resolve,reject)=>{const tx=db.transaction('operations',mode),r=action(tx.objectStore('operations'));tx.oncomplete=()=>resolve(r.result);tx.onabort=()=>reject(tx.error||r.error||new Error('Catatan pemulihan Leger gagal disimpan.'));tx.onerror=()=>{};});}finally{db.close();}
}
function validate(r) {
  if(!r||!/^\d+$/.test(r.accountId)||!['nilai','pendukung'].includes(r.kind)||!/^[a-f0-9]{32}$/.test(r.key)||!Number.isSafeInteger(r.classId)||r.classId<1||!Number.isSafeInteger(r.periodId)||r.periodId<1||!r.data||typeof r.slot!=='string') throw new Error('Catatan pemulihan Leger tidak valid.');
  return r;
}
export async function readLedgerWrites(accountId,classId,periodId) {
  const records=await access('readonly',s=>s.getAll());
  return records.filter(r=>r.accountId===String(accountId)&&r.classId===classId&&r.periodId===periodId).map(validate);
}
async function clear(record) {
  await access('readwrite',s=>{const r=s.get(record.slot);r.onsuccess=()=>{if(r.result?.key===record.key)s.delete(record.slot);};return r;});notify();
}
function validResult(record,value) {
  if(record.kind==='nilai'&&value!==undefined&&value?.ok!==true)throw new Error('Hasil koreksi nilai belum dapat dipastikan.');
  if(record.kind==='pendukung'&&(!Number.isSafeInteger(value?.revisi)||value.revisi<1)) throw new Error('Hasil penyimpanan data pendukung belum dapat dipastikan.');
  return record.kind==='nilai'?{ok:true}:value;
}
async function execute(record,newRequest=false) {
  let uncertain=false;
  for(let attempt=0;attempt<2;attempt++) {
    try {
      const r=record.kind==='nilai'
        ?await correctClassLedger(record.classId,record.periodId,record.data.rows,record.accountId,record.key)
        :await saveReportSupport(record.classId,record.periodId,record.data.studentId,record.data.revision,record.data.snapshot,record.accountId,record.key);
      const result=validResult(record,r);await clear(record);return result;
    }catch(error){
      if(isUncertainOutcome(error)){uncertain=true;if(attempt===0&&error.name!=='AbortError')continue;}
      if(newRequest&&!uncertain)await clear(record);
      else error.pendingLedger=true;
      throw error;
    }
  }
}
export function startLedgerWrite(accountId,kind,classId,periodId,data,label) {
  return trackMutation(async()=>{
    try{await ensureLedgerWriteRecovery();}catch(cause){const error=new Error(`Perubahan belum dikirim: ${cause.message}`);error.status=isUncertainOutcome(cause)?412:cause.status;throw error;}
    const identity=kind==='nilai'?`${data.rows[0].siswa_id}:${data.rows[0].mapel_kode}`:`${data.studentId}:pendukung`;
    const record=validate({accountId:String(accountId),kind,classId,periodId,data:structuredClone(data),label,key:newOperationKey(),slot:`${accountId}:${periodId}:${classId}:${identity}`});
    try{await access('readwrite',s=>s.add(record,record.slot));notify();}
    catch(cause){const error=new Error(cause?.name==='ConstraintError'?'Masih ada penyimpanan untuk siswa/bagian ini yang perlu diperiksa pada panel pemulihan Leger.':'Catatan pemulihan Leger tidak dapat disimpan. Perubahan belum dikirim.');error.status=412;error.pendingLedger=cause?.name==='ConstraintError';throw error;}
    return execute(record,true);
  });
}
async function owned(accountId,record) {
  validate(record);
  if(record.accountId!==String(accountId))throw new Error('Akun pemilik proses berbeda. Buka kembali Leger dengan akun yang benar.');
  await ensureLedgerWriteRecovery();
}
export function retryLedgerWrite(accountId,record) {
  return trackMutation(async()=>{await owned(accountId,record);return execute(record);});
}
export function inspectLedgerWrite(accountId,record,closing=false) {
  return trackMutation(async()=>{
    await owned(accountId,record);
    const response=await readLedgerWriteOperation(record.classId,record.periodId,record.key,record.accountId,closing);
    if(response?.hasil?.periode_id!==record.periodId||response?.hasil?.rombel_id!==record.classId)throw new Error('Hasil proses tidak sesuai kelas atau periode asal.');
    if(response.status==='dibatalkan'&&response.jenis==='leger.dibatalkan'){await clear(record);return response;}
    if(response.status!=='selesai'||response.jenis!==(record.kind==='nilai'?'leger.koreksi':'leger.pendukung'))throw new Error('Hasil penyimpanan Leger belum dapat dipastikan.');
    validResult(record,response.hasil);await clear(record);return response;
  });
}
