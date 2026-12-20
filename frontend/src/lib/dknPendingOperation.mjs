import { trackMutation } from "./pendingMutations.mjs";
import { newOperationKey } from "./retryOperation.mjs";
import {
  importDKNOnce,
  readAdminOperation,
  closeDKNOperation,
} from "./authApi.js";

const databaseName = "radister-dkn-pending-v1";
const sourceId = Math.random().toString(36).slice(2);
function notify(accountId) {
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(databaseName);
      channel.postMessage({ accountId: String(accountId), sourceId });
      channel.close();
    }
  } catch {}
}
export function subscribeDKNOperations(accountId, onChange) {
  try {
    if (!accountId || typeof BroadcastChannel === "undefined") return () => {};
    const channel = new BroadcastChannel(databaseName);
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
function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB)
      return reject(new Error("Penyimpanan pemulihan DKN tidak tersedia."));
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("operations");
    request.onerror = () =>
      reject(
        request.error || new Error("Penyimpanan pemulihan DKN gagal dibuka."),
      );
    request.onblocked = () =>
      reject(new Error("Penyimpanan pemulihan DKN sedang digunakan tab lain."));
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
    !Number.isSafeInteger(record.classId) ||
    record.classId < 1 ||
    !Number.isSafeInteger(record.periodId) ||
    record.periodId < 1 ||
    !Array.isArray(record.rows) ||
    !record.rows.length
  )
    throw new Error("Catatan pemulihan DKN tidak valid.");
  return record;
}
export async function readPendingDKN(accountId) {
  const value = await transact(accountId, "readonly", (store, key) =>
    store.get(key),
  );
  return value ? validate(value, accountId) : null;
}
async function clear(accountId, operationKey) {
  await transact(accountId, "readwrite", (store, key) => {
    const request = store.get(key);
    request.onsuccess = () => {
      if (request.result?.key === operationKey) store.delete(key);
    };
    return request;
  });
  notify(accountId);
}
async function startDKNOperationInternal(accountId, classId, periodId, rows) {
  const record = validate(
    {
      accountId: String(accountId),
      classId,
      periodId,
      rows,
      key: newOperationKey(),
    },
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
        ? "Impor DKN sebelumnya belum selesai. Periksa proses tersebut."
        : "Penyimpanan pemulihan DKN tidak tersedia. Impor belum dikirim.",
    );
    error.status = 412;
    error.pendingDKN = cause?.name === "ConstraintError";
    throw error;
  }
  try {
    const result = await importDKNOnce(classId, periodId, rows, record.key, record.accountId);
    if (!result.pending?.length || result.stopped) await clear(accountId, record.key);
    return result;
  } catch (error) {
    // Access can be revoked after some rows committed. Keep recovery data even
    // on 4xx errors; only a confirmed terminal result may clear it.
    error.pendingDKN = true;
    throw error;
  }
}
async function retryPendingDKNInternal(accountId) {
  const record = await readPendingDKN(accountId);
  if (!record) throw new Error("Proses DKN tidak ditemukan.");
  const result = await importDKNOnce(
    record.classId,
    record.periodId,
    record.rows,
    record.key,
    record.accountId,
  );
  if (!result.pending?.length || result.stopped) await clear(accountId, record.key);
  return result;
}
export async function checkPendingDKN(accountId) {
  const record = await readPendingDKN(accountId);
  if (!record) throw new Error("Proses DKN tidak ditemukan.");
  const response = await readAdminOperation(record.key, undefined, record.accountId);
  if (response?.status === "dibatalkan" && response.jenis === "dkn.dibatalkan" && response.hasil?.dibatalkan === true) {
    await clear(accountId, record.key);
    return response;
  }
  if (
    !["selesai", "belum_selesai", "dihentikan"].includes(response?.status) ||
    response.jenis !== "leger.impor_dkn" ||
    response.hasil?.ok !== true
  )
    throw new Error("Hasil impor DKN tidak lengkap atau tidak sesuai.");
  if (!response.hasil.pending?.length || response.hasil.stopped) await clear(accountId, record.key);
  return response;
}
async function cancelPendingDKNInternal(accountId) {
  const record = await readPendingDKN(accountId);
  if (!record) throw new Error("Proses DKN tidak ditemukan.");
  const result = await closeDKNOperation(record.key, record.accountId);
  if (
    result?.status !== "dibatalkan" &&
    !(
      ["selesai", "dihentikan"].includes(result?.status) &&
      result.jenis === "leger.impor_dkn" &&
      result.hasil?.ok === true
    )
  )
    throw new Error("Hasil penutupan impor DKN tidak lengkap.");
  await clear(accountId, record.key);
  return result;
}

export function startDKNOperation(...args) {
  return trackMutation(() => startDKNOperationInternal(...args));
}

export function retryPendingDKN(...args) {
  return trackMutation(() => retryPendingDKNInternal(...args));
}

export function cancelPendingDKN(...args) {
  return trackMutation(() => cancelPendingDKNInternal(...args));
}
