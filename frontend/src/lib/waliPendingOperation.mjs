import { readWaliRecovery, reserveWaliRecovery, finishWaliRecovery } from './authApi.js';
const prefix = "radister_wali_pending_v1:";
const keyPattern = /^[a-f0-9]{32}$/;
const channelName = 'radister-wali-pending-v1';
const eventName = 'radister:wali-pending';

function notifyWaliPending(scope) {
  try { globalThis.window?.dispatchEvent(new CustomEvent(eventName, { detail: scope })); } catch {}
  try {
    const channel = new BroadcastChannel(channelName);
    channel.postMessage({ scope });
    channel.close();
  } catch {}
}

// Notifications contain only a scope, never the imported teacher data.
// Focus also refreshes changes made from a different device.
export function subscribeWaliPending(scope, refresh, target = globalThis.window) {
  if (!target) return () => {};
  const onMessage = event => { if (event.data?.scope === scope) refresh(); };
  const onLocal = event => { if (event.detail === scope) refresh(); };
  const onStorage = event => {
    if (event.key !== null && event.key !== storageKey(scope)) return;
    if (event.storageArea && event.storageArea !== target.localStorage) return;
    refresh();
  };
  target.addEventListener('focus', refresh);
  target.addEventListener('storage', onStorage);
  target.addEventListener(eventName, onLocal);
  let channel;
  try { channel = new BroadcastChannel(channelName); channel.onmessage = onMessage; } catch {}
  return () => {
    target.removeEventListener('focus', refresh);
    target.removeEventListener('storage', onStorage);
    target.removeEventListener(eventName, onLocal);
    channel?.close();
  };
}

function storageKey(scope) {
  return prefix + encodeURIComponent(scope);
}

export function readWaliPending(storage, scope) {
  const value = storage.getItem(storageKey(scope));
  if (value === null) return null;
  if (keyPattern.test(value)) return { key: value, request: null };
  const record = JSON.parse(value);
  if (!record || !keyPattern.test(record.key) || !validRequest(record.request))
    throw new Error("Identitas proses Wali tidak valid.");
  return record;
}

function validRequest(request) {
  const validRow = (row) =>
    row &&
    /^[789][A-Z]$/.test(row.rombel) &&
    typeof row.nama === "string" &&
    typeof row.telepon === "string" &&
    typeof row.kode_wali_asal === "string" &&
    typeof row.nama_wali_asal === "string" &&
    typeof row.telepon_asal === "string" &&
    Object.keys(row).every((key) =>
      [
        "rombel",
        "nama",
        "telepon",
        "guru_id",
        "hanya_kosong",
        "kode_wali_asal",
        "nama_wali_asal",
        "telepon_asal",
      ].includes(key),
    );
  return Boolean(
    request &&
    Object.keys(request).every(key => ['kind','periodId','year','semester','rows','localErrors'].includes(key)) &&
    (!request.kind || request.kind === "impor") &&
    (!request.localErrors ||
      (request.kind === "impor" &&
        Array.isArray(request.localErrors) &&
        request.localErrors.every(
          (item) =>
            item &&
            Object.keys(item).every(key => ['row','message'].includes(key)) &&
            Number.isSafeInteger(item.row) &&
            item.row > 0 &&
            typeof item.message === "string",
        ))) &&
    Number.isSafeInteger(request.periodId) &&
    request.periodId >= 0 &&
    typeof request.year === "string" &&
    /^\d{4}\/\d{4}$/.test(request.year) &&
    ["GANJIL", "GENAP"].includes(request.semester) &&
    Array.isArray(request.rows) &&
    request.rows.length > 0 &&
    request.rows.length <= 100 &&
    (request.kind === "impor"
      ? request.rows.every(
          (item) =>
            item &&
            Number.isSafeInteger(item.row) &&
            item.row > 0 &&
            Object.keys(item).every((key) =>
              ["row", "assignment"].includes(key),
            ) &&
            validRow(item.assignment),
        ) &&
        new Set(request.rows.map((item) => item.row)).size ===
          request.rows.length
      : request.rows.every(validRow)),
  );
}

