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
  readSettingsRecovery,
  reserveSettingsRecovery,
  finishSettingsRecovery,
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
async function readLocalPendingSettings(accountId) {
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
async function clearLocal(accountId, key) {
  await access(accountId, "readwrite", (s, k) => {
    const r = s.get(k);
    r.onsuccess = () => {
      if (r.result?.key === key) s.delete(k);
    };
    return r;
  });
  notify(accountId);
}
export async function readPendingSettings(accountId) {
  let saved,localError;
  try { saved=await readLocalPendingSettings(accountId); } catch(error) { localError=error; }
  const response=await readSettingsRecovery(accountId,saved?.key || '');
  if(!response || !Object.hasOwn(response,'proses') || typeof response.local_final!=='boolean') throw new Error('Respons pemulihan pengaturan server tidak lengkap.');
  if(saved && response.local_final && response.proses?.key!==saved.key){await clearLocal(accountId,saved.key);saved=null;}
  const remote=response.proses;
  if(remote){
    if(remote.accountId!==String(accountId) || !['admin','wali','year'].includes(remote.kind) || !/^[a-f0-9]{32}$/.test(remote.key) || !Array.isArray(remote.args)) throw new Error('Catatan pemulihan pengaturan server tidak valid.');
    if(saved && saved.key!==remote.key) throw new Error('Ada dua catatan pengaturan berbeda. Periksa proses pada browser asal terlebih dahulu.');
    return remote;
  }
  if(localError) throw localError;
  return saved || null;
}
async function clear(accountId,key){
  try {
    const result=await finishSettingsRecovery(accountId,key);
    if(result?.ok!==true) throw new Error('Pembersihan pemulihan pengaturan server belum pasti.');
    if(globalThis.indexedDB) await clearLocal(accountId,key);else notify(accountId);
  } catch(error) { error.pendingSettings=true;throw error; }
}
async function execute(record, newRequest = false) {
  if(record.restricted){const error=new Error('Hak akses pengaturan sudah berubah. Tutup proses untuk membersihkan pemulihan tanpa membuka isinya.');error.status=403;error.pendingSettings=true;throw error;}
  await ensureSettingsRecovery();
  try {
    const result=await reserveSettingsRecovery(record.accountId,record);
    if(result?.ok!==true)throw new Error('Pendaftaran pemulihan pengaturan belum pasti.');
  } catch(error) {
    error.pendingSettings=true;
    // Only a new, definitively rejected reservation can discard its local
    // candidate. An interrupted/replayed reservation may already be durable.
    if(newRequest && error.status>=400 && error.status!==408 && error.status<500)
      await clearLocal(record.accountId,record.key);
    throw error;
  }
  try {
  let result;
  if (record.kind === "admin")
    result = await saveReportSettings(
      record.args[0],
      record.args[1],
      undefined,
      record.key,
      record.accountId,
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
      record.accountId,
    );
  } else result = await activateAcademicYear(record.args[0], record.key, record.accountId);
  if (
    record.kind === "year"
      ? result?.ok !== true
      : !Number.isSafeInteger(result?.revision) || result.revision < 0
  )
    throw new Error("Hasil pengaturan belum pasti. Periksa proses.");
  return result;
  } catch(error) {
    if(error.status && error.status!==408 && error.status<500){
      try {await closeSettingsOperation(record.key,record.accountId);await clear(record.accountId,record.key);}
      catch {const uncertain=new Error('Hasil pengaturan perlu diperiksa melalui pemulihan server.');uncertain.pendingSettings=true;throw uncertain;}
    }
    throw error;
  }
}
async function startSettingsOperationInternal(accountId, kind, args) {
  if(await readPendingSettings(accountId)){const error=new Error('Masih ada proses pengaturan yang belum selesai. Periksa proses tersebut terlebih dahulu.');error.status=409;error.pendingSettings=true;throw error;}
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
      result = await execute(record, true);
    } catch (error) {
      if (error.pendingSettings || (error.status && error.status !== 408 && error.status < 500))
        throw error;
      result = await execute(record);
    }
    await clear(accountId, record.key);
    return result;
  } catch (error) {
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
  if(r.restricted) throw new Error('Hak akses pengaturan sudah berubah. Gunakan Tutup Proses Pengaturan.');
  const result =
    r.kind === "wali"
      ? await readWaliSettingsOperation(r.args[0], r.args[1], r.key, accountId)
      : await readAdminOperation(r.key,undefined,accountId);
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
  const result = await closeSettingsOperation(r.key,accountId);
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
