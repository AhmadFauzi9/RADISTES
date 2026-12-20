import { trackMutation } from "./pendingMutations.mjs";
import { newOperationKey } from "./retryOperation.mjs";
import {
  studentMutationOnce,
  readAdminOperation,
  readStudentEditOperation,
  cancelStudentOperation,
  closeStudentOperation,
  readStudentRecovery,
  reserveStudentRecovery,
  finishStudentRecovery,
} from "./authApi.js";

const databaseName = "radister-student-pending-v1";
const storeName = "operations";
const channelName = "radister-student-pending-v1";
const kinds = new Set(["tambah", "edit", "biodata", "akhiri", "pembersihan", "perkembangan", "impor-biodata"]);

function notifyPendingChange(accountId) {
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const channel = new BroadcastChannel(channelName);
    channel.postMessage({ accountId: String(accountId) });
    channel.close();
  } catch {
    /* Storage remains authoritative; focus also refreshes it. */
  }
}

export function subscribeStudentOperations(accountId, onChange) {
  if (!accountId || typeof BroadcastChannel === "undefined") return () => {};
  try {
    const channel = new BroadcastChannel(channelName);
    channel.onmessage = (event) => {
      if (event.data?.accountId === String(accountId)) onChange();
    };
    return () => channel.close();
  } catch {
    return () => {};
  }
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB)
      return reject(new Error("Penyimpanan pemulihan siswa tidak tersedia."));
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () =>
      reject(
        request.error || new Error("Penyimpanan pemulihan siswa gagal dibuka."),
      );
    request.onblocked = () =>
      reject(
        new Error("Penyimpanan pemulihan siswa sedang digunakan tab lain."),
      );
    request.onsuccess = () => resolve(request.result);
  });
}

async function transact(accountId, mode, action) {
  if (!accountId) throw new Error("Identitas akun tidak tersedia.");
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode),
        request = action(tx.objectStore(storeName), String(accountId));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => {};
      tx.onabort = () =>
        reject(
          tx.error ||
            request.error ||
            new Error("Penyimpanan pemulihan siswa dibatalkan."),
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
    !kinds.has(record.kind) ||
    !Array.isArray(record.args) ||
    !/^[a-f0-9]{32}$/.test(record.key || "")
  )
    throw new Error("Catatan pemulihan siswa tidak valid.");
  return record;
}

export async function readPendingStudentOperation(accountId) {
  let record, storageError;
  try { record = await transact(accountId, 'readonly', (store,key)=>store.get(key)); }
  catch (error) { storageError = error; }
  if (record) validate(record, accountId);
  let response;
  try { response = await readStudentRecovery(accountId, record?.key || ''); }
  catch (error) { if (record && ![401,403,409].includes(error.status)) return { ...record, serverUnavailable: true }; throw error; }
  if (!response || !Object.hasOwn(response,'proses') || typeof response.local_final !== 'boolean') throw new Error('Hasil pemeriksaan pemulihan server tidak lengkap.');
  if (record && response.local_final && response.proses?.key !== record.key) {
    await clearLocal(accountId,record.key); record = null;
  }
  if (response.proses) return { ...validate(response.proses,accountId), serverBacked:true };
  if (storageError) throw storageError;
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
  notifyPendingChange(accountId);
}

async function clear(accountId, key) {
  const result = await finishStudentRecovery(accountId, key);
  if (result?.ok !== true) throw new Error('Pembersihan pemulihan server belum dapat dipastikan.');
  if (globalThis.indexedDB) await clearLocal(accountId,key);
  else notifyPendingChange(accountId);
}

async function executeSavedStudentOperation(accountId, record, newRequest = false) {
  if (record.restricted) { const error=new Error('Hak akses proses ini sudah berubah. Hentikan proses dan hubungi Admin untuk memeriksa hasilnya.'); error.status=403; error.pendingStudent=true; throw error; }
  try {
    const reserved=await reserveStudentRecovery(accountId,record);
    if (reserved?.ok !== true) throw new Error('Pendaftaran pemulihan server belum dapat dipastikan.');
  } catch (error) {
    if (error.status && error.status !== 408 && error.status < 500) {
      // A rejected reservation never executes this request. Do not delete a
      // different process already registered by the same account elsewhere.
      if (newRequest || error.status === 410) {
        if (globalThis.indexedDB) await clearLocal(accountId,record.key);
        if (error.status === 409) error.pendingStudent = true;
      } else error.pendingStudent = true;
    }
    throw error;
  }
  try {
    const result=await studentMutationOnce(record.kind,record.args,record.key,accountId);
    await clear(accountId,record.key);
    return result;
  } catch (error) {
    if (error?.status && error.status !== 408 && error.status < 500) {
      // The reservation remains durable until a cancellation marker or a
      // committed result proves late requests cannot still change data.
      try { await closeStudentOperation(record.key); await clear(accountId,record.key); }
      catch { const uncertain=new Error('Hasil proses siswa perlu diperiksa melalui pemulihan server.'); uncertain.pendingStudent=true; throw uncertain; }
    }
    throw error;
  }
}

