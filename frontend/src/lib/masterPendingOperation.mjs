import { readMasterRecovery, reserveMasterRecovery, finishMasterRecovery } from './authApi.js';
const prefix = "radister_master_pending_v1:";
const kinds = new Set([
  "class-add",
  "class-delete",
  "year-add",
  "year-activate",
]);
const keyPattern = /^[a-f0-9]{32}$/;
const yearPattern = /^\d{4}\/\d{4}$/;
const idPattern = /^[1-9]\d*$/;

function validOperation(value) {
  if (
    !value ||
    !keyPattern.test(value.key) ||
    !kinds.has(value.kind) ||
    !Array.isArray(value.args)
  )
    return false;
  const [first, second] = value.args;
  if (value.kind === "class-add")
    return (
      value.args.length === 2 &&
      typeof first === "string" &&
      yearPattern.test(first) &&
      typeof second === "string" &&
      /^[789][A-Z]$/.test(second)
    );
  if (value.kind === "year-add")
    return (
      value.args.length === 1 &&
      typeof first === "string" &&
      yearPattern.test(first)
    );
  return (
    value.args.length === 1 &&
    (typeof first === "string" || Number.isSafeInteger(first)) &&
    idPattern.test(String(first))
  );
}

export function readPendingMasterOperation(storage, accountId) {
  const raw = storage.getItem(prefix + accountId);
  if (!raw) return null;
  const value = JSON.parse(raw);
  if (!validOperation(value))
    throw new Error("Catatan proses master tidak valid.");
  return value;
}

export function writePendingMasterOperation(storage, accountId, value) {
  if (!accountId || !validOperation(value))
    throw new Error("Identitas proses master tidak valid.");
  storage.setItem(prefix + accountId, JSON.stringify(value));
}

export function clearPendingMasterOperation(storage, accountId) {
  storage.removeItem(prefix + accountId);
}

// IndexedDB reserves one operation atomically across tabs. Legacy records in
// localStorage are migrated without discarding a different pending operation.
const databaseName = "radister-master-pending-v2";
const sourceId = Math.random().toString(36).slice(2);

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB)
      return reject(new Error("Penyimpanan pemulihan master tidak tersedia."));
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("operations");
    request.onerror = () =>
      reject(
        request.error ||
          new Error("Penyimpanan pemulihan master gagal dibuka."),
      );
    request.onblocked = () =>
      reject(
        new Error("Penyimpanan pemulihan master sedang digunakan tab lain."),
      );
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
      // A request error bubbles before tx.error is populated. Wait for abort so
      // concurrent add failures retain their ConstraintError classification.
      tx.onerror = () => {};
      tx.onabort = () =>
        reject(
          tx.error ||
            request.error ||
            new Error("Penyimpanan pemulihan master dibatalkan."),
        );
    });
  } finally {
    db.close();
  }
}

function notify(accountId) {
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(databaseName);
      channel.postMessage({ accountId: String(accountId), sourceId });
      channel.close();
    }
  } catch {}
}

export function subscribeMasterOperations(accountId, callback) {
  try {
    if (!accountId || typeof BroadcastChannel === "undefined") return () => {};
    const channel = new BroadcastChannel(databaseName);
    channel.onmessage = (event) => {
      if (
        event.data?.accountId === String(accountId) &&
        event.data?.sourceId !== sourceId
      )
        callback();
    };
    return () => channel.close();
  } catch {
    return () => {};
  }
}

const sameOperation = (a, b) =>
  a?.key === b?.key &&
  a?.kind === b?.kind &&
  JSON.stringify(a?.args) === JSON.stringify(b?.args);

