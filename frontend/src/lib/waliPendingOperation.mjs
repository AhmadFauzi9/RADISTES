const prefix = "radister_wali_pending_v1:";
const keyPattern = /^[a-f0-9]{32}$/;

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
    (!request.kind || request.kind === "impor") &&
    (!request.localErrors ||
      (request.kind === "impor" &&
        Array.isArray(request.localErrors) &&
        request.localErrors.every(
          (item) =>
            item &&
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
}

export function clearWaliPending(storage, scope) {
  storage.removeItem(storageKey(scope));
}
