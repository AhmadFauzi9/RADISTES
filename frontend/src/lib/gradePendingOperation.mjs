import { trackMutation } from "./pendingMutations.mjs";
import { newOperationKey } from "./retryOperation.mjs";
import {
  gradeMutationOnce,
  readGradeOperation,
  closeGradeOperation,
} from "./authApi.js";

const dbName = "radister-grade-pending-v1";
const sourceId = Math.random().toString(36).slice(2);

function notify(accountId) {
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(dbName);
      channel.postMessage({ accountId: String(accountId), sourceId });
      channel.close();
    }
  } catch {}
}

export function subscribeGradeOperations(accountId, onChange) {
  try {
    if (!accountId || typeof BroadcastChannel === "undefined") return () => {};
    const channel = new BroadcastChannel(dbName);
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

function openDB() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB)
      return reject(new Error("Penyimpanan pemulihan nilai tidak tersedia."));
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("operations");
    request.onerror = () =>
      reject(
        request.error || new Error("Penyimpanan pemulihan nilai gagal dibuka."),
      );
    request.onblocked = () =>
      reject(
        new Error("Penyimpanan pemulihan nilai sedang digunakan tab lain."),
      );
    request.onsuccess = () => resolve(request.result);
  });
}

async function transact(accountId, mode, action) {
  if (!accountId) throw new Error("Identitas akun tidak tersedia.");
  const db = await openDB();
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
            new Error("Penyimpanan pemulihan nilai dibatalkan."),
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
    !["draft", "kirim"].includes(record.kind) ||
    !Number.isSafeInteger(record.assignmentId) ||
    record.assignmentId <= 0 ||
    !Number.isSafeInteger(record.revision) ||
    record.revision < 0 ||
    !/^[a-f0-9]{32}$/.test(record.key || "") ||
    (record.kind === "draft" &&
      (!Array.isArray(record.rows) || !record.rows.length))
  )
    throw new Error("Catatan pemulihan nilai tidak valid.");
  return record;
}

export async function readPendingGrade(accountId) {
  const record = await transact(accountId, "readonly", (store, key) =>
    store.get(key),
  );
  return record ? validate(record, accountId) : null;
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

function validateResult(record, value) {
  if (
    record.kind === "draft" &&
    Number.isSafeInteger(value?.revisi) &&
    value.revisi >= 0
  )
    return value;
  if (
    record.kind === "kirim" &&
    Number.isSafeInteger(value?.id) &&
    value.id > 0 &&
    Number.isSafeInteger(value?.revisi) &&
    value.revisi >= 0
  )
    return value;
  throw new Error("Hasil proses nilai tidak lengkap.");
}

async function startGradeOperationInternal(
  accountId,
  kind,
  assignmentId,
  revision,
  rows = null,
) {
  const record = validate(
    {
      accountId: String(accountId),
      kind,
      assignmentId,
      revision,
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
        ? "Proses nilai sebelumnya belum selesai. Periksa proses tersebut."
        : "Penyimpanan pemulihan nilai tidak tersedia. Permintaan belum dikirim.",
    );
    error.status = 412;
    error.pendingGrade = cause?.name === "ConstraintError";
    throw error;
  }
  try {
    const result = validateResult(
      record,
      await gradeMutationOnce(kind, assignmentId, revision, rows, record.key, record.accountId),
    );
    await clear(accountId, record.key);
    return result;
  } catch (error) {
    if (error?.status && error.status !== 408 && error.status < 500)
      await clear(accountId, record.key);
    throw error;
  }
}

async function retryPendingGradeInternal(accountId) {
  const record = await readPendingGrade(accountId);
  if (!record) throw new Error("Proses nilai tidak ditemukan.");
  const result = validateResult(
    record,
    await gradeMutationOnce(
      record.kind,
      record.assignmentId,
      record.revision,
      record.rows,
      record.key,
      record.accountId,
    ),
  );
  await clear(accountId, record.key);
  return result;
}

export async function checkPendingGrade(accountId) {
  const record = await readPendingGrade(accountId);
  if (!record) throw new Error("Proses nilai tidak ditemukan.");
  const response = await readGradeOperation(record.assignmentId, record.key, record.accountId);
  if (
    response?.status !== "selesai" ||
    response.jenis !== `nilai.${record.kind}` ||
    response.hasil?.penugasan_id !== record.assignmentId
  )
    throw new Error("Hasil proses nilai tidak sesuai.");
  const result = validateResult(
    record,
    record.kind === "draft" ? response.hasil : response.hasil.hasil,
  );
  await clear(accountId, record.key);
  return result;
}

async function closePendingGradeInternal(accountId) {
  const record = await readPendingGrade(accountId);
  if (!record) throw new Error("Proses nilai tidak ditemukan.");
  const response = await closeGradeOperation(record.assignmentId, record.key, record.accountId);
  if (response?.status === "selesai") {
    if (
      response.jenis !== `nilai.${record.kind}` ||
      response.hasil?.penugasan_id !== record.assignmentId
    )
      throw new Error("Hasil proses nilai tidak sesuai.");
    validateResult(
      record,
      record.kind === "draft" ? response.hasil : response.hasil.hasil,
    );
  } else if (
    response?.status !== "dibatalkan" &&
    response?.status !== "ditutup"
  )
    throw new Error("Hasil penutupan proses tidak lengkap.");
  await clear(accountId, record.key);
  return response.status;
}

export function startGradeOperation(...args) {
  return trackMutation(() => startGradeOperationInternal(...args));
}

export function retryPendingGrade(...args) {
  return trackMutation(() => retryPendingGradeInternal(...args));
}

export function closePendingGrade(...args) {
  return trackMutation(() => closePendingGradeInternal(...args));
}