async function readLocalMasterOperation(
  accountId,
  storage = globalThis.localStorage,
) {
  const legacy = readPendingMasterOperation(storage, accountId);
  let saved = await transact(accountId, "readonly", (store, key) =>
    store.get(key),
  );
  if (saved && !validOperation(saved))
    throw new Error("Catatan pemulihan master tidak valid.");
  if (legacy) {
    if (!saved) {
      try {
        await transact(accountId, "readwrite", (store, key) =>
          store.add(legacy, key),
        );
        saved = legacy;
        notify(accountId);
      } catch (error) {
        if (error?.name !== "ConstraintError") throw error;
        saved = await transact(accountId, "readonly", (store, key) =>
          store.get(key),
        );
      }
    }
    if (!sameOperation(saved, legacy))
      throw new Error(
        "Ada dua catatan proses master berbeda. Hubungi Admin untuk memeriksa pemulihan.",
      );
    if (sameOperation(readPendingMasterOperation(storage, accountId), legacy))
      clearPendingMasterOperation(storage, accountId);
  }
  return saved || null;
}

export async function readStoredMasterOperation(accountId,storage) {
  let saved,localError;
  try{saved=await readLocalMasterOperation(accountId,storage ?? globalThis.localStorage)}catch(error){localError=error}
  let response;
  try{response=await readMasterRecovery(accountId,saved?.key || '')}
  catch(error){if(saved && ![401,403,409].includes(error.status))return {...saved,serverUnavailable:true};throw error}
  if(response?.allowed===false)return null;
  if(!response || !Object.hasOwn(response,'proses') || typeof response.local_final!=='boolean')throw new Error('Pemulihan master server tidak lengkap.');
  if(saved && response.local_final && response.proses?.key!==saved.key){await clearLocalMasterOperation(accountId,saved.key);saved=null}
  if(response.proses){if(!validOperation(response.proses))throw new Error('Catatan pemulihan master server tidak valid.');return {...response.proses,serverBacked:true}}
  if(localError)throw localError;
  return saved || null;
}

export async function prepareMasterOperation(accountId,operation,newRequest=false){
  try{const result=await reserveMasterRecovery(accountId,operation);if(result?.ok!==true)throw new Error('Pendaftaran pemulihan master belum pasti.')}
  catch(error){
    if(error?.status && error.status!==408 && error.status<500 && (newRequest || error.status===410)){
      if(globalThis.indexedDB)await clearLocalMasterOperation(accountId,operation.key);
      if(error.status===409)error.pendingMaster=true;
    }else error.pendingMaster=true;
    throw error;
  }
}

export async function reserveMasterOperation(
  accountId,
  operation,
  storage = globalThis.localStorage,
) {
  if (!validOperation(operation))
    throw new Error("Identitas proses master tidak valid.");
  if (await readStoredMasterOperation(accountId, storage)) {
    const error = new Error(
      "Proses master sebelumnya belum selesai. Periksa proses tersebut.",
    );
    error.pendingMaster = true;
    throw error;
  }
  try {
    await transact(accountId, "readwrite", (store, key) =>
      store.add(operation, key),
    );
    notify(accountId);
  } catch (cause) {
    const error = new Error(
      cause?.name === "ConstraintError"
        ? "Proses master sebelumnya belum selesai. Periksa proses tersebut."
        : "Penyimpanan pemulihan master tidak tersedia atau penuh. Perubahan belum dikirim.",
    );
    error.pendingMaster = cause?.name === "ConstraintError";
    throw error;
  }
  await prepareMasterOperation(accountId,operation,true);
}

async function clearLocalMasterOperation(accountId, operationKey) {
  await transact(accountId, "readwrite", (store, key) => {
    const request = store.get(key);
    request.onsuccess = () => {
      if (request.result?.key === operationKey) store.delete(key);
    };
    return request;
  });
  notify(accountId);
}

export async function clearStoredMasterOperation(accountId,key){
  const result=await finishMasterRecovery(accountId,key);
  if(result?.ok!==true)throw new Error('Pembersihan pemulihan master server belum pasti.');
  if(globalThis.indexedDB)await clearLocalMasterOperation(accountId,key);else notify(accountId);
}
