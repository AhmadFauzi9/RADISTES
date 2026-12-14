const dbName = "radister-archive-pending-v1";
const storeName = "operations";

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB)
      return reject(new Error("Penyimpanan pemulihan arsip tidak tersedia."));
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () =>
      reject(
        request.error ||
          new Error("Penyimpanan pemulihan arsip tidak dapat dibuka."),
      );
    request.onblocked = () =>
      reject(
        new Error("Penyimpanan pemulihan arsip sedang digunakan tab lain."),
      );
    request.onsuccess = () => resolve(request.result);
  });
}

async function transact(scope, mode, action) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const request = action(tx.objectStore(storeName), scope);
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () =>
        reject(tx.error || new Error("Penyimpanan pemulihan arsip gagal."));
      tx.onabort = () =>
        reject(
          tx.error || new Error("Penyimpanan pemulihan arsip dibatalkan."),
        );
    });
  } finally {
    db.close();
  }
}

export function readPendingArchive(scope) {
  return transact(scope, "readonly", (store, key) => store.get(key));
}
export function writePendingArchive(scope, value) {
  return transact(scope, "readwrite", (store, key) => store.put(value, key));
}
export function clearPendingArchive(scope) {
  return transact(scope, "readwrite", (store, key) => store.delete(key));
}
