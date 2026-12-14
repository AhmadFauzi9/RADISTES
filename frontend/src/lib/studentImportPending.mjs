import { newOperationKey } from "./retryOperation.mjs";
import {
  importStudentsOnce,
  inspectStudentImport,
  closeStudentImport,
  ensureStudentImportRecovery,
  readStudentImportRecovery,
  registerStudentImportRecovery,
  finishStudentImportRecovery,
} from "./authApi.js";

const dbName = "radister-student-import-v1";
const batchSize = 250;

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB)
      return reject(new Error("Penyimpanan pemulihan impor tidak tersedia."));
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("operations");
    request.onerror = () =>
      reject(
        request.error || new Error("Penyimpanan pemulihan impor gagal dibuka."),
      );
    request.onblocked = () =>
      reject(
        new Error("Penyimpanan pemulihan impor sedang digunakan tab lain."),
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
      tx.onerror = () => {};
      tx.onabort = () =>
        reject(
          tx.error ||
            request.error ||
            new Error("Penyimpanan pemulihan impor dibatalkan."),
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
    !record.year ||
    !record.semester ||
    !Array.isArray(record.source) ||
    !Array.isArray(record.batches) ||
    !Number.isInteger(record.next) ||
    record.next < 0 ||
    record.next > record.batches.length ||
    !Array.isArray(record.failed) ||
    !Number.isInteger(record.imported) ||
    record.imported < 0 ||
    record.batches.some(
      (batch) =>
        !/^[a-f0-9]{32}$/.test(batch.key || "") ||
        !Array.isArray(batch.rows) ||
        !batch.rows.length,
    )
  )
    throw new Error("Catatan pemulihan impor tidak valid.");
  return record;
}

export async function readPendingStudentImport(accountId) {
  let local = await transact(accountId, "readonly", (store, key) =>
    store.get(key),
  );
  const response = await readStudentImportRecovery();
  if (!response || !Object.hasOwn(response, "proses"))
    throw new Error("Status pemulihan impor dari server tidak lengkap.");
  const remote = response.proses;
  if (remote) {
    if (local?.jobKey === remote.key) {
      if (!local.registered) {
        local = { ...local, registered: true };
        await transact(accountId, "readwrite", (store, key) =>
          store.put(local, key),
        );
      }
      return validate(local, accountId);
    }
    const record = validate(
      {
        accountId: String(accountId),
        jobKey: remote.key,
        registered: true,
        year: remote.year,
        semester: remote.semester,
        batches: remote.batches,
        source: remote.source,
        initialFailed: remote.initialFailed || [],
        next: 0,
        imported: 0,
        failed: remote.initialFailed || [],
      },
      accountId,
    );
    await transact(accountId, "readwrite", (store, key) =>
      store.put(record, key),
    );
    return record;
  }
  if (!local) return null;
  if (local.registered) {
    // Another device has acknowledged the finished job.
    await transact(accountId, "readwrite", (store, key) => store.delete(key));
    return null;
  }
  local = {
    ...local,
    jobKey: local.jobKey || newOperationKey(),
    initialFailed:
      local.initialFailed ||
      local.source
        .filter((row) => row.error)
        .map((row) => ({ row_number: row.row_number, error: row.error })),
  };
  await transact(accountId, "readwrite", (store, key) => store.put(local, key));
  await registerStudentImportRecovery(recoveryPayload(local));
  local = { ...local, registered: true };
  await transact(accountId, "readwrite", (store, key) => store.put(local, key));
  return validate(local, accountId);
}

function recoveryPayload(record) {
  return {
    key: record.jobKey,
    year: record.year,
    semester: record.semester,
    batches: record.batches,
    source: record.source,
    initialFailed: record.initialFailed,
  };
}

export async function reserveStudentImport(accountId, year, semester, checked) {
  if (!globalThis.navigator?.locks)
    throw new Error(
      "Browser tidak mendukung pengamanan impor antar-tab. Impor belum dikirim.",
    );
  await ensureStudentImportRecovery();
  const valid = checked.filter((row) => !row.error);
  const batches = [];
  for (let offset = 0; offset < valid.length; offset += batchSize) {
    const rows = valid
      .slice(offset, offset + batchSize)
      .map(
        ({
          error,
          parseError,
          source_sheet,
          source_row,
          source_year,
          ...row
        }) => row,
      );
    batches.push({ key: newOperationKey(), rows });
  }
  if (!batches.length) throw new Error("Tidak ada baris yang siap diimpor.");
  const initialFailed = checked
    .filter((row) => row.error)
    .map((row) => ({ row_number: row.row_number, error: row.error }));
  const record = validate(
    {
      accountId: String(accountId),
      jobKey: newOperationKey(),
      registered: false,
      year,
      semester,
      batches,
      next: 0,
      imported: 0,
      failed: initialFailed,
      initialFailed,
      source: checked,
    },
    accountId,
  );
  try {
    await transact(accountId, "readwrite", (store, key) =>
      store.add(record, key),
    );
  } catch (cause) {
    const error = new Error(
      cause?.name === "ConstraintError"
        ? "Impor siswa sebelumnya belum selesai. Lanjutkan proses tersebut."
        : "Penyimpanan pemulihan tidak tersedia. Impor belum dikirim.",
    );
    error.pendingImport = cause?.name === "ConstraintError";
    throw error;
  }
  await registerStudentImportRecovery(recoveryPayload(record));
  const registered = { ...record, registered: true };
  await transact(accountId, "readwrite", (store, key) =>
    store.put(registered, key),
  );
  return registered;
}