async function startStudentOperationInternal(accountId, kind, args) {
  const record = validate(
    { accountId: String(accountId), kind, args, key: newOperationKey() },
    accountId,
  );
  try {
    await transact(accountId, "readwrite", (store, key) =>
      store.add(record, key),
    );
    notifyPendingChange(accountId);
  } catch (cause) {
    const pending = cause?.name === "ConstraintError";
    const error = new Error(
      pending
        ? "Proses siswa sebelumnya belum selesai. Periksa Data Siswa."
        : "Penyimpanan pemulihan siswa tidak tersedia atau penuh. Perubahan belum dikirim.",
    );
    error.status = 412;
    if (pending) error.pendingStudent = true;
    throw error;
  }
  return executeSavedStudentOperation(accountId,record,true);
}

async function retryPendingStudentOperationInternal(accountId) {
  const record = await readPendingStudentOperation(accountId);
  if (!record) throw new Error("Proses siswa tidak ditemukan.");
  // A previous request may still be running, so even a later rejection is not
  // sufficient evidence to discard the original operation.
  return executeSavedStudentOperation(accountId,record);
}

export async function checkPendingStudentOperation(accountId) {
  const record = await readPendingStudentOperation(accountId);
  if (!record) throw new Error("Proses siswa tidak ditemukan.");
  if (record.restricted) { const error = new Error('Hak akses berubah. Hentikan proses tanpa membuka biodata dan hubungi Admin.'); error.status=403; throw error; }
  const response =
    record.kind === "edit" || record.kind === "biodata"
      ? await readStudentEditOperation(record.key)
      : await readAdminOperation(record.key);
  const expectedKind = {
    tambah: "siswa.tambah",
    akhiri: "siswa.akhiri",
    pembersihan: "siswa.pembersihan",
    perkembangan: "siswa.perkembangan",
    "impor-biodata": "siswa.impor_biodata",
    edit: "siswa.perubahan",
    biodata: "siswa.perubahan",
  }[record.kind];
  if (
    response?.status !== "selesai" ||
    response.jenis !== expectedKind ||
    !response?.hasil ||
    (record.kind === "impor-biodata"
      ? !Number.isSafeInteger(response.hasil.updated) ||
        response.hasil.updated < 0
      : response.hasil.ok !== true)
  )
    throw new Error("Hasil proses siswa tidak lengkap atau tidak sesuai.");
  await clear(accountId, record.key);
  return response;
}

async function cancelPendingStudentOperationInternal(accountId) {
  const record = await readPendingStudentOperation(accountId);
  if (!record) throw new Error("Proses siswa tidak ditemukan.");
  let response;
  try {
    response = await cancelStudentOperation(record.key);
  } catch (error) {
    if (error.status !== 403) throw error;
    response = await closeStudentOperation(record.key);
  }
  const expectedKind = {
    tambah: "siswa.tambah",
    akhiri: "siswa.akhiri",
    pembersihan: "siswa.pembersihan",
    perkembangan: "siswa.perkembangan",
    "impor-biodata": "siswa.impor_biodata",
    edit: "siswa.edit",
    biodata: "siswa.biodata",
  }[record.kind];
  if (
    response?.status !== "ditutup" &&
    response?.status !== "dibatalkan" &&
    !(
      response?.status === "selesai" &&
      response.jenis === expectedKind &&
      response.hasil &&
      (record.kind === "impor-biodata"
        ? Number.isSafeInteger(response.hasil.updated) &&
          response.hasil.updated >= 0
        : response.hasil.ok === true)
    )
  )
    throw new Error("Hasil proses siswa tidak lengkap atau tidak sesuai.");
  await clear(accountId, record.key);
  return response;
}

async function closePendingStudentOperationInternal(accountId) {
  const record = await readPendingStudentOperation(accountId);
  if (!record) throw new Error("Proses siswa tidak ditemukan.");
  const response = await closeStudentOperation(record.key);
  if (response?.status !== "ditutup")
    throw new Error("Hasil penutupan proses tidak sesuai.");
  await clear(accountId, record.key);
  return response;
}

export function startStudentOperation(...args) {
  return trackMutation(() => startStudentOperationInternal(...args));
}

export function retryPendingStudentOperation(...args) {
  return trackMutation(() => retryPendingStudentOperationInternal(...args));
}

export function cancelPendingStudentOperation(...args) {
  return trackMutation(() => cancelPendingStudentOperationInternal(...args));
}

export function closePendingStudentOperation(...args) {
  return trackMutation(() => closePendingStudentOperationInternal(...args));
}
