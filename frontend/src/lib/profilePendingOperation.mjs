import { trackMutation } from "./pendingMutations.mjs";
import { newOperationKey } from "./retryOperation.mjs";
import {
  ensureProfileRecovery,
  updateProfile,
  updateProfilePhoto,
  removeProfilePhoto,
  updateProfilePassword,
  readProfileOperation,
  closeProfileOperation,
} from "./authApi.js";

const databaseName = "radister-profile-pending-v1";
const kinds = {
  identitas: "profil.identitas",
  foto: "profil.foto",
  hapus_foto: "profil.hapus_foto",
  password: "profil.password",
};
function open() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB)
      return reject(new Error("Penyimpanan pemulihan Profil tidak tersedia."));
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("operations");
    request.onerror = () =>
      reject(
        request.error ||
          new Error("Penyimpanan pemulihan Profil gagal dibuka."),
      );
    request.onblocked = () =>
      reject(new Error("Penyimpanan pemulihan Profil digunakan tab lain."));
    request.onsuccess = () => resolve(request.result);
  });
}
async function access(accountId, mode, action) {
  const db = await open();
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
            new Error("Catatan Profil gagal disimpan."),
        );
    });
  } finally {
    db.close();
  }
}
function notify(accountId) {
  try {
    const c = new BroadcastChannel(databaseName);
    c.postMessage(String(accountId));
    c.close();
  } catch {}
}
export function subscribeProfileOperations(accountId, callback) {
  try {
    const c = new BroadcastChannel(databaseName);
    c.onmessage = (e) => {
      if (e.data === String(accountId)) callback();
    };
    return () => c.close();
  } catch {
    return () => {};
  }
}
export async function readPendingProfile(accountId) {
  const r = await access(accountId, "readonly", (s, k) => s.get(k));
  if (!r) return null;
  if (
    r.accountId !== String(accountId) ||
    !kinds[r.kind] ||
    !/^[a-f0-9]{32}$/.test(r.key) ||
    !Array.isArray(r.args) ||
    (r.kind === "password" && r.args.length)
  )
    throw new Error("Catatan pemulihan Profil tidak valid.");
  return r;
}
async function clear(accountId, key) {
  await access(accountId, "readwrite", (s, k) => {
    const request = s.get(k);
    request.onsuccess = () => {
      if (request.result?.key === key) s.delete(k);
    };
    return request;
  });
  notify(accountId);
}
async function execute(record, passwordArgs) {
  switch (record.kind) {
    case "identitas":
      return updateProfile(record.args[0], record.key, record.accountId);
    case "foto":
      return updateProfilePhoto(record.args[0], record.key, record.accountId);
    case "hapus_foto":
      return removeProfilePhoto(record.key, record.accountId);
    case "password":
      if (!passwordArgs)
        throw new Error(
          "Password tidak disimpan pada catatan pemulihan. Periksa status atau tutup proses dahulu.",
        );
      return updateProfilePassword(
        ...passwordArgs,
        record.key,
        record.accountId,
      );
    default:
      throw new Error("Jenis proses Profil tidak valid.");
  }
}
export function startProfileOperation(accountId, kind, args) {
  return trackMutation(async () => {
    if (!kinds[kind] || !accountId)
      throw new Error("Identitas proses Profil tidak valid.");
    await ensureProfileRecovery();
    const record = {
      accountId: String(accountId),
      kind,
      args: kind === "password" ? [] : args,
      key: newOperationKey(),
    };
    try {
      await access(accountId, "readwrite", (s, k) => s.add(record, k));
      notify(accountId);
    } catch (cause) {
      const error = new Error(
        cause?.name === "ConstraintError"
          ? "Masih ada proses Profil yang belum selesai. Periksa statusnya."
          : "Penyimpanan pemulihan Profil tidak tersedia atau penuh. Perubahan belum dikirim.",
      );
      error.status = 412;
      throw error;
    }
    try {
      const result = await execute(
        record,
        kind === "password" ? args : undefined,
      );
      await clear(accountId, record.key);
      return result;
    } catch (error) {
      if (error.status && error.status !== 408 && error.status < 500)
        await clear(accountId, record.key);
      throw error;
    }
  });
}
export function retryPendingProfile(accountId) {
  return trackMutation(async () => {
    const record = await readPendingProfile(accountId);
    if (!record) throw new Error("Proses Profil tidak ditemukan.");
    if (record.kind === "password")
      throw new Error(
        "Periksa status password atau tutup proses, lalu isi kembali password jika perubahan belum tersimpan.",
      );
    await ensureProfileRecovery();
    const result = await execute(record);
    await clear(accountId, record.key);
    return result;
  });
}
export async function checkPendingProfile(accountId) {
  const record = await readPendingProfile(accountId);
  if (!record) throw new Error("Proses Profil tidak ditemukan.");
  const result = await readProfileOperation(record.key);
  if (
    !(
      result?.status === "dibatalkan" && result.jenis === "profil.dibatalkan"
    ) &&
    !(result?.status === "selesai" && result.jenis === kinds[record.kind])
  )
    throw new Error("Hasil proses Profil belum sesuai.");
  await clear(accountId, record.key);
  return result;
}
export function closePendingProfile(accountId) {
  return trackMutation(async () => {
    const record = await readPendingProfile(accountId);
    if (!record) throw new Error("Proses Profil tidak ditemukan.");
    const result = await closeProfileOperation(record.key);
    if (
      result?.status !== "dibatalkan" &&
      !(result?.status === "selesai" && result.jenis === kinds[record.kind])
    )
      throw new Error("Penutupan proses Profil belum dapat dipastikan.");
    await clear(accountId, record.key);
    return result;
  });
}
