import { trackMutation } from "./pendingMutations.mjs";
import { newOperationKey } from "./retryOperation.mjs";
import {
  saveSubjectCatalogToServer,
  readAdminOperation,
  closeSubjectCatalogOperation,
  readCatalogRecovery,
  reserveCatalogRecovery,
  finishCatalogRecovery,
} from "./authApi.js";

const databaseName = "radister-catalog-pending-v1";
const channelName = databaseName;
const sourceId = Math.random().toString(36).slice(2);

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB)
      return reject(
        new Error("Penyimpanan pemulihan mata pelajaran tidak tersedia."),
      );
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("operations");
    request.onerror = () =>
      reject(request.error || new Error("Penyimpanan pemulihan gagal dibuka."));
    request.onblocked = () =>
      reject(new Error("Penyimpanan pemulihan sedang digunakan tab lain."));
    request.onsuccess = () => resolve(request.result);
  });
}

async function transact(accountId, mode, action) {
  if (!accountId) throw new Error("Identitas akun tidak tersedia.");
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("operations", mode),
        request = action(tx.objectStore("operations"), String(accountId));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => {};
      tx.onabort = () =>
        reject(
          tx.error ||
            request.error ||
            new Error("Penyimpanan pemulihan dibatalkan."),
        );
    });
  } finally {
    db.close();
  }
}

function validate(record, accountId) {
  if (
    !record ||
    record.accountId !== String(accountId) ||
    !/^[a-f0-9]{32}$/.test(record.key || "") ||
    !Number.isSafeInteger(record.revision) ||
    record.revision < 0 ||
    !Array.isArray(record.items)
  )
    throw new Error("Catatan pemulihan mata pelajaran tidak valid.");
  return record;
}

function notify(accountId) {
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(channelName);
      channel.postMessage({ accountId: String(accountId), sourceId });
      channel.close();
    }
  } catch {}
}

export function subscribeCatalogOperations(accountId, onChange) {
  try {
    if (!accountId || typeof BroadcastChannel === "undefined") return () => {};
    const channel = new BroadcastChannel(channelName);
    channel.onmessage = (event) => {
      if (
        event.data?.accountId === String(accountId) &&
        event.data?.sourceId !== sourceId
      )
        onChange();
    };
    return () => channel.close();
  } catch {
    return () => {};
  }
}

export async function readPendingCatalogOperation(accountId) {
  let record, storageError;
  try { record=await transact(accountId,'readonly',(store,key)=>store.get(key)); }
  catch(error){storageError=error}
  if(record)validate(record,accountId);
  let response;
  try { response=await readCatalogRecovery(accountId,record?.key || ''); }
  catch(error){if(record && ![401,403,409].includes(error.status))return {...record,serverUnavailable:true};throw error}
  if(response?.allowed===false)return null;
  if(!response || !Object.hasOwn(response,'proses') || typeof response.local_final!=='boolean')throw new Error('Pemulihan katalog server tidak lengkap.');
  if(record && response.local_final && response.proses?.key!==record.key){await clearLocal(accountId,record.key);record=null}
  if(response.proses)return {...validate(response.proses,accountId),serverBacked:true};
  if(storageError)throw storageError;
  return record || null;
}

async function clearLocal(accountId, operationKey) {
  await transact(accountId, "readwrite", (store, key) => {
    const request = store.get(key);
    request.onsuccess = () => {
      if (request.result?.key === operationKey) store.delete(key);
    };
    return request;
  });
  notify(accountId);
}

async function clear(accountId,key){
  const result=await finishCatalogRecovery(accountId,key);
  if(result?.ok!==true)throw new Error('Pembersihan pemulihan katalog server belum pasti.');
  if(globalThis.indexedDB)await clearLocal(accountId,key);else notify(accountId);
}

async function executeCatalogOperation(accountId,record,signal,newRequest=false){
  try {
    const reserved=await reserveCatalogRecovery(accountId,record,signal);
    if(reserved?.ok!==true)throw new Error('Pendaftaran pemulihan katalog belum dapat dipastikan.');
  }catch(error){
    if(error?.status && error.status!==408 && error.status<500){
      if(newRequest || error.status===410){if(globalThis.indexedDB)await clearLocal(accountId,record.key);if(error.status===409)error.pendingCatalog=true}
      else error.pendingCatalog=true;
    }
    throw error;
  }
  try {
    const result=await saveSubjectCatalogToServer(record.items,record.revision,signal,record.key,accountId);
    if(!validResult(result))throw new Error('Hasil penyimpanan mata pelajaran belum pasti.');
    await clear(accountId,record.key);return result;
  }catch(error){
    if(error?.status && error.status!==408 && error.status<500){
      try{await closeSubjectCatalogOperation(record.key,accountId);await clear(accountId,record.key)}
      catch{const uncertain=new Error('Hasil proses mata pelajaran perlu diperiksa melalui pemulihan server.');uncertain.pendingCatalog=true;throw uncertain}
    }
    throw error;
  }
}

function validResult(result) {
  return Number.isSafeInteger(result?.revision) && result.revision > 0;
}

async function startCatalogOperationInternal(
  accountId,
  items,
  revision,
  signal,
) {
  const record = validate(
    { accountId: String(accountId), key: newOperationKey(), items, revision },
    accountId,
  );
  try {
    await transact(accountId, "readwrite", (store, key) =>
      store.add(record, key),
    );
    notify(accountId);
  } catch (cause) {
    const error = new Error(
      cause?.name === "ConstraintError"
        ? "Proses mata pelajaran sebelumnya belum selesai. Periksa proses tersebut."
        : "Penyimpanan pemulihan tidak tersedia atau penuh. Perubahan belum dikirim.",
    );
    error.status = 412;
    error.pendingCatalog = cause?.name === "ConstraintError";
    throw error;
  }
  return executeCatalogOperation(accountId,record,signal,true);
}

async function retryPendingCatalogOperationInternal(accountId) {
  const record = await readPendingCatalogOperation(accountId);
  if (!record) throw new Error("Proses mata pelajaran tidak ditemukan.");
  return executeCatalogOperation(accountId,record);
}

export async function checkPendingCatalogOperation(accountId) {
  const record = await readPendingCatalogOperation(accountId);
  if (!record) throw new Error("Proses mata pelajaran tidak ditemukan.");
  const result = await readAdminOperation(record.key);
  if (
    result?.status !== "selesai" ||
    result.jenis !== "mata_pelajaran.simpan" ||
    !validResult(result.hasil)
  )
    throw new Error(
      "Hasil proses mata pelajaran tidak lengkap atau tidak sesuai.",
    );
  await clear(accountId, record.key);
  return result.hasil;
}

async function closePendingCatalogOperationInternal(accountId) {
  const record = await readPendingCatalogOperation(accountId);
  if (!record) throw new Error("Proses mata pelajaran tidak ditemukan.");
  const result = await closeSubjectCatalogOperation(record.key,accountId);
  if (
    result?.status !== "dibatalkan" &&
    !(result?.status === "selesai" && validResult(result))
  )
    throw new Error(
      "Hasil proses mata pelajaran tidak lengkap atau tidak sesuai.",
    );
  await clear(accountId, record.key);
  return result;
}

export function startCatalogOperation(...args) {
  return trackMutation(() => startCatalogOperationInternal(...args));
}

export function retryPendingCatalogOperation(...args) {
  return trackMutation(() => retryPendingCatalogOperationInternal(...args));
}

export function closePendingCatalogOperation(...args) {
  return trackMutation(() => closePendingCatalogOperationInternal(...args));
}