export function writeWaliPending(storage, scope, key, request) {
  if (!scope || !keyPattern.test(key) || !validRequest(request))
    throw new Error("Identitas atau data proses Wali tidak valid.");
  storage.setItem(storageKey(scope), JSON.stringify({ key, request }));
  notifyWaliPending(scope);
}

export function clearWaliPending(storage, scope) {
  storage.removeItem(storageKey(scope));
  notifyWaliPending(scope);
}

function parseScope(scope) {
  const parts = String(scope).split('\0');
  if (parts.length !== 3 || !/^[1-9]\d*$/.test(parts[0]) || !/^\d{4}\/\d{4}$/.test(parts[1]) || !['GANJIL','GENAP'].includes(parts[2])) throw new Error('Lingkup pemulihan Wali tidak valid.');
  return parts;
}

export async function readStoredWaliPending(storage, scope) {
  const [account, year, semester] = parseScope(scope);
  let local,localError;
  try { local = readWaliPending(storage, scope); } catch(error) { localError = error; }
  const result = await readWaliRecovery(account, year, semester, local?.key || '');
  if (!result || !Object.hasOwn(result,'proses') || typeof result.local_final !== 'boolean') throw new Error('Respons pemulihan Wali server tidak lengkap.');
  if (local && result.local_final && result.proses?.key !== local.key) {
    if (readWaliPending(storage,scope)?.key === local.key) clearWaliPending(storage,scope);
    local = null;
  }
  if (result.proses) {
    const record = result.proses;
    if (!keyPattern.test(record.key) || !validRequest(record.request) || record.request.year !== year || record.request.semester !== semester) throw new Error('Catatan pemulihan Wali server tidak valid.');
    // Never overwrite a different legacy request that has not reached server.
    if(local && local.key !== record.key) throw new Error('Ada dua catatan proses Wali berbeda. Periksa proses pada browser asal terlebih dahulu.');
    return record;
  }
  if (localError) throw localError;
  return local || null;
}

export async function prepareStoredWaliPending(scope, key, request) {
  const [account,year,semester] = parseScope(scope);
  if (!validRequest(request) || request.year !== year || request.semester !== semester) throw new Error('Isi proses tidak sesuai periode pemulihan Wali.');
  try {
    const result = await reserveWaliRecovery(account,{key,request});
    if (result?.ok !== true) throw new Error('Pendaftaran pemulihan Wali belum pasti.');
    notifyWaliPending(scope);
  } catch(error) { error.pendingWali = !error.status || error.status === 408 || error.status >= 500 || error.status === 409; throw error; }
}

export async function reserveStoredWaliPending(storage, scope, key, request) {
  const saved = await readStoredWaliPending(storage,scope);
  if (saved) { const error = new Error('Masih ada proses Wali pada akun dan periode ini. Periksa proses tersebut terlebih dahulu.'); error.pendingWali = true; throw error; }
  writeWaliPending(storage,scope,key,request);
  try { await prepareStoredWaliPending(scope,key,request); }
  catch(error) {
    if (error.status && error.status !== 408 && error.status < 500 && readWaliPending(storage,scope)?.key === key) clearWaliPending(storage,scope);
    throw error;
  }
}

export async function clearStoredWaliPending(storage, scope, key) {
  const [account,year,semester] = parseScope(scope);
  try {
    const result = await finishWaliRecovery(account,year,semester,key);
    if (result?.ok !== true) throw new Error('Pembersihan catatan pemulihan Wali belum pasti.');
    if (readWaliPending(storage,scope)?.key === key) clearWaliPending(storage,scope);
    else notifyWaliPending(scope);
  } catch(error) { error.pendingWali = true; throw error; }
}
