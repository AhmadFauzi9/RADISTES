import { trackMutation } from "./pendingMutations.mjs";
import { newOperationKey } from "./retryOperation.mjs";
import {
  saveReportSettings,
  saveReportWaliSettings,
  activateAcademicYear,
  readAdminOperation,
  readWaliSettingsOperation,
  ensureSettingsRecovery,
  closeSettingsOperation,
} from "./authApi.js";

const name = "radister-settings-pending-v1";
async function access(accountId, mode, action) {
  if (!accountId || !globalThis.indexedDB)
    throw new Error("Penyimpanan pemulihan pengaturan tidak tersedia.");
  const db = await new Promise((resolve, reject) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("operations");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () =>
      reject(new Error("Penyimpanan pemulihan sedang digunakan."));
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("operations", mode),
        r = action(tx.objectStore("operations"), String(accountId));
      tx.oncomplete = () => resolve(r.result);
      tx.onerror = () => {};
      tx.onabort = () =>
        reject(
          tx.error || r.error || new Error("Penyimpanan pemulihan gagal."),
        );
    });
  } finally {
    db.close();
  }
}
function notify(accountId) {
  try {
    const c = new BroadcastChannel(name);
    c.postMessage(String(accountId));
    c.close();
  } catch {}
}
export function subscribeSettingsOperations(accountId, callback) {
  try {
    const c = new BroadcastChannel(name);
    c.onmessage = (e) => {
      if (e.data === String(accountId)) callback();
    };
    return () => c.close();
  } catch {
    return () => {};
  }
}
export async function readPendingSettings(accountId) {
  const r = await access(accountId, "readonly", (s, k) => s.get(k));
  if (!r) return null;
  if (
    r.accountId !== String(accountId) ||
    !["admin", "wali", "year"].includes(r.kind) ||
    !Array.isArray(r.args) ||
    !/^[a-f0-9]{32}$/.test(r.key)
  )
    throw new Error("Catatan pemulihan pengaturan tidak valid.");
  return r;
}
async function clear(accountId, key) {
  await access(accountId, "readwrite", (s, k) => {
    const r = s.get(k);
    r.onsuccess = () => {
      if (r.result?.key === key) s.delete(k);
    };
    return r;
  });
  notify(accountId);
}
async function execute(record) {
  await ensureSettingsRecovery();
  let result;
  if (record.kind === "admin")
    result = await saveReportSettings(
      record.args[0],
      record.args[1],
      undefined,
      record.key,
    );
  else if (record.kind === "wali") {
    const [classId, period, revision, nipy, signature, confirm, token] =
      record.args;
    result = await saveReportWaliSettings(
      classId,
      period,
      revision,
      nipy,
      signature,
      undefined,
      record.key,
      confirm,
      token,
    );
  } else result = await activateAcademicYear(record.args[0], record.key);
  if (
    record.kind === "year"
      ? result?.ok !== true
      : !Number.isSafeInteger(result?.revision) || result.revision < 0
  )
    throw new Error("Hasil pengaturan belum pasti. Periksa proses.");
  return result;
}
async function startSettingsOperationInternal(accountId, kind, args) {
  const record = {
    accountId: String(accountId),
    kind,
    args,
    key: newOperationKey(),
  };
  try {
    await access(accountId, "readwrite", (s, k) => s.add(record, k));
    notify(accountId);
  } catch (cause) {
    const error = new Error(
      cause?.name === "ConstraintError"
        ? "Masih ada proses pengaturan yang belum selesai."
        : "Penyimpanan pemulihan pengaturan tidak tersedia. Permintaan belum dikirim.",
    );
    error.status = 412;
    error.pendingSettings = cause?.name === "ConstraintError";
    throw error;
  }
  try {
    let result;
    try {
      result = await execute(record);
    } catch (error) {
      if (error.status && error.status !== 408 && error.status < 500)
        throw error;
      result = await execute(record);
    }
    await clear(accountId, record.key);
    return result;
  } catch (error) {
    if (error.status && error.status !== 408 && error.status < 500)
      await clear(accountId, record.key);
    throw error;
  }
}
async function retryPendingSettingsInternal(accountId) {
  const r = await readPendingSettings(accountId);
  if (!r) throw new Error("Proses pengaturan tidak ditemukan.");
  const result = await execute(r);
  await clear(accountId, r.key);
  return result;
}
export async function checkPendingSettings(accountId) {
  const r = await readPendingSettings(accountId);
  if (!r) throw new Error("Proses pengaturan tidak ditemukan.");
  const result =
    r.kind === "wali"
      ? await readWaliSettingsOperation(r.args[0], r.args[1], r.key)
      : await readAdminOperation(r.key);
  const expected = {
    admin: "pengaturan_raport.simpan",
    wali: "pengaturan_wali.simpan",
    year: "tahun_ajaran.aktif",
  }[r.kind];
  if (
    result?.status !== "selesai" ||
    result.jenis !== expected ||
    (r.kind === "year"
      ? result.hasil?.ok !== true
      : !Number.isSafeInteger(result.hasil?.revision) ||
        result.hasil.revision < 0)
  )
    throw new Error("Hasil pengaturan belum tersedia atau tidak sesuai.");
  await clear(accountId, r.key);
  return result.hasil;
}
async function closePendingSettingsInternal(accountId) {
  const r = await readPendingSettings(accountId);
  if (!r) throw new Error("Proses pengaturan tidak ditemukan.");
  const result = await closeSettingsOperation(r.key);
  if (!["ditutup", "dibatalkan"].includes(result?.status))
    throw new Error("Penutupan proses belum pasti.");
  await clear(accountId, r.key);
  return result;
}

export function startSettingsOperation(...args) {
  return trackMutation(() => startSettingsOperationInternal(...args));
}

export function retryPendingSettings(...args) {
  return trackMutation(() => retryPendingSettingsInternal(...args));
}

export function closePendingSettings(...args) {
  return trackMutation(() => closePendingSettingsInternal(...args));
}
