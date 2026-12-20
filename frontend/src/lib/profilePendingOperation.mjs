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
  readProfileRecovery, reserveProfileRecovery, finishProfileRecovery,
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
async function readLocalPendingProfile(accountId) {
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
async function clearLocal(accountId, key) {
  await access(accountId, "readwrite", (s, k) => {
    const request = s.get(k);
    request.onsuccess = () => {
      if (request.result?.key === key) s.delete(k);
    };
    return request;
  });
  notify(accountId);
}
function validRecord(r,accountId) {
  if(!r||r.accountId!==String(accountId)||!kinds[r.kind]||!/^[a-f0-9]{32}$/.test(r.key)||!Array.isArray(r.args))throw new Error('Catatan pemulihan Profil server tidak valid.');
  if(['password','hapus_foto'].includes(r.kind)&&r.args.length)throw new Error('Catatan pemulihan Profil tidak boleh memuat isian password.');
  if(r.kind==='identitas'&&(r.args.length!==1||!r.args[0]||Object.keys(r.args[0]).some(key=>!['nama','username'].includes(key))))throw new Error('Isi pemulihan identitas Profil tidak valid.');
  if(r.kind==='foto'&&(r.args.length!==1||!(r.args[0] instanceof Blob)))throw new Error('Foto pemulihan Profil tidak valid.');
  return r;
}
async function encodeRecord(r) {
  validRecord(r,r.accountId);
  if(r.kind!=='foto')return {key:r.key,kind:r.kind,args:r.args};
  const blob=r.args[0];if(blob.size>1048576||!['image/png','image/jpeg','image/webp'].includes(blob.type))throw new Error('Foto Profil harus PNG, JPEG, atau WebP maksimal 1 MB.');
  const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return {key:r.key,kind:r.kind,args:[{type:blob.type,data:btoa(binary)}]};
}
function decodeRecord(r,accountId) {
  if(r?.kind==='foto'){
    const photo=r.args?.[0];if(r.args.length!==1||!photo||!['image/png','image/jpeg','image/webp'].includes(photo.type)||typeof photo.data!=='string'||photo.data.length>1398104)throw new Error('Foto pemulihan Profil server tidak valid.');
    const bytes=Uint8Array.from(atob(photo.data),char=>char.charCodeAt(0));if(bytes.length>1048576)throw new Error('Foto pemulihan Profil terlalu besar.');
    r={...r,args:[new Blob([bytes],{type:photo.type})]};
  }
  return validRecord(r,accountId);
}
export async function readPendingProfile(accountId) {
  let local,localError;
  try{local=await readLocalPendingProfile(accountId)}catch(error){localError=error}
  const result=await readProfileRecovery(accountId,local?.key||'');
  if(!result||!Object.hasOwn(result,'proses')||typeof result.local_final!=='boolean')throw new Error('Respons pemulihan Profil server tidak lengkap.');
  if(local&&result.local_final&&result.proses?.key!==local.key){await clearLocal(accountId,local.key);local=null}
  if(result.proses){const remote=decodeRecord(result.proses,accountId);if(local&&local.key!==remote.key)throw new Error('Ada dua catatan Profil berbeda. Periksa proses pada browser asal terlebih dahulu.');return remote}
  if(localError)throw localError;return local||null;
}
async function clear(accountId,key) {
  try{const result=await finishProfileRecovery(accountId,key);if(result?.ok!==true)throw new Error('Pembersihan pemulihan Profil server belum pasti.');if(globalThis.indexedDB)await clearLocal(accountId,key);else notify(accountId)}
  catch(error){error.pendingProfile=true;throw error}
}
async function prepare(record,newRequest=false){
  try{const encoded=await encodeRecord(record);const result=await reserveProfileRecovery(record.accountId,encoded);if(result?.ok!==true)throw new Error('Pendaftaran pemulihan Profil belum pasti.')}
  catch(error){
    error.pendingProfile=true;
    if(newRequest && error.status>=400 && error.status!==408 && error.status<500)
      await clearLocal(record.accountId,record.key);
    throw error;
  }
}
async function execute(record, passwordArgs, newRequest = false) {
  await prepare(record,newRequest);
  try {
  switch (record.kind) {
    case "identitas":
      return await updateProfile(record.args[0], record.key, record.accountId);
    case "foto":
      return await updateProfilePhoto(record.args[0], record.key, record.accountId);
    case "hapus_foto":
      return await removeProfilePhoto(record.key, record.accountId);
    case "password":
      if (!passwordArgs)
        throw new Error(
          "Password tidak disimpan pada catatan pemulihan. Periksa status atau tutup proses dahulu.",
        );
      return await updateProfilePassword(
        ...passwordArgs,
        record.key,
        record.accountId,
      );
    default:
      throw new Error("Jenis proses Profil tidak valid.");
  }
  } catch(error){
    if(error.status&&error.status!==408&&error.status<500){
      try{await closeProfileOperation(record.key,record.accountId);await clear(record.accountId,record.key)}catch{const uncertain=new Error('Hasil Profil perlu diperiksa melalui pemulihan server.');uncertain.pendingProfile=true;throw uncertain}
    }
    throw error;
  }
}
export function startProfileOperation(accountId, kind, args) {
  return trackMutation(async () => {
    if (!kinds[kind] || !accountId)
      throw new Error("Identitas proses Profil tidak valid.");
    await ensureProfileRecovery();
    if(await readPendingProfile(accountId)){const error=new Error('Masih ada proses Profil yang belum selesai. Periksa statusnya.');error.status=409;error.pendingProfile=true;throw error}
    const record = {
      accountId: String(accountId),
      kind,
      args: kind === "password" ? [] : args,
      key: newOperationKey(),
    };
    // Validate before writing the browser copy, including rejection of fields
    // such as password embedded in an identity payload.
    validRecord(record,accountId);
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
        true,
      );
      await clear(accountId, record.key);
      return result;
    } catch (error) {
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
  const result = await readProfileOperation(record.key,accountId);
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
    const result = await closeProfileOperation(record.key,accountId);
    if (
      result?.status !== "dibatalkan" &&
      !(result?.status === "selesai" && result.jenis === kinds[record.kind])
    )
      throw new Error("Penutupan proses Profil belum dapat dipastikan.");
    await clear(accountId, record.key);
    return result;
  });
}
