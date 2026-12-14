import { trackMutation } from "./pendingMutations.mjs";
import { newOperationKey } from "./retryOperation.mjs";
import {
  teacherMutationOnce,
  readAdminOperation,
  closeTeacherOperation,
} from "./authApi.js";

const name = "radister-teacher-pending-v1";
async function access(accountId, mode, action) {
  if (!accountId || !globalThis.indexedDB)
    throw new Error("Penyimpanan pemulihan guru tidak tersedia.");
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
export function subscribeTeacherOperations(accountId, callback) {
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
export async function readPendingTeacher(accountId) {
  const r = await access(accountId, "readonly", (s, k) => s.get(k));
  if (!r) return null;
  if (
    r.accountId !== String(accountId) ||
    ![
      "tambah",
      "edit",
      "hapus",
      "aktifkan",
      "hapus-permanen",
      "akhiri",
      "penugasan",
      "hapus-terpilih",
    ].includes(r.kind) ||
    !Array.isArray(r.args) ||
    !/^[a-f0-9]{32}$/.test(r.key)
  )
    throw new Error("Catatan pemulihan guru tidak valid.");
  if (
    r.kind === "hapus-terpilih" &&
    (!Array.isArray(r.items) ||
      !Number.isInteger(r.next) ||
      r.next < 0 ||
      r.next > r.items.length ||
      r.items.some(
        (i) =>
          !Number.isSafeInteger(i.id) ||
          i.id < 1 ||
          !/^[a-f0-9]{32}$/.test(i.key),
      ))
  )
    throw new Error("Daftar pemulihan penghapusan tidak valid.");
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
  return teacherMutationOnce(record.kind, record.args, record.key);
}
async function startTeacherOperationInternal(
  accountId,
  kind,
  args,
  context = {},
) {
  const record = {
    accountId: String(accountId),
    kind,
    args,
    context,
    key: newOperationKey(),
  };
  try {
    await access(accountId, "readwrite", (s, k) => s.add(record, k));
    notify(accountId);
  } catch (cause) {
    const error = new Error(
      cause?.name === "ConstraintError"
        ? "Masih ada proses guru yang belum selesai."
        : "Penyimpanan pemulihan guru tidak tersedia. Permintaan belum dikirim.",
    );
    error.status = 412;
    error.pendingTeacher = cause?.name === "ConstraintError";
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
async function retryPendingTeacherInternal(accountId) {
  const r = await readPendingTeacher(accountId);
  if (!r) throw new Error("Proses guru tidak ditemukan.");
  if (r.kind === "hapus-terpilih") return continueTeacherDeletion(accountId);
  const result = await execute(r);
  await clear(accountId, r.key);
  return result;
}
export async function checkPendingTeacher(accountId) {
  const record = await readPendingTeacher(accountId);
  if (!record) throw new Error("Proses guru tidak ditemukan.");
  if (record.kind === "hapus-terpilih")
    return inspectTeacherDeletion(accountId);
  const result = await readAdminOperation(record.key);
  const kind = {
    tambah: "guru.tambah",
    edit: "guru.edit",
    hapus: "guru.hapus",
    akhiri: "guru.akhiri_penugasan",
    penugasan: "guru.penugasan",
    aktifkan: "guru.aktifkan",
    "hapus-permanen": "guru.hapus_permanen",
  }[record.kind];
  if (
    result?.status !== "selesai" ||
    result.jenis !== kind ||
    result.hasil?.ok !== true
  )
    throw new Error("Hasil proses guru belum tersedia atau tidak sesuai.");
  await clear(accountId, record.key);
  return result.hasil;
}

async function save(record) {
  await access(record.accountId, "readwrite", (s, k) => s.put(record, k));
  notify(record.accountId);
}
async function exclusive(accountId, action) {
  if (!globalThis.navigator?.locks)
    throw new Error(
      "Browser tidak mendukung pengamanan penghapusan antar-tab.",
    );
  return navigator.locks.request(
    `${name}:${accountId}`,
    { ifAvailable: true },
    (lock) => {
      if (!lock) throw new Error("Proses guru sedang berjalan di tab lain.");
      return action();
    },
  );
}
export async function startTeacherDeletion(accountId, items, periodId) {
  if (!globalThis.navigator?.locks)
    throw new Error(
      "Browser tidak mendukung pengamanan penghapusan antar-tab.",
    );
  if (!items.length || new Set(items.map((i) => i.id)).size !== items.length)
    throw new Error("Daftar penghapusan tidak valid.");
  const record = {
    accountId: String(accountId),
    key: newOperationKey(),
    kind: "hapus-terpilih",
    args: [periodId],
    next: 0,
    items: items.map((i) => ({
      id: i.id,
      classId: i.classId,
      subjectKey: i.subjectKey,
      key: newOperationKey(),
      status: "menunggu",
      error: "",
    })),
  };
  try {
    await access(accountId, "readwrite", (s, k) => s.add(record, k));
    notify(accountId);
  } catch (cause) {
    const e = new Error(
      "Proses guru sebelumnya belum selesai atau penyimpanan pemulihan tidak tersedia.",
    );
    e.pendingTeacher = true;
    e.status = 412;
    throw e;
  }
  return continueTeacherDeletion(accountId);
}
function batchResult(record) {
  return {
    deleted: record.items.filter((i) => i.status === "dihapus").length,
    failed: record.items
      .filter((i) => i.status === "gagal")
      .map((i) => ({ ...i, message: i.error })),
    unprocessed: record.items.slice(record.next),
    uncertain: null,
    record,
  };
}
async function continueTeacherDeletionInternal(accountId) {
  return exclusive(accountId, async () => {
    let r = await readPendingTeacher(accountId);
    if (r?.kind !== "hapus-terpilih")
      throw new Error("Daftar penghapusan tidak ditemukan.");
    while (r.next < r.items.length) {
      const item = r.items[r.next];
      let status = "dihapus",
        error = "";
      try {
        await teacherMutationOnce("akhiri", [item.id], item.key);
      } catch (e) {
        if (
          !e.status ||
          e.status === 408 ||
          e.status >= 500 ||
          e.status === 412
        )
          throw e;
        status = "gagal";
        error = e.message;
      }
      r = {
        ...r,
        next: r.next + 1,
        items: r.items.map((v, i) =>
          i === r.next ? { ...v, status, error } : v,
        ),
      };
      await save(r);
    }
    return batchResult(r);
  });
}
async function inspectTeacherDeletion(accountId) {
  return exclusive(accountId, async () => {
    let r = await readPendingTeacher(accountId);
    if (r?.kind !== "hapus-terpilih")
      throw new Error("Daftar penghapusan tidak ditemukan.");
    if (r.next === r.items.length) return batchResult(r);
    const item = r.items[r.next],
      result = await readAdminOperation(item.key);
    const failure = result?.hasil?.error;
    if (
      result?.status !== "selesai" ||
      result.jenis !== "guru.akhiri_penugasan" ||
      (result.hasil?.ok !== true && typeof failure !== "string")
    )
      throw new Error("Hasil baris belum tersedia.");
    r = {
      ...r,
      next: r.next + 1,
      items: r.items.map((v, i) =>
        i === r.next
          ? {
              ...v,
              status: failure ? "gagal" : "dihapus",
              error: failure || "",
            }
          : v,
      ),
    };
    await save(r);
    return batchResult(r);
  });
}
async function closePendingTeacherInternal(accountId) {
  return exclusive(accountId, async () => {
    let r = await readPendingTeacher(accountId);
    if (!r) throw new Error("Proses guru tidak ditemukan.");
    if (r.kind !== "hapus-terpilih") {
      const result = await closeTeacherOperation(r.key);
      if (!["selesai", "dibatalkan", "gagal"].includes(result?.status))
        throw new Error("Penutupan belum pasti.");
      await clear(accountId, r.key);
      return result;
    }
    while (r.next < r.items.length) {
      const item = r.items[r.next],
        result = await closeTeacherOperation(item.key);
      if (!["selesai", "dibatalkan", "gagal"].includes(result?.status))
        throw new Error("Penutupan belum pasti.");
      r = {
        ...r,
        next: r.next + 1,
        items: r.items.map((v, i) =>
          i === r.next
            ? {
                ...v,
                status: result.status === "selesai" ? "dihapus" : "gagal",
                error:
                  result.status === "dibatalkan"
                    ? "Belum diproses karena penghapusan dihentikan."
                    : result.error || "",
              }
            : v,
        ),
      };
      await save(r);
    }
    return batchResult(r);
  });
}
export async function finishTeacherDeletion(accountId) {
  return exclusive(accountId, async () => {
    const r = await readPendingTeacher(accountId);
    if (r?.kind !== "hapus-terpilih" || r.next !== r.items.length)
      throw new Error("Penghapusan belum selesai.");
    await clear(accountId, r.key);
  });
}

export function startTeacherOperation(...args) {
  return trackMutation(() => startTeacherOperationInternal(...args));
}

export function retryPendingTeacher(...args) {
  return trackMutation(() => retryPendingTeacherInternal(...args));
}

export function continueTeacherDeletion(...args) {
  return trackMutation(() => continueTeacherDeletionInternal(...args));
}

export function closePendingTeacher(...args) {
  return trackMutation(() => closePendingTeacherInternal(...args));
}