function validateBatchResult(batch, result) {
  const ids = new Set(batch.rows.map((row) => row.row_number)),
    failures = new Set();
  if (
    ids.size !== batch.rows.length ||
    !Number.isInteger(result?.imported) ||
    result.imported < 0 ||
    !Array.isArray(result.failed) ||
    result.imported + result.failed.length !== batch.rows.length
  )
    throw new Error(
      "Hasil impor tidak lengkap; periksa dan ulangi proses yang sama.",
    );
  for (const row of result.failed) {
    if (
      !ids.has(row?.row_number) ||
      failures.has(row.row_number) ||
      typeof row.error !== "string" ||
      !row.error.trim()
    )
      throw new Error(
        "Hasil impor tidak lengkap; periksa dan ulangi proses yang sama.",
      );
    failures.add(row.row_number);
  }
}

async function withImportLock(accountId, action) {
  if (!globalThis.navigator?.locks)
    throw new Error(
      "Browser tidak mendukung pengamanan impor antar-tab. Gunakan browser yang mendukung Web Locks.",
    );
  return navigator.locks.request(
    `${dbName}:${accountId}`,
    { ifAvailable: true },
    (lock) => {
      if (!lock) throw new Error("Impor sedang diproses di tab lain.");
      return action();
    },
  );
}

export async function continueStudentImport(accountId, onProgress = () => {}) {
  return withImportLock(accountId, async () => {
    let record = await readPendingStudentImport(accountId);
    if (!record) throw new Error("Proses impor siswa tidak ditemukan.");
    while (record.next < record.batches.length) {
      const batch = record.batches[record.next];
      onProgress({
        processed: record.next,
        total: record.batches.length,
        imported: record.imported,
      });
      const result = await importStudentsOnce(
        record.year,
        record.semester,
        batch.rows,
        batch.key,
      );
      validateBatchResult(batch, result);
      record = {
        ...record,
        next: record.next + 1,
        imported: record.imported + result.imported,
        skipped: (record.skipped || 0) + (result.skipped || 0),
        failed: [...record.failed, ...result.failed],
      };
      await transact(accountId, "readwrite", (store, key) =>
        store.put(record, key),
      );
    }
    return record;
  });
}

async function validateStatus(batch, result) {
  const ids = new Set(batch.rows.map((row) => row.row_number));
  if (
    !Number.isInteger(result?.imported) ||
    result.imported < 0 ||
    !Array.isArray(result.failed) ||
    !Array.isArray(result.pending) ||
    result.imported + result.failed.length + result.pending.length !==
      batch.rows.length
  )
    throw new Error("Hasil pemeriksaan impor tidak lengkap.");
  const reported = new Set();
  for (const item of result.failed) {
    if (
      !ids.has(item?.row_number) ||
      reported.has(item.row_number) ||
      typeof item.error !== "string" ||
      !item.error.trim()
    )
      throw new Error("Hasil pemeriksaan impor tidak lengkap.");
    reported.add(item.row_number);
  }
  for (const id of result.pending) {
    if (!ids.has(id) || reported.has(id))
      throw new Error("Hasil pemeriksaan impor tidak lengkap.");
    reported.add(id);
  }
  return result;
}

export async function inspectPendingStudentImport(accountId) {
  const record = await readPendingStudentImport(accountId);
  if (!record || record.next >= record.batches.length)
    throw new Error("Tidak ada kelompok impor yang perlu diperiksa.");
  const batch = record.batches[record.next];
  const result = await inspectStudentImport(
    record.year,
    record.semester,
    batch.rows,
    batch.key,
  );
  return validateStatus(batch, result);
}

export async function stopPendingStudentImport(accountId) {
  return withImportLock(accountId, async () => {
    let record = await readPendingStudentImport(accountId);
    if (!record || record.next >= record.batches.length)
      throw new Error("Tidak ada kelompok impor yang perlu dihentikan.");
    while (record.next < record.batches.length) {
      const batch = record.batches[record.next];
      const result = await validateStatus(
        batch,
        await closeStudentImport(
          record.year,
          record.semester,
          batch.rows,
          batch.key,
        ),
      );
      if (result.ditutup !== true)
        throw new Error("Server belum memastikan penghentian impor.");
      const unfinished = result.pending.map((row_number) => ({
        row_number,
        error: "Belum diproses karena impor dihentikan.",
      }));
      record = {
        ...record,
        next: record.next + 1,
        imported: record.imported + result.imported,
        skipped: (record.skipped || 0) + (result.skipped || 0),
        failed: [...record.failed, ...result.failed, ...unfinished],
      };
      await transact(accountId, "readwrite", (store, key) =>
        store.put(record, key),
      );
    }
    return record;
  });
}

// Delete only a fully processed manifest after its results have been displayed.
export async function clearFinishedStudentImport(accountId) {
  return withImportLock(accountId, async () => {
    const record = await readPendingStudentImport(accountId);
    if (!record || record.next !== record.batches.length)
      throw new Error("Impor belum selesai; hasil tidak dapat dihapus.");
    await finishStudentImportRecovery(record.jobKey);
    await transact(accountId, "readwrite", (store, key) => store.delete(key));
  });
}
